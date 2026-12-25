import re
from typing import Annotated

from fastapi import APIRouter, HTTPException, Query
from pymongo import ReturnDocument

from ..db import db, to_object_id, users_by_id
from ..schemas import ProfileUpdate, Rating
from ..security import CurrentUser, now
from ..serializers import iso, private_user, public_user

router = APIRouter()


@router.put("/profile")
async def update_profile(body: ProfileUpdate, user: CurrentUser):
    changes = body.model_dump(exclude_unset=True) | {"updated_at": now()}
    updated = await db.users.find_one_and_update(
        {"_id": user["_id"]}, {"$set": changes}, return_document=ReturnDocument.AFTER)
    return private_user(updated)


@router.get("/search")
async def search(user: CurrentUser, q: Annotated[str, Query(max_length=100)] = ""):
    pattern = {"$regex": re.escape(q), "$options": "i"}
    found = db.users.find({
        "_id": {"$ne": user["_id"]},
        "$or": [{"name": pattern}, {"subjects": pattern}, {"skills_have": pattern}],
    }).limit(20)
    return [public_user(u) async for u in found]


@router.get("/{user_id}")
async def get_user(user_id: str, _: CurrentUser):
    user = await db.users.find_one({"_id": to_object_id(user_id)})
    if not user:
        raise HTTPException(404, "User not found")
    return public_user(user)


@router.get("/{user_id}/reviews")
async def reviews(user_id: str, _: CurrentUser):
    user = await db.users.find_one({"_id": to_object_id(user_id)}, {"ratings_received": 1})
    if not user:
        raise HTTPException(404, "User not found")
    given = user.get("ratings_received", [])[::-1][:20]
    authors = await users_by_id(r.get("from_user") for r in given)
    return [{"rating": r.get("rating", 0), "review": r.get("review", ""), "created_at": iso(r.get("created_at")),
             "name": authors.get(r.get("from_user"), {}).get("name", "Deleted user")} for r in given]


@router.post("/rate/{user_id}")
async def rate_user(user_id: str, body: Rating, me: CurrentUser):
    my_id = str(me["_id"])
    if user_id == my_id:
        raise HTTPException(400, "You cannot rate yourself")
    studied_together = await db.sessions.find_one({
        "status": "completed",
        "$or": [{"host_id": my_id, "partner_id": user_id}, {"host_id": user_id, "partner_id": my_id}],
    })
    if not studied_together:
        raise HTTPException(403, "You can rate someone after completing a session with them")

    # $literal stops a review starting with "$" from being read as a database expression.
    rating = {"from_user": my_id, "rating": body.rating, "review": body.review, "created_at": now()}
    await db.users.update_one({"_id": to_object_id(user_id)}, [
        {"$set": {"ratings_received": {"$concatArrays": [
            {"$filter": {"input": {"$ifNull": ["$ratings_received", []]},
                         "cond": {"$ne": ["$$this.from_user", my_id]}}},
            [{"$literal": rating}]]}}},
        {"$set": {"reputation_score": {"$round": [{"$avg": "$ratings_received.rating"}, 2]}}},
        {"$set": {"mentor_tag": {"$and": [{"$gte": ["$reputation_score", 4.5]},
                                          {"$gte": [{"$size": "$ratings_received"}, 5]}]}}},
    ])
    return {"message": "Rating submitted"}
