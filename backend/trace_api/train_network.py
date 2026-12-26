"""Rebuild the offline network ranker from synthetic payment episodes.

Run python -m trace_api.train_network in backend/. No case data is read.
"""
import json
from datetime import timedelta
from random import Random

from sklearn.linear_model import LogisticRegression

from .demo import START
from .models import Transfer
from .network import FEATURES, SHARED, describe, rank, times

KINDS = ("relay", "fan_out", "fan_in", "cycle")


def episode(rng, kind, target):
    """Sample a labelled topology, then measure it with the runtime extractor.

    Overlap both classes intentionally. Ordinary batches may be fast and
    uniform. Some coordinated examples reuse known counterparties.
    """
    n = rng.randint(3, 6)
    # Overlapping distributions and a shared fast-batch component.
    compact = rng.random() < (.78 if target else .42)
    uniform = rng.random() < (.73 if target else .44)
    relay_rate = rng.uniform(.45, 1) if target else rng.uniform(0, .66)
    repeat_rate = rng.choice([0, 0, .08, .32]) if target else rng.choice([0, .15, .5, .92])
    gap = rng.randint(3, 18) if compact else rng.randint(25, 80)
    scale = rng.randint(10000, 1000000)
    events, prior = [], set()

    def add(a, b, amount, seconds, core=True):
        tx = Transfer(id=f"T{len(events)}", sender=a, recipient=b,
                      amount_paise=amount, posted_at=START + timedelta(seconds=seconds))
        events.append((tx, core))
        if core and rng.random() < repeat_rate:
            prior.add((a, b))

    def onward(amount):
        return int(amount * (rng.uniform(.88, 1) if rng.random() < relay_rate else rng.uniform(.25, .75)))

    value = scale
    for i in range(n):
        amount = int(scale * rng.uniform(.89 if uniform else .17, 1))
        t = (i + 1) * gap
        spoke = f"R{i}"
        if kind == "cycle":
            add(spoke, f"R{(i+1) % n}", value, t)
            value = onward(value)
        elif kind == "relay":
            add("H", spoke, amount, t)
            add(spoke, "P", onward(amount), t + gap + 1)
        elif kind == "fan_out":
            add("H", spoke, amount, t)
            if rng.random() < relay_rate:
                add(spoke, "P", int(amount * .97), t + 39, False)
        else:
            add(spoke, "P", amount, t)
            if rng.random() < relay_rate:
                add("H", spoke, amount, t - 2, False)
    events.sort(key=lambda pair: pair[0].posted_at)
    ids = [i for i, (_, main) in enumerate(events) if main]
    edges = [tx for tx, _ in events]
    return describe(kind, ids, edges, times(edges), prior)[0]


def dataset(seed, count):
    rng = Random(seed)
    for _ in range(count):
        for kind in KINDS:
            for label in (0, 1):
                yield episode(rng, kind, label), label


def train():
    examples = list(dataset(409, 400))
    model = LogisticRegression(max_iter=1000).fit(
        [[row[name] for name in FEATURES] for row, _ in examples],
        [label for _, label in examples],
    )
    return {
        "version": "trace-network-v1",
        "training": "synthetic episodes",
        "examples": len(examples),
        "threshold": 70,
        "intercept": round(float(model.intercept_[0]), 7),
        "weights": {k: round(float(v), 7) for k, v in zip(FEATURES, model.coef_[0])},
    }


if __name__ == "__main__":
    result = train()
    (SHARED / "network-model.json").write_text(json.dumps(result, indent=2) + "\n", encoding="utf-8")
    counts = {"tp": 0, "fp": 0, "tn": 0, "fn": 0}
    for features, target in dataset(1671, 100):
        positive = rank(features, result) >= result["threshold"]
        counts[("t" if positive == target else "f") + ("p" if positive else "n")] += 1
    print("Held-out synthetic episodes only", counts)
