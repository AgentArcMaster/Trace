"""Topology, timing, feature independence, and saved-case compatibility."""
from datetime import timedelta
from unittest import TestCase

from trace_api.demo import START, demo
from trace_api.investigate import investigate
from trace_api.models import Case, Ledger, Transfer
from trace_api.network import SHARED, candidates, describe, parameters, times
from trace_api.train_network import train


def sample(name="relay"):
    return Ledger.model_validate_json((SHARED / (name + ".json")).read_bytes())


def patterns(rows):
    events = [Transfer(id=f"T{i}", sender=a, recipient=b, amount_paise=n,
                       posted_at=START + timedelta(seconds=t))
              for i, (t, a, b, n) in enumerate(rows)]
    ms = times(events)
    return [(kind, ids, *describe(kind, ids, events, ms, set()))
            for kind, ids in candidates(events, ms)]


class NetworkTests(TestCase):
    def test_training_is_reproducible(self):
        actual, expected = train(), parameters()
        self.assertEqual(actual["examples"], 3200)
        for key in expected["weights"]:
            self.assertAlmostEqual(actual["weights"][key], expected["weights"][key], places=5)
        self.assertAlmostEqual(actual["intercept"], expected["intercept"], places=5)

    def test_network_routes_have_verifiable_evidence(self):
        analysis = investigate(sample()).analysis
        review = analysis.network
        findings = {p.kind: p for p in review.patterns}
        self.assertEqual(len(review.patterns), 4)
        self.assertEqual(findings["cycle"].transfer_ids, ["LEG_1", "LEG_2", "RETURN"])
        self.assertEqual(findings["cycle"].duration_seconds, 25)
        self.assertEqual(findings["relay"].accounts, ["HUB", "R1", "R2", "R3", "POOL"])
        self.assertEqual(findings["relay"].duration_seconds, 41)
        self.assertEqual(findings["fan_out"].supporting_ids, ["PASS_1", "PASS_2", "PASS_3"])
        self.assertEqual(findings["relay"].features["rapid_share"], 1)
        for p in review.patterns:
            self.assertGreaterEqual(p.score, review.threshold)
            self.assertEqual(p.priority, "review")
            self.assertTrue(set(p.transfer_ids + p.supporting_ids) <= {tx.id for tx in analysis.edges})

    def test_payroll_and_tea_are_context(self):
        payroll = investigate(sample("payroll")).analysis.network
        p, = payroll.patterns
        self.assertEqual(p.kind, "fan_out")
        self.assertEqual(p.features["repeat_share"], 1)
        self.assertEqual(p.features["rapid_share"], 0)
        self.assertEqual(p.priority, "context")
        self.assertEqual(investigate(demo()).analysis.network.patterns[0].priority, "context")

    def test_delayed_return_changes_pattern_without_changing_bounds(self):
        ledger = sample()
        before = investigate(ledger).analysis
        ledger.transactions[-1].posted_at += timedelta(minutes=35)
        after = investigate(ledger).analysis
        self.assertEqual([e.exposure for e in before.edges], [e.exposure for e in after.edges])
        self.assertEqual({p.kind for p in after.network.patterns}, {"relay", "fan_in", "fan_out"})

    def test_cycles_need_posting_order_and_at_least_three_accounts(self):
        self.assertEqual(patterns([(0, "A", "B", 90), (1, "B", "A", 90)]), [])
        self.assertEqual(patterns([(0, "A", "B", 90), (1, "C", "A", 90), (2, "B", "C", 90)]), [])
        start = [(0, "A", "B", 90), (1, "B", "C", 90)]
        self.assertEqual(patterns(start + [(1800, "C", "A", 90)])[0][0], "cycle")
        self.assertEqual(patterns(start + [(1800.001, "C", "A", 90)]), [])

    def test_relay_needs_distinct_intermediaries_and_both_legs_inside_window(self):
        pair = [(0, "A", "B", 50), (10, "B", "C", 50)]
        self.assertEqual(patterns(pair + [(20, "A", "B", 50), (30, "B", "C", 40)]), [])
        second = pair + [(20, "A", "D", 50)]
        self.assertEqual(patterns(second + [(600, "D", "C", 40)])[0][0], "relay")
        self.assertEqual(patterns(second + [(601, "D", "C", 40)]), [])
        self.assertEqual(patterns(second + [(30, "D", "E", 40)]), [])

    def test_burst_requires_distinct_peers_and_no_shared_support(self):
        pairs = [(0, "A", "B", 50), (1, "A", "B", 50), (2, "A", "C", 50)]
        self.assertEqual(patterns(pairs), [])
        kind, ids, features, support = patterns(pairs + [(3, "A", "D", 50), (4, "B", "X", 50)])[0]
        self.assertEqual((kind, ids), ("fan_out", [0, 1, 2, 3]))
        self.assertEqual((features["rapid_share"], support), (.25, [4]))

    def test_old_case_does_not_receive_fabricated_network_result(self):
        old = investigate(sample()).model_dump()
        del old["analysis"]["network"]
        self.assertIsNone(Case.model_validate(old).analysis.network)

    def test_unrelated_activity_cannot_create_a_cycle_in_trace(self):
        ledger = sample("payroll")
        rows = list(ledger.transactions)
        opening = {**ledger.opening_balances_paise, "X": 100, "Y": 0, "Z": 0}
        for i, (a, b) in enumerate([("X", "Y"), ("Y", "Z"), ("Z", "X")]):
            rows.append(Transfer(id=f"EDGE{i}", sender=a, recipient=b, amount_paise=100,
                                 posted_at=START + timedelta(minutes=4, seconds=i)))
        changed = Ledger(**(ledger.model_dump() | {"transactions": rows, "opening_balances_paise": opening}))
        self.assertEqual(investigate(changed).analysis.network, investigate(ledger).analysis.network)
