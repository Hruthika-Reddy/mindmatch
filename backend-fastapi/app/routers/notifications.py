from fastapi import APIRouter

from ..db import db, to_object_id
from ..schemas import MarkRead
from ..security import CurrentUser
from ..serializers import notification_out

router = APIRouter()


@router.get("/")
async def list_notifications(me: CurrentUser):
    found = db.notifications.find({"user_id": str(me["_id"])}).sort("created_at", -1).limit(50)
    return [notification_out(n) async for n in found]


@router.get("/unread-count")
async def unread_count(me: CurrentUser):
    return {"count": await db.notifications.count_documents({"user_id": str(me["_id"]), "read": False})}


@router.post("/mark-read")
async def mark_read(body: MarkRead, me: CurrentUser):
    query = {"user_id": str(me["_id"])}
    if body.notification_id:
        query["_id"] = to_object_id(body.notification_id)
    await db.notifications.update_many(query, {"$set": {"read": True}})
    return {"message": "Marked read"}


@router.delete("/delete/{notification_id}")
async def delete(notification_id: str, me: CurrentUser):
    await db.notifications.delete_one({"_id": to_object_id(notification_id), "user_id": str(me["_id"])})
    return {"message": "Deleted"}
