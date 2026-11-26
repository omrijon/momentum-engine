// ─── Backtest ─────────────────────────────────────────────────────────────────
// Walk-forward check of whether the score ranks forward returns.
// At each bar t the engine sees only closes[0..t] (no look-ahead); the outcome
// is the return from t to t + horizon. Results are grouped by band, plus a
// Spearman rank correlation (IC) between score and forward return.

import { technicals } from "./indicators.js";
import { scoreTicker } from "./scoring.js";

const BAND_ORDER = ["80+", "65–79", "50–64", "35–49", "<35"];
const bucket = (s) => (s >= 80 ? "80+" : s >= 65 ? "65–79" : s >= 50 ? "50–64" : s >= 35 ? "35–49" : "<35");

function ranks(xs) {
  const idx = xs.map((v, i) => [v, i]).sort((a, b) => a[0] - b[0]);
  const r = new Array(xs.length);
  for (let i = 0; i < idx.length; ) {
    let j = i;
    while (j + 1 < idx.length && idx[j + 1][0] === idx[i][0]) j++;
    const avg = (i + j) / 2 + 1;
    for (let k = i; k <= j; k++) r[idx[k][1]] = avg;
    i = j + 1;
  }
  return r;
}

export function spearman(a, b) {
  const n = a.length;
  if (n < 3) return null;
  const ra = ranks(a), rb = ranks(b);
  const ma = (n + 1) / 2;
  let num = 0, da = 0, db = 0;
  for (let i = 0; i < n; i++) {
    num += (ra[i] - ma) * (rb[i] - ma);
    da += (ra[i] - ma) ** 2;
    db += (rb[i] - ma) ** 2;
  }
  return da && db ? Math.round((num / Math.sqrt(da * db)) * 1000) / 1000 : null;
}

/**
 * @param {Record<string, number[]>} seriesByTicker  close series per ticker
 * @param {object} opts
 *   warmup   bars needed before the first score (default 40)
 *   horizon  forward bars to measure (default 4)
 *   step     bars between observations (default 1; use horizon for non-overlapping)
 *   meta     (ticker) => static fields merged into each snapshot (conviction, stance…)
 *   ctx      (ticker, t) => scoring context at bar t (regime, weights…)
 *   technicalsOpts  passed to technicals()
 */
export function backtest(seriesByTicker, { warmup = 40, horizon = 4, step = 1, meta = () => ({}), ctx = () => ({}), technicalsOpts } = {}) {
  const obs = [];
  for (const [ticker, closes] of Object.entries(seriesByTicker)) {
    for (let t = warmup; t + horizon < closes.length; t += step) {
      const tech = technicals(closes.slice(0, t + 1), technicalsOpts);
      const r = scoreTicker({ ticker, ...meta(ticker), ...tech }, ctx(ticker, t));
      if (r.score == null) continue;
      const fwd = (closes[t + horizon] / closes[t] - 1) * 100;
      obs.push({ ticker, t, score: r.score, band: bucket(r.score), fwdReturn: Math.round(fwd * 100) / 100 });
    }
  }

  const byBand = BAND_ORDER.map((band) => {
    const xs = obs.filter((o) => o.band === band).map((o) => o.fwdReturn);
    if (!xs.length) return { band, n: 0, meanReturn: null, hitRate: null };
    const mean = xs.reduce((s, x) => s + x, 0) / xs.length;
    return { band, n: xs.length, meanReturn: Math.round(mean * 100) / 100, hitRate: Math.round((xs.filter((x) => x > 0).length / xs.length) * 100) };
  });

  return {
    observations: obs.length,
    horizon,
    ic: spearman(obs.map((o) => o.score), obs.map((o) => o.fwdReturn)),
    byBand,
    obs,
  };
}
