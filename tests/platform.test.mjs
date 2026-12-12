import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { records } from "../src/records.ts";
import { audit, comparePolicies } from "../src/diagnostics.ts";
import { dataset, stats, matched, variance } from "../src/insights.ts";
import { verify } from "../src/trust.ts";
import {
  writeCloud,
  readCloud,
  generateKey,
  dashboardURL,
  readDashboard,
} from "../src/cloud.ts";
import { repository, findTools, readTools } from "../src/github.ts";
const read = (k) =>
  JSON.parse(
    readFileSync(new URL("../public/" + k + ".json", import.meta.url)),
  );
const runs = records.parse(read("recordings"));
const archive = dataset.parse(read("observations"));
test("signed room investigation distinguishes a guard stop from a passing action", async () => {
  const [before, after] = records.parse(read("room-investigation"));
  for (const x of [before, after])
    assert.equal(await verify(x), "Verified by Toolproof");
  assert.equal(before.report.verdict, "premature_call");
  assert.equal(audit(before).early, true);
  assert.equal(after.report.verdict, "blocked");
  assert.equal(after.report.interceptions.length, 2);
  assert.equal(after.report.calls.length, 0);
});
test("repeatability keeps distinct model versions apart", () => {
  const row = archive.find((x) => x.report);
  const different = structuredClone(row);
  different.report.verdict = "changed";
  assert.equal(variance([row, different]).changed, 1);
  different.report.sdk = "another";
  assert.equal(variance([row, different]).total, 0);
});
globalThis.location = new URL("https://toolproof-plum.vercel.app/");
test("36 case catalog and archived inputs agree", () => {
  const cases = read("benchmark").cases;
  const keys = new Set();
  for (const row of archive) {
    assert.deepEqual(row.input, cases[row.case].input);
    const k = JSON.stringify([row.model, row.sample, row.case]);
    assert.ok(!keys.has(k));
    keys.add(k);
    if (row.report) assert.equal(row.report.model, row.model);
  }
  assert.equal(stats(archive).cases, 36);
});
test("signed production traces verify. Changing the outcome invalidates the signature", async () => {
  const signed = archive.filter((x) => x.report?.signature);
  assert.ok(signed.length);
  for (const entry of signed)
    assert.equal(await verify(entry), "Verified by Toolproof");
  const row = structuredClone(signed[0]);
  row.report.verdict = "forged";
  assert.equal(await verify(row), "Invalid signature");
  assert.equal(await verify(runs[0]), "Unsigned");
});
test("errors are not passes, mismatch samples are never paired", () => {
  const r = archive.find((x) => x.report);
  const failed = { ...r, report: undefined, error: "HTTP 502" };
  const metrics = stats([r, failed]);
  assert.equal(metrics.completed.length, 1);
  assert.equal(metrics.total, 2);
  const b = { ...r, model: "comparison", sample: r.sample + 1 };
  assert.deepEqual(matched([r, b], [r.model, b.model]), [[], []]);
  b.sample = r.sample;
  assert.deepEqual(
    matched([r, b], [r.model, b.model]).map((x) => x.length),
    [1, 1],
  );
});
test("debugger counts unlisted arguments on both sides of the guard", () => {
  assert.ok(audit(runs[0]).unknownId);
  assert.ok(audit(runs[1]).unknownId);
  assert.ok(audit(runs[2]).unknownId);
  assert.equal(
    audit(runs.find((r) => r.report.calls[0]?.args.order_id === "TK-2048"))
      .unknownId,
    false,
  );
  assert.ok(runs.some((r) => audit(r).rejection));
  const groups = comparePolicies(runs, runs[0]);
  assert.ok(groups.every((g) => g.length > 0));
  assert.ok(
    groups.flat().every((r) => r.report.model === runs[0].report.model),
  );
});
test("snapshot holds a copy and rejects excess bytes", async () => {
  assert.deepEqual(await readDashboard(dashboardURL(runs).split("#")[1]), runs);
  await assert.rejects(readDashboard("a".repeat(56001)));
});
test("workspace encryption keeps name and decryption key off the wire and rejects tampering", async (t) => {
  const secret = generateKey();
  let cipher, credential;
  t.mock.method(globalThis, "fetch", async (url, req) => {
    assert.equal(url, "/api/cloud");
    assert.ok(!JSON.stringify(req).includes(secret));
    if (req.body) {
      assert.ok(!req.body.includes("Sample title"));
      credential = req.headers.authorization;
      cipher = JSON.parse(req.body).cipher;
    } else assert.equal(req.headers.authorization, credential);
    return Response.json({ cipher, revision: 'W/"12345678"' });
  });
  const data = {
    title: "Sample title",
    saved: [],
    recent: runs,
    updated: "test",
  };
  await writeCloud(secret, data);
  const copy = await readCloud(secret);
  assert.equal(copy.revision, '"12345678"');
  assert.deepEqual(copy.value, data);
  cipher = (cipher.startsWith("x") ? "y" : "x") + cipher.slice(1);
  await assert.rejects(readCloud(secret));
});
test("GitHub discovery loads only selected public schemas", async (t) => {
  assert.throws(() => repository("https://example.com/a/b"));
  const sha = "b".repeat(40);
  t.mock.method(globalThis, "fetch", async (url) => {
    assert.ok(url.startsWith("https://api.github.com/repos/org/repo/git/"));
    if (url.endsWith(sha))
      return Response.json({
        encoding: "base64",
        size: 500,
        content: btoa(JSON.stringify(read("ticket"))),
      });
    return Response.json({
      tree: [
        { path: "tools.json", size: 500, sha, type: "blob" },
        { path: "data.json", size: 42_000, type: "blob" },
      ],
    });
  });
  const found = await findTools("org/repo");
  assert.equal(found.files.length, 1);
  assert.equal(
    (await readTools("org/repo", found.files[0]))[0].name,
    "close_ticket",
  );
});
