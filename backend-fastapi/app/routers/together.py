"""The study space two partners share: a board, a fair-split timer, flashcards and lessons.

Drawing is sent over the live connection (see realtime.py); everything else is here.
"""
from datetime import timedelta
from uuid import uuid4

from fastapi import APIRouter, HTTPException
from pymongo import ReturnDocument

from ..db import are_connected, db, to_object_id
from ..realtime import SPACES, notify, room_id, sio
from ..schemas import NewCard, NewLesson, NewSwap
from ..security import CurrentUser, now
from ..serializers import iso

router = APIRouter()
MAX_CARDS = 300


async def open_space(me: dict, partner_id: str) -> tuple[str, str]:
    """My id and the space's id. Only connected partners share a space."""
    uid = str(me["_id"])
    if not await are_connected(uid, partner_id):
        raise HTTPException(403, "You can only study together with your partners")
    return uid, room_id(uid, partner_id)


async def changed(space: str) -> None:
    """Tell anyone in the space to load it again."""
    await sio.emit("space_changed", {"space": space}, room=f"space:{space}")


def is_here(space: str, user_id: str) -> bool:
    return any(s == space and u == user_id for s, u, _ in SPACES.values())


def swap_out(swap: dict | None) -> dict | None:
    return swap and {**swap, "started_at": iso(swap["started_at"])}


@router.get("/{partner_id}")
async def get_space(partner_id: str, me: CurrentUser):
    _, space = await open_space(me, partner_id)
    doc = await db.spaces.find_one({"_id": space}) or {}
    cards = await db.cards.find({"space": space}).sort("created_at", 1).to_list()
    lessons = await db.lessons.find({"space": space}).sort("created_at", -1).limit(100).to_list()
    strokes = await db.strokes.find({"space": space}).sort("_id", 1).to_list()
    return {
        "swap": swap_out(doc.get("swap")), "server_now": iso(now()),
        "cards": [{"id": str(c["_id"]), "front": c["front"], "back": c["back"], "by": c["by"]} for c in cards],
        "lessons": [{"id": str(x["_id"]), "by": x["by"], "skill": x["skill"], "text": x["text"],
                     "swap_id": x["swap_id"], "confirmed": x["confirmed"],
                     "created_at": iso(x["created_at"])} for x in lessons],
        "strokes": [s["stroke"] for s in strokes],
    }


@router.post("/{partner_id}/knock")
async def knock(partner_id: str, me: CurrentUser):
    """Ask the partner to come to the space. At most one notification every 2 minutes."""
    uid, space = await open_space(me, partner_id)
    if not is_here(space, partner_id):
        recent = await db.notifications.find_one({
            "user_id": partner_id, "type": "space", "meta.from_id": uid,
            "created_at": {"$gt": now() - timedelta(minutes=2)}})
        if not recent:
            await notify(partner_id, "space", f"{me.get('name', 'Someone')} is ready to study",
                         "Join them in your study space.", {"from_id": uid})
    return {"message": "Asked"}


@router.post("/{partner_id}/swap", status_code=201)
async def start_swap(partner_id: str, body: NewSwap, me: CurrentUser):
    uid, space = await open_space(me, partner_id)
    turns = [{"teacher": uid, "skill": body.i_teach}, {"teacher": partner_id, "skill": body.they_teach}]
    if not body.me_first:
        turns.reverse()
    swap = {"id": uuid4().hex, "started_at": now(), "minutes": body.minutes,
            "turns": [t for t in turns if t["skill"]]}
    await db.spaces.update_one({"_id": space}, {"$set": {"swap": swap}}, upsert=True)
    await changed(space)
    if not is_here(space, partner_id):
        await notify(partner_id, "space", f"{me.get('name', 'Someone')} started a swap with you",
                     " and ".join(t["skill"] for t in swap["turns"]), {"from_id": uid})
    return swap_out(swap)


@router.delete("/{partner_id}/swap")
async def end_swap(partner_id: str, me: CurrentUser):
    _, space = await open_space(me, partner_id)
    await db.spaces.update_one({"_id": space}, {"$unset": {"swap": ""}})
    await changed(space)
    return {"message": "Ended"}


@router.post("/{partner_id}/cards", status_code=201)
async def add_card(partner_id: str, body: NewCard, me: CurrentUser):
    uid, space = await open_space(me, partner_id)
    if await db.cards.count_documents({"space": space}) >= MAX_CARDS:
        raise HTTPException(400, "You two have a lot of cards. Delete some first.")
    await db.cards.insert_one({"space": space, "by": uid, "front": body.front, "back": body.back,
                               "created_at": now()})
    await changed(space)
    return {"message": "Added"}


@router.delete("/{partner_id}/cards/{card_id}")
async def delete_card(partner_id: str, card_id: str, me: CurrentUser):
    _, space = await open_space(me, partner_id)
    await db.cards.delete_one({"_id": to_object_id(card_id), "space": space})
    await changed(space)
    return {"message": "Deleted"}


@router.post("/{partner_id}/lessons", status_code=201)
async def add_lesson(partner_id: str, body: NewLesson, me: CurrentUser):
    """What the learner says they learned, in their own words, for the teacher to check."""
    uid, space = await open_space(me, partner_id)
    await db.lessons.insert_one({"space": space, "by": uid, "skill": body.skill, "text": body.text,
                                 "swap_id": body.swap_id, "confirmed": False, "created_at": now()})
    await changed(space)
    if not is_here(space, partner_id):
        await notify(partner_id, "space", f"{me.get('name', 'Someone')} wrote what you taught them",
                     body.text[:120], {"from_id": uid})
    return {"message": "Saved"}


@router.post("/{partner_id}/lessons/{lesson_id}/confirm")
async def confirm_lesson(partner_id: str, lesson_id: str, me: CurrentUser):
    """Only the one who taught it can say it's right."""
    _, space = await open_space(me, partner_id)
    lesson = await db.lessons.find_one_and_update(
        {"_id": to_object_id(lesson_id), "space": space, "by": partner_id},
        {"$set": {"confirmed": True}}, return_document=ReturnDocument.AFTER)
    if not lesson:
        raise HTTPException(404, "Not found")
    await changed(space)
    return {"message": "Confirmed"}
