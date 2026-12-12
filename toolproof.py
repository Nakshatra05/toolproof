"""Run a JSON case from a terminal or CI job."""

import argparse
import json
import os
import sys
from pathlib import Path

import httpx

from engine.core import MODELS, Case, RunError, run
from engine.evaluation import Evaluation, agent_tools, compare, evaluate
from engine.suites import Suite, generate

__all__ = ["evaluate", "compare", "Evaluation", "agent_tools"]


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("case", type=Path)
    p.add_argument(
        "--baseline",
        type=Path,
        help="Compare completed results with a previous report array",
    )
    p.add_argument(
        "--compare-only",
        action="store_true",
        help="Use a saved report array as candidate. No inference.",
    )
    p.add_argument("--summary", type=Path, help="Write a Markdown comparison")
    p.add_argument("--limit", type=int, choices=range(1, 81), metavar="N")
    p.add_argument(
        "--generate",
        action="store_true",
        help="Convert tools into a suite without inference. Requires --out",
    )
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
        raw = json.loads(args.case.read_bytes())
        if (args.compare_only or args.summary) and not args.baseline:
            p.error("--baseline required")
        if args.baseline and args.generate:
            p.error("Cannot compare during generation")
        baseline = json.loads(args.baseline.read_bytes()) if args.baseline else None

        def gate(candidate):
            changes = compare(baseline, candidate)
            summary = changes.markdown()
            print(summary)
            if args.summary:
                args.summary.write_text(summary, encoding="utf-8")
            return int(bool(changes.regressions))

        if args.compare_only:
            return gate(raw)
        if args.generate:
            if not args.out:
                p.error("--generate requires --out")
            args.out.write_text(
                generate(raw).model_dump_json(indent=2) + "\n", encoding="utf-8"
            )
            return 0
        cases = (
            [entry.input for entry in Suite.model_validate(raw).cases]
            if isinstance(raw, dict) and "cases" in raw
            else [Case.model_validate(raw)]
        )
        cases = cases[: args.limit] * args.repeat
        url = os.getenv("TP_URL", "https://ai-gateway.kilo.ai/api/v1")
        key = (
            os.getenv("TP_KEY", "anonymous") if "TP_URL" in os.environ else "anonymous"
        )
        if not args.hosted and "TP_URL" not in os.environ and args.model not in MODELS:
            raise RunError("Custom models require TP_URL")
        results = []
        for i, case in enumerate(cases):
            print(
                f"Running {i + 1}/{len(cases)} with OpenMinion and {args.model} ...",
                flush=True,
            )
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
                args.out.write_text(
                    json.dumps(results, indent=2) + "\n", encoding="utf-8"
                )
        print(
            f"{sum(r['report']['verdict'] == 'pass' for r in results)}/{len(results)} passed"
        )
        if args.baseline:
            return gate(results)
        return int(any(r["report"]["verdict"] != "pass" for r in results))
    except (OSError, ValueError, RecursionError, RunError, httpx.HTTPError) as e:
        print(f"Error: {e}", file=sys.stderr)
        return 2


if __name__ == "__main__":
    sys.exit(main())
