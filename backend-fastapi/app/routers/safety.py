from fastapi import APIRouter, HTTPException

from ..db import db, to_object_id, users_by_id
from ..schemas import Report
from ..security import CurrentUser, now
from .match_requests import between

router = APIRouter()


@router.get("/blocked")
async def blocked(me: CurrentUser):
    users = await users_by_id(me.get("blocked", []))
    return [{"id": i, "name": u.get("name", ""), "avatar": u.get("avatar", "")} for i, u in users.items()]


@router.post("/block/{user_id}")
async def block(user_id: str, me: CurrentUser):
    """Ends the connection and hides each person from the other. They aren't told."""
    my_id = str(me["_id"])
    if user_id == my_id:
        raise HTTPException(400, "You can't block yourself")
    if user_id not in await users_by_id([user_id]):
        raise HTTPException(404, "User not found")
    await db.users.update_one({"_id": me["_id"]}, {"$addToSet": {"blocked": user_id}})
    await db.match_requests.delete_many(between(my_id, user_id))
    return {"message": "Blocked"}


@router.delete("/block/{user_id}")
async def unblock(user_id: str, me: CurrentUser):
    await db.users.update_one({"_id": me["_id"]}, {"$pull": {"blocked": user_id}})
    return {"message": "Unblocked"}


@router.post("/report/{user_id}", status_code=201)
async def report(user_id: str, body: Report, me: CurrentUser):
    """Saved in the `reports` collection for the site owner to review."""
    if not await db.users.find_one({"_id": to_object_id(user_id)}, {"_id": 1}):
        raise HTTPException(404, "User not found")
    await db.reports.insert_one({"user_id": user_id, "reporter_id": str(me["_id"]), **body.model_dump(),
                                 "status": "open", "created_at": now()})
    return {"message": "Report saved"}
