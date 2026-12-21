import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { parsePriceCsv, toWeekly } from "../src/index.js";

const cli = fileURLToPath(new URL("../bin/momentum-backtest.mjs", import.meta.url));

test("parsePriceCsv groups by ticker and sorts by date", () => {
  const s = parsePriceCsv('\uFEFFTicker,Date,Close\r\nAAA,2024-01-03,11\r\n"AAA","2024-01-02","10"\r\nBBB,2024-01-02,5\r\n');
  assert.deepEqual(s, { AAA: { dates: ["2024-01-02", "2024-01-03"], closes: [10, 11] }, BBB: { dates: ["2024-01-02"], closes: [5] } });
});

test("parsePriceCsv names the line that is wrong", () => {
  const h = "date,ticker,close\n";
  assert.throws(() => parsePriceCsv("date,close\n2024-01-02,1"), /ticker/);
  assert.throws(() => parsePriceCsv(h + "2024-01-02,A,1\n2024-01-03,A,"), /line 3.*close/);
  assert.throws(() => parsePriceCsv(h + "2024-01-02,A,-1"), /line 2.*close/);
  assert.throws(() => parsePriceCsv(h + "02/01/2024,A,1"), /line 2.*date/);
  assert.throws(() => parsePriceCsv(h + "2024-02-31,A,1"), /line 2.*date/);
  assert.throws(() => parsePriceCsv(h + "2024-01-02,A,1\n2024-01-02,A,2"), /line 3.*duplicate/);
  assert.throws(() => parsePriceCsv(h), /no rows/);
});

test("toWeekly keeps the last close of each week and drops an unfinished one", () => {
  const w = toWeekly({ A: {
    // Fri 5 Jan, then a week ending Thu 11 Jan (holiday), a full week, then Mon 22 Jan
    dates: ["2024-01-04", "2024-01-05", "2024-01-11", "2024-01-19", "2024-01-22"],
    closes: [1, 2, 3, 4, 5],
  } });
  // Labelled by the Friday, so tickers line up even when one misses a day.
  assert.deepEqual(w, { A: { dates: ["2024-01-05", "2024-01-12", "2024-01-19"], closes: [2, 3, 4] } });
});

test("the command runs on a price file and reports errors cleanly", () => {
  const dir = mkdtempSync(join(tmpdir(), "momentum-"));
  try {
    const rows = ["date,ticker,close"];
    for (let k = 0; k < 6; k++) for (let i = 0; i < 80; i++) {
      const d = new Date(Date.UTC(2022, 0, 7) + i * 7 * 864e5).toISOString().slice(0, 10);
      rows.push(`${d},T${k},${(100 + k * i * 0.3 + Math.sin(i + k) * 4).toFixed(2)}`);
    }
    const file = join(dir, "p.csv");
    writeFileSync(file, rows.join("\n"));
    const ok = spawnSync(process.execPath, [cli, file, "--json"], { encoding: "utf8" });
    assert.equal(ok.status, 0, ok.stderr);
    const out = JSON.parse(ok.stdout);
    assert.equal(out.tickers, 6);
    assert.ok(out.dates > 0);
    assert.match(spawnSync(process.execPath, [cli, file], { encoding: "utf8" }).stdout, /IC/);
    const days = ["date,ticker,close"];
    for (let k = 0; k < 6; k++) for (let i = 0, n = 0; n < 260; i++) {
      const d = new Date(Date.UTC(2022, 0, 3) + i * 864e5);
      if (d.getUTCDay() % 6 === 0) continue;
      days.push(`${d.toISOString().slice(0, 10)},T${k},${(100 + k * n * 0.1 + Math.sin(n / 5 + k) * 4).toFixed(2)}`);
      n++;
    }
    const dailyFile = join(dir, "d.csv");
    writeFileSync(dailyFile, days.join("\n"));
    const daily = JSON.parse(spawnSync(process.execPath, [cli, dailyFile, "--bars", "daily", "--json"], { encoding: "utf8" }).stdout);
    assert.equal(daily.horizon, 20);
    assert.equal(daily.observations, 6 * 2);   // bars 200 and 220 have a full 20 bar window; 240 does not
    for (const args of [[], [join(dir, "nope.csv")], [file, "--horizon", "x"], [file, "--bars", "hourly"]]) {
      const bad = spawnSync(process.execPath, [cli, ...args], { encoding: "utf8" });
      assert.equal(bad.status, 1);
      assert.ok(bad.stderr.length > 0 && !bad.stderr.includes("    at "));
    }
  } finally {
    rmSync(dir, { recursive: true });
  }
});
