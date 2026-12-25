"""MindMatch API. Run with: uvicorn app.main:app --port 5000 --reload"""
import asyncio
from contextlib import asynccontextmanager

import socketio
from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from starlette.exceptions import HTTPException

from . import focus_rooms, matching_engine
from .config import settings
from .db import client, create_indexes, db
from .realtime import SPACES, leave_space, sio
from .routers import (analytics, auth, chat, focus, match_requests, matching, mentors,
                      notifications, questions, safety, sessions, skills, tasks, together, users)


@asynccontextmanager
async def lifespan(_: FastAPI):
    settings.upload_dir.mkdir(parents=True, exist_ok=True)
    await create_indexes()
    # Nobody is connected yet; clear flags left over from a crash.
    await db.users.update_many({"online": True}, {"$set": {"online": False}})
    # In the background: the app is usable at once, and matches by words until this is done.
    loading = asyncio.create_task(asyncio.to_thread(matching_engine.load_ai_model)) \
        if settings.ai_matching else None
    yield
    for sid in list(focus_rooms.present):  # save the study time of anyone still in a room
        await focus_rooms.leave(sid)
    for sid in list(SPACES):
        await leave_space(sid)
    if loading:
        await loading
    await client.close()


api = FastAPI(title="MindMatch API", version="2.0.0", lifespan=lifespan)
api.add_middleware(CORSMiddleware, allow_origins=settings.allowed_origins,
                   allow_credentials=True, allow_methods=["*"], allow_headers=["*"])

for name, module in {
    "auth": auth, "users": users, "matching": matching, "match-requests": match_requests,
    "skills": skills, "chat": chat, "sessions": sessions, "mentors": mentors,
    "analytics": analytics, "notifications": notifications,
    "focus": focus, "questions": questions, "tasks": tasks, "safety": safety, "together": together,
}.items():
    api.include_router(module.router, prefix=f"/api/{name}", tags=[name])


# The frontend reads errors from an "error" field.
@api.exception_handler(HTTPException)
async def http_error(_: Request, exc: HTTPException):
    return JSONResponse({"error": exc.detail}, exc.status_code, headers=exc.headers)


@api.exception_handler(RequestValidationError)
async def validation_error(_: Request, exc: RequestValidationError):
    first = exc.errors()[0]
    field = first["loc"][-1] if first["loc"] else "request"
    message = first["msg"].removeprefix("Value error, ")
    return JSONResponse({"error": f"{field}: {message}"}, 422)


@api.get("/api/health", tags=["health"])
async def health():
    return {"status": "ok", "message": "MindMatch API running",
            "ai_matching": matching_engine.ai_is_on()}


app = socketio.ASGIApp(sio, other_asgi_app=api)
