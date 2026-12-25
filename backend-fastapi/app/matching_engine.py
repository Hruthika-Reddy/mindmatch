"""Match score between two learners, 0 to 100.

    35%  subjects and skills in common
    25%  skill barter: can each teach what the other wants?
    15%  detailed topics in common
    15%  shared free days
     5%  similar preparation level
     5%  reputation

Anything there is no data for is left out and the other weights scaled up, so new
users aren't marked down for an empty field.

Two skills are compared by exact name, then shared words, then initials, then
meaning. Meaning needs the AI model; without it the rest still works.
"""
import json
import logging
import re
from functools import lru_cache
from math import sqrt
from pathlib import Path

log = logging.getLogger("mindmatch")

LEVELS = {"Beginner": 1, "Intermediate": 2, "Advanced": 3}
PARTIAL = 0.45  # value of a partial match such as "JEE" and "JEE Main"
INITIALS = 0.9  # "DSA" and "Data Structures & Algorithms"
SAME_SUBJECT = 0.9  # "Spoken English (Beginner)" and "Spoken English (Advanced)"
WEAK = 0.4      # same field only: helps ranking, but never "they can teach you"

# How close two meanings are (cosine) → match value. Set on the tuning data in
# evaluation/topics.json: below LOW is unrelated, from STRONG they are the same topic.
LOW, STRONG, SAME = 0.10, 0.47, 0.80

_meaning = None  # set by load_ai_model()


def load_ai_model() -> bool:
    """Turn on matching by meaning. Slow, so the server calls it in the background."""
    global _meaning
    try:
        from .embeddings import SkillVectors
        _meaning = SkillVectors()
    except Exception:  # no internet for the first download, blocked library, ...
        log.exception("AI model unavailable; matching by words only")
        return False
    similarity.cache_clear()
    log.info("AI matching is on")
    return True


def ai_is_on() -> bool:
    return _meaning is not None


@lru_cache(maxsize=20_000)
def words(text: str) -> tuple[str, ...]:
    """'C++ Basics' → ('c++', 'basics'); 'Node.js' → ('node.js',)"""
    return tuple(w.strip(".") for w in re.findall(r"[^\s,;:()\[\]/|&–—-]+", text.lower()) if w.strip("."))


# Names learners pick from a list. Two different ones are different skills, however
# alike they sound (Java and JavaScript), so their meaning alone is never a strong match.
SKILL_NAMES: list[str] = json.loads(
    (Path(__file__).resolve().parent / "catalogue.json").read_text("utf-8"))
CATALOGUE = {words(n) for n in SKILL_NAMES}


LEVEL_NOTE = re.compile(r"\((?=[^)]*\b(?:beginner|basics?|intermediate|advanced)\b)[^)]*\)", re.I)


def without_level(text: str) -> tuple[str, ...]:
    """'Spoken English (Beginner)' → ('spoken', 'english')"""
    return words(LEVEL_NOTE.sub("", text))


def are_initials(x: tuple[str, ...], y: tuple[str, ...]) -> bool:
    """("dsa",) and ("data", "structures", "algorithms")"""
    short, long = sorted((x, y), key=len)
    if len(short) != 1 or len(long) < 2 or not short[0].isalpha():
        return False
    without_and = [w for w in long if w != "and"]
    return short[0] in ("".join(w[0] for w in long), "".join(w[0] for w in without_and))


def meaning_value(a: str, b: str, both_listed: bool) -> float:
    cosine = _meaning.cosine(a.strip(), b.strip())
    if cosine <= LOW:
        return 0.0
    if cosine < STRONG:
        value = WEAK * (cosine - LOW) / (STRONG - LOW)
    else:
        value = PARTIAL + (INITIALS - PARTIAL) * min((cosine - STRONG) / (SAME - STRONG), 1)
    return min(value, WEAK) if both_listed else value


@lru_cache(maxsize=500_000)
def similarity(a: str, b: str) -> float:
    """How well knowing one skill covers the other, 0 to 1.

    Comparing words, not letters, keeps "C" from matching "React".
    """
    x, y = words(a), words(b)
    if not x or not y:
        return 0.0
    if x == y:
        return 1.0
    if without_level(a) == without_level(b) != ():
        return SAME_SUBJECT
    short, long = sorted((x, y), key=len)
    n = len(short)
    if any(long[i:i + n] == short for i in range(len(long) - n + 1)):
        return PARTIAL
    if are_initials(x, y):
        return INITIALS
    return meaning_value(a, b, x in CATALOGUE and y in CATALOGUE) if _meaning else 0.0


def unique(items) -> list[str]:
    return list({words(str(i)): str(i) for i in items if words(str(i))}.values())


def coverage(wants, offers) -> float:
    """How much of `wants` is met by `offers`, 0 to 1."""
    wants, offers = unique(wants), unique(offers)
    if not wants or not offers:
        return 0.0
    return sum(max(similarity(w, o) for o in offers) for w in wants) / len(wants)


def overlap(a, b) -> float:
    """Similarity of two lists, 0 to 1 (cosine similarity for exact matches)."""
    a, b = unique(a), unique(b)
    if not a or not b:
        return 0.0
    return sqrt(coverage(a, b) * coverage(b, a))


def shared(a, b) -> list[str]:
    """Items of `a` that strongly match something in `b`, best matches first."""
    b = unique(b)
    scored = [(max((similarity(x, y) for y in b), default=0), x) for x in unique(a)]
    return [x for score, x in sorted(scored, key=lambda s: -s[0]) if score >= PARTIAL]


def _get(user: dict, *fields: str) -> list:
    return [item for f in fields for item in (user.get(f) or [])]


ALL_SKILLS = ("subjects", "skills_have", "skills_want")
ALL_DETAILS = ("subjectDetails", "teachSubjectDetails", "learnSubjectDetails")


def compute_match_score(a: dict, b: dict) -> float:
    in_common = overlap(_get(a, *ALL_SKILLS), _get(b, *ALL_SKILLS))
    if _get(a, "subjects") or _get(b, "subjects"):
        in_common = 0.65 * in_common + 0.35 * overlap(_get(a, "subjects"), _get(b, "subjects"))
    parts = [
        (35, in_common),
        (25, (coverage(_get(a, "skills_want"), _get(b, "skills_have"))
              + coverage(_get(b, "skills_want"), _get(a, "skills_have"))) / 2),
    ]

    days_a, days_b = set(_get(a, "availability")), set(_get(b, "availability"))
    if days_a and days_b:
        parts.append((15, len(days_a & days_b) / len(days_a | days_b)))

    gap = abs(LEVELS.get(a.get("preparation_level"), 1) - LEVELS.get(b.get("preparation_level"), 1))
    parts.append((5, (1.0, 0.55, 0.15)[gap]))

    details_a, details_b = _get(a, *ALL_DETAILS), _get(b, *ALL_DETAILS)
    if details_a and details_b:
        parts.append((15, overlap(details_a, details_b)))

    ratings = [min(u["reputation_score"] / 5, 1) for u in (a, b) if u.get("reputation_score")]
    if ratings:
        parts.append((5, sum(ratings) / len(ratings)))

    return round(100 * sum(w * s for w, s in parts) / sum(w for w, _ in parts), 1)


def get_match_reasons(me: dict, other: dict) -> list[str]:
    """Up to 4 short reasons why these two match."""
    days = [d for d in _get(me, "availability") if d in _get(other, "availability")]
    same_level = me.get("preparation_level") == other.get("preparation_level")
    reasons = [
        ("Preparing for same", shared(_get(me, "subjects"), _get(other, "subjects"))[:3]),
        ("You can teach them", shared(_get(me, "skills_have"), _get(other, "skills_want"))[:2]),
        ("They can teach you", shared(_get(other, "skills_have"), _get(me, "skills_want"))[:2]),
        ("Both free on", days[:3]),
        ("Topic match", shared(_get(me, "teachSubjectDetails"), _get(other, "learnSubjectDetails"))[:2]),
        ("Same level", [me.get("preparation_level") or "Beginner"] if same_level else []),
    ]
    return [f"{label}: {', '.join(items)}" for label, items in reasons if items][:4]


def how_they_fit(me: dict, other: dict) -> dict:
    """What each can teach the other, and what both are studying."""
    teaches_me = shared(_get(other, "skills_have"), _get(me, "skills_want"))
    i_teach = shared(_get(me, "skills_have"), _get(other, "skills_want"))
    together = shared(_get(me, "skills_want", "subjects"), _get(other, "skills_want", "subjects"))
    return {"can_teach_me": teaches_me, "i_can_teach": i_teach, "both_learning": together,
            "fit": "swap" if teaches_me and i_teach else "teacher" if teaches_me
                   else "learner" if i_teach else "buddy" if together else "other"}


def suggest(text: str, limit: int = 8) -> list[str]:
    """Skills from the catalogue for what someone typed, closest first."""
    typed = text.strip().lower()
    if not typed:
        return []
    ranked = []
    for name in SKILL_NAMES:
        low = name.lower()
        if low == typed:
            ranked.append((0, len(name), name))
        elif low.startswith(typed):
            ranked.append((1, len(name), name))
        elif any(w.startswith(typed) for w in words(name)):
            ranked.append((2, len(name), name))
        elif are_initials(words(typed), words(name)):
            ranked.append((1, 0, name))
        elif len(typed) > 3 and typed in low:
            ranked.append((3, len(name), name))
    found = [name for _, _, name in sorted(ranked)]
    if len(found) < limit and len(typed) > 3 and _meaning:
        found += _meaning.nearest(text.strip(), limit)
    return list(dict.fromkeys(found))[:limit]


def recommend_skills(me: dict, others: list[dict], limit: int = 12) -> list[dict]:
    """Skills this user could learn, from the people they match with."""
    mine, wanted = _get(me, "skills_have"), _get(me, "skills_want")
    found: dict[tuple, dict] = {}
    for other in others:
        score = compute_match_score(me, other)
        if score < 5:
            continue
        for skill in unique(_get(other, "skills_have")):
            if any(words(skill) == words(str(m)) for m in mine):
                continue
            entry = found.setdefault(words(skill), {"skill": skill, "teachers": []})
            entry["teachers"].append({
                "id": str(other["_id"]), "name": other.get("name", ""),
                "avatar": other.get("avatar", ""),
                "reputation_score": other.get("reputation_score", 0), "match_score": score,
            })

    results = []
    for entry in found.values():
        frequency = len(entry["teachers"])
        in_wanted = bool(shared([entry["skill"]], wanted))
        entry["teachers"].sort(key=lambda t: (t["reputation_score"], t["match_score"]), reverse=True)
        results.append({
            "skill": entry["skill"], "frequency": frequency, "in_wanted": in_wanted,
            "priority": 3 if in_wanted else 2 if frequency > 2 else 1,
            "teachers": entry["teachers"][:3],
        })
    results.sort(key=lambda r: (r["priority"], r["frequency"]), reverse=True)
    return results[:limit]
