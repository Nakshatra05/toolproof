import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { records, suite, link, readLink, execute } from "../src/records.ts";
import { deflateSync } from "node:zlib";
const json = (name) =>
  JSON.parse(
    readFileSync(new URL("../public/" + name + ".json", import.meta.url)),
  );
const list = records.parse(json("recordings"));
globalThis.location = new URL("https://toolproof-plum.vercel.app/");
test("all curated cases match the editor contract", () => {
  assert.equal(suite.parse(json("benchmark")).cases.length, 36);
});
test("recorded reports survive URL fragment sharing", async () => {
  for (const r of list) {
    globalThis.location = new URL(link(r));
    assert.deepEqual(await readLink(), r);
  }
});
test("invalid and oversize shared reports fail closed", async () => {
  for (const data of ["{}", "x".repeat(120001)]) {
    location.hash = deflateSync(data).toString("base64url");
    await assert.rejects(readLink);
  }
});
test("stream handles a real report across chunk boundaries", async (t) => {
  const r = list[0];
  const body =
    JSON.stringify(r.report.events[0]) +
    "\n" +
    JSON.stringify({ report: r.report }) +
    "\n";
  t.mock.method(
    globalThis,
    "fetch",
    async () =>
      new Response(
        new ReadableStream({
          start(controller) {
            for (let i = 0; i < body.length; i += 71)
              controller.enqueue(
                new TextEncoder().encode(body.slice(i, i + 71)),
              );
            controller.close();
          },
        }),
      ),
  );
  let tick = "";
  assert.deepEqual(
    await execute(r.input, r.report.model, (s) => (tick = s)),
    r,
  );
  assert.ok(tick.includes(r.report.events[0].label));
});
