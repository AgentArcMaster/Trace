"""Compare the hosted solver with SciPy and verify every example history."""
import json
from pathlib import Path
from random import Random
from shutil import which
from subprocess import run
from unittest import TestCase, skipUnless

from test_flow import enumerate_allocations, make_ledger
from trace_api.demo import demo
from trace_api.investigate import investigate
from trace_api.models import Analysis, Ledger

ROOT = Path(__file__).resolve().parents[2]


def samples():
    yield demo()
    yield demo(late_credit=True)
    for name in ("relay", "payroll"):
        yield Ledger.model_validate_json((ROOT / f"shared/{name}.json").read_bytes())
    for entry in json.loads((ROOT / "frontend/complaints.json").read_bytes()):
        yield Ledger.model_validate(entry)
    yield make_ledger({"A": 5, "B": 1, "C": 0, "D": 0, "E": 0}, [
        ("A", "B", 5), ("B", "C", 3), ("B", "D", 3),
        ("C", "E", 3), ("D", "E", 3), ("E", "A", 4)], 4)
    rng = Random(307)
    for _ in range(150):
        opening = {k: rng.randint(1, 5) for k in "ABCDE"}
        balance = opening.copy()
        postings = []
        for _ in range(10):
            sender = rng.choice([k for k in balance if balance[k]])
            recipient = rng.choice([k for k in balance if k != sender])
            amount = rng.randint(1, balance[sender])
            postings.append((sender, recipient, amount))
            balance[sender] -= amount
            balance[recipient] += amount
        yield make_ledger(opening, postings, rng.randint(1, postings[0][2]))


class HostedTests(TestCase):
    @skipUnless(which("node"), "Validation cases require Node.js 22+")
    def test_benchmark_replays_match_network_on_python(self):
        report = json.loads((ROOT / "frontend/validation.json").read_text())
        for row in report["examples"]:
            with self.subTest(case=row["id"]):
                sample = run(["node", str(ROOT / "tests/benchmark.mjs"), "--case", str(row["id"])],
                             check=True, stdout=-1, timeout=15)
                ledger = Ledger.model_validate_json(sample.stdout)
                network = investigate(ledger).analysis.network
                self.assertEqual(network.model, report["model"])
                self.assertEqual(network.threshold, report["threshold"])
                self.assertEqual(bool(network.patterns), row["rules"])
                self.assertEqual(max((p.score for p in network.patterns), default=None), row["score"])
                flagged = [p for p in network.patterns if p.priority == "review"]
                self.assertEqual(bool(flagged), row["trace"])
                self.assertEqual(any("STORE_40" in p.accounts for p in flagged), row["shopTrace"])

    def test_sample_matches_python(self):
        self.assertEqual(Ledger.model_validate_json((ROOT / 'hosted/sample.json').read_bytes()), demo())

    def verify_history(self, ledger, rows, side, target, expected):
        disputed = dict.fromkeys(ledger.opening_balances_paise, 0)
        balance = ledger.opening_balances_paise.copy()
        moved = {row["id"]: row[side] for row in rows}
        self.assertEqual(moved[target], expected)
        for tx in ledger.transactions:
            value = moved.get(tx.id, 0)
            self.assertTrue(0 <= value <= tx.amount_paise)
            if tx.id == ledger.source_id:
                self.assertEqual(value, ledger.disputed_paise)
            else:
                disputed[tx.sender] -= value
            disputed[tx.recipient] += value
            balance[tx.sender] -= tx.amount_paise
            balance[tx.recipient] += tx.amount_paise
            for account in (tx.sender, tx.recipient):
                self.assertTrue(0 <= disputed[account] <= balance[account])
        self.assertEqual(sum(disputed.values()), ledger.disputed_paise)

    @skipUnless(which("node"), "Hosted cross-checks require Node.js 22+")
    def test_worker_and_witnesses(self):
        ledgers = list(samples())
        output = run(["node", str(ROOT / "tests/parity.mjs")], text=True, check=True,
                     input=json.dumps([l.model_dump(mode="json") for l in ledgers]),
                     stdout=-1, timeout=60)
        results = json.loads(output.stdout)
        self.assertEqual(len(ledgers), len(results))
        for i, (ledger, result) in enumerate(zip(ledgers, results)):
            with self.subTest(i=i):
                hosted = Analysis.model_validate(result["analysis"])
                reference = investigate(ledger).analysis
                self.assertEqual(hosted.edges, reference.edges)
                self.assertEqual(hosted.peers, reference.peers)
                self.assertEqual(hosted.network, reference.network)
                self.assertEqual([n.id for n in hosted.nodes], [n.id for n in reference.nodes])
                for a, b in zip(hosted.nodes, reference.nodes):
                    self.assertEqual(a.retained, b.retained)
                    self.assertEqual(a.closing_balance_paise, b.closing_balance_paise)
                    if b.behaviour:
                        self.assertEqual(a.behaviour.receipts, b.behaviour.receipts)
                        self.assertEqual(a.behaviour.comparisons, b.behaviour.comparisons)
                # Only the small generated ledgers use exhaustive allocation enumeration.
                if ledger.disputed_paise <= 5:
                    moved, remaining = enumerate_allocations(ledger)
                    for edge in hosted.edges:
                        self.assertEqual(moved[edge.id], (edge.exposure.minimum_paise, edge.exposure.maximum_paise))
                    for n in hosted.nodes:
                        self.assertEqual(remaining[n.id], (n.retained.minimum_paise, n.retained.maximum_paise))
                self.assertEqual(len(result["histories"]), len(hosted.edges))
                for tx, rows in zip(hosted.edges, result["histories"]):
                    self.verify_history(ledger, rows, "low", tx.id, tx.exposure.minimum_paise)
                    self.verify_history(ledger, rows, "high", tx.id, tx.exposure.maximum_paise)
