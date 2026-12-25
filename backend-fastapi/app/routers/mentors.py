from fastapi import APIRouter

from ..db import db
from ..security import CurrentUser
from ..serializers import public_user

router = APIRouter()


@router.get("/")
async def mentors(_: CurrentUser):
    return [public_user(m) async for m in
            db.users.find({"mentor_tag": True}).sort("reputation_score", -1).limit(100)]
