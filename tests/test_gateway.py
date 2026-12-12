import json
import os
import unittest
from unittest.mock import patch
from urllib.request import Request, urlopen

import httpx

from engine.gateway import URL, VERCEL_URL, failure_reason, gateway


class Transport(unittest.TestCase):
    def test_credentials_stay_at_the_selected_gateway(self):
        for base, credential in ((URL, "anonymous"), (VERCEL_URL, "test-only")):
            events = []
            with (
                self.subTest(base=base),
                patch.dict(
                    os.environ, TP_URL=base, TP_MODEL="test-model", TP_KEY="test-only"
                ),
            ):

                def send(client, url, **options):
                    self.assertEqual(url, base + "/chat/completions")
                    self.assertEqual(
                        client.headers["authorization"], "Bearer " + credential
                    )
                    return httpx.Response(
                        200, json={"choices": [{"message": {"content": "done"}}]}
                    )

                with (
                    patch.object(httpx.Client, "post", new=send),
                    gateway(lambda label, **facts: events.append(facts)) as address,
                ):
                    token = os.environ["TP_KEY"]
                    self.assertNotEqual(token, "test-only")
                    req = Request(
                        address + "/chat/completions",
                        data=b'{"model":"test-model"}',
                        headers={"Authorization": "Bearer " + token},
                    )
                    with urlopen(req, timeout=5) as response:
                        self.assertEqual(response.status, 200)
                self.assertNotIn("test-only", json.dumps(events))
                self.assertNotIn(token, json.dumps(events))

    def test_gateway_diagnostics_do_not_echo_error_bodies(self):
        res = httpx.Response(
            403, json={"error": "Verification required. Sensitive provider payload."}
        )
        self.assertEqual(failure_reason(res), "Verification required")
        self.assertIsNone(failure_reason(httpx.Response(200)))
