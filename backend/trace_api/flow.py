"""Exact, case-local bounds on the movement of a single disputed credit."""

from dataclasses import dataclass

from scipy.sparse import csr_matrix
from scipy.sparse.csgraph import maximum_flow

from .models import MAX_TRACE, Bounds, Ledger, TracedTransfer, Transfer


class TraceTooLarge(ValueError):
    """Refuse an incomplete graph instead of silently dropping transfers."""


Arc = tuple[int, int]
INLET = 0
OUTLET = 1


@dataclass
class Trace:
    edges: list[TracedTransfer]
    closing: dict[str, int]
    retained: dict[str, Bounds]


def trace(ledger: Ledger) -> Trace:
    amount = ledger.disputed_paise
    balances = ledger.opening_balances_paise.copy()
    latest: dict[str, int] = {}
    capacities: dict[Arc, int] = {}
    tracked: list[tuple[Transfer, Arc]] = []
    seen: dict[str, None] = {}
    next_vertex = 2

    def advance(account: str, carry: int) -> int:
        # A fresh vertex at every event prohibits travelling backwards in time.
        nonlocal next_vertex
        vertex = next_vertex
        next_vertex += 1
        if account in latest and carry:
            capacities[latest[account], vertex] = min(amount, carry)
        latest[account] = vertex
        return vertex

    for tx in ledger.transactions:
        sender, recipient = tx.sender, tx.recipient
        balances[sender] -= tx.amount_paise
        previous = balances[recipient]
        balances[recipient] += tx.amount_paise

        if tx.id == ledger.source_id:
            origin = (INLET, advance(recipient, 0))
            capacities[origin] = amount
            tracked.append((tx, origin))
            seen[sender] = seen[recipient] = None
        elif sender in latest:
            if len(tracked) >= MAX_TRACE:
                raise TraceTooLarge(f"More than {MAX_TRACE} connected transfers. Use a shorter complete window.")
            before = latest[sender]
            arc = (before, advance(recipient, previous))
            capacities[arc] = min(amount, tx.amount_paise)
            tracked.append((tx, arc))
            seen[recipient] = None
            if balances[sender]:
                advance(sender, balances[sender])
            else:
                del latest[sender]

    terminal = {account: (vertex, OUTLET) for account, vertex in latest.items()}
    for account, arc in terminal.items():
        capacities[arc] = min(amount, balances[account])

    rows, cols = zip(*capacities)
    graph = csr_matrix(
        (list(capacities.values()), (rows, cols)),
        shape=(next_vertex, next_vertex),
        dtype="int64",
    )

    def bounds(arc: Arc) -> Bounds:
        start, end = arc
        if start == INLET:
            return Bounds(minimum_paise=amount, maximum_paise=amount)

        # Upper bound: whatever reaches the tail can take this arc up to its
        # capacity. Outgoing balances always accommodate all incoming funds.
        reachable = int(maximum_flow(graph, INLET, start).flow_value)
        upper = min(capacities[arc], reachable)

        # Lower bound: remove the arc. Any shortfall must use it. By min-cut,
        # restoring precisely that capacity suffices to route the full dispute.
        graph[start, end] = 0
        try:
            bypass = int(maximum_flow(graph, INLET, OUTLET).flow_value)
        finally:
            graph[start, end] = capacities[arc]
        return Bounds(minimum_paise=amount - bypass, maximum_paise=upper)

    return Trace(
        edges=[TracedTransfer(**tx.model_dump(), exposure=bounds(arc)) for tx, arc in tracked],
        closing={account: balances[account] for account in seen},
        retained={
            account: bounds(terminal[account]) if account in terminal
            else Bounds(minimum_paise=0, maximum_paise=0)
            for account in seen
        },
    )
