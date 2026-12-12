import { get, put, BlobPreconditionFailedError } from "@vercel/blob";
import { createHmac, timingSafeEqual } from "node:crypto";

const key = "observatory/capacity-v1.json";
export function nextLedger(data, entry, now) {
  const window = Math.floor(now / 60000);
  const counts = window === data.window ? { ...data.counts } : {};
  const recent = (data.recent || []).filter((row) => row.at > now - 3600000);
  if (entry.kind === "start") {
    if (
      (counts[entry.id] || 0) >= 10 ||
      Object.values(counts).reduce((x, y) => x + y, 0) >= 60
    )
      return null;
    counts[entry.id] = (counts[entry.id] || 0) + 1;
  } else {
    recent.unshift({ at: now, model: entry.model, ok: entry.ok, ms: entry.ms });
  }
  return { window, counts, recent: recent.slice(0, 60) };
}
export function summarize(data, now) {
  const recent = (data.recent || []).filter((r) => r.at > now - 3600000);
  return Array.from(new Set(recent.map((r) => r.model)), (model) => {
    const rows = recent.filter((r) => r.model === model);
    const durations = rows
      .filter((r) => r.ok)
      .map((r) => r.ms)
      .sort((a, b) => a - b);
    return {
      model,
      reports: durations.length,
      attempts: rows.length,
      last: rows[0].at,
      median: durations.length
        ? durations[Math.floor((durations.length - 1) / 2)]
        : null,
    };
  });
}
export default async function meter(req, res) {
  const read = req.method === "GET";
  if (!read && req.method !== "POST") return res.status(405).end();
  res.setHeader(
    "Cache-Control",
    read ? "public, s-maxage=30" : "private, no-store",
  );
  if (!read) {
    const secret = process.env.CRON_SECRET;
    const message = req.body?.message;
    if (!secret || typeof message !== "string" || message.length > 500)
      return res.status(403).end();
    const expected = createHmac("sha256", secret)
      .update("meter/v1/" + message)
      .digest();
    const actual = Buffer.from(String(req.body?.signature || ""), "hex");
    if (actual.length !== expected.length || !timingSafeEqual(actual, expected))
      return res.status(403).end();
  }
  try {
    const entry = read ? null : JSON.parse(req.body.message);
    if (!read && !(Math.abs(Date.now() - entry.at) < 30000))
      return res.status(403).end();
    for (let i = 0; i < 4; i++) {
      const saved = await get(key, { access: "private", useCache: false });
      const data = saved ? await new Response(saved.stream).json() : {};
      if (read) return res.status(200).json(summarize(data, Date.now()));
      const next = nextLedger(data, entry, Date.now());
      if (!next) return res.status(429).end();
      try {
        await put(key, JSON.stringify(next), {
          access: "private",
          addRandomSuffix: false,
          allowOverwrite: !!saved,
          ...(saved ? { ifMatch: saved.blob.etag.replace(/^W\//, "") } : {}),
          contentType: "application/json",
        });
        return res.status(204).end();
      } catch (e) {
        if (!(
          e instanceof BlobPreconditionFailedError ||
          /already exists/i.test(e.message)
        ))
          throw e;
      }
    }
  } catch {}
  return res.status(503).end();
}
