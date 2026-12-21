#!/usr/bin/env node
import { readFileSync } from "node:fs";
import { parseArgs } from "node:util";
import { backtest, parsePriceCsv, toWeekly } from "../src/index.js";

const USAGE = `Usage: momentum-backtest <prices.csv> [options]

The file needs the columns date (YYYY-MM-DD), ticker and close.

  --bars weekly|daily  weekly (default) keeps one close per week
  --horizon <n>        forward bars to measure (default 4 weekly, 20 daily)
  --step <n>           bars between observations (default: same as horizon)
  --min-names <n>      tickers needed on a date (default 5)
  --json               print the summary as JSON
  --help               show this text`;

function whole(name, value, fallback) {
  if (value == null) return fallback;
  if (!/^[1-9]\d*$/.test(value)) throw new Error(`--${name} must be a positive whole number, got "${value}"`);
  return Number(value);
}

function run() {
  const { values: o, positionals } = parseArgs({
    allowPositionals: true,
    options: {
      bars: { type: "string", default: "weekly" }, horizon: { type: "string" }, step: { type: "string" },
      "min-names": { type: "string" }, json: { type: "boolean" }, help: { type: "boolean" },
    },
  });
  if (o.help) return console.log(USAGE);
  if (positionals.length !== 1) throw new Error(`Expected one price file.\n\n${USAGE}`);
  if (!["weekly", "daily"].includes(o.bars)) throw new Error(`--bars must be weekly or daily, got "${o.bars}"`);

  const daily = o.bars === "daily";
  const horizon = whole("horizon", o.horizon, daily ? 20 : 4);
  const step = whole("step", o.step, horizon);
  const minNames = whole("min-names", o["min-names"], 5);
  const prices = parsePriceCsv(readFileSync(positionals[0], "utf8"));

  const { obs, icByDate, ...summary } = backtest(daily ? prices : toWeekly(prices), {
    horizon, step, minNames,
    warmup: daily ? 200 : 40,
    technicalsOpts: daily ? { fastN: 50, slowN: 200, rsBars: 20, periodsPerYear: 252 } : undefined,
  });
  const report = {
    tickers: Object.keys(prices).length, bars: o.bars, step,
    from: icByDate[0]?.date ?? null, to: icByDate.at(-1)?.date ?? null, ...summary,
  };
  if (o.json) return console.log(JSON.stringify(report, null, 2));

  const cell = (v, w, suffix = "") => (v == null ? "-" : v + suffix).padStart(w);
  console.log(`${report.tickers} tickers, ${report.observations} observations, ${report.dates} dates (${report.from ?? "-"} to ${report.to ?? "-"})`);
  console.log(`Same-date IC ${report.ic ?? "-"}   t ${report.tStat ?? "-"}   pooled IC ${report.pooledIc ?? "-"}\n`);
  console.log("Band        n   mean fwd   vs same date   hit rate");
  for (const b of report.byBand) {
    console.log(`${b.band.padEnd(6)} ${cell(b.n, 6)} ${cell(b.meanReturn, 10, "%")} ${cell(b.meanExcess, 14, "%")} ${cell(b.hitRate, 10, "%")}`);
  }
  console.log("");
  if (report.ic == null) console.log(`No date had ${minNames} scored tickers, so there is no IC.`);
  else if (report.tStat == null) console.log("No t statistic: it needs at least 3 dates and non-overlapping windows (step >= horizon).");
  else if (Math.abs(report.tStat) < 2) console.log("|t| is below 2, so this result is consistent with luck.");
  else console.log(`|t| is ${Math.abs(report.tStat)}: unlikely to be luck in this sample. The score ranked returns ${report.ic > 0 ? "the right way round" : "backwards"}.`);
}

try {
  run();
} catch (e) {
  console.error(e.code === "ENOENT" ? `File not found: ${e.path}` : e.message);
  process.exitCode = 1;
}
