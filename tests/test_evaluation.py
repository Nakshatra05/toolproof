import json
import unittest
from copy import deepcopy
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest.mock import patch

from toolproof import Evaluation, compare, evaluate


def sample():
    case = json.loads(Path("public/order.json").read_bytes())
    row = {
        "input": case,
        "report": {
            "run": "a",
            "calls": [case["expected"]],
            "denials": [],
            "verdict": "pass",
        },
    }
    miss = deepcopy(row)
    miss["report"].update(run="b", calls=[], verdict="missing_call")
    return row, miss


class ReleaseTests(unittest.TestCase):
    def test_regression(self):
        a, b = sample()
        self.assertEqual(len(compare([a], [b]).regressions), 1)
        self.assertIn("improvement", compare([b], [a]).markdown())
        self.assertFalse(compare([a, b], [b, a]).regressions)

    def test_counts(self):
        a, b = sample()
        for bad in [[], [b], [a, a], [{"error": "HTTP 502"}]]:
            with self.assertRaises(ValueError):
                compare([a, b], bad)

    def test_drift(self):
        a, b = sample()
        b["input"]["policy"] = "guard"
        with self.assertRaises(ValueError):
            compare([a], [b])

    def test_invalid_score(self):
        a, b = sample()
        b["report"]["verdict"] = "pass"
        with self.assertRaises(ValueError):
            compare([a], [b])

    def test_assertions(self):
        a, b = sample()
        with self.assertRaises(AssertionError):
            Evaluation([b]).assert_passed()
        with TemporaryDirectory() as d:
            path = Path(d) / "baseline.json"
            Evaluation([a]).save(path)
            self.assertFalse(compare(path, Evaluation([a])).regressions)

    def test_reject_unsafe(self):
        from openminion import Agent

        from examples.shipping import agent

        with (
            patch.dict("os.environ", {}, clear=True),
            patch("engine.evaluation.run") as worker,
        ):
            for source, case in [
                (agent, {"prompt": "hello", "expected": None}),
                (agent, sample()[0]["input"]),
                (Agent(tools=["unbound"]), sample()[0]["input"]),
            ]:
                with self.assertRaises(ValueError):
                    evaluate(source, case)
            worker.assert_not_called()
