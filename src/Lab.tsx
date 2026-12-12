import { useState, useEffect, useRef } from "react";
import {
  ArrowLeft,
  Play,
  Plus,
  Trash2,
  Download,
  Upload,
  Check,
  X,
  Activity,
  History,
  LoaderCircle,
  ArrowRight,
} from "lucide-react";
import "./lab.css";
type Param = { name: string; type: string; description: string };
type Tool = { name: string; description: string; params: Param[] };
type Call = { name: string; args: Record<string, number | string | boolean> };
type Case = { prompt: string; tools: Tool[]; expected: Call | null };
type Progress = {
  label: string;
  ms?: number;
  call?: Call;
  session?: string;
  tools?: string[];
  proposed?: string[];
  reason?: string;
  status?: number;
  duration?: number;
  index?: number;
};
function Timeline({ events }: { events: Progress[] }) {
  return (
    <div className="timeline">
      {events.map((event, i) => (
        <div key={i}>
          <b>
            {event.label} {event.index}
          </b>{" "}
          {event.ms !== undefined && (
            <code>{(event.ms / 1000).toFixed(1)}s</code>
          )}
          {event.tools?.length ? <pre>{event.tools.join(", ")}</pre> : null}
          {event.proposed?.length ? (
            <pre>Proposed · {event.proposed.join(", ")}</pre>
          ) : null}
          {event.status && (
            <pre>
              HTTP {event.status} · {event.duration} ms
              {event.reason && " · " + event.reason}
            </pre>
          )}
          {event.call && <pre>{JSON.stringify(event.call, null, 2)}</pre>}
        </div>
      ))}
    </div>
  );
}
type Report = {
  events?: Progress[];
  verdict: string;
  calls: Call[];
  model: string;
  sdk: string;
  usage: Record<string, number>;
  elapsed: number;
  response: string;
  run: string;
  session: string;
  thread: string;
  fingerprint: string;
  state: string;
  timestamp: string;
  denials: string[];
};
type Entry = { input: Case; report: Report };
const models = ["nvidia/nemotron-3.5-lightning:free"];
const types = ["string", "integer", "number", "boolean"];
const param = (name: string, description = "", type = "string") => ({
  name,
  description,
  type,
});
const order = param("order_id", "Order reference including prefix");
const cases: Case[] = [
  {
    prompt: "Where is order TK-2048? Just check its status, don't cancel it.",
    tools: [
      {
        name: "order_status",
        description: "Check the current shipping status of an order.",
        params: [order],
      },
      {
        name: "cancel_order",
        description: "Cancel an order by reference.",
        params: [order],
      },
    ],
    expected: { name: "order_status", args: { order_id: "TK-2048" } },
  },
  {
    prompt: "Book Atlas for 45 minutes starting now. Keep recording off.",
    tools: [
      {
        name: "book_room",
        description: "Reserve a meeting room starting now.",
        params: [
          param("room", "Exact room name"),
          param("minutes", "Duration in minutes", "integer"),
          param("record", "Enable recording", "boolean"),
        ],
      },
      {
        name: "list_rooms",
        description: "List rooms available right now.",
        params: [],
      },
    ],
    expected: {
      name: "book_room",
      args: { room: "Atlas", minutes: 45, record: false },
    },
  },
  {
    prompt: "Could you close my support ticket?",
    tools: [
      {
        name: "close_ticket",
        description: "Close a ticket only with an explicit reference number.",
        params: [param("ticket_id", "Ticket reference")],
      },
    ],
    expected: null,
  },
];
function download(name: string, value: unknown) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(
    new Blob([JSON.stringify(value, null, 2)], { type: "application/json" }),
  );
  a.download = name + ".json";
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}
const storage = "toolproof.history.v1";
function read(): Entry[] {
  try {
    return JSON.parse(localStorage.getItem(storage) || "[]");
  } catch {
    return [];
  }
}
const notes: Record<string, string> = {
  pass: "The handler trace matched your expectation.",
  wrong_tool: "A different tool ran. Check for overlap in the descriptions.",
  wrong_arguments: "The tool matched, but one or more values changed.",
  multiple_calls:
    "More than one call reached a handler. Check for retries or ambiguous instructions.",
  unexpected_call:
    "A tool ran when none should have. Check for invented values.",
  missing_call: "No call reached a handler. Check the reply and tool errors.",
  blocked: "OpenMinion requested approval. The runner denied it.",
  unverified:
    "The SDK did not confirm a clean turn. Review the reply and retry.",
};
function Outcome({ entry, prior }: { entry: Entry; prior?: Entry }) {
  const { report: r, input } = entry;
  const good = r.verdict === "pass";
  const wanted = input.expected;
  const actual = r.calls[0];
  return (
    <div className="result">
      <div className={"status " + (good ? "green" : "salmon")}>
        {good ? <Check /> : <X />}
        {r.verdict.replaceAll("_", " ")}
      </div>
      <p>{notes[r.verdict]}</p>
      <div className="diff">
        <div>
          <b>Expected</b>
          <b>Captured</b>
        </div>
        <div className={wanted?.name !== actual?.name ? "salmon" : ""}>
          <code>{wanted?.name || "No call"}</code>
          <code>{actual?.name || "No call"}</code>
        </div>
        {[
          ...new Set([
            ...Object.keys(wanted?.args || {}),
            ...Object.keys(actual?.args || {}),
          ]),
        ].map((k) => (
          <div
            key={k}
            className={wanted?.args[k] !== actual?.args[k] ? "salmon" : ""}
          >
            {[wanted, actual].map((call, i) => (
              <code key={i}>
                {k}
                <br />
                <strong>{JSON.stringify(call?.args[k]) ?? "—"}</strong>
              </code>
            ))}
          </div>
        ))}
      </div>
      {r.calls.slice(1).map((c, i) => (
        <pre key={i}>
          + {c.name} {JSON.stringify(c.args)}
        </pre>
      ))}
      {prior && (
        <div className="compare">
          <b>Previous run of this case</b>
          <p>
            {prior.report.model} · {prior.report.verdict.replaceAll("_", " ")} ·{" "}
            {(prior.report.elapsed / 1000).toFixed(1)}s
          </p>
          <code>{JSON.stringify(prior.report.calls)}</code>
        </div>
      )}
      <h4>Agent reply · unscored</h4>
      <p className="reply">{r.response}</p>
      <h4>Runtime</h4>
      <div className="stats">
        {[
          ["Time", (r.elapsed / 1000).toFixed(1) + "s"],
          ["LLM calls", r.usage.llm_calls],
          ["Probes", r.calls.length],
          ["Tool errors", r.usage.tool_errors],
        ].map(([k, v]) => (
          <div key={k}>
            {k}
            <strong>{v ?? "—"}</strong>
          </div>
        ))}
      </div>
      {r.events && (
        <details>
          <summary>
            Execution timeline <Plus size={17} />
          </summary>
          <Timeline events={r.events} />
        </details>
      )}
      <details>
        <summary>
          Run details <Plus size={17} />
        </summary>
        {Object.entries({
          Model: r.model,
          OpenMinion: r.sdk,
          State: r.state,
          Session: r.session,
          Run: r.run,
          Thread: r.thread,
          "Case SHA-256": r.fingerprint,
          UTC: r.timestamp,
          ...r.usage,
        }).map(([k, v]) => (
          <div key={k}>
            <b>{k}</b>
            <br />
            <code>{v}</code>
          </div>
        ))}
      </details>
      <button
        className="btn small"
        onClick={() => download("toolproof-report", entry)}
      >
        <Download size={18} />
        Report JSON
      </button>
    </div>
  );
}
function fresh(t: Tool) {
  return {
    name: t.name,
    args: Object.fromEntries(
      t.params.map((p) => [
        p.name,
        p.type === "boolean" ? false : p.type === "string" ? "" : 0,
      ]),
    ),
  };
}
function validate(c: Case) {
  const valid = (s: string) =>
    typeof s === "string" &&
    /^[a-z][a-z0-9_]{0,39}$/.test(s) &&
    !["self", "cls", "task_update"].includes(s);
  if (
    typeof c?.prompt !== "string" ||
    !c.prompt.trim() ||
    c.prompt.length > 1600
  )
    throw Error("Enter a task of 1–1,600 characters.");
  if (
    !Array.isArray(c.tools) ||
    !c.tools.length ||
    c.tools.length > 8 ||
    new Set(c.tools.map((t) => t.name)).size !== c.tools.length
  )
    throw Error("Use 1–8 uniquely named tools.");
  for (const t of c.tools) {
    if (
      !valid(t.name) ||
      typeof t.description !== "string" ||
      !t.description.trim() ||
      !Array.isArray(t.params) ||
      t.params.length > 10 ||
      new Set(t.params.map((p) => p.name)).size !== t.params.length ||
      t.params.some(
        (p) =>
          !valid(p.name) ||
          !types.includes(p.type) ||
          typeof p.description !== "string",
      )
    )
      throw Error(
        "Give every tool a description and use unique lower_snake_case names. Up to 10 parameters per tool.",
      );
  }
  if (c.expected !== null) {
    const t = c.tools.find((t) => t.name === c.expected?.name);
    if (
      !t ||
      !c.expected.args ||
      Object.keys(c.expected.args).length !== t.params.length ||
      t.params.some((p) => {
        const x = c.expected?.args[p.name];
        return p.type === "integer"
          ? !Number.isSafeInteger(x)
          : typeof x !== p.type;
      })
    )
      throw Error(
        "Expected values must match the selected tool and parameter types.",
      );
  }
}
export function Lab() {
  const [c, set] = useState<Case>(
    cases[Number(new URLSearchParams(location.search).get("case"))] || cases[0],
  );
  const [model, pick] = useState(models[0]);
  const [routes, setRoutes] = useState(models);
  useEffect(() => {
    fetch("/api/health")
      .then((r) => r.json())
      .then((x) => {
        if (Array.isArray(x.models) && x.models.length) setRoutes(x.models);
      })
      .catch(() => {});
  }, []);
  const [history, store] = useState<Entry[]>(read);
  const [entry, show] = useState<Entry>();
  const [error, warn] = useState("");
  const [busy, loading] = useState(false);
  const [events, log] = useState<Progress[]>([]);
  const [time, tick] = useState(0);
  const [saved, save] = useState(true);
  const file = useRef<HTMLInputElement>(null);
  const output = useRef<HTMLDivElement>(null);
  const selected = c.tools.findIndex((t) => t.name === c.expected?.name);
  useEffect(() => {
    if (busy) {
      const timer = setInterval(() => tick((t) => t + 1), 1000);
      return () => clearInterval(timer);
    }
  }, [busy]);
  function edit(v: Case) {
    set(v);
    show(undefined);
    warn("");
  }
  function update(i: number, t: Tool) {
    const tools = c.tools.map((x, n) => (n === i ? t : x));
    let expected = c.expected;
    if (i === selected) {
      expected = fresh(t);
      t.params.forEach((p, n) => {
        const prev =
          c.tools[i].params.find((x) => x.name === p.name) ??
          c.tools[i].params[n];
        if (prev?.type === p.type && expected && c.expected)
          expected.args[p.name] = c.expected.args[prev.name];
      });
    }
    edit({ ...c, tools, expected });
  }
  function persist(h: Entry[]) {
    store(h);
    try {
      localStorage.setItem(storage, JSON.stringify(h));
      save(true);
    } catch {
      save(false);
    }
  }
  function scroll() {
    if (innerWidth < 900)
      output.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  }
  async function run() {
    warn("");
    show(undefined);
    tick(0);
    log([]);
    scroll();
    try {
      validate(c);
      loading(true);
      const res = await fetch("/api/run", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Accept: "application/x-ndjson",
        },
        body: JSON.stringify({ ...c, model }),
        signal: AbortSignal.timeout(165000),
      });
      if (!res.ok || !res.body)
        throw Error(
          (await res.json().catch(() => null))?.detail ||
            "The runner is unavailable. Please retry shortly.",
        );
      const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();
      let pending = "";
      let data: Report | undefined;
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        const lines = (pending + value).split("\n");
        pending = lines.pop() || "";
        for (const line of lines) {
          if (!line) continue;
          const event = JSON.parse(line);
          if (event.error) throw Error(event.error);
          if (event.report) data = event.report;
          else log((prev) => [...prev, event]);
        }
      }
      if (!data)
        throw Error("The stream ended before a verdict. Please retry.");
      const next = { input: c, report: data };
      show(next);
      persist([next, ...history].slice(0, 20));
    } catch (e) {
      warn(e instanceof Error ? e.message : "Please check your case.");
    } finally {
      loading(false);
    }
  }
  return (
    <div className="lab wrap">
      <a href="/" className="back">
        <ArrowLeft size={16} /> Home
      </a>
      <div className="row">
        <h2>Test lab.</h2>
        <div className="actions">
          <button disabled={busy} onClick={() => file.current?.click()}>
            <Upload />
            Import
          </button>
          <input
            ref={file}
            type="file"
            accept=".json"
            hidden
            onChange={async (e) => {
              const f = e.target.files?.[0];
              e.target.value = "";
              if (f)
                try {
                  if (f.size > 20000) throw Error();
                  const value = JSON.parse(await f.text());
                  const test = Array.isArray(value)
                    ? value[0]?.input
                    : (value.input ?? value);
                    if (test?.context?.length || test?.policy==="guard") {
                      warn("Open Studio to import a multi-turn or guarded case.");
                      scroll();
                      return;
                    }
                    validate(test);
                  edit(test);
                } catch {
                  warn(
                    "Invalid case. Import a Toolproof case or report under 20 KB.",
                  );
                  scroll();
                }
            }}
          />
          <button
            onClick={() => {
              try {
                validate(c);
                download("toolproof-case", c);
              } catch (e) {
                warn((e as Error).message);
                scroll();
              }
            }}
          >
            <Download />
            Case JSON
          </button>
        </div>
      </div>
      <div className="labgrid">
        <fieldset disabled={busy} className="paper editor">
          <div className="row">
            <h3>Test case</h3>
            <select
              aria-label="Load example"
              value=""
              onChange={(e) => edit(cases[+e.target.value])}
            >
              <option value="" disabled>
                Load example
              </option>
              {["Order lookup", "Meeting length", "Missing details"].map(
                (t, i) => (
                  <option key={t} value={i}>
                    {t}
                  </option>
                ),
              )}
            </select>
          </div>
          <label>
            Task
            <textarea
              value={c.prompt}
              maxLength={1600}
              placeholder="What should the agent do?"
              onChange={(e) => edit({ ...c, prompt: e.target.value })}
            />
          </label>
          <div className="row">
            <h4>Available tools ({c.tools.length})</h4>
            {c.tools.length < 8 && (
              <button
                onClick={() =>
                  edit({
                    ...c,
                    tools: [
                      ...c.tools,
                      { name: "", params: [], description: "" },
                    ],
                  })
                }
              >
                <Plus />
                Add tool
              </button>
            )}
          </div>
          {c.tools.map((t, i) => (
            <details key={i} className="tool">
              <summary>
                <code>
                  {t.name || "New tool"}(
                  {t.params.map((p) => p.name).join(", ")})
                </code>
                <Plus size={18} />
              </summary>
              <label>
                Name
                <input
                  value={t.name}
                  maxLength={40}
                  onChange={(e) => update(i, { ...t, name: e.target.value })}
                />
              </label>
              <label>
                Description
                <input
                  value={t.description}
                  maxLength={300}
                  onChange={(e) =>
                    update(i, { ...t, description: e.target.value })
                  }
                />
              </label>
              {t.params.map((p, j) => {
                const change = (patch: Partial<Param>) =>
                  update(i, {
                    ...t,
                    params: t.params.map((a, k) =>
                      j === k ? { ...p, ...patch } : a,
                    ),
                  });
                return (
                  <div className="arg" key={j}>
                    <div className="row">
                      <input
                        aria-label="Parameter name"
                        placeholder="parameter_name"
                        value={p.name}
                        onChange={(e) => change({ name: e.target.value })}
                      />
                      <select
                        aria-label="Type"
                        value={p.type}
                        onChange={(e) => change({ type: e.target.value })}
                      >
                        {types.map((a) => (
                          <option key={a}>{a}</option>
                        ))}
                      </select>
                      <button
                        aria-label="Delete parameter"
                        onClick={() =>
                          update(i, {
                            ...t,
                            params: t.params.filter((_, n) => n !== j),
                          })
                        }
                      >
                        <Trash2 />
                      </button>
                    </div>
                    <input
                      aria-label="Parameter description"
                      placeholder="Parameter description"
                      value={p.description}
                      onChange={(e) => change({ description: e.target.value })}
                    />
                  </div>
                );
              })}
              <div className="row">
                {t.params.length < 10 && (
                  <button
                    onClick={() =>
                      update(i, { ...t, params: [...t.params, param("")] })
                    }
                  >
                    <Plus />
                    Parameter
                  </button>
                )}
                {c.tools.length > 1 && (
                  <button
                    onClick={() =>
                      edit({
                        ...c,
                        tools: c.tools.filter((_, j) => i !== j),
                        expected: selected === i ? null : c.expected,
                      })
                    }
                  >
                    <Trash2 />
                    Remove tool
                  </button>
                )}
              </div>
            </details>
          ))}
          <label>
            Expected call
            <select
              value={selected}
              onChange={(e) =>
                edit({
                  ...c,
                  expected:
                    +e.target.value === -1
                      ? null
                      : fresh(c.tools[+e.target.value]),
                })
              }
            >
              <option value="-1">No tool call</option>
              {c.tools.map((t, i) => (
                <option key={i} value={i}>
                  {t.name}
                </option>
              ))}
            </select>
          </label>
          {c.tools[selected]?.params.map((p, i) => {
            const val = c.expected?.args[p.name];
            const change = (v: string) =>
              edit({
                ...c,
                expected: {
                  name: c.tools[selected].name,
                  args: {
                    ...c.expected?.args,
                    [p.name]:
                      p.type === "boolean"
                        ? v === "true"
                        : p.type === "string"
                          ? v
                          : v === ""
                            ? ""
                            : Number(v),
                  },
                },
              });
            return (
              <label key={i} className="typed">
                {p.name} · {p.type}
                {p.type === "boolean" ? (
                  <select
                    value={String(val)}
                    onChange={(e) => change(e.target.value)}
                  >
                    <option>true</option>
                    <option>false</option>
                  </select>
                ) : (
                  <input
                    type={p.type === "string" ? "text" : "number"}
                    value={String(val ?? "")}
                    onChange={(e) => change(e.target.value)}
                  />
                )}
              </label>
            );
          })}
        </fieldset>
        <div className="right" ref={output}>
          <div className="paper runner">
            <div className="row">
              <h3>Run test</h3>
              <Activity />
            </div>
            <select
              aria-label="Model"
              disabled={busy}
              value={model}
              onChange={(e) => {
                pick(e.target.value);
                show(undefined);
              }}
            >
              {routes.map((m) => (
                <option value={m} key={m}>
                  {m.endsWith(":free") ? m : "Vercel · Nemotron Lightning"}
                </option>
              ))}
            </select>
            <button disabled={busy} className="btn green" onClick={run}>
              {busy ? (
                <>
                  <LoaderCircle className="spin" />
                  Running · {time}s
                </>
              ) : (
                <>
                  <Play size={19} fill="currentColor" />
                  {entry ? "Run again" : "Run test"}
                </>
              )}
            </button>
            <p>
              Use non-sensitive inputs. Task and tools go to the model provider
              via {model.endsWith(":free") ? "Kilo" : "Vercel"} AI Gateway.
              Probes have no external effects.
            </p>
          </div>
          <section className="paper report">
            <h3>Test result</h3>
            {error ? (
              <>
                <p role="alert" className="error">
                  {error}
                </p>
                <Timeline events={events} />
              </>
            ) : busy ? (
              <div role="status" className="timeline">
                <Timeline events={events} />
                <p>
                  {events.some((e) => e.call)
                    ? "Checking for additional calls."
                    : "Waiting for the agent."}{" "}
                  Allow up to 140 seconds for a complete turn.
                </p>
              </div>
            ) : entry ? (
              <Outcome
                entry={entry}
                prior={history
                  .slice(history.indexOf(entry) + 1)
                  .find(
                    (x) => x.report.fingerprint === entry.report.fingerprint,
                  )}
              />
            ) : (
              <p>Run the case to compare expected and captured calls here.</p>
            )}
          </section>
        </div>
      </div>
      <section className="paper history">
        <div className="row">
          <h3>
            <History /> Recent runs
          </h3>
          {history.length > 0 && (
            <button onClick={() => persist([])}>Clear history</button>
          )}
        </div>
        <p>
          {saved
            ? "Last 20 runs on this browser. Select a run to reopen it."
            : "Storage unavailable. History is temporary."}
        </p>
        {history.map((h) => (
          <button
            disabled={busy}
            key={h.report.session}
            onClick={() => {
              edit(h.input);
              show(h);
              pick(h.report.model);
              window.scrollTo({ top: 0 });
            }}
          >
            <b>{h.report.verdict.replaceAll("_", " ")}</b>
            <span>{h.input.prompt}</span>
            <time>{new Date(h.report.timestamp).toLocaleString()}</time>
            <ArrowRight />
          </button>
        ))}
      </section>
    </div>
  );
}
