import test from "node:test";
import assert from "node:assert/strict";
import { nextLedger, summarize } from "../api/meter.mjs";

test("shared client and aggregate windows expire", () => {
  let data = {};
  const start = (id) => ({ kind: "start", id });
  for (let n = 0; n < 60; n++) {
    data = nextLedger(data, start(String(Math.floor(n / 10))), 0);
    assert.ok(data);
    if (n === 9) assert.equal(nextLedger(data, start("0"), 0), null);
  }
  assert.equal(nextLedger(data, start("new"), 50000), null);
  assert.deepEqual(nextLedger(data, start("0"), 60000).counts, { 0: 1 });
});
test("route metrics exclude errors from latency and expire", () => {
  let data = {};
  for (const ms of [18000, null, 13000, 24000])
    data = nextLedger(
      data,
      { kind: "result", model: "route", ok: !!ms, ms },
      10,
    );
  assert.deepEqual(summarize(data, 20), [
    { model: "route", reports: 3, attempts: 4, last: 10, median: 18000 },
  ]);
  assert.deepEqual(summarize(data, 3600020), []);
});
