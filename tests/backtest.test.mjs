import test from "node:test";
import assert from "node:assert/strict";
import { backtest, spearman } from "../src/index.js";

test("spearman", () => {
  assert.equal(spearman([1, 2, 3, 4], [10, 20, 30, 40]), 1);
  assert.equal(spearman([1, 2, 3, 4], [40, 30, 20, 10]), -1);
  assert.equal(spearman([1, 2], [1, 2]), null);
});

test("backtest has no look-ahead and respects horizon", () => {
  const closes = Array.from({ length: 80 }, (_, i) => 100 * 1.01 ** i);
  const res = backtest({ UP: closes }, { warmup: 40, horizon: 5, step: 5 });
  assert.ok(res.observations > 0);
  for (const o of res.obs) {
    assert.ok(o.t + 5 < closes.length);
    assert.ok(Math.abs(o.fwdReturn - (1.01 ** 5 - 1) * 100) < 0.01);
  }
  assert.equal(res.byBand.reduce((s, b) => s + b.n, 0), res.observations);
});

test("changing future bars does not change past scores", () => {
  const a = Array.from({ length: 70 }, (_, i) => 100 + Math.sin(i / 3) * 5 + i * 0.2);
  const b = [...a.slice(0, 50), ...a.slice(50).map((x) => x * 3)];
  const ra = backtest({ X: a }, { warmup: 40, horizon: 2 }).obs.filter((o) => o.t <= 47);
  const rb = backtest({ X: b }, { warmup: 40, horizon: 2 }).obs.filter((o) => o.t <= 47);
  assert.deepEqual(ra.map((o) => o.score), rb.map((o) => o.score));
});
