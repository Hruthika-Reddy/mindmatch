"""Final comparison of matching methods on the unseen test topics.

    python -m evaluation.evaluate         test topics
    python -m evaluation.evaluate tune    tuning topics

Part 1 ranks skills. Part 2 ranks simulated learners with each complete engine,
including the project's first one, kept in original_engine.py.
"""
import random
import sys

import numpy as np

from app import matching_engine as engine

from . import original_engine
from .metrics import load, lookalikes, matching, ranking

SIZES, SEEDS = (30, 100, 300), range(5)


def original_similarity(a, b):
    """The original engine's rule: same letters, or one text inside the other."""
    a, b = a.lower().strip(), b.lower().strip()
    return 1.0 if a == b else 0.45 if a in b or b in a else 0.0


def skill_test(similarity, split):
    items, same = load(split)
    scores = np.array([[similarity(a, b) for b in items] for a in items])
    accepted = [similarity(a, b) >= engine.PARTIAL for a, b in lookalikes(split)]
    return {**ranking(scores, same), **matching(scores >= engine.PARTIAL, same),
            "lookalikes_accepted": float(np.mean(accepted))}


def learner_test(score, split, seed, learners, k=5):
    """How good are the top 5 partners? Returns two precision@5 values:
    partners who teach what you want, and partners where either can teach the other.
    """
    rng = random.Random(seed)
    items, same = load(split)
    topic_of = {item: int(np.flatnonzero(row)[0]) for item, row in zip(items, same)}
    people = []
    for _ in range(learners):
        teach, want = rng.choice(items), rng.choice(items)
        while topic_of[want] == topic_of[teach]:
            want = rng.choice(items)
        people.append({"skills_have": [teach], "skills_want": [want], "subjects": [],
                       "availability": ["Monday"], "preparation_level": "Beginner"})

    def teaches(a, b):
        return topic_of[a["skills_have"][0]] == topic_of[b["skills_want"][0]]

    results = []
    for me in people[:50]:
        others = [p for p in people if p is not me]
        rng.shuffle(others)  # so ties are broken at random
        best = sorted(others, key=lambda p: -score(me, p))[:k]
        for_me = [teaches(p, me) for p in others]
        either = [teaches(p, me) or teaches(me, p) for p in others]
        if not any(for_me):
            continue
        results.append((sum(teaches(p, me) for p in best) / min(k, sum(for_me)),
                        sum(teaches(p, me) or teaches(me, p) for p in best) / min(k, sum(either))))
    return np.mean(results, axis=0)


def table(header, rows):
    print("| " + " | ".join(header) + " |\n|" + "---|" * len(header))
    for name, values in rows:
        print(f"| {name} | " + " | ".join(values) + " |")
    print()


def main(split):
    sys.stdout.reconfigure(encoding="utf-8")  # Windows consoles may not print ±
    original = original_engine.compute_match_score
    skills, partners = [], []
    for name, use_ai, similarity, score in (
            ("Original (letters)", False, original_similarity, original),
            ("Words and initials", False, engine.similarity, engine.compute_match_score),
            ("AI meaning", True, engine.similarity, engine.compute_match_score)):
        if use_ai and not engine.load_ai_model():
            raise SystemExit("The AI model could not be loaded")
        r = skill_test(similarity, split)
        skills.append((name, [f"{r[key]:.0%}" for key in (
            "top_1", "precision_at_3", "precision", "recall", "lookalikes_accepted")]))
        cells = []
        for learners in SIZES:
            runs = np.array([learner_test(score, split, seed, learners) for seed in SEEDS])
            cells += [f"{m:.0%} ±{d:.0%}" for m, d in zip(runs.mean(axis=0), runs.std(axis=0, ddof=1))]
        partners.append((name, cells))

    table(["Skill search", "Best result right", "Top 3 right", "Strong matches right",
           "Related pairs found as strong", "Look-alikes accepted"], skills)
    table(["Top 5 partners"] + [f"{n} learners: {what}" for n in SIZES
                                for what in ("teach me", "either way")], partners)


if __name__ == "__main__":
    main(sys.argv[1] if len(sys.argv) > 1 else "test")
