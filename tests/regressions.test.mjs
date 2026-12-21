import test from "node:test";
import assert from "node:assert/strict";
import { rsi, scoreTicker, scoreAll, backtest } from "../src/index.js";

const waves = Array.from({ length: 80 }, (_, i) => 100 + Math.sin(i / 3) * 5 + i * 0.2);

test("RSI is neutral on a flat series and still 100 on a rising one", () => {
  assert.equal(rsi(Array(30).fill(100)), 50);
  assert.equal(rsi(Array.from({ length: 30 }, (_, i) => 100 + i)), 100);
});

