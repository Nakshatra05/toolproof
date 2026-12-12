"""Isolated evaluation of a trusted local OpenMinion declaration."""

import hashlib
import json
import os
from dataclasses import dataclass
from pathlib import Path

from engine.core import MODELS, Case, run, score
from engine.suites import Suite, convert


def agent_tools(agent):
    from openminion import Agent, __version__

    if __version__ != "0.1.26" or not isinstance(agent, Agent):
        raise ValueError("Expected an OpenMinion 0.1.26 Agent")
    if (
        agent.forced_tools
        or agent.handoffs
        or agent.output_type
        or agent.subagent_context
        or agent.delegated_memory_request
    ):
        raise ValueError(
            "Forced tools, structured output, delegation and handoffs are unsupported"
        )
    # 0.1.26 stores declarative metadata on tool family builders. Never call handlers.
    tools = [
        convert(
            {
                "name": d.name,
                "description": d.description,
                "parameters": d.args_model.model_json_schema(),
            }
        )
        for build in agent._tool_family_builders
        for d in build().tools
    ]
    if not tools or [t.name for t in tools] != agent.tools:
        raise ValueError(
            "Supply unique @tool functions. Registered names cannot be isolated."
        )
    return [t.model_dump() for t in tools]


@dataclass
class Evaluation:
    results: list

    def assert_passed(self):
        failed = [
            f"{i}: {r['report']['verdict']}"
            for i, r in enumerate(self.results, 1)
            if r["report"]["verdict"] != "pass"
        ]
        if not self.results or failed:
            raise AssertionError("Toolproof checks failed. " + ", ".join(failed))

    def save(self, path):
        Path(path).write_text(
            json.dumps(self.results, indent=2) + "\n", encoding="utf8"
        )


def evaluate(
    agent, suite, mode="isolated", *, allow_public=False, repeat=1, model=None
):
    """Run a routing replica with fresh sessions and inert handlers. Opt in to public inference."""
    if mode != "isolated" or type(repeat) != int or not 1 <= repeat <= 10:
        raise ValueError("Use isolated mode and 1 to 10 repeats")
    tools = agent_tools(agent)
    source = (
        json.loads(Path(suite).read_bytes())
        if isinstance(suite, (str, Path))
        else suite
    )

    def bind(item):
        if not isinstance(item, dict):
            raise ValueError("Supply a case or suite")
        if "tools" in item and item["tools"] != tools:
            raise ValueError(
                "Tool schema drift. Omit tools to bind the agent declarations or update the suite."
            )
        return {**item, "tools": tools}

    if isinstance(source, dict) and "cases" in source:
        if not isinstance(source["cases"], list) or any(
            not isinstance(e, dict) for e in source["cases"]
        ):
            raise ValueError("Malformed suite")
        rows = [{**e, "input": bind(e.get("input"))} for e in source["cases"]]
        cases = [e.input for e in Suite.model_validate({**source, "cases": rows}).cases]
    else:
        cases = [Case.model_validate(bind(source))]
    url = os.environ.get("TP_URL")
    selected = model or os.environ.get("TP_MODEL") or agent.model or MODELS[0]
    if not url and (not allow_public or selected not in MODELS):
        raise ValueError(
            "Set TP_URL for a trusted endpoint or pass allow_public=True with a supported public model"
        )
    key = os.getenv("TP_KEY", "anonymous") if url else "anonymous"
    instructions = agent.instructions or ""
    output = []
    for case in cases * repeat:
        report = run(
            case,
            selected,
            key,
            url or "https://ai-gateway.kilo.ai/api/v1",
            instructions=instructions,
        )
        report["instructions_sha256"] = hashlib.sha256(
            instructions.encode()
        ).hexdigest()
        output.append(dict(input=case.model_dump(), report=report))
    return Evaluation(output)


@dataclass
class Comparison:
    rows: list

    @property
    def regressions(self):
        return [r for r in self.rows if r["change"] == "regression"]

    def markdown(self):
        lines = [
            "## Toolproof · release comparison",
            "",
            f"{len(self.regressions)} regressions across {len(self.rows)} matched contracts.",
            "",
            "| Case | Expected | Baseline | Candidate | Change |",
            "|---|---|---:|---:|---|",
        ]
        for r in self.rows:
            lines.append(
                "| {id} | {target} | {before}/{n} | {after}/{n} | {change} |".format(
                    **r
                )
            )
        return "\n".join(lines) + "\n"


def compare(baseline, candidate):
    """Require the same contracts and sample counts. Detect a drop in passes per contract."""

    def index(items):
        if isinstance(items, Evaluation):
            items = items.results
        if isinstance(items, (str, Path)):
            items = json.loads(Path(items).read_bytes())
        if not isinstance(items, list) or not items:
            raise ValueError("Expected nonempty report arrays")
        groups = {}
        seen = set()
        for row in items:
            try:
                case = Case.model_validate(row["input"])
                report = row["report"]
                key = hashlib.sha256(
                    json.dumps(case.model_dump(), sort_keys=True).encode()
                ).hexdigest()
                rid = report["run"]
                if (
                    not isinstance(rid, str)
                    or not rid
                    or rid in seen
                    or not isinstance(report["calls"], list)
                    or not isinstance(report["denials"], list)
                    or score(case, report) != report["verdict"]
                ):
                    raise ValueError("Duplicate run or inconsistent verdict")
                seen.add(rid)
                counts = groups.setdefault(
                    key, [case.expected.name if case.expected else "No call", 0, 0]
                )
                counts[1] += int(report["verdict"] == "pass")
                counts[2] += 1
            except (KeyError, TypeError, AttributeError) as err:
                raise ValueError("Incomplete report") from err
        return groups

    old, new = index(baseline), index(candidate)
    if old.keys() != new.keys() or any(old[k][2] != new[k][2] for k in old):
        raise ValueError(
            "Contract set or repeat counts changed. Review and refresh the baseline."
        )
    return Comparison(
        [
            dict(
                id=k[:12],
                target=v[0],
                before=v[1],
                after=new[k][1],
                n=v[2],
                change="regression"
                if new[k][1] < v[1]
                else "improvement"
                if new[k][1] > v[1]
                else "stable",
            )
            for k, v in old.items()
        ]
    )
