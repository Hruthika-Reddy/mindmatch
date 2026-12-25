"""Compare embedding models on the tuning data only.

    python -m evaluation.compare_models            all models
    python -m evaluation.compare_models gte-small  one model
"""
import json
import sys
from pathlib import Path

import numpy as np

from app.embeddings import Embedder

from .metrics import load, lookalikes, matching, ranking

MODELS = {
    "MiniLM-L6": ("Xenova/all-MiniLM-L6-v2", "751bff37182d3f1213fa05d7196b954e230abad9", "mean"),
    "bge-small": ("Xenova/bge-small-en-v1.5", "ea104dacec62c0de699686887e3f920caeb4f3e3", "cls"),
    "gte-small": ("Xenova/gte-small", "5927d1727bb12db490052a1b33265ad78058de08", "mean"),
    "bge-base": ("Xenova/bge-base-en-v1.5", "4d6cd88e18e51a5e020c2c305726d76ada9c03cf", "cls"),
}
ROOT = Path(__file__).resolve().parent.parent


def centre(vectors, mean):
    vectors = vectors - mean
    return vectors / np.linalg.norm(vectors, axis=1, keepdims=True)


if __name__ == "__main__":
    items, same = load("tune")
    pairs = lookalikes("tune")
    catalogue = json.loads((ROOT / "app" / "catalogue.json").read_text("utf-8"))
    for name in sys.argv[1:] or MODELS:
        model = Embedder(*MODELS[name], ROOT / "models")
        v, a, b = (model.encode(t) for t in (items, [p[0] for p in pairs], [p[1] for p in pairs]))
        mean = model.encode(catalogue).mean(axis=0)
        for label, m in (("plain", 0), ("centred", mean)):
            x, y, z = (centre(t, m) for t in (v, a, b))
            scores, wrong = x @ x.T, (y * z).sum(axis=1)
            r = ranking(scores, same)
            # Strictest useful setting: at most 1 in 10 look-alikes accepted.
            t = float(np.quantile(wrong, 0.9))
            m_ = matching(scores > t, same)
            print(f"{name:10} {label:8} P@3 {r['precision_at_3']:.3f}  top-1 {r['top_1']:.3f}  | "
                  f"allowing 10% of look-alikes (score > {t:.2f}): finds {m_['recall']:.0%} "
                  f"of related pairs, {m_['precision']:.0%} right")
