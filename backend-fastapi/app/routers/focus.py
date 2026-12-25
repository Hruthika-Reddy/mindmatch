"""Focus rooms, study time, streaks and the weekly leaderboard."""
import secrets
from datetime import datetime, timedelta, timezone
from typing import Annotated

from fastapi import APIRouter, HTTPException, Query

from ..db import db, users_by_id
from ..focus_rooms import OPEN_ROOMS, members_of, occupied
from ..schemas import NewRoom
from ..security import CurrentUser, now

router = APIRouter()
TzOffset = Annotated[int, Query(ge=-840, le=840, description="Minutes behind UTC, as in JavaScript")]


def room_out(room: dict) -> dict:
    return {"id": room["_id"], "name": room["name"], "topic": room.get("topic", ""),
            "focus": room["focus"], "rest": room["rest"], "private": room.get("private", False),
            "started_at": room["started_at"].isoformat(), "server_now": now().isoformat(),
            "members": members_of(room["_id"])}


@router.get("/rooms")
async def rooms(_: CurrentUser):
    """Rooms that are always open, then other public rooms that are new or have someone in them."""
    found = await db.rooms.find({"private": False, "$or": [
        {"_id": {"$in": occupied()}}, {"started_at": {"$gt": now() - timedelta(minutes=30)}},
    ]}).sort("started_at", -1).limit(50).to_list()
    return [room_out(r) for r in [*OPEN_ROOMS.values(), *found]]


@router.post("/rooms", status_code=201)
async def create_room(body: NewRoom, me: CurrentUser):
    room = {"_id": secrets.token_urlsafe(8), **body.model_dump(), "owner_id": str(me["_id"]),
            "started_at": now()}
    await db.rooms.insert_one(room)
    return room_out(room)


@router.get("/rooms/{room_id}")
async def get_room(room_id: str, _: CurrentUser):
    room = OPEN_ROOMS.get(room_id) or await db.rooms.find_one({"_id": room_id})
    if not room:
        raise HTTPException(404, "This room doesn't exist any more")
    return room_out(room)


def streak_length(days: set, today) -> int:
    """Active days in the current run. One missed day doesn't break it; two in a row do."""
    count, day, missed = 0, today, 0
    # Today isn't over, so not having studied yet doesn't count as a miss.
    if today not in days:
        day -= timedelta(days=1)
    while missed < 2:
        if day in days:
            count, missed = count + 1, 0
        else:
            missed += 1
        day -= timedelta(days=1)
    return count


@router.get("/stats")
async def stats(me: CurrentUser, tz_offset: TzOffset = 0):
    zone = timezone(timedelta(minutes=-tz_offset))
    today = datetime.now(zone).date()
    monday = today - timedelta(days=today.weekday())
    seconds: dict = {}
    async for log in db.focus_log.find({"user_id": str(me["_id"]),
                                        "created_at": {"$gt": now() - timedelta(days=400)}}):
        day = log["created_at"].astimezone(zone).date()
        seconds[day] = seconds.get(day, 0) + log["seconds"]
    active = {d for d, s in seconds.items() if s >= 60}
    return {
        "today_minutes": seconds.get(today, 0) // 60,
        "week": [seconds.get(monday + timedelta(days=i), 0) // 60 for i in range(7)],
        "weekday": today.weekday(),
        "weekly_goal": me.get("weekly_goal", 300),
        "streak": streak_length(active, today),
        "studied_today": today in active,
        "total_minutes": sum(seconds.values()) // 60,
        "answers_accepted": await db.questions.count_documents({"accepted_by": str(me["_id"])}),
    }


@router.get("/leaderboard")
async def leaderboard(me: CurrentUser):
    """Most minutes in the last 7 days."""
    rows = await (await db.focus_log.aggregate([
        {"$match": {"created_at": {"$gt": now() - timedelta(days=7)}}},
        {"$group": {"_id": "$user_id", "seconds": {"$sum": "$seconds"}}},
        {"$match": {"seconds": {"$gte": 60}}}, {"$sort": {"seconds": -1, "_id": 1}}, {"$limit": 10},
    ])).to_list()
    users = await users_by_id(r["_id"] for r in rows)
    return [{"id": r["_id"], "name": users[r["_id"]].get("name", ""),
             "avatar": users[r["_id"]].get("avatar", ""), "minutes": r["seconds"] // 60,
             "is_me": r["_id"] == str(me["_id"])} for r in rows if r["_id"] in users]
