"""Turn database documents into the JSON the frontend expects."""
from datetime import datetime

PUBLIC_DEFAULTS = {
    "name": "", "bio": "", "avatar": "", "college": "", "year": "",
    "subjects": [], "skills_have": [], "skills_want": [],
    "subjectDetails": [], "teachSubjectDetails": [], "learnSubjectDetails": [],
    "availability": [], "preparation_level": "Beginner",
    "skill_credits": 100, "reputation_score": 0, "total_sessions": 0,
    "is_mentor": False, "mentor_tag": False, "online": False,
}


def iso(value) -> str:
    """ISO time with a timezone, so browsers show it in the user's local time."""
    return value.isoformat() if isinstance(value, datetime) else str(value or "")


def public_user(user: dict | None) -> dict:
    """What other users may see: no email or phone."""
    if not user:
        return {}
    return {
        "id": str(user["_id"]),
        **{key: user.get(key, default) for key, default in PUBLIC_DEFAULTS.items()},
        "last_seen": iso(user.get("last_seen")),
        "created_at": iso(user.get("created_at")),
    }


def private_user(user: dict) -> dict:
    """What users see about themselves."""
    return {**public_user(user), "weekly_goal": user.get("weekly_goal", 300),
            "email": user.get("email", ""), "phone": user.get("phone", "")}


def message_out(m: dict) -> dict:
    return {
        "id": str(m["_id"]),
        **{k: m.get(k, "") for k in
           ("room_id", "sender_id", "receiver_id", "content", "file_url", "file_name")},
        "type": m.get("type", "text"),
        "read": m.get("read", False),
        "created_at": iso(m.get("created_at")),
    }


def notification_out(n: dict) -> dict:
    return {
        "id": str(n["_id"]),
        "type": n.get("type", "info"),
        "title": n.get("title", ""),
        "message": n.get("message", ""),
        "meta": n.get("meta", {}),
        "read": n.get("read", False),
        "created_at": iso(n.get("created_at")),
    }
