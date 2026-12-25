from typing import Annotated

from bson import ObjectId
from fastapi import APIRouter, HTTPException, Query
from fastapi.concurrency import run_in_threadpool

from ..db import db, to_object_id, users_by_id
from ..matching_engine import suggest
from ..realtime import notify
from ..schemas import CreditRequest, Transfer
from ..security import CurrentUser, now
from ..serializers import iso

router = APIRouter()


async def get_recipient(user_id: str, me: dict) -> dict:
    if user_id == str(me["_id"]):
        raise HTTPException(400, "Choose another user")
    user = await db.users.find_one({"_id": to_object_id(user_id)}, {"name": 1})
    if not user:
        raise HTTPException(404, "Recipient not found")
    return user


def for_skill(skill: str) -> str:
    return f" for teaching {skill}" if skill else ""


@router.post("/transfer")
async def transfer(body: Transfer, me: CurrentUser):
    recipient = await get_recipient(body.to_user_id, me)
    # Checking the balance and taking the credits is one step, so sending twice
    # at the same moment can't spend the same credits twice.
    paid = await db.users.update_one(
        {"_id": me["_id"], "skill_credits": {"$gte": body.amount}},
        {"$inc": {"skill_credits": -body.amount}})
    if not paid.modified_count:
        raise HTTPException(400, f"Insufficient credits (you have {me.get('skill_credits', 0)})")
    received = await db.users.update_one(
        {"_id": recipient["_id"]}, {"$inc": {"skill_credits": body.amount}})
    if not received.modified_count:
        await db.users.update_one({"_id": me["_id"]}, {"$inc": {"skill_credits": body.amount}})
        raise HTTPException(404, "Recipient not found")

    name = me.get("name", "Someone")
    await db.transactions.insert_one({
        "from_id": str(me["_id"]), "to_id": body.to_user_id,
        "from_name": name, "to_name": recipient.get("name", "Unknown"),
        "amount": body.amount, "reason": body.reason, "skill": body.skill, "created_at": now()})
    await notify(body.to_user_id, "credits_received", "Credits received",
                 f"{name} sent you {body.amount} skill credits{for_skill(body.skill)}",
                 {"from_id": str(me["_id"]), "amount": body.amount})
    return {"message": f"Successfully sent {body.amount} credits to {recipient.get('name')}",
            "amount": body.amount}


@router.post("/request-credits")
async def request_credits(body: CreditRequest, me: CurrentUser):
    await get_recipient(body.from_user_id, me)
    await notify(body.from_user_id, "credits_request", "Credits requested",
                 f"{me.get('name', 'Someone')} is requesting {body.amount} credits{for_skill(body.skill)}",
                 {"requester_id": str(me["_id"]), "amount": body.amount, "skill": body.skill})
    return {"message": "Credit request notification sent"}


@router.get("/transactions")
async def transactions(me: CurrentUser):
    uid = str(me["_id"])
    # Early records used from/to instead of from_id/to_id.
    rows = await db.transactions.find({"$or": [
        {"from_id": uid}, {"to_id": uid}, {"from": uid}, {"to": uid},
    ]}).sort("created_at", -1).limit(100).to_list()

    parsed = []
    for t in rows:
        sender, receiver = t.get("from_id") or t.get("from", ""), t.get("to_id") or t.get("to", "")
        sent = sender == uid
        parsed.append((t, sent, str(receiver if sent else sender), t.get("to_name" if sent else "from_name")))
    missing = await users_by_id(i for _, _, i, name in parsed if not name and ObjectId.is_valid(i))

    result = []
    for t, sent, other, name in parsed:
        name = name or missing.get(other, {}).get("name", "Unknown")
        result.append({
            "id": str(t["_id"]), "direction": "sent" if sent else "received",
            "amount": t.get("amount", 0), "reason": t.get("reason", "Skill exchange"),
            "skill": t.get("skill", ""), "other_user": {"name": name, "id": other},
            "other_name": name, "created_at": iso(t.get("created_at"))})
    return result


@router.get("/suggest")
async def suggest_skills(q: Annotated[str, Query(max_length=60)] = ""):
    """Skills that fit what someone is typing. Open to visitors, for the home page."""
    return await run_in_threadpool(suggest, q)


async def skill_counts(limit: int | None = None) -> list[dict]:
    pipeline = [{"$unwind": "$skills_have"},
                {"$group": {"_id": "$skills_have", "count": {"$sum": 1}}},
                {"$sort": {"count": -1, "_id": 1}}]
    if limit:
        pipeline.append({"$limit": limit})
    return [{"skill": s["_id"], "count": s["count"]} async for s in await db.users.aggregate(pipeline)]


@router.get("/all")
async def all_skills(_: CurrentUser):
    return await skill_counts()
