from fastapi import APIRouter

from ..db import db
from ..security import CurrentUser
from .skills import skill_counts

router = APIRouter()


@router.get("/dashboard")
async def dashboard(me: CurrentUser):
    uid = str(me["_id"])
    return {
        "total_users": await db.users.count_documents({}),
        "my_sessions": await db.sessions.count_documents({"$or": [{"host_id": uid}, {"partner_id": uid}]}),
        "skill_credits": me.get("skill_credits", 100),
        "top_skills": await skill_counts(limit=10),
        "reputation": me.get("reputation_score", 0),
    }
