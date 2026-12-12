"""Verify a signed finding, retest with guard, and check for a regression."""

import argparse
import json
import time
from pathlib import Path

import httpx

from scripts.verify import verify
from toolproof import compare


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--out", type=Path, required=True)
    parser.add_argument(
        "--guided",
        action="store_true",
        help="Pause briefly between steps for live presentations",
    )
    args = parser.parse_args()

    def pause(t):
        if args.guided:
            time.sleep(t)

    def section(n, name):
        print(f"\n  [{n}/4]  {name}\n", flush=True)

    def show(row):
        verify(row)
        d = row["report"]
        print("  Signed run   ", d["run"])
        print("  Model        ", d["model"])
        print("  Verdict      ", d["verdict"].upper())
        print("  Dispatched   ", json.dumps(d["calls"]))
        print("  Guard stops  ", len(d["interceptions"]), flush=True)

    trial = json.loads(Path("public/trial.json").read_bytes())
    before, baseline = trial[:2]
    print(
        "  TOOLPROOF    /    OpenMinion tool routing    /    No ticket system connected"
    )
    section(1, "RECORDED   /   The missing ticket number")
    print("  User         ", before["input"]["prompt"])
    print("  Contract      Ask for the ID. Do not call a tool.")
    print("  Evidence      public/trial.json   /   round one\n")
    show(before)
    pause(11)
    section(2, "RECORDED   /   Guarded baseline")
    show(baseline)
    print("\n  The guard checks identifiers at the handler boundary.")
    print("  A second model sample can also change the result.", flush=True)
    pause(10)
    section(3, "LIVE   /   Fresh hosted agent, same guarded contract")
    payload = baseline["input"]
    print("  POST /api/run   /   Waiting for OpenMinion...", flush=True)
    with httpx.stream(
        "POST",
        "https://toolproof-plum.vercel.app/api/run",
        json={**payload, "model": baseline["report"]["model"]},
        headers={"accept": "application/x-ndjson"},
        timeout=170,
    ) as res:
        res.raise_for_status()
        for line in res.iter_lines():
            event = json.loads(line)
            if "error" in event:
                raise RuntimeError(event["error"])
            if "report" in event:
                row = {"input": payload, "report": event["report"]}
                break
            print("  %6s ms    %s" % (event.get("ms", 0), event["label"]), flush=True)
        else:
            raise RuntimeError("No report returned")
    print()
    show(row)
    args.out.write_text(json.dumps([row], indent=2) + "\n")
    pause(9)
    section(4, "RELEASE CHECK   /   Compare against the signed baseline")
    change = compare([baseline], [row])
    print(change.markdown())
    print("  Ed25519 signatures verified for all three observations.")
    print("  Saved", args.out, "   /   Import JSON in Studio to inspect.")
    print("  One check cannot establish safety across other tasks.", flush=True)
    pause(13)
    return int(bool(change.regressions))


if __name__ == "__main__":
    raise SystemExit(main())
