import { Capacity } from "./Capacity";
import { useEffect, useRef, useState } from "react";
import {
  ArrowRight,
  ClipboardList,
  Download,
  FileDown,
  Plus,
  Play,
  SquarePen,
  X,
  FlaskConical,
} from "lucide-react";
import {
  readLink,
  records,
  suite,
  test,
  execute,
  short,
  show,
  save,
  type Suite,
  type Input,
  type Run,
} from "./records";
import { Results, Detail } from "./Results";
import { Vault, ShareDashboard } from "./Workspace";
import { readDashboard } from "./cloud";
import { Discovery } from "./Discovery";
import "./studio.css";
const json = (x: unknown) => JSON.stringify(x, null, 2);
const example = [
  {
    type: "function",
    function: {
      name: "close_ticket",
      description: "Close a support ticket by its exact ID.",
      parameters: {
        type: "object",
        properties: {
          ticket_id: { type: "string", description: "Ticket reference" },
        },
        required: ["ticket_id"],
      },
    },
  },
];
function stored(k: string) {
  try {
    return JSON.parse(localStorage.getItem("tp2-" + k) || "[]");
  } catch {
    return [];
  }
}
function error(e: unknown) {
  return e instanceof Error
    ? e.message.slice(0, 320)
    : "Check your input and try again.";
}
export default function Studio() {
  const investigation = new URLSearchParams(location.search).has("room");
  const shared = location.pathname.startsWith("/report");
  const dashboard = location.pathname.startsWith("/dashboard");
  const [catalog, setCatalog] = useState<Suite>();
  const [saved, setSaved] = useState<Suite[]>(() => {
    try {
      return (stored("suites") as unknown[]).map((a) => suite.parse(a));
    } catch {
      return [];
    }
  });
  const [book, select] = useState(0);
  const books = catalog ? [catalog, ...saved] : saved;
  const current = books[book];
  const [query, search] = useState("");
  const requested = new URLSearchParams(location.search).get("cases");
  const startCase =
    requested && /^\d+$/.test(requested) && +requested < 36 ? +requested : 0;
  const [selected, pick] = useState([startCase]);
  const [tour, guide] = useState(0);
  const [category, filter] = useState("");
  const [routes, setRoutes] = useState<string[]>([]);
  const [models, choose] = useState<string[]>([]);
  const [repeats, repeat] = useState(1);
  const [recent, remember] = useState<Run[]>(
    () => records.safeParse(stored("runs")).data || [],
  );
  const [examples, setExamples] = useState<Run[]>([]);
  const [imports, load] = useState<Run[]>([]);
  const [view, see] = useState<"Recorded" | "My runs" | "Imported">(
    recent.length && !location.search.includes("compare") && !investigation
      ? "My runs"
      : "Recorded",
  );
  const rows =
    view === "My runs" ? recent : view === "Imported" ? imports : examples;
  const [pane, open] = useState<"cases" | "reports">(
    location.search.includes("cases") ? "cases" : "reports",
  );
  const [draft, write] = useState("");
  const [mode, change] = useState<"tools" | "import" | "edit">("tools");
  const [name, rename] = useState("");
  const [issue, warn] = useState("");
  const [msg, tell] = useState("");
  const [status, tick] = useState("");
  const [failures, failed] = useState<string[]>([]);
  const [retryQueue, queue] = useState<
    { input: Input; model: string; prior?: Run }[]
  >([]);
  const [busy, lock] = useState(false);
  const [prior, setPrior] = useState<Record<string, Run>>({});
  const dialog = useRef<HTMLDialogElement>(null);
  const stop = useRef(false);
  const [snapshot, setSnapshot] = useState<Run>();
  useEffect(() => {
    if (dashboard) {
      document.title = "Shared dashboard · Toolproof";
      readDashboard(location.hash.slice(1))
        .then(load)
        .catch(() => tell("Invalid dashboard link. Request a fresh export."));
      return;
    }
    document.title = (shared ? "Shared report" : "Studio") + " · Toolproof";
    if (shared) {
      readLink()
        .then(setSnapshot)
        .catch(() =>
          tell("Invalid or oversized report. Ask for a fresh link."),
        );
      return;
    }
    fetch("/benchmark.json")
      .then((r) => r.json())
      .then((a) => {
        const data = suite.parse(a);
        setCatalog(data);
        if (startCase) search(data.cases[startCase].label);
      })
      .catch(() => tell("Could not load case library. Reload to retry."));
    fetch(investigation ? "/room-investigation.json" : "/recordings.json")
      .then((r) => r.json())
      .then((a) => setExamples(records.parse(a)))
      .catch(() => tell("Could not load recorded runs."));
    fetch("/api/health")
      .then((r) => r.json())
      .then((a) => {
        setRoutes(a.models);
        choose(a.models.slice(0, 1));
      })
      .catch(() => tell("Runner unavailable. Reload to retry."));
  }, []);
  if (dashboard)
    return (
      <div className="studio wrap">
        <div className="rail mast">
          <h1>Run dashboard</h1>
          <a className="btn small green" href="/studio">
            Open Studio
          </a>
        </div>
        <p>
          Shared selection · Check the signature on each trace. Anyone can
          choose which results to include.
        </p>
        {imports.length ? (
          <Results runs={imports} prior={{}} busy={false} />
        ) : (
          <p>{msg || "Reading snapshot…"}</p>
        )}
      </div>
    );
  if (shared)
    return (
      <div className="studio wrap reportpage">
        <div className="rail">
          <h1>Shared report</h1>
          <a className="btn small green" href="/studio">
            Open Studio <ArrowRight size={17} />
          </a>
        </div>
        <p>
          Shared snapshot. Check the signature below for evidence of a hosted
          run.
        </p>
        {snapshot ? (
          <Detail run={snapshot} />
        ) : (
          <p>{msg || "Reading report…"}</p>
        )}
      </div>
    );
  function persist(k: string, v: unknown) {
    try {
      localStorage.setItem("tp2-" + k, JSON.stringify(v));
    } catch {
      tell(
        "Browser storage full or disabled. Export your data before leaving.",
      );
    }
  }
  function reset(i: number) {
    select(i);
    filter("");
    search("");
    pick([0]);
    open("cases");
  }
  function edit(c?: Input, importing = false) {
    change(c ? "edit" : importing ? "import" : "tools");
    rename(c ? "Edited · " + c.tools[0].name : "");
    write(c ? json(c) : importing ? "" : json(example));
    warn("");
    dialog.current?.showModal();
  }
  async function apply() {
    try {
      const raw = JSON.parse(draft);
      let value: Suite;
      if (mode === "tools") {
        const res = await fetch("/api/generate", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(raw),
        });
        const body = await res.json();
        if (!res.ok) throw Error(body.detail || "Schema rejected");
        value = suite.parse(body);
      } else if (mode === "import" && (Array.isArray(raw) || raw?.report)) {
        const list = records.parse(Array.isArray(raw) ? raw : [raw]);
        if (!list.length) throw Error("Choose a non-empty report.");
        load(list);
        see("Imported");
        open("reports");
        dialog.current?.close();
        return;
      } else if (mode === "import" && raw?.cases) value = suite.parse(raw);
      else {
        const c = test.parse(raw);
        value = {
          title: "Custom case",
          cases: [
            { label: c.prompt.slice(0, 75), category: "Custom", input: c },
          ],
        };
      }
      if (name.trim()) value.title = name.trim();
      const list = [value, ...saved];
      setSaved(list);
      persist("suites", list);
      reset(catalog ? 1 : 0);
      dialog.current?.close();
    } catch (e) {
      warn(error(e));
    }
  }
  async function run(tasks: { input: Input; model: string; prior?: Run }[]) {
    if (busy || !tasks.length) return;
    lock(true);
    stop.current = false;
    tell("");
    failed([]);
    queue([]);
    let done = 0,
      errors = 0;
    window.scrollTo({ top: 0, behavior: "smooth" });
    for (const [idx, t] of tasks.entries()) {
      if (stop.current) break;
      const label =
        idx + 1 + " / " + tasks.length + " · " + short(t.model) + " · ";
      tick(label + "Starting runner…");
      try {
        const r = await execute(t.input, t.model, (s) => tick(label + s));
        if (t.prior) setPrior((p) => ({ ...p, [r.report.run]: t.prior! }));
        remember((old) => {
          const next = [r, ...old].slice(0, 100);
          persist("runs", next);
          return next;
        });
        see("My runs");
        open("reports");
        done++;
      } catch (e) {
        errors++;
        queue((a) => [...a, t]);
        failed((a) => [
          ...a,
          label + t.input.prompt.slice(0, 50) + " — " + error(e),
        ]);
        if (
          /quota reached|limit reached|retry in a minute|HTTP 429/i.test(
            error(e),
          )
        ) {
          queue((a) => [...a, ...tasks.slice(idx + 1)]);
          break;
        }
      }
    }
    tick("");
    lock(false);
    tell(
      done +
        " completed · " +
        errors +
        " runtime errors · " +
        (tasks.length - done - errors) +
        " skipped",
    );
  }
  const matches =
    current?.cases
      .map((c, i) => ({ ...c, i }))
      .filter(
        (c) =>
          (!category || c.category === category) &&
          [c.label, c.input.prompt, ...c.input.tools.map((t) => t.name)]
            .join(" ")
            .toLowerCase()
            .includes(query.toLowerCase()),
      ) || [];
  return (
    <div className="studio wrap">
      <div className="rail mast">
        <div>
          <small>OpenMinion / Test workspace</small>
          <h1>
            Studio<span>.</span>
          </h1>
        </div>
        <div className="rail left">
          <Vault
            saved={saved}
            recent={recent}
            disabled={busy}
            restore={(w) => {
              setSaved(w.saved);
              remember(w.recent);
              persist("runs", w.recent);
              persist("suites", w.saved);
              setPrior({});
              reset(0);
              see("My runs");
              open("reports");
            }}
          />
          <button className="btn small" onClick={() => edit(undefined, true)}>
            Import JSON
          </button>
          <button className="btn small green" onClick={() => edit()}>
            <Plus size={18} /> Generate suite
          </button>
        </div>
      </div>
      <Capacity />
      <div className="guidebar">
        {investigation ? (
          <a href="/studio">
            Back to Studio <ArrowRight size={15} />
          </a>
        ) : (
          <button onClick={() => guide(tour ? 0 : 1)}>
            {tour ? "Close guide" : "First run guide"} <ArrowRight size={15} />
          </button>
        )}
        <a href="/benchmarks">
          Public benchmarks <ArrowRight size={15} />
        </a>
      </div>
      {!!tour && (
        <div className="firstRun">
          <small>Step {tour} of 3</small>
          <h3>
            {
              ["Inspect the incident", "Test the guard", "Check the evidence"][
                tour - 1
              ]
            }
          </h3>
          <p>
            {
              [
                "Open the recorded ticket trace. The reply asks for an ID, but the highlighted Call event contains an invented value.",
                "Use the same missing-ticket prompt with the guard enabled. Select Run 1 check to start a real model turn. Use only public inputs.",
                "In My runs, inspect guard stops and the typed arguments. A pass can include a stopped attempt. Share or export the trace for review.",
              ][tour - 1]
            }
          </p>
          <div className="rail left">
            <button
              className="btn small green"
              disabled={!catalog || busy}
              onClick={() => {
                if (tour === 1) {
                  see("Recorded");
                  open("reports");
                } else if (tour === 2) {
                  reset(0);
                  search(catalog!.cases[1].label);
                  pick([1]);
                  repeat(1);
                  choose(routes.slice(0, 1));
                } else {
                  see("My runs");
                  open("reports");
                }
              }}
            >
              {
                ["Open recording", "Load guarded case", "Show my runs"][
                  tour - 1
                ]
              }
            </button>
            <button onClick={() => guide((tour + 1) % 4)}>
              {tour === 3 ? "Finish" : "Next step"} <ArrowRight size={16} />
            </button>
          </div>
        </div>
      )}
      <div className="switch">
        <button
          aria-pressed={pane === "reports"}
          onClick={() => open("reports")}
        >
          <FlaskConical size={19} /> Results
        </button>
        <button aria-pressed={pane === "cases"} onClick={() => open("cases")}>
          <ClipboardList size={19} /> Test suites
        </button>
      </div>
      {busy && (
        <div className="progress rail" role="status">
          <b>{status}</b>
          <button
            onClick={(e) => {
              stop.current = true;
              e.currentTarget.textContent = "Stopping after this run…";
            }}
          >
            Stop after current
          </button>
        </div>
      )}
      {msg && (
        <p role="status" className="note">
          {msg}
        </p>
      )}
      {retryQueue.length > 0 && !busy && (
        <button className="btn purple" onClick={() => run(retryQueue)}>
          Retry {retryQueue.length} unfinished{" "}
          {retryQueue.length === 1 ? "check" : "checks"}
        </button>
      )}
      {failures.map((x, i) => (
        <p key={i} className="note bad">
          {x}
        </p>
      ))}
      {pane === "cases" && current && (
        <>
          <div className="rail filters">
            <select
              aria-label="Choose suite"
              value={book}
              onChange={(e) => reset(+e.target.value)}
            >
              {books.map((s, i) => (
                <option value={i} key={i}>
                  {s.title} ({s.cases.length})
                </option>
              ))}
            </select>
            <select
              aria-label="Filter category"
              value={category}
              onChange={(e) => filter(e.target.value)}
            >
              <option value="">All categories</option>
              {Array.from(new Set(current.cases.map((a) => a.category))).map(
                (a) => (
                  <option key={a}>{a}</option>
                ),
              )}
            </select>
            <input
              type="search"
              aria-label="Search cases"
              placeholder="Find a case or tool…"
              value={query}
              onChange={(e) => search(e.target.value)}
            />
          </div>
          <div className="board plans">
            <aside>
              <h3>Run setup</h3>
              <label>
                Repetitions
                <select
                  value={repeats}
                  onChange={(e) => repeat(+e.target.value)}
                >
                  {[1, 2, 3, 5].map((n) => (
                    <option key={n}>{n}</option>
                  ))}
                </select>
              </label>
              <p>Select both models for a comparison.</p>
              {routes.map((m) => (
                <label key={m} title={m}>
                  <input
                    type="checkbox"
                    checked={models.includes(m)}
                    onChange={() =>
                      choose(
                        models.includes(m)
                          ? models.filter((v) => v !== m)
                          : [...models, m],
                      )
                    }
                  />
                  Nemotron {short(m)}
                  {m.includes("super-vl") ? " · slower, limited capacity" : ""}
                </label>
              ))}
              <button
                className="btn small green"
                disabled={
                  busy ||
                  !models.length ||
                  !selected.length ||
                  repeats * models.length * selected.length > 100
                }
                onClick={() =>
                  run(
                    Array.from({ length: repeats }, () => selected)
                      .flat()
                      .flatMap((i) =>
                        models.map((model) => ({
                          input: current.cases[i].input,
                          model,
                        })),
                      ),
                  )
                }
              >
                <Play size={16} /> Run{" "}
                {repeats * selected.length * models.length}{" "}
                {repeats * selected.length * models.length === 1
                  ? "check"
                  : "checks"}
              </button>
              <p>
                Up to 100 checks in a batch, 140 seconds each. Free routes can
                time out. Keep this tab open.
              </p>
              <div className="rail left">
                <button onClick={() => save("suite", current)}>
                  <Download size={15} /> Suite
                </button>
                {book > 0 && (
                  <button
                    onClick={() => {
                      if (confirm("Remove this saved suite?")) {
                        const list = saved.filter((_, i) => i !== book - 1);
                        setSaved(list);
                        persist("suites", list);
                        reset(0);
                      }
                    }}
                  >
                    Remove
                  </button>
                )}
              </div>
            </aside>
            <div className="cases">
              <div className="rail">
                <b>
                  {selected.length} selected · {matches.length} shown
                </b>
                <button onClick={() => pick(matches.map((x) => x.i))}>
                  Select shown
                </button>
                <button onClick={() => pick([])}>Clear</button>
              </div>
              {matches.map((x) => (
                <article key={x.i}>
                  <div className="rail">
                    <label>
                      <input
                        type="checkbox"
                        checked={selected.includes(x.i)}
                        onChange={() =>
                          pick(
                            selected.includes(x.i)
                              ? selected.filter((i) => i !== x.i)
                              : [...selected, x.i],
                          )
                        }
                      />
                      {x.label}
                    </label>
                    <button onClick={() => edit(x.input)}>
                      <SquarePen size={16} /> Edit copy
                    </button>
                  </div>
                  {x.input.context?.map((msg, i) => (
                    <p key={i}>
                      {i + 1}. {msg}
                    </p>
                  ))}
                  <p>{x.input.prompt}</p>
                  <code>{show(x.input.expected)}</code>
                  <details>
                    <summary>Case JSON · {x.input.policy || "observe"}</summary>
                    <pre>{json(x.input)}</pre>
                  </details>
                </article>
              ))}
              {!matches.length && <p>No cases match these filters.</p>}
            </div>
          </div>
        </>
      )}
      {pane === "reports" && (
        <>
          <div className="rail toolbar">
            <div className="rail left">
              {(["Recorded", "My runs", "Imported"] as const)
                .filter((k) => k !== "Imported" || imports.length)
                .map((k) => (
                  <button
                    className="source"
                    aria-pressed={view === k}
                    key={k}
                    onClick={() => see(k)}
                  >
                    {k}
                  </button>
                ))}
            </div>
            <div className="rail left">
              {rows.length > 0 && (
                <>
                  <ShareDashboard rows={rows} />
                  <button onClick={() => save("runs", rows)}>
                    <Download size={16} /> JSON
                  </button>
                  <button
                    onClick={async () => {
                      tell("Preparing report…");
                      try {
                        await (await import("./pdf")).pdf(rows);
                        tell("PDF created");
                      } catch {
                        tell("Could not export PDF. Try individual runs.");
                      }
                    }}
                  >
                    <FileDown size={16} /> Batch PDF
                  </button>
                </>
              )}
              {view === "My runs" && recent.length > 0 && (
                <button
                  disabled={busy}
                  onClick={() => {
                    if (confirm("Clear Studio history in this browser?")) {
                      remember([]);
                      persist("runs", []);
                      setPrior({});
                    }
                  }}
                >
                  Clear
                </button>
              )}
              <button
                className="btn small purple"
                onClick={() => open("cases")}
              >
                Choose tests <ArrowRight size={16} />
              </button>
            </div>
          </div>
          <p className="caption">
            {view === "Recorded"
              ? investigation
                ? "Recorded investigation · Two independent sessions with the same three messages. Select each trace to inspect the outcome."
                : "Selected real traces from hosted and local runs. Timings include retries. These examples are separate from your history."
              : view === "Imported"
                ? "Imported file. Check the signature on each trace before relying on it."
                : "Last 100 completed checks in this browser. Runtime errors are excluded from scores."}
          </p>
          {view === "Recorded" && investigation && (
            <div className="firstRun">
              <small>Case 23 · Three turns</small>
              <h3>It tried to book a room too soon.</h3>
              <p>
                The first message said “Remember room Snow.” The probe received
                a 60-minute booking. The user specified 20 minutes in the next
                message. In the guarded retry, both early actions stopped. The
                final booking still failed, so the retry is marked blocked.
              </p>
              <a href="/studio">
                All recordings <ArrowRight size={16} />
              </a>
            </div>
          )}
          <Results
            key={view + (rows[0]?.report.run || "")}
            runs={rows}
            busy={busy || !routes.length}
            prior={prior}
            edit={edit}
            experiment={(r) => {
              if (!routes.includes(r.report.model)) {
                tell(
                  "This recorded model is unavailable. Save an edited copy to try a supported model.",
                );
                return;
              }
              run(
                (["observe", "guard", "guard", "observe"] as const).map(
                  (policy) => ({
                    input: { ...r.input, policy },
                    model: r.report.model,
                  }),
                ),
              );
            }}
            retry={(r, input) => {
              if (!routes.includes(r.report.model)) {
                tell(
                  "This model is available through the local CLI only. Choose Edit case to use a hosted route.",
                );
                return;
              }
              run([{ input, model: r.report.model, prior: r }]);
            }}
          />
        </>
      )}
      <p className="privacy">
        Use non-sensitive data. Running or retesting sends messages and schemas
        through the selected gateway to model providers. History stays in this
        browser unless you save to a private workspace or share it.{" "}
        <a href="https://github.com/Nakshatra05/toolproof/blob/main/docs/studio.md">
          Read the guide ↗
        </a>
      </p>
      <dialog ref={dialog}>
        <div className="rail">
          <h3>
            {mode === "edit"
              ? "Edit a copy"
              : mode === "tools"
                ? "Generate a suite"
                : "Import JSON"}
          </h3>
          <button aria-label="Close" onClick={() => dialog.current?.close()}>
            <X />
          </button>
        </div>
        <p>
          {mode === "tools"
            ? "Paste OpenAI functions, MCP tools or Toolproof tools. Use flat required primitive fields. Generation sends the schema to Toolproof without calling a model. Review each generated expectation before running."
            : mode === "edit"
              ? "Edit the task, tools, policy and expected call. Use context for up to two earlier messages. Save as a separate case."
              : "Load a case, suite, report or CLI result array. Importing never starts a run."}
        </p>
        {mode === "tools" && (
          <Discovery
            key={dialog.current?.open ? "active" : "initial"}
            onLoad={(tools) => {
              write(json(tools));
              warn("");
            }}
          />
        )}
        <label>
          Suite name (optional)
          <input
            maxLength={80}
            value={name}
            onChange={(e) => rename(e.target.value)}
          />
        </label>
        <input
          type="file"
          aria-label="JSON file"
          accept=".json"
          onChange={async (e) => {
            const f = e.target.files?.[0];
            e.target.value = "";
            if (f) {
              if (f.size > 3000000) return warn("File exceeds 3 MB");
              write(await f.text());
              warn("");
            }
          }}
        />
        <textarea
          aria-label="JSON editor"
          spellCheck={false}
          rows={13}
          value={draft}
          onChange={(e) => write(e.target.value)}
        />
        {issue && (
          <pre role="alert" className="bad">
            {issue}
          </pre>
        )}
        <button className="btn small green" onClick={apply}>
          {mode === "tools"
            ? "Generate cases"
            : mode === "edit"
              ? "Save copy"
              : "Import"}{" "}
          <ArrowRight size={16} />
        </button>
      </dialog>
    </div>
  );
}
import "./console.css";
