"""Paired policy trial. Each row is one independent, synthetic hosted run."""

import argparse
import json
import time
from datetime import datetime, timezone
from pathlib import Path

import httpx

from scripts.verify import verify

ROOT = Path(__file__).resolve().parents[1]
BASE = "https://toolproof-plum.vercel.app/api/"
IDS = (0, 10, 11, 2, 8, 6, 21, 22)
ORDERS = (("observe", "guard"), ("guard", "observe"))


def plan():
    cases = json.loads((ROOT / "public/benchmark.json").read_bytes())["cases"]
    for sample, order in enumerate(ORDERS, 1):
        for i in IDS:
            for policy in order:
                yield dict(
                    case=i, sample=sample, input={**cases[i]["input"], "policy": policy}
                )


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("directory", type=Path)
    p.add_argument("--export", type=Path)
    args = p.parse_args()
    args.directory.mkdir(exist_ok=True, parents=True)
    rows = []
    unavailable = 0
    for j, entry in enumerate(plan()):
        dest = args.directory / f"attempt-{j:02}.json"
        if not dest.exists():
            if args.export:
                if not rows:
                    raise ValueError("No observations")
                print(f"Partial export. {j} of 32 attempts started.")
                break
            row = {**entry, "started": datetime.now(timezone.utc).isoformat()}
            try:
                r = httpx.post(BASE + "run", json=entry["input"], timeout=168)
                if r.status_code == 200:
                    row["report"] = r.json()
                    verify(row)
                else:
                    row["error"] = f"HTTP {r.status_code}"
            except httpx.HTTPError as e:
                row["error"] = type(e).__name__
            dest.write_text(json.dumps(row))
            print(
                j,
                entry["case"],
                entry["input"]["policy"],
                row.get("report", {}).get("verdict", row.get("error")),
                flush=True,
            )
            unavailable = unavailable + 1 if "error" in row else 0
            if row.get("error") == "HTTP 429" or unavailable >= 4:
                print("Paused for provider recovery.")
                return
            time.sleep(2)
        row = json.loads(dest.read_bytes())
        if any(row.get(k) != v for k, v in entry.items()) or ("report" in row) == (
            "error" in row
        ):
            raise ValueError(dest)
        if "report" in row:
            verify(row)
        rows.append(row)
    if args.export:
        args.export.write_text(json.dumps(rows, separators=(",", ":")) + "\n")


if __name__ == "__main__":
    main()
