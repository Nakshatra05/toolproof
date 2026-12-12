import { z } from "zod";
import { suite, records } from "./records.ts";
import { hex, bytes } from "./trust.ts";
import { zlibSync, strToU8 } from "fflate";
export const workspace = z.object({
  title: z.string().min(1).max(70),
  saved: z.array(suite).max(100),
  recent: records,
  updated: z.string(),
});
export type Workspace = z.infer<typeof workspace>;
export const generateKey = () =>
  hex(crypto.getRandomValues(new Uint8Array(32)).buffer);
function encoded(data: Uint8Array) {
  let s = "";
  for (let i = 0; i < data.length; i += 8192)
    s += String.fromCharCode(...data.subarray(i, i + 8192));
  return btoa(s);
}
const decode = (s: string) => Uint8Array.from(atob(s), (x) => x.charCodeAt(0));
async function identity(secret: string) {
  if (!/^[a-f0-9]{64}$/.test(secret))
    throw Error("Enter your 64-character workspace key.");
  const password = await crypto.subtle.importKey(
    "raw",
    bytes(secret),
    "HKDF",
    false,
    ["deriveBits"],
  );
  const encoder = new TextEncoder();
  const bits = await crypto.subtle.deriveBits(
    {
      name: "HKDF",
      hash: "SHA-256",
      salt: encoder.encode("toolproof/v1"),
      info: encoder.encode("workspace"),
    },
    password,
    512,
  );
  return {
    key: await crypto.subtle.importKey(
      "raw",
      bits.slice(0, 32),
      "AES-GCM",
      false,
      ["encrypt", "decrypt"],
    ),
    authorization: "Bearer " + hex(bits.slice(32)),
  };
}
async function cloud(
  method: string,
  authorization: string,
  revision?: string,
  cipher?: string,
) {
  const r = await fetch("/api/cloud", {
    method,
    headers: {
      authorization,
      "Content-Type": "application/json",
      ...(revision ? { "If-Match": revision } : {}),
    },
    body: cipher ? JSON.stringify({ cipher }) : undefined,
    cache: "no-store",
    signal: AbortSignal.timeout(25000),
  });
  const data = await r.json().catch(() => ({ error: "Cloud request failed." }));
  if (!r.ok || data.error)
    throw Error(data.error || data.detail || "Cloud request failed.");
  return data;
}
const compress = (data: unknown, limit: number) => {
  const raw = strToU8(JSON.stringify(data));
  if (raw.length > limit)
    throw Error("Snapshot too large. Export or reduce the history first.");
  return new Uint8Array(zlibSync(raw));
};
async function expand(data: Uint8Array<ArrayBuffer>, limit: number) {
  const reader = new Blob([data])
    .stream()
    .pipeThrough(new DecompressionStream("deflate"))
    .getReader();
  let n = 0;
  const chunks: Uint8Array<ArrayBuffer>[] = [];
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    n += value.length;
    if (n > limit) {
      await reader.cancel();
      throw Error("Oversized snapshot.");
    }
    chunks.push(value);
  }
  return JSON.parse(await new Blob(chunks).text());
}
export async function writeCloud(
  secret: string,
  value: Workspace,
  revision?: string,
) {
  const { key, authorization } = await identity(secret);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const data = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv },
    key,
    compress(workspace.parse(value), 4000000),
  );
  const cipher = encoded(new Uint8Array([...iv, ...new Uint8Array(data)]));
  if (cipher.length > 950000)
    throw Error("Workspace exceeds 950 KB compressed.");
  return (await cloud("PUT", authorization, revision, cipher))
    .revision as string;
}
export async function readCloud(secret: string) {
  const { key, authorization } = await identity(secret);
  const { cipher, revision } = await cloud("GET", authorization);
  const data = decode(cipher);
  const plain = await crypto.subtle.decrypt(
    { name: "AES-GCM", iv: data.slice(0, 12) },
    key,
    data.slice(12),
  );
  return {
    revision: (revision as string).replace(/^W\//, ""),
    value: workspace.parse(await expand(new Uint8Array(plain), 4000000)),
  };
}
export async function removeCloud(secret: string, revision: string) {
  const { authorization } = await identity(secret);
  await cloud("DELETE", authorization, revision);
}
export function dashboardURL(recent: Workspace["recent"]) {
  if (!recent.length) throw Error("Choose a view with results first.");
  const payload = encoded(compress(records.parse(recent), 400000));
  if (payload.length > 56000)
    throw Error("Snapshot exceeds the link limit. Export JSON instead.");
  return location.origin + "/dashboard#" + payload;
}
export async function readDashboard(s: string) {
  if (!s || s.length > 56000) throw Error("Invalid snapshot");
  return records.parse(await expand(decode(s), 400000));
}
