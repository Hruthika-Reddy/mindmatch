from concurrent.futures import ThreadPoolExecutor

def test_profile_saves_topics_and_ignores_protected_fields(new_user):
    u, other = new_user(), new_user()
    r = u.http.put("/users/profile", json={
        "bio": "hi", "teachSubjectDetails": ["Graphs"], "reputation_score": 5, "skill_credits": 9999})
    assert r.status_code == 200 and r.json()["teachSubjectDetails"] == ["Graphs"]
    assert r.json()["reputation_score"] == 0 and r.json()["skill_credits"] == 100
    assert r.json()["name"] == "Test"
    seen = other.http.get(f"/users/{u.id}").json()
    assert seen["bio"] == "hi" and "email" not in seen and "phone" not in seen


def test_search(new_user):
    a, b = new_user(), new_user(name="Zed (C++)")
    assert b.id in [u["id"] for u in a.http.get("/users/search", params={"q": "zed (c++"}).json()]
    assert a.http.get("/users/not-an-id").status_code == 404


def test_match_request_flow(new_user):
    a, b = new_user(), new_user()
    req = a.http.post(f"/match-requests/send/{b.id}").json()["request_id"]
    assert b.http.post(f"/match-requests/send/{a.id}").status_code == 409
    assert a.http.post(f"/match-requests/send/{a.id}").status_code == 400
    assert a.http.get("/match-requests/outgoing").json()[0]["to_user"]["id"] == b.id
    assert b.http.get("/match-requests/incoming").json()[0]["from_user"]["id"] == a.id
    accept = {"action": "accept"}
    assert a.http.post(f"/match-requests/respond/{req}", json=accept).status_code == 404, "sender can't accept"
    assert b.http.post(f"/match-requests/respond/{req}", json=accept).status_code == 200
    for me, partner in ((a, b), (b, a)):
        assert me.http.get("/match-requests/accepted").json()[0]["to_user"]["id"] == partner.id
        assert me.http.get(f"/match-requests/status/{partner.id}").json()["status"] == "accepted"
        found = {p["id"]: p for p in me.http.get("/matching/partners").json()}
        assert found[partner.id]["match_status"] == "accepted"
    assert "match_response" in [n["type"] for n in a.http.get("/notifications/").json()]


def test_sessions(server, new_user):
    a, b, stranger = new_user(), new_user(), new_user()
    assert a.session_with(b).status_code == 403, "must be matched first"
    a.match(b)
    r = a.session_with(b)
    assert r.status_code == 201, r.text
    session = r.json()
    assert session["partner"]["id"] == b.id and session["status"] == "scheduled"
    assert b.http.get("/sessions/").json()[0]["partner"]["id"] == a.id
    url, done = f"/sessions/{session['id']}", {"status": "completed"}
    assert stranger.http.put(url, json=done).status_code == 404
    assert a.http.put(url, json={"host_id": stranger.id}).status_code == 422
    assert b.http.put(url, json=done).status_code == 200
    assert a.http.put(url, json=done).status_code == 404, "counts once"
    assert [x.http.get("/auth/me").json()["total_sessions"] for x in (a, b)] == [1, 1]


def test_a_session_cannot_be_done_before_it_starts(new_user):
    a, b = new_user(), new_user()
    a.match(b)
    url = f"/sessions/{a.session_with(b, at='2099-01-01T10:00:00.000Z').json()['id']}"
    assert a.http.put(url, json={"status": "completed"}).status_code == 400
    assert a.http.put(url, json={"status": "cancelled"}).status_code == 200


def test_ratings_need_a_shared_session(server, new_user):
    a, b = new_user(), new_user()
    assert a.http.post(f"/users/rate/{a.id}", json={"rating": 5}).status_code == 400
    assert a.http.post(f"/users/rate/{b.id}", json={"rating": 5}).status_code == 403
    a.match(b)
    session = a.session_with(b).json()["id"]
    assert a.http.put(f"/sessions/{session}", json={"status": "completed"}).status_code == 200
    assert a.http.post(f"/users/rate/{b.id}", json={"rating": 999}).status_code == 422
    for stars in (5, 3):
        r = a.http.post(f"/users/rate/{b.id}", json={"rating": stars, "review": "$name is great"})
        assert r.status_code == 200, r.text
    user = server.db.users.find_one({"email": b.email})
    assert [r["rating"] for r in user["ratings_received"]] == [3], "a new rating replaces the old one"
    assert user["ratings_received"][0]["review"] == "$name is great"
    assert user["reputation_score"] == 3 and user["mentor_tag"] is False


def test_mentor_badge(server, new_user):
    mentor = new_user()
    for _ in range(5):
        learner = new_user()
        learner.match(mentor)
        session = learner.session_with(mentor).json()["id"]
        learner.http.put(f"/sessions/{session}", json={"status": "completed"})
        assert learner.http.post(f"/users/rate/{mentor.id}", json={"rating": 5}).status_code == 200
    assert mentor.id in [m["id"] for m in mentor.http.get("/mentors/").json()]


def test_credits_cannot_be_spent_twice(new_user):
    a, b = new_user(), new_user()

    def pay(amount=60, to=b.id):
        return a.server.http.post(f"{a.server.url}/api/skills/transfer", headers=a.http.headers,
                          json={"to_user_id": to, "amount": amount, "skill": "SQL"}).status_code

    with ThreadPoolExecutor(8) as pool:
        codes = list(pool.map(lambda _: pay(), range(8)))
    assert sorted(codes) == [200] + [400] * 7
    assert [x.http.get("/auth/me").json()["skill_credits"] for x in (a, b)] == [40, 160]
    assert pay(-5) == 422 and pay(1, a.id) == 400
    sent, received = (x.http.get("/skills/transactions").json()[0] for x in (a, b))
    assert (sent["direction"], received["direction"]) == ("sent", "received")
    assert a.http.post("/skills/request-credits", json={"from_user_id": b.id, "amount": 5}).status_code == 200
    assert "credits_request" in [n["type"] for n in b.http.get("/notifications/").json()]


def test_notifications_belong_to_their_owner(new_user):
    a, b = new_user(), new_user()
    a.http.post(f"/match-requests/send/{b.id}")
    note = b.http.get("/notifications/").json()[0]["id"]
    a.http.post("/notifications/mark-read", json={"notification_id": note})
    a.http.delete(f"/notifications/delete/{note}")
    assert b.http.get("/notifications/unread-count").json()["count"] == 1
    b.http.post("/notifications/mark-read", json={})
    assert b.http.get("/notifications/unread-count").json()["count"] == 0


def test_dashboard_and_recommendations(new_user):
    a = new_user(skills_have=["Python"], skills_want=["Rust"])
    b = new_user(skills_have=["Rust"], skills_want=["Python"])
    assert a.http.get("/analytics/dashboard").json()["skill_credits"] == 100
    assert "Rust" in [s["skill"] for s in a.http.get("/skills/all").json()]
    barter = {m["id"]: m for m in a.http.get("/matching/skill-barter").json()}
    assert barter[b.id]["can_teach_you"] == ["Rust"] and barter[b.id]["you_can_teach"] == ["Python"]
    top = a.http.get("/matching/skill-recommendations").json()[0]
    assert top["skill"] == "Rust" and top["in_wanted"]
