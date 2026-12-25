"""Focus rooms, tasks, questions, invitations and blocking."""
import time
from datetime import date, datetime, timedelta, timezone

from conftest import wait_for

from app.focus_rooms import focus_seconds, in_focus
from app.matching_engine import how_they_fit, suggest
from app.routers.focus import streak_length

START = datetime(2026, 1, 1, tzinfo=timezone.utc)
ROOM = {"_id": "x", "focus": 25, "rest": 5, "started_at": START}


def at(minutes):
    return START + timedelta(minutes=minutes)


def test_breaks_do_not_count_as_study_time():
    assert focus_seconds(ROOM, at(0), at(30)) == 25 * 60
    assert focus_seconds(ROOM, at(20), at(35)) == 10 * 60
    assert focus_seconds(ROOM, at(26), at(29)) == 0
    assert focus_seconds(ROOM, at(10), at(310)) == 250 * 60
    assert in_focus(ROOM, at(24)) and not in_focus(ROOM, at(26)) and in_focus(ROOM, at(31))


def test_streak_forgives_one_missed_day():
    today = date(2026, 3, 10)

    def days(*ago):
        return {today - timedelta(days=d) for d in ago}

    assert streak_length(set(), today) == 0
    assert streak_length(days(0, 1, 2), today) == 3
    assert streak_length(days(1, 2), today) == 2, "today isn't over yet"
    assert streak_length(days(0, 2, 3), today) == 3
    assert streak_length(days(0, 3, 4), today) == 1


def test_suggestions():
    assert suggest("pyth")[0] == "Python"
    assert "Data Structures & Algorithms (DSA)" in suggest("dsa")
    assert suggest("") == [] and suggest("zzzz") == []


def test_how_two_people_fit():
    me = {"skills_have": ["Python"], "skills_want": ["React.js"]}
    assert how_they_fit(me, {"skills_have": ["React.js"], "skills_want": ["Python"]})["fit"] == "swap"
    assert how_they_fit(me, {"skills_have": ["React.js"]})["fit"] == "teacher"
    assert how_they_fit(me, {"skills_want": ["Python"]})["fit"] == "learner"
    assert how_they_fit(me, {"skills_want": ["React.js"]})["fit"] == "buddy"
    assert how_they_fit(me, {})["fit"] == "other"


def test_focus_room_live(server, new_user):
    a, b = new_user(name="Asha"), new_user(name="Ravi")
    la, lb = a.live(), b.live()
    room = a.http.post("/focus/rooms", json={"name": "GATE sprint", "focus": 25, "rest": 5}).json()
    assert la.call("join_focus", {"room_id": "nope"}) is False
    assert la.call("join_focus", {"room_id": room["id"], "goal": "Graphs"}) is True
    assert lb.call("join_focus", {"room_id": room["id"]}) is True
    listed = {r["id"]: r for r in b.http.get("/focus/rooms").json()}
    assert "library" in listed
    assert [(m["name"], m["goal"]) for m in listed[room["id"]]["members"]] == [("Asha", "Graphs"), ("Ravi", "")]
    assert lb.call("focus_message", {"text": "hi"}) is False, "quiet during focus time"
    # Pretend the room started 26 minutes ago, so it is on a break
    second = a.http.post("/focus/rooms", json={"name": "Break", "private": True}).json()["id"]
    server.db.rooms.update_one({"_id": second}, {"$set": {"started_at": datetime.now(timezone.utc) - timedelta(minutes=26)}})
    assert second not in [r["id"] for r in b.http.get("/focus/rooms").json()], "private"
    for live in (la, lb):
        assert live.call("join_focus", {"room_id": second}) is True
    assert la.call("focus_message", {"text": " Tea? "}) is True
    got = wait_for(lb, "room_message")
    assert (got["text"], got["name"]) == ("Tea?", "Asha")
    other_tab = a.live()
    assert other_tab.call("join_focus", {"room_id": "library"}) is True
    assert wait_for(la, "focus_moved")["room_id"] == "library"
    assert [m["name"] for m in a.http.get(f"/focus/rooms/{second}").json()["members"]] == ["Ravi"]


def test_stats_and_leaderboard(server, new_user):
    a = new_user(name="Asha")
    now = datetime.now(timezone.utc)
    server.db.focus_log.insert_many([
        {"user_id": a.id, "seconds": 1500, "created_at": now},
        {"user_id": a.id, "seconds": 1500, "created_at": now - timedelta(days=1)}])
    a.http.put("/users/profile", json={"weekly_goal": 120})
    stats = a.http.get("/focus/stats").json()
    assert stats["today_minutes"] == 25 and stats["streak"] == 2 and stats["studied_today"]
    assert stats["weekly_goal"] == 120 and stats["week"][stats["weekday"]] == 25
    assert {"name": "Asha", "minutes": 50, "is_me": True}.items() <= next(
        r for r in a.http.get("/focus/leaderboard").json() if r["id"] == a.id).items()
    assert a.http.get("/focus/stats", params={"tz_offset": 9999}).status_code == 422


def test_tasks(new_user):
    a, b = new_user(), new_user()
    later = a.http.post("/tasks/", json={"title": "No date"}).json()
    task = a.http.post("/tasks/", json={"title": "Read ch. 3", "due": "2030-01-02"}).json()
    assert [t["title"] for t in a.http.get("/tasks/").json()] == ["Read ch. 3", "No date"]
    assert b.http.patch(f"/tasks/{task['id']}", json={"done": True}).status_code == 404
    b.http.delete(f"/tasks/{task['id']}")
    assert a.http.patch(f"/tasks/{task['id']}", json={"done": True}).json()["done"]
    a.http.delete(f"/tasks/{later['id']}")
    assert [t["title"] for t in a.http.get("/tasks/").json()] == ["Read ch. 3"]
    assert a.http.post("/tasks/", json={"title": " "}).status_code == 422


def test_questions_reach_helpers_and_pay_once(new_user):
    asker, helper, other = new_user(), new_user(skills_have=["Python"]), new_user(skills_have=["Guitar"])
    q = asker.http.post("/questions/", json={"title": "Why is my list empty?", "skill": "Python"}).json()
    for _ in range(50):
        if notes := helper.http.get("/notifications/").json():
            break
        time.sleep(0.1)
    assert notes[0]["meta"]["question_id"] == q["id"]
    assert other.http.get("/notifications/").json() == []
    assert [x["id"] for x in helper.http.get("/questions/", params={"show": "for_me"}).json()] == [q["id"]]
    assert other.http.get("/questions/", params={"show": "for_me"}).json() == []
    answered = helper.http.post(f"/questions/{q['id']}/answers", json={"body": "You return too early"}).json()
    url = f"/questions/{q['id']}/accept/{answered['answers'][0]['id']}"
    assert helper.http.post(url).status_code == 404, "only the asker chooses"
    assert asker.http.post(url).json()["solved"]
    assert asker.http.post(url).status_code == 409
    assert helper.http.get("/auth/me").json()["skill_credits"] == 105
    assert helper.http.get("/skills/transactions").json()[0]["other_user"]["name"] == "MindMatch"
    assert helper.http.delete(f"/questions/{q['id']}").status_code == 404
    assert asker.http.delete(f"/questions/{q['id']}").status_code == 200


def test_invitation_note_becomes_the_first_message(new_user):
    a, b = new_user(name="Asha"), new_user()
    r = a.http.post(f"/match-requests/send/{b.id}", json={"note": "Swap SQL for Tamil?"})
    assert b.http.get("/match-requests/incoming").json()[0]["note"] == "Swap SQL for Tamil?"
    b.http.post(f"/match-requests/respond/{r.json()['request_id']}", json={"action": "accept"})
    assert [m["content"] for m in b.http.get(f"/chat/rooms/{a.id}/messages").json()] == ["Swap SQL for Tamil?"]
    assert b.http.get("/chat/rooms").json()[0]["connected"] is True
    assert a.http.delete(f"/match-requests/{b.id}").status_code == 200
    assert a.http.post(f"/chat/rooms/{b.id}/send", json={"content": "hi"}).status_code == 403


def test_a_declined_person_is_not_told_or_shown_again(new_user):
    a, b = new_user(), new_user()
    r = a.http.post(f"/match-requests/send/{b.id}").json()["request_id"]
    b.http.post(f"/match-requests/respond/{r}", json={"action": "decline"})
    assert a.http.get("/notifications/").json() == []
    assert b.id not in [p["id"] for p in a.http.get("/matching/partners").json()]


def test_blocking(server, new_user):
    a, b = new_user(), new_user()
    a.match(b)
    assert a.http.post(f"/safety/block/{b.id}").status_code == 200
    assert a.http.post(f"/safety/block/{a.id}").status_code == 400
    assert b.http.post(f"/chat/rooms/{a.id}/send", json={"content": "hi"}).status_code == 403
    assert b.http.post(f"/match-requests/send/{a.id}").status_code == 404
    for me, them in ((a, b), (b, a)):
        assert them.id not in [p["id"] for p in me.http.get("/matching/partners").json()]
    assert [u["id"] for u in a.http.get("/safety/blocked").json()] == [b.id]
    a.http.delete(f"/safety/block/{b.id}")
    assert a.http.get("/safety/blocked").json() == []
    assert a.http.post(f"/safety/report/{b.id}", json={"reason": "spam"}).status_code == 201
    assert server.db.reports.find_one({"user_id": b.id})["reporter_id"] == a.id


def test_reviews_are_shown(new_user):
    a, b = new_user(name="Asha"), new_user()
    a.match(b)
    a.http.put(f"/sessions/{a.session_with(b).json()['id']}", json={"status": "completed"})
    a.http.post(f"/users/rate/{b.id}", json={"rating": 4, "review": "Clear"})
    assert {"name": "Asha", "rating": 4, "review": "Clear"}.items() <= a.http.get(f"/users/{b.id}/reviews").json()[0].items()
