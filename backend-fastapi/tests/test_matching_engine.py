import pytest

from app.matching_engine import compute_match_score, coverage, get_match_reasons, similarity

A = {"subjects": ["JEE Main"], "skills_have": ["Python"], "skills_want": ["React"],
     "availability": ["Monday"], "preparation_level": "Beginner"}
B = {**A, "skills_have": ["React"], "skills_want": ["Python"]}


def test_perfect_swap_scores_100():
    assert compute_match_score(A, B) == 100


def test_empty_profiles_score_low():
    assert compute_match_score({}, {}) < 10


@pytest.mark.parametrize("a,b", [("C", "React"), ("C", "C++"), ("Java", "JavaScript"), ("R", "Docker")])
def test_unrelated_skills_do_not_match(a, b):
    assert similarity(a, b) == 0


def test_related_skills():
    assert similarity("python", "Python ") == 1
    assert 0 < similarity("JEE", "JEE Main") < 1
    assert coverage(["React", "SQL"], ["react"]) == 0.5


def test_score_is_symmetric_and_in_range():
    people = [A, B, {}, {**A, "subjectDetails": ["Optics"], "reputation_score": 4},
              {**B, "teachSubjectDetails": ["Optics", "Waves"], "reputation_score": 999},
              {"subjects": ["JEE", "NEET UG"], "preparation_level": "Advanced"}]
    for x in people:
        for y in people:
            assert 0 <= compute_match_score(x, y) <= 100
            assert compute_match_score(x, y) == compute_match_score(y, x)


def test_better_partner_ranks_higher():
    assert compute_match_score(A, B) > compute_match_score(A, {**B, "skills_have": ["Tamil"]})


def test_reasons():
    reasons = get_match_reasons(A, B)
    assert "You can teach them: Python" in reasons and "They can teach you: React" in reasons
    assert get_match_reasons(A, {**B, "skills_have": ["C"]}).count("They can teach you: C") == 0


def test_the_same_subject_at_another_level_matches():
    assert similarity("Spoken English (Beginner)", "Spoken English (Advanced – Fluency)") >= 0.9
    assert similarity("Microsoft Excel (Advanced)", "Microsoft Excel") >= 0.9
    # Other notes in brackets still matter
    assert similarity("Mathematics (Class 9-10)", "Mathematics (Class 11-12)") < 0.9
