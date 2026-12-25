import uuid
from pathlib import Path
from typing import Annotated

from fastapi import APIRouter, HTTPException, Query, UploadFile
from fastapi.responses import FileResponse

from ..config import settings
from ..db import are_connected, db, to_object_id, users_by_id
from ..realtime import deliver, room_id
from ..schemas import NewMessage
from ..security import CurrentUser
from ..serializers import iso, message_out

router = APIRouter()
IMAGES = {"png", "jpg", "jpeg", "gif", "webp"}
# No HTML or SVG: a browser would run scripts inside them.
ALLOWED = IMAGES | {"pdf", "doc", "docx", "txt", "zip", "ppt", "pptx", "xls", "xlsx", "csv", "heic"}
PAGE_SIZE = 50


async def require_user(user_id: str) -> None:
    if not await db.users.find_one({"_id": to_object_id(user_id)}, {"_id": 1}):
        raise HTTPException(404, "User not found")


async def mark_room_read(room: str, my_id: str) -> None:
    await db.messages.update_many(
        {"room_id": room, "sender_id": {"$ne": my_id}, "read": False}, {"$set": {"read": True}})


@router.get("/rooms")
async def rooms(me: CurrentUser):
    uid = str(me["_id"])
    found = await db.chat_rooms.find(
        {"$or": [{"user1": uid}, {"user2": uid}]}).sort("last_message_at", -1).to_list()
    unread = {r["_id"]: r["count"] async for r in await db.messages.aggregate([
        {"$match": {"room_id": {"$in": [r["room_id"] for r in found]},
                    "sender_id": {"$ne": uid}, "read": False}},
        {"$group": {"_id": "$room_id", "count": {"$sum": 1}}}])}

    def partner(r):
        return r["user2"] if r["user1"] == uid else r["user1"]

    users = await users_by_id(partner(r) for r in found)
    connected = {i async for m in db.match_requests.find({"status": "accepted", "$or": [{"from_id": uid}, {"to_id": uid}]})
                 for i in (m["from_id"], m["to_id"])}
    hidden = me.get("blocked", [])
    return [{
        "room_id": r["room_id"],
        "other_user": {"id": partner(r), "name": u.get("name", ""), "avatar": u.get("avatar", ""),
                       "online": u.get("online", False), "mentor_tag": u.get("mentor_tag", False)},
        "last_message": r.get("last_message", ""),
        "last_message_at": iso(r.get("last_message_at")),
        "connected": partner(r) in connected,
        "unread_count": unread.get(r["room_id"], 0),
    } for r in found if (u := users.get(partner(r))) and partner(r) not in hidden]


@router.get("/rooms/{other_id}/messages")
async def messages(other_id: str, me: CurrentUser, page: Annotated[int, Query(ge=1)] = 1):
    await require_user(other_id)
    uid = str(me["_id"])
    room = room_id(uid, other_id)
    await mark_room_read(room, uid)
    found = await db.messages.find({"room_id": room}).sort("created_at", -1) \
        .skip((page - 1) * PAGE_SIZE).limit(PAGE_SIZE).to_list()
    return [message_out(m) for m in reversed(found)]


@router.post("/rooms/{other_id}/read")
async def mark_read(other_id: str, me: CurrentUser):
    uid = str(me["_id"])
    await mark_room_read(room_id(uid, other_id), uid)
    return {"message": "Marked read"}


@router.post("/rooms/{other_id}/send", status_code=201)
async def send(other_id: str, body: NewMessage, me: CurrentUser):
    uid = str(me["_id"])
    if other_id == uid:
        raise HTTPException(400, "You cannot message yourself")
    if not await are_connected(uid, other_id):
        raise HTTPException(403, "You can message people once they accept your invitation")
    # The conversation list shows unread messages, so they don't also go in the notification list.
    return await deliver(uid, other_id, body.content, body.type, body.file_url, body.file_name)


@router.post("/upload")
async def upload(file: UploadFile, _: CurrentUser):
    name = file.filename or "file"
    ext = Path(name).suffix.lower().lstrip(".")
    if ext not in ALLOWED:
        raise HTTPException(400, "This file type is not allowed")
    limit = settings.max_upload_mb * 1024 * 1024
    data = await file.read(limit + 1)
    if len(data) > limit:
        raise HTTPException(413, f"File is larger than {settings.max_upload_mb} MB")
    stored = f"{uuid.uuid4().hex}.{ext}"
    (settings.upload_dir / stored).write_bytes(data)
    return {"file_url": f"/api/chat/files/{stored}", "file_name": name}


@router.get("/files/{filename}")
async def serve_file(filename: str):
    # <img> tags can't send a login token, so the random 128-bit name is the key.
    path = settings.upload_dir / Path(filename).name
    if Path(filename).name != filename or not path.is_file():
        raise HTTPException(404, "File not found")
    inline = path.suffix.lstrip(".") in IMAGES
    return FileResponse(path, filename=filename, headers={"X-Content-Type-Options": "nosniff"},
                        content_disposition_type="inline" if inline else "attachment")
