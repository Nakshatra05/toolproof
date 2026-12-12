import { useState, useEffect } from "react";
import {
  Play,
  Pause,
  SkipBack,
  StepForward,
  Braces,
  BrainCircuit,
  ShieldCheck,
  MessageCircle,
  LockKeyhole,
} from "lucide-react";
import { verify } from "./trust";
import { audit, comparePolicies } from "./diagnostics";
import { avg, pct, seconds, type Run } from "./records";
export function Signature({ r }: { r: Run }) {
  const [state, set] = useState("Checking…");
  useEffect(() => {
    let live = true;
    set("Checking…");
    verify(r).then((s) => live && set(s));
    return () => {
      live = false;
    };
  }, [r]);
  return (
    <span
      title="A valid signature covers the case and report from the hosted runner. It does not certify model quality."
      className={
        "signature " +
        (state.startsWith("Verified")
          ? "ok"
          : state.startsWith("Invalid")
            ? "bad"
            : "")
      }
    >
      <LockKeyhole size={13} />
      {state}
    </span>
  );
}
export function Findings({
  r,
  history,
  experiment,
  busy,
}: {
  r: Run;
  history: Run[];
  experiment?: () => void;
  busy?: boolean;
}) {
  const a = audit(r),
    groups = comparePolicies(history, r);
  return (
    <div className="diagnosis">
      {a.findings.map((s) => (
        <p key={s}>{s}</p>
      ))}
      {groups.every((g) => g.length > 0) && (
        <div className="policy">
          <h4>Policy comparison</h4>
          <p>Same case, model and SDK. The guard also changes instructions.</p>
          <div className="rail">
            {groups.map((g, i) => (
              <div key={i}>
                <b>{i ? "Guarded" : "Observe"}</b>
                <strong>{pct(g)}</strong>
                <small>
                  {g.filter((x) => x.report.verdict === "pass").length}/
                  {g.length} passed · {avg(g)}
                </small>
                <p>
                  {g.reduce((n, x) => n + x.report.calls.length, 0)} calls ·{" "}
                  {g.reduce(
                    (n, x) => n + (x.report.interceptions?.length || 0),
                    0,
                  )}{" "}
                  stops
                </p>
              </div>
            ))}
          </div>
        </div>
      )}
      {experiment && (
        <button className="trial" disabled={busy} onClick={experiment}>
          Compare policies · 2 runs each <Play size={14} />
        </button>
      )}
    </div>
  );
}
export function Replay({
  run: r,
  index,
  seek,
}: {
  run: Run;
  index: number;
  seek: (n: number) => void;
}) {
  const events = r.report.events;
  const [playing, set] = useState(false);
  const [speed, rate] = useState(1);
  const current = events[index];
  useEffect(() => {
    if (!playing) return;
    if (index >= events.length - 1) {
      set(false);
      return;
    }
    const t = setTimeout(
      () => seek(index + 1),
      Math.min(1250, Math.max(410, events[index + 1].ms - current.ms)) / speed,
    );
    return () => clearTimeout(t);
  }, [playing, speed, index, events, current, seek]);
  if (!current) return null;
  const stage =
    current.label === "Turn returned"
      ? 3
      : current.call
        ? 2
        : current.label.startsWith("Model") || current.label.includes("Gateway")
          ? 1
          : 0;
  const blocked = current.label === "Policy stopped dispatch";
  return (
    <div className="player">
      <div className="route3d">
        {(
          [
            ["Input", Braces],
            ["Model", BrainCircuit],
            [blocked ? "Stopped" : "Probe", ShieldCheck],
            ["Reply", MessageCircle],
          ] as const
        ).map(([label, Icon], i) => (
          <div
            key={label}
            className={i === stage ? "current " + (blocked ? "halt" : "") : ""}
          >
            <div>
              <Icon />
            </div>
            <small>{label}</small>
          </div>
        ))}
      </div>
      <div className="rail">
        <b>
          {index + 1}/{events.length} · {current.label}
        </b>
        <code>+{seconds(current.ms)}</code>
      </div>
      <input
        aria-label="Event position"
        type="range"
        min={0}
        max={events.length - 1}
        value={index}
        onChange={(e) => {
          set(false);
          seek(+e.target.value);
        }}
      />
      <div className="rail">
        <div className="rail left">
          <button
            aria-label="Rewind"
            onClick={() => {
              set(false);
              seek(0);
            }}
          >
            <SkipBack size={17} />
          </button>
          <button
            onClick={() => {
              if (!playing && index === events.length - 1) seek(0);
              set(!playing);
            }}
          >
            {playing ? <Pause size={17} /> : <Play size={17} />}
            {playing ? "Pause" : "Play trace"}
          </button>
          <button
            aria-label="Next event"
            onClick={() => {
              set(false);
              seek(Math.min(index + 1, events.length - 1));
            }}
          >
            <StepForward size={17} />
          </button>
        </div>
        <button onClick={() => rate(speed === 1 ? 2 : 1)}>
          Condensed · {speed}×
        </button>
      </div>
    </div>
  );
}
