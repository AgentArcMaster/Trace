# Reviewing payment networks

[Project overview](../README.md) · [Disputed amounts](method.md) · [API](api.md)

A single payment can look ordinary in isolation. TRACE checks whether several recipients forward similar amounts to one destination and whether a chain returns to an earlier account. These patterns can help an investigator look for possible mule activity. A legitimate settlement service can produce the same pattern.

## A one-minute demo

1. Start the [local app](../README.md#run-locally) and open [the ₹90,000 relay](http://127.0.0.1:8000/workspace.html?demo=relay&panel=patterns). Select **Coordinated relays**. HUB pays three accounts ₹30,000 each. All three send ₹29,700 to POOL. Just 41 seconds separate the first payment and the last onward transfer.
2. Select **Circular transfers**. The three transfers from POOL through EAST and WEST and back to POOL take 25 seconds. Choose **What if?** on the RETURN row, **Delay the return by 35 minutes**, then **Recalculate**. The loop falls outside the detection window. All ten disputed amount ranges stay the same.
3. **Restore original** and select **Compare payroll**. Both examples have three ₹30,000 payments in 20 seconds. Rapid distribution scores 97 in the relay and 2 in the payroll case. Payroll has prior payments to all three recipients and no recorded rapid forwarding. The model sees payment history and timing. It never reads the case title.

## How TRACE selects patterns

The search uses the time-ordered payments reachable from the disputed credit, including the source. It covers one trace of up to 250 transfers. The search has fixed rules, followed by a learned ranking model. A pattern can include a transfer whose minimum disputed share is zero. See **Explain** for the feasible amounts.

| Pattern | Rule | Selection |
| --- | --- | --- |
| Coordinated relays (`relay`) | At least two distinct intermediaries each receive from the same sender and then pay the same destination within a shared 10-minute window. | Keep one largest group per endpoint pair and one payment pair per intermediary, favouring the most recent eligible credit. |
| Circular transfers (`cycle`) | A chain of at least three distinct accounts returns to its starting account in at most 30 minutes. | Keep one earliest-arriving path per closing payment. Skip two-party reversals and repeated internal accounts. |
| Rapid distribution (`fan_out`) | One sender pays at least three distinct recipients within 10 minutes. | Take the first qualifying window for that sender, then resume after its final payment. |
| Rapid collection (`fan_in`) | One recipient is paid by at least three distinct senders within 10 minutes. | Apply the same window rule for that recipient. |

These rules limit the search. They can miss slow activity and alternative paths. Several findings can refer to the same transactions, so never add the amounts across them. A closed path proves only that payments went back to an account. It cannot establish whose funds returned.

## How to read a score

Both [Python](../backend/trace_api/network.py) and [JavaScript](../hosted/network.mjs) use [the same model](../shared/network-model.json). The graph solver and the peer-based Isolation Forest run independently of this score.

| Feature | Measurement | Effect on score |
| --- | --- | --- |
| Speed within window | One minus elapsed time divided by the pattern window | Higher raises it |
| Amount similarity | Smallest divided by largest payment in the pattern | Higher raises it |
| Quick forwarding | Fraction of eligible payments or pairs with a comparable second payment | Higher raises it |
| Prior links | Fraction of pattern payments whose sender previously paid that recipient before the dispute | Higher lowers it |

Quick forwarding requires a second payment by the recipient within three minutes for 80–120% of the incoming value. Relays use their two legs and cycles use consecutive legs. For distribution, TRACE looks forward to the first qualifying debit. For collection, it looks backward to the most recent qualifying credit. Each supporting transaction can match only once within a burst. The evidence table identifies these payments.

The model rounds each feature to four decimal places. It computes the intercept plus the weighted sum, applies the logistic function, multiplies by 100 and rounds to an integer. A score of **70 or above** puts a pattern in the review queue. Lower scores remain visible as context. A score of 97 does **not** mean a 97% chance of fraud.

A short history can hide prior links and raise the score. Missing onward payments can lower it. Check the ledger window, expected business activity, receipts and settlement arrangements before drawing conclusions. TRACE makes no automatic enforcement decision.

## Reproduce the model and evaluation

For results on full ledgers, including missed patterns and ordinary shop controls, see the [Phase 7 validation](validation.md). The evaluation below measures ranking on preselected patterns.

With the [development environment](../README.md#run-locally) active, run these commands from `backend`.

```sh
python -m trace_api.train_network
python -m unittest discover -s tests -v
```

[The training script](../backend/trace_api/train_network.py) creates 3,200 labelled synthetic episodes with seed 409. It generates overlapping timing, amount, forwarding and prior-link distributions for ordinary and coordinated examples, using 400 of each class per pattern. It fits logistic regression, rewrites `shared/network-model.json` and prints results for 800 additional examples generated with seed 1671. It reads no submitted cases. Restart the local API and rebuild the hosted service after changing the weights.

| Synthetic label | Sent for review | Kept as context |
| --- | ---: | ---: |
| Coordinated | 292 | 108 |
| Ordinary | 42 | 358 |

At the selected threshold the ranker caught 73% of synthetic positives and flagged 10.5% of synthetic negatives. These are tests on preselected patterns from the same generator used for training. They cannot measure end-to-end detection, performance in real bank ledgers or how often fraud occurs. Real-world use would require independent, time-separated, labelled data and validation across different types of account.
