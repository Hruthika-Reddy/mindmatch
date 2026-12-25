from fastapi import APIRouter, HTTPException
from pymongo.errors import DuplicateKeyError

from ..db import db, to_object_id, users_by_id
from ..realtime import deliver, notify
from ..schemas import Invite, MatchResponse
from ..security import CurrentUser, now
from ..serializers import iso, public_user

router = APIRouter()


def between(a: str, b: str) -> dict:
    return {"$or": [{"from_id": a, "to_id": b}, {"from_id": b, "to_id": a}]}


def other_id(r: dict, me: str) -> str:
    return r["to_id"] if r["from_id"] == me else r["from_id"]


async def with_users(query: dict) -> tuple[list[dict], dict[str, dict]]:
    """Requests whose two users both still exist, plus those users."""
    requests = await db.match_requests.find(query).to_list()
    users = await users_by_id(i for r in requests for i in (r["from_id"], r["to_id"]))
    return [r for r in requests if r["from_id"] in users and r["to_id"] in users], users


@router.post("/send/{to_id}", status_code=201)
async def send(to_id: str, me: CurrentUser, body: Invite = Invite()):
    my_id = str(me["_id"])
    if my_id == to_id:
        raise HTTPException(400, "Cannot match with yourself")
    other = await db.users.find_one({"_id": to_object_id(to_id)}, {"blocked": 1})
    if not other or my_id in other.get("blocked", []) or to_id in me.get("blocked", []):
        raise HTTPException(404, "User not found")
    if await db.match_requests.find_one(between(my_id, to_id)):
        raise HTTPException(409, "Request already exists")
    doc = {"from_id": my_id, "to_id": to_id, "pair": "_".join(sorted([my_id, to_id])),
           "status": "pending", "note": body.note, "created_at": now()}
    try:
        await db.match_requests.insert_one(doc)
    except DuplicateKeyError:
        raise HTTPException(409, "Request already exists") from None
    await notify(to_id, "match_request", f"{me.get('name', 'Someone')} wants to study with you",
                 body.note or "Open the invitation to see what you have in common.",
                 {"from_id": my_id, "request_id": str(doc["_id"])})
    return {"message": "Match request sent", "request_id": str(doc["_id"])}


@router.post("/respond/{request_id}")
async def respond(request_id: str, body: MatchResponse, me: CurrentUser):
    my_id = str(me["_id"])
    status = "accepted" if body.action == "accept" else "declined"
    request = await db.match_requests.find_one_and_update(
        {"_id": to_object_id(request_id), "to_id": my_id, "status": "pending"},
        {"$set": {"status": status, "responded_at": now()}})
    if not request:
        raise HTTPException(404, "Request not found")
    # The sender isn't told about a "no".
    if status == "accepted":
        if request.get("note"):  # the invitation becomes the first message
            await deliver(request["from_id"], my_id, request["note"], sent_at=request["created_at"])
        await notify(request["from_id"], "match_response", f"{me.get('name', 'Someone')} accepted your invitation",
                     "Say hello and pick a time to study.", {"to_id": my_id, "status": status})
    return {"message": f"Request {status}", "status": status}


@router.delete("/{user_id}")
async def remove(user_id: str, me: CurrentUser):
    """Cancel an invitation I sent, or end a connection."""
    my_id = str(me["_id"])
    gone = await db.match_requests.delete_one({"$or": [
        {"from_id": my_id, "to_id": user_id, "status": "pending"},
        {"status": "accepted", **between(my_id, user_id)}]})
    if not gone.deleted_count:
        raise HTTPException(404, "Request not found")
    return {"message": "Removed"}


@router.get("/incoming")
async def incoming(me: CurrentUser):
    requests, users = await with_users({"to_id": str(me["_id"]), "status": "pending"})
    return [{"id": str(r["_id"]), "from_user": public_user(users[r["from_id"]]),
             "note": r.get("note", ""), "created_at": iso(r["created_at"])} for r in requests]


@router.get("/outgoing")
async def outgoing(me: CurrentUser):
    requests, users = await with_users({"from_id": str(me["_id"]), "status": "pending"})
    return [{"id": str(r["_id"]), "to_user": public_user(users[r["to_id"]]),
             "created_at": iso(r["created_at"]), "status": r["status"]} for r in requests]


@router.get("/accepted")
async def accepted(me: CurrentUser):
    my_id = str(me["_id"])
    requests, users = await with_users(
        {"$or": [{"from_id": my_id}, {"to_id": my_id}], "status": "accepted"})
    # The frontend expects `to_user` to be the partner, whoever sent the request.
    return [{"id": str(r["_id"]), "from_user": public_user(users[r["from_id"]]),
             "to_user": public_user(users[other_id(r, my_id)]),
             "responded_at": iso(r.get("responded_at")), "status": "accepted"} for r in requests]


@router.get("/my-matches")
async def my_matches(me: CurrentUser):
    return [{"id": r["id"], "partner": r["to_user"], "matched_at": r["responded_at"]}
            for r in await accepted(me)]


@router.get("/status/{user_id}")
async def status(user_id: str, me: CurrentUser):
    my_id = str(me["_id"])
    request = await db.match_requests.find_one(between(my_id, user_id))
    if not request:
        return {"status": "none"}
    return {"status": request["status"], "id": str(request["_id"]),
            "is_sender": request["from_id"] == my_id}
