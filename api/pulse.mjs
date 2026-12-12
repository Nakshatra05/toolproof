import { get, put } from "@vercel/blob";
import { timingSafeEqual } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
const history = "observatory/order-v1.json";
async function load() {
  const data = await get(history, { access: "private", useCache: false });
  return data
    ? {
        list: await new Response(data.stream).json(),
        etag: data.blob.etag.replace(/^W\//, ""),
      }
    : { list: [] };
}
export default async function pulse(req, res) {
  if (req.method !== "GET") return res.status(405).end();
  const header = Buffer.from(req.headers.authorization || "");
  const secret = Buffer.from("Bearer " + (process.env.CRON_SECRET || ""));
  const valid =
    !!process.env.CRON_SECRET &&
    header.length === secret.length &&
    timingSafeEqual(header, secret);
  if (header.length && !valid) return res.status(401).end();
  try {
    const { list, etag } = await load();
    if (!valid) {
      res.setHeader(
        "Cache-Control",
        "public, s-maxage=300, stale-while-revalidate=60",
      );
      return res.status(200).json(list);
    }
    res.setHeader("Cache-Control", "private, no-store");
    const started = new Date().toISOString();
    if (list[0]?.started.slice(0, 10) === started.slice(0, 10))
      return res.status(200).json({ skipped: true });
    const host = process.env.VERCEL_PROJECT_PRODUCTION_URL;
    if (!host || !/^[a-z0-9.-]+$/i.test(host)) return res.status(503).end();
    const input = JSON.parse(
      readFileSync(join(process.cwd(), "public/order.json"), "utf-8"),
    );
    const item = { started, input };
    try {
      const r = await fetch("https://" + host + "/api/run", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(input),
        redirect: "error",
        signal: AbortSignal.timeout(153000),
      });
      if (r.ok) {
        const report = await r.json();
        if (report.signature) item.report = report;
        else item.error = "Unsigned response";
      } else item.error = "HTTP " + r.status;
    } catch {
      item.error = "Runner unavailable";
    }
    await put(history, JSON.stringify([item, ...list].slice(0, 30)), {
      access: "private",
      addRandomSuffix: false,
      contentType: "application/json",
      allowOverwrite: !!etag,
      ...(etag ? { ifMatch: etag } : {}),
    });
    return res
      .status(200)
      .json({ timestamp: started, result: item.report?.verdict || item.error });
  } catch {
    return res.status(503).json({ error: "Daily results unavailable" });
  }
}
