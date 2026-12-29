import test from "node:test";
import assert from "node:assert/strict";
import { analyze, run } from "../dist/engine.js";
import { generate, reference } from "../benchmarks/reference.mjs";
const sample = [
  [10, 25],
  [18, 30],
  [40, 55],
];
test("input contract", () => {
  for (const bad of [
    [],
    [null],
    [Infinity],
    [1.2],
    [{}],
    new Array(1000001),
    new Array(2),
    [[2, 1]],
    [[2, 2]],
    [[0, 1, 2]],
  ])
    assert.throws(() => analyze(bad));
  for (const k of [0, -1, 1.2, Infinity, 2147483648])
    assert.throws(() => analyze(sample, k));
  for (const text of ["null", "{", "[]", " ".repeat(32000001)])
    assert.throws(() => run(text));
});
test("differential replay and immutability", () => {
  for (let seed = 1; seed <= 500; seed++) {
    const a = generate((seed % 150) + 1, seed),
      k = (seed % 40) + 1;
    const before = structuredClone(a);
    assert.deepEqual(analyze(a, k), reference(a, k));
    assert.deepEqual(a, before);
  }
});
test("ties, boundaries, reversed order and singleton", () => {
  for (const a of [
    sample,
    [...sample].reverse(),
    [sample[0]],
    Array(101).fill(sample[0]),
  ])
    for (const k of [1, 2, 1000, 2147483647])
      assert.deepEqual(run(JSON.stringify(a), k), reference(a, k));
});
test("worker integration", async () => {
  globalThis.self = globalThis;
  await import("../dist/worker.js");
  for (const text of ["{", "[]", JSON.stringify(sample)]) {
    let result;
    globalThis.postMessage = (x) => (result = x);
    self.onmessage({ data: { text, parameter: 1 } });
    if (text.length > 2) {
      assert.equal(result.report.observations, sample.length);
      for (const [field, value] of Object.entries(reference(sample)))
        assert.equal(result.report[field], value);
    }
    else assert.ok(result.error);
  }
});

test("form lifecycle and download", async () => {
  const nodes = new Map();
  const element = () => ({
    remove() {},
    replaceChildren() {},
    append() {},
    removeAttribute(key) {
      delete this[key];
    },
  });
  globalThis.document = {
    createElement: element,
    querySelector(key) {
      if (!nodes.has(key)) nodes.set(key, element());
      return nodes.get(key);
    },
  };
  let active;
  globalThis.Worker = class {
    constructor() {
      active = this;
    }
    terminate() {}
    postMessage(msg) {
      this.message = msg;
    }
  };
  await import("../dist/app.js");
  const form = nodes.get("form"),
    submit = () => form.onsubmit({ preventDefault() {} });
  nodes.get("textarea").value = JSON.stringify(sample);
  nodes.get("#parameter").valueAsNumber = 1;
  submit();
  assert.equal(active.message.parameter, 1);
  active.onmessage({ data: { report: analyze(sample, 1) } });
  assert.equal(nodes.get("a").hidden, false);
  form.onreset();
  assert.equal(nodes.get("a").hidden, true);
  submit();
  active.onmessage({ data: { error: "Invalid" } });
  assert.equal(nodes.get("output").textContent, "Invalid");
  submit();
  const old = active;
  submit();
  old.onerror();
  assert.match(nodes.get("output").textContent, /Calculating/);
  active.onerror();
  assert.match(nodes.get("output").textContent, /unavailable/);
  globalThis.Worker = class {
    constructor() {
      throw Error("disabled");
    }
  };
  submit();
  assert.match(nodes.get("output").textContent, /Unable/);
});

test("reject decimal and exponent coercion", () => {
  for (const s of ["[1e-400]", "[9007199254740990.1]"])
    assert.throws(() => run(s), /whole numbers/);
});

test("Overlapping incidents", () => {
  assert.deepEqual(analyze([[0, 100], [20, 40], [90, 110]]), { downtimeMs: 110, episodes: 1, longestMs: 110 });
});

test("operational report includes the decision context", async () => {
  const { operationalReport } = await import("../dist/engine.js");
  const report = operationalReport("[[0,10],[3,12],[15,19]]", 1);
  assert.equal(report.meanEpisodeMs, 8);
  assert.throws(() => operationalReport("[1e-400]", 1));
});

test("availability window clips overlaps and computes the error budget", async () => {
  const { availabilityReport } = await import("../dist/engine.js");
  const window = { startMs: 100, endMs: 1100, targetAvailabilityPercent: "99" };
  const report = availabilityReport("[[0,102],[101,104],[1097,1110],[900,902],[1100,1110]]", window);
  assert.equal(report.downtimeMs, 9);
  assert.equal(report.episodes, 3);
  assert.equal(report.longestMs, 4);
  assert.equal(report.inWindowObservations, 4);
  assert.equal(report.outOfWindowObservations, 1);
  assert.equal(report.allowedDowntimeMs, 10);
  assert.equal(report.remainingBudgetMs, 1);
  assert.equal(report.excessDowntimeMs, 0);
  assert.equal(report.availabilityPercent, 99.1);
  const missed = availabilityReport("[[100,111]]", window);
  assert.equal(missed.excessDowntimeMs, 1);
  assert.equal(missed.remainingBudgetMs, 0);
});

test("windowed zero incidents and exact boundaries; unwindowed API stays strict", async () => {
  const { availabilityReport } = await import("../dist/engine.js");
  const w = { startMs: 10, endMs: 1010, targetAvailabilityPercent: "99.99" };
  for (const text of ["[]", "[[0,10],[1010,1100]]"]) {
    const r = availabilityReport(text, w);
    assert.equal(r.downtimeMs, 0);
    assert.equal(r.episodes, 0);
    assert.equal(r.meanEpisodeMs, 0);
    assert.equal(r.availabilityPercent, 100);
    assert.equal(r.allowedDowntimeMs, 0);
  }
  const full = availabilityReport("[[0,2000]]", w);
  assert.equal(full.uptimeMs, 0);
  assert.equal(full.excessDowntimeMs, 1000);
  const strict = availabilityReport("[[10,11]]", { ...w, targetAvailabilityPercent: "100" });
  assert.equal(strict.excessDowntimeMs, 1);
  assert.throws(() => run("[]"));
});

test("availability validation and exact large integer budget", async () => {
  const { availabilityReport } = await import("../dist/engine.js");
  const w = { startMs: 0, endMs: Number.MAX_SAFE_INTEGER, targetAvailabilityPercent: "99.99" };
  const budget = Number(BigInt(w.endMs) / 10000n);
  assert.equal(availabilityReport("[]", w).allowedDowntimeMs, budget);
  assert.equal(availabilityReport(JSON.stringify([[0,budget+1]]),w).excessDowntimeMs,1);
  for (const x of [-1, 0, 1.2, Infinity, Number.MAX_SAFE_INTEGER+1])
    assert.throws(() => availabilityReport("[]", { ...w, endMs: x }));
  for (const x of ["100.01", "1e2", "99.999", "", "-1"])
    assert.throws(() => availabilityReport("[]", { ...w, targetAvailabilityPercent: x }));
  assert.throws(() => availabilityReport("[[0,1],[10,10]]",w));
});

test("windowed worker message returns a numeric export and catches invalid windows", async () => {
  globalThis.self = globalThis;
  const { handle } = await import("../dist/worker.js");
  const result = handle({
    text: "[[0,20],[90,105]]", parameter: 1,
    window: { startMs: 10, endMs: 100, targetAvailabilityPercent: "90" },
  });
  assert.equal(result.report.downtimeMs, 20);
  assert.equal(result.report.allowedDowntimeMs, 9);
  assert.equal(result.report.excessDowntimeMs, 11);
  assert.ok(handle({
    text: "[]", parameter: 1, window: { startMs: 10, endMs: 10, targetAvailabilityPercent: "90" },
  }).error);
});
