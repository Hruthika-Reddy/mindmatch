"""Live events over Socket.IO: presence, typing, notifications, calls, focus rooms and shared boards.

Who a socket belongs to is decided once, from its login token at connect time.
Ids sent by the browser are never trusted as the sender.
"""
from collections import Counter
from datetime import datetime

import socketio

from .config import settings
from . import focus_rooms
from .db import are_connected, db, to_object_id, users_by_id
from .security import now, user_from_token
from .serializers import message_out, notification_out

sio = socketio.AsyncServer(async_mode="asgi", cors_allowed_origins=settings.allowed_origins)
connections: Counter[str] = Counter()  # user id → open tabs


def room_id(a: str, b: str) -> str:
    return "_".join(sorted([str(a), str(b)]))


async def notify(user_id: str, type_: str, title: str, message: str, meta: dict | None = None):
    """Save a notification and push it to the user if they are online."""
    doc = {"user_id": str(user_id), "type": type_, "title": title, "message": message,
           "meta": meta or {}, "read": False, "created_at": now()}
    await db.notifications.insert_one(doc)
    await sio.emit("new_notification", notification_out(doc), room=str(user_id))


async def deliver(sender: str, to: str, content: str, type_: str = "text", file_url: str = "",
                  file_name: str = "", sent_at=None) -> dict:
    """Save a chat message, keep the conversation list up to date, and send it live."""
    room, sent_at = room_id(sender, to), sent_at or now()
    msg = {"room_id": room, "sender_id": sender, "receiver_id": to, "content": content, "type": type_,
           "file_url": file_url, "file_name": file_name, "read": False, "created_at": sent_at}
    await db.messages.insert_one(msg)
    await db.chat_rooms.update_one({"room_id": room}, {
        "$set": {"last_message": content or file_name or "File", "last_message_at": sent_at},
        "$setOnInsert": {"user1": sender, "user2": to}}, upsert=True)
    out = message_out(msg)
    await sio.emit("receive_message", out, room=to)
    return out


@sio.event
async def connect(sid, environ, auth):
    token = auth.get("token") if isinstance(auth, dict) else None
    user = await user_from_token(token) if isinstance(token, str) else None
    if not user:
        raise socketio.exceptions.ConnectionRefusedError("Please log in")
    user_id = str(user["_id"])
    await sio.save_session(sid, {"user_id": user_id, "name": user.get("name", "Someone"),
                                 "avatar": user.get("avatar", "")})
    await sio.enter_room(sid, user_id)
    connections[user_id] += 1
    await db.users.update_one({"_id": user["_id"]}, {"$set": {"online": True}})


@sio.event
async def disconnect(sid, reason=None):
    user_id = (await sio.get_session(sid)).get("user_id")
    if not user_id:
        return
    await _leave_focus(sid)
    await _leave_space(sid)
    connections[user_id] -= 1
    if connections[user_id] <= 0:
        del connections[user_id]
        await db.users.update_one({"_id": to_object_id(user_id)},
                                  {"$set": {"online": False, "last_seen": now()}})


async def _relay(sid, event: str, data, fields: tuple[str, ...]) -> tuple[dict, str] | None:
    """Forward chosen fields to data['to'], stamped with the real sender."""
    to = data.get("to") if isinstance(data, dict) else None
    if not isinstance(to, str) or not to:
        return None
    me = await sio.get_session(sid)
    if to == me["user_id"] or not await are_connected(me["user_id"], to):
        return None
    await sio.emit(event, {**{f: data.get(f) for f in fields},
                           "from": me["user_id"], "from_name": me["name"]}, room=to)
    return me, to


@sio.event
async def typing(sid, data):
    me = await sio.get_session(sid)
    room = data.get("room_id") if isinstance(data, dict) else None
    members = room.split("_") if isinstance(room, str) else []
    if len(members) != 2 or me["user_id"] not in members:
        return
    other = members[1] if members[0] == me["user_id"] else members[0]
    await sio.emit("user_typing", {"user_id": me["user_id"], "room_id": room,
                                   "typing": bool(data.get("typing", True))}, room=other)


@sio.event
async def call_offer(sid, data):
    await _relay(sid, "incoming_call", data, ("offer", "call_type"))


@sio.event
async def call_answer(sid, data):
    await _relay(sid, "call_answered", data, ("answer",))


@sio.event
async def call_ice_candidate(sid, data):
    await _relay(sid, "ice_candidate", data, ("candidate",))


@sio.event
async def end_call(sid, data):
    sent = await _relay(sid, "call_ended", data, ("missed", "declined"))
    if not sent or data.get("missed") is not True:
        return
    me, to = sent
    text = f"Missed call from {me['name']}"
    await notify(to, "missed_call", text, "Open the chat to call back.", {"caller_id": me["user_id"]})
    await deliver(me["user_id"], to, text, "missed_call")


async def _leave_focus(sid) -> None:
    member = await focus_rooms.leave(sid)
    if member:
        await sio.leave_room(sid, f"focus:{member['room']['_id']}")
        await _show_members(member["room"]["_id"])


async def _show_members(room: str) -> None:
    await sio.emit("room_members", {"room_id": room, "members": focus_rooms.members_of(room)}, room=f"focus:{room}")


@sio.event
async def join_focus(sid, data):
    """Answers with true, or false if the room doesn't exist."""
    wanted = data.get("room_id") if isinstance(data, dict) else None
    if not isinstance(wanted, str):
        return False
    room = focus_rooms.OPEN_ROOMS.get(wanted) or await db.rooms.find_one({"_id": wanted})
    if not room:
        return False
    me = await sio.get_session(sid)
    # One place at a time: joining here leaves any other room or tab, so time isn't counted twice.
    for other, member in list(focus_rooms.present.items()):
        if member["user_id"] == me["user_id"]:
            await _leave_focus(other)
            if other != sid:
                await sio.emit("focus_moved", {"room_id": wanted}, room=other)
    focus_rooms.present[sid] = {"room": room, "user_id": me["user_id"], "name": me["name"],
                                "avatar": me["avatar"], "goal": str(data.get("goal") or "")[:100],
                                "joined_at": now()}
    await sio.enter_room(sid, f"focus:{wanted}")
    await _show_members(wanted)
    return True


@sio.event
async def leave_focus(sid, data=None):
    await _leave_focus(sid)
    return True


@sio.event
async def focus_message(sid, data):
    """Room chat. Open only during breaks, so focus time stays quiet."""
    member = focus_rooms.present.get(sid)
    text = str(data.get("text") or "").strip()[:300] if isinstance(data, dict) else ""
    if not member or not text or focus_rooms.in_focus(member["room"], now()):
        return False
    await sio.emit("room_message", {"id": f"{sid}-{now().timestamp()}", "user_id": member["user_id"],
                                    "name": member["name"], "text": text}, room=f"focus:{member['room']['_id']}")
    return True


# --- The study space two partners share -------------------------------------

SPACES: dict[str, tuple[str, str, datetime]] = {}  # connection id → (space id, user id, joined at)
LONGEST = 4 * 3600  # seconds counted for one visit, in case a tab is left open
MAX_STROKES, MAX_POINTS = 3000, 1500
COLOURS = {"black", "blue", "red", "highlight"}


def clean_stroke(data) -> dict | None:
    """One line or piece of text on the board (1600 × 1000), or None if it isn't valid."""
    s = data.get("stroke") if isinstance(data, dict) else None
    if not isinstance(s, dict) or not isinstance(s.get("id"), str) or not 8 <= len(s["id"]) <= 40:
        return None
    points, text = s.get("points"), s.get("text") or ""
    if s.get("colour") not in COLOURS or not isinstance(text, str) or not isinstance(points, list) \
            or not 1 <= len(points) <= MAX_POINTS:
        return None
    try:
        points = [[max(0, min(1600, round(x))), max(0, min(1000, round(y)))] for x, y in points]
    except (TypeError, ValueError, OverflowError):
        return None
    return {"id": s["id"], "colour": s["colour"], "points": points, "text": text[:200]}


async def _show_space(space: str) -> None:
    await sio.emit("space_here", {"space": space, "here": sorted({u for s, u, _ in SPACES.values() if s == space})},
                   room=f"space:{space}")


async def _count_time_together(space: str, user: str, joined: datetime) -> None:
    """Time with both partners here counts as study time for both."""
    here = [(u, at) for s, u, at in SPACES.values() if s == space]
    partner_since = [at for u, at in here if u != user]
    if not partner_since or any(u == user for u, _ in here):  # alone, or still here in another tab
        return
    seconds = min(int((now() - max(joined, min(partner_since))).total_seconds()), LONGEST)
    if seconds >= 10:
        await db.focus_log.insert_many([
            {"user_id": u, "room_id": f"space:{space}", "goal": "", "seconds": seconds, "created_at": now()}
            for u in space.split("_")])


async def _leave_space(sid) -> None:
    if sid in SPACES:
        space, user, joined = SPACES.pop(sid)
        await _count_time_together(space, user, joined)
        await sio.leave_room(sid, f"space:{space}")
        await _show_space(space)


async def _my_space(sid) -> str | None:
    """The space this connection is in, if the two are still partners."""
    space = SPACES[sid][0] if sid in SPACES else None
    if space and not await are_connected(*space.split("_")):
        await _leave_space(sid)
        return None
    return space


@sio.event
async def join_space(sid, data=None):
    partner = data.get("partner_id") if isinstance(data, dict) else None
    me = (await sio.get_session(sid))["user_id"]
    if not isinstance(partner, str) or not await are_connected(me, partner):
        return False
    await _leave_space(sid)
    space = room_id(me, partner)
    SPACES[sid] = (space, me, now())
    await sio.enter_room(sid, f"space:{space}")
    await _show_space(space)
    return True


@sio.event
async def leave_space(sid, data=None):
    await _leave_space(sid)
    return True


@sio.event
async def board_draft(sid, data=None):
    """A line still being drawn: shown to the partner, not saved."""
    stroke = clean_stroke(data)
    if sid in SPACES and stroke:
        await sio.emit("board_draft", stroke, room=f"space:{SPACES[sid][0]}", skip_sid=sid)


@sio.event
async def board_stroke(sid, data=None):
    stroke, space = clean_stroke(data), await _my_space(sid)
    if not space or not stroke or await db.strokes.count_documents({"space": space}) >= MAX_STROKES:
        return False
    await db.strokes.insert_one({"space": space, "stroke": stroke})
    await sio.emit("board_stroke", stroke, room=f"space:{space}", skip_sid=sid)
    return True


@sio.event
async def board_erase(sid, data=None):
    """Remove one line, or everything when no id is given."""
    space, id_ = await _my_space(sid), data.get("id") if isinstance(data, dict) else None
    if not space or not isinstance(id_, str | None):
        return False
    await db.strokes.delete_many({"space": space, **({"stroke.id": id_} if id_ else {})})
    await sio.emit("board_erase", {"id": id_}, room=f"space:{space}", skip_sid=sid)
    return True
