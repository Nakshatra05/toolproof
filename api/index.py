"""Small HTTP surface. Only server-selected providers can receive credentials."""

import asyncio
import json
import os
import tempfile
from collections import defaultdict, deque
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from threading import BoundedSemaphore, Lock
from time import monotonic

import httpx
from fastapi import FastAPI, HTTPException, Request
from fastapi.concurrency import run_in_threadpool
from fastapi.responses import StreamingResponse
from pydantic import ValidationError

from engine.capacity import measure
from engine.core import MODELS, Case, RunError, run
from engine.gateway import VERCEL_URL
from engine.receipts import sign
from engine.suites import generate

app = FastAPI(docs_url=None, redoc_url=None, openapi_url=None)
lock = Lock()
slots = BoundedSemaphore(3)
requests = defaultdict(deque)
pool = ThreadPoolExecutor(max_workers=3)
VERCEL_MODEL = "nvidia/nemotron-3.5-lightning-free"


def available():
    # A valid key alone does not mean the team can send inference requests.
    enabled = os.getenv("TOOLPROOF_ENABLE_VERCEL") == "1" and os.getenv(
        "AI_GATEWAY_API_KEY"
    )
    return MODELS + ([VERCEL_MODEL] if enabled else [])


def run_message(exc):
    if "HTTP 429" in str(exc):
        return "Provider quota reached (HTTP 429). Pause live runs and retry later or use your own endpoint with the CLI."
    if "HTTP 403" in str(exc) or "HTTP 401" in str(exc):
        return "This model route is unavailable. Use the default Kilo route or contact the operator."
    return f"{exc}. Please retry shortly."


async def check_free():
    """Fail closed if the catalog is unreachable or pricing changes."""
    try:
        async with httpx.AsyncClient(timeout=6) as client:
            res = await client.get(VERCEL_URL + "/models")
            res.raise_for_status()
            pricing = next(
                m["pricing"] for m in res.json()["data"] if m["id"] == VERCEL_MODEL
            )
            return (
                pricing["input"] == "0"
                and pricing["output"] == "0"
                and all(float(v) == 0 for v in pricing.values())
            )
    except (
        httpx.HTTPError,
        ValueError,
        KeyError,
        TypeError,
        StopIteration,
        AttributeError,
    ):
        return False


def tracked(case, model, key, url, progress=""):
    result = None
    try:
        result = run(case, model, key, url, progress=progress)
        return result
    finally:
        measure(model=model, report=result)


async def stream(case, model, key, url):
    # The worker owns its slot and directory even if the browser disconnects.
    scratch = tempfile.TemporaryDirectory(prefix="tp-events-")
    path = Path(scratch.name, "events")
    task = pool.submit(tracked, case, model, key, url, progress=str(path))
    seen = 0

    def release(_):
        slots.release()
        scratch.cleanup()

    try:
        yield '{"label":"Case validated"}\n'
        while not task.done():
            await asyncio.sleep(0.4)
            if path.exists():
                rows = path.read_text(encoding="utf-8").split("\n")[:-1]
                for row in rows[seen:]:
                    yield row + "\n"
                seen = len(rows)
        yield json.dumps({"report": sign(case, task.result())}) + "\n"
    except RunError as exc:
        yield json.dumps({"error": run_message(exc)}) + "\n"
    finally:
        task.add_done_callback(release)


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
    return {"service": "toolproof", "models": available()}


async def payload(request: Request):
    if request.headers.get("content-type", "").split(";")[0] != "application/json":
        raise HTTPException(415, "Send a JSON case")
    raw = bytearray()
    async for chunk in request.stream():
        raw.extend(chunk)
        if len(raw) > 20000:
            raise HTTPException(413, "Keep the case under 20 KB")
    try:
        return json.loads(raw)
    except (ValueError, RecursionError):
        raise HTTPException(400, "Malformed JSON")


@app.post("/api/generate")
async def build(request: Request):
    data = await payload(request)
    try:
        return generate(data)
    except ValidationError as exc:
        error = exc.errors(include_input=False)[0]
        raise HTTPException(422, " ".join(map(str, error["loc"])) + " " + error["msg"])
    except (ValueError, RecursionError) as exc:
        raise HTTPException(422, str(exc)[:180])


@app.post("/api/run")
async def evaluate(request: Request):
    try:
        data = await payload(request)
        model = data.pop("model", MODELS[0]) if isinstance(data, dict) else None
        case = Case.model_validate(data)
    except ValidationError as e:
        err = e.errors(include_input=False)[0]
        raise HTTPException(422, " ".join(map(str, err["loc"])) + " " + err["msg"])
    except (ValueError, RecursionError):
        raise HTTPException(400, "Malformed JSON")
    if model not in available():
        raise HTTPException(400, "Choose an available model")
    key, url = "anonymous", "https://ai-gateway.kilo.ai/api/v1"
    ip = request.headers.get("x-vercel-forwarded-for") or (
        request.client.host if request.client else "unknown"
    )
    if not admit(ip):
        raise HTTPException(429, "Retry in a minute.")
    capacity = await run_in_threadpool(measure, ip=ip)
    if capacity == 429:
        raise HTTPException(
            429,
            "Shared runner limit reached. Retry in a minute.",
            headers={"Retry-After": "60"},
        )
    if capacity != 204:
        raise HTTPException(503, "Cannot check shared runner capacity. Retry shortly.")
    if model == VERCEL_MODEL:
        if not await check_free():
            raise HTTPException(
                503, "Could not verify zero pricing. Choose a Kilo route."
            )
        key, url = os.environ["AI_GATEWAY_API_KEY"], VERCEL_URL
    if not slots.acquire(blocking=False):
        raise HTTPException(429, "Lab is busy. Retry in a minute.")
    if request.headers.get("accept") == "application/x-ndjson":
        return StreamingResponse(
            stream(case, model, key, url),
            media_type="application/x-ndjson",
            headers={"Cache-Control": "no-store"},
        )
    try:
        return sign(case, await run_in_threadpool(tracked, case, model, key, url))
    except RunError as exc:
        raise HTTPException(429 if "HTTP 429" in str(exc) else 502, run_message(exc))
    finally:
        slots.release()
