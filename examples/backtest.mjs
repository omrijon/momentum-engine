// Synthetic data only — run: node examples/backtest.mjs
import { backtest } from "../src/index.js";

function fakeSeries(start, drift, vol, n, seed) {
  let s = seed, p = start;
  const rand = () => ((s = (s * 16807) % 2147483647) / 2147483647) - 0.5;
  return Array.from({ length: n }, () => (p *= 1 + drift + rand() * vol));
}

const series = {};
for (let i = 0; i < 20; i++) series[`T${String(i).padStart(2, "0")}`] = fakeSeries(50, 0, 0.07, 200, 101 + i * 37);

const res = backtest(series, { horizon: 4, step: 4, meta: () => ({ dataQuality: 80 }) });

console.log(`Observations: ${res.observations} · horizon ${res.horizon} bars · IC ${res.ic} (t ${res.tStat}, ${res.dates} dates) · pooled IC ${res.pooledIc}\n`);
console.log("Band     n     mean fwd %   vs same date   hit rate");
for (const b of res.byBand) {
  console.log(`${b.band.padEnd(8)} ${String(b.n).padStart(4)}   ${String(b.meanReturn ?? "-").padStart(9)}   ${String(b.meanExcess ?? "-").padStart(12)}   ${b.hitRate == null ? "-" : b.hitRate + "%"}`);
}
console.log("\nSynthetic random walks: expect an IC near zero and |t| below 2. Run it on real data to test the engine.");
