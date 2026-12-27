# Phase 7 · Network review validation

[Open the local dashboard](http://127.0.0.1:8000/validation.html) · [Results JSON](../frontend/validation.json) · [Generator](../frontend/validation-data.mjs) · [Runner](../tests/benchmark.mjs)

**TRACE prioritised a smaller review queue at the cost of missing coordinated cases.** At the existing threshold of 70, it flagged 75 of 400 synthetic ledgers. Of those, 63 contained simulated coordinated activity. It missed 87 of the 150 coordinated ledgers, including all 50 split-forwarding cases. A low score cannot clear an account.

## What was measured

The unit is **one disputed ledger**. A positive label means the scenario author assigned a coordinated fraud pattern to that ledger. A negative label means the activity following the disputed credit has an ordinary business or personal explanation. A dispute alone does not determine the label. The test measures which cases reach network review, without determining who committed fraud.

The [hosted analysis engine](../hosted/analyse.mjs) processed 200,257 postings across 400 synthetic ledgers. The count includes historical transactions used for peer and relationship context. Each ledger went through validation, tracing, behaviour analysis, pattern discovery and scoring. Cases with no detected patterns remain in the denominator. The primary endpoint counts one alert per ledger with at least one review pattern.

The separate [ranker evaluation](network.md#reproduce-the-model-and-evaluation) starts from preselected patterns. Its scores answer a different question. This run uses a separate generator with seed 27062026. It does not retrain the ranker or change its threshold. The labels stay outside the ledger. No real complaints, user files or external services are used by the evaluation script.

## Comparison on identical inputs

| Method | TP | FP | FN | TN | Precision | Recall | F1 | False positive rate |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| TRACE network score ≥70 | 63 | 12 | 87 | 238 | 84.0% | 42.0% | 56.0% | 4.8% |
| Two rapid forwards | 121 | 52 | 29 | 198 | 69.9% | 80.7% | 74.9% | 20.8% |
| Any detected pattern | 150 | 236 | 0 | 14 | 38.9% | 100.0% | 56.0% | 94.4% |

The rapid forwarding rule requires two distinct recipients each to send 80–120% of an incoming traced payment onward within three minutes. The any-pattern method uses the same pattern discovery as TRACE and skips learned ranking. The rapid rule had the highest F1 here. TRACE produced 40 fewer false alarms and missed 58 more coordinated cases than that rule.

TP and FN count coordinated cases flagged and missed. FP and TN count ordinary cases flagged and left out of review. Precision is TP / (TP + FP), recall is TP / (TP + FN), F1 is 2TP / (2TP + FP + FN), and the false positive rate is FP / (FP + TN). A missing denominator yields an undefined metric.

## Cases flagged out of 50 in each family

| Synthetic activity | Label | TRACE | Rapid forwards | Any pattern |
| --- | --- | ---: | ---: | ---: |
| Pooled relays | Coordinated | 13 | 39 | 50 |
| Split forwarding | Coordinated | 0 | 32 | 50 |
| Circular routing | Coordinated | 50 | 50 | 50 |
| Recurring payroll | Ordinary | 0 | 0 | 50 |
| Merchant settlements | Ordinary | 8 | 34 | 50 |
| Supplier payouts | Ordinary | 0 | 0 | 50 |
| Reimbursement loops | Ordinary | 4 | 18 | 50 |
| Everyday purchases | Ordinary | 0 | 0 | 36 |

**Split-forwarding diagnostic.** After observing the misses, we reran the 50 split cases without the ordinary shop purchase, keeping the opening balances, disputed credit and other postings unchanged. Twelve reached review, compared with zero originally. Unrelated activity can change the timing, amount similarity and quick forwarding share of a whole batch. This exploratory check does not isolate a single feature. The 50 copies are excluded from the main results.

## The shop control

Every ledger includes one tagged legitimate shop sale worth ₹20–₹850 with a nonzero possible disputed share. The test checks membership in a pattern separately from an individual behaviour flag.

- 286 of 400 shops appeared in a detected pattern. One appeared in a pattern scoring at least 70.
- The hosted Isolation Forest flagged seven shops, scored 320 as typical and abstained on 73 with short histories. An abstention is an unknown result.
- Membership is a reason to inspect the transactions. It does not imply the shop knowingly participated. These counts cannot establish how often a real bank would restrict an innocent account.

## Reproduce and inspect

From the repository root with Node.js 22.13+ installed, run the following commands. The last command writes a JSON ledger that can be imported from the workspace's Cases menu.

```sh
node tests/benchmark.mjs
node --test tests/validation.test.mjs
node tests/benchmark.mjs --csv > decisions.csv
node tests/benchmark.mjs --case 317 > case-317.json
```

Use `node tests/benchmark.mjs --write` only when intentionally refreshing the checked-in result. CI regenerates all 400 decisions and compares the summary with the published JSON. Tests replay the six example ledgers through the bundled service and compare their network findings with Python. The two engines use different implementations of the behavioural model, so the shop behaviour totals refer to the hosted run.

On the dashboard, try **Replay the evidence**. Case 1 shows a pooled relay that scored 65. Case 93 shows an ordinary settlement that scored 84. Case 317 includes a shop in a review pattern. The replay calls the stateless analysis endpoint and compares the current network result with the saved result. It does not save a case.

## Limits

The generator varies timing, amounts, historical relationships and onward transfers across eight designed families. Each family has the same number of examples, creating a 37.5% positive share. Real fraud prevalence is unknown and would affect precision. The same designers chose the families and the detection features. No independent bank dataset or time-separated field study was available. Changing thresholds using these results would require a fresh evaluation set. These measurements say nothing about IRIS language accuracy, receipt authenticity or real-world fraud detection performance.
