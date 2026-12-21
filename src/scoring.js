// ─── Guidance engine ──────────────────────────────────────────────────────────
// 0–100 decision-support score per ticker from ten weighted factors.
// Each factor returns { available, value: 0–100, note }. The score is the
// weighted mean over AVAILABLE factors only; weight coverage drives confidence.
//
// Bands: 80–100 strong · 65–79 positive · 50–64 neutral · 35–49 caution · 0–34 high risk.
// Decision support only — not investment advice.

import { relativeStrength } from "./regime.js";

export const DEFAULT_WEIGHTS = {
  portfolioFit: 10,
  allocationRisk: 10,
  technicalTrend: 15,
  conviction: 15,
  riskReward: 10,
  momentum: 10,
  downsideRisk: 10,
  dataQuality: 5,
  marketRegime: 10,
  historicalReliability: 5,
};

export const WEIGHT_LABELS = {
  portfolioFit: "Portfolio fit",
  allocationRisk: "Allocation risk",
  technicalTrend: "Technical trend",
  conviction: "Conviction",
  riskReward: "Risk / reward",
  momentum: "Momentum",
  downsideRisk: "Downside risk",
  dataQuality: "Data quality",
  marketRegime: "Market regime",
  historicalReliability: "Historical reliability",
};

// Below this share of factor weight there is no score, only INSUFFICIENT DATA.
export const MIN_COVERAGE = 0.35;

const clamp = (v, lo = 0, hi = 100) => Math.max(lo, Math.min(hi, v));

export const factors = {
  portfolioFit(t) {
    if (!t.onWatchlist && !t.owned) return { available: false };
    let v = 50;
    if (t.owned && t.onWatchlist) v = 75;                 // documented holding
    if (t.owned && !t.onWatchlist) v = 25;                // holding without a thesis
    if (!t.owned && t.stance === "BUY") v = 70;
    if (!t.owned && t.stance === "AVOID") v = 30;
    const tags = t.tags ?? [];
    if (tags.some((x) => ["defensive", "value", "low-beta"].includes(x))) v += 10;
    return { available: true, value: clamp(v), note: t.owned && !t.onWatchlist ? "owned without thesis" : null };
  },
  allocationRisk(t, ctx) {
    if (t.owned == null) return { available: false };
    if (!t.owned) return { available: true, value: 70, note: "no allocation yet" };
    if (t.allocationPct == null) return { available: false };
    const cap = ctx.maxAllocationPct ?? 15;                // 0% → 80, cap → 40, 2×cap → 0
    const a = t.allocationPct;
    const v = a <= cap ? 80 - (a / cap) * 40 : Math.max(0, 40 - ((a - cap) / cap) * 40);
    return { available: true, value: clamp(v), note: a > cap ? `${a.toFixed(1)}% — above the ${cap}% guide` : null };
  },
  technicalTrend(t) {
    if (!t.trend) return { available: false };
    const MAP = { BULLISH: 85, "REVERSAL WATCH": 65, NEUTRAL: 50, BEARISH: 25, "BREAKDOWN RISK": 10 };
    return { available: true, value: MAP[t.trend] ?? 50, note: t.trend };
  },
  conviction(t) {
    if (!t.conviction && !t.stance) return { available: false };
    const base = { HIGH: 80, MEDIUM: 55, LOW: 30 }[t.conviction] ?? 50;
    const adj = { BUY: 15, WAIT: 0, SPEC: -5, AVOID: -25 }[t.stance] ?? 0;
    return { available: true, value: clamp(base + adj), note: `${t.conviction ?? "?"} conviction · ${t.stance ?? "no"} stance` };
  },
  riskReward(t) {
    const rr = t.riskRewardRatio;
    if (rr == null) return { available: false };
    const v = rr >= 3 ? 85 : rr >= 2 ? 60 + (rr - 2) * 25 : 35 + (rr - 1) * 25;   // 1→35 · 2→60 · 3+→85
    return { available: true, value: clamp(v), note: `R/R ${rr}:1` };
  },
  momentum(t, ctx) {
    if (t.rsi == null && t.ret4w == null) return { available: false };
    let v = 50;
    if (t.rsi != null) {
      if (t.rsi <= 35) v += 15;          // washed out = entry-friendly
      else if (t.rsi >= 70) v -= 20;     // stretched
      else if (t.rsi >= 60) v -= 8;
    }
    if (t.macd?.bullish) v += 10;
    if (t.macd?.crossover) v += 10;
    const rs = relativeStrength(t, ctx.regime);
    if (rs != null) v += clamp(rs, -10, 10);
    return { available: true, value: clamp(v), note: rs != null ? `RS vs benchmark ${rs > 0 ? "+" : ""}${rs}pp` : null };
  },
  downsideRisk(t) {
    if (t.volProxy == null && t.distFrom52wHigh == null) return { available: false };
    let v = 70;
    if (t.volProxy != null) v -= clamp((t.volProxy - 30) * 0.7, 0, 40);
    if (t.distFrom52wHigh != null && t.distFrom52wHigh < -45) v -= 12;   // broken chart
    if (t.stop == null && t.owned) v -= 8;                                 // no defined exit
    return { available: true, value: clamp(v), note: t.volProxy != null ? `vol proxy ~${t.volProxy}%` : null };
  },
  dataQuality(t) {
    if (t.dataQuality == null) return { available: false };
    return { available: true, value: clamp(t.dataQuality), note: `${t.dataQuality}% inputs present` };
  },
  marketRegime(t, ctx) {
    const r = ctx.regime;
    if (!r?.available) return { available: false };
    const MAP = { "BULLISH / RISK-ON": 75, NEUTRAL: 55, "RECOVERY WATCH": 55, DEFENSIVE: 40, "HIGH VOLATILITY": 30, "BREAKDOWN RISK": 20 };
    let v = MAP[r.label] ?? 50;
    const rs = relativeStrength(t, r);
    if (rs != null && rs > 3 && v < 55) v += 10;          // strong stock in a weak tape
    return { available: true, value: clamp(v), note: r.label };
  },
  historicalReliability(t, ctx) {
    const rel = ctx.reliability?.[t.entrySignal];
    if (!rel || rel.observations < 5) return { available: false, note: "not enough observations" };
    return { available: true, value: clamp(rel.winRate), note: `${t.entrySignal}: ${rel.winRate}% positive over ${rel.observations} obs` };
  },
};

export function scoreTicker(t, ctx = {}) {
  const weights = { ...DEFAULT_WEIGHTS, ...(ctx.weights ?? {}) };
  const parts = {};
  let weighted = 0, availableW = 0, totalW = 0;

  for (const [key, fn] of Object.entries(factors)) {
    const w = weights[key];
    totalW += w;
    const r = fn(t, ctx);
    parts[key] = { ...r, weight: w };
    if (r.available) { weighted += r.value * w; availableW += w; }
  }

  const missingData = Object.entries(parts).filter(([, p]) => !p.available && p.weight > 0).map(([k]) => WEIGHT_LABELS[k]);
  const coverage = totalW > 0 ? availableW / totalW : 0;
  if (coverage < MIN_COVERAGE) {
    return {
      ticker: t.ticker, score: null, band: "INSUFFICIENT DATA", confidence: "INSUFFICIENT DATA",
      coverage: Math.round(coverage * 100), parts, missingData, topPositive: null, topRisk: null,
      reason: `Only ${Math.round(coverage * 100)}% of the factor weight has data; ${MIN_COVERAGE * 100}% is needed for a score.`,
    };
  }

  let score = weighted / availableW;
  if (!t.owned && ctx.regime?.riskAddPenalty) score -= ctx.regime.riskAddPenalty;
  if (!t.owned && ctx.regime?.strongSetupBonus && (t.entryGrade ?? 0) >= 65) score += ctx.regime.strongSetupBonus;
  score = Math.round(clamp(score));

  let confidence = coverage >= 0.85 ? "HIGH" : coverage >= 0.6 ? "MEDIUM" : "LOW";
  if (ctx.regime?.confidenceCap === "MEDIUM" && confidence === "HIGH") confidence = "MEDIUM";
  if (ctx.staleData) confidence = "LOW";

  const band =
    score >= 80 ? (t.owned ? "STRONG HOLD" : "STRONG CANDIDATE")
    : score >= 65 ? (t.owned ? "POSITIVE HOLD" : "POSITIVE WATCH")
    : score >= 50 ? "NEUTRAL / MONITOR"
    : score >= 35 ? "CAUTION / REVIEW"
    : t.owned ? "HIGH RISK / TRIM REVIEW" : "HIGH RISK / AVOID";

  const avail = Object.entries(parts).filter(([, p]) => p.available && p.weight > 0);
  const top = [...avail].sort((a, b) => b[1].value - a[1].value)[0];
  const worst = [...avail].sort((a, b) => a[1].value - b[1].value)[0];
  const fmt = (e) => e && { factor: WEIGHT_LABELS[e[0]], value: Math.round(e[1].value), note: e[1].note };

  return {
    ticker: t.ticker, score, band, confidence, coverage: Math.round(coverage * 100), parts,
    missingData,
    topPositive: fmt(top), topRisk: fmt(worst),
    reason: `${band} at ${score}/100 — ${WEIGHT_LABELS[top[0]]} is the strongest input; ${WEIGHT_LABELS[worst[0]]} is the main drag.`,
  };
}

export function scoreAll(tickers, ctx = {}) {
  return tickers.map((t) => scoreTicker(t, ctx)).sort((a, b) => (b.score ?? -1) - (a.score ?? -1));
}
