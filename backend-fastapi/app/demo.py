"""Adds a practice partner for your account, so you can try chat, calls and the study
space on your own computer. Your account must exist first.

    python -m app.demo you@example.com             add one
    python -m app.demo you@example.com --remove    delete it and what you made together
"""
import asyncio
import secrets
import sys

from .config import settings
from .db import client, db
from .realtime import room_id
from .security import hash_password, now
from .serializers import PUBLIC_DEFAULTS

EMAIL = "practice.partner@example.com"


async def remove(me: str) -> None:
    demo = await db.users.find_one({"email": EMAIL, "is_demo": True})
    if not demo:
        return
    uid, space = str(demo["_id"]), room_id(me, str(demo["_id"]))
    await db.match_requests.delete_many({"$or": [{"from_id": uid}, {"to_id": uid}]})
    for collection in (db.cards, db.lessons, db.strokes):
        await collection.delete_many({"space": space})
    await db.spaces.delete_one({"_id": space})
    for collection in (db.messages, db.chat_rooms):
        await collection.delete_many({"room_id": space})
    await db.sessions.delete_many({"$or": [{"host_id": uid}, {"partner_id": uid}]})
    await db.notifications.delete_many({"user_id": uid})
    await db.users.delete_one({"_id": demo["_id"]})


async def main(email: str, removing: bool) -> str:
    if not settings.is_dev:
        return "Practice partners are only for development."
    me = await db.users.find_one({"email": email.strip().lower()})
    if not me:
        return "No account with that email. Create it on the website first."
    uid = str(me["_id"])
    await remove(uid)
    if removing:
        return "Practice partner removed."
    if await db.users.find_one({"email": EMAIL}):
        return f"{EMAIL} already belongs to a normal account, so nothing was changed."
    password = secrets.token_urlsafe(9)
    demo = {**PUBLIC_DEFAULTS, "name": "Ravi (practice)", "email": EMAIL, "phone": "", "is_demo": True,
            "password": await hash_password(password), "bio": "A practice partner for trying MindMatch.",
            "skills_have": (me.get("skills_want") or ["Spoken English (Beginner)"])[:2],
            "skills_want": (me.get("skills_have") or ["Python"])[:2],
            "created_at": now(), "last_seen": now()}
    await db.users.insert_one(demo)
    partner = str(demo["_id"])
    await db.match_requests.insert_one({
        "from_id": partner, "to_id": uid, "pair": room_id(uid, partner), "status": "accepted",
        "note": "", "created_at": now(), "responded_at": now()})
    return (f"Ravi (practice) is now your partner.\nOpen a private window at {settings.frontend_url} and log in as:\n"
            f"  Email:    {EMAIL}\n  Password: {password}")


async def run() -> None:
    args = [a for a in sys.argv[1:] if a != "--remove"]
    print(await main(args[0], "--remove" in sys.argv) if len(args) == 1 else __doc__)
    await client.close()


if __name__ == "__main__":
    asyncio.run(run())
