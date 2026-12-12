import { get, put, del, BlobPreconditionFailedError } from "@vercel/blob";
import { createHash } from "node:crypto";
const hits = new Map();
function admit(ip) {
  const now = Date.now();
  if (hits.size >= 2000)
    for (const [k, v] of hits) if (v.until <= now) hits.delete(k);
  if (!hits.has(ip) && hits.size >= 2000) return false;
  const row = hits.get(ip);
  if (!row || row.until <= now) {
    hits.set(ip, { n: 1, until: now + 60000 });
    return true;
  }
  return ++row.n <= 12;
}
export default async function workspace(req, res) {
  res.setHeader("Cache-Control", "private, no-store");
  const fail = (code, error) => res.status(code).json({ error });
  if (!process.env.BLOB_READ_WRITE_TOKEN)
    return fail(503, "Cloud storage is unavailable.");
  if (
    !admit(
      req.headers["x-vercel-forwarded-for"] ||
        req.socket?.remoteAddress ||
        "unknown",
    )
  )
    return fail(429, "Try again in a minute.");
  const auth = /^Bearer ([0-9a-f]{64})$/.exec(req.headers.authorization || "");
  if (!auth) return fail(401, "Enter a workspace key.");
  const id = createHash("sha256").update(auth[1]).digest("hex");
  const path = "workspace/v1/" + id + ".bin";
  const match = req.headers["if-match"];
  if (
    match !== undefined &&
    (typeof match !== "string" || !/^"?[a-zA-Z0-9-]{8,120}"?$/.test(match))
  )
    return fail(400, "Invalid revision.");
  try {
    if (req.method === "GET") {
      const result = await get(path, { access: "private", useCache: false });
      if (!result) return fail(404, "No workspace found for this key.");
      return res
        .status(200)
        .json({
          cipher: await new Response(result.stream).text(),
          revision: result.blob.etag,
        });
    }
    if (req.method === "DELETE" && match) {
      await del(path, { ifMatch: match });
      return res.status(200).json({ deleted: true });
    }
    if (req.method !== "PUT") return fail(405, "Unsupported operation.");
    const cipher = req.body?.cipher;
    if (
      typeof cipher !== "string" ||
      cipher.length > 950000 ||
      cipher.length < 50 ||
      !/^[0-9A-Za-z+/]+=*$/.test(cipher)
    )
      return fail(400, "Invalid workspace or snapshot exceeds 950 KB.");
    const result = await put(path, cipher, {
      access: "private",
      addRandomSuffix: false,
      allowOverwrite: !!match,
      ...(match ? { ifMatch: match } : {}),
      contentType: "application/octet-stream",
    });
    return res.status(200).json({ revision: result.etag });
  } catch (e) {
    if (
      e instanceof BlobPreconditionFailedError ||
      /already exists/i.test(e.message)
    )
      return fail(
        409,
        "Another save changed this workspace. Reopen before saving.",
      );
    return fail(503, "Storage request failed. Local data is unchanged.");
  }
}
