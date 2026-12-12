import { useEffect, useRef } from "react";
import type { Run } from "./records";
import "./map.css";

type Event = Run["report"]["events"][number];
const lanes = ["Agent", "Model", "Policy", "Probe"];
function lane(e: Event) {
  if (e.label === "Policy stopped dispatch") return 2;
  if (e.call) return 3;
  if (e.label.startsWith("Model") || e.label.includes("Gateway")) return 1;
  return 0;
}
function description(e: Event, r: Run) {
  if (e.reason) return e.reason;
  if (e.call)
    return (
      e.call.name +
      "(" +
      Object.entries(e.call.args)
        .map(([k, v]) => k + " = " + JSON.stringify(v))
        .join(", ") +
      ")"
    );
  if (e.proposed?.length)
    return (
      "Proposed " +
      e.proposed.join(", ") +
      ". A proposal can still be rejected before dispatch."
    );
  if (e.label === "Starting agent turn")
    return [...(r.input.context || []), r.input.prompt][(e.turn || 1) - 1];
  if (e.label === "Turn returned")
    return r.report.turns?.[(e.turn || 1) - 1]?.response || r.report.response;
  if (e.tools?.length) return "Offered " + e.tools.join(", ");
  if (e.status)
    return (
      "Provider returned HTTP " +
      e.status +
      (e.duration ? " in " + e.duration + " ms" : "")
    );
  return e.label;
}
export function ExecutionMap({
  run: r,
  index,
  seek,
}: {
  run: Run;
  index: number;
  seek: (n: number) => void;
}) {
  const events = r.report.events,
    current = events[index];
  const panel = useRef<HTMLDivElement>(null);
  const x = (i: number) => 25 + i * 49;
  const y = (e: Event) => 24 + lane(e) * 44;
  useEffect(() => {
    const el = panel.current;
    if (
      el &&
      (x(index) > el.scrollLeft + el.clientWidth - 24 ||
        x(index) < el.scrollLeft + 24)
    )
      el.scrollLeft = Math.max(0, x(index) - el.clientWidth / 2);
  }, [index]);
  return (
    <div className="mapView">
      <div className="tracks">
        <div className="axis">
          {lanes.map((l, i) => (
            <span key={l} data-lit={lane(current) === i}>
              {l}
            </span>
          ))}
        </div>
        <div className="trackScroll" ref={panel}>
          <div
            style={{ width: Math.max(60, events.length * 49) }}
            className="trackCanvas"
          >
            <svg width="100%" height="180" aria-hidden="true">
              {lanes.map((l, i) => (
                <path
                  key={l}
                  d={"M0 " + (24 + 44 * i) + " h" + events.length * 49}
                  stroke="#504b61"
                  strokeDasharray="3 5"
                />
              ))}
              {events.slice(1).map((e, i) => (
                <path
                  key={i}
                  className={i < index ? "litPath" : ""}
                  fill="none"
                  stroke={i < index ? "#d0fb66" : "#7c748b"}
                  strokeWidth="2.5"
                  d={`M${x(i)},${y(events[i])} C${x(i) + 25},${y(events[i])} ${x(i) + 24},${y(e)} ${x(i + 1)},${y(e)}`}
                />
              ))}
            </svg>
            {events.map((e, i) => (
              <button
                key={i}
                type="button"
                className={"pin lane" + lane(e)}
                style={{ left: x(i), top: y(e) }}
                title={e.label + " · " + e.ms + " ms"}
                aria-label={"Event " + (i + 1) + " · " + e.label}
                aria-pressed={i === index}
                onClick={() => seek(i)}
              >
                {i + 1}
              </button>
            ))}
          </div>
        </div>
      </div>
      <div className="mapFocus">
        <strong>{lanes[lane(current)]}</strong>
        <span>{description(current, r)}</span>
      </div>
    </div>
  );
}
