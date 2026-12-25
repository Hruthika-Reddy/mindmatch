from fastapi import APIRouter, HTTPException
from pymongo import ReturnDocument

from ..db import db, to_object_id
from ..schemas import NewTask, TaskUpdate
from ..security import CurrentUser, now

router = APIRouter()
MAX_OPEN = 200


def task_out(t: dict) -> dict:
    return {"id": str(t["_id"]), "title": t["title"], "due": t.get("due", ""), "done": t["done"]}


@router.get("/")
async def list_tasks(me: CurrentUser):
    """Everything still to do, then the 20 most recently finished."""
    uid = str(me["_id"])
    todo = await db.tasks.find({"user_id": uid, "done": False}).sort("created_at", 1).to_list()
    done = await db.tasks.find({"user_id": uid, "done": True}).sort("done_at", -1).limit(20).to_list()
    # Tasks with a date first, soonest at the top
    return [task_out(t) for t in sorted(todo, key=lambda t: t.get("due") or "9999") + done]


@router.post("/", status_code=201)
async def add(body: NewTask, me: CurrentUser):
    uid = str(me["_id"])
    if await db.tasks.count_documents({"user_id": uid, "done": False}) >= MAX_OPEN:
        raise HTTPException(400, "You have a lot of open tasks. Finish or delete some first.")
    task = {"user_id": uid, "title": body.title, "due": body.due.isoformat() if body.due else "",
            "done": False, "created_at": now()}
    await db.tasks.insert_one(task)
    return task_out(task)


@router.patch("/{task_id}")
async def update(task_id: str, body: TaskUpdate, me: CurrentUser):
    task = await db.tasks.find_one_and_update(
        {"_id": to_object_id(task_id), "user_id": str(me["_id"])},
        {"$set": {"done": body.done, "done_at": now()}}, return_document=ReturnDocument.AFTER)
    if not task:
        raise HTTPException(404, "Task not found")
    return task_out(task)


@router.delete("/{task_id}")
async def delete(task_id: str, me: CurrentUser):
    await db.tasks.delete_one({"_id": to_object_id(task_id), "user_id": str(me["_id"])})
    return {"message": "Deleted"}
