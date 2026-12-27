"""Review time-ordered structures on the traced transfers, independently of bounds."""

import json
import math
from collections import defaultdict
from functools import lru_cache
from pathlib import Path

from .models import Ledger, NetworkReview, Pattern, Transfer

SHARED = Path(__file__).resolve().parents[2] / "shared"
BURST_MS = 600_000
LOOP_MS = 1_800_000
RAPID_MS = 180_000
FEATURES = ("speed", "similarity", "rapid_share", "repeat_share")
KINDS = ("relay", "cycle", "fan_out", "fan_in")


@lru_cache
def parameters():
    return json.loads((SHARED / "network-model.json").read_text(encoding="utf-8"))


def times(edges):
    return [round(e.posted_at.timestamp() * 1000) for e in edges]


def candidates(edges, ms):
    """Each event indexes one chronological edge. Never enumerate all paths."""
    outgoing, incoming, routes = defaultdict(list), defaultdict(list), defaultdict(list)
    for j, e in enumerate(edges):
        for i in reversed(incoming[e.sender]):
            if ms[j] - ms[i] > BURST_MS:
                break
            if edges[i].sender != e.recipient:
                routes[edges[i].sender, e.recipient].append((i, j))
        outgoing[e.sender].append(j)
        incoming[e.recipient].append(j)

    # Disjoint bursts per hub. Advance one posting on a miss, so an isolated
    # earlier payment cannot suppress the beginning of a later burst.
    for kind, groups, attr in (("fan_out", outgoing, "recipient"), ("fan_in", incoming, "sender")):
        for group in groups.values():
            start = 0
            while start < len(group):
                end = start + 1
                while end < len(group) and ms[group[end]] - ms[group[start]] <= BURST_MS:
                    end += 1
                ids = group[start:end]
                if len({getattr(edges[i], attr) for i in ids}) >= 3:
                    yield kind, ids
                    start = end
                else:
                    start += 1

    # One representative pair per intermediary, with both legs in the
    # same window and the same two endpoints. Prefer the most recent credit.
    for pairs in routes.values():
        active, best = {}, []
        for i, j in pairs:
            relay = edges[i].recipient
            if relay not in active or i > active[relay][0]:
                active[relay] = (i, j)
            active = {key: pair for key, pair in active.items() if ms[j] - ms[pair[0]] <= BURST_MS}
            if len(active) * 2 > len(best):
                best = sorted(k for pair in active.values() for k in pair)
        if len(best) >= 4:
            yield "relay", best

    # For every closing payment, find one earliest-arriving path back to
    # its sender. Skip direct reversals and never revisit an account.
    for j, close in enumerate(edges):
        start, end = close.recipient, close.sender
        reached = {start: []}
        for i in range(j):
            tx = edges[i]
            if ms[j] - ms[i] > LOOP_MS or tx.sender not in reached or tx.recipient in reached:
                continue
            if tx.recipient == end and tx.sender == start:
                continue
            reached[tx.recipient] = reached[tx.sender] + [i]
            if tx.recipient == end:
                yield "cycle", reached[end] + [j]
                break


def describe(kind, ids, edges, ms, prior):
    """Build interpretable features. Supporting matches are context, never attribution."""
    chosen = [edges[i] for i in ids]
    amounts = [e.amount_paise for e in chosen]
    duration = ms[ids[-1]] - ms[ids[0]]
    support = set()

    def comparable(i, j):
        a, b = edges[i], edges[j]
        return (a.recipient == b.sender and 0 < ms[j] - ms[i] <= RAPID_MS
                and 4 * a.amount_paise <= 5 * b.amount_paise <= 6 * a.amount_paise)

    if kind in ("fan_out", "fan_in"):
        hits = []
        for i in ids:
            if kind == "fan_out":
                partner = next((j for j in range(i + 1, len(edges))
                                if j not in support and comparable(i, j)), None)
            else:
                partner = next((j for j in range(i - 1, -1, -1)
                                if j not in support and comparable(j, i)), None)
            hits.append(partner is not None)
            if partner is not None:
                support.add(partner)
    elif kind == "cycle":
        hits = [comparable(a, b) for a, b in zip(ids, ids[1:])]
    else:
        first = edges[ids[0]].sender
        via = {edges[i].recipient: i for i in ids if edges[i].sender == first}
        hits = [comparable(via[edges[j].sender], j) for j in ids if edges[j].sender != first]

    features = {
        "speed": 1 - duration / (LOOP_MS if kind == "cycle" else BURST_MS),
        "similarity": min(amounts) / max(amounts),
        "rapid_share": sum(hits) / len(hits),
        "repeat_share": sum((tx.sender, tx.recipient) in prior for tx in chosen) / len(ids),
    }
    return {k: math.floor(v * 10000 + .5) / 10000 for k, v in features.items()}, sorted(support.difference(ids))


def rank(features, model):
    logit = model["intercept"] + sum(features[k] * model["weights"][k] for k in FEATURES)
    return math.floor(100 / (1 + math.exp(-logit)) + .5)


def review_network(ledger: Ledger, edges: list[Transfer]) -> NetworkReview:
    model = parameters()
    ms = times(edges)
    prior = set()
    for tx in ledger.transactions:
        if tx.posted_at >= edges[0].posted_at:
            break
        prior.add((tx.sender, tx.recipient))
    patterns = []
    for kind, ids in candidates(edges, ms):
        features, support = describe(kind, ids, edges, ms, prior)
        score = rank(features, model)
        patterns.append(Pattern(
            kind=kind, score=score, priority="review" if score >= model["threshold"] else "context",
            accounts=list(dict.fromkeys(k for i in ids for k in (edges[i].sender, edges[i].recipient))),
            transfer_ids=[edges[i].id for i in ids], supporting_ids=[edges[i].id for i in support],
            features=features, duration_seconds=(ms[ids[-1]] - ms[ids[0]]) / 1000,
        ))
    patterns.sort(key=lambda p: (-p.score, KINDS.index(p.kind), ":".join(p.transfer_ids)))
    return NetworkReview(
        model=model["version"], threshold=model["threshold"], patterns=patterns,
        weights=model["weights"], intercept=model["intercept"],
    )
