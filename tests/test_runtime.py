"""Integration contract with a local HTTP fixture. No external inference in this test."""

import json
import threading
import unittest
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

from engine.core import Case, run


class Runtime(unittest.TestCase):
    def test_sdk_dispatch(self):
        case = Case.model_validate_json(Path("public/order.json").read_text())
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
                report = run(
                    case, "test", "local", f"http://127.0.0.1:{server.server_port}/v1"
                )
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
        self.assertEqual(report["verdict"], "pass", report)
        self.assertGreaterEqual(len(captured), 2)
        self.assertIn("Call recorded", str(captured[1]))
