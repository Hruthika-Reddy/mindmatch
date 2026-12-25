# AI matching: method and results

## The problem

The first version compared letters. "ML" and "Machine Learning" did not match, while
"C" matched "React" because "react" contains a "c".

## The method

Two skills are compared in this order:

1. **Same name** → full match
2. **Shared whole words**, such as "JEE" and "JEE Main" → partial match
3. **Initials**, such as "DSA" → near-full match
4. **Meaning**, using sentence embeddings

For step 4, the model `gte-small` turns each name into 384 numbers. Names with similar
meanings get similar numbers, compared by cosine similarity. The average of the app's
775 listed skills is subtracted first, because the model scores any two short names as
fairly alike.

There are two levels. A **strong** match can say "they can teach you". A **weak** match
only affects ranking. Two different names from the app's own list, such as Java and
JavaScript, are never strong through meaning alone.

The model is 34 MB, runs on the CPU in about 3 ms per new skill, costs nothing and sends
no data out. If it can't load, matching falls back to steps 1–3.

## Choosing the model (tuning topics)

| Model | Size | Top 3 right |
|---|---|---|
| all-MiniLM-L6-v2 | 23 MB | 78.8% |
| bge-small-en-v1.5 | 34 MB | 82.4% |
| **gte-small** | **34 MB** | **85.3%** |
| bge-base-en-v1.5 | 110 MB | 82.1% |

## Results (test topics, not used for tuning)

**Finding related skills**

| Method | Best result right | Top 3 right | Strong matches right | Related pairs found as strong | Look-alikes accepted |
|---|---|---|---|---|---|
| Original (letters) | 12% | 6% | 75% | 3% | 0% |
| Words and initials | 14% | 7% | 100% | 4% | 0% |
| **AI meaning** | **84%** | **67%** | **100%** | **13%** | **0%** |

**Top 5 partners who teach what the learner wants** (simulated learners, 5 runs)

| Method | 30 learners | 100 learners | 300 learners |
|---|---|---|---|
| Original (letters) | 29% ±5 | 28% ±4 | 39% ±5 |
| Words and initials | 33% ±9 | 36% ±4 | 50% ±3 |
| **AI meaning** | **78% ±9** | **45% ±4** | **51% ±3** |

**Counting partners where either one can teach the other**

| Method | 30 learners | 100 learners | 300 learners |
|---|---|---|---|
| Original (letters) | 27% ±5 | 48% ±3 | 75% ±3 |
| Words and initials | 33% ±15 | 58% ±3 | 96% ±2 |
| **AI meaning** | **79% ±9** | **70% ±4** | **96% ±2** |

Precision@5 is divided by the best score possible, so 100% means nothing better existed.
± is the standard deviation between runs.

## What this shows

- AI helps most when there are few learners, because few people type exactly the same words.
- With 300 learners picking from about 75 phrases, exact matches fill the top 5, so AI
  adds little over word matching.
- Strong matches are deliberately strict: always right in this test, but only 13% of
  related pairs are found. The others still help the ranking as weak matches.

## Limits

- The test data is small (20 topics, 21 look-alike pairs) and was labelled by one author (an AI
  assistant), not by several people. Checking the labels yourself would strengthen it.
- The learners are simulated. Real users' feedback would be stronger evidence.
- After the first test run, the partner test was changed: community sizes and the
  "either one" definition were added. The engine and its thresholds were not changed.
- The model is mainly for English.

## Repeat it

```powershell
.venv\Scripts\python -m evaluation.compare_models   # downloads the other models
.venv\Scripts\python -m evaluation.evaluate
```

Data: `topics.json`. After changing `app/catalogue.json`, run `python -m app.embeddings`.
