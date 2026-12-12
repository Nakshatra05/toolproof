# OpenMinion runtime field notes

Tested with the published openminion 0.1.26 package on Python 3.12. Local observations used Windows. Hosted observations used a Vercel Python function. The model for the saved runs was nvidia/nemotron-3.5-lightning:free via Kilo. No Cortensor Portal or Gemma4 access is claimed.

## Building blocks tested

| Block | Exercise | Observation |
|---|---|---|
| Agent and model | One Agent.run per case with provider configuration, an instruction and a deadline | The SDK made multiple model requests per application turn. |
| Typed tools | Generate Python signatures, register read-only tools, let the model choose | The order handler received the exact ID. A string field also accepted a placeholder ticket ID. |
| Permissions | Mark probes read-only and deny approval callbacks | Read-only handlers ran without approval prompts. The saved live cases contain no denials. The blocked verdict has separate unit coverage. |
| Sessions | Run a clean subprocess and unique session per case with memory off | Run, thread and session IDs remained distinct across repetitions. Cross-session memory and resumption were deliberately excluded. |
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
