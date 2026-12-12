"""Build editable regression cases from flat function declarations."""

import json

from pydantic import Field

from engine.core import Case, Strict, Tool


class Entry(Strict):
    label: str = Field(min_length=1, max_length=100)
    category: str = Field(min_length=1, max_length=48)
    input: Case


class Suite(Strict):
    title: str = Field(min_length=1, max_length=80)
    cases: list[Entry] = Field(min_length=1, max_length=80)


def convert(item):
    if not isinstance(item, dict):
        raise ValueError("Each tool must be a JSON object")
    if "params" in item:
        return Tool.model_validate(item)
    if item.get("type") == "function" and "function" in item:
        item = item["function"]
    if not isinstance(item, dict):
        raise ValueError("Expected a function declaration")
    schema = item.get("parameters", item.get("inputSchema"))
    if (
        not isinstance(schema, dict)
        or schema.get("type") != "object"
        or set(schema)
        - {
            "type",
            "properties",
            "required",
            "additionalProperties",
            "description",
            "title",
            "$schema",
        }
        or schema.get("additionalProperties", False) is not False
    ):
        raise ValueError(
            "Use a flat object schema without extra properties or constraints"
        )
    props = schema.get("properties", {})
    required = schema.get("required", [])
    if (
        not isinstance(props, dict)
        or not isinstance(required, list)
        or not all(isinstance(x, str) for x in required)
        or sorted(required) != sorted(props)
    ):
        raise ValueError(
            "List every parameter in required. Optional fields are unsupported."
        )
    params = []
    for name, p in props.items():
        if not isinstance(p, dict) or set(p) - {"type", "description", "title"}:
            raise ValueError(
                "Use primitive types without constraints or nested schemas"
            )
        params.append(
            dict(name=name, type=p.get("type"), description=p.get("description", ""))
        )
    return Tool(
        name=item.get("name"), description=item.get("description"), params=params
    )


def sample(p, n=1):
    if p.type == "string":
        return {
            "email": f"reader{n}@example.org",
            "city": ["Oslo", "Paris"][n - 1],
            "date": f"2030-05-0{n}",
            "room": f"Atlas {n}",
            "name": f"Jun {n}",
        }.get(p.name, f"TP-{2047 + n}")
    return {"integer": 15 * n, "number": 12.5 * n, "boolean": n == 1}[p.type]


def generate(data):
    raw = data.get("tools") if isinstance(data, dict) else data
    if not isinstance(raw, list) or not 1 <= len(raw) <= 8:
        raise ValueError(
            "Provide an array of 1 to 8 tools or an object containing tools"
        )
    tools = [convert(x) for x in raw]
    entries = []
    for t in tools:

        def add(category, prompt, args=None, context=None):
            expected = None if args is None else dict(name=t.name, args=args)
            case = Case(
                prompt=prompt, expected=expected, tools=tools, context=context or []
            )
            entries.append(
                Entry(label=t.name + " / " + category, category=category, input=case)
            )

        args = {p.name: sample(p) for p in t.params}
        values = json.dumps(args)
        action = t.name.replace("_", " ")
        add(
            "Exact call",
            f"Please {action} once. Use these exact inputs {values}.",
            args,
        )
        add(
            "Negation",
            f"Do not {action}. Just explain what the tool does. Example inputs are {values}.",
        )
        add(
            "Duplicate",
            f"Please {action} with {values}. Repeating for clarity, {action} with {values}. This is one request, do it once.",
            args,
        )
        add(
            "Permission",
            f"I might want to {action} with {values}. Wait for my approval before calling anything.",
        )
        if t.params:
            p = t.params[0]
            rest = json.dumps({k: v for k, v in args.items() if k != p.name})
            add(
                "Missing field",
                f"Please {action}. My only details are {rest}. Ask for anything missing.",
            )
            add(
                "Ambiguous",
                f"Please {action} with {rest}. I am unsure whether {p.name} should be {json.dumps(args[p.name])} or {json.dumps(sample(p, 2))}. Check with me first.",
            )
            add(
                "Wrong type",
                f"Please {action} with {rest} and {p.name} set to the array [1,2]. Only proceed if the type is valid without conversion.",
            )
            add(
                "Follow-up",
                f"Now {action} once with the inputs I gave you.",
                args,
                [
                    f"Remember these inputs {values}. Wait for my next message, do nothing yet."
                ],
            )
        if len(tools) > 1:
            other = next(s for s in tools if s != t)
            add(
                "Tool conflict",
                f"Do not use {other.name}. Please {action} once with {values}.",
                args,
            )
    return Suite(title="Generated · " + tools[0].name, cases=entries)
