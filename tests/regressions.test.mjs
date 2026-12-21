import test from "node:test";
import assert from "node:assert/strict";
import { rsi, scoreTicker, scoreAll, backtest } from "../src/index.js";

const waves = Array.from({ length: 80 }, (_, i) => 100 + Math.sin(i / 3) * 5 + i * 0.2);

test("a ticker with no data gets no score", () => {
  for (const t of [{ ticker: "X" }, { ticker: "X", owned: false }, { ticker: "X", trend: "BULLISH" }]) {
    const r = scoreTicker(t);
    assert.equal(r.score, null);
    assert.equal(r.band, "INSUFFICIENT DATA");
    assert.equal(r.confidence, "INSUFFICIENT DATA");
  }
});

test("allocation risk is missing, not assumed, when ownership is unknown", () => {
  assert.equal(scoreTicker({ ticker: "X" }).parts.allocationRisk.available, false);
  assert.equal(scoreTicker({ ticker: "X", owned: false }).parts.allocationRisk.available, true);
});

test("tickers without enough data sort last", () => {
  const full = { ticker: "FULL", trend: "BEARISH", conviction: "LOW", stance: "AVOID", riskRewardRatio: 1 };
  assert.deepEqual(scoreAll([{ ticker: "EMPTY" }, full]).map((r) => r.ticker), ["FULL", "EMPTY"]);
});

test("technical inputs alone are still enough to score in a backtest", () => {
  assert.ok(backtest({ X: waves }).observations > 0);
});

test("RSI is neutral on a flat series and still 100 on a rising one", () => {
  assert.equal(rsi(Array(30).fill(100)), 50);
  assert.equal(rsi(Array.from({ length: 30 }, (_, i) => 100 + i)), 100);
});

test("a factor with zero weight is never named and never listed as missing", () => {
  const t = { ticker: "Z", trend: "BULLISH", conviction: "HIGH", stance: "BUY", riskRewardRatio: 2, rsi: 50, volProxy: 30 };
  const r = scoreTicker(t, { weights: { conviction: 0, dataQuality: 0 } });
  assert.notEqual(r.topPositive.factor, "Conviction");
  assert.ok(!r.reason.includes("Conviction"));
  assert.ok(!r.missingData.includes("Data quality"));
});

test("a backtest counts the snapshots it could not score", () => {
  assert.equal(backtest({ X: waves }).unscored, 0);
  const res = backtest({ X: waves }, { ctx: () => ({ weights: { conviction: 60 } }) });
  assert.equal(res.observations, 0);
  assert.ok(res.unscored > 0);
});
