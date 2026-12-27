"""Contracts shared by the demo, HTTP API, and analysis engine."""

from datetime import datetime, timezone
from typing import Annotated, Literal

from pydantic import (
    AwareDatetime, BaseModel, BeforeValidator, ConfigDict, Field,
    StringConstraints, model_validator,
)

# Keep customer-supplied numbers exactly representable by JS clients.
MAX_MONEY = 9_007_199_254_740_991
# SciPy's max-flow implementation uses signed 32-bit arc capacities.
MAX_DISPUTE = 2_000_000_000
MAX_TRANSFERS = 100_000
MAX_ACCOUNTS = 10_000
MAX_TRACE = 250

Identifier = Annotated[str, StringConstraints(pattern=r"^[A-Za-z0-9_-]{1,48}$")]
Money = Annotated[int, Field(strict=True, ge=0, le=MAX_MONEY)]
PositiveMoney = Annotated[int, Field(strict=True, gt=0, le=MAX_MONEY)]


def timestamp(value):
    if not isinstance(value, (str, datetime)):
        raise ValueError("Use an ISO 8601 timestamp with an explicit UTC offset")
    if isinstance(value, str) and "T" not in value:
        raise ValueError("Use an ISO 8601 timestamp with an explicit UTC offset")
    return value


Instant = Annotated[AwareDatetime, BeforeValidator(timestamp)]


class Contract(BaseModel):
    model_config = ConfigDict(extra="forbid")


class Transfer(Contract):
    id: Identifier
    sender: Identifier
    recipient: Identifier
    amount_paise: PositiveMoney
    posted_at: Instant


class Ledger(Contract):
    title: str = Field(min_length=1, max_length=100, pattern=r"\S")
    source_id: Identifier
    disputed_paise: int = Field(strict=True, gt=0, le=MAX_DISPUTE)
    opening_balances_paise: dict[Identifier, Money] = Field(min_length=2, max_length=MAX_ACCOUNTS)
    transactions: list[Transfer] = Field(min_length=1, max_length=MAX_TRANSFERS)

    @model_validator(mode="after")
    def check_ledger(self):
        self.transactions.sort(key=lambda tx: tx.posted_at)
        balances = self.opening_balances_paise.copy()
        ids = set()
        last_time = {}
        for tx in self.transactions:
            if tx.id in ids:
                raise ValueError(f"Duplicate transaction ID {tx.id}")
            ids.add(tx.id)
            if tx.sender == tx.recipient:
                raise ValueError(f"Self-transfer at {tx.id}")
            for account in (tx.sender, tx.recipient):
                if account not in balances:
                    raise ValueError(f"Missing opening balance at {tx.id}")
                if last_time.get(account) == tx.posted_at:
                    raise ValueError(f"Ambiguous posting order at {tx.id}")
                last_time[account] = tx.posted_at
            if balances[tx.sender] < tx.amount_paise:
                raise ValueError(f"Insufficient funds at {tx.id}")
            balances[tx.sender] -= tx.amount_paise
            balances[tx.recipient] += tx.amount_paise
            if balances[tx.recipient] > MAX_MONEY:
                raise ValueError(f"Balance exceeds supported precision at {tx.id}")
            if tx.id == self.source_id and self.disputed_paise > tx.amount_paise:
                raise ValueError("Dispute exceeds the source transfer")
        if self.source_id not in ids:
            raise ValueError("Unknown source transaction")
        return self


class Bounds(Contract):
    minimum_paise: Money
    maximum_paise: Money


class TracedTransfer(Transfer):
    exposure: Bounds


class Comparison(Contract):
    feature: str
    observed: float
    peer_median: float


class Review(Contract):
    status: Literal["review", "typical", "insufficient_history", "insufficient_peers"]
    receipts: int
    anomaly_percentile: float | None = None
    comparisons: list[Comparison] = Field(default_factory=list)


class Account(Contract):
    id: Identifier
    closing_balance_paise: Money
    retained: Bounds
    behaviour: Review | None


class Pattern(Contract):
    kind: Literal["relay", "cycle", "fan_out", "fan_in"]
    accounts: list[Identifier]
    transfer_ids: list[Identifier]
    supporting_ids: list[Identifier]
    duration_seconds: float
    features: dict[str, float]
    score: int = Field(ge=0, le=100)
    priority: Literal["review", "context"]


class NetworkReview(Contract):
    model: str
    threshold: int
    patterns: list[Pattern]
    # Keep the fitted coefficients with each snapshot for later explanation.
    weights: dict[str, float] | None = None
    intercept: float | None = None


class Analysis(Contract):
    source_id: Identifier
    disputed_paise: Money
    as_of: AwareDatetime
    peers: int
    nodes: list[Account]
    edges: list[TracedTransfer]
    caveats: list[str]
    # Older stored investigations predate network review.
    network: NetworkReview | None = None


class Receipt(Contract):
    receipt_id: Identifier
    transaction_id: Identifier
    merchant_id: Identifier
    amount_paise: PositiveMoney
    paid_at: Instant


class Evidence(Receipt):
    checked_at: AwareDatetime
    mismatches: list[Literal["merchant_id", "amount_paise", "paid_at"]]


class CaseSummary(Contract):
    id: Identifier
    title: str
    created_at: AwareDatetime
    source_id: Identifier
    disputed_paise: Money
    accounts: int
    transfers: int


class Case(Contract):
    summary: CaseSummary
    analysis: Analysis
    evidence: list[Evidence] = Field(default_factory=list)


def utc_now() -> datetime:
    return datetime.now(timezone.utc)
