# Toolproof Studio

[Open results](https://toolproof-plum.vercel.app/studio) · [Browse the 36 cases](https://toolproof-plum.vercel.app/studio?cases) · [Download the suite](../public/benchmark.json)

## First investigation

1. In **Recorded**, select the first ticket run. Compare the final reply against the dispatch. Select the orange **Call** node for the exact typed value. Click the preceding response to inspect proposed names when available.
2. Choose **Guard & retest** with a non-sensitive input. The task, tools and expectation stay fixed. This changes the session, instructions and policy. Inspect the guard count as well as the verdict. A fresh model sample can differ even without the guard.
3. To test the same input across routes, use **Edit case** and save a copy. Select both models. Run the checks and expand **Compare models & tools**. A batch runs sequentially. Stop prevents later jobs and lets the active job finish.
4. Keep JSON for machine-readable evidence, PDF for review and a link for non-sensitive individual reports. Download a suite from the setup panel to move the checks into version control.

## Import a tool

For a public repository, open **Discover tools on GitHub**, enter `owner/repository`, and choose **Find files**. The browser contacts the GitHub API without a token. The default branch is searched for up to 40 candidate JSON files under 20 KB. Select a file to read the specific blob revision. The importer extracts supported declarations and never runs repository code. A candidate may be unrelated JSON. Large, private or rate-limited repositories can use the local file picker.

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

**Compare policies** runs the same task four times in the order observe, guard, guard, observe. Each has its own session. The card groups all comparable history in the current view by model, SDK version and input except policy. Clear or export old data first to isolate a single experiment. The guard now also stops every attempted dispatch during a context-only turn. The final message is still judged separately, and stopping an early action cannot guarantee the final one.

Pass rate and mean elapsed time cover completed reports in the selected view, including mismatches. The chart shows the last 24 by timestamp from left to right. Height measures total elapsed time. Green marks a pass. Peach marks other verdicts. Hover for details. The per-tool table groups by expected action. Model comparison uses the latest result per model for each fingerprint shared by all models in the view. Compare SDK versions, host conditions, retries and sample size before interpreting differences. Recorded runs are selected examples, including slower local routes. They do not estimate general performance.

Studio retains up to 100 completed runs and saved suites in browser storage, subject to quota. Imported reports stay in page memory. Clear history and remove saved suites on shared computers. Links embed a compressed snapshot after the URL fragment. Anyone with the link can read it. Links cannot be revoked. The viewer verifies individual signed reports. The choice of records in a dashboard is unsigned. The reader validates structure and limits decoded size to 120 KB for one report or 400 KB for a dashboard. Use JSON for larger exports.

## Encrypted projects

1. Open **Workspace** and enter a project name. Choose **Create new key**. Save the 64-character key in a password manager before closing the page.
2. Choose **Save to cloud** after making changes. The snapshot includes saved suites and My runs. Imported files and public recordings are excluded. Both the local workspace and the cloud copy persist independently.
3. On another device, enter the key and choose **Open project**. Confirm before replacing local content. If the project changed in another tab, export your changes before reopening. Revision checks prevent stale overwrites.
4. Delete the cloud copy from Workspace if it is no longer needed. This leaves local data intact. A lost key cannot be recovered by the service.

This is capability-based access. Every holder of the key has the same read, update and deletion rights. The browser derives separate AES-GCM encryption and bearer authentication material using HKDF. A fresh nonce is used for each save. The cloud endpoint receives the encrypted snapshot and a derived credential. It hashes that credential to address an object in a private Vercel Blob store. The project key is held in page memory. Browser storage for ordinary Studio history is unencrypted. Do not use this product for confidential inputs. Cloud encryption does not change how model inference works.

## Deployment

In Vercel production the Python runner requires a private Blob store, CRON_SECRET and VERCEL_PROJECT_PRODUCTION_URL even if the daily schedule is disabled. The admission check fails closed if the shared meter is unavailable. Use the same setup as the daily job below. The source of truth for Python deployment dependencies is pyproject.toml. Keep requirements.txt synchronized.

The runner authenticates capacity updates with HMAC using a separate message prefix. The private ledger tracks minute-specific client digests and fixed-window counts. On the next write in a new minute the counter window is replaced. The last 60 measured outcomes record only route, availability, time and duration. Public GET /api/capacity shows aggregates for the last hour. This is operational telemetry, separate from signed evidence. Static hosting and local FastAPI do not include this production service.

When the provider reports a quota error Studio pauses the suite. Retry unfinished checks after service returns. Completed reports remain in history. Select a numbered point on the execution map to see the offered tools, proposed names, arguments, intervention or response for that event. A proposal can end without a handler call.

The local Vite and FastAPI setup supports inference and analysis. The cloud and daily routes additionally need the deployed Node functions and a private Blob store with `BLOB_READ_WRITE_TOKEN`. Configure a production-only random `CRON_SECRET` for the daily synthetic lookup or remove the cron entry. The daily worker uses `VERCEL_PROJECT_PRODUCTION_URL`. See the [collection notes](observatory.md).

To operate a separate signer, generate a fresh Ed25519 key and store its 32-byte private seed as 64 hex characters in a sensitive, production-only `TP_SIGNING_SEED`. Pin the matching public key in [the web verifier](../src/trust.ts) and [the CLI verifier](../scripts/verify.py). Keep the existing verification key available for historical reports when rotating. The included dataset is signed against the original release key where present. A fork should keep that key for its upstream fixtures. Without a signing seed, new results are unsigned. The runner never receives signing or Blob credentials in its model subprocess.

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
