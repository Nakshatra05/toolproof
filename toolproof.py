"""Run a JSON case from a terminal or CI job."""

import argparse
import json
import os
import sys
from pathlib import Path

import httpx

from engine.core import MODELS, Case, RunError, run


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("case", type=Path)
    p.add_argument("--model", default=os.getenv("TP_MODEL", MODELS[0]))
    p.add_argument(
        "--hosted",
        action="store_true",
        help="Send a non-sensitive case to the public Toolproof service",
    )
    p.add_argument("--repeat", type=int, choices=range(1, 11), default=1)
    p.add_argument("--out", type=Path, help="Store an array of input/report pairs")
    args = p.parse_args()
    try:
        case = Case.model_validate_json(args.case.read_bytes())
        url = os.getenv("TP_URL", "https://ai-gateway.kilo.ai/api/v1")
        key = (
            os.getenv("TP_KEY", "anonymous") if "TP_URL" in os.environ else "anonymous"
        )
        if not args.hosted and "TP_URL" not in os.environ and args.model not in MODELS:
            raise RunError("Custom models require TP_URL")
        print(
            f"Task   {case.prompt}\nModel  {args.model}\nExpect {case.expected.model_dump_json() if case.expected else 'no call'}"
        )
        results = []
        for i in range(args.repeat):
            print(f"Running {i + 1}/{args.repeat} with OpenMinion ...", flush=True)
            if args.hosted:
                res = httpx.post(
                    "https://toolproof-plum.vercel.app/api/run",
                    json={**case.model_dump(), "model": args.model},
                    timeout=170,
                )
                if res.status_code != 200:
                    raise RunError(res.json().get("detail", "Service unavailable"))
                report = res.json()
            else:
                report = run(case, args.model, key, url)
            results.append({"input": case.model_dump(), "report": report})
            print(
                f"Calls  {json.dumps(report['calls'])}\nResult {report['verdict'].upper()}  /  {report['elapsed']} ms  /  SDK {report['sdk']}\nRun ID {report['run']}",
                flush=True,
            )
        if args.out:
            args.out.write_text(json.dumps(results, indent=2) + "\n", encoding="utf-8")
        return int(any(r["report"]["verdict"] != "pass" for r in results))
    except (OSError, ValueError, RunError, httpx.HTTPError) as e:
        print(f"Error: {e}", file=sys.stderr)
        return 2


if __name__ == "__main__":
    sys.exit(main())
