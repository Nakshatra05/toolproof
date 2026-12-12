import { z } from "zod";
import { zlibSync, strToU8 } from "fflate";
const text = z.string();
const name = text.regex(/^[a-z][a-z0-9_]{0,39}$/);
const call = z
  .object({
    name,
    args: z.record(name, z.union([text, z.number(), z.boolean()])),
  })
  .strict();
const tool = z
  .object({
    name,
    description: text.min(1).max(300),
    params: z
      .array(
        z
          .object({
            name,
            type: z.enum(["string", "integer", "number", "boolean"]),
            description: text.max(300),
          })
          .strict(),
      )
      .max(10),
  })
  .strict();
export const test = z
  .object({
    prompt: text.min(1).max(1600),
    context: z.array(text.min(1).max(500)).max(2).optional(),
    policy: z.enum(["guard", "observe"]).optional(),
    tools: z.array(tool).min(1).max(8),
    expected: call.nullable(),
  })
  .strict()
  .refine((t) => {
    const e = t.expected;
    if (
      !t.prompt.trim() ||
      new Set(t.tools.map((a) => a.name)).size !== t.tools.length ||
      t.tools.some(
        (a) => new Set(a.params.map((p) => p.name)).size !== a.params.length,
      )
    )
      return false;
    if (!e) return true;
    const target = t.tools.find((a) => a.name === e.name);
    return (
      !!target &&
      target.params.length === Object.keys(e.args).length &&
      target.params.every((p) =>
        p.type === "integer"
          ? Number.isInteger(e.args[p.name])
          : typeof e.args[p.name] === p.type,
      )
    );
  }, "Check for duplicate tools, missing arguments or incorrect types.");
export const suite = z.object({
  title: text.min(1).max(80),
  cases: z
    .array(
      z.object({
        label: text.min(1).max(100),
        category: text.min(1).max(48),
        input: test,
      }),
    )
    .min(1)
    .max(80),
});
export type Suite = z.infer<typeof suite>;
export type Input = z.infer<typeof test>;
const event = z.object({
  label: text,
  ms: z.number(),
  tools: z.array(text).optional(),
  proposed: z.array(text).optional(),
  task_updates: z.number().nullish(),
  index: z.number().optional(),
  status: z.number().optional(),
  duration: z.number().optional(),
  reason: text.nullish(),
  call: call.optional(),
  turn: z.number().optional(),
  run: text.optional(),
  session: text.optional(),
});
export const record = z.object({
  input: test,
  report: z.object({
    sdk: text,
    model: text,
    run: text,
    session: text,
    thread: text.nullish(),
    trace: text.nullish(),
    fingerprint: text,
    instructions_sha256: text.optional(),
    signature: text.regex(/^[a-f0-9]{128}$/).optional(),
    elapsed: z.number().nonnegative(),
    timestamp: text,
    verdict: text,
    state: text.nullish(),
    response: text,
    calls: z.array(call),
    denials: z.array(text),
    interceptions: z.array(event).optional(),
    usage: z.record(text, z.number()),
    events: z.array(event).max(200),
    turns: z
      .array(
        z.object({
          prompt: text,
          response: text,
          run: text,
          thread: text.nullish(),
          state: text.nullish(),
          calls: z.array(call),
        }),
      )
      .max(3)
      .optional(),
  }),
});
export type Run = z.infer<typeof record>;
export const records = z.array(record).max(120);
export function save(name: string, data: unknown) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(
    new Blob([JSON.stringify(data, null, 2)], { type: "application/json" }),
  );
  a.download = name + ".json";
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 30000);
}
export const short = (s: string) =>
  s
    .replace("nvidia/nemotron-", "")
    .replace(":free", "")
    .replace("3.5-", "")
    .replace(/-/g, " ");
export const show = (c: Input["expected"]) =>
  c
    ? c.name +
      "(" +
      Object.entries(c.args)
        .map(([k, v]) => k + "=" + JSON.stringify(v))
        .join(", ") +
      ")"
    : "No call";
export const seconds = (v: number) => (v / 1000).toFixed(1) + "s";
export const pct = (a: Run[]) =>
  a.length
    ? Math.round(
        (100 * a.filter((x) => x.report.verdict === "pass").length) / a.length,
      ) + "%"
    : "—";
export const avg = (a: Run[]) =>
  a.length
    ? seconds(a.reduce((p, x) => p + x.report.elapsed, 0) / a.length)
    : "—";
export const observed = (r: Run) =>
  r.report.calls.map(show).join("\n") || "No call";
export function advice(r: Run) {
  const v = r.report.verdict;
  if (v === "pass")
    return r.report.interceptions?.length
      ? "The guard stopped a proposed action. The dispatch contract passed, but the model still tried to act."
      : "The dispatch matched this case. Repeat it to check consistency across fresh sessions.";
  if (v === "unexpected_call")
    return r.input.policy === "guard"
      ? "The guard allowed this call. Check whether the user authorized the action. A literal ID alone cannot prove consent."
      : "An action ran when the agent should have waited. Try the ID guard. It rejects string IDs missing from user messages and stops second actions.";
  if (v === "multiple_calls")
    return "More than one action ran. Retest with the single-action guard and check for intercepted retries.";
  if (v === "premature_call")
    return "An earlier message triggered an action. Make the wait instruction explicit and check the first turn.";
  if (v === "missing_call")
    return r.input.context?.length
      ? "No final action was recorded. Check thread continuity and try restating the earlier identifier in the final request."
      : "The intended action never reached its handler. Check the tools offered and clarify when this tool applies.";
  if (v === "blocked" || v === "unverified")
    return "Inspect denials, tool errors and the final runtime state before changing the case.";
  return "Check each typed value and distinguish similar tools in their descriptions. Retest with the same expectation.";
}
export function link(r: Run) {
  const bytes = strToU8(JSON.stringify(r));
  if (bytes.length > 120000)
    throw Error("Report too large to link. Export JSON instead.");
  const compressed = zlibSync(bytes);
  if (compressed.length > 11000)
    throw Error("Link too long. Export JSON instead.");
  return (
    location.origin +
    "/report#" +
    btoa(String.fromCharCode(...compressed))
      .replaceAll("+", "-")
      .replaceAll("/", "_")
  );
}
export async function readLink() {
  const token = location.hash.slice(1);
  if (!token || token.length > 16000) throw Error();
  const bytes = Uint8Array.from(
    atob(token.replaceAll("-", "+").replaceAll("_", "/")),
    (c) => c.charCodeAt(0),
  );
  const reader = new Blob([bytes])
    .stream()
    .pipeThrough(new DecompressionStream("deflate"))
    .getReader();
  const buf = new Uint8Array(120000);
  let n = 0;
  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    if (n + value.length > buf.length) {
      await reader.cancel();
      throw Error();
    }
    buf.set(value, n);
    n += value.length;
  }
  return record.parse(JSON.parse(new TextDecoder().decode(buf.subarray(0, n))));
}
export async function execute(
  input: Input,
  model: string,
  tick: (s: string) => void,
) {
  const res = await fetch("/api/run", {
    method: "POST",
    body: JSON.stringify({ ...input, model }),
    headers: {
      "Content-Type": "application/json",
      Accept: "application/x-ndjson",
    },
    signal: AbortSignal.timeout(170000),
  });
  if (!res.ok || !res.body)
    throw Error((await res.json()).detail || "Service unavailable");
  const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();
  let pending = "";
  while (true) {
    const { done, value } = await reader.read();
    if (done) throw Error("The run ended without a report.");
    const lines = (pending + value).split("\n");
    pending = lines.pop()!;
    for (const line of lines) {
      const e = JSON.parse(line);
      if (e.error) throw Error(e.error);
      if (e.report) return record.parse({ input, report: e.report });
      tick(
        e.label +
          (e.index ? " #" + e.index : "") +
          (typeof e.ms === "number" ? " · " + seconds(e.ms) : ""),
      );
    }
  }
}
