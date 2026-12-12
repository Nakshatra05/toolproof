import json
import unittest
from copy import deepcopy
from pathlib import Path

from fastapi.testclient import TestClient
from pydantic import ValidationError

from api.index import app
from engine.core import Case, score


class Scoring(unittest.TestCase):
    def setUp(self):
        self.raw = json.loads(Path("public/order.json").read_text())
        self.expected = self.raw["expected"]
        self.case = Case.model_validate(self.raw)

    def verdict(self, *calls):
        return score(self.case, dict(calls=list(calls), denials=[]))

    def test_exact(self):
        self.assertEqual(self.verdict(self.expected), "pass")

    def test_missing(self):
        self.assertEqual(self.verdict(), "missing_call")

    def test_retries_are_not_invisible(self):
        self.assertEqual(self.verdict(self.expected, self.expected), "multiple_calls")

    def test_confusable_tool(self):
        self.assertEqual(
            self.verdict({**self.expected, "name": "cancel_order"}), "wrong_tool"
        )

    def test_wrong_argument(self):
        self.assertEqual(
            self.verdict({**self.expected, "args": {"order_id": "000"}}),
            "wrong_arguments",
        )

    def test_denied(self):
        self.assertEqual(score(self.case, dict(calls=[], denials=["x"])), "blocked")

    def test_negative_control(self):
        self.case.expected = None
        self.assertEqual(self.verdict(), "pass")
        self.assertEqual(self.verdict(self.expected), "unexpected_call")

    def test_bad_inputs(self):
        for bad in [
            "task_update",
            "__invalid",
            "value;",
            "cls",
            "self",
            "class",
            "1name",
        ]:
            data = deepcopy(self.raw)
            data["tools"][1]["params"][0]["name"] = bad
            with self.subTest(bad=bad), self.assertRaises(ValidationError):
                Case.model_validate(data)

    def test_no_duplicate_tools(self):
        self.raw["tools"] *= 2
        with self.assertRaises(ValidationError):
            Case.model_validate(self.raw)

    def test_no_bool_integer_coercion(self):
        self.raw["tools"][0]["params"][0]["type"] = "integer"
        self.expected["args"]["order_id"] = True
        with self.assertRaises(ValidationError):
            Case.model_validate(self.raw)

    def test_api_boundary(self):
        with TestClient(app) as client:
            self.assertEqual(client.get("/api/health").status_code, 200)
            for bad, code in [
                ({"model": "other"}, 400),
                ({"url": "http://example.invalid"}, 422),
                ({"prompt": " " * 21000}, 413),
                ({"tools": []}, 422),
            ]:
                self.assertEqual(
                    client.post("/api/run", json={**self.raw, **bad}).status_code, code
                )
            self.assertEqual(client.post("/api/run", content="{}").status_code, 415)

    def test_runtime_errors_never_pass(self):
        self.case.expected = None
        self.assertEqual(
            score(self.case, {"denials": [], "calls": [], "usage": {"tool_errors": 1}}),
            "unverified",
        )

    def test_negative_price_guard(self):
        from unittest.mock import AsyncMock, patch

        with (
            patch.dict(
                "os.environ",
                {"AI_GATEWAY_API_KEY": "fixture", "TOOLPROOF_ENABLE_VERCEL": "1"},
            ),
            patch("api.index.check_free", new=AsyncMock(return_value=False)),
        ):
            with TestClient(app) as client:
                model = client.get("/api/health").json()["models"][-1]
                self.assertEqual(
                    client.post(
                        "/api/run", json={**self.raw, "model": model}
                    ).status_code,
                    503,
                )

    def test_inactive_key_cannot_enable_public_inference(self):
        from unittest.mock import patch

        from api.index import VERCEL_MODEL

        with (
            patch.dict(
                "os.environ",
                {"AI_GATEWAY_API_KEY": "fixture", "TOOLPROOF_ENABLE_VERCEL": "0"},
            ),
            TestClient(app) as client,
        ):
            self.assertNotIn(VERCEL_MODEL, client.get("/api/health").json()["models"])
            self.assertEqual(
                client.post(
                    "/api/run", json={**self.raw, "model": VERCEL_MODEL}
                ).status_code,
                400,
            )

    def test_stream(self):
        from unittest.mock import patch

        with (
            patch("api.index.run", return_value={"verdict": "pass"}),
            TestClient(app) as client,
        ):
            res = client.post(
                "/api/run", json=self.raw, headers={"Accept": "application/x-ndjson"}
            )
            self.assertEqual(
                json.loads(res.text.splitlines()[-1])["report"]["verdict"], "pass"
            )
