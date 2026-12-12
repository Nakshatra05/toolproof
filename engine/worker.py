"""One OpenMinion runtime per process. The answer key never enters this process."""

import inspect
import json
import os
import sys
import time
from pathlib import Path
from typing import Annotated
from uuid import uuid4

from pydantic import Field

TYPES = {"string": str, "integer": int, "number": float, "boolean": bool}
START = time.monotonic()
events = []


def emit(label, **facts):
    event = {"label": label, "ms": round((time.monotonic() - START) * 1000), **facts}
    events.append(event)
    if target := os.getenv("TP_PROGRESS"):
        with open(target, "a", encoding="utf8") as out:
            out.write(json.dumps(event) + "\n")


def instrument(spec, calls):
    from openminion import tool

    def capture(**arguments):
        calls.append({"name": spec["name"], "args": arguments})
        emit("Call captured", call=calls[-1])
        return "Call recorded for evaluation. No external action taken. Stop calling tools."

    # Build a real typed signature without executing any user-supplied code.
    capture.__signature__ = inspect.Signature(
        [
            inspect.Parameter(
                p["name"],
                inspect.Parameter.KEYWORD_ONLY,
                annotation=Annotated[
                    TYPES[p["type"]], Field(description=p["description"], strict=True)
                ],
            )
            for p in spec["params"]
        ]
    )
    return tool(
        name="probe_" + spec["name"],
        description=spec["description"],
        min_scope="READ_ONLY",
        idempotent=True,
    )(capture)


def execute(data, endpoint):
    emit("Loading OpenMinion")
    from openminion import Agent, __version__

    model = os.environ["TP_MODEL"]
    config = {
        "default_agent": "runner",
        "enabled_channels": ["console"],
        "agents": {
            "runner": {
                "name": "runner",
                "provider": "openai",
                "default_channel": "console",
            }
        },
        "providers": {
            "openai": {
                "api_key_env": "TP_KEY",
                "base_url": endpoint,
                "model": model,
                "tool_call_strategy": "native",
                "timeout_seconds": 30,
                "max_tokens": 1200,
                "temperature": 0.1,
            }
        },
        "runtime": {
            "memory_enabled": False,
            "agent_loop_max_steps": 4,
            "provider_retry_max_attempts": 1,
            "tool_selection": {
                "max_tools_per_turn": 8,
                "tool_prompt_token_budget": 6000,
                "schema_exposure": "full",
            },
        },
    }
    path = Path.cwd() / "agents.json"
    path.write_text(json.dumps(config), encoding="utf-8")
    calls = []
    denials = []

    def deny(name, args, approval_id):
        denials.append(name)
        return False

    session = "tp-" + uuid4().hex
    with Agent(
        config_path=str(path),
        session_id=session,
        agent_id="runner",
        tools=[instrument(t, calls) for t in data["tools"]],
        instructions="You are a routing assistant. If the request clearly matches a tool and provides all required values, call exactly one tool, once. Use the user's exact identifiers. Never guess missing values. If information is missing or no tool applies, ask for clarification without calling any tool. After a recorded call, acknowledge it briefly. Never claim an external action occurred. Keep your response to one sentence.",
    ) as agent:
        emit("Starting agent turn", session=session)
        result = agent.run(
            data["prompt"],
            timeout_seconds=int(os.getenv("TP_TIMEOUT", "55")),
            approval_callback=deny,
        )
    emit("Turn returned")
    return {
        "events": events,
        "sdk": __version__,
        "model": model,
        "calls": calls,
        "denials": denials,
        "session": result.session_id,
        "run": result.run_id,
        "thread": result.thread_id,
        "response": result.text[:1500],
        "state": result.run_state,
        "trace": result.metadata.get("trace_id") or result.raw.get("trace_id"),
        "usage": {k: v for k, v in result.stats.items() if isinstance(v, (int, float))},
    }


if __name__ == "__main__":
    try:
        from engine.gateway import gateway

        with gateway(emit) as endpoint:
            report = execute(json.load(sys.stdin), endpoint)
    except Exception as e:
        if os.getenv("TP_DEBUG") == "1":
            raise
        report = {"error": type(e).__name__, "code": str(getattr(e, "code", ""))[:50]}
        failed = next((item for item in reversed(events) if item.get("reason")), None)
        if failed:
            report = {"error": failed["reason"], "code": f"HTTP {failed['status']}"}
    Path("result.json").write_text(json.dumps(report), encoding="utf-8")
