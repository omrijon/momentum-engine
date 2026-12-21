// ─── Price files ──────────────────────────────────────────────────────────────
// Turn CSV text (columns: date, ticker, close) into the series that backtest()
// reads. Bad rows throw with their line number instead of being skipped.

const DAY = 864e5;
const iso = (ms) => new Date(ms).toISOString().slice(0, 10);

function isDate(s) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const ms = Date.parse(s);
  return !Number.isNaN(ms) && iso(ms) === s;
}

export function parsePriceCsv(text) {
  const lines = text.replace(/^\uFEFF/, "").split(/\r?\n/);
  const cells = (l) => l.split(",").map((c) => c.trim().replace(/^"(.*)"$/, "$1").trim());
  const header = cells(lines[0]).map((h) => h.toLowerCase());
  const col = {};
  for (const name of ["date", "ticker", "close"]) {
    col[name] = header.indexOf(name);
    if (col[name] < 0) throw new Error(`The header needs a "${name}" column (found: ${header.join(", ")})`);
  }

  const byTicker = new Map();
  for (let i = 1; i < lines.length; i++) {
    if (!lines[i].trim()) continue;
    const c = cells(lines[i]);
    const date = c[col.date], ticker = c[col.ticker], raw = c[col.close], close = Number(raw);
    const fail = (why) => { throw new Error(`line ${i + 1}: ${why}`); };
    if (!ticker) fail("missing ticker");
    if (!isDate(date ?? "")) fail(`date "${date}" is not a valid YYYY-MM-DD date`);
    if (!raw || !Number.isFinite(close) || close <= 0) fail(`close "${raw}" is not a positive number`);
    if (!byTicker.has(ticker)) byTicker.set(ticker, new Map());
    const rows = byTicker.get(ticker);
    if (rows.has(date)) fail(`duplicate row for ${ticker} on ${date}`);
    rows.set(date, close);
  }
  if (!byTicker.size) throw new Error("The file has no rows");

  const out = {};
  for (const [ticker, rows] of byTicker) {
    const dates = [...rows.keys()].sort();
    out[ticker] = { dates, closes: dates.map((d) => rows.get(d)) };
  }
  return out;
}

// Last close of each Monday to Friday week, labelled with that week's Friday.
// The final week is dropped when the data stops before its Friday.
export function toWeekly(seriesByTicker) {
  const friday = (d) => {
    const ms = Date.parse(d);
    const sinceMonday = (new Date(ms).getUTCDay() + 6) % 7;
    return iso(ms + (4 - sinceMonday) * DAY);
  };
  let last = "";
  for (const s of Object.values(seriesByTicker)) if (s.dates.length && s.dates.at(-1) > last) last = s.dates.at(-1);

  const out = {};
  for (const [ticker, s] of Object.entries(seriesByTicker)) {
    const weeks = new Map();
    s.dates.forEach((d, i) => weeks.set(friday(d), s.closes[i]));
    const kept = [...weeks].filter(([week]) => week <= last);
    out[ticker] = { dates: kept.map(([w]) => w), closes: kept.map(([, c]) => c) };
  }
  return out;
}
