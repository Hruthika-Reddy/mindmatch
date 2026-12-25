import os
import subprocess
import sys
import time

from conftest import ROOT, wait_for


def stroke(id_="stroke-0001", **changes):
    return {"stroke": {"id": id_, "colour": "blue", "points": [[10, 10], [5000, -3]], "text": "", **changes}}


def test_only_partners_share_a_space(new_user):
    a, b = new_user(), new_user()
    assert a.http.get(f"/together/{b.id}").status_code == 403
    assert a.live().call("join_space", {"partner_id": b.id}) is False
    a.match(b)
    assert a.http.get(f"/together/{b.id}").json()["strokes"] == []


def test_drawing_is_live_and_saved(new_user):
    a, b = new_user(), new_user()
    a.match(b)
    la, lb = a.live(), b.live()
    assert la.call("board_stroke", stroke()) is False, "must join first"
    assert la.call("join_space", {"partner_id": b.id}) and lb.call("join_space", {"partner_id": a.id})
    la.emit("board_draft", stroke())
    assert wait_for(lb, "board_draft")["id"] == "stroke-0001"
    assert la.call("board_stroke", stroke()) is True
    assert wait_for(lb, "board_stroke")["points"] == [[10, 10], [1600, 0]], "kept on the board"
    for bad in (stroke(colour="url(x)"), stroke(points=[]), stroke(points=[["a", 1]]), stroke(points=[[1]]),
                stroke(points=[[float("inf"), 1]]), {"stroke": 5}, None):
        assert la.call("board_stroke", bad) is False
    assert [s["id"] for s in b.http.get(f"/together/{a.id}").json()["strokes"]] == ["stroke-0001"]
    assert lb.call("board_erase", {"id": "stroke-0001"}) is True, "either can erase"
    assert wait_for(la, "board_erase") == {"id": "stroke-0001"}
    la.call("board_stroke", stroke("stroke-0002"))
    a.http.delete(f"/match-requests/{b.id}")
    assert lb.call("board_erase", {"id": None}) is False, "no longer partners"


def test_swap_cards_and_lessons(new_user):
    a, b, other = new_user(name="Asha"), new_user(), new_user()
    a.match(b)
    a.match(other)
    space = f"/together/{b.id}"
    live = b.live()
    assert a.http.post(f"{space}/swap", json={"minutes": 25}).status_code == 422
    r = a.http.post(f"{space}/swap", json={"minutes": 25, "i_teach": "Python", "they_teach": "Guitar", "me_first": False})
    assert [t["teacher"] for t in r.json()["turns"]] == [b.id, a.id]
    assert "started a swap" in wait_for(live, "new_notification")["title"]
    live.call("join_space", {"partner_id": a.id})

    assert a.http.post(f"{space}/cards", json={"front": "2+2", "back": "4"}).status_code == 201
    assert wait_for(live, "space_changed")
    card = b.http.get(f"/together/{a.id}").json()["cards"][0]
    assert card["back"] == "4"
    other.http.delete(f"/together/{a.id}/cards/{card['id']}")
    assert len(a.http.get(space).json()["cards"]) == 1, "another partner can't delete it"

    a.http.post(f"{space}/lessons", json={"text": "G is three fingers", "skill": "Guitar", "swap_id": r.json()["id"]})
    lesson = a.http.get(space).json()["lessons"][0]
    assert a.http.post(f"{space}/lessons/{lesson['id']}/confirm").status_code == 404, "not your own"
    assert b.http.post(f"/together/{a.id}/lessons/{lesson['id']}/confirm").status_code == 200
    assert a.http.get(space).json()["lessons"][0]["confirmed"] is True

    a.http.delete(f"{space}/swap")
    assert a.http.get(space).json()["swap"] is None


def test_knocking_does_not_spam(new_user):
    a, b = new_user(), new_user()
    a.match(b)
    for _ in range(3):
        assert a.http.post(f"/together/{b.id}/knock").status_code == 200
    assert [n["type"] for n in b.http.get("/notifications/").json()].count("space") == 1


def test_practice_partner(server, new_user):
    me = new_user(skills_want=["Guitar"])

    def demo(*args):
        env = {**os.environ, "MONGO_URI": f"mongodb://localhost:27017/{server.db.name}", "ENVIRONMENT": "development"}
        return subprocess.run([sys.executable, "-m", "app.demo", *args], cwd=ROOT, env=env,
                              capture_output=True, text=True, timeout=30).stdout

    assert "No account" in demo("nobody@example.com")
    printed = demo(me.email)
    password = printed.split("Password:")[1].strip()
    partner = me.http.get("/match-requests/accepted").json()[0]["to_user"]
    assert partner["skills_have"] == ["Guitar"]
    r = server.http.post(f"{server.url}/api/auth/login",
                         json={"identifier": "practice.partner@example.com", "password": password})
    assert r.status_code == 200
    assert "removed" in demo(me.email, "--remove")
    assert me.http.get("/match-requests/accepted").json() == []


def test_time_together_counts_for_both(server, new_user):
    a, b = new_user(), new_user()
    a.match(b)
    la, lb = a.live(), b.live()
    la.call("join_space", {"partner_id": b.id})
    lb.call("join_space", {"partner_id": a.id})
    time.sleep(11)
    la.call("leave_space")
    lb.call("leave_space")
    logs = list(server.db.focus_log.find({"user_id": {"$in": [a.id, b.id]}}))
    assert sorted(x["user_id"] for x in logs) == sorted([a.id, b.id]), "once each"
    assert all(10 <= x["seconds"] <= 14 for x in logs)
