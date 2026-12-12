"""Small HTTP surface. Only server-selected providers can receive credentials."""

import os
from collections import defaultdict, deque
from threading import Lock, BoundedSemaphore
from time import monotonic
from fastapi import FastAPI, Request, HTTPException
from fastapi.concurrency import run_in_threadpool
from pydantic import ValidationError
from engine.core import Case, run, MODELS, RunError

app = FastAPI(docs_url=None, redoc_url=None, openapi_url=None)
lock = Lock()
slots = BoundedSemaphore(3)
requests = defaultdict(deque)


def admit(ip):
    with lock:
        now = monotonic()
        if len(requests) > 2000:
            for old in list(requests):
                if requests[old][-1] < now - 60:
                    del requests[old]
            if len(requests) > 2000:
                return False
        q = requests[ip]
        while q and q[0] < now - 60:
            q.popleft()
        if len(q) >= 10:
            return False
        q.append(now)
        return True


@app.get("/api/health")
def health():
    return {"service": "toolproof", "models": MODELS}


@app.post("/api/run")
async def evaluate(request: Request):
    if request.headers.get("content-type", "").split(";")[0] != "application/json":
        raise HTTPException(415, "Send a JSON case")
    raw = bytearray()
    async for chunk in request.stream():
        raw.extend(chunk)
        if len(raw) > 20000:
            raise HTTPException(413, "Keep the case under 20 KB")
    try:
        import json

        data = json.loads(raw)
        model = data.pop("model", MODELS[0]) if isinstance(data, dict) else None
        case = Case.model_validate(data)
    except ValidationError as e:
        err = e.errors(include_input=False)[0]
        raise HTTPException(422, " ".join(map(str, err["loc"])) + " " + err["msg"])
    except (ValueError, RecursionError):
        raise HTTPException(400, "Malformed JSON")
    if model not in MODELS:
        raise HTTPException(400, "Choose an available model")
    key = os.getenv("AI_GATEWAY_API_KEY") or os.getenv("VERCEL_OIDC_TOKEN")
    if os.getenv("VERCEL") == "1":
        key = request.headers.get("x-vercel-oidc-token") or key
    if not key:
        raise HTTPException(503, "Connect Vercel AI Gateway to enable model runs.")
    ip = request.headers.get("x-vercel-forwarded-for") or (
        request.client.host if request.client else "unknown"
    )
    if not admit(ip) or not slots.acquire(blocking=False):
        raise HTTPException(429, "Lab is busy. Retry in a minute.")
    try:
        return await run_in_threadpool(run, case, model, key)
    except RunError as exc:
        raise HTTPException(502, f"{exc}. Try the other model or retry in a minute.")
    finally:
        slots.release()
