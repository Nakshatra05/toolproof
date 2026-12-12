import { useEffect, useState } from "react";
import { Activity } from "lucide-react";
import { short, seconds } from "./records";

type Route = {
  model: string;
  attempts: number;
  reports: number;
  last: number;
  median: number | null;
};
export function Capacity() {
  const [rows, set] = useState<Route[]>([]);
  const [note, say] = useState("Checking runner history…");
  useEffect(() => {
    const stop = new AbortController();
    async function read() {
      try {
        const r = await fetch("/api/capacity", { signal: stop.signal });
        const result = await r.json();
        if (!r.ok || !Array.isArray(result)) throw Error();
        set(result);
        say("No recent results. Start a run to check the route.");
      } catch {
        set([]);
        say("Route history unavailable. You can still try a run.");
      }
    }
    read();
    const timer = setInterval(read, 60000);
    return () => {
      clearInterval(timer);
      stop.abort();
    };
  }, []);
  return (
    <details className="capacity">
      <summary>
        <Activity size={17} />
        Runner history · last hour{" "}
        <span>
          {rows.length
            ? rows
                .map((r) => short(r.model) + " " + r.reports + "/" + r.attempts)
                .join(" · ")
            : note}
        </span>
      </summary>
      <p>
        Completed reports, including mismatches, among the latest 60 measured
        runs. Updated every minute.
      </p>
      {rows.map((r) => (
        <p key={r.model}>
          <b>{short(r.model)}</b> · {r.reports} reports ·{" "}
          {r.attempts - r.reports} unavailable ·{" "}
          {r.median !== null
            ? "Median " + seconds(r.median)
            : "No latency data"}{" "}
          · Latest {new Date(r.last).toLocaleTimeString()}
        </p>
      ))}
    </details>
  );
}
