# TRACE

**Follow the money. Protect the innocent.**

A customer pays ₹20 for tea. Later, the payment appears in a fraud investigation. How much of the disputed money could have reached the stall? Does the shop's activity warrant a closer look? What does the receipt support?

TRACE answers those questions separately. Its Python API reconstructs a single disputed transfer across a synthetic bank ledger, computes feasible ranges in paise, and adds behavioural context for human review.

[Run locally](#run-locally) · [Try the case](#try-the-case) · [API contract](docs/api.md) · [How the bounds work](docs/method.md)

> **Research prototype · Synthetic data only.** Run on localhost. TRACE has no authentication or bank connection. It cannot freeze accounts, establish guilt, or verify that a receipt is authentic.

## Try the case

The demo starts with ₹10,000 in an account. A disputed ₹50,000 arrives, a shop receives ₹10,000, and the account forwards ₹50,000 to another recipient. One branch ends with a ₹20 tea purchase.

| Payment | Disputed credit at 10:01 | Disputed credit at 10:03 |
| --- | ---: | ---: |
| Shop at 10:02 | ₹0–₹10,000 | Outside the trace |
| Onward transfer at 10:04 | ₹40,000–₹50,000 | ₹50,000 |
| Tea at 10:07 | ₹0–₹20 | ₹20 |

Moving the credit by two minutes rules out the shop payment. The tea seller can receive all ₹20 from the disputed credit in an ordinary sale. A money trail alone tells us nothing about their intent.

**Each interval answers a separate question.** The upper bounds can describe different possible histories. Adding them would count some money more than once.

## Run locally

Use Python 3.12. From the repository root, create a virtual environment.

```sh
cd backend
python -m venv .venv
```

Activate it with `source .venv/bin/activate` on macOS or Linux. In Windows PowerShell use `.\.venv\Scripts\Activate.ps1`. Then run

```sh
python -m pip install -r requirements-dev.txt
python -m uvicorn trace_api.main:app --reload
```

Open [the interactive API reference](http://127.0.0.1:8000/docs). Choose **POST /api/v1/cases/demo**, click **Try it out**, then **Execute**. Repeat with `late_credit=true` and compare the edges.

Or use a second terminal.

```sh
curl -X POST http://127.0.0.1:8000/api/v1/cases/demo
curl -X POST "http://127.0.0.1:8000/api/v1/cases/demo?late_credit=true"
curl http://127.0.0.1:8000/api/v1/cases
```

Use `curl.exe` on Windows PowerShell. No API keys, database server, GPU or external AI service are needed. SQLite stores case snapshots and receipt checks in `backend/data/trace.sqlite3` when started from `backend`. Set `TRACE_DB` to choose another local database file.

## What's implemented

| Component | Responsibility |
| --- | --- |
| [Ledger validation](backend/trace_api/models.py) | Checks balances, timestamps, references, IDs and integer paise |
| [Temporal graph](backend/trace_api/flow.py) | Computes minimum and maximum possible exposure per payment and closing balance |
| [Behavioural review](backend/trace_api/behaviour.py) | Fits an Isolation Forest against pre-incident peers and reports feature comparisons |
| [Case handling](backend/trace_api/investigate.py) | Combines the independent results and checks structured receipts |
| [API](backend/trace_api/main.py) and [storage](backend/trace_api/store.py) | Saves snapshots, lists investigations and exports JSON reports |

## Verify the build

From `backend`, with the environment active

```sh
python -m unittest discover -s tests -v
```

Tests compare the graph solver against every feasible allocation on 150 small generated ledgers. They also cover split and rejoined payments, reversals, partial disputes, sparse histories, evidence conflicts and persistence.

Generate a larger input with 10,000 synthetic accounts and 100,000 transactions. The disputed path has six transfers. The rest provide background activity.

```sh
python -m trace_api.demo --large --output large.json
curl -H "Content-Type: application/json" --data-binary @large.json http://127.0.0.1:8000/api/v1/cases
```

The prototype accepts at most 250 connected transfers per investigation. It rejects oversized traces instead of returning incomplete results. See [assumptions and limits](docs/method.md#limits).

## Next milestone

Build the investigator interface around the [v1 contract](docs/api.md). Start with the case list, a time-ordered graph, account details and a receipt review panel. Document OCR, multi-complaint reconciliation and validation against independently labelled data remain future work.
