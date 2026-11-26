// ─── Market regime ────────────────────────────────────────────────────────────
// Classifies the tape from VIX, an optional 0–100 macro score and index trends:
//   BULLISH / RISK-ON · NEUTRAL · DEFENSIVE · HIGH VOLATILITY ·
//   BREAKDOWN RISK · RECOVERY WATCH
// and returns scoring modifiers. Every input is optional.

export function buildRegime({ vix = null, macroScore = null, indexTrends = [], benchmarkRet4w = null } = {}) {
  const bear = indexTrends.filter((t) => t === "BEARISH" || t === "BREAKDOWN RISK").length;
  const bull = indexTrends.filter((t) => t === "BULLISH").length;
  const recover = indexTrends.filter((t) => t === "REVERSAL WATCH").length;
  const allBear = indexTrends.length > 0 && bear === indexTrends.length;

  let label;
  if (vix != null && vix >= 28) label = "HIGH VOLATILITY";
  else if (allBear || (macroScore != null && macroScore < 35)) label = "BREAKDOWN RISK";
  else if (recover >= 1 && (macroScore == null || macroScore >= 40)) label = "RECOVERY WATCH";
  else if (bear >= 1 || (macroScore != null && macroScore < 45) || (vix != null && vix >= 22)) label = "DEFENSIVE";
  else if (bull >= 1 && (macroScore == null || macroScore >= 60) && (vix == null || vix < 20)) label = "BULLISH / RISK-ON";
  else label = "NEUTRAL";

  const available = vix != null || macroScore != null || indexTrends.length > 0;
  return {
    available,
    label: available ? label : null,
    vix, macroScore, indexTrends, benchmarkRet4w,
    riskAddPenalty: label === "BREAKDOWN RISK" ? 12 : label === "DEFENSIVE" || label === "HIGH VOLATILITY" ? 7 : 0,
    strongSetupBonus: label === "BULLISH / RISK-ON" ? 5 : 0,
    confidenceCap: label === "HIGH VOLATILITY" ? "MEDIUM" : null,
  };
}

// Stock 4-week return minus benchmark 4-week return, in percentage points.
export function relativeStrength(t, regime) {
  if (t?.ret4w == null || regime?.benchmarkRet4w == null) return null;
  return Math.round((t.ret4w - regime.benchmarkRet4w) * 10) / 10;
}
