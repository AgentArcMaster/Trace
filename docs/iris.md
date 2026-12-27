# Ask IRIS

IRIS stands for Intelligent Review & Investigation System. It answers questions about the current TRACE investigation and opens the records behind each answer. Use synthetic data only.

## Try it in two minutes

[Run TRACE locally](../README.md#run-locally), then open [Linked complaints with IRIS](http://127.0.0.1:8000/connections.html?iris=1).

1. Ask **Which complaints are connected?** Four of five complaints form one group. The remaining one shares a merchant but fails the rapid onward rule.
2. Ask **What connects UPI-241 & UPI-279?** Follow the path through AX-17, UPI-263 and BZ-04. Select the UPI-263-T2 citation. Check the incoming and outgoing amounts and their timestamps.
3. Reopen **Ask IRIS**. Ask **What should I check first?** IRIS identifies AX-17 because removing it disconnects five of six linked pairs. Verify the payment purpose with independent records.
4. Ask **What if we exclude it?** The preview leaves two linked complaints. Choose **Apply to map** to change the view. Ask **কতটি অভিযোগ যুক্ত?** to confirm the count. Choose **PDF** to save the filtered investigation. The map's **Restore excluded** control returns to the original rule.
5. Open the [₹20 case](http://127.0.0.1:8000/workspace.html?demo=early&iris=1) and ask **CHAI में कितना पैसा था?** The payment was ₹20. Its feasible disputed share ranges from ₹0 to ₹20. Open the range explanation to inspect both allocations.
6. Ask **What if the credit arrived at 10:03?** TRACE recalculates the full ledger. The shop payment leaves the trace and the disputed share of CHAI becomes exactly ₹20. The original case stays unchanged.

For another example, open the [₹90,000 relay](http://127.0.0.1:8000/workspace.html?demo=relay&panel=patterns&iris=1). Ask **Delay RETURN by 35 minutes**. The circular transfer pattern disappears even though the transfer ranges stay the same.

## How IRIS answers

| Stage | What runs |
| --- | --- |
| Select a tool | Local search compares word and character features against labelled English, Hindi and Bengali examples with cosine similarity. Explicit IDs, action limits and safety checks take priority. |
| Optional Device AI | Where the browser exposes its on-device language model, it can return a single tool name for English questions. The model gets the current question and the allowed choices. No case file or prior conversation is passed to it. |
| Check the evidence | TRACE resolves identifiers from the open view, reads review scores and ledger ranges, and uses the same graph code as the map. Questions about a specific ID can be followed by a question about “it”. |
| Recalculate | Complaint exclusions run in the browser. A timing change or halved dispute sends a copy of the synthetic ledger to the current TRACE analysis service using the stateless [analysis endpoint](api.md#resources). |
| Present results | Local templates render amounts, bounds and citations from the calculated values. Selecting a citation opens the relevant record. The PDF describes the current workspace or map, excluding unapplied chat previews. |

## Controls and limits

- No API key, paid AI account or model download is required. Local search works independently of the browser model. Questions stay in the browser. The hosted version still requires connectivity for the app and ledger calculations.
- Open **IRIS settings** to choose a response language or clear the conversation. Language detection uses the script of each question. Use the response selector to override it. Identifiers and some technical labels remain in English.
- If a device model is already available, English questions use it automatically. If a download is offered, select **Device AI** and ask a question to start it. The download can be large. Unsupported browsers, failed model calls and non-English scripts use local search. IRIS rejects unexpected model output and never uses model-generated amounts or IDs.
- This is a task-specific assistant. It can misinterpret ambiguous language. Include the exact payment or account ID, check the displayed scope and verify the citations. One what-if change is supported per question. Use 24-hour IST for a clock time on the same day or specify a whole number of minutes.
- The conversation is held in memory and resets on case, evidence or map filter changes. A saved snapshot without the original ledger can answer evidence questions. Reintroduce the original synthetic ledger for a recalculation.
- Totals use distinct source disputes in the selected cases. Ask for **total for linked complaints** to omit isolated cases. A disputed amount is a reported claim. It cannot establish net loss, intent, account ownership or the recoverable amount. Never sum upper bounds or add incoming and outgoing legs of a path.
- The English PDF uses INR, a UTC generation time, ledger timestamps and source IDs. It contains synthetic evidence and review limitations. PDF generation runs in the browser. Use the existing JSON export for machine-readable data.
- Run the [IRIS tests](../tests/iris.test.mjs) with `node --test tests/iris.test.mjs`. The device model contract uses a test double, so the tests require no browser model.
