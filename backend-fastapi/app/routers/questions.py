"""Ask a question; people who know the topic are told about it."""
from datetime import timedelta
from typing import Annotated, Literal

from bson import ObjectId
from fastapi import APIRouter, BackgroundTasks, HTTPException, Query
from fastapi.concurrency import run_in_threadpool

from ..db import db, to_object_id, users_by_id
from ..matching_engine import shared
from ..realtime import notify
from ..schemas import NewAnswer, NewQuestion
from ..security import CurrentUser, now
from ..serializers import iso

router = APIRouter()
REWARD = 5           # credits for an accepted answer
REWARDS_PER_DAY = 5  # per asker, so friends can't farm credits
MAX_TOLD = 10


def person(user: dict | None) -> dict:
    user = user or {}
    return {"id": str(user.get("_id", "")), "name": user.get("name", "Deleted user"),
            "avatar": user.get("avatar", ""), "mentor_tag": user.get("mentor_tag", False)}


def question_out(q: dict, users: dict, uid: str, full: bool = False) -> dict:
    out = {"id": str(q["_id"]), "title": q["title"], "body": q["body"], "skill": q["skill"],
           "author": person(users.get(q["author_id"])), "is_mine": q["author_id"] == uid,
           "answer_count": len(q["answers"]), "solved": bool(q.get("accepted")),
           "created_at": iso(q["created_at"])}
    if full:
        out["answers"] = [{
            "id": str(a["_id"]), "body": a["body"], "author": person(users.get(a["author_id"])),
            "is_mine": a["author_id"] == uid, "accepted": a["_id"] == q.get("accepted"),
            "created_at": iso(a["created_at"])}
            for a in sorted(q["answers"], key=lambda a: a["_id"] != q.get("accepted"))]
    return out


async def tell_helpers(question: dict, author: dict) -> None:
    hidden = set(author.get("blocked", []))
    users = await db.users.find({"_id": {"$ne": author["_id"]}, "skills_have": {"$ne": []}},
                                {"skills_have": 1, "blocked": 1, "last_seen": 1}).to_list()
    me = str(author["_id"])

    def choose():
        able = [u for u in users if str(u["_id"]) not in hidden and me not in u.get("blocked", [])
                and shared([question["skill"]], u.get("skills_have", []))]
        return sorted(able, key=lambda u: iso(u.get("last_seen")), reverse=True)[:MAX_TOLD]

    for u in await run_in_threadpool(choose):
        await notify(u["_id"], "question", f"Can you help with {question['skill']}?",
                     question["title"], {"question_id": str(question["_id"])})


@router.get("/")
async def list_questions(me: CurrentUser, show: Literal["all", "for_me", "mine"] = "all",
                         q: Annotated[str, Query(max_length=100)] = ""):
    uid = str(me["_id"])
    query: dict = {"author_id": uid} if show == "mine" else {"author_id": {"$nin": me.get("blocked", [])}}
    found = await db.questions.find(query).sort("created_at", -1).limit(300).to_list()
    if show == "for_me":
        mine = me.get("skills_have", [])
        found = await run_in_threadpool(lambda: [
            x for x in found if x["author_id"] != uid and not x.get("accepted") and shared([x["skill"]], mine)])
    if text := q.strip().lower():
        found = [x for x in found if text in f"{x['title']} {x['skill']} {x['body']}".lower()]
    found = found[:50]
    users = await users_by_id(x["author_id"] for x in found)
    return [question_out(x, users, uid) for x in found]


@router.post("/", status_code=201)
async def ask(body: NewQuestion, me: CurrentUser, tasks: BackgroundTasks):
    uid = str(me["_id"])
    if await db.questions.count_documents(
            {"author_id": uid, "created_at": {"$gt": now() - timedelta(hours=1)}}) >= 10:
        raise HTTPException(429, "That's a lot of questions. Please wait a little.")
    question = {**body.model_dump(), "author_id": uid, "answers": [], "accepted": None, "created_at": now()}
    await db.questions.insert_one(question)
    tasks.add_task(tell_helpers, question, me)
    return question_out(question, {uid: me}, uid, full=True)


async def find(question_id: str) -> dict:
    question = await db.questions.find_one({"_id": to_object_id(question_id)})
    if not question:
        raise HTTPException(404, "This question was removed")
    return question


@router.get("/{question_id}")
async def get_question(question_id: str, me: CurrentUser):
    q = await find(question_id)
    users = await users_by_id([q["author_id"], *(a["author_id"] for a in q["answers"])])
    return question_out(q, users, str(me["_id"]), full=True)


@router.post("/{question_id}/answers", status_code=201)
async def answer(question_id: str, body: NewAnswer, me: CurrentUser):
    uid, q = str(me["_id"]), await find(question_id)
    if len(q["answers"]) >= 100:
        raise HTTPException(400, "This question has enough answers")
    author = (await users_by_id([q["author_id"]])).get(q["author_id"], {})
    if uid in author.get("blocked", []) or q["author_id"] in me.get("blocked", []):
        raise HTTPException(403, "You can't answer this question")
    await db.questions.update_one({"_id": q["_id"]}, {"$push": {"answers": {
        "_id": ObjectId(), "author_id": uid, "body": body.body, "created_at": now()}}})
    if q["author_id"] != uid:
        await notify(q["author_id"], "answer", f"{me.get('name', 'Someone')} answered your question",
                     q["title"], {"question_id": question_id})
    return await get_question(question_id, me)


@router.post("/{question_id}/accept/{answer_id}")
async def accept(question_id: str, answer_id: str, me: CurrentUser):
    uid, q = str(me["_id"]), await find(question_id)
    chosen = next((a for a in q["answers"] if str(a["_id"]) == answer_id), None)
    if q["author_id"] != uid or not chosen:
        raise HTTPException(404, "Answer not found")
    helper = chosen["author_id"]
    rewarded = await db.questions.count_documents(
        {"author_id": uid, "accepted_at": {"$gt": now() - timedelta(days=1)}})
    # Matching on "not accepted yet" means the reward is paid only once.
    done = await db.questions.update_one({"_id": q["_id"], "accepted": None}, {"$set": {
        "accepted": chosen["_id"], "accepted_at": now(), "accepted_by": helper if helper != uid else ""}})
    if not done.modified_count:
        raise HTTPException(409, "You already chose an answer")
    if helper != uid:
        paid = rewarded < REWARDS_PER_DAY
        if paid:
            await db.users.update_one({"_id": to_object_id(helper)}, {"$inc": {"skill_credits": REWARD}})
            await db.transactions.insert_one({
                "from_id": "mindmatch", "to_id": helper, "from_name": "MindMatch", "to_name": "",
                "amount": REWARD, "reason": "Accepted answer", "skill": q["skill"], "created_at": now()})
        await notify(helper, "answer_accepted", "Your answer was accepted",
                     f"{q['title']}{f' · you earned {REWARD} credits' if paid else ''}",
                     {"question_id": question_id})
    return await get_question(question_id, me)


@router.delete("/{question_id}")
async def delete(question_id: str, me: CurrentUser):
    gone = await db.questions.delete_one({"_id": to_object_id(question_id), "author_id": str(me["_id"])})
    if not gone.deleted_count:
        raise HTTPException(404, "Question not found")
    return {"message": "Deleted"}
