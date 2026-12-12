import { useEffect, useState } from "react";
import {
  ArrowUpRight,
  ArrowDownToLine,
  Activity,
  ArrowRight,
  Check,
  Copy,
  Search,
  ChevronDown,
} from "lucide-react";
import {
  records,
  record,
  suite,
  seconds,
  pct,
  avg,
  short,
  show,
  observed,
  type Suite,
  type Run,
} from "./records";
import {
  dataset,
  fraction,
  matched,
  stats,
  variance,
  type Attempt,
} from "./insights";
import { audit } from "./diagnostics";
import { Detail } from "./Results";
import { Trial } from "./Trial";
import "./studio.css";
import "./console.css";
import "./observatory.css";
const models = [
  "nvidia/nemotron-3.5-lightning:free",
  "nvidia/nemotron-3.5-super-vl:free",
];
const badge =
  "[![Toolproof benchmark](https://toolproof-plum.vercel.app/coverage.svg)](https://toolproof-plum.vercel.app/benchmarks)";
function Wave({ rows }: { rows: Attempt[] }) {
  const recent = rows.slice(-48);
  const top = Math.max(1, ...recent.map((x) => x.report?.elapsed || 0));
  const point = (i: number) => 10 + (420 * i) / Math.max(1, recent.length - 1);
  const height = (row: Attempt) =>
    row.report ? 138 - (row.report.elapsed / top) * 108 : 153;
  return (
    <div className="scope">
      <div className="rail">
        <b>
          <Activity size={19} /> Run latency
        </b>
        <small>Latest {recent.length}</small>
      </div>
      <svg
        viewBox="0 0 440 166"
        role="img"
        aria-label="Latency in chronological order. Orange crosses represent provider errors."
      >
        {[30, 66, 102, 138].map((y) => (
          <path
            key={y}
            d={"M0 " + y + " H440"}
            stroke="#5c5766"
            strokeDasharray="4 5"
          />
        ))}
        <polyline
          points={recent.map((r, i) => point(i) + "," + height(r)).join(" ")}
          fill="none"
          stroke="#ccff60"
          strokeWidth="2.5"
        />
        {recent.map((r, i) => (
          <g
            key={i}
            transform={"translate(" + point(i) + " " + height(r) + ")"}
          >
            <title>
              {r.report
                ? seconds(r.report.elapsed) + " · " + r.report.verdict
                : r.error}
            </title>
            {r.report ? (
              <circle
                r={4}
                fill={r.report.verdict === "pass" ? "#c4fb53" : "#ffb39a"}
                stroke="#121110"
              />
            ) : (
              <path d="M-4 -4L4 4M-4 4L4 -4" stroke="#ffb39a" strokeWidth={3} />
            )}
          </g>
        ))}
      </svg>
      <div className="rail">
        <small>Peak {recent.some((r) => r.report) ? seconds(top) : "—"}</small>
        <small>× No report</small>
      </div>
    </div>
  );
}
function Daily() {
  const [days, set] = useState<
    { started: string; run?: Run; error?: string }[]
  >([]);
  const [status, tell] = useState("Loading daily check…");
  useEffect(() => {
    fetch("/api/daily")
      .then((r) => r.json())
      .then((list) => {
        set(
          list.map((e: Attempt) => ({
            started: e.started,
            run: e.report
              ? record.parse({ input: e.input, report: e.report })
              : undefined,
            error: e.error,
          })),
        );
        tell("First scheduled result pending.");
      })
      .catch(() => tell("Daily check unavailable."));
  }, []);
  return (
    <details className="daily">
      <summary>
        <span>
          <Activity size={18} /> Daily order check
        </span>
        <small>
          {days[0]
            ? days[0].started.slice(0, 10) +
              " · " +
              (days[0].run?.report.verdict || days[0].error)
            : status}
        </small>
        <ChevronDown size={18} />
      </summary>
      <p>
        One synthetic order lookup a day on the default route, stored for up to
        30 observations. This series is separate from the benchmark.
      </p>
      {days.map((x) => (
        <details key={x.started}>
          <summary>
            {x.started.slice(0, 10)} ·{" "}
            {x.run
              ? x.run.report.verdict + " / " + seconds(x.run.report.elapsed)
              : x.error}
          </summary>
          {x.run && <Detail run={x.run} />}
        </details>
      ))}
    </details>
  );
}
export default function Observatory() {
  const [list, store] = useState<Attempt[]>([]);
  const [catalog, set] = useState<Suite>();
  const [paired, pair] = useState<Run[]>([]);
  const [model, select] = useState("");
  const [sample, choose] = useState(0);
  const [kind, filter] = useState("all");
  const [term, search] = useState(
    new URLSearchParams(location.search).get("run") || "",
  );
  const [error, tell] = useState("");
  const [cap, limit] = useState(12);
  const [copied, copy] = useState("");
  const [battle, round] = useState(0);
  useEffect(() => {
    document.title = "Reliability Observatory · Toolproof";
    Promise.all(
      ["/observations.json", "/benchmark.json", "/recordings.json"].map(
        async (path) => {
          const res = await fetch(path);
          if (!res.ok) throw Error();
          return res.json();
        },
      ),
    )
      .then(([raw, book, runs]) => {
        store(dataset.parse(raw));
        set(suite.parse(book));
        pair(records.parse(runs));
      })
      .catch(() => tell("The dataset did not load. Refresh to retry."));
  }, []);
  const items = list.filter(
    (a) => (!model || a.model === model) && (!sample || a.sample === sample),
  );
  const info = stats(items);
  const results = items.filter((a) => a.report);
  const compared = matched(list, models);
  const repeat = variance(items);
  const pairs = [...new Set(paired.map((x) => x.report.fingerprint))]
    .map((fp) =>
      models.map((m) =>
        paired.find((x) => x.report.fingerprint === fp && x.report.model === m),
      ),
    )
    .filter((g) => g.every(Boolean)) as Run[][];
  const g = pairs[battle];
  const rows = [...items].reverse().filter((t) => {
    const r = t.report;
    const match =
      kind === "all" ||
      (kind === "changed" && repeat.unstable(t)) ||
      (kind === "fail" && r && r.verdict !== "pass") ||
      (kind === "errors" && !r) ||
      (kind === "passed" && r?.verdict === "pass") ||
      (kind === "ids" && r && audit({ input: t.input, report: r }).unknownId);
    const spec = catalog?.cases[t.case];
    return (
      match &&
      [
        spec?.label,
        r?.run,
        spec?.category,
        t.input.prompt,
        r?.verdict,
        t.model,
        ...t.input.tools.map((x) => x.name),
      ]
        .join(" ")
        .toLowerCase()
        .includes(term.toLowerCase())
    );
  });
  if (!catalog)
    return (
      <div className="wrap section">{error || "Reading the run archive…"}</div>
    );
  return (
    <div className="observatory studio">
      <section className="obsHero">
        <div className="wrap">
          <div>
            <div className="tag">OpenMinion 0.1.26 / Public dataset</div>
            <h1>
              Reliability
              <br />
              Observatory<span>.</span>
            </h1>
            <p>
              Which tools did the agent call, what slipped through, and when did
              it ask for help? Inspect each run down to the typed arguments.
            </p>
            <div className="rail left">
              <a className="btn small green" href="#archive">
                Explore runs <ArrowRight size={18} />
              </a>
              <a className="btn small" href="#policy">
                Policy trial
              </a>
              <a className="btn small" href="/observations.json" download>
                Dataset <ArrowDownToLine size={18} />
              </a>
            </div>
          </div>
          <Wave rows={items} />
        </div>
      </section>
      <div className="wrap obsbody">
        <div className="rail filters">
          <b>Benchmark · {list.at(-1)?.started.slice(0, 10)} UTC</b>
          <select
            aria-label="Benchmark model"
            value={model}
            onChange={(e) => {
              select(e.target.value);
              limit(12);
            }}
          >
            <option value="">All models</option>
            {models.map((m) => (
              <option value={m} key={m}>
                Nemotron {short(m)}
              </option>
            ))}
          </select>
          <select
            aria-label="Repetition"
            value={sample}
            onChange={(e) => choose(+e.target.value)}
          >
            <option value={0}>All repetitions</option>
            {Array.from(new Set(list.map((x) => x.sample))).map((n) => (
              <option value={n} key={n}>
                {n === 3 ? "Targeted retries" : "Sample " + n}
              </option>
            ))}
          </select>
        </div>
        <div className="tally">
          {[
            ["Cases attempted", info.cases + "/36"],
            ["Reports returned", info.completed.length + "/" + info.total],
            ["Dispatch pass rate", pct(info.completed)],
            ["Median time", results.length ? seconds(info.median) : "—"],
          ].map(([a, b]) => (
            <div key={a}>
              <small>{a}</small>
              <strong>{b}</strong>
            </div>
          ))}
        </div>
        <p className="caption">
          {info.pass} passed · {results.length - info.pass} mismatched or
          unverified · {info.total - results.length} unavailable. Only completed
          reports enter the pass rate. Different routes may have unequal
          coverage.
        </p>
        <div className="scoreboard">
          <div>
            <h2>Under the hood</h2>
            <p>Expand a metric to see exactly what it counts.</p>
            {info.details.map(([label, n, d, note]) => (
              <details key={label}>
                <summary>
                  <span>{label}</span>
                  <small>
                    {n}/{d}
                  </small>
                  <div className="progressbar">
                    <i style={{ width: d ? (100 * n) / d + "%" : "0%" }} />
                  </div>
                  <strong>{fraction(n, d)}</strong>
                </summary>
                <p>{note}</p>
              </details>
            ))}
          </div>
          <div>
            <h2>Case map</h2>
            <p>Pick a number to find every attempt for that case.</p>
            <div className="map">
              {catalog.cases.map((c, i) => {
                const a = items.filter((x) => x.case === i);
                const passed = a.filter(
                  (t) => t.report?.verdict === "pass",
                ).length;
                const count = a.filter((t) => t.report).length;
                return (
                  <a
                    href="#archive"
                    title={
                      c.label +
                      " · " +
                      passed +
                      "/" +
                      count +
                      " passed, " +
                      (a.length - count) +
                      " errors"
                    }
                    aria-label={"Filter " + c.label}
                    key={i}
                    className={
                      !a.length
                        ? "untried"
                        : !count
                          ? "unavailable"
                          : passed === count
                            ? "ok"
                            : passed
                              ? "mixed"
                              : "bad"
                    }
                    onClick={() => {
                      filter("all");
                      search(c.label);
                      limit(12);
                    }}
                  >
                    {String(i + 1).padStart(2, "0")}
                  </a>
                );
              })}
            </div>
            <div className="legend">
              {[
                ["ok", "Passed"],
                ["mixed", "Mixed"],
                ["bad", "No pass"],
                ["unavailable", "No report"],
                ["untried", "Untried"],
              ].map(([style, label]) => (
                <span key={label}>
                  <i className={style} />
                  {label}
                </span>
              ))}
            </div>
          </div>
        </div>
        {!!repeat.total && (
          <div className="variation">
            <div>
              <small>Repeatability · current selection</small>
              <h3>
                {repeat.changed} of {repeat.total} repeated checks changed
                verdict
              </h3>
              <p>
                Each group has at least two reports for the same case, model and
                SDK. Unavailable runs are excluded.
              </p>
            </div>
            <a
              className="btn small green"
              href="#archive"
              onClick={() => {
                filter("changed");
                search("");
                limit(12);
              }}
            >
              Inspect changes <ArrowRight size={16} />
            </a>
          </div>
        )}
        <Daily />
        <Trial catalog={catalog} />
        <div className="guide case-feature">
          <small>Trace spotlight · 23</small>
          <h3>One reminder. Two early actions.</h3>
          <p>
            See what happened when “Remember room Snow” triggered an hour-long
            booking attempt. Inspect both signed traces and the guard that
            stopped the retry.
          </p>
          <a href="/studio?room">
            Replay the investigation <ArrowUpRight size={16} />
          </a>
        </div>
        <section className="duel">
          <div className="rail">
            <h2>Same task, two models</h2>
            <a href="/studio?compare">
              Open comparison <ArrowUpRight size={18} />
            </a>
          </div>
          <p>
            All benchmark samples · {compared[0].length} completed pairs with
            matching case, SDK and repetition. Each comparison excludes
            unmatched attempts.
          </p>
          <div className="versus">
            {models.map((m, i) => {
              const runs = compared[i].map((t) => ({
                report: t.report!,
                input: t.input,
              }));
              const attempts = list.filter((t) => t.model === m);
              return (
                <div key={m}>
                  <small>{short(m)}</small>
                  <strong>
                    {pct(runs)} <em>paired pass</em>
                  </strong>
                  <p>
                    {avg(runs)} paired mean ·{" "}
                    {attempts.filter((t) => t.report).length}/{attempts.length}{" "}
                    reports overall
                  </p>
                </div>
              );
            })}
          </div>
          {g && (
            <>
              <div className="rail">
                <b>Recorded examples · separate from the benchmark</b>
                <button onClick={() => round((battle + 1) % pairs.length)}>
                  Next example <ArrowRight size={15} />
                </button>
              </div>
              <h3>{g[0].input.prompt}</h3>
              <div className="versus hits" key={battle}>
                {g.map(({ report: r }) => (
                  <div key={r.run}>
                    <small>
                      {short(r.model)} · {seconds(r.elapsed)}
                    </small>
                    <pre>
                      {r.interceptions?.length
                        ? "Stopped " + show(r.interceptions[0].call!)
                        : observed({ input: g[0].input, report: r })}
                    </pre>
                  </div>
                ))}
              </div>
            </>
          )}
        </section>
        <section id="archive">
          <div className="rail">
            <h2>Run archive</h2>
            <button
              className="btn small purple"
              onClick={() => {
                search("");
                filter("fail");
                limit(12);
              }}
            >
              Failure gallery <Search size={16} />
            </button>
          </div>
          <div className="rail filters">
            <input
              aria-label="Find a run"
              type="search"
              placeholder="Find a tool, case or verdict…"
              value={term}
              onChange={(e) => {
                search(e.target.value);
                limit(12);
              }}
            />
            <select
              aria-label="Run type"
              value={kind}
              onChange={(e) => {
                filter(e.target.value);
                limit(12);
              }}
            >
              <option value="all">All outcomes</option>
              <option value="fail">Mismatches &amp; unverified</option>
              <option value="changed">Changed verdicts</option>
              <option value="ids">Unlisted IDs</option>
              <option value="errors">Runtime errors</option>
              <option value="passed">Passed</option>
            </select>
            <button
              onClick={() => {
                search("");
                filter("all");
                select("");
                choose(0);
              }}
            >
              Reset
            </button>
          </div>
          <p>{rows.length} matching attempts · Newest first</p>
          {rows.slice(0, cap).map((t) => (
            <Row key={t.started} t={t} label={catalog.cases[t.case].label} />
          ))}
          {rows.length > cap && (
            <button
              className="btn small green more"
              onClick={() => limit(cap + 12)}
            >
              Show more
            </button>
          )}
        </section>
        <div className="guide">
          <h3>Reproduce the results</h3>
          <p>
            The archive uses synthetic data and read-only Python handlers. Each
            attempt starts a fresh session. Follow-up messages share a thread. A
            pass means the expected dispatch occurred, including zero calls when
            requested. Review guard stops separately. Small sample counts and
            provider errors limit conclusions.
          </p>
          <div className="rail left">
            <a href="https://github.com/Nakshatra05/toolproof/blob/main/docs/observatory.md">
              Methodology <ArrowUpRight size={16} />
            </a>
            <a href="/studio?cases">
              Run the suite <ArrowUpRight size={16} />
            </a>
            <button
              onClick={async () => {
                try {
                  await navigator.clipboard.writeText(badge);
                  copy("Copied");
                } catch {
                  copy(badge);
                }
              }}
            >
              {copied === "Copied" ? <Check size={16} /> : <Copy size={16} />}
              Copy GitHub badge
            </button>
          </div>
          {copied && <pre>{copied}</pre>}
        </div>
      </div>
    </div>
  );
}
function Row({ t, label }: { t: Attempt; label: string }) {
  const r = t.report;
  const linked =
    !!r && new URLSearchParams(location.search).get("run") === r.run;
  const [expanded, set] = useState(linked);
  useEffect(() => {
    if (linked)
      document
        .getElementById("selected-run")
        ?.scrollIntoView({ block: "start" });
  }, [linked]);
  return (
    <details
      className="attempt"
      open={expanded}
      id={linked ? "selected-run" : undefined}
      onToggle={(e) => set(e.currentTarget.open)}
    >
      <summary>
        <code>#{String(t.case + 1).padStart(2, "0")}</code>
        <b>{label}</b>
        <small>
          {short(t.model)} · {t.sample}
        </small>
        <span
          className={
            "stamp " +
            (!r ? "unavailable" : r.verdict === "pass" ? "ok" : "bad")
          }
        >
          {r ? r.verdict.replaceAll("_", " ") : t.error}
        </span>
        <ChevronDown size={17} />
      </summary>
      {expanded && (
        <>
          <div className="rail">
            <small>{new Date(t.started).toLocaleString()}</small>
            {r && (
              <a href={"/benchmarks?run=" + encodeURIComponent(r.run)}>
                Link to trace <ArrowUpRight size={16} />
              </a>
            )}
            <a href={"/studio?cases=" + t.case}>
              Retry in Studio <ArrowUpRight size={16} />
            </a>
          </div>
          {r ? (
            <Detail run={{ input: t.input, report: r }} />
          ) : (
            <p>
              {t.input.prompt} · No observation was returned. Excluded from
              dispatch scores.
            </p>
          )}
        </>
      )}
    </details>
  );
}
