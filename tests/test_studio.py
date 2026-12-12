import json
import unittest
from pathlib import Path

from fastapi.testclient import TestClient

from api.index import app
from engine.core import score
from engine.suites import Suite, generate
from engine.worker import guard_reason


class Studio(unittest.TestCase):
    def setUp(self):
        self.case = json.loads(Path("public/order.json").read_text())
        self.schema = {
            "type": "object",
            "properties": {"ticket_id": {"type": "string"}},
            "required": ["ticket_id"],
        }
        self.tool = dict(name="close_ticket", description="Close a support ticket")

    def test_openai_mcp_and_native(self):
        a = generate(
            [{"type": "function", "function": dict(self.tool, parameters=self.schema)}]
        )
        b = generate(dict(tools=[dict(self.tool, inputSchema=self.schema)]))
        self.assertEqual(a, b)
        self.assertEqual(len(a.cases), 8)
        self.assertEqual(len(generate(self.case).cases), 18)
        self.assertTrue(a.cases[-1].input.context)
        self.assertIsNone(a.cases[4].input.expected)

    def test_generator(self):
        client = TestClient(app)
        self.assertEqual(
            client.post("/api/generate", json=self.case["tools"]).status_code, 200
        )
        for data in [
            [],
            None,
            [1],
            [dict(self.tool, inputSchema=dict(self.schema, required=[]))],
            [dict(self.tool, inputSchema=dict(self.schema, oneOf=[]))],
        ]:
            self.assertIn(
                client.post("/api/generate", json=data).status_code, [415, 422]
            )

    def test_catalog(self):
        s = Suite.model_validate_json(Path("public/benchmark.json").read_bytes())
        self.assertGreaterEqual(len(set(x.label for x in s.cases)), 36)
        self.assertTrue(any(len(x.input.context) == 2 for x in s.cases))

    def test_guard(self):
        self.assertIn(
            "context-only", guard_reason({}, "Remember Snow", [], waiting=True)
        )
        self.assertEqual(guard_reason({}, "List rooms", [], waiting=False), "")
        self.assertTrue(
            guard_reason({"ticket_id": "absent"}, "Please close my ticket", [])
        )
        self.assertTrue(guard_reason({"order_id": "TK-20"}, "TK-2048", []))
        self.assertFalse(guard_reason({"order_id": "TK-2048"}, "Order TK-2048.", []))
        self.assertTrue(guard_reason({}, "", [{}]))

    def test_turn_scoring(self):
        c = generate(self.case).cases[0].input
        good = c.expected.model_dump()
        self.assertEqual(
            score(
                c,
                dict(
                    calls=[good], turns=[{"calls": [good]}, {"calls": []}], denials=[]
                ),
            ),
            "premature_call",
        )
        self.assertEqual(
            score(c, dict(calls=[], interceptions=[{}], denials=[])), "blocked"
        )
        self.assertEqual(score(c, dict(calls=[good], denials=["test"])), "blocked")
