// ─── Indicators ───────────────────────────────────────────────────────────────
// Pure functions. Compute raw indicators from a close series and interpret
// them into labels. No I/O, no side effects, no dependencies.

const round1 = (x) => Math.round(x * 10) / 10;

export function sma(closes, n) {
  if (!closes || closes.length < n) return null;
  const s = closes.slice(-n).reduce((a, b) => a + b, 0);
  return s / n;
}

function emaSeries(values, n) {
  if (values.length < n) return [];
  const k = 2 / (n + 1);
  const out = [];
  let prev = values.slice(0, n).reduce((a, b) => a + b, 0) / n;
  out.push(prev);
  for (let i = n; i < values.length; i++) {
    prev = values[i] * k + prev * (1 - k);
    out.push(prev);
  }
  return out;
}

// Wilder RSI.
export function rsi(closes, n = 14) {
  if (!closes || closes.length < n + 1) return null;
  let gain = 0, loss = 0;
  for (let i = 1; i <= n; i++) {
    const d = closes[i] - closes[i - 1];
    if (d >= 0) gain += d; else loss -= d;
  }
  gain /= n; loss /= n;
  for (let i = n + 1; i < closes.length; i++) {
    const d = closes[i] - closes[i - 1];
    gain = (gain * (n - 1) + Math.max(d, 0)) / n;
    loss = (loss * (n - 1) + Math.max(-d, 0)) / n;
  }
  if (loss === 0) return gain === 0 ? 50 : 100;   // flat series is neutral, not overbought
  return round1(100 - 100 / (1 + gain / loss));
}

// MACD(12,26,9). bullish = MACD above signal; crossover = crossed up on the last bar.
export function macd(closes, fast = 12, slow = 26, signal = 9) {
  if (!closes || closes.length < slow + signal + 1) return null;
  const ef = emaSeries(closes, fast).slice(slow - fast);
  const es = emaSeries(closes, slow);
  const line = es.map((v, i) => ef[i] - v);
  const sig = emaSeries(line, signal);
  const l = line.slice(signal - 1);
  const last = l.length - 1;
  const hist = l[last] - sig[last];
  const prevHist = l[last - 1] - sig[last - 1];
  return { macd: l[last], signal: sig[last], hist, bullish: hist > 0, crossover: prevHist <= 0 && hist > 0 };
}

// % return over the last `bars` bars.
export function seriesReturn(closes, bars) {
  if (!closes || closes.length < bars + 1) return null;
  const a = closes[closes.length - 1 - bars], b = closes[closes.length - 1];
  if (!a || !b) return null;
  return round1(((b - a) / a) * 100);
}

// Annualized volatility proxy from log returns. periodsPerYear: 52 weekly, 252 daily.
export function volatilityProxy(closes, periodsPerYear = 52) {
  if (!closes || closes.length < 8) return null;
  const r = [];
  for (let i = 1; i < closes.length; i++) if (closes[i - 1] > 0 && closes[i] > 0) r.push(Math.log(closes[i] / closes[i - 1]));
  if (r.length < 6) return null;
  const m = r.reduce((s, x) => s + x, 0) / r.length;
  const v = r.reduce((s, x) => s + (x - m) ** 2, 0) / (r.length - 1);
  return Math.round(Math.sqrt(v) * Math.sqrt(periodsPerYear) * 100);
}

export function distFromHigh(price, high) {
  if (price == null || !high) return null;
  return round1(((price - high) / high) * 100);
}

// Reward to target vs risk to support.
export function riskReward(price, target, support) {
  if (price == null || target == null || support == null) return null;
  const reward = target - price, risk = price - support;
  if (risk <= 0 || reward <= 0) return null;
  return round1(reward / risk);
}

// Trend label from RSI, MACD and distance to two moving averages (%).
// BULLISH · BEARISH · REVERSAL WATCH · BREAKDOWN RISK · NEUTRAL
export function trendLabel({ rsi: r, macd: m, distFromFast, distFromSlow }) {
  if (r == null || !m) return null;
  const aboveF = distFromFast != null && distFromFast > 0;
  const aboveS = distFromSlow != null && distFromSlow > 0;
  if (m.crossover && r <= 50) return "REVERSAL WATCH";
  if (aboveF && aboveS && m.bullish) return "BULLISH";
  if (!aboveF && !aboveS && !m.bullish) return r <= 35 ? "REVERSAL WATCH" : "BEARISH";
  if (r >= 70 && !m.bullish) return "BREAKDOWN RISK";
  if (!aboveS && !aboveF && m.bullish && r < 45) return "REVERSAL WATCH";
  if (aboveS && !aboveF && !m.bullish) return "BREAKDOWN RISK";
  return "NEUTRAL";
}

// Build the technical part of a ticker snapshot from a close series.
// fastN/slowN are bar counts (defaults suit weekly bars: ~50d and ~200d).
export function technicals(closes, { fastN = 10, slowN = 40, rsBars = 4, periodsPerYear = 52 } = {}) {
  const price = closes?.at(-1) ?? null;
  const f = sma(closes, fastN), s = sma(closes, slowN);
  const out = {
    price,
    rsi: rsi(closes),
    macd: macd(closes),
    distFromFast: f ? round1(((price - f) / f) * 100) : null,
    distFromSlow: s ? round1(((price - s) / s) * 100) : null,
    ret4w: seriesReturn(closes, rsBars),
    volProxy: volatilityProxy(closes, periodsPerYear),
    distFrom52wHigh: distFromHigh(price, closes ? Math.max(...closes.slice(-periodsPerYear)) : null),
  };
  out.trend = trendLabel(out);
  return out;
}
