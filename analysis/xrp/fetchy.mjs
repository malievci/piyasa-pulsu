// Yahoo günlük tüm geçmiş: node fetchy.mjs BIMAS.IS max_bimas_1d.bin
import { writeFileSync } from 'node:fs';
const [sym, out] = process.argv.slice(2);
const url = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(sym)}?interval=1d&period1=0&period2=${Math.floor(Date.now() / 1000)}&events=split%2Cdiv`;
const j = await (await fetch(url, { headers: { 'User-Agent': 'Mozilla/5.0 (compatible; piyasa-pulsu/1.0)', Accept: 'application/json' } })).json();
const r = j.chart.result[0], q = r.indicators.quote[0], adj = r.indicators.adjclose?.[0]?.adjclose;
const rows = [];
r.timestamp.forEach((t, i) => {
  const c = q.close[i]; if (c == null || !(c > 0)) return;
  const f = adj && adj[i] > 0 ? adj[i] / c : 1; // bölünme/temettü düzeltmesi tüm fiyatlara
  rows.push([Math.floor(t / 86400) * 864e5, (q.open[i] ?? c) * f, (q.high[i] ?? c) * f, (q.low[i] ?? c) * f, c * f, q.volume[i] ?? 0]);
});
const buf = new Float64Array(rows.length * 6); rows.forEach((x, i) => buf.set(x, i * 6));
writeFileSync(new URL('./' + out, import.meta.url), Buffer.from(buf.buffer));
console.log(sym, rows.length, 'gün', new Date(rows[0][0]).toISOString().slice(0, 10), '→', new Date(rows.at(-1)[0]).toISOString().slice(0, 10), 'ilk', rows[0][4].toFixed(4), 'son', rows.at(-1)[4].toFixed(2));
