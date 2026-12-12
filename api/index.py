"""Small HTTP surface. Only server-selected providers can receive credentials."""

import asyncio
import json
import tempfile
from collections import defaultdict, deque
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from threading import BoundedSemaphore, Lock
from time import monotonic

from fastapi import FastAPI, HTTPException, Request
from fastapi.concurrency import run_in_threadpool
from fastapi.responses import StreamingResponse
from pydantic import ValidationError

from engine.core import MODELS, Case, RunError, run

app = FastAPI(docs_url=None, redoc_url=None, openapi_url=None)
lock = Lock()
slots = BoundedSemaphore(3)
requests = defaultdict(deque)
pool = ThreadPoolExecutor(max_workers=3)


async def stream(case, model, key):
    # The worker owns its slot and directory even if the browser disconnects.
    scratch = tempfile.TemporaryDirectory(prefix="tp-events-")
    path = Path(scratch.name, "events")
    task = pool.submit(run, case, model, key, progress=str(path))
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
        yield json.dumps({"report": task.result()}) + "\n"
    except RunError as exc:
        yield (
            json.dumps({"error": f"{exc}. Try the other model or retry shortly."})
            + "\n"
        )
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
    key = "anonymous"  # Kilo free routes only. No visitor credentials.
    ip = request.headers.get("x-vercel-forwarded-for") or (
        request.client.host if request.client else "unknown"
    )
    if not admit(ip) or not slots.acquire(blocking=False):
        raise HTTPException(429, "Lab is busy. Retry in a minute.")
    if request.headers.get("accept") == "application/x-ndjson":
        return StreamingResponse(
            stream(case, model, key),
            media_type="application/x-ndjson",
            headers={"Cache-Control": "no-store"},
        )
    try:
        return await run_in_threadpool(run, case, model, key)
    except RunError as exc:
        raise HTTPException(502, f"{exc}. Try the other model or retry in a minute.")
    finally:
        slots.release()
