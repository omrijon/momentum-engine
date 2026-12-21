// ─── Backtest ─────────────────────────────────────────────────────────────────
// Walk-forward check of whether the score ranks forward returns.
// At each date the engine sees only closes up to that date (no look-ahead); the
// outcome is the return over the next `horizon` bars. The headline IC compares
// tickers with each other on the same date, so a market-wide move that lifts
// every ticker together is not mistaken for skill.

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

function rankCorrelation(a, b) {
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
  return da && db ? num / Math.sqrt(da * db) : null;
}

const round = (x, d) => (x == null ? null : Math.round(x * 10 ** d) / 10 ** d);
const mean = (xs) => xs.reduce((s, x) => s + x, 0) / xs.length;

export const spearman = (a, b) => round(rankCorrelation(a, b), 3);

// Accept either a plain close array (bars matched by position) or
// { dates, closes } (bars matched by date).
function normalize(ticker, series) {
  if (Array.isArray(series)) return { keys: series.map((_, i) => i), closes: series, dated: false };
  const { dates, closes } = series ?? {};
  if (!Array.isArray(dates) || !Array.isArray(closes) || dates.length !== closes.length) {
    throw new Error(`${ticker}: expected an array of closes, or { dates, closes } of equal length`);
  }
  for (let i = 1; i < dates.length; i++) {
    if (!(dates[i - 1] < dates[i])) throw new Error(`${ticker}: dates must be ascending and unique (see ${dates[i]})`);
  }
  return { keys: dates, closes, dated: true };
}

/**
 * @param {Record<string, number[] | {dates: string[], closes: number[]}>} seriesByTicker
 *   Plain arrays are matched by position, so index 0 must be the same date for
 *   every ticker. Use { dates, closes } (ISO dates) when histories differ.
 * @param {object} opts
 *   warmup   bars a ticker needs before its first score (default 40)
 *   horizon  forward bars to measure (default 4)
 *   step     bars between observations (default 1; use horizon for non-overlapping)
 *   minNames tickers needed on a date for it to count towards the IC (default 5)
 *   meta     (ticker) => static fields merged into each snapshot (conviction, stance…)
 *   ctx      (ticker, t, date) => scoring context at bar t (regime, weights…)
 *   technicalsOpts  passed to technicals()
 * @returns
 *   ic        mean same-date rank correlation between score and forward return
 *   tStat     ic divided by its standard error; null when windows overlap (step < horizon)
 *   unscored  snapshots skipped because too little factor weight had data (see MIN_COVERAGE)
 *   dates     number of dates behind ic
 *   pooledIc  one correlation over all observations; includes market-wide moves
 */
export function backtest(seriesByTicker, { warmup = 40, horizon = 4, step = 1, minNames = 5, meta = () => ({}), ctx = () => ({}), technicalsOpts } = {}) {
  for (const [name, v] of Object.entries({ horizon, step })) {
    if (!Number.isInteger(v) || v < 1) throw new Error(`${name} must be a positive integer`);
  }
  const all = Object.entries(seriesByTicker).map(([ticker, s]) => ({ ticker, ...normalize(ticker, s) }));
  if (new Set(all.map((s) => s.dated)).size > 1) throw new Error("Use the same series format for every ticker");

  // One shared calendar, so every ticker is measured over the same window.
  const calendar = [...new Set(all.flatMap((s) => s.keys))].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
  const obs = [];
  const icByDate = [];
  let unscored = 0;

  for (let c = warmup; c + horizon < calendar.length; c += step) {
    const date = calendar[c], exit = calendar[c + horizon];
    const today = [];
    for (const s of all) {
      s.index ??= new Map(s.keys.map((k, i) => [k, i]));
      const t = s.index.get(date), x = s.index.get(exit);
      if (t == null || x == null || t < warmup) continue;
      const r = scoreTicker({ ticker: s.ticker, ...meta(s.ticker), ...technicals(s.closes.slice(0, t + 1), technicalsOpts) }, ctx(s.ticker, t, date));
      if (r.score == null) { unscored++; continue; }
      today.push({ ticker: s.ticker, t, date, score: r.score, band: bucket(r.score), raw: (s.closes[x] / s.closes[t] - 1) * 100 });
    }
    if (!today.length) continue;
    const avg = mean(today.map((o) => o.raw));
    for (const { raw, ...o } of today) obs.push({ ...o, fwdReturn: round(raw, 2), excess: round(raw - avg, 2) });
    if (today.length >= Math.max(3, minNames)) {
      const ic = rankCorrelation(today.map((o) => o.score), today.map((o) => o.raw));
      if (ic != null) icByDate.push({ date, n: today.length, ic });
    }
  }

  const ics = icByDate.map((d) => d.ic);
  const ic = ics.length ? mean(ics) : null;
  let tStat = null;
  if (step >= horizon && ics.length >= 3) {
    const sd = Math.sqrt(ics.reduce((s, x) => s + (x - ic) ** 2, 0) / (ics.length - 1));
    if (sd > 1e-12) tStat = ic / (sd / Math.sqrt(ics.length));
  }

  const byBand = BAND_ORDER.map((band) => {
    const xs = obs.filter((o) => o.band === band);
    if (!xs.length) return { band, n: 0, meanReturn: null, meanExcess: null, hitRate: null };
    return {
      band, n: xs.length,
      meanReturn: round(mean(xs.map((o) => o.fwdReturn)), 2),
      meanExcess: round(mean(xs.map((o) => o.excess)), 2),
      hitRate: Math.round((xs.filter((o) => o.fwdReturn > 0).length / xs.length) * 100),
    };
  });

  return {
    observations: obs.length,
    unscored,
    horizon,
    ic: round(ic, 3),
    tStat: round(tStat, 2),
    dates: ics.length,
    pooledIc: spearman(obs.map((o) => o.score), obs.map((o) => o.fwdReturn)),
    byBand,
    icByDate: icByDate.map((d) => ({ ...d, ic: round(d.ic, 3) })),
    obs,
  };
}
