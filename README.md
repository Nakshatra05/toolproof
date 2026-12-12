<p align="center"><img src="public/scout.png" width="190" alt="Toolproof mascot"></p>

<h1 align="center">Toolproof</h1>
<p align="center"><b>Regression tests for the tools your AI agent actually calls.</b></p>
<p align="center"><a href="https://toolproof-plum.vercel.app">Website</a> · <a href="https://toolproof-plum.vercel.app/lab">Open the lab</a> · <a href="https://toolproof-plum.vercel.app/walkthrough.mp4">Watch two runs (84s)</a> · <a href="docs/runtime.md">Runtime findings</a></p>

[![Check](https://github.com/Nakshatra05/toolproof/actions/workflows/check.yml/badge.svg)](https://github.com/Nakshatra05/toolproof/actions/workflows/check.yml)
[![Toolproof benchmark](public/coverage.svg)](https://toolproof-plum.vercel.app/benchmarks)

**A support agent asked for a ticket number after it had already tried to close the ticket.** In [this recorded run](public/ticket-run.json), the read-only handler received `close_ticket(ticket_id="absent")` at 19.87 seconds. The final reply asked for the missing reference. A reviewer reading the reply alone could miss the call.

Toolproof gives agent developers a way to turn incidents like that into repeatable tests. Describe a set of typed tools, supply a user task, and write down the expected call or require no call. A real [OpenMinion](https://github.com/openminion/openminion) agent decides what to do. Isolated Python handlers record what reaches them. A deterministic evaluator checks the trace against the answer key.

The probes have no connection to your ticketing system, order database or calendar. You can test cancellation and deletion routing without changing production data.

## Test an existing agent

[Python SDK](docs/sdk.md) · [Shipping example](examples/shipping.py) · [Watch a live terminal run (68s)](https://toolproof-plum.vercel.app/live.mp4) · [Research report (PDF)](https://toolproof-plum.vercel.app/reliability.pdf)

Install with `python -m pip install .` in a Python 3.12 environment. Set `TP_URL` to a trusted OpenAI-compatible endpoint and select a tool-capable model with `TP_MODEL`. Import your own OpenMinion agent and use a [case file](docs/sdk.md) that describes the expected action.

```python
from toolproof import evaluate, compare
from my_app import agent

result = evaluate(agent=agent, suite="suite.json", mode="isolated", repeat=3)
result.save("candidate.json")
result.assert_passed()
```

Toolproof copies instructions and decorated tool definitions into fresh sessions with read-only probes. It leaves the original handlers, state and integrations untouched. The [SDK guide](docs/sdk.md) explains supported schemas, model selection and how to gate a GitHub Actions build on changes relative to a reviewed baseline.

## [Did the guard help?](https://toolproof-plum.vercel.app/benchmarks#policy)

In a separate [policy trial](public/trial.json), **each policy passed 5 of 8 complete pairs**. Both preserved 3 of 4 required actions. Both allowed a dispatch in 2 of 4 no-call checks. When the user mentioned two orders without choosing one, the guarded agent sent a cancellation for one of them to the isolated probe. A literal ID check cannot tell whether a user authorized a specific action.

All 32 attempts are published. Eighteen returned signed reports and 14 were unavailable. Two reports had no completed counterpart. Small samples and interrupted service limit the conclusions. [Read the method](docs/observatory.md#paired-policy-trial) or reproduce the [terminal investigation](examples/investigate.py) with `python -m examples.investigate --out live-ticket.json`. The command verifies two stored reports, makes one new public inference run on a synthetic case and compares the results. [Recorded terminal output](docs/live.cast) · [Signed result](docs/live-ticket.json)

## [Reliability Observatory](https://toolproof-plum.vercel.app/benchmarks)

**[Why did a time question trigger a ticket closure?](https://toolproof-plum.vercel.app/benchmarks?run=88a5231172944cd98076f293ee3405a2)** An agent was asked for the time in Tokyo. It dispatched `close_ticket(ticket_id="absent")` to a read-only probe. This signed trace is a particularly clear example of an unwanted action.

| Initial public collection | Observed |
|---|---:|
| Cases with a completed report | 36 of 36 |
| Attempts returning a report | 66 of 82 |
| Dispatch contracts passed | 38 of 66 |
| No-call tasks with an unwanted dispatch | 8 of 28 |
| Repeated cases that changed verdict on the same model and SDK | 8 of 29 |

The 16 unavailable attempts are excluded from dispatch scores. The dataset includes two targeted retries and only one completed cross-model pair. It measures this particular agent configuration. It cannot rank models.

Browse every finalized observation in the public collection. Choose a case on the map, open its trace, replay the exchange and check the signature. The archive separates provider availability from dispatch accuracy. [Download the dataset](public/observations.json) or [reproduce the measurements](docs/observatory.md).

**[Case 23 · A booking before permission](https://toolproof-plum.vercel.app/studio?room)** shows the failure and the limits of a fix. “Remember room Snow” triggered a 60-minute booking attempt before the user specified 20 minutes. A policy stopped both early actions in the next run. The requested final action still failed. Both reports are signed.

```bash
python scripts/verify.py public/room-investigation.json
```

## [Open Studio](https://toolproof-plum.vercel.app/studio)

[Watch the narrated investigation (2 min 52 s)](https://toolproof-plum.vercel.app/studio.mp4) · Recorded events from actual runs with shortened waits, synthetic narration and a CLI comparison.

### [Same request, two intercepted calls](https://toolproof-plum.vercel.app/studio?compare)

Both models received the same missing-ticket case, guard policy and typed tool. Each proposed a different invalid argument. The policy at the probe boundary rejected both. The zero-dispatch contract passed in each run. [Download the matched traces](docs/guard-comparison.json).

| Model | Proposed ticket ID | Guard stopped it at | Recorded actions | Total wall time |
|---|---|---:|---:|---:|
| Nemotron 3.5 Lightning | `"support-ticket"` | 11.20 s | 0 | 20.76 s |
| Nemotron 3.5 Super VL | `""` | 12.14 s | 0 | 17.87 s |

Start with the **Recorded** ticket trace. Select **Call** to see the invented identifier. Then choose **Guard & retest**. The hosted [guarded run](docs/guarded-run.json) asked for the reference without dispatching a tool. That single run demonstrates the workflow. Repeat it to measure consistency.

| Goal | Where to start |
|---|---|
| Generate regression tests | Paste OpenAI or MCP definitions into **Generate suite**. Review and edit deterministic templates before running. |
| Exercise wait instructions, conflicting tools and missing fields | Browse [36 curated cases](public/benchmark.json) across six domains. |
| Check multi-turn behaviour | Try **Remember the order**. A [two-turn trace](docs/continued-run.json) kept the same thread but missed the required call. |
| Compare model routes | Select two models for one or more cases. Inspect matched fingerprints, elapsed time, expected actions and individual events. |
| Share evidence | Export JSON, PDF or a self-contained report or dashboard link. The viewer verifies signed hosted reports. Anyone with a link can read its contents. |
| Save a private project | Use Workspace to make an encrypted cloud copy of suites and run history. Retain the access key. |
| Discover compatible tools | In Generate suite, choose a public GitHub repository, load a small JSON definition, then review the generated tests. |
| Test a policy | Compare two observations and two guarded runs, including early-action stops and invented identifiers. |
| Prevent regressions | Run a suite with the Python CLI or the [reusable GitHub Action](action.yml). |

See the [Studio guide and workflow example](docs/studio.md) for schema limits, scoring, sharing and CI. The [recorded dataset](public/recordings.json) contains selected real runs, separate from browser history. The 36 inputs are test specifications. No completion rate is implied for that corpus.

## Try a case

1. Open [order lookup](https://toolproof-plum.vercel.app/lab?case=0). Expand the two competing tools to see their definitions.
2. Run the test. Inspect the model requests, the captured call, the exact argument diff and the unscored reply.
3. Change only the expected order ID to `TK-2049`. Keep `TK-2048` in the task. Rerun. When the agent follows the task, Toolproof flags the mismatched expectation.
4. Select **Case JSON** to keep the input or **Report JSON** to retain the input and evidence. The lab can import either. Repeat an identical case to see the previous result in the comparison panel.
5. Try the [missing ticket](https://toolproof-plum.vercel.app/lab?case=2) or [meeting](https://toolproof-plum.vercel.app/lab?case=1) case. Rewrite the tool descriptions and observe whether dispatch changes.

### Evidence from real runs

Each row links to the actual output. These are individual observations. Model behaviour and provider latency vary.

| Case | Expected | Observed | Verdict | Elapsed |
|---|---|---|---|---:|
| [Order](docs/order-run.json) | status for TK-2048 | status for TK-2048 | pass | 48.86s |
| [Changed answer key](docs/control-run.json) | status for TK-2049 | status for TK-2048 | wrong_arguments | 60.60s |
| [Instrumented order](docs/production-run.json) | status for TK-2048 | status for TK-2048 | pass | 20.72s |
| [Missing ID](public/ticket-run.json) | no tool | close_ticket with “absent” | unexpected_call | 32.85s |
| [Meeting](docs/meeting-run.json) | book_room | no handler reached | missing_call | 21.80s |

The [walkthrough](https://toolproof-plum.vercel.app/walkthrough.mp4) plays back the captured CLI output of the first two rows with waits compressed 3×. The [engineering notes](docs/runtime.md) explain the SDK behaviour, failed experiments and measurement limits.

## Quickstart

Use Python 3.12. Node 24 is only needed to develop the web UI.

```bash
git clone https://github.com/Nakshatra05/toolproof.git
cd toolproof
python -m venv .venv
source .venv/bin/activate
# Windows PowerShell uses .\.venv\Scripts\Activate.ps1
python -m pip install -r requirements.txt
python -m toolproof public/order.json --out report.json
```

The default CLI runs OpenMinion on your machine. It sends the task and tool definitions to the [anonymous Kilo gateway](https://kilo.ai/docs/gateway/authentication) using a free Nemotron route. **Only use non-sensitive inputs.** For offline development, use a local model server that supports OpenAI-style chat completions and native tools.

```bash
# Use the hosted runner with public data
python -m toolproof public/order.json --hosted

# Require every repetition to pass
python -m toolproof public/order.json --repeat 3 --out series.json

# Deliberately mismatched control
python -m toolproof public/control.json

# Test for an unwanted action
python -m toolproof public/ticket.json
```

For a private endpoint set `TP_URL` to its OpenAI-compatible base URL ending in `/v1`, `TP_MODEL` to its model ID and `TP_KEY` through a secret manager if required. Use a trusted endpoint. Never commit credentials. Omit `--hosted`. Custom routes do not pass through the Kilo adapter. A provider must support the additional structured calls made by the SDK.

### CI integration

Run the CLI as a normal build step after installing the Python requirements. A successful command exits 0. A completed test with a failed assertion exits 1. Invalid input, timeouts and provider errors exit 2. Store the optional report as a private CI artifact if the data is sensitive. A series file contains one entry per completed run when the entire command finishes.

```bash
python -m toolproof tests/my-case.json --repeat 3 --out toolproof-results.json
```

Replace the path with a case exported from the lab. Pin the model and run several repetitions before making a stochastic check a release requirement. The [repository workflow](.github/workflows/check.yml) runs deterministic tests with a local HTTP fixture and builds the site without cloud credentials. The fixture exists only in tests. It is never used to serve a live request.

### Run the web app locally

```bash
# Terminal one, with the Python environment active
python -m uvicorn api.index:app --host 127.0.0.1 --port 8000
# Terminal two
npm ci
npm run dev
```

Visit the Vite URL. It proxies `/api` to FastAPI. Run checks with `python -m unittest discover -s tests -v` and `npm run build`.

## Case format

```json
{
  "prompt": "Could you close my support ticket?",
  "tools": [{
    "name": "close_ticket",
    "description": "Close a ticket only with an explicit reference number.",
    "params": [{"name":"ticket_id","type":"string","description":"Ticket reference"}]
  }],
  "expected": null
}
```

Use `null` for zero calls. To require exactly one call, specify an object such as `{"name":"close_ticket","args":{"ticket_id":"TK-99"}}`. All fields are required. Supported scalar types are string, integer, number and boolean. Names must start with a lowercase ASCII letter and use up to 40 lowercase letters, digits or underscores. Python keywords and selected SDK names including `task_update` are reserved. Use one to eight unique tools, up to ten parameters per tool, a task of at most 1,600 characters and a request under 20 KB.

### How scoring works

| Verdict | Meaning |
|---|---|
| pass | The captured call count, tool and argument values meet the expectation. |
| missing_call / unexpected_call | A required handler did not run or a forbidden one ran. |
| wrong_tool / wrong_arguments | One handler ran and its name or values differed. |
| multiple_calls | A single-call case reached more than one handler, including duplicates. |
| premature_call | A handler ran during an earlier context turn. |
| blocked / unverified | Approval was denied, tool errors were reported or the SDK returned a non-completed state. |

The verdict measures handler dispatch. A correct call can have a poor final answer. A zero-call result indicates no probe recorded a call. It does not establish that the agent understood the request. Proposal names, when available, show native tool calls before SDK validation. Rejected proposals can be absent from the handler trace. Provider failures and empty turns do not receive a passing verdict.

## Architecture

```mermaid
flowchart LR
  B[React lab] --> A[FastAPI]
  C[CLI] --> A
  C --> V
  A --> V[Case validation]
  V -->|task + tools| W[Isolated Python worker]
  W --> O[OpenMinion Agent]
  O <--> M[Model gateway]
  O --> T[Typed read-only probes]
  T --> S[Trace evaluator]
  V -->|expected result| S
  S --> R[Verdict + JSON report]
```

- [Studio](src/Studio.tsx) manages suites, analysis and retests. [Generation](engine/suites.py) runs via the CLI or `POST /api/generate` without inference.
- [Web lab](src/Lab.tsx) edits single cases, streams events and stores the last 20 reports locally in the browser.
- [HTTP layer](api/index.py) exposes `GET /api/health` and `POST /api/run`. Send a case with an optional allowlisted `model`. Request `application/x-ndjson` in the Accept header for events ending with a report or error.
- [Core](engine/core.py) validates the case, withholds the expectation from the subprocess, enforces a deadline, and computes a SHA-256 fingerprint of the canonical case. The fingerprint includes the expectation and excludes the model. It identifies inputs and is not a signature.
- [Worker](engine/worker.py) builds strict signatures without evaluating user code. It registers prefixed `probe_` functions with `openminion.tool`, starts a unique session, denies approvals and calls `Agent.run` with no forced tool.
- [Gateway adapter](engine/gateway.py) uses an ephemeral loopback endpoint to set the Kilo reasoning option and expose request timings. It forwards real provider responses and never fabricates a completion.
- [Command line](toolproof.py) runs the same scoring logic and reports exit codes for CI.

## Deployment and limits

Import the repository into Vercel with the Vite preset and Python 3.12. The [configuration](vercel.json) bundles the worker, sets the function duration and rewrites the lab and API paths. No key is required for the default model.

To opt into Vercel as an additional route, confirm the team can use Vercel AI Gateway, store `AI_GATEWAY_API_KEY` as a sensitive production variable and set `TOOLPROOF_ENABLE_VERCEL=1`. Redeploy and verify with the order case. A team may need a payment method even for a zero-priced model. The server checks the live price catalog before admitting each Vercel run. Remove the flag and redeploy to disable this option without deleting the key. The default Kilo route remains available independently.

Free endpoints have variable capacity and quotas. In production, the [shared meter](api/meter.mjs) allows up to 10 starts per client IP and 60 overall per fixed minute, in addition to local concurrency limits. One agent turn may make several provider requests. Use authentication, a spending cap and an approved inference endpoint before an organizational rollout. Production requires the [private storage and environment setup](docs/studio.md#deployment). Temporary directories isolate SDK state. The service accepts declarative schemas only. Do not use real customer identifiers, secrets or personal data. Clear browser history from the lab after working on a shared device.

For full-feature deployment, see [workspace storage and signature setup](docs/studio.md#deployment). The next priorities are nested schemas and comparisons across pinned runtime versions. Contributions should include a minimal non-sensitive case, a failing test or trace, and the expected behaviour.

## License and dependencies

Toolproof code is available under the [MIT license](LICENSE). It uses OpenMinion 0.1.26, FastAPI, Pydantic, HTTPX, React, Vite, Lucide and Fontsource. The site self-hosts Bricolage Grotesque, DM Sans and IBM Plex Mono. Dependencies and third-party model services retain their own terms. See [Python dependencies](requirements.txt) and the [JavaScript lockfile](package-lock.json). The mascot is an original AI-generated illustration.
