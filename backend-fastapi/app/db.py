"""MongoDB connection (PyMongo's async client) and indexes."""
import logging

from bson import ObjectId
from bson.errors import InvalidId
from fastapi import HTTPException
from pymongo import ASCENDING, DESCENDING, AsyncMongoClient
from pymongo.errors import OperationFailure

from .config import settings

log = logging.getLogger("mindmatch")

client = AsyncMongoClient(settings.mongo_uri, tz_aware=True, serverSelectionTimeoutMS=5000)
db = client.get_default_database("mindmatch")


async def create_indexes() -> None:
    wanted = [
        (db.users, [("email", ASCENDING)],
         {"unique": True, "partialFilterExpression": {"email": {"$gt": ""}}}),
        (db.users, [("phone", ASCENDING)],
         {"unique": True, "partialFilterExpression": {"phone": {"$gt": ""}}}),
        # `pair` is the two user ids sorted, so A→B and B→A can't both exist.
        (db.match_requests, [("pair", ASCENDING)],
         {"unique": True, "partialFilterExpression": {"pair": {"$exists": True}}}),
        (db.messages, [("room_id", ASCENDING), ("created_at", DESCENDING)], {}),
        (db.chat_rooms, [("room_id", ASCENDING)], {"unique": True}),
        (db.notifications, [("user_id", ASCENDING), ("created_at", DESCENDING)], {}),
        (db.focus_log, [("user_id", ASCENDING), ("created_at", DESCENDING)], {}),
        (db.focus_log, [("created_at", DESCENDING)], {}),
        (db.questions, [("created_at", DESCENDING)], {}),
        (db.questions, [("author_id", ASCENDING)], {}),
        (db.tasks, [("user_id", ASCENDING), ("done", ASCENDING)], {}),
        (db.strokes, [("space", ASCENDING)], {}),
        (db.cards, [("space", ASCENDING)], {}),
        (db.lessons, [("space", ASCENDING)], {}),
        (db.password_resets, [("identifier", ASCENDING)], {}),
    ]
    for collection, keys, options in wanted:
        try:
            await collection.create_index(keys, **options)
        except OperationFailure as exc:
            # Usually duplicates left in older data. The app still works.
            log.warning("Could not create index on %s: %s", collection.name, exc)


def to_object_id(value: str) -> ObjectId:
    try:
        return ObjectId(value)
    except (InvalidId, TypeError):
        raise HTTPException(404, "Not found") from None


async def are_connected(a: str, b: str) -> bool:
    """Has either accepted the other's invitation?"""
    return bool(await db.match_requests.find_one({"status": "accepted", "$or": [
        {"from_id": a, "to_id": b}, {"from_id": b, "to_id": a}]}, {"_id": 1}))


async def users_by_id(ids) -> dict[str, dict]:
    """Fetch many users in one query instead of one query per user."""
    object_ids = [ObjectId(i) for i in set(ids) if i and ObjectId.is_valid(i)]
    cursor = db.users.find({"_id": {"$in": object_ids}}, {"password": 0, "ratings_received": 0})
    return {str(u["_id"]): u async for u in cursor}
