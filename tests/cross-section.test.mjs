import test from "node:test";
import assert from "node:assert/strict";
import { backtest } from "../src/index.js";

function rng(seed) {
  let s = seed;
  return () => ((s = (s * 16807) % 2147483647) / 2147483647) - 0.5;
}
// Every ticker follows one market wave plus its own noise, so there is nothing to pick.
function marketWave(names = 20, n = 240) {
  const r = rng(5), out = {};
  for (let k = 0; k < names; k++) {
    let p = 50;
    out[`T${k}`] = Array.from({ length: n }, (_, i) => (p *= 1 + 0.03 * Math.sin(i / 12) + r() * 0.04));
  }
  return out;
}
const day = (i) => new Date(Date.UTC(2020, 0, 3) + i * 7 * 864e5).toISOString().slice(0, 10);

test("a shared market wave does not count as skill", () => {
  const res = backtest(marketWave(), { horizon: 4, step: 4 });
  assert.ok(res.pooledIc > 0.25, `pooled ${res.pooledIc}`);
  assert.ok(res.ic < 0.1, `same date ${res.ic}`);
});

test("real cross-sectional skill is detected", () => {
  // Steady winners and losers: the trend persists, so the score should rank them.
  const r = rng(9), s = {};
  for (let k = 0; k < 20; k++) {
    let p = 50;
    s[`T${k}`] = Array.from({ length: 240 }, () => (p *= 1 + (k - 10) * 0.003 + r() * 0.03));
  }
  const res = backtest(s, { horizon: 4, step: 4 });
  assert.ok(res.ic > 0.2 && res.tStat > 3, `ic ${res.ic} t ${res.tStat}`);
});

test("tickers are compared on the same calendar date, even with different histories", () => {
  const all = marketWave(8, 120), series = {};
  Object.entries(all).forEach(([k, closes], i) => {
    const start = i * 3;
    series[k] = { dates: closes.slice(start).map((_, j) => day(start + j)), closes: closes.slice(start) };
  });
  const res = backtest(series, { horizon: 4, step: 4 });
  const byDate = {};
  for (const o of res.obs) {
    (byDate[o.date] ??= []).push(o);
    assert.equal(series[o.ticker].dates[o.t], o.date);
  }
  const last = Object.values(byDate).at(-1);
  assert.equal(last.length, 8);
  assert.ok(new Set(last.map((o) => o.t)).size > 1);
});

test("dates with too few tickers are left out", () => {
  const res = backtest(marketWave(4), { horizon: 4, step: 4 });
  assert.equal(res.ic, null);
  assert.equal(res.dates, 0);
  assert.ok(backtest(marketWave(4), { horizon: 4, step: 4, minNames: 4 }).dates > 0);
});

test("overlapping windows give no t statistic", () => {
  const res = backtest(marketWave(), { horizon: 4, step: 1 });
  assert.notEqual(res.ic, null);
  assert.equal(res.tStat, null);
});

test("band returns are also reported relative to the same-date average", () => {
  const res = backtest(marketWave(), { horizon: 4, step: 4 });
  assert.ok(res.byBand.some((b) => b.n > 0 && b.meanExcess !== null));
  const total = res.byBand.reduce((s, b) => s + b.n * (b.meanExcess ?? 0), 0);
  assert.ok(Math.abs(total / res.observations) < 0.02);
});

test("a missing bar at the exit date drops the observation", () => {
  const closes = Array.from({ length: 60 }, (_, i) => 100 + i);
  const full = { dates: closes.map((_, i) => day(i)), closes };
  const gap = { dates: full.dates.filter((_, i) => i !== 44), closes: closes.filter((_, i) => i !== 44) };
  const res = backtest({ FULL: full, GAP: gap }, { warmup: 40, horizon: 4, step: 4 });
  assert.ok(res.obs.some((o) => o.ticker === "FULL" && o.date === day(40)));
  assert.ok(!res.obs.some((o) => o.ticker === "GAP" && o.date === day(40)));
});
