"""Matching by meaning. Uses the real model (34 MB, downloaded on first run)."""
import time

import pytest

from app import matching_engine as engine


@pytest.fixture(scope="module", autouse=True)
def ai():
    assert engine.load_ai_model()
    yield
    engine._meaning = None
    engine.similarity.cache_clear()


@pytest.mark.parametrize("offer,want", [
    ("ML", "Machine Learning"), ("DSA", "Data Structures & Algorithms"),
    ("SOM", "Strength of Materials"), ("ReactJS", "React.js"), ("Maths", "Mathematics")])
def test_different_names_for_one_skill_are_strong(offer, want):
    assert engine.shared([offer], [want]) == [offer]


@pytest.mark.parametrize("a,b", [("Java", "JavaScript"), ("C", "React"), ("C", "C++"),
                                 ("Physics", "Chemistry"), ("CLAT", "CAT"), ("Ruby", "Rust")])
def test_lookalikes_are_never_strong(a, b):
    assert engine.shared([a], [b]) == []


def test_related_beats_unrelated():
    related = engine.similarity("Neural Networks", "Deep Learning")
    assert related > engine.similarity("Photography", "Deep Learning")
    assert related == engine.similarity("Deep Learning", "Neural Networks")


def test_scores_stay_in_range_and_perfect_swap_is_100():
    a = {"skills_have": ["ML"], "skills_want": ["Spoken English"], "availability": ["Monday"], "subjects": ["GATE"]}
    b = {**a, "skills_have": ["Spoken English"], "skills_want": ["ML"]}
    assert engine.compute_match_score(a, b) == 100
    assert 0 <= engine.compute_match_score(a, {}) < 10
    odd = {"skills_have": ["", "🙂", "?!", "x" * 200], "skills_want": ["मशीन लर्निंग"]}
    assert 0 <= engine.compute_match_score(a, odd) <= 100


def test_fast_enough_for_two_thousand_learners():
    names = [" ".join(sorted(n)) for n in list(engine.CATALOGUE)[:150]]
    people = [{"skills_have": [names[i % 150], names[(i * 7) % 150]], "skills_want": [names[(i * 3) % 150]],
               "subjects": [names[(i * 11) % 150]]} for i in range(2000)]
    start = time.perf_counter()
    for person in people:
        engine.compute_match_score(people[0], person)
    assert time.perf_counter() - start < 5


def test_works_without_the_model(monkeypatch):
    monkeypatch.setattr("app.embeddings.Embedder", None)
    monkeypatch.setattr(engine, "_meaning", None)
    engine.similarity.cache_clear()
    assert engine.load_ai_model() is False
    assert engine.similarity("Python", "python") == 1
    engine.similarity.cache_clear()


def test_server_uses_ai(server, new_user):
    for _ in range(100):
        if server.http.get(f"{server.url}/api/health").json()["ai_matching"]:
            break
        time.sleep(0.2)
    me = new_user(skills_have=["Guitar"], skills_want=["ML"])
    teacher = new_user(skills_have=["Machine Learning"], skills_want=["Guitar"])
    other = new_user(skills_have=["Photography"], skills_want=["Tamil"])
    found = [p for p in me.http.get("/matching/partners").json() if p["id"] in (teacher.id, other.id)]
    assert [p["id"] for p in found] == [teacher.id, other.id]
    assert "They can teach you: Machine Learning" in found[0]["match_reasons"]
