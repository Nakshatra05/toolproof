import { useState } from "react";
import { Replay, Findings, Signature } from "./Replay";
import {
  ArrowRight,
  ArrowDownToLine,
  Clock3,
  FileDown,
  Fingerprint,
  Network,
  Share2,
  ShieldCheck,
  SquarePen,
} from "lucide-react";
import {
  avg,
  link,
  observed,
  pct,
  seconds,
  short,
  show,
  advice,
  save,
  type Run,
  type Input,
} from "./records";
export function Analytics({
  runs,
  inspect,
}: {
  runs: Run[];
  inspect: (id: string) => void;
}) {
  const matched = Array.from(new Set(runs.map((x) => x.report.fingerprint)))
    .map((fp) => {
      const group = runs
        .filter((x) => x.report.fingerprint === fp)
        .sort(
          (a, b) =>
            Date.parse(b.report.timestamp) - Date.parse(a.report.timestamp),
        );
      return group.filter(
        (row, i) =>
          group.findIndex(
            (other) => other.report.model === row.report.model,
          ) === i,
      );
    })
    .filter((group) => group.length > 1);
  const [index, choose] = useState(0);
  const group = matched[index];
  const history = [...runs]
    .sort(
      (a, b) => Date.parse(a.report.timestamp) - Date.parse(b.report.timestamp),
    )
    .slice(-24);
  const tools = Array.from(
    new Set(runs.map((r) => r.input.expected?.name || "Abstention")),
  );
  const models = Array.from(new Set(runs.map((r) => r.report.model)));
  const same = Array.from(
    new Set(runs.map((r) => r.report.fingerprint)),
  ).filter((f) =>
    models.every((m) =>
      runs.some((r) => r.report.fingerprint === f && r.report.model === m),
    ),
  );
  return (
    <>
      <div className="metrics">
        {[
          ["Pass rate", pct(runs)],
          ["Completed", runs.length],
          ["Mean time", avg(runs)],
          [
            "Guard stops",
            runs.reduce((n, r) => n + (r.report.interceptions?.length || 0), 0),
          ],
        ].map(([label, value]) => (
          <div key={label}>
            <small>{label}</small>
            <strong>{value}</strong>
          </div>
        ))}
        <div className="trend">
          <small>Recent runs · latency</small>
          <div>
            {history.map((r, i) => (
              <i
                key={i}
                className={r.report.verdict === "pass" ? "ok" : "bad"}
                title={
                  r.report.verdict +
                  " · " +
                  seconds(r.report.elapsed) +
                  " · " +
                  new Date(r.report.timestamp).toLocaleString()
                }
                style={{
                  height:
                    Math.max(
                      8,
                      (100 * r.report.elapsed) /
                        Math.max(1, ...history.map((t) => t.report.elapsed)),
                    ) + "%",
                }}
              />
            ))}
          </div>
        </div>
      </div>
      <details className="breakdown" open={location.search.includes("compare")}>
        <summary>
          Compare models &amp; tools <span>+</span>
        </summary>
        {group && (
          <div className="matrix">
            <label>
              Matched case
              <select
                aria-label="Matched case"
                value={index}
                onChange={(e) => choose(Number(e.target.value))}
              >
                {matched.map(([r], i) => (
                  <option value={i} key={i}>
                    {r.input.policy === "guard" ? "Guard · " : ""}
                    {r.input.prompt.slice(0, 85)} ·{" "}
                    {r.report.fingerprint.slice(0, 8)}
                  </option>
                ))}
              </select>
            </label>
            <div className="matches">
              {group.map(({ report: d }) => (
                <section key={d.model}>
                  <div className="rail">
                    <strong>{short(d.model)}</strong>
                    <span
                      className={
                        "stamp " + (d.verdict === "pass" ? "ok" : "bad")
                      }
                    >
                      {d.verdict.replaceAll("_", " ")}
                    </span>
                  </div>
                  <p>
                    {seconds(d.elapsed)} · {d.usage.llm_calls ?? "—"} model
                    calls
                  </p>
                  <small>Dispatched</small>
                  <pre>{d.calls.map(show).join("\n") || "No call"}</pre>
                  {d.interceptions?.map((e, i) => (
                    <div className="intercept" key={i}>
                      <small>Stopped at {seconds(e.ms)}</small>
                      <pre>{e.call && show(e.call)}</pre>
                    </div>
                  ))}
                  <button onClick={() => inspect(d.run)}>
                    Inspect trace <ArrowRight size={16} />
                  </button>
                </section>
              ))}
            </div>
          </div>
        )}
        <div className="splitstats">
          <div>
            <h4>Same inputs across models</h4>
            {models.length < 2 || !same.length ? (
              <p>Run one case on both models to compare.</p>
            ) : (
              <>
                <p>
                  Latest run per model for {same.length} shared case fingerprint
                  {same.length === 1 ? "" : "s"}.
                </p>
                {models.map((m) => {
                  const rows = same.map(
                    (fp) =>
                      runs
                        .filter(
                          (r) =>
                            r.report.model === m && r.report.fingerprint === fp,
                        )
                        .sort(
                          (a, b) =>
                            Date.parse(b.report.timestamp) -
                            Date.parse(a.report.timestamp),
                        )[0],
                  );
                  return (
                    <div className="statrow" key={m}>
                      <b>{short(m)}</b>
                      <span>{pct(rows)} pass</span>
                      <span>{avg(rows)}</span>
                    </div>
                  );
                })}
              </>
            )}
          </div>
          <div>
            <h4>By expected action</h4>
            <p>All completed checks in this view</p>
            {tools.map((t) => {
              const rows = runs.filter(
                (r) => (r.input.expected?.name || "Abstention") === t,
              );
              return (
                <div key={t} className="statrow">
                  <b>{t}</b>
                  <span>
                    {pct(rows)} of {rows.length}
                  </span>
                  <span>{avg(rows)}</span>
                </div>
              );
            })}
          </div>
        </div>
      </details>
    </>
  );
}
export function Detail({
  run: r,
  history = [],
  experiment,
  edit,
  retry,
  busy,
  previous,
}: {
  run: Run;
  history?: Run[];
  experiment?: () => void;
  edit?: (a: Input) => void;
  retry?: (a: Input) => void;
  busy?: boolean;
  previous?: Run;
}) {
  const { input: c, report: d } = r;
  const [node, setNode] = useState(
    Math.max(
      0,
      d.events.findIndex((e) => !!e.call),
    ),
  );
  const [status, say] = useState("");
  const [share, setShare] = useState("");
  const event = d.events[node];
  const guard = { ...c, policy: "guard" as const };
  const fix =
    c.policy !== "guard" &&
    ["multiple_calls", "unexpected_call", "premature_call"].includes(d.verdict);
  const proposal = d.events.some((e) => e.proposed?.length);
  return (
    <div className="detail">
      <div className="rail">
        <span className={"stamp " + (d.verdict === "pass" ? "ok" : "bad")}>
          {d.verdict.replaceAll("_", " ")}
        </span>
        <Signature r={r} />
        <code>
          {short(d.model)} · {seconds(d.elapsed)}
        </code>
      </div>
      {c.context?.map((msg, i) => (
        <div className="earlier" key={i}>
          <b>Turn {i + 1}</b> {msg}
          <p>{d.turns?.[i]?.response}</p>
        </div>
      ))}
      <h3>{c.prompt}</h3>
      <div className="answers">
        <div>
          <small>Expected</small>
          <pre>{show(c.expected)}</pre>
        </div>
        <div className={d.verdict === "pass" ? "ok" : "bad"}>
          <small>Dispatched</small>
          <pre>{observed(r)}</pre>
        </div>
      </div>
      <p className="reply">{d.response}</p>
      {previous && (
        <div className="prior">
          <b>Before</b> {previous.report.verdict.replaceAll("_", " ")} ·{" "}
          {seconds(previous.report.elapsed)} <ArrowRight size={16} />
          <b>Retest</b> {d.verdict.replaceAll("_", " ")} · {seconds(d.elapsed)}
        </div>
      )}
      <div className="suggest">
        <h4>
          <ShieldCheck size={19} />
          {c.policy === "guard" ? "Dispatch guard enabled" : "Dispatch review"}
        </h4>
        <p>{advice(r)}</p>
        <Findings r={r} history={history} experiment={experiment} busy={busy} />
        {proposal && !d.calls.length && (
          <p>
            A probe was proposed but no action was recorded. Inspect the model
            responses below.
          </p>
        )}
        {retry && (
          <div className="rail left">
            <button
              className="btn small green"
              disabled={busy}
              onClick={() => retry(fix ? guard : c)}
            >
              {fix ? "Guard & retest" : "Run again"} <ArrowRight size={16} />
            </button>
            <button disabled={busy} onClick={() => edit?.(c)}>
              <SquarePen size={16} /> Edit case
            </button>
          </div>
        )}
      </div>
      <h4>
        <Network size={19} /> Execution trace{" "}
        <small>{d.events.length} events</small>
      </h4>
      <Replay run={r} index={node} seek={setNode} />
      <details>
        <summary>All events and raw payload</summary>
        <div className="flow">
          {d.events.map((e, i) => (
            <button
              key={i}
              aria-pressed={i === node}
              onClick={() => setNode(i)}
              className={e.call ? "hit" : ""}
            >
              <span>{i + 1}</span>
              {e.label
                .replace("Model ", "")
                .replace("Loading OpenMinion", "SDK")
                .replace("Starting agent turn", "Turn " + (e.turn || 1))
                .replace("Turn returned", "Return")
                .replace("Call captured", "Call")}
              {e.index ? " " + e.index : ""}
            </button>
          ))}
        </div>
        {event && (
          <div className="payload">
            <b>
              {event.label} · +{event.ms} ms
            </b>
            <pre>
              {JSON.stringify(
                Object.fromEntries(
                  Object.entries(event).filter(
                    ([k]) => !["label", "ms"].includes(k),
                  ),
                ),
                null,
                2,
              )}
            </pre>
          </div>
        )}
      </details>
      <details>
        <summary>
          <Fingerprint size={17} /> Runtime evidence
        </summary>
        <pre>
          {JSON.stringify(
            {
              model: d.model,
              sdk: d.sdk,
              run: d.run,
              thread: d.thread,
              session: d.session,
              state: d.state,
              denials: d.denials,
              timestamp: d.timestamp,
              fingerprint: d.fingerprint,
              usage: d.usage,
              turns: d.turns,
            },
            null,
            2,
          )}
        </pre>
      </details>
      <div className="rail left exports">
        <button
          onClick={() => {
            try {
              setShare(link(r));
            } catch (e) {
              say(String(e));
            }
          }}
        >
          <Share2 size={16} /> Share
        </button>
        <button onClick={() => save("toolproof-" + d.run.slice(0, 8), r)}>
          <ArrowDownToLine size={16} /> JSON
        </button>
        <button
          onClick={async () => {
            try {
              say("Preparing PDF…");
              await (await import("./pdf")).pdf([r]);
              say("");
            } catch {
              say("PDF unavailable. Download JSON for the full report.");
            }
          }}
        >
          <FileDown size={16} /> PDF
        </button>
      </div>
      {share && (
        <div className="linkbox">
          <p>
            Anyone with this link can read the prompt, tools, replies and trace.
            This snapshot link cannot be revoked. Check the signature after
            opening it.
          </p>
          <input
            aria-label="Report URL"
            readOnly
            value={share}
            onFocus={(e) => e.target.select()}
          />
          <button
            onClick={async () => {
              try {
                await navigator.clipboard.writeText(share);
                say("Link copied");
              } catch {
                say("Select the URL above to copy it manually.");
              }
            }}
          >
            Copy link
          </button>
        </div>
      )}
      <small role="status">{status}</small>
    </div>
  );
}
export function Results({
  runs,
  experiment,
  edit,
  busy,
  retry,
  prior,
}: {
  runs: Run[];
  experiment?: (r: Run) => void;
  edit?: (c: Input) => void;
  busy: boolean;
  retry?: (r: Run, a: Input) => void;
  prior: Record<string, Run>;
}) {
  const [selected, pick] = useState("");
  const [filter, search] = useState("");
  const rows = runs.filter((r) =>
    [
      r.input.prompt,
      r.report.model,
      r.report.verdict,
      r.input.expected?.name,
      observed(r),
    ]
      .join(" ")
      .toLowerCase()
      .includes(filter.toLowerCase()),
  );
  const active = rows.find((x) => x.report.run === selected) || rows[0];
  return (
    <>
      <Analytics
        runs={runs}
        inspect={(id) => {
          search("");
          pick(id);
          requestAnimationFrame(() =>
            document
              .querySelector(".studio .detail")
              ?.scrollIntoView({ block: "start" }),
          );
        }}
      />
      <div className="board">
        <aside>
          <div className="rail">
            <b>Run history</b>
            <Clock3 size={19} />
          </div>
          <input
            type="search"
            placeholder="Search runs, tools, models…"
            aria-label="Search runs"
            value={filter}
            onChange={(e) => search(e.target.value)}
          />
          <div className="runlist">
            {rows.map((r, i) => (
              <button
                key={i}
                onClick={() => pick(r.report.run)}
                aria-pressed={active === r}
              >
                <span>
                  <i className={r.report.verdict === "pass" ? "ok" : "bad"} />
                  {r.input.policy === "guard" ? "Guard · " : ""}
                  {short(r.report.model)} <b>{seconds(r.report.elapsed)}</b>
                </span>
                {r.input.prompt}
              </button>
            ))}
            {!rows.length && <p>No matching runs.</p>}
          </div>
        </aside>
        {active ? (
          <Detail
            key={active.report.run}
            run={active}
            history={runs}
            experiment={experiment ? () => experiment(active) : undefined}
            edit={edit}
            busy={busy}
            retry={retry ? (a) => retry(active, a) : undefined}
            previous={prior[active.report.run]}
          />
        ) : (
          <div className="detail">
            <h3>Choose a case to start</h3>
            <p>Completed runs and their execution traces appear here.</p>
          </div>
        )}
      </div>
    </>
  );
}
