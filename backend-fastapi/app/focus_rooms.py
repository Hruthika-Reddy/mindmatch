"""Who is in which focus room right now, and how long they studied.

The timer is worked out from the time the room started, so everyone sees the same
countdown and nobody has to run it. Study time is measured here, not sent by the
browser, so it can't be made up. Members are kept in memory: this needs one server
process (or Redis, if you run several).
"""
from datetime import datetime, timezone

from .db import db
from .security import now

EPOCH = datetime(2026, 1, 1, tzinfo=timezone.utc)
OPEN_ROOMS = {r["_id"]: {**r, "private": False, "started_at": EPOCH} for r in (
    {"_id": "library", "name": "The library", "topic": "Quiet study on anything", "focus": 25, "rest": 5},
    {"_id": "deep-work", "name": "Deep work", "topic": "Long stretches for hard topics", "focus": 50, "rest": 10},
    {"_id": "exam-hall", "name": "Exam hall", "topic": "Mock tests and timed practice", "focus": 60, "rest": 15},
)}

# connection id → {"room": room, "user_id", "name", "avatar", "goal", "joined_at"}
present: dict[str, dict] = {}


def members_of(room_id: str) -> list[dict]:
    return [{"id": p["user_id"], "name": p["name"], "avatar": p["avatar"], "goal": p["goal"],
             "joined_at": p["joined_at"].isoformat()}
            for p in present.values() if p["room"]["_id"] == room_id]


def occupied() -> list[str]:
    return list({p["room"]["_id"] for p in present.values()})


def in_focus(room: dict, at: datetime) -> bool:
    minutes = (at - room["started_at"]).total_seconds() / 60
    return minutes % (room["focus"] + room["rest"]) < room["focus"]


def focus_seconds(room: dict, start: datetime, end: datetime) -> int:
    """Seconds of focus time, leaving out breaks, between two moments."""
    focus, cycle = room["focus"] * 60, (room["focus"] + room["rest"]) * 60

    def until(moment):
        full, part = divmod((moment - room["started_at"]).total_seconds(), cycle)
        return full * focus + min(part, focus)

    return max(0, round(until(end) - until(start)))


async def leave(sid: str) -> dict | None:
    """Take someone out of their room and save their study time."""
    member = present.pop(sid, None)
    if not member:
        return None
    seconds = focus_seconds(member["room"], member["joined_at"], now())
    if seconds >= 10:
        await db.focus_log.insert_one({
            "user_id": member["user_id"], "room_id": member["room"]["_id"],
            "goal": member["goal"], "seconds": seconds, "created_at": now()})
    return member
