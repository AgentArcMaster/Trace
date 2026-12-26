# Attributing one disputed payment

[Project overview](../README.md) · [API contract](api.md)

## What the ledger can establish

TRACE assumes every posted transfer and opening balance in the supplied window is known. It marks exactly the disputed part of one source credit and asks how much of that money could pass through each later transfer. Money already in the account can fund payments too. We assume no priority rule for spending these mixed balances.

An account with ₹10,000 receives a disputed ₹50,000 and pays ₹10,000 to a shop followed by ₹50,000 to another account. The first payment can contain anywhere from ₹0 to ₹10,000 of the disputed credit. The next payment must carry at least ₹40,000. The two amounts always sum to ₹50,000 in that example.

## Building the graph

1. Replay the complete ledger in posting order to track available balances. Reject overdrafts, duplicated IDs and ambiguous timestamps on the same account.
2. At the source credit, inject the disputed amount into the recipient's state. The graph starts here, even when the ledger includes older transactions.
3. When a reached account sends money, give the recipient a new state. Connect the sender's old state to that state with capacity equal to the transfer. Carry the sender's remaining balance and the recipient's previous balance forward on separate arcs.
4. Connect final states to a common outlet, with capacities equal to each closing balance. Every capacity is capped at the dispute size since no arc can carry more.
5. Keep independent, unrelated activity out of the graph while still applying its effect on balances.

Account IDs can recur. State vertices move forward in time, so a later return payment cannot influence an earlier purchase.

## Exact marginal bounds

Let **D** be the dispute, and consider a particular arc from **u** to **v** with capacity **c**.

- **Maximum** — Compute the maximum flow from the inlet to **u** and take the smaller of that value and **c**. This works because any partial assignment can be extended in posting order. At a debit, the transfer and carry capacities together cover the balance. At a merge, the receiving balance includes both incoming amounts. Capping capacities at **D** preserves feasibility.
- **Minimum** — Temporarily disable the arc and compute the maximum flow from the inlet to the outlet. Subtract that flow from **D**. The max-flow min-cut theorem guarantees that restoring exactly this shortfall suffices. Every cut that lost capacity crosses the disabled arc, and every other cut still supports **D**.

The source edge always carries the entire disputed amount. An emptied account has zero remaining exposure. The same procedure applies to terminal arcs and payment arcs. All capacities are integer paise.

**These are marginal intervals.** Their endpoints need not occur together. For example, two branches can each have a maximum of ₹10,000 while their combined flow cannot exceed ₹10,000. TRACE exposes the dispute total separately. It does not recommend a hold amount.

The independent [test oracle](../backend/tests/test_flow.py) enumerates every feasible allocation of disputed paise for small ledgers. It checks the graph results on 150 generated cases as well as an explicit split, merge and return.

## Example histories

The [JavaScript solver](../frontend/flow.mjs) first routes the whole dispute through the time-expanded graph. It then holds one transfer aside and looks for ways to reroute the existing flow. To increase the disputed amount on a transfer from u to v, it finds residual capacity from v back to u, limited by the unused capacity of that transfer. To decrease it, it searches from u to v instead, limited by the amount already on the transfer. The search excludes both directions of the target arc.

The changes form a circulation, so every account state stays balanced. Any two feasible allocations differ by a circulation. Exhausting these paths therefore produces the two endpoints. **Explain range** displays the full payment allocation at each endpoint after verifying the selected bounds against the case. Each column is one possible history. Neither establishes the actual origin of a payment.

The exposure map uses the upper bound on each account’s disputed closing balance. A zero balance at close can follow a large incoming and outgoing transfer. Use the Payments view to inspect that movement.

## Behavioural context

TRACE fits a seeded Isolation Forest to activity before the incident. It excludes the source sender and all traced recipients from the reference group. The candidate history runs through the end of the submitted ledger. At least 32 peers and five incoming payments per eligible account are required. Smaller samples produce explicit abstentions.

| Feature | Computation |
| --- | --- |
| Rapid outflow share | Incoming value matched to debits within five minutes, divided by total receipts |
| Outflow share | Total debits divided by total receipts, capped at one |
| Largest payer share | Amount from the largest payer divided by total receipts |
| Payees per receipt | Count of distinct payees divided by number of receipts |

The timing feature consumes the oldest eligible credits first and counts each unit once. This convention is local to the behavioural feature. The graph applies no spending priority.

A percentile of 95 means 95% of reference accounts scored as less unusual. TRACE labels the top 5% for review. The feature comparisons show observed values and peer medians. They describe context, without claiming to be model feature attributions.

The hosted service fits 100 seeded isolation trees using up to 256 peers per tree and ranks average isolation path lengths. Scikit-learn and the hosted service use different sampling implementations. Percentiles and threshold decisions may vary between runtimes even on the same ledger. This has no effect on financial bounds.

The single reference group mixes business types and is sensitive to sample composition. For example, changing the demo population can move an ordinary merchant across the review threshold without any change in the disputed transfers. Evaluate false positives on independently labelled, time-separated cases before interpreting any threshold in practice.

## Limits

- One dispute per flow calculation. [Linked complaints](connections.md) compares shared accounts across independent traces. TRACE cannot reconcile competing claims, partial bank feeds or missing transfers.
- Up to 10,000 accounts, 100,000 ledger records, 250 connected payments including the source and ₹2 crore per dispute. The last limit keeps the graph capacities within signed 32-bit integers. The solver runs up to two flow queries per traced payment and terminal account.
- Local SQLite snapshots contain the traced transactions, closing balances, analysis and submitted receipt fields. They omit the raw background ledger. Retain your synthetic input separately if you want to replay it.
- The local API has no access control. Keep it on localhost. The private hosted version processes synthetic ledgers on the server and saves snapshots in browser storage. Neither mode authenticates documents or connects to a bank.
