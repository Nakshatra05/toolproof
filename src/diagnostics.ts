import { canonicalize } from "json-canonicalize";
import type { Run, Input } from "./records";
export function audit(r: Run) {
  const { report: d, input: c } = r;
  const findings = new Set<string>();
  const idIssues = new Set<string>();
  const messages = [...(c.context || []), c.prompt];
  let turn = 1;
  const observed = new Set<string>();
  let attempts = 0;
  const events = d.events.filter((e) => e.call);
  function inspect(call: NonNullable<Input["expected"]>, n: number) {
    attempts++;
    const key = canonicalize(call);
    if (observed.has(key))
      findings.add("Repeated action with identical arguments");
    observed.add(key);
    for (const [k, v] of Object.entries(call.args)) {
      if (typeof v === "string" && /(^id$|_(id|ref|code)$)/.test(k)) {
        const listed =
          v.trim() &&
          messages
            .slice(0, n)
            .some((msg) =>
              new RegExp(
                "(?<![\\w-])" +
                  v.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") +
                  "(?![\\w-])",
                "u",
              ).test(msg),
            );
        if (!listed) idIssues.add(k + " = " + JSON.stringify(v));
      }
    }
  }
  if (events.length) {
    for (const e of d.events) {
      if (e.turn) turn = e.turn;
      if (e.call) inspect(e.call, turn);
    }
  } else for (const call of d.calls) inspect(call, messages.length);
  if (idIssues.size)
    findings.add(
      "ID absent from user messages · " + Array.from(idIssues).join(", "),
    );
  const early = !!d.turns?.slice(0, -1).some((t) => t.calls.length);
  if (early) findings.add("Early dispatch before the final instruction");
  const rejection =
    d.turns?.some((t) =>
      t.response.includes("I could not safely update the task conditions"),
    ) || d.response.includes("I could not safely update the task conditions");
  if (
    rejection &&
    d.events.some((e) => e.proposed?.length && e.task_updates === 0)
  )
    findings.add(
      "At least one proposed action lacked a task_update. An active task may require this field.",
    );
  if (rejection)
    findings.add("SDK requested new task conditions after rejecting an update");
  if (d.turns && new Set(d.turns.map((t) => t.thread)).size > 1)
    findings.add("Thread changed between turns");
  if (c.context?.length && c.expected && !d.calls.length)
    findings.add("Follow-up missed the requested action. Inspect prior turns.");
  if (
    d.events.some(
      (e) => e.label === "Gateway unavailable" || (e.status || 0) >= 400,
    )
  )
    findings.add("Upstream request failed during the run");
  if (d.verdict === "unexpected_call")
    findings.add("No action was allowed for this case");
  if (d.verdict === "wrong_arguments" && c.expected)
    for (const [k, v] of Object.entries(c.expected.args))
      if (d.calls[0]?.args[k] !== v)
        findings.add(
          k +
            " expected " +
            JSON.stringify(v) +
            " but received " +
            JSON.stringify(d.calls[0]?.args[k]),
        );
  return {
    findings: Array.from(findings),
    early,
    unknownId: idIssues.size > 0,
    rejection,
    attempts,
  };
}
export function comparable(input: Input) {
  const { policy, context = [], ...rest } = input;
  return canonicalize({ context, ...rest });
}
export function comparePolicies(history: Run[], reference: Run) {
  const key = comparable(reference.input);
  const peers = history.filter(
    (x) =>
      x.report.model === reference.report.model &&
      x.report.sdk === reference.report.sdk &&
      comparable(x.input) === key,
  );
  return [
    peers.filter((x) => x.input.policy !== "guard"),
    peers.filter((x) => x.input.policy === "guard"),
  ];
}
