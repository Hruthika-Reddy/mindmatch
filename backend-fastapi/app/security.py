"""Password hashing, login tokens and rate limiting."""
import hashlib
import hmac
import time
from collections import defaultdict, deque
from datetime import datetime, timedelta, timezone
from typing import Annotated

import bcrypt
import jwt
from bson import ObjectId
from fastapi import Depends, HTTPException
from fastapi.concurrency import run_in_threadpool
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer

from .config import settings
from .db import db


def now() -> datetime:
    return datetime.now(timezone.utc)


# bcrypt is deliberately slow, so it runs in a thread to keep the server responsive.
async def hash_password(password: str) -> bytes:
    return await run_in_threadpool(
        bcrypt.hashpw, password.encode(), bcrypt.gensalt(settings.bcrypt_rounds))


async def check_password(password: str, hashed: bytes) -> bool:
    try:
        return await run_in_threadpool(bcrypt.checkpw, password.encode(), hashed)
    except ValueError:  # e.g. longer than bcrypt's 72-byte limit
        return False


def hash_otp(otp: str) -> str:
    return hmac.new(settings.secret_key.encode(), otp.encode(), hashlib.sha256).hexdigest()


def create_token(user: dict) -> str:
    return jwt.encode({
        "user_id": str(user["_id"]),
        # Raised on password reset, which signs out every older token.
        "version": user.get("token_version", 0),
        "iat": now(),
        "exp": now() + timedelta(days=settings.token_days),
    }, settings.secret_key, algorithm="HS256")


async def user_from_token(token: str) -> dict | None:
    try:
        data = jwt.decode(token, settings.secret_key, algorithms=["HS256"])
        user_id = ObjectId(data["user_id"])
    except (jwt.InvalidTokenError, KeyError, TypeError, ValueError):
        return None
    user = await db.users.find_one({"_id": user_id}, {"password": 0, "ratings_received": 0})
    if not user or user.get("token_version", 0) != data.get("version", 0):
        return None
    return user


bearer = HTTPBearer(auto_error=False)


async def current_user(
    credentials: Annotated[HTTPAuthorizationCredentials | None, Depends(bearer)],
) -> dict:
    user = await user_from_token(credentials.credentials) if credentials else None
    if not user:
        raise HTTPException(401, "Please log in again")
    return user


CurrentUser = Annotated[dict, Depends(current_user)]


class RateLimiter:
    """Counts recent attempts in memory. Use Redis if you run several servers."""

    def __init__(self, limit: int, seconds: int):
        self.limit, self.seconds = limit, seconds
        self.hits: dict[str, deque] = defaultdict(deque)

    def _recent(self, key: str) -> deque:
        hits, cutoff = self.hits[key], time.monotonic() - self.seconds
        while hits and hits[0] < cutoff:
            hits.popleft()
        return hits

    def check(self, key: str) -> None:
        if len(self._recent(key)) >= self.limit:
            raise HTTPException(429, "Too many attempts. Please try again later.")

    def record(self, key: str) -> None:
        if len(self.hits) > 10_000:
            for old in [k for k in self.hits if not self._recent(k)]:
                del self.hits[old]
        self._recent(key).append(time.monotonic())

    def clear(self, key: str) -> None:
        self.hits.pop(key, None)
