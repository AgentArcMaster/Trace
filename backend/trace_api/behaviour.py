"""Exploratory anomaly detection, deliberately independent of monetary bounds."""

from collections import Counter, defaultdict, deque
from dataclasses import dataclass, field
from datetime import datetime, timedelta

import numpy as np
from sklearn.ensemble import IsolationForest

from .models import Comparison, Ledger, Review

MIN_RECEIPTS = 5
MIN_PEERS = 32
WINDOW = timedelta(minutes=5)
FEATURES = ("rapid_outflow_share", "outflow_share", "largest_payer_share", "payees_per_receipt")


@dataclass
class History:
    receipts: int = 0
    incoming: int = 0
    outgoing: int = 0
    rapid: int = 0
    payers: Counter = field(default_factory=Counter)
    payees: set[str] = field(default_factory=set)
    recent: deque = field(default_factory=deque)

    def credit(self, sender: str, amount: int, when: datetime) -> None:
        self.receipts += 1
        self.incoming += amount
        self.payers[sender] += amount
        self.recent.append((when, amount))

    def debit(self, recipient: str, amount: int, when: datetime) -> None:
        self.outgoing += amount
        self.payees.add(recipient)
        # Match each unit at most once. This timing feature says nothing
        # about whether the debited funds came from a particular credit.
        while self.recent and amount:
            time, available = self.recent.popleft()
            if when - time > WINDOW:
                continue
            matched = min(amount, available)
            amount -= matched
            self.rapid += matched
            if available > matched:
                self.recent.appendleft((time, available - matched))

    def vector(self) -> list[float]:
        return [
            self.rapid / self.incoming,
            min(self.outgoing / self.incoming, 1.0),
            max(self.payers.values()) / self.incoming,
            len(self.payees) / self.receipts,
        ]


def profile(ledger: Ledger, recipients: set[str]) -> tuple[int, dict[str, Review]]:
    histories = defaultdict(History)
    peers = []
    after_source = False
    source = next(tx for tx in ledger.transactions if tx.id == ledger.source_id)
    cutoff = source.posted_at
    for tx in ledger.transactions:
        if not after_source and tx.posted_at >= cutoff:
            # Freeze the reference distribution before the incident. Never
            # use accounts under review as their own baseline.
            peers = [
                histories[key].vector() for key in sorted(histories)
                if key not in recipients and key != source.sender
                and histories[key].receipts >= MIN_RECEIPTS
            ]
            after_source = True
        if not after_source or tx.sender in recipients:
            histories[tx.sender].debit(tx.recipient, tx.amount_paise, tx.posted_at)
        if not after_source or tx.recipient in recipients:
            histories[tx.recipient].credit(tx.sender, tx.amount_paise, tx.posted_at)

    results = {}
    candidates = {}
    for key in sorted(recipients):
        history = histories[key]
        if history.receipts < MIN_RECEIPTS:
            results[key] = Review(status="insufficient_history", receipts=history.receipts)
        elif len(peers) < MIN_PEERS:
            results[key] = Review(status="insufficient_peers", receipts=history.receipts)
        else:
            candidates[key] = history.vector()

    if candidates:
        model = IsolationForest(n_estimators=100, random_state=42, n_jobs=1).fit(peers)
        reference = model.score_samples(peers)
        medians = np.median(peers, axis=0)
        scores = model.score_samples(list(candidates.values()))
        for (key, vector), score in zip(candidates.items(), scores):
            # Strict ranking prevents ties in a homogeneous population from
            # being treated as stronger evidence of an anomaly.
            percentile = 100 * float(np.mean(reference > score))
            results[key] = Review(
                status="review" if percentile >= 95 else "typical",
                receipts=histories[key].receipts,
                anomaly_percentile=round(percentile, 3),
                comparisons=[
                    Comparison(feature=name, observed=round(value, 5), peer_median=round(float(median), 5))
                    for name, value, median in zip(FEATURES, vector, medians)
                ],
            )
    return len(peers), results
