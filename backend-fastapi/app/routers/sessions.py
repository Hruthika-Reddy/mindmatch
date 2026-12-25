from datetime import datetime, timedelta, timezone

from fastapi import APIRouter, HTTPException

from ..db import are_connected, db, to_object_id, users_by_id
from ..realtime import notify
from ..schemas import NewSession, SessionStatus
from ..security import CurrentUser, now
from ..serializers import iso

router = APIRouter()
EARLY = timedelta(minutes=15)  # people sometimes start a little before the planned time


def starts_at(s: dict) -> datetime:
    at = datetime.fromisoformat(s["scheduled_at"])
    return at if at.tzinfo else at.replace(tzinfo=timezone.utc)


def partner_of(s: dict, uid: str) -> str:
    return s["partner_id"] if s["host_id"] == uid else s["host_id"]


def session_out(s: dict, uid: str, partner: dict | None) -> dict:
    return {
        "id": str(s["_id"]), "subject": s.get("subject", ""),
        "scheduled_at": iso(s.get("scheduled_at")), "duration": s.get("duration", 60),
        "status": s.get("status", "scheduled"), "notes": s.get("notes", ""),
        "is_host": s["host_id"] == uid,
        "partner": {"id": str(partner["_id"]), "name": partner.get("name", ""),
                    "avatar": partner.get("avatar", "")} if partner else None,
    }


@router.post("/", status_code=201)
async def create(body: NewSession, me: CurrentUser):
    uid = str(me["_id"])
    partner = (await users_by_id([body.partner_id])).get(body.partner_id)
    if not partner or not await are_connected(uid, body.partner_id):
        raise HTTPException(403, "You can only schedule sessions with people you're connected with")
    # Stored as text, like the sessions created by the first version of the app.
    session = {**body.model_dump(), "scheduled_at": body.scheduled_at.isoformat(),
               "host_id": uid, "status": "scheduled", "created_at": now()}
    await db.sessions.insert_one(session)
    await notify(body.partner_id, "session", "New study session",
                 f"{me.get('name', 'Someone')} scheduled a session on {body.subject}",
                 {"session_id": str(session["_id"])})
    return session_out(session, uid, partner)


@router.get("/")
async def list_sessions(me: CurrentUser):
    uid = str(me["_id"])
    found = await db.sessions.find(
        {"$or": [{"host_id": uid}, {"partner_id": uid}]}).sort("scheduled_at", -1).to_list()
    users = await users_by_id(partner_of(s, uid) for s in found)
    return [session_out(s, uid, users.get(partner_of(s, uid))) for s in found]


@router.put("/{session_id}")
async def update_status(session_id: str, body: SessionStatus, me: CurrentUser):
    uid = str(me["_id"])
    # Matching on "scheduled" means a session can only be completed, and counted, once.
    mine = {"_id": to_object_id(session_id), "status": "scheduled",
            "$or": [{"host_id": uid}, {"partner_id": uid}]}
    session = await db.sessions.find_one(mine)
    if session and body.status == "completed" and starts_at(session) > now() + EARLY:
        raise HTTPException(400, "This session hasn't started yet")
    session = session and await db.sessions.find_one_and_update(
        mine, {"$set": {"status": body.status, "updated_at": now()}})
    if not session:
        raise HTTPException(404, "Session not found or already closed")
    if body.status == "completed":
        ids = [u["_id"] for u in (await users_by_id([session["host_id"], session["partner_id"]])).values()]
        await db.users.update_many({"_id": {"$in": ids}}, {"$inc": {"total_sessions": 1}})
    await notify(partner_of(session, uid), "session", f"Session {body.status}",
                 f"{me.get('name', 'Someone')} marked “{session.get('subject', '')}” as {body.status}",
                 {"session_id": session_id})
    return {"message": "Updated", "status": body.status}
