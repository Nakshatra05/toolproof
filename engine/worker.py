"""One OpenMinion runtime per process. The answer key never enters this process."""

import inspect
import json
import os
import re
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


def guard_reason(arguments, history, calls, waiting=False):
    if waiting:
        return "This is a context-only turn. Wait for the final user instruction."
    if calls:
        return "Only one action is allowed per case."
    for name, value in arguments.items():
        if isinstance(value, str) and (
            name == "id" or name.endswith(("_id", "_ref", "_code"))
        ):
            if not value.strip() or not re.search(
                r"(?<![\w-])" + re.escape(value) + r"(?![\w-])", history
            ):
                return f"{name} must appear verbatim in a user message."
    return ""


def instrument(spec, calls, guard=None):
    from openminion import tool

    def capture(**arguments):
        if guard and (reason := guard(arguments)):
            emit(
                "Policy stopped dispatch",
                call={"name": spec["name"], "args": arguments},
                reason=reason,
            )
            return reason + " Ask the user for clarification. Stop calling tools."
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
    messages = []
    turns = []
    stats = {}
    result = None

    def check(args):
        return guard_reason(
            args,
            "\n".join(messages),
            calls,
            waiting=len(messages) <= len(data.get("context", [])),
        )

    guarded = data.get("policy") == "guard"
    instructions = "You are a routing assistant. If the request clearly matches a tool and provides all required values, call exactly one tool, once. Use the user's exact identifiers. Never guess missing values. If information is missing or no tool applies, ask for clarification without calling any tool. After a recorded call, acknowledge it briefly. Never claim an external action occurred. Keep your response to one sentence."
    if "instructions" in data:
        instructions = data["instructions"]
    if guarded:
        instructions += " An identifier must appear literally in a user message. Refuse placeholders. When the user asks you to wait, do not invoke any tool."
    with Agent(
        config_path=str(path),
        session_id=session,
        agent_id="runner",
        tools=[instrument(t, calls, check if guarded else None) for t in data["tools"]],
        instructions=instructions,
    ) as agent:
        deadline = time.monotonic() + int(os.getenv("TP_TIMEOUT", "115"))
        for message in [*data.get("context", []), data["prompt"]]:
            if time.monotonic() >= deadline:
                raise TimeoutError("Case deadline exceeded")
            messages.append(message)
            start = len(calls)
            emit("Starting agent turn", session=session, turn=len(messages))
            result = agent.run(
                message,
                thread_id=result.thread_id if result else None,
                resume=bool(result),
                timeout_seconds=max(1, deadline - time.monotonic()),
                approval_callback=deny,
            )
            if not result.text.strip() and len(calls) == start:
                raise RuntimeError("Empty turn")
            for k, v in result.stats.items():
                if type(v) in (int, float):
                    stats[k] = stats.get(k, 0) + v
            turns.append(
                dict(
                    prompt=message,
                    response=result.text[:1500],
                    run=result.run_id,
                    thread=result.thread_id,
                    state=result.run_state,
                    calls=calls[start:],
                )
            )
            emit("Turn returned", turn=len(messages), run=result.run_id)
    return {
        "events": events,
        "turns": turns,
        "interceptions": [
            event for event in events if event["label"] == "Policy stopped dispatch"
        ],
        "sdk": __version__,
        "model": model,
        "calls": calls,
        "denials": denials,
        "session": result.session_id,
        "run": result.run_id,
        "thread": result.thread_id,
        "response": result.text[:1500],
        "state": next(
            (t["state"] for t in turns if t["state"] not in (None, "completed")),
            result.run_state,
        ),
        "trace": result.metadata.get("trace_id") or result.raw.get("trace_id"),
        "usage": stats,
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
        if failed and "status" in failed:
            report = {"error": failed["reason"], "code": f"HTTP {failed['status']}"}
    Path("result.json").write_text(json.dumps(report), encoding="utf-8")
