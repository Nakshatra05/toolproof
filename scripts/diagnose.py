"""Local investigation of the continuation case with OpenMinion 0.1.26.

Invoke with python -m scripts.diagnose from the repository root. Sends only
the published synthetic case through the same free model gateway as the CLI.
No change to the installed SDK or production runtime.
"""

import json
import os
import sys
import tempfile
from pathlib import Path
from unittest.mock import patch

from engine import gateway, worker
from engine.core import MODELS, Case, score


def observe():
    root = Path(__file__).resolve().parents[1]
    before = Path.cwd()
    case = Case.model_validate(
        json.loads((root / "public/benchmark.json").read_bytes())["cases"][3]["input"]
    )
    diagnostics = []
    with (
        tempfile.TemporaryDirectory() as scratch,
        patch.dict(
            os.environ,
            HOME=scratch,
            USERPROFILE=scratch,
            OPENMINION_HOME=scratch,
            OPENMINION_DATA_ROOT=str(Path(scratch) / ".openminion"),
            TP_URL=gateway.URL,
            TP_KEY="anonymous",
            TP_MODEL=MODELS[0],
            TP_TIMEOUT="128",
            TP_PROGRESS="",
        ),
    ):
        os.chdir(scratch)
        try:
            from openminion.modules.brain.loop.context import task_entry

            original = task_entry.resolve_entry_task_update

            def inspect(*args, **kwargs):
                try:
                    return original(*args, **kwargs)
                except ValueError as exc:
                    fields = []
                    if hasattr(exc, "errors"):
                        fields = [
                            (e["loc"], e["type"])
                            for e in exc.errors(include_input=False)
                        ]
                    diagnostics.append(
                        dict(
                            category=type(exc).__name__,
                            summary=str(exc).splitlines()[0][:96],
                            fields=fields,
                        )
                    )
                    raise

            with (
                patch.object(task_entry, "resolve_entry_task_update", inspect),
                gateway.gateway(worker.emit) as endpoint,
            ):
                report = worker.execute(case.model_dump(exclude={"expected"}), endpoint)
        finally:
            os.chdir(before)
    return {
        "input": case.model_dump(),
        "report": report,
        "diagnostics": diagnostics,
    }, score(case, report)


if __name__ == "__main__":
    result, verdict = observe()
    print(json.dumps(result, indent=2))
    print(verdict, file=sys.stderr)
