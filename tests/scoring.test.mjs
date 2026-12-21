import test from "node:test";
import assert from "node:assert/strict";
import { rsi, macd, sma, riskReward, trendLabel, buildRegime, scoreTicker, DEFAULT_WEIGHTS } from "../src/index.js";

const up = Array.from({ length: 60 }, (_, i) => 100 + i);
const down = Array.from({ length: 60 }, (_, i) => 160 - i);

test("indicators", () => {
  assert.equal(sma([1, 2, 3, 4], 2), 3.5);
  assert.equal(rsi(up), 100);
  assert.ok(rsi(down) < 5);
  assert.equal(macd(Array.from({ length: 60 }, (_, i) => 100 * 1.02 ** i)).bullish, true);
  assert.equal(riskReward(100, 130, 90), 3);
  assert.equal(riskReward(100, 90, 95), null);
});

test("trend labels", () => {
  assert.equal(trendLabel({ rsi: 60, macd: { bullish: true }, distFromFast: 3, distFromSlow: 8 }), "BULLISH");
  assert.equal(trendLabel({ rsi: 30, macd: { bullish: false }, distFromFast: -5, distFromSlow: -9 }), "REVERSAL WATCH");
});

test("regime", () => {
  assert.equal(buildRegime({ vix: 30 }).label, "HIGH VOLATILITY");
  assert.equal(buildRegime({ vix: 15, macroScore: 70, indexTrends: ["BULLISH"] }).label, "BULLISH / RISK-ON");
  assert.equal(buildRegime().available, false);
});

test("score uses only available factors", () => {
  const r = scoreTicker({ ticker: "X", trend: "BULLISH", conviction: "HIGH", rsi: 50 });
  assert.ok(Number.isFinite(r.score) && r.score >= 0 && r.score <= 100);
  assert.ok(r.missingData.length > 0);
  assert.equal(scoreTicker({ ticker: "Y", owned: true }).band !== undefined, true);
});

test("weights override and sum", () => {
  const total = Object.values(DEFAULT_WEIGHTS).reduce((a, b) => a + b, 0);
  assert.equal(total, 100);
  const a = scoreTicker({ ticker: "Z", trend: "BULLISH", conviction: "HIGH", stance: "BUY", riskRewardRatio: 2, rsi: 75 }, { weights: { momentum: 0 } });
  const b = scoreTicker({ ticker: "Z", trend: "BULLISH", conviction: "HIGH", stance: "BUY", riskRewardRatio: 2, rsi: 75 });
  assert.ok(a.score > b.score);
});

test("high-volatility regime caps confidence", () => {
  const t = { ticker: "Q", owned: true, onWatchlist: true, allocationPct: 5, trend: "BULLISH", conviction: "HIGH", stance: "BUY",
    riskRewardRatio: 3, rsi: 50, ret4w: 2, volProxy: 30, distFrom52wHigh: -5, stop: 1, dataQuality: 100 };
  const r = scoreTicker(t, { regime: buildRegime({ vix: 35, benchmarkRet4w: 0 }) });
  assert.equal(r.confidence, "MEDIUM");
});
