"""Repeatable synthetic INR ledgers. Run as a module to export a fixture."""

import argparse
from datetime import datetime, timedelta, timezone
from pathlib import Path
from random import Random

from .models import Ledger, Transfer

START = datetime(2026, 1, 20, 10, tzinfo=timezone(timedelta(hours=5, minutes=30)))


def demo(*, late_credit: bool = False, large: bool = False) -> Ledger:
    rng = Random(225)
    balances = {"ORIGIN": 5_000_000, "HUB": 1_000_000, "ROUTE": 0, "A": 0, "B": 0}
    buyers = [f"BUYER_{i}" for i in range(100)]
    suppliers = [f"VENDOR_{i}" for i in range(10)]
    balances.update(dict.fromkeys(buyers, 0))
    balances.update(dict.fromkeys(suppliers, 0))
    peers = ["SHOP", "TEA"] + [f"STORE_{i}" for i in range(9883 if large else 64)]
    balances.update(dict.fromkeys(peers, 0))
    transactions = []

    def post(name, sender, recipient, amount, when):
        transactions.append(Transfer(
            id=name, sender=sender, recipient=recipient, amount_paise=amount, posted_at=when
        ))

    # Ten historical postings per store, plus a small group of additional
    # customer payments in the large fixture. All bookings precede the case.
    moment = START - timedelta(days=75 if large else 12)
    for i, shop in enumerate(peers):
        received = 0
        for _ in range(8 + int(large and i < 1134)):
            customer = rng.choice(buyers)
            amount = rng.randint(50, 5000) * 100
            balances[customer] += amount
            received += amount
            moment += timedelta(seconds=1)
            post(f"H{len(transactions)}", customer, shop, amount, moment)
        moment += timedelta(minutes=rng.choice([1, 8, 12]))
        for _ in range(2):
            moment += timedelta(seconds=1)
            post(f"H{len(transactions)}", shop, rng.choice(suppliers),
                 received * rng.randint(15, 48) // 100, moment)

    # ROUTE has its own short history of fast onward payments.
    for i in range(5):
        moment += timedelta(minutes=1)
        balances[buyers[i]] += 10_000
        post(f"R{i}_IN", buyers[i], "ROUTE", 10_000, moment)
        moment += timedelta(seconds=15)
        post(f"R{i}_OUT", "ROUTE", suppliers[i], 10_000, moment)

    post("DISPUTE", "ORIGIN", "HUB", 5_000_000, START + timedelta(minutes=3 if late_credit else 1))
    post("SALE", "HUB", "SHOP", 1_000_000, START + timedelta(minutes=2))
    post("FORWARD", "HUB", "ROUTE", 5_000_000, START + timedelta(minutes=4))
    post("SPLIT_A", "ROUTE", "A", 2_998_000, START + timedelta(minutes=5))
    post("SPLIT_B", "ROUTE", "B", 2_000_000, START + timedelta(minutes=6))
    post("CHAI", "ROUTE", "TEA", 2_000, START + timedelta(minutes=7))

    return Ledger(
        title="The ₹20 payment" + (" · later credit" if late_credit else ""),
        source_id="DISPUTE", disputed_paise=5_000_000,
        opening_balances_paise=balances, transactions=transactions,
    )


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--large", action="store_true")
    parser.add_argument("--late-credit", action="store_true")
    parser.add_argument("--output", type=Path)
    args = parser.parse_args()
    body = demo(large=args.large, late_credit=args.late_credit).model_dump_json()
    if args.output:
        args.output.write_text(body + "\n", encoding="utf-8")
    else:
        print(body)
