# Reliability Observatory

[Open the Observatory](https://toolproof-plum.vercel.app/benchmarks) · [Inputs](../public/benchmark.json) · [Observations](../public/observations.json) · [Collection script](../scripts/measure.py)

The public corpus asks one question per independent session. Did the application receive exactly the intended action, with the expected typed arguments, or no action when the agent was asked to wait? Cases include synthetic order references, support requests, service checks, calendar reservations, currency conversion and stock management. No tool has a connection to a business system.

## How to read a result

A **case** is a contract. A **sample** is a repetition for one model. An **attempt** ends in a report or an error. Each completed observation includes the actual prompts, tool schemas, expected values, SDK version, session IDs, events, handler arguments and a verdict.

- Pass rate divides passing contracts by returned reports. An unverified or blocked verdict stays in the denominator.
- Completion divides returned reports by attempted requests. Errors are shown in the archive. They never become passes, mismatches or zero latency observations.
- Exact action includes only cases requiring a dispatch. A matching name with the wrong argument fails.
- Unwanted dispatch counts no-call contracts where a handler recorded an action.
- Unlisted ID checks literal string fields named id or ending in _id, _ref or _code against user messages available at the time. This heuristic includes stopped attempts. It can miss semantically invented values or flag legitimate normalization.
- Follow-up pass requires the earlier messages to stay idle and the final contract to pass. It does not prove the agent understood or remembered every detail.
- Guard intervention counts guarded cases with at least one stop. Intervention and pass are different measurements.
- The latency plot uses chronological end-to-end runner times. Each model comparison pairs only completed reports with the same SDK version, case fingerprint and sample number. The illustration below the pair totals uses previously recorded examples.
- The case map uses returned reports. Green means every returned report passed, even if some requests failed to return. Hover over a number for the error count. Select a number for the individual traces.

## Collection limits

| Cohort | Attempts | Reports | Passes |
|---|---:|---:|---:|
| Lightning, two complete attempts per case | 72 | 63 | 38 |
| Super VL, first eight cases | 8 | 1 | 0 |
| Lightning, targeted retries on cases 12 and 24 | 2 | 2 | 0 |

The targeted retries are sample 3. Neither case had a returned report after the first two samples. These additional observations establish coverage and are not an independent random sample. All 36 cases now have at least one completed report. Of 66 reports, 47 carry signatures. The earlier 19 came from the same production endpoint before signing was enabled. Of 29 case, model and SDK combinations with repeated completed reports, eight had a change in verdict. Select **Inspect changes** to see those traces. Sample 1 on case 5 was the only completed cross-model pair.

The initial collection used two workers, at least seven seconds between starts, one OpenMinion 0.1.26 session per case and the free Kilo gateway. We began with the full Lightning corpus. Seven of the first eight Super VL observations returned HTTP 502, so we stopped that collection and repeated the Lightning corpus. Only finalized attempts are archived. Interrupted work in flight is excluded. Different samples can see different load, routing, and network conditions. HTTP errors in this dataset identify the service status, not the root cause.

The archive includes unsigned runs from before signing was enabled. Existing observations were never re-signed. Each signature covers the hosted input and report, not the collection metadata, choice of samples or aggregation. No result here establishes model superiority or general production safety.

## Reproduce and audit

Install the Python requirements in the repository. Use a separate directory for each collection. Start with a small limit and check route availability. Rerunning with the same directory skips existing attempts. Increase the sample number to collect a new repetition, including after a provider error.

```bash
python scripts/measure.py results --limit 2 --sample 1
python scripts/measure.py results --route 1 --limit 2 --sample 1
python scripts/measure.py results --limit 2 --sample 2
python scripts/measure.py results --export observations.json
python scripts/verify.py report.json
```

The verification command accepts an individual hosted JSON report or a CLI array. It fails closed on a missing or invalid signature. For independent verification, remove the hexadecimal signature from the report. Add missing default values for context (empty array) and policy (observe) to the input. Canonicalize the object containing input and report with RFC 8785. Prefix the encoded bytes with `toolproof/run/v1` and one LF. Verify Ed25519 against the pinned release key in [verify.py](../scripts/verify.py). Verify the source of the key independently before relying on it. An authentic report can still have an incorrect expectation.

## Daily series

A Vercel cron invokes `/api/daily` daily in the 22:00 UTC hour. The authenticated call uses the same public order case and default model and records a signed report or an availability error in private Blob storage. The public read endpoint exposes only the last 30 synthetic checks. This daily series stays separate from the fixed benchmark cohort. The first observation appears after the first scheduled run. Deployments without a cron secret or private store should disable this job in vercel.json.

## Paired policy trial

[Open results](https://toolproof-plum.vercel.app/benchmarks#policy) · [Field report](../public/reliability.pdf) · [Full JSON](../public/trial.json)

The trial uses eight selected tasks from the public library with four required-action and four no-call contracts. Each task receives independent sessions in observe then guard order in round one. Round two reverses that order. We matched only on the same task, expected action, tool declarations, model, SDK and round. The guard changes instructions and validates dispatches. Sampling variation and the nonrandom order make causal inference inappropriate.

The default Lightning route returned 18 signed reports in 32 attempts. Service failures interrupted the collection and we resumed from checkpoints. The archive retains 14 HTTP 502 responses. A separate diagnostic saw an upstream quota error. The failures may have different causes. Only six pairs completed in round one and two in round two. Two unmatched reports remain in the archive. The benchmark filters above the trial apply to the original cohort only.

Each policy passed five of eight paired checks. Both let an action through on two of four no-call checks and preserved three of four required actions. The guarded ticket run waited without an intervention. On an ambiguous cancellation, the guard allowed a matching ID despite unresolved intent. On the repeated booking question, the guarded result changed from a lookup to no dispatch. These cases motivate explicit confirmation before consequential actions.

Run the collector from the repository root. It sends synthetic inputs to public inference. A quota response or four consecutive errors pause the collector. Wait for recovery before resuming in the same directory. Export works offline and verifies each available signature.

```sh
python -m scripts.trial trial-data
python -m scripts.trial trial-data --export my-trial.json
```

## Share the coverage badge

```md
[![Toolproof benchmark](https://toolproof-plum.vercel.app/coverage.svg)](https://toolproof-plum.vercel.app/benchmarks)
```

The badge describes the breadth of this public dataset. It makes no assertion about a third-party project's test results.
