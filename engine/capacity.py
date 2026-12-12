"""Cross-instance admission and coarse route telemetry. No prompts, raw IPs or credentials leave this module."""

import hmac
import json
import os
import re
import time

import httpx


def measure(*, ip=None, model=None, report=None):
    if os.getenv("VERCEL_ENV") != "production":
        return 204
    host = os.getenv("VERCEL_PROJECT_PRODUCTION_URL", "")
    secret = os.getenv("CRON_SECRET", "").encode()
    if not secret or not re.fullmatch(r"[a-z0-9.-]+", host):
        return 503
    now = int(time.time() * 1000)
    if ip is not None:
        digest = hmac.digest(
            secret, f"client/v1/{now // 60000}/{ip}".encode(), "sha256"
        ).hex()
        event = dict(kind="start", at=now, id=digest)
    else:
        event = dict(
            kind="result",
            at=now,
            model=model,
            ok=report is not None,
            ms=report.get("elapsed") if report else None,
        )
    message = json.dumps(event)
    signature = hmac.digest(secret, ("meter/v1/" + message).encode(), "sha256").hex()
    try:
        return httpx.post(
            "https://" + host + "/api/capacity",
            json=dict(message=message, signature=signature),
            timeout=6,
        ).status_code
    except httpx.HTTPError:
        return 503
