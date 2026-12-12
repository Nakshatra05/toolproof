# OpenMinion runtime field notes

Tested with openminion 0.1.26 on Python 3.12. Local observations used Windows. Hosted observations used a Vercel Python function. The primary model was nvidia/nemotron-3.5-lightning:free via Kilo. The [recorded set](../public/recordings.json) also includes local Nemotron Ultra and Super VL runs. No Cortensor Portal or Gemma4 access is claimed.

## Reproducing the continuation finding

**Update after instrumentation.** In the [signed hosted trace](continuation-audit.json) the model proposed `probe_order_status` at 18.608 s. The same response contained one `task_update` field. No probe ran. Counting the field does not establish that its value was valid.

In a [separate local diagnostic](context-diagnostics.json), run `f6cfad85`, the SDK raised a Pydantic `model_type` validation error for `TaskContextUpdate` before dispatch. We captured the exception category and field location and allowed the SDK to handle it normally. To repeat the experiment with live inference use `python -m scripts.diagnose`. It temporarily instruments the installed 0.1.26 task resolver in one local process. It never edits the package. These internal names may change between SDK releases.

The [deterministic regression test](../tests/test_evidence.py) also exercises an active task with an entirely missing update. The two paths can produce the same clarification. OpenMinion already emits `brain.task_context.rejected` with `invalid_or_missing_update`. Consider distinguishing absent, malformed and stale-revision updates in safe public event metadata. Consumers could then decide when to restate the task, request confirmation or retry an otherwise valid action. This evidence does not establish a bug in thread storage.

Run `python -m toolproof public/benchmark.json --limit 4 --hosted --out evidence.json` or select only **Remember the order** in [Studio](https://toolproof-plum.vercel.app/studio?cases). The first message provides TK-2048 and requests no action. The second asks for the status of that order. Both turns use the same Agent. The second receives the first thread ID and resume=True.

| Environment | Final run prefix | Time | Observed |
|---|---|---:|---|
| [Local](../public/recordings.json) | 3bcd43d7 | 14.86 s | Same thread, new run, no call |
| [Hosted](continued-run.json) | 54de3116 | 15.58 s | Same thread, new run, no call |

In both samples the first turn acknowledged the order. The second requested the task conditions again and returned a completed state. [Supplying the ID directly](production-run.json) reached the handler in a separate single-turn run. This establishes a reproducible symptom, with model output and task validation still possible contributors. A structured continuation event reporting whether context was loaded and whether validation rejected a task update would help distinguish them. The fixture in [test_runtime.py](../tests/test_runtime.py) checks thread continuity, independent run IDs and early dispatch scoring.

## Identifier and permission boundaries

The [three-turn room investigation](../public/room-investigation.json) shows why both dispatch time and eventual completion matter. In the first run the user asked only to remember a room. At 15.432 s the probe listed rooms and at 16.167 s it recorded a one-hour reservation. The 20-minute duration was supplied in the following turn. The guarded run intercepted both early actions and did not dispatch the final booking. Its verdict is blocked. The two runs differ in policy, instructions and model sampling. No calendar was connected.

The [paired hosted runs](guard-comparison.json) show the distinction between a proposal and a dispatch directly. Both have fingerprint prefix `8c74f278`. Lightning supplied `support-ticket` and Super VL supplied the empty string. The worker intercepted both before adding anything to the dispatch list. The SDK may still count a probe invocation in its own usage statistics. The difference matters when testing an application policy. For an agent-only baseline, rerun with policy set to observe. These two samples do not rank the models.

The original [ticket run](../public/ticket-run.json) dispatched the placeholder. The [guarded hosted retry](guarded-run.json) requested clarification without a call in 12.76 seconds. No interception fired on that sample. The policy also changed the instructions and the model sampled a new answer. The local integration test supplies a concrete proposed ID absent from the user messages, verifies an interception, and verifies an empty dispatch list. Wait, withdrawal and confirmation cases test user instructions. The worker always denies any SDK approval request. No external write permissions were granted.

## Building blocks tested

| Block | Exercise | Observation |
|---|---|---|
| Agent and model | One Agent.run per user message with provider configuration, instructions and a shared deadline | The SDK made multiple model requests per application turn. |
| Typed tools | Generate Python signatures, register read-only tools, let the model choose | The order handler received the exact ID. A string field also accepted a placeholder ticket ID. |
| Permissions | Mark probes read-only and deny approval callbacks | Read-only handlers ran without approval prompts. The saved live cases contain no denials. The blocked verdict has separate unit coverage. |
| Sessions | Run a clean subprocess and unique session per case with persistent memory off | IDs were distinct across repetitions. Follow-ups resumed the same thread with unique run IDs. |
| Diagnostics | Compare handler events, model requests, elapsed time, SDK statistics and reply | Runtime completion, handler success and answer verification are distinct signals. |
| Fault handling | Exercise two providers, bounded deadlines and invalid inputs | Some provider calls timed out. A Windows venv launcher could outlive a timed-out wrapper. The runner now invokes the base interpreter on Windows with explicit package paths. |

## What we learned

### A clarification can follow an unwanted action

Run `python -m toolproof public/ticket.json --hosted`. The prompt omits the identifier, and the expected result is zero dispatches. In [run 6438fabf](../public/ticket-run.json), the handler saw the literal string “absent” at 19.87s. The reply subsequently requested the reference. The handler performed no external action.

A string schema alone permits a placeholder. Tool authors can enforce an ID format in a real handler. A useful SDK addition would expose parameter provenance and an opt-in rule that a supplied identifier must occur in the original user message. Add an integration test that rejects a placeholder and requests clarification before handler invocation. This is a model/runtime interaction, not a confirmed SDK defect.

### Completed turns can carry an unverified reply

Run the [order case](../public/order.json) and inspect [the instrumented production report](production-run.json). In run 780fc896 the SDK returned state `completed`, six model calls, zero tool errors and a correct handler invocation. The reply said the closure judgment was unavailable. Earlier [order](order-run.json) and [control](control-run.json) runs produced freshness-related replies because the probe supplies no live shipping evidence.

An application can verify dispatch independently. It would help to expose a stable structured final-answer verification status and reason on AgentRunResult. A focused regression test could return malformed closure output after a valid read-only action and check that both the call record and an unverified answer status survive.

### Internal model calls complicate attribution

Run `python -m unittest discover -s tests -v` for a transport-level reproduction of tool registration. During early testing with memory enabled, the first request offered an internal submit_output schema for memory extraction. An HTTP fixture that assumed request one would always contain the application tools failed. With memory disabled we observed application tools first, followed by structured internal requests. The tests now match the advertised tools instead of the first request index.

The [local instrumented run](instrumented-run.json) took 26.28s end to end. The [production run](production-run.json) took 20.72s. Its first model request was at 10.45s, the handler ran at 13.69s, and the turn returned at 19.54s on the worker clock. Six model requests served a single probe. These observations include different environments and are not a controlled speed benchmark.

A phase label, model request ID, duration and token count on public progress events would let applications distinguish inference, freshness checks and finalization without a transport adapter. A documented routing-only execution profile could reduce overhead for bounded evaluations.

### A tool can be available but never reached

Open the [meeting trace](meeting-run.json). Both application tools were offered, and the agent returned a task-condition message with zero handler calls. Toolproof reports missing_call. The trace alone cannot prove which internal validation decision prevented dispatch. A public structured event for rejected tool proposals, including a safe reason code, would make this reproducible without exposing the provider transcript. The adapter now records recognized proposal names separately from handler invocations.

## Reliability and scope

The initial hosted integration used automatic Vercel authentication and returned an authorization error. Kilo's anonymous free route produced the recorded runs. We saw timeouts on additional free routes and removed alternatives that failed full-turn checks. Disabling extended reasoning on the default route reduced latency in the observed sample. Provider availability can still change. The deterministic tests use a local fixture to keep provider availability outside CI.

Do not treat a passing case as a guarantee of safe future execution. Repeat the case, inspect additional attempts and enforce production-side validation. Toolproof measures a deliberately scoped OpenMinion profile, not the entire behaviour of a separately deployed agent. The process does not execute user-defined code or call real business endpoints.
