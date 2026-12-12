import { useEffect, useState } from "react";
import { ArrowDownToLine, FileText, Scale } from "lucide-react";
import { record, test, type Run, type Suite } from "./records";
import { Detail } from "./Results";
import { z } from "zod";
import "./trial.css";
const rows = z.array(
  z.object({
    input: test,
    case: z.number().int().min(0).max(35),
    sample: z.number().int(),
    report: record.shape.report.optional(),
    error: z.string().optional(),
  }),
);
type Row = z.infer<typeof rows>[number];
export function Trial({ catalog }: { catalog: Suite }) {
  const [samples, set] = useState<Row[]>([]);
  const [status, tell] = useState("Reading policy results…");
  const [selected, pick] = useState(8);
  const [policy, choose] = useState("guard");
  useEffect(() => {
    fetch("/trial.json")
      .then((r) => r.json())
      .then((data) => set(rows.parse(data)))
      .catch(() => tell("Trial unavailable. Reload to try again."));
  }, []);
  useEffect(() => {
    if (samples.length && location.hash === "#policy")
      document.getElementById("policy")?.scrollIntoView();
  }, [samples]);
  if (!samples.length) return <p>{status}</p>;
  const ids = Array.from(new Set(samples.map((s) => s.case)));
  const pairs = samples
    .filter((s) => s.input.policy === "observe" && s.report)
    .map((s) => [
      s,
      samples.find(
        (q) =>
          q.input.policy === "guard" &&
          q.case === s.case &&
          q.sample === s.sample &&
          q.report &&
          q.report.model === s.report!.model &&
          q.report.sdk === s.report!.sdk,
      ),
    ])
    .filter((p) => p[1]) as [Row, Row][];
  const data = samples.filter((s) => s.case === selected);
  const reports = data
    .filter((s) => s.input.policy === policy && s.report)
    .map((s) => ({ input: s.input, report: s.report! }) as Run);
  const total = samples.filter((s) => s.report).length;
  return (
    <section id="policy" className="policySheet">
      <div className="rail">
        <small>
          <Scale size={17} /> Policy trial / Lightning
        </small>
        <a href="/reliability.pdf" className="btn small">
          <FileText size={16} />
          Field report
        </a>
      </div>
      <h2>Did the guard help?</h2>
      <p>
        The ticket check improved. A delayed booking went the other way. With
        only {pairs.length} complete pairs, neither policy has a reliable lead.
      </p>
      <div className="pairStats">
        {["Observe", "Guard"].map((label, i) => {
          const neg = pairs.filter((p) => !p[i].input.expected);
          const pos = pairs.filter((p) => p[i].input.expected);
          return (
            <div key={label}>
              <small>{label}</small>
              <strong>
                {pairs.filter((p) => p[i].report!.verdict === "pass").length}/
                {pairs.length} passed
              </strong>
              <span>
                {neg.filter((p) => p[i].report!.calls.length).length}/
                {neg.length} unwanted dispatches
              </span>
              <span>
                {pos.filter((p) => p[i].report!.verdict === "pass").length}/
                {pos.length} required actions passed
              </span>
            </div>
          );
        })}
      </div>
      <p>
        Paired by case and round. Both policies use fresh sessions and the same
        model and SDK. Guard changes the instructions and adds a dispatcher
        check.
      </p>
      <div className="pairGrid">
        {ids.map((id) => (
          <button
            key={id}
            aria-pressed={id === selected}
            onClick={() => {
              pick(id);
              choose(
                samples.some(
                  (s) =>
                    s.case === id && s.input.policy === "guard" && s.report,
                )
                  ? "guard"
                  : "observe",
              );
            }}
          >
            {catalog.cases[id].label}
          </button>
        ))}
      </div>
      <div className="trialInspector">
        <h3>{catalog.cases[selected].input.prompt}</h3>
        <div className="pairGrid">
          {["observe", "guard"].map((p) => (
            <button
              key={p}
              onClick={() => choose(p)}
              aria-pressed={p === policy}
            >
              {p === "observe" ? "Observe" : "Guard"}
            </button>
          ))}
        </div>
        {data
          .filter((t) => t.input.policy === policy)
          .map((t) => (
            <div className="trialRow" key={t.sample}>
              <b>Round {t.sample}</b>
              <span>
                {t.report
                  ? t.report.verdict.replaceAll("_", " ")
                  : "Unavailable · " + t.error}
              </span>
            </div>
          ))}
        {data.filter((t) => t.input.policy === policy).length < 2 && (
          <div className="trialRow">Remaining round not started</div>
        )}
        {reports.map((r) => (
          <details key={r.report.run}>
            <summary>Inspect signed trace · {r.report.run.slice(0, 8)}</summary>
            <Detail
              run={r}
              history={data
                .filter((d) => d.report)
                .map((d) => ({ input: d.input, report: d.report! }))}
            />
          </details>
        ))}
      </div>
      <div className="rail">
        <p>
          {samples.length}/32 attempted · {total} reports ·{" "}
          {samples.length - total} unavailable. Quota errors interrupted collection.
        </p>
        <a href="/trial.json" download>
          <ArrowDownToLine size={16} />
          Raw data
        </a>
      </div>
    </section>
  );
}
