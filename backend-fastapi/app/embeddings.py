"""Turns skill names into vectors, so names with similar meanings sit close together.

Runs a small open model on the CPU: no API key, no cost, and no data leaves the server.
"""
import json
import logging
from pathlib import Path
from threading import Lock

import numpy as np

log = logging.getLogger("mindmatch")


class Embedder:
    def __init__(self, repo: str, revision: str, pooling: str, folder, threads: int = 2):
        # Imported here so the app still starts if these are missing.
        import onnxruntime
        from huggingface_hub import hf_hub_download
        from tokenizers import Tokenizer

        def fetch(name):
            options = {"repo_id": repo, "filename": name, "revision": revision, "cache_dir": folder}
            try:
                return hf_hub_download(**options, local_files_only=True)
            except OSError:  # first run: download once, then reuse
                log.info("Downloading %s from %s", name, repo)
                return hf_hub_download(**options)

        self.tokenizer = Tokenizer.from_file(fetch("tokenizer.json"))
        self.tokenizer.enable_truncation(64)
        self.tokenizer.enable_padding()
        options = onnxruntime.SessionOptions()
        options.intra_op_num_threads = threads
        self.session = onnxruntime.InferenceSession(
            fetch("onnx/model_quantized.onnx"), options, providers=["CPUExecutionProvider"])
        self.inputs = {i.name for i in self.session.get_inputs()}
        self.pooling = pooling

    def encode(self, texts: list[str]) -> np.ndarray:
        """One vector of length 1 per text, so a dot product is their cosine similarity."""
        # One text at a time: with a compressed model, padding would slightly change results.
        return np.array([self._encode_one(t) for t in texts], dtype=np.float32)

    def _encode_one(self, text: str) -> np.ndarray:
        encoded = self.tokenizer.encode(text)
        feed = {"input_ids": [encoded.ids], "attention_mask": [encoded.attention_mask],
                "token_type_ids": [encoded.type_ids]}
        feed = {k: np.array(v, dtype=np.int64) for k, v in feed.items() if k in self.inputs}
        tokens = self.session.run(None, feed)[0][0]
        vector = tokens[0] if self.pooling == "cls" else tokens.mean(axis=0)
        return vector / np.linalg.norm(vector)


MODEL = {"repo": "Xenova/gte-small", "revision": "5927d1727bb12db490052a1b33265ad78058de08",
         "pooling": "mean"}  # chosen with evaluation/compare_models.py
HERE = Path(__file__).resolve().parent
CATALOGUE, VECTORS = HERE / "catalogue.json", HERE / "catalogue_vectors.npy"
MODEL_FOLDER = HERE.parent / "models"
MAX_REMEMBERED = 50_000


class SkillVectors:
    """Compares skill names by meaning, and remembers each vector it works out."""

    def __init__(self):
        self.model = Embedder(**MODEL, folder=MODEL_FOLDER)
        names = json.loads(CATALOGUE.read_text("utf-8"))
        vectors = np.load(VECTORS).astype(np.float32)
        if len(names) != len(vectors):
            raise RuntimeError("Run: python -m app.embeddings")
        # Any two short names look fairly alike to the model. Subtracting the
        # average skill removes what they all share and leaves the differences.
        self.mean = vectors.mean(axis=0)
        self.known = {n: self._centre(v) for n, v in zip(names, vectors)}
        self.names, self.catalogue = names, np.array([self.known[n] for n in names])
        self.lock = Lock()

    def _centre(self, vector: np.ndarray) -> np.ndarray:
        vector = vector - self.mean
        return vector / (np.linalg.norm(vector) or 1)

    def vector(self, text: str) -> np.ndarray:
        found = self.known.get(text)
        if found is None:
            with self.lock:
                if len(self.known) > MAX_REMEMBERED:
                    self.known.clear()
                found = self.known[text] = self._centre(self.model.encode([text])[0])
        return found

    def nearest(self, text: str, limit: int) -> list[str]:
        """Catalogue skills closest in meaning. Nothing is remembered: this runs as people type."""
        with self.lock:
            scores = self.catalogue @ self._centre(self.model.encode([text])[0])
        return [self.names[i] for i in np.argsort(-scores)[:limit] if scores[i] > 0.4]

    def cosine(self, a: str, b: str) -> float:
        return float(self.vector(a) @ self.vector(b))


if __name__ == "__main__":
    # Rebuild the saved vectors after changing catalogue.json or the model.
    skill_names = json.loads(CATALOGUE.read_text("utf-8"))
    np.save(VECTORS, Embedder(**MODEL, folder=MODEL_FOLDER).encode(skill_names).astype(np.float16))
    print(f"Saved {len(skill_names)} skill vectors")
