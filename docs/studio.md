# Toolproof Studio

[Open results](https://toolproof-plum.vercel.app/studio) · [Browse the 36 cases](https://toolproof-plum.vercel.app/studio?cases) · [Download the suite](../public/benchmark.json)

## First investigation

1. In **Recorded**, select the first ticket run. Compare the final reply against the dispatch. Select the orange **Call** node for the exact typed value. Click the preceding response to inspect proposed names when available.
2. Choose **Guard & retest** with a non-sensitive input. The task, tools and expectation stay fixed. This changes the session, instructions and policy. Inspect the guard count as well as the verdict. A fresh model sample can differ even without the guard.
3. To test the same input across routes, use **Edit case** and save a copy. Select both models. Run the checks and expand **Compare models & tools**. A batch runs sequentially. Stop prevents later jobs and lets the active job finish.
4. Keep JSON for machine-readable evidence, PDF for review and a link for non-sensitive individual reports. Download a suite from the setup panel to move the checks into version control.

## Import a tool

Choose **Generate suite** and paste an OpenAI function array, an MCP tools list or Toolproof's native array. All inputs must be required string, boolean, integer or number fields. Use lowercase snake case and include a tool description. Optional fields, enums, nested objects and constrained values need manual conversion. Review every generated example for business meaning before running. Template generation uses no model and can also run locally.

```json
{
  "tools": [{
    "name": "close_ticket",
    "description": "Close one ticket by reference.",
    "inputSchema": {
      "type": "object",
      "properties": {"ticket_id": {"type": "string"}},
      "required": ["ticket_id"]
    }
  }]
}
```

```bash
python -m toolproof tools.json --generate --out suite.json
python -m toolproof suite.json --limit 2 --out runs.json
python -m toolproof public/benchmark.json --limit 4 --hosted --out first-four.json
```

Suites contain a title and up to 80 cases. Each case has a label, category and input. The CLI stops on the first runtime error and saves each completed result as it goes. Import a CLI result array through **Import JSON**. The browser imports up to 120 reports and 3 MB per file. Split larger batches before import.

## Conversations and policy

Set `context` to one or two earlier user messages. Each receives a real model turn in the same session. The next turn resumes the returned thread. All earlier turns must abstain. The final prompt has the usual zero or one expected action. Every case starts a fresh session and persistent memory is disabled. These are tests of in-thread continuity and permission handling at the prompt level. There is no cross-session memory database.

The default policy is `observe`. Under `guard`, the runner instructs the model to wait for missing identifiers. At the probe boundary it also rejects a second action and string fields named `id` or ending in `_id`, `_ref` or `_code` whose literal value is missing from user messages so far. This heuristic cannot establish ownership, consent, or validity. Interceptions appear separately from recorded dispatches. A no-action contract may pass with interceptions. A required action with interceptions receives **blocked**. Neither policy runs external business logic. SDK approval requests are denied under both policies.

## Reading the numbers

Pass rate and mean elapsed time cover completed reports in the selected view, including mismatches. The chart shows the last 24 by timestamp from left to right. Height measures total elapsed time. Green marks a pass. Peach marks other verdicts. Hover for details. The per-tool table groups by expected action. Model comparison uses the latest result per model for each fingerprint shared by all models in the view. Compare SDK versions, host conditions, retries and sample size before interpreting differences. Recorded runs are selected examples, including slower local routes. They do not estimate general performance.

Studio retains up to 100 completed runs and saved suites in browser storage, subject to quota. Imported reports stay in page memory. Clear history and remove saved suites on shared computers. Links embed a compressed, unsigned report after the URL fragment. Anyone with the link can copy or change it. Links cannot be revoked. Never share sensitive data. The reader validates structure and limits decoded size to 120 KB. Use JSON for larger reports.

## GitHub Actions

Commit a reviewed, non-sensitive suite to your own project. This Linux workflow runs the first two cases against the public service and fails on a mismatch or runtime error. The action defaults to one case. Pin to a reviewed commit and keep the permissions read-only.

```yaml
name: Agent checks
on: [workflow_dispatch]
permissions:
  contents: read
jobs:
  tools:
    runs-on: ubuntu-latest
    timeout-minutes: 10
    steps:
      - uses: actions/checkout@d23441a48e516b6c34aea4fa41551a30e30af803
        with:
          persist-credentials: false
      - uses: Nakshatra05/toolproof@e34bbda99f3c4eaf15584136621ac8228200314c
        id: checks
        with:
          path: tests/suite.json
          limit: "2"
```

The output `steps.checks.outputs.report` points to the runner's local JSON file once results exist. Avoid sending private fixtures to hosted inference. Run the CLI with an approved endpoint for private projects.
