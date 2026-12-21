# Changelog

## 0.3.0 (2026-12-21)

### Fixed

- **Backtest IC no longer rewards market-wide moves.** It used to pool every ticker and date into one correlation, so a shared rally could look like skill. On simulated prices with nothing to pick, the old figure was 0.34. `ic` now compares tickers on the same date.
- A ticker with almost no data no longer gets a score. An empty one used to score 70, `POSITIVE WATCH`.
- RSI of a flat price series is 50, not 100.
- A factor with zero weight is no longer named as the strongest input or main drag, or listed as missing.
- The clone command in the README works.

### Added

- `momentum-backtest`, a command that runs the backtest on a CSV price file.
- `parsePriceCsv()` and `toWeekly()`.
- `tStat`, `dates`, `unscored`, `icByDate` and `meanExcess` in backtest results, and dated series as input.
- First results on real data, in the README.

### Changed (may affect your code)

- `score` is `null` and `band` is `INSUFFICIENT DATA` when less than 35% of factor weight has data. `topPositive` and `topRisk` are `null` too.
- Allocation risk counts as missing when `owned` is not set. Pass `owned: false` for a ticker you do not hold.
- `ic` has a new meaning and needs at least 5 tickers per date (`minNames`). The old figure is now `pooledIc`.
- Node 18.11 or later is required.

## 0.2.0 (2026-11-26)

- Walk-forward backtest with rank IC.
- Tests on Node 18, 20 and 22.

## 0.1.0 (2026-11-26)

- First release.
