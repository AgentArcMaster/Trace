# TRACE

**Follow the money. Protect the innocent.**

A customer pays ₹20 for tea. Later, the payment appears in a fraud investigation. How much of the disputed money could have reached the stall? Does the shop's activity warrant a closer look? What does the receipt support?

TRACE answers those questions separately. Its investigation workspace reconstructs each disputed transfer across a synthetic bank ledger, computes feasible ranges in paise, and adds behavioural context for human review. Investigators can compare complaints to find shared recipients and indirect connections.

[Run locally](#run-locally) · [Ask IRIS](docs/iris.md) · [Linked complaints](docs/connections.md) · [Network review](docs/network.md) · [API contract](docs/api.md) · [How the bounds work](docs/method.md)

> **Research prototype · Synthetic data only.** Run on localhost. TRACE has no authentication or bank connection. It cannot freeze accounts, establish guilt, or verify that a receipt is authentic.

## Validation results

Open **Resources → Validation results** or the [local dashboard](http://127.0.0.1:8000/validation.html). On 400 synthetic ledgers, the network review queue reached **84.0% precision, 42.0% recall, 56.0% F1 and a 4.8% false positive rate**. It missed every split-forwarding case in this test. Compare two simpler rules, inspect the results for ordinary shops and rerun six examples in the [validation guide](docs/validation.md). The figures describe this simulated workload only.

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

Open [TRACE](http://127.0.0.1:8000/) and scroll through the payment story. FastAPI serves the interface and the API together. The fonts, original motion graphics and scripts are bundled locally. There is no frontend build step.

### Ask IRIS

Open [IRIS in Linked complaints](http://127.0.0.1:8000/connections.html?iris=1) and ask **What connects UPI-241 & UPI-279?** Select a citation to inspect a pair of payments. Ask **What if we exclude AX-17?** to preview the change. The **PDF** button exports the current investigation.

IRIS accepts English, Hindi and Bengali questions in both investigation screens. It works without an API key using local search and can use a compatible browser's on-device language model. TRACE computes the figures. See the [IRIS demo and limits](docs/iris.md).

### Walk through an investigation

1. Select **Open workspace** and press **Replay**. Select **TEA** on the flow map and inspect the payment from **ROUTE**.
2. Switch the credit time from **10:01** to **10:03**. See why **SHOP** disappears and compare the ₹20 transfer under **Transfers**.
3. Open **Behaviour** and compare **ROUTE** and **TEA** with their peers. The anomaly score and the disputed share answer different questions.
4. Under **Receipts**, select **CHAI**, use **Fill sample receipt**, then **Check & save**. Fill another sample, change the amount and save again to see the mismatch. **Export report** downloads the case and checks as JSON.
5. Use **Cases** to reopen a saved investigation or download **Sample JSON** and import a modified synthetic ledger. Use the [API contract](docs/api.md) for the input format.

### Compare a relay with payroll

Open **Cases → ₹90,000 relay** or [start the network demo](http://127.0.0.1:8000/workspace.html?demo=relay&panel=patterns). Three recipients each forward ₹29,700 to the same account. Select a pattern to inspect its transfers, review score and possible business explanation. Select an account to see its place on the full flow map.

Choose **Compare payroll** to see how prior relationships and onward payments change the ranking of an otherwise similar batch. The [network guide](docs/network.md) also walks through a timing experiment and reports the model's errors on synthetic examples.

### Connect five complaints

Open [Linked complaints](http://127.0.0.1:8000/connections.html). A resale listing and a rental deposit share no direct recipient. Follow the path through a job deposit to see how two accounts connect the complaints. Exclude **AX-17** to break that path. Restore it and select **All overlaps** to see how a common shop brings a fifth case into the group.

Use **Choose cases** to compare 2–12 saved cases or import a batch of synthetic ledgers. The [walkthrough](docs/connections.md) explains the matching rules, duplicate checks and report.

### Investigate a different outcome

- **Flow map** supports dragging accounts, panning and zooming. Select **Focus** to isolate direct neighbours, **Expand** to show the rest, or reset the map. The arrows beside the replay slider step one transfer at a time.
- **Exposure** colours accounts by their maximum disputed balance at ledger close, as a fraction of the original dispute. The map still reveals connections in posting order. Colours describe money, never culpability.
- Select **TEA → Explain range**. Read down each column to see one complete allocation that achieves the low or high amount on that payment. The high example for one transfer may assign a lower amount to another.
- Choose **What if? → Move credit to 10:03 → Recalculate**. Compare transfers and final balances, then restore the original or save the scenario separately. You can also change posting amounts, timestamps and the disputed portion. An overdraw or an ambiguous posting order stops the run.
- **Download ledger** keeps a reusable scenario input. **Export report** preserves the analysis and any unsaved scenario edits. Raw uploaded ledgers stay out of saved case snapshots. Reimport the ledger to run additional calculations after leaving the page. Evidence stays with its original case.

### Two ways to run TRACE

The local FastAPI service uses SciPy, scikit-learn and SQLite. The private hosted app runs a [JavaScript service](hosted/worker.mjs) that recalculates each new investigation on demand and stores snapshots and receipt checks in the browser. Hosted inputs go to the service for processing. Use synthetic data only. Hosted limits are 3 MB, 2,000 accounts, 10,000 transfers and 250 connected transfers per ledger. Use ISO timestamps with an offset and up to millisecond precision there.

The two solvers use independent algorithms for the same financial bounds. The hosted Isolation Forest uses its own seeded trees, so exact anomaly percentiles and review flags can differ. The small JSON files in `frontend/media` are regression fixtures and never supply live case results.

### Deploy to Vercel

TRACE includes a Vercel deployment configuration through [vercel.json](vercel.json).

1. Import the repository into Vercel.
2. Set the project root to the repository root.
3. Deploy the `main` branch.
4. No build command is required.

The FastAPI service is exposed under `/api/v1`, and the existing frontend is served from the repository. See the [Vercel deployment guide](docs/vercel.md) for setup details.

Vercel functions use temporary local storage, so saved SQLite cases are not durable across instances. Use synthetic records only until persistent storage and authentication are configured.

### Call the API directly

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
| [Landing page](frontend/index.html) | Scrub through a payment story, play the 12-second reel or interact with the two timelines |
| [Investigation workspace](frontend/workspace.html) | Replay the graph, inspect transfer bounds, compare activity, check receipts and export reports |
| [IRIS](frontend/iris/answer.mjs) | Answers scoped questions, cites payments, previews changes and generates investigation PDFs |
| [Ledger validation](backend/trace_api/models.py) | Checks balances, timestamps, references, IDs and integer paise |
| [Temporal graph](backend/trace_api/flow.py) | Computes minimum and maximum possible exposure per payment and closing balance |
| [Behavioural review](backend/trace_api/behaviour.py) | Fits an Isolation Forest against pre-incident peers and reports feature comparisons |
| [Network review](backend/trace_api/network.py) | Finds coordinated relays, loops, rapid distribution and collection, then ranks these patterns with a [shared logistic regression model](shared/network-model.json) |
| [Linked complaints](frontend/linkage.mjs) | Matches recipients across case snapshots, finds direct and indirect connections and tests what changes when an account is excluded |
| [Case handling](backend/trace_api/investigate.py) | Combines the independent results and checks structured receipts |
| [API](backend/trace_api/main.py) and [storage](backend/trace_api/store.py) | Saves snapshots, lists investigations and exports JSON reports |

### Review rapid transfers

Open **Network** to see a separate expandable review when two or more accounts each forward 80–120% of an incoming payment within three minutes. Select an account or payment to inspect the evidence. The same check appears in the IRIS case PDF. The original score and threshold stay separate. The [validation results](docs/validation.md) show the tradeoff in missed cases and false alarms. **How scoring works** shows each feature's contribution for new snapshots.

Use **Cases → Manage cases** for selected exports and individual deletion. See [storage and hosted access settings](docs/api.md#saved-investigations) before sharing a demo.

## Verify the build

From `backend`, with the environment active

```sh
python -m unittest discover -s tests -v
```

The browser tests use Chrome on GitHub Actions. Locally, install Node.js 22.13+ and run `python -m playwright install chromium` or set `TRACE_CHROMIUM` to a compatible executable. Run `python tests/test_browser.py` from `backend` to exercise desktop and mobile workflows on temporary data. The suite skips these checks locally when no browser is installed.

Tests compare the graph solver against every feasible allocation on 150 small generated ledgers. They also cover split and rejoined payments, reversals, partial disputes, sparse histories, evidence conflicts and persistence.

With Node.js 22.13+ available, the Python suite also runs the [cross-engine tests](backend/tests/test_hosted.py). These compare financial bounds and network findings on 160 ledgers and verify that each example allocation conserves disputed funds after every posting. To test the packaged hosted service and [complaint links](tests/links.test.mjs), run these commands from the repository root.

```sh
node hosted/build.mjs
node --test tests/*.test.mjs
```

From `backend`, generate a larger local input with 10,000 synthetic accounts and 100,000 transactions. The disputed path has six transfers. The rest provide background activity.

```sh
python -m trace_api.demo --large --output large.json
curl -H "Content-Type: application/json" --data-binary @large.json http://127.0.0.1:8000/api/v1/cases
```

The prototype accepts at most 250 connected transfers per investigation. It rejects oversized traces instead of returning incomplete results. See [assumptions and limits](docs/method.md#limits).

## Limitations

Receipts use structured fields. Document OCR, joint reconciliation of competing financial claims and validation against independently labelled data remain future work.
