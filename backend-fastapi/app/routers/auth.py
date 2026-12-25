import secrets
from datetime import timedelta

from fastapi import APIRouter, BackgroundTasks, HTTPException, Request
from pymongo.errors import DuplicateKeyError

from ..db import db, to_object_id
from ..mailer import send_reset_code
from ..schemas import ForgotPassword, Login, Register, ResetPassword
from ..security import (CurrentUser, RateLimiter, check_password, create_token, hash_otp,
                        hash_password, now)
from ..serializers import private_user

router = APIRouter()
login_limit = RateLimiter(limit=10, seconds=15 * 60)
otp_limit = RateLimiter(limit=5, seconds=15 * 60)
MAX_OTP_TRIES = 5


def by_identifier(identifier: str) -> dict:
    # Older accounts may have capital letters in the stored email.
    return {"$or": [{"email": {"$in": [identifier, identifier.lower()]}}, {"phone": identifier}]}


@router.post("/register", status_code=201)
async def register(body: Register):
    taken = [{k: v} for k, v in (("email", body.email), ("phone", body.phone)) if v]
    if await db.users.find_one({"$or": taken}, {"_id": 1}):
        raise HTTPException(409, "Email or phone already registered")
    user = body.model_dump() | {
        "password": await hash_password(body.password),
        "skill_credits": 100, "reputation_score": 0, "total_sessions": 0,
        "ratings_received": [], "is_mentor": False, "mentor_tag": False,
        "online": False, "created_at": now(), "last_seen": now(),
    }
    try:
        await db.users.insert_one(user)
    except DuplicateKeyError:
        raise HTTPException(409, "Email or phone already registered") from None
    return {"token": create_token(user), "user": private_user(user)}


@router.post("/login")
async def login(body: Login, request: Request):
    key = f"{request.client.host if request.client else ''}|{body.identifier.lower()}"
    login_limit.check(key)
    user = await db.users.find_one(by_identifier(body.identifier))
    if not user or not await check_password(body.password, user["password"]):
        login_limit.record(key)
        raise HTTPException(401, "Invalid credentials")
    login_limit.clear(key)
    return {"token": create_token(user), "user": private_user(user)}


@router.get("/me")
async def me(user: CurrentUser):
    return private_user(user)


@router.post("/logout")
async def logout(user: CurrentUser):
    await db.users.update_one({"_id": user["_id"]}, {"$set": {"online": False, "last_seen": now()}})
    return {"message": "Logged out"}


@router.post("/forgot-password")
async def forgot_password(body: ForgotPassword, tasks: BackgroundTasks):
    identifier = body.identifier.lower()
    otp_limit.check(identifier)
    otp_limit.record(identifier)
    user = await db.users.find_one(by_identifier(body.identifier))
    if user:
        otp = f"{secrets.randbelow(1_000_000):06d}"
        await db.password_resets.update_one({"identifier": identifier}, {"$set": {
            "user_id": str(user["_id"]), "otp": hash_otp(otp), "tries": 0, "used": False,
            "expires": now() + timedelta(minutes=15), "created_at": now(),
        }}, upsert=True)
        tasks.add_task(send_reset_code, user, otp)
    # Same answer either way, so this can't be used to find out who has an account.
    return {"message": "If an account exists, a code has been sent."}


@router.post("/reset-password")
async def reset_password(body: ResetPassword):
    # Counting the try and reading the record in one step stops parallel guessing.
    record = await db.password_resets.find_one_and_update(
        {"identifier": body.identifier.lower(), "used": False,
         "expires": {"$gt": now()}, "tries": {"$lt": MAX_OTP_TRIES}},
        {"$inc": {"tries": 1}})
    if not record or not secrets.compare_digest(record["otp"], hash_otp(body.otp)):
        raise HTTPException(400, "Invalid or expired code. Check it or request a new one.")
    claimed = await db.password_resets.update_one(
        {"_id": record["_id"], "used": False, "otp": record["otp"]}, {"$set": {"used": True}})
    if not claimed.modified_count:
        raise HTTPException(400, "Invalid or expired code. Check it or request a new one.")
    await db.users.update_one(
        {"_id": to_object_id(record["user_id"])},
        {"$set": {"password": await hash_password(body.new_password)}, "$inc": {"token_version": 1}})
    return {"message": "Password reset successfully! Please log in with your new password."}
