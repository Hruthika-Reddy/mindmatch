from bson import ObjectId
from fastapi import APIRouter
from fastapi.concurrency import run_in_threadpool

from ..db import db
from ..matching_engine import (compute_match_score, get_match_reasons, how_they_fit,
                               recommend_skills, shared)
from ..security import CurrentUser
from ..serializers import public_user

router = APIRouter()


async def other_users(me: dict) -> list[dict]:
    """Everyone except me and people either of us has blocked."""
    hidden = [ObjectId(i) for i in me.get("blocked", [])]
    return await db.users.find({"_id": {"$nin": [me["_id"], *hidden]}, "blocked": {"$ne": str(me["_id"])}},
                               {"password": 0, "ratings_received": 0}).to_list()


@router.get("/partners")
async def partners(me: CurrentUser):
    my_id, status = str(me["_id"]), {}
    async for r in db.match_requests.find({"$or": [{"from_id": my_id}, {"to_id": my_id}]}):
        sent = r["from_id"] == my_id
        other = r["to_id"] if sent else r["from_id"]
        if r["status"] == "accepted":
            status[other] = "accepted"
        elif r["status"] == "pending":
            status.setdefault(other, "request_sent" if sent else "request_received")
        else:
            status.setdefault(other, "declined")

    others = [u for u in await other_users(me) if status.get(str(u["_id"])) != "declined"]

    def rank():
        scored = sorted(((compute_match_score(me, u), u) for u in others),
                        key=lambda s: s[0], reverse=True)[:60]
        return [{**public_user(u), "match_score": score, "match_reasons": get_match_reasons(me, u),
                 **how_they_fit(me, u),
                 "match_status": status.get(str(u["_id"]))} for score, u in scored]

    return await run_in_threadpool(rank)


@router.get("/skill-recommendations")
async def skill_recommendations(me: CurrentUser):
    return await run_in_threadpool(recommend_skills, me, await other_users(me))


@router.get("/skill-barter")
async def skill_barter(me: CurrentUser):
    others = await other_users(me)

    def rank():
        results = []
        for u in others:
            they_teach = shared(u.get("skills_have", []), me.get("skills_want", []))
            i_teach = shared(me.get("skills_have", []), u.get("skills_want", []))
            if they_teach or i_teach:
                results.append({**public_user(u), "can_teach_you": they_teach,
                                "you_can_teach": i_teach,
                                "barter_score": len(they_teach) + len(i_teach)})
        return sorted(results, key=lambda r: r["barter_score"], reverse=True)[:20]

    return await run_in_threadpool(rank)
