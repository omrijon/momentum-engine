// Synthetic data only — run: node examples/demo.mjs
import { technicals, buildRegime, riskReward, scoreAll } from "../src/index.js";

// Deterministic fake weekly closes (no market data, no API keys).
function fakeSeries(start, drift, vol, n = 60, seed = 1) {
  let s = seed, p = start;
  const rand = () => ((s = (s * 16807) % 2147483647) / 2147483647) - 0.5;
  return Array.from({ length: n }, () => (p *= 1 + drift + rand() * vol));
}

const bench = technicals(fakeSeries(400, 0.003, 0.03, 60, 7));
const regime = buildRegime({ vix: 17, macroScore: 62, indexTrends: [bench.trend], benchmarkRet4w: bench.ret4w });

const universe = [
  { ticker: "AAA", closes: fakeSeries(50, 0.012, 0.06, 60, 3), owned: true, onWatchlist: true, conviction: "HIGH", stance: "BUY", allocationPct: 8, target: 95, support: 70, stop: 65 },
  { ticker: "BBB", closes: fakeSeries(120, -0.008, 0.05, 60, 11), owned: false, onWatchlist: true, conviction: "MEDIUM", stance: "WAIT", target: 140, support: 90 },
  { ticker: "CCC", closes: fakeSeries(20, 0.004, 0.12, 60, 23), owned: true, onWatchlist: false, allocationPct: 22, tags: ["speculative"] },
];

const tickers = universe.map(({ closes, ...meta }) => {
  const tech = technicals(closes);
  return { ...meta, ...tech, riskRewardRatio: riskReward(tech.price, meta.target, meta.support), dataQuality: 80 };
});

console.log(`Regime: ${regime.label}\n`);
for (const r of scoreAll(tickers, { regime })) {
  console.log(`${r.ticker.padEnd(5)} ${String(r.score).padStart(3)}/100  ${r.band.padEnd(24)} conf ${r.confidence}`);
  console.log(`      ${r.reason}\n`);
}
