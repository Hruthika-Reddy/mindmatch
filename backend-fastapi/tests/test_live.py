import time

import pytest
import socketio
from conftest import socket_client, wait_for


def test_messages_arrive_live_and_unread_counts_work(new_user):
    a, b = new_user(name="Asha"), new_user()
    assert a.http.post(f"/chat/rooms/{b.id}/send", json={"content": "spam"}).status_code == 403
    a.match(b)
    live = b.live()
    sent = a.http.post(f"/chat/rooms/{b.id}/send", json={"content": "hello"})
    assert sent.status_code == 201
    got = wait_for(live, "receive_message")
    assert got["content"] == "hello" and got["sender_id"] == a.id and got["room_id"] == sent.json()["room_id"]
    assert b.http.get("/chat/rooms").json()[0]["unread_count"] == 1
    assert [m["content"] for m in b.http.get(f"/chat/rooms/{a.id}/messages").json()] == ["hello"]
    assert b.http.get("/chat/rooms").json()[0]["unread_count"] == 0
    assert a.http.post(f"/chat/rooms/{b.id}/send", json={"content": " "}).status_code == 422
    assert a.http.post(f"/chat/rooms/{b.id}/send", json={
        "type": "file", "file_url": "@evil.example/x"}).status_code == 422


def test_uploads(server, new_user):
    u = new_user()

    def upload(name, data=b"data"):
        return u.http.post("/chat/upload", files={"file": (name, data)})

    r = upload("notes.pdf")
    assert r.status_code == 200, r.text
    file = server.http.get(server.url + r.json()["file_url"])
    assert file.content == b"data" and file.headers["content-disposition"].startswith("attachment")
    assert upload("page.html").status_code == 400
    assert upload("big.zip", b"x" * (1024 * 1024 + 1)).status_code == 413
    assert server.http.get(f"{server.url}/api/chat/files/..%5C..%5C.env").status_code == 404


@pytest.mark.parametrize("auth", [None, {"token": "nope"}, {"token": {"$ne": ""}}])
def test_live_connection_needs_login(server, auth):
    client = socket_client()
    with pytest.raises(socketio.exceptions.ConnectionError, match="namespaces failed"):
        client.connect(server.url, auth=auth, transports=["websocket"], wait_timeout=10)


def test_live_connection_refuses_other_websites(new_user):
    client = socket_client(origin="https://evil.example")
    u = new_user()
    with pytest.raises(socketio.exceptions.ConnectionError):
        client.connect(u.server.url, auth={"token": u.token},
                       transports=["websocket"], wait_timeout=10)


def test_calls_cannot_be_spied_on_or_faked(new_user):
    a, b, spy = new_user(name="Asha"), new_user(), new_user(name="Spy")
    a.match(b)
    la, lb, ls = a.live(), b.live(), spy.live()
    ls.emit("join", {"user_id": b.id, "room": b.id})  # how the old server was tricked
    la.emit("call_offer", {"to": b.id, "from": spy.id, "from_name": "Fake", "offer": {"sdp": "x"}, "call_type": "audio"})
    call = wait_for(lb, "incoming_call")
    assert call["from"] == a.id and call["from_name"] == "Asha" and call["offer"] == {"sdp": "x"}
    lb.emit("call_answer", {"to": a.id, "answer": {"sdp": "y"}})
    assert wait_for(la, "call_answered") == {"answer": {"sdp": "y"}, "from": b.id, "from_name": b.http.get("/auth/me").json()["name"]}
    ls.emit("typing", {"room_id": f"{a.id}_{b.id}", "user_id": a.id})
    ls.emit("call_offer", {"to": a.id, "offer": {"sdp": "z"}, "call_type": "audio"})
    time.sleep(0.5)
    assert ls.seen == [] and "incoming_call" not in [e for e, _ in la.seen] and "user_typing" not in [e for e, _ in lb.seen]


def test_typing_and_missed_call(new_user):
    a, b = new_user(), new_user()
    a.match(b)
    la, lb = a.live(), b.live()
    la.emit("typing", {"room_id": "_".join(sorted([a.id, b.id])), "typing": True})
    assert wait_for(lb, "user_typing")["user_id"] == a.id
    la.emit("end_call", {"to": b.id, "missed": True})
    assert wait_for(lb, "call_ended")["from"] == a.id
    assert wait_for(lb, "receive_message")["type"] == "missed_call"
    assert "missed_call" in [n["type"] for n in b.http.get("/notifications/").json()]


def test_online_until_last_tab_closes(new_user):
    a, b = new_user(), new_user()

    def online():
        return b.http.get(f"/users/{a.id}").json()["online"]

    def becomes(value):
        for _ in range(50):
            if online() is value:
                return True
            time.sleep(0.1)

    assert online() is False
    one, two = a.live(), a.live()
    assert becomes(True)
    one.disconnect()
    time.sleep(0.5)
    assert online() is True
    two.disconnect()
    assert becomes(False)
