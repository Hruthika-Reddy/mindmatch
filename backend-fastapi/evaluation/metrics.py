"""Shared scoring helpers."""
import json
from pathlib import Path

import numpy as np


def load(split: str) -> tuple[list[str], np.ndarray]:
    """All items, and a table of which pairs are on the same topic."""
    topics = json.loads((Path(__file__).parent / "topics.json").read_text("utf-8"))[split]
    items = [(item, n) for n, topic in enumerate(topics) for item in topic]
    group = np.array([n for _, n in items])
    return [item for item, _ in items], group[:, None] == group[None, :]


def ranking(scores: np.ndarray, same: np.ndarray, k: int = 3) -> dict[str, float]:
    """Use each item as a search over all the others.

    Ties share their expected value, so list order can't help any method.
    """
    n, precision, first = len(scores), [], []
    for i in range(n):
        others = np.arange(n) != i
        s, relevant = scores[i][others], same[i][others].astype(float)
        depth = min(k, int(relevant.sum()))
        expected = np.empty_like(relevant)
        order = np.argsort(-s, kind="stable")
        for value in np.unique(s):
            tied = s[order] == value
            expected[tied] = relevant[order][tied].mean()
        precision.append(expected[:depth].mean())
        first.append(expected[0])
    return {"precision_at_3": float(np.mean(precision)), "top_1": float(np.mean(first))}


def matching(predicted: np.ndarray, same: np.ndarray) -> dict[str, float]:
    """Of the pairs called a match, how many are right, and how many were found?"""
    upper = np.triu_indices(len(same), 1)
    predicted, truth = predicted[upper], same[upper]
    hits = int((predicted & truth).sum())
    precision, recall = hits / max(int(predicted.sum()), 1), hits / int(truth.sum())
    return {"precision": precision, "recall": recall,
            "f1": 2 * precision * recall / max(precision + recall, 1e-9)}


def lookalikes(split: str) -> list[list[str]]:
    data = json.loads((Path(__file__).parent / "topics.json").read_text("utf-8"))
    return data[f"lookalikes_{split}"]
