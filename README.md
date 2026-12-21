# momentum-engine

[![test](https://github.com/omrijon/momentum-engine/actions/workflows/test.yml/badge.svg)](https://github.com/omrijon/momentum-engine/actions/workflows/test.yml)

A transparent, zero-dependency **0–100 scoring engine for stocks**. It turns price action, your own thesis inputs and the market regime into one explainable score, a band and a confidence level.

Every score shows its work: which factors were available, how much each weighed, the strongest input and the main drag. Missing data lowers confidence instead of being guessed.

> Decision support only. Not investment advice.

## Features

- **Indicators from a close series:** RSI (Wilder), MACD 12/26/9, SMAs, N-bar return, annualized volatility, distance from 52-week high, risk/reward.
- **Trend labels:** `BULLISH`, `BEARISH`, `REVERSAL WATCH`, `BREAKDOWN RISK`, `NEUTRAL`.
- **Market regime:** classifies the tape from VIX, an optional macro score and index trends, then applies penalties, bonuses and confidence caps.
- **Ten weighted factors**, all overridable:

| Factor | Default weight | What it measures |
|---|---|---|
| Technical trend | 15 | Trend label from RSI, MACD and moving averages |
| Conviction | 15 | Your conviction (HIGH/MEDIUM/LOW) and stance (BUY/WAIT/SPEC/AVOID) |
| Portfolio fit | 10 | Owned vs. watchlist, thesis documented or not |
| Allocation risk | 10 | Position size vs. a configurable guide (default 15%) |
| Risk / reward | 10 | Upside to target vs. risk to support |
| Momentum | 10 | RSI zones, MACD state, relative strength vs. benchmark |
| Downside risk | 10 | Volatility, drawdown, defined stop |
| Market regime | 10 | Tape classification, with a relative-strength offset |
| Data quality | 5 | Share of inputs present |
| Historical reliability | 5 | Win rate of the entry signal in your own tracked history (≥5 obs) |

**Bands:** 80+ strong · 65–79 positive · 50–64 neutral · 35–49 caution · <35 high risk. Owned and unowned tickers get different labels, for example `STRONG HOLD` vs. `STRONG CANDIDATE`.

**Confidence** comes from weight coverage (≥85% HIGH, ≥60% MEDIUM, ≥35% LOW). Below 35% there is no score: `score` is `null` and the band is `INSUFFICIENT DATA`. A high-volatility regime caps it at MEDIUM, and stale data drops it to LOW.

## Quick start

```bash
git clone https://github.com/omrijon/momentum-engine.git
cd momentum-engine
npm run demo   # synthetic data, no API keys
npm test
```

```js
import { technicals, buildRegime, riskReward, scoreAll } from "./src/index.js";

const tech = technicals(weeklyCloses);          // any data source you like
const regime = buildRegime({ vix: 17, macroScore: 62, indexTrends: ["BULLISH"], benchmarkRet4w: 1.8 });

const results = scoreAll([{
  ticker: "XYZ", owned: false, onWatchlist: true,
  conviction: "HIGH", stance: "BUY",
  ...tech,
  riskRewardRatio: riskReward(tech.price, 140, 95),
  dataQuality: 90,
}], { regime, weights: { momentum: 15 } });
```

## Backtest

Check whether the score ranks forward returns on your own data. At each date the engine sees only past closes (no look-ahead), and the outcome is the return over the next `horizon` bars.

### From a price file

Any CSV with the columns `date` (YYYY-MM-DD), `ticker` and `close` works. Use closes adjusted for dividends and splits.

```bash
node bin/momentum-backtest.mjs prices.csv            # weekly bars, 4 weeks forward
node bin/momentum-backtest.mjs prices.csv --help     # daily bars, horizon, JSON output
```

### From code

```js
import { backtest } from "./src/index.js";

const res = backtest({
  AAA: { dates: datesA, closes: closesA },   // ISO dates, so different histories line up
  BBB: { dates: datesB, closes: closesB },
}, {
  warmup: 40,      // bars a ticker needs before its first score
  horizon: 4,      // forward bars measured
  step: 4,         // non-overlapping windows
  minNames: 5,     // tickers needed on a date for it to count
  meta: (ticker) => ({ conviction: "MEDIUM" }),
  ctx: (ticker, t, date) => ({ /* regime, weights at that date */ }),
});

res.ic;        // mean same-date rank correlation between score and forward return
res.tStat;     // ic divided by its standard error (null when windows overlap)
res.pooledIc;  // one correlation over everything, for comparison
res.byBand;    // [{ band, n, meanReturn, meanExcess, hitRate }, ...]
```

### Reading the result

- **`ic` compares tickers with each other on the same date.** A rally that lifts every ticker adds nothing to it. `pooledIc` mixes in market moves and can look strong when the score has no skill.
- **`unscored` counts snapshots with too little data for a score.** Price data alone covers 35% of the default weights, exactly the minimum. If you raise the weight of a factor you have no data for, nothing gets scored.
- **`tStat` asks whether the result could be luck.** Below 2 in absolute value, treat it as luck. If you try many settings and keep the best one, 2 is too low a bar.

`npm run backtest` runs it on synthetic random walks, where the IC should be near zero.

### Results on real data

| Universe | Period | Dates | Same-date IC | t |
|---|---|---|---|---|
| 24 ETFs, weekly bars, 4 weeks forward | Oct 2005 to Nov 2026 | 276 | 0.024 | 1.6 |

**This does not show that the score predicts returns.** The IC is slightly positive, but t is below 2. ETFs scoring 65 to 79 beat the same-date average by 0.09% over four weeks, before costs, and none scored 80 or higher.

What to know about this test:

- The universe and settings were fixed before the run, and it was run once with the default weights.
- Only three factors were tested: technical trend, momentum and downside risk, 35% of the total weight. The others need your own inputs, which have no history here.
- The ETFs are XLB, XLE, XLF, XLI, XLK, XLP, XLU, XLV, XLY, EWA, EWC, EWG, EWH, EWI, EWJ, EWL, EWM, EWP, EWQ, EWS, EWU, EWW, EWY and EWZ. All still trade today, so some survivorship bias remains.
- Prices are adjusted daily closes from Yahoo Finance. They are not included in this repo.

## Input schema

All fields are optional. Factors without data are skipped, not guessed.

| Field | Type | Notes |
|---|---|---|
| `ticker` | string | |
| `owned`, `onWatchlist` | boolean | Leave `owned` out if unknown; `false` means no position |
| `conviction` | `HIGH` \| `MEDIUM` \| `LOW` | |
| `stance` | `BUY` \| `WAIT` \| `SPEC` \| `AVOID` | |
| `tags` | string[] | `defensive`, `value`, `low-beta` add portfolio-fit points |
| `allocationPct` | number | % of portfolio |
| `trend`, `rsi`, `macd`, `ret4w`, `volProxy`, `distFrom52wHigh` | | Produced by `technicals()` |
| `riskRewardRatio`, `stop`, `entryGrade`, `entrySignal`, `dataQuality` | | |

Context (`ctx`): `regime`, `weights`, `maxAllocationPct`, `reliability` (`{ [signal]: { winRate, observations } }`), `staleData`.

## Design principles

1. **Explainable over clever.** Every point can be traced back to a factor and a note.
2. **Missing data is not neutral data.** It shrinks coverage and confidence.
3. **Bring your own data.** No fetchers, no keys, no network calls. Pipe in prices from any source.

## Contributing

Bug reports and pull requests are welcome. See [CONTRIBUTING.md](CONTRIBUTING.md) for how to run the tests, and [CHANGELOG.md](CHANGELOG.md) for what changed.

## License

MIT
