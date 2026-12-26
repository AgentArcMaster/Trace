# Linking complaints by shared accounts

[Project overview](../README.md) · [Single-case network review](network.md) · [Amount ranges](method.md)

An investigator looking at a resale complaint and a rental deposit sees two different receiving accounts. A third complaint about a job deposit links them. The comparison shows the payments behind each step and how much the result depends on a particular account.

## Try the five complaints

Start the [local app](../README.md#run-locally) and open [Linked complaints](http://127.0.0.1:8000/connections.html). TRACE analyses [five synthetic ledgers](../frontend/complaints.json) without saving them.

| Complaint | Shared accounts | What happened |
| --- | --- | --- |
| UPI-241 · Resale listing | AX-17 | ₹31,400 in, ₹30,900 out after 44 seconds |
| UPI-258 · Courier refund | AX-17 | ₹17,700 in, ₹17,100 out after 81 seconds |
| UPI-263 · Job deposit | AX-17 and BZ-04 | Two branches connect the other complaints |
| UPI-279 · Rental advance | BZ-04 and MART-22 | BZ-04 sends money onward. A separate ₹120 payment reaches a shop. |
| UPI-291 · Ticket booking | MART-22 | The same shop receives ₹190. No rapid onward payment appears in this trace. |

1. Under **Rapid onward**, four complaints form one group. In **How are they linked?**, choose UPI-241 and UPI-279. They share no direct recipient. The path goes through AX-17, UPI-263 and BZ-04.
2. Select **AX-17 → Transfer evidence** to inspect timestamps, endpoints, payment amounts and disputed share ranges. Select **Exclude**. Five of the six connected pairs lose their paths. Only UPI-263 and UPI-279 remain linked. Select **Restore**.
3. Switch to **All overlaps**. UPI-291 joins through MART-22. The two shop payments illustrate how an ordinary merchant can connect otherwise unrelated complaints.
4. Select **Export report** to download the comparison. Use **Save to workspace** on individual demo or imported complaints to keep a snapshot. **Open case** opens the original trace with the selected account in focus.

## Compare your own synthetic examples

Use **Choose cases** or **Workspace → Cases → Link saved complaints**. Select 2–12 saved cases, import separate [ledger files](api.md#create-a-case) or use a JSON array of ledgers. **Sample JSON** downloads an editable bundle. A comparison can mix saved and imported cases. An import accepts up to 12 MB of files at once. Each ledger must also fit its [runtime limits](../README.md#two-ways-to-run-trace).

- Use stable, case-sensitive pseudonymous account IDs in a common namespace. For example, prefix internal numbers with a bank code so similar numbers at different banks remain distinct. TRACE cannot verify identity.
- Use a unique source transfer ID for each dispute. Comparisons reject repeated source IDs and repeated source payments with the same sender, recipient, posting instant in milliseconds and amount, even if renamed. Select a single version of a what-if case. Different IDs and changed payment details can defeat this duplicate check.
- Loading saved cases reads existing snapshots from SQLite or browser storage. New ledgers go individually to the analysis service. The browser computes links from the results. It saves no batch of raw ledgers. Reloading a comparison of saved cases reopens those case IDs with default settings. Temporary imports disappear on reload.

## How the graph works

[The comparison module](../frontend/linkage.mjs) uses deterministic graph rules. It does not train a model on the selected complaints or combine individual network scores.

**All overlaps** matches recipients of traced payments with a positive maximum disputed share across at least two complaints. Each complaint counts once per account. The original payer is excluded from that complaint, including when they receive a return payment.

**Rapid onward** requires that the account receive an eligible payment and then send 80–120% of its full value to someone other than the immediate sender within five minutes. Both payments must have positive maximum disputed shares. A posting found in more than one trace is retained as context and cannot qualify for this rule. TRACE checks posting signatures using the same fields as the duplicate source check. It shows the first qualifying pair for each account in each complaint. Only qualifying complaints join through the account, and at least two must qualify.

An active account links all eligible complaint pairs. Breadth-first search finds connected groups and one shortest path between two complaints. Excluding an account removes its links and recomputes reachability. The displayed impact counts all previously connected pairs that lose every route. Alternate paths reduce the impact. Account search and pagination only change what is drawn.

## Read the report

The JSON export contains case references, source transfers, all shared accounts and their payment evidence, active and excluded links, groups, isolated complaints and the selected path. Each rapid match names the incoming and outbound transfer IDs and delay in milliseconds. Identify an evidence row by its complaint reference and transfer ID together. Monetary fields use INR paise.

**A link is a lead for human review.** A payment processor can meet the rapid rule. An incomplete ledger can hide an onward payment. A path connects reports and does not establish shared control, fraudulent intent or the route of a specific rupee. Each dispute is analysed independently. TRACE does not reconcile competing claims or calculate combined recoverable amounts.
