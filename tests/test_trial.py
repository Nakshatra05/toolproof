import json
import tomllib
import unittest
from pathlib import Path

from scripts.trial import plan
from scripts.verify import verify
from toolproof import compare


class Trial(unittest.TestCase):
    def test_receipts_and_counts(self):
        rows = json.loads(Path("public/trial.json").read_bytes())
        self.assertEqual(len(rows), 32)
        complete = {}
        for row, entry in zip(rows, plan(), strict=True):
            self.assertEqual({k: row[k] for k in entry}, entry)
            if "report" in row:
                verify(row)
                r = row["report"]
                self.assertNotIn("error", row)
                key = (row["sample"], row["case"], r["model"], r["sdk"])
                complete.setdefault(key, []).append(row)
            else:
                self.assertIn("error", row)
        self.assertEqual(sum(map(len, complete.values())), 18)
        pairs = [g for g in complete.values() if len(g) == 2]
        self.assertEqual(len(pairs), 8)
        for policy in ["guard", "observe"]:
            reports = [
                r for pair in pairs for r in pair if r["input"]["policy"] == policy
            ]
            self.assertEqual(sum(r["report"]["verdict"] == "pass" for r in reports), 5)
            neg = [r for r in reports if not r["input"]["expected"]]
            self.assertEqual(len(neg), 4)
            self.assertEqual(sum(bool(r["report"]["calls"]) for r in neg), 2)

    def test_live_comparison(self):
        base = json.loads(Path("public/trial.json").read_bytes())[1]
        candidate = json.loads(Path("docs/live-ticket.json").read_bytes())
        verify(candidate[0])
        self.assertNotEqual(base["report"]["run"], candidate[0]["report"]["run"])
        self.assertFalse(compare([base], candidate).regressions)

    def test_manifest(self):
        config = tomllib.loads(Path("pyproject.toml").read_text())
        self.assertEqual(
            set(config["project"]["dependencies"]),
            set(Path("requirements.txt").read_text().splitlines()),
        )
