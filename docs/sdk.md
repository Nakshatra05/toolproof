# Testing your own OpenMinion tools

Toolproof 4.0 accepts a local Python Agent and creates a routing replica. The original session stays closed. Each check runs a fresh OpenMinion 0.1.26 process with the agent's instructions, primitive tool declarations and read-only capture functions. A Python handler can never be supplied via the public website.

## Try it in a Python 3.12 environment

```sh
python -m pip install "git+https://github.com/Nakshatra05/toolproof.git"
```

From a checkout, use `python -m pip install .` instead. The [shipping example](../examples/shipping.py) runs with `python -m examples.shipping` from the checkout. It opts in to public inference on synthetic data. Its original handler would raise immediately if called. A model can still miss the lookup. Inspect shipping-report.json for the actual verdict.

```python
from toolproof import agent_tools, evaluate, compare
from my_app import agent

print(agent_tools(agent))
# Set TP_URL, TP_MODEL and, if needed, TP_KEY for your trusted endpoint.
result = evaluate(agent=agent, suite="suite.json", mode="isolated", repeat=3)
result.save("candidate.json")
result.assert_passed()
```

A single suite file can hold this compact case for an agent exposing order_status. The tools field can be omitted. If provided, every declaration must match, including order and descriptions. A multi-case suite uses the [same format as Studio](../public/benchmark.json).

```json
{
  "prompt": "Where is order TK-2048?",
  "expected": {"name": "order_status", "args": {"order_id": "TK-2048"}}
}
```

Use a trusted local Agent. The adapter reads the SDK's internal family builders to extract schemas, so the adapter is pinned to 0.1.26. Tool names in inference have a probe_ prefix. Instructions are copied, including literal tool references. Model selection uses the explicit argument, TP_MODEL, agent.model, then the default free route in that order. Without TP_URL, the SDK requires allow_public=True and a supported free model. Never opt in with sensitive instructions or real customer data. Reports contain prompts, tool definitions, arguments, responses and a digest of the instructions.

The replica uses the Toolproof runtime profile. It deliberately excludes the original session, handlers, configuration, memory, permission hooks and any state in a live service. Registered strings, forced tools, handoffs, structured output and non-flat or optional fields are rejected. Inference still uses the configured model endpoint. This tests tool selection and argument formation. It does not test business logic or certify a deployed agent.

## Block regressions

Save a reviewed run as baseline.json. Compare equal repeat counts for every contract. A reduction in passes on any contract fails the gate, even if other cases improved. Reordering is allowed. A changed task, expectation, tool declaration or policy needs a reviewed new baseline. Model, instructions and SDK versions can change between releases. Pin the dimensions you want to hold constant.

```sh
# Compare two saved report arrays locally
toolproof candidate.json --baseline baseline.json --compare-only --summary delta.md
# Or run a public suite and compare in one step
toolproof public/order.json --hosted --repeat 3 --baseline baseline.json --out candidate.json
```

Use `compare("baseline.json", result).markdown()` for the same logic in Python. A comparison is a check against prior performance. Stable failures can pass a regression gate. For an absolute gate use assert_passed() or omit --baseline. The comparator checks recorded calls and verdicts. Only accept trusted baselines and verify any hosted signatures separately with scripts/verify.py.

### GitHub Actions

After checking out your repository, include the following step. Use synthetic cases only. Pin the action to a reviewed release commit for your project.

```yaml
- name: Check routing changes
  uses: Nakshatra05/toolproof@main
  with:
    path: tests/order.json
    limit: "1"
    repeat: "3"
    baseline: tests/baseline.json
```

The composite action runs the hosted profile and writes a table to GitHub's job summary. Use your own Python script for a custom Agent. The CLI exits 0 when the gate passes, 1 when it detects a regression, and 2 for an invalid comparison, missing reports or runtime errors. A failed request can leave a partial report. Do not promote that report as a baseline.
