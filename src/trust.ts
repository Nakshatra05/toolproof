import { canonicalize } from "json-canonicalize";
import type { Run } from "./records";
const pinned =
  "a1f1199d1b5731048739d3f09b1efbba60d28e9e45fde27fe3f0f13467d7ba57";
export const hex = (bytes: ArrayBuffer) =>
  Array.from(new Uint8Array(bytes), (v) =>
    v.toString(16).padStart(2, "0"),
  ).join("");
export const bytes = (s: string) =>
  Uint8Array.from(s.match(/../g) || [], (v) => Number.parseInt(v, 16));
export async function verify(r: Run, publicKey = pinned) {
  const { signature, ...report } = r.report;
  if (!signature) return "Unsigned";
  const body = canonicalize({
    input: { context: [], policy: "observe", ...r.input },
    report,
  });
  try {
    const key = await crypto.subtle.importKey(
      "raw",
      bytes(publicKey),
      "Ed25519",
      false,
      ["verify"],
    );
    const valid = await crypto.subtle.verify(
      "Ed25519",
      key,
      bytes(signature),
      new TextEncoder().encode("toolproof/run/v1\n" + body),
    );
    return valid ? "Verified by Toolproof" : "Invalid signature";
  } catch {
    return "Verification unavailable";
  }
}
