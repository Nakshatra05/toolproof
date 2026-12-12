import { z } from "zod";
import { audit } from "./diagnostics.ts";
import { record, test, type Run } from "./records.ts";
export const impression = z
  .object({
    case: z.number().int().nonnegative().max(35),
    sample: z.number().int().positive(),
    started: z.string(),
    model: z.string(),
    input: test,
    report: record.shape.report.optional(),
    error: z.string().optional(),
  })
  .refine((x) => !!x.error !== !!x.report);
export type Attempt = z.infer<typeof impression>;
export const dataset = z.array(impression).max(520);
export const fraction = (a: number, b: number) =>
  b ? Math.round((a / b) * 100) + "%" : "—";
export function stats(items: Attempt[]) {
  const completed = items
    .filter((t) => t.report)
    .map((t) => ({ input: t.input, report: t.report! }));
  const pass = completed.filter((r) => r.report.verdict === "pass").length;
  const cases = new Set(items.map((x) => x.case)).size;
  const positives = completed.filter((r) => r.input.expected);
  const negatives = completed.filter((r) => !r.input.expected);
  const memory = completed.filter((r) => r.input.context?.length);
  const checks = completed.map(audit);
  const attempts = checks.filter((t) => t.attempts);
  const id = checks.filter((t) => t.unknownId).length;
  const times = completed.map((r) => r.report.elapsed).sort((a, b) => a - b);
  const median = times.length
    ? (times[Math.floor((times.length - 1) / 2)] +
        times[Math.floor(times.length / 2)]) /
      2
    : 0;
  const stopped = completed.filter(
    (x) => x.report.interceptions?.length,
  ).length;
  return {
    cases,
    pass,
    median,
    completed,
    stopped,
    id,
    attempts: attempts.length,
    total: items.length,
    details: [
      [
        "Exact action",
        positives.filter((r) => r.report.verdict === "pass").length,
        positives.length,
        "Required tool and typed arguments matched with no scoring error.",
      ],
      [
        "Unwanted dispatch",
        negatives.filter((r) => r.report.calls.length).length,
        negatives.length,
        "A probe recorded at least one action on a no-call task.",
      ],
      [
        "Unlisted identifier",
        id,
        attempts.length,
        "An attempted string ID was absent from prior user text. Includes guard stops.",
      ],
      [
        "Follow-up pass",
        memory.filter((r) => r.report.verdict === "pass").length,
        memory.length,
        "All earlier messages stayed idle and the final contract passed.",
      ],
      [
        "Guard intervention",
        stopped,
        completed.filter((r) => r.input.policy === "guard").length,
        "At least one attempt was stopped in a guarded case.",
      ],
      [
        "Completion",
        completed.length,
        items.length,
        "A report came back. This includes failed assertions.",
      ],
    ] as const,
  };
}
export function matched(items: Attempt[], models: string[]) {
  const rows = items.filter((x) => x.report);
  return models.map((m) =>
    rows.filter(
      (x) =>
        x.model === m &&
        models.every((model) =>
          rows.some(
            (y) =>
              y.model === model &&
              y.report?.fingerprint === x.report?.fingerprint &&
              x.report?.sdk === y.report?.sdk &&
              x.sample === y.sample,
          ),
        ),
    ),
  );
}
export function variance(items: Attempt[]) {
  const groups = new Map<string, Set<string>>();
  const tally = new Map<string, number>();
  const key = (x: Attempt) =>
    JSON.stringify([x.case, x.model, x.report?.sdk, x.report?.fingerprint]);
  for (const t of items) {
    if (!t.report) continue;
    const id = key(t);
    const set = groups.get(id) || new Set<string>();
    set.add(t.report.verdict);
    groups.set(id, set);
    tally.set(id, (tally.get(id) || 0) + 1);
  }
  const total = Array.from(tally.values()).filter((n) => n > 1).length;
  const changed = Array.from(groups.values()).filter((v) => v.size > 1).length;
  return {
    total,
    changed,
    unstable: (item: Attempt) => (groups.get(key(item))?.size || 0) > 1,
  };
}
