"""Build a reviewable case snapshot and check structured receipt details."""

from datetime import timedelta
from uuid import uuid4

from .behaviour import profile
from .flow import trace
from .network import review_network
from .models import Account, Analysis, Case, CaseSummary, Evidence, Ledger, Receipt, utc_now


def investigate(ledger: Ledger) -> Case:
    path = trace(ledger)
    peers, reviews = profile(ledger, {edge.recipient for edge in path.edges})
    nodes = [
        Account(
            id=account, closing_balance_paise=balance,
            retained=path.retained[account], behaviour=reviews.get(account),
        )
        for account, balance in path.closing.items()
    ]
    return Case(
        summary=CaseSummary(
            id=uuid4().hex, title=ledger.title, created_at=utc_now(),
            source_id=ledger.source_id, disputed_paise=ledger.disputed_paise,
            accounts=len(nodes), transfers=len(path.edges),
        ),
        analysis=Analysis(
            source_id=ledger.source_id, disputed_paise=ledger.disputed_paise,
            as_of=ledger.transactions[-1].posted_at, peers=peers, nodes=nodes, edges=path.edges,
            network=review_network(ledger, path.edges),
            caveats=[
                "Bounds assume a complete ledger and a single dispute. Never sum marginal maxima.",
                "Behavioural percentiles compare activity with peers. They cannot establish intent.",
                "Receipt matches check consistency only. All decisions require human review.",
                "Network scores rank patterns using synthetic training data. They do not measure fraud probability.",
            ],
        ),
    )


def check_receipt(case: Case, receipt: Receipt) -> Evidence:
    tx = next((t for t in case.analysis.edges if t.id == receipt.transaction_id), None)
    if tx is None:
        raise ValueError("Transaction is outside this case")
    mismatches = []
    if tx.recipient != receipt.merchant_id:
        mismatches.append("merchant_id")
    if tx.amount_paise != receipt.amount_paise:
        mismatches.append("amount_paise")
    if abs(tx.posted_at - receipt.paid_at) > timedelta(minutes=5):
        mismatches.append("paid_at")
    return Evidence(**receipt.model_dump(), checked_at=utc_now(), mismatches=mismatches)
