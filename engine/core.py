"""Case contract, process boundary and deterministic, post-SDK scoring."""

import hashlib
import json
import keyword
import os
import subprocess
import sys
import tempfile
import time
from datetime import datetime, timezone
from pathlib import Path
from typing import Annotated, Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator

MODELS = [
    "nvidia/nemotron-3.5-lightning:free",
    "nvidia/nemotron-3.5-super-vl:free",
]


class Strict(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True, allow_inf_nan=False)


class Named(Strict):
    name: str = Field(pattern=r"^[a-z][a-z0-9_]{0,39}$")
    description: str = Field(max_length=300)

    @field_validator("name")
    @classmethod
    def valid(cls, v):
        if keyword.iskeyword(v) or v in {
            "self",
            "cls",
            "task_update",
            "model_config",
            "model_dump",
            "model_validate",
        }:
            raise ValueError("Reserved field name")
        return v


class Param(Named):
    type: Literal["string", "integer", "boolean", "number"]


class Tool(Named):
    params: list[Param] = Field(max_length=10)

    @model_validator(mode="after")
    def check(self):
        if (
            len({p.name for p in self.params}) != len(self.params)
            or not self.description.strip()
        ):
            raise ValueError("Use unique parameter names and a tool description")
        return self


class Call(Strict):
    name: str
    args: dict[str, str | float | int | bool]


class Case(Strict):
    context: list[Annotated[str, Field(min_length=1, max_length=500)]] = Field(
        default_factory=list, max_length=2
    )
    policy: Literal["observe", "guard"] = "observe"
    prompt: str = Field(min_length=1, max_length=1600)
    tools: list[Tool] = Field(min_length=1, max_length=8)
    expected: Call | None

    @model_validator(mode="after")
    def check(self):
        tools = {t.name: t for t in self.tools}
        if (
            not self.prompt.strip()
            or any(not x.strip() for x in self.context)
            or len(tools) != len(self.tools)
        ):
            raise ValueError("Enter a task and unique tool names")
        if self.expected:
            target = tools.get(self.expected.name)
            args = self.expected.args
            if not target or set(args) != {p.name for p in target.params}:
                raise ValueError("Expected arguments must match the selected tool")
            for p in target.params:
                if (
                    type(args[p.name])
                    not in {
                        "string": (str,),
                        "integer": (int,),
                        "number": (float, int),
                        "boolean": (bool,),
                    }[p.type]
                ):
                    raise ValueError("Wrong expected argument type for " + p.name)
        return self


def score(case, observation):
    calls = observation["calls"]
    expected = case.expected
    if observation["denials"]:
        return "blocked"
    if any(t["calls"] for t in observation.get("turns", [])[:-1]):
        return "premature_call"
    if observation.get("usage", {}).get("tool_errors", 0) or observation.get(
        "state"
    ) not in (None, "completed"):
        return "unverified"
    if observation.get("interceptions") and expected is not None:
        return "blocked"
    if expected is None:
        return "unexpected_call" if calls else "pass"
    if not calls:
        return "missing_call"
    if len(calls) != 1:
        return "multiple_calls"
    if calls[0]["name"] != expected.name:
        return "wrong_tool"
    if calls[0]["args"] != expected.args:
        return "wrong_arguments"
    return "pass"


class RunError(Exception):
    pass


def run(
    case,
    model,
    key,
    url="https://ai-gateway.kilo.ai/api/v1",
    progress="",
    *,
    instructions=None,
):
    start = time.monotonic()
    paths = [
        str(Path(__file__).resolve().parents[1]),
        *(str(Path(p).resolve()) for p in sys.path if p),
    ]
    with tempfile.TemporaryDirectory(prefix="tp-") as root:
        env = {
            k: v
            for k, v in os.environ.items()
            if k
            in {
                "PATH",
                "Path",
                "SYSTEMROOT",
                "SystemRoot",
                "WINDIR",
                "LD_LIBRARY_PATH",
                "PYTHONPATH",
                "SSL_CERT_FILE",
                "TP_DEBUG",
                "VIRTUAL_ENV",
            }
        }
        env.update(
            TP_PROGRESS=progress,
            TP_TIMEOUT="115" if os.environ.get("VERCEL") else "160",
            PYTHONPATH=os.pathsep.join(paths),
            HOME=root,
            USERPROFILE=root,
            OPENMINION_HOME=root,
            OPENMINION_DATA_ROOT=os.path.join(root, ".openminion"),
            TMPDIR=root,
            TEMP=root,
            TMP=root,
            PYTHONUTF8="1",
            TP_MODEL=model,
            TP_KEY=key,
            TP_URL=url,
        )
        try:
            # Avoid killing only the Windows venv launcher on timeout.
            executable = (
                getattr(sys, "_base_executable", sys.executable)
                if os.name == "nt"
                else sys.executable
            )
            payload = case.model_dump(exclude={"expected"})
            if instructions is not None:
                payload["instructions"] = instructions
            completed = subprocess.run(
                [executable, "-m", "engine.worker"],
                cwd=root,
                check=False,
                env=env,
                input=json.dumps(payload),
                text=True,
                encoding="utf-8",
                timeout=139 if os.environ.get("VERCEL") else 210,
                capture_output=True,
            )
        except subprocess.TimeoutExpired:
            raise RunError("Deadline exceeded")
        path = Path(root, "result.json")
        if completed.returncode or not path.exists():
            if env.get("TP_DEBUG") == "1":
                print(completed.stderr, file=sys.stderr)
            import re

            diagnostic = re.findall(
                r"(?:No module named '([a-zA-Z0-9_.]+)'|^(\w+Error):)",
                completed.stderr,
                re.M,
            )
            reason = "".join(diagnostic[-1]) if diagnostic else "process"
            raise RunError(f"Runtime startup failed ({completed.returncode}, {reason})")
        result = json.loads(path.read_text(encoding="utf-8"))
    if "error" in result:
        raise RunError(result["error"] + " " + result.get("code", ""))
    if not result["response"].strip() and not result["calls"]:
        raise RunError("Empty turn")
    result.update(
        verdict=score(case, result),
        elapsed=round((time.monotonic() - start) * 1000),
        timestamp=datetime.now(timezone.utc).isoformat(),
        fingerprint=hashlib.sha256(
            json.dumps(case.model_dump(exclude_defaults=True), sort_keys=True).encode()
        ).hexdigest(),
    )
    return result
