# TRACE API · v1

[Project overview](../README.md) · [Attribution method](method.md)

The development server exposes [OpenAPI](http://127.0.0.1:8000/openapi.json) and [interactive documentation](http://127.0.0.1:8000/docs). Use the schema for client types. A local frontend can proxy `/api` to the backend.

## Resources

| Method | Path | Result |
| --- | --- | --- |
| GET | `/health` | Process status and version |
| GET | `/api/v1/demo` | Synthetic ledger suitable for case creation |
| POST | `/api/v1/analyse` | Computes a complete case with HTTP 200 and no database write |
| POST | `/api/v1/cases/demo` | Runs the built-in ledger and saves a new case |
| POST | `/api/v1/cases` | Analyses a submitted ledger and saves a new case |
| GET | `/api/v1/cases` | Newest summaries first, with `limit` (1–100) and `offset` |
| GET | `/api/v1/cases/{id}` | Case summary, analysis and evidence |
| POST | `/api/v1/cases/{id}/evidence` | Appends a structured receipt check |
| GET | `/api/v1/cases/{id}/report` | Downloads the same case as a JSON attachment |

Both demo routes accept `?late_credit=true`. Each case creation returns HTTP 201 and a new `summary.id`. Supply this ID in subsequent case routes.

The what-if editor submits a revised ledger to `/api/v1/analyse`. It uses the same validation and analysis as case creation. Its temporary ID is for the response only. Save a scenario via `POST /api/v1/cases` with the revised ledger to obtain a persistent local ID. Receipts are never copied across scenarios.

The hosted Worker implements the stateless `GET /api/v1/demo` and `POST /api/v1/analyse` endpoints. The hosted client handles saved cases, evidence checks and report downloads in the browser. See [runtime differences](../README.md#two-ways-to-run-trace).

## Create a case

The body below reproduces the mixed-balance example with no reference population. The model will abstain while the graph solver still runs.

```json
{
  "title": "Shop payment",
  "source_id": "DISPUTE",
  "disputed_paise": 5000000,
  "opening_balances_paise": {
    "ORIGIN": 5000000,
    "HUB": 1000000,
    "SHOP": 0,
    "ROUTE": 0
  },
  "transactions": [
    {"id":"DISPUTE","sender":"ORIGIN","recipient":"HUB","amount_paise":5000000,"posted_at":"2026-01-20T10:01:00+05:30"},
    {"id":"SALE","sender":"HUB","recipient":"SHOP","amount_paise":1000000,"posted_at":"2026-01-20T10:02:00+05:30"},
    {"id":"FORWARD","sender":"HUB","recipient":"ROUTE","amount_paise":5000000,"posted_at":"2026-01-20T10:04:00+05:30"}
  ]
}
```

All monetary values are integers in INR paise. Divide by 100 only for presentation. The disputed part may be smaller than the source payment. Include every participating account's opening balance, even when zero. Use synthetic IDs of 1–48 ASCII letters, digits, underscores or hyphens. Use timestamps with explicit offsets and distinct posting instants for events affecting the same account.

## Read the graph

- `analysis.edges` contains the source and time-reachable payments in posting order. Use transaction IDs as keys. Parallel payments and returns to a prior account are valid.
- `edge.exposure` reports the feasible interval for that payment. `node.retained` reports the interval remaining at the end of the ledger. Both use `minimum_paise` and `maximum_paise`.
- `analysis.disputed_paise` is the case total. Never derive it by summing node or edge bounds.
- `node.behaviour` is null for the source sender unless it also receives a traced payment. Show missing history or peers as **insufficient data**. Display a percentile as relative unusualness, never as a probability of fraud.
- `analysis.as_of` is the last ledger timestamp. `summary.created_at` is when TRACE ran the investigation. Keep these clocks separate.
- `analysis.caveats` travels with each report. Preserve it when rendering the case.

## Check a receipt

Send this body to the evidence route of a built-in demo case.

```json
{
  "receipt_id": "SALE-001",
  "transaction_id": "CHAI",
  "merchant_id": "TEA",
  "amount_paise": 2000,
  "paid_at": "2026-01-20T10:07:00+05:30"
}
```

An empty `mismatches` array means the amount and recipient match and the time is within five minutes of posting. A mismatch is retained for review. Receipt checks do not modify the analysis. This endpoint accepts JSON fields only.

## Error handling

| Status | Meaning |
| --- | --- |
| 404 | Unknown case |
| 409 | Receipt ID already recorded in this case |
| 422 | Invalid input, inconsistent ledger, unrelated evidence or an oversized trace |

For 422, handle `detail` as either a short message or an array of field errors with `loc`, `msg` and `type`. Validation returns up to 20 issues.
