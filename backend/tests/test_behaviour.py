from datetime import timedelta
from unittest import TestCase

from trace_api.behaviour import History
from trace_api.demo import START, demo
from trace_api.investigate import investigate
from trace_api.models import Ledger


class BehaviourTests(TestCase):
    def test_rapid_share_never_reuses_a_credit(self):
        history = History()
        history.credit("X", 100, START)
        history.debit("A", 60, START)
        history.debit("B", 70, START + timedelta(minutes=5))
        history.credit("Y", 50, START + timedelta(minutes=6))
        history.debit("C", 100, START + timedelta(minutes=12))
        self.assertEqual(history.rapid, 100)
        self.assertEqual(history.incoming, 150)

    def test_sparse_history_and_reproducibility(self):
        ledger = demo()
        analysis = investigate(ledger).analysis
        self.assertEqual(analysis, investigate(ledger).analysis)
        reviews = {node.id: node.behaviour for node in analysis.nodes}
        self.assertIsNone(reviews["ORIGIN"])
        self.assertEqual(reviews["A"].status, "insufficient_history")
        self.assertIsNone(reviews["A"].anomaly_percentile)
        self.assertIsNotNone(reviews["TEA"].anomaly_percentile)
        self.assertGreater(reviews["ROUTE"].anomaly_percentile, reviews["TEA"].anomaly_percentile)

    def test_reference_population_cannot_change_flow_bounds(self):
        ledger = demo()
        small = Ledger(
            title=ledger.title, source_id=ledger.source_id, disputed_paise=ledger.disputed_paise,
            opening_balances_paise=ledger.opening_balances_paise,
            transactions=ledger.transactions[-16:],
        )
        result = investigate(small).analysis
        full = investigate(ledger).analysis
        self.assertEqual(result.peers, 0)
        reviews = {node.id: node.behaviour for node in result.nodes}
        self.assertEqual(reviews["ROUTE"].status, "insufficient_peers")
        self.assertEqual(result.edges, full.edges)
        self.assertEqual([n.retained for n in result.nodes], [n.retained for n in full.nodes])

    def test_large_synthetic_ledger(self):
        ledger = demo(large=True)
        self.assertEqual(len(ledger.transactions), 100_000)
        self.assertEqual(len(ledger.opening_balances_paise), 10_000)
        self.assertEqual(ledger.transactions[-6].id, "DISPUTE")
        self.assertEqual(len(investigate(ledger).analysis.edges), 6)
