"""Check the optimiser against exhaustive allocations on small ledgers."""

from datetime import datetime, timedelta, timezone
from random import Random
from unittest import TestCase

from pydantic import ValidationError

from trace_api.demo import demo
from trace_api.flow import TraceTooLarge, trace
from trace_api.models import MAX_DISPUTE, MAX_TRACE, Ledger, Transfer


def make_ledger(opening, postings, dispute=1):
    return Ledger(
        title="Flow test", source_id="T0", disputed_paise=dispute,
        opening_balances_paise=opening,
        transactions=[
            Transfer(
                id=f"T{i}", sender=sender, recipient=recipient, amount_paise=amount,
                posted_at=datetime(2026, 1, 1, tzinfo=timezone.utc) + timedelta(seconds=i),
            )
            for i, (sender, recipient, amount) in enumerate(postings)
        ],
    )


def enumerate_allocations(ledger):
    """Independent integer oracle. Every branch is one feasible history."""
    balances = ledger.opening_balances_paise.copy()
    states = [dict.fromkeys(balances, 0)]
    moved = {}
    for tx in ledger.transactions:
        following = []
        choices = []
        for state in states:
            sender, recipient = tx.sender, tx.recipient
            if tx.id == ledger.source_id:
                possibilities = [ledger.disputed_paise]
            else:
                ordinary = balances[sender] - state[sender]
                low = max(0, tx.amount_paise - ordinary)
                high = min(state[sender], tx.amount_paise)
                possibilities = range(low, high + 1)
            for value in possibilities:
                next_state = state.copy()
                if tx.id != ledger.source_id:
                    next_state[sender] -= value
                next_state[recipient] += value
                following.append(next_state)
                choices.append(value)
        states = following
        moved[tx.id] = min(choices), max(choices)
        balances[tx.sender] -= tx.amount_paise
        balances[tx.recipient] += tx.amount_paise
    return moved, {
        key: (min(s[key] for s in states), max(s[key] for s in states)) for key in balances
    }


def pair(bounds):
    return bounds.minimum_paise, bounds.maximum_paise


class FlowTests(TestCase):
    def compare_oracle(self, ledger):
        result = trace(ledger)
        edges, retained = enumerate_allocations(ledger)
        self.assertEqual(
            {tx.id: pair(tx.exposure) for tx in result.edges},
            {key: value for key, value in edges.items() if value[1]},
        )
        for account in retained:
            actual = pair(result.retained[account]) if account in result.retained else (0, 0)
            self.assertEqual(actual, retained[account], account)

    def test_mixed_funds_and_time_reversal(self):
        early = trace(demo())
        exposure = {t.id: pair(t.exposure) for t in early.edges}
        self.assertEqual(exposure["SALE"], (0, 1_000_000))
        self.assertEqual(exposure["FORWARD"], (4_000_000, 5_000_000))
        self.assertEqual(exposure["CHAI"], (0, 2_000))
        late = trace(demo(late_credit=True))
        self.assertNotIn("SHOP", late.closing)
        self.assertEqual(pair(late.retained["TEA"]), (2_000, 2_000))

    def test_split_rejoin_and_return(self):
        ledger = make_ledger(
            {"A": 5, "B": 1, "C": 0, "D": 0, "E": 0},
            [("A", "B", 5), ("B", "C", 3), ("B", "D", 3),
             ("C", "E", 3), ("D", "E", 3), ("E", "A", 4)], 4,
        )
        self.compare_oracle(ledger)
        self.assertEqual(pair(trace(ledger).retained["A"]), (2, 4))

    def test_generated_ledgers_against_all_feasible_allocations(self):
        rng = Random(73)
        for seed in range(150):
            opening = {account: rng.randint(1, 5) for account in "ABCDE"}
            balances = opening.copy()
            transfers = []
            for _ in range(10):
                sender = rng.choice([key for key, amount in balances.items() if amount])
                recipient = rng.choice([key for key in balances if key != sender])
                value = rng.randint(1, balances[sender])
                transfers.append((sender, recipient, value))
                balances[sender] -= value
                balances[recipient] += value
            with self.subTest(seed=seed):
                self.compare_oracle(make_ledger(opening, transfers, rng.randint(1, transfers[0][2])))

    def test_large_capacity_and_partial_dispute(self):
        amount = MAX_DISPUTE
        ledger = make_ledger(
            {"A": 5 * amount, "B": 0, "C": 0},
            [("A", "B", 5 * amount), ("B", "C", 5 * amount - 1)], amount,
        )
        self.assertEqual(pair(trace(ledger).retained["C"]), (amount - 1, amount))

    def test_does_not_truncate_a_case(self):
        postings = [("A", "B", 1), ("B", "A", 1)] * (MAX_TRACE // 2 + 1)
        with self.assertRaises(TraceTooLarge):
            trace(make_ledger({"A": 1, "B": 0}, postings))

    def test_rejects_invalid_ledger(self):
        ledger = make_ledger({"A": 2, "B": 0}, [("A", "B", 2), ("B", "A", 1)])
        for patch in [
            {"id": "T0"}, {"amount_paise": 0}, {"amount_paise": 0.5},
            {"amount_paise": True}, {"amount_paise": 3}, {"sender": "C"},
            {"sender": "A"}, {"posted_at": "2026-01-01T00:00:00"},
            {"posted_at": "2026-01-01T05:30:00+05:30"}, {"posted_at": 12345},
        ]:
            data = ledger.model_dump()
            data["transactions"][1].update(patch)
            with self.subTest(patch=patch), self.assertRaises(ValidationError):
                Ledger.model_validate(data)

    def test_sort_by_absolute_posting_time(self):
        ledger = make_ledger({"A": 1, "B": 0}, [("A", "B", 1), ("B", "A", 1)])
        data = ledger.model_dump()
        data["transactions"].reverse()
        data["transactions"][0]["posted_at"] = "2026-01-01T05:30:01+05:30"
        self.assertEqual(Ledger.model_validate(data), ledger)
