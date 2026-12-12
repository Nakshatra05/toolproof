"""Compatibility adapter for Kilo's reasoning setting and per-request metrics."""

import json
import os
import secrets
import threading
import time
from contextlib import contextmanager
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

import httpx

URL = "https://ai-gateway.kilo.ai/api/v1"


@contextmanager
def gateway(emit):
    if os.environ["TP_URL"] != URL:
        yield os.environ["TP_URL"]
        return

    # Use an ephemeral loopback port to adapt the SDK's OpenAI transport.
    # No arbitrary URLs or credentials pass through this boundary.
    token = secrets.token_hex(24)
    os.environ["TP_KEY"] = token
    count = 0
    with httpx.Client(
        timeout=25, headers={"Authorization": "Bearer anonymous"}
    ) as client:

        class Gateway(BaseHTTPRequestHandler):
            def log_message(self, *args):
                pass

            def do_POST(self):
                nonlocal count
                if (
                    self.path != "/v1/chat/completions"
                    or self.headers.get("Authorization") != "Bearer " + token
                ):
                    self.send_error(403)
                    return
                count += 1
                if count > 14:
                    self.send_error(429)
                    return
                body = json.loads(self.rfile.read(int(self.headers["Content-Length"])))
                if body.get("model") != os.environ["TP_MODEL"]:
                    self.send_error(400)
                    return
                body["reasoning"] = {"enabled": False}
                started = time.monotonic()
                tools = [item["function"]["name"] for item in body.get("tools", [])]
                emit("Model request", index=count, tools=tools)
                try:
                    res = client.post(URL + "/chat/completions", json=body)
                except httpx.HTTPError:
                    emit("Gateway unavailable", index=count)
                    self.send_error(503)
                    return
                # Only record names from the supplied catalog. Exclude hidden
                # reasoning, raw model payloads and internal task metadata.
                try:
                    proposed = [
                        c["function"]["name"]
                        for c in res.json()["choices"][0]["message"].get(
                            "tool_calls", []
                        )
                        if c["function"]["name"] in tools
                        and c["function"]["name"].startswith("probe_")
                    ]
                except (ValueError, KeyError, TypeError, IndexError, AttributeError):
                    proposed = []
                emit(
                    "Model response",
                    index=count,
                    proposed=proposed,
                    status=res.status_code,
                    duration=round((time.monotonic() - started) * 1000),
                )
                self.send_response(res.status_code)
                self.send_header(
                    "Content-Type", res.headers.get("content-type", "application/json")
                )
                self.send_header("Content-Length", str(len(res.content)))
                self.end_headers()
                self.wfile.write(res.content)

        with ThreadingHTTPServer(("127.0.0.1", 0), Gateway) as server:
            thread = threading.Thread(target=server.serve_forever, daemon=True)
            thread.start()
            try:
                yield f"http://127.0.0.1:{server.server_port}/v1"
            finally:
                server.shutdown()
                thread.join()
