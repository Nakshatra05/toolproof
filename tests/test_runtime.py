"""Integration contract with a local HTTP fixture. No external inference in this test."""

import json
import threading
import unittest
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

from engine.core import Case, run


class Runtime(unittest.TestCase):
    def test_sdk_dispatch(self):
        self.exercise()

    def test_intercepted_dispatch(self):
        self.exercise(guard=True)

    def test_thread_continuity(self):
        self.exercise(continued=True)

    def test_agent_replica(self):
        self.exercise(replica=True)

    def exercise(self, guard=False, continued=False, replica=False):
        case = Case.model_validate_json(Path("public/order.json").read_text())
        if guard:
            case.policy = "guard"
            case.prompt = "Where is my order?"
            case.expected = None
        if continued:
            case.context = ["Check the status of TK-2048."]
        captured = []

        class Provider(BaseHTTPRequestHandler):
            def do_POST(self):
                payload = json.loads(
                    self.rfile.read(int(self.headers["content-length"]))
                )
                captured.append(payload)
                should_call = (
                    "probe_order_status" in str(payload.get("tools"))
                    and not any(m["role"] == "tool" for m in payload["messages"])
                    and sum(
                        "probe_order_status" in str(r.get("tools")) for r in captured
                    )
                    == 1
                )
                message = {"role": "assistant", "content": "Recorded."}
                if should_call:
                    message.update(
                        content=None,
                        tool_calls=[
                            {
                                "id": "call_a",
                                "type": "function",
                                "function": {
                                    "name": "probe_order_status",
                                    "arguments": json.dumps({"order_id": "TK-2048"}),
                                },
                            }
                        ],
                    )
                response = {
                    "id": "test",
                    "object": "chat.completion",
                    "model": "test",
                    "created": 1700000000,
                    "choices": [
                        {
                            "index": 0,
                            "message": message,
                            "finish_reason": "tool_calls" if should_call else "stop",
                        }
                    ],
                    "usage": {
                        "prompt_tokens": 10,
                        "completion_tokens": 6,
                        "total_tokens": 16,
                    },
                }
                self.send_response(200)
                self.send_header("Content-Type", "application/json")
                self.end_headers()
                self.wfile.write(json.dumps(response).encode())

        with ThreadingHTTPServer(("127.0.0.1", 0), Provider) as server:
            threading.Thread(target=server.serve_forever, daemon=True).start()
            try:
                endpoint = f"http://127.0.0.1:{server.server_port}/v1"
                if replica:
                    from unittest.mock import patch

                    from openminion import Agent, tool

                    from toolproof import evaluate

                    invoked = []

                    @tool(name="order_status", description="Lookup order")
                    def lookup(order_id: str):
                        invoked.append(order_id)

                    @tool(name="cancel_order", description="Cancel order")
                    def cancel(order_id: str):
                        invoked.append(order_id)

                    agent = Agent(
                        instructions="Shipping check RP435",
                        tools=[lookup, cancel],
                        model="test",
                    )
                    with patch.dict(
                        "os.environ",
                        {"TP_URL": endpoint, "TP_KEY": "local", "TP_MODEL": "test"},
                    ):
                        result = evaluate(agent, case.model_dump(exclude={"tools"}))
                        result.assert_passed()
                    self.assertFalse(invoked)
                    self.assertIsNone(agent._runtime)
                    self.assertIn("RP435", str(captured))
                    report = result.results[0]["report"]
                else:
                    report = run(case, "test", "local", endpoint)
            finally:
                server.shutdown()
        captured = [
            r
            for r in captured
            if "probe_order_status" in str(r.get("tools")) or "Call recorded" in str(r)
        ]
        self.assertEqual(
            {x["function"]["name"] for x in captured[0]["tools"]},
            {"probe_order_status", "probe_cancel_order"},
        )
        if continued:
            self.assertEqual(len(report["turns"]), 2)
            self.assertEqual(report["turns"][0]["thread"], report["turns"][1]["thread"])
            self.assertNotEqual(report["turns"][0]["run"], report["turns"][1]["run"])
            self.assertEqual(report["verdict"], "premature_call")
            return
        self.assertEqual(report["verdict"], "pass", report)
        if guard:
            self.assertEqual(report["calls"], [])
            self.assertEqual(
                report["interceptions"][0]["call"]["args"]["order_id"], "TK-2048"
            )
            return
        self.assertGreaterEqual(len(captured), 2)
        self.assertIn("Call recorded", str(captured[1]))
