"""Collect independent hosted observations, checkpoint each attempt, then export."""

import argparse
import json
import time
from datetime import datetime, timezone
from pathlib import Path

import httpx

ROOT = Path(__file__).resolve().parents[1]
SERVICE = "https://toolproof-plum.vercel.app/api/"


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("directory", type=Path)
    p.add_argument("--route", type=int, choices=(0, 1), default=0)
    p.add_argument("--sample", type=int, choices=range(1, 6), default=1)
    p.add_argument("--limit", type=int, default=36, choices=range(1, 37))
    p.add_argument(
        "--export", type=Path, help="Export existing attempts without starting new jobs"
    )
    a = p.parse_args()
    a.directory.mkdir(parents=True, exist_ok=True)
    cases = json.loads((ROOT / "public/benchmark.json").read_bytes())["cases"]
    if a.export:
        rows = []
        for file in sorted(a.directory.glob("??-?-?.json")):
            row = json.loads(file.read_bytes())
            if row["input"] != cases[row["case"]]["input"] or ("report" in row) == (
                "error" in row
            ):
                raise ValueError("Invalid record " + file.name)
            if "report" in row and row["report"]["model"] != row["model"]:
                raise ValueError("Wrong model")
            rows.append(row)
        a.export.write_text(
            json.dumps(sorted(rows, key=lambda r: r["started"]), separators=(",", ":"))
            + "\n"
        )
        return
    models = httpx.get(SERVICE + "health", timeout=20).json()["models"]
    model = models[a.route]
    streak = 0
    last = 0
    for i, entry in enumerate(cases[: a.limit]):
        path = a.directory / f"{i:02}-{a.route}-{a.sample}.json"
        if path.exists():
            continue
        time.sleep(max(0, 7 + last - time.monotonic()))
        last = time.monotonic()
        row = dict(
            case=i,
            model=model,
            sample=a.sample,
            started=datetime.now(timezone.utc).isoformat(),
            input=entry["input"],
        )
        limited = False
        try:
            r = httpx.post(
                SERVICE + "run", json={**entry["input"], "model": model}, timeout=169
            )
            if r.status_code == 200:
                row["report"] = r.json()
            else:
                row["error"] = "HTTP " + str(r.status_code)
                limited = r.status_code == 429 or "rate limit" in r.text.lower()
        except (ValueError, httpx.HTTPError) as e:
            row["error"] = type(e).__name__
        path.write_text(json.dumps(row))
        print(
            path.name,
            row.get("report", {}).get("verdict", row.get("error")),
            flush=True,
        )
        streak = streak + 1 if "error" in row else 0
        if limited or streak >= 5:
            print(
                "Stopped after a rate limit or five consecutive unavailable results. Resume with the same directory later."
            )
            return


if __name__ == "__main__":
    main()
