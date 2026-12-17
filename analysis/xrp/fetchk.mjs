// Binance kapanmış mumlarını indirir: node fetchk.mjs XRPUSDT 15m 2022-11-01 xrpusdt_15m3y.bin
import { writeFileSync } from 'node:fs';
const [sym, iv, from, out] = process.argv.slice(2);
const ms = { '15m': 900e3, '1h': 3600e3, '4h': 14400e3, '1d': 864e5 }[iv];
const rows = [];
for (let t = Date.parse(from + 'T00:00:00Z'); t < Date.now(); ) {
  const r = await (await fetch(`https://data-api.binance.vision/api/v3/klines?symbol=${sym}&interval=${iv}&startTime=${t}&limit=1000`)).json();
  if (!r.length) break;
  for (const k of r) if (k[0] + ms <= Date.now()) rows.push([k[0], +k[1], +k[2], +k[3], +k[4], +k[5]]);
  t = r.at(-1)[0] + ms;
}
const buf = new Float64Array(rows.length * 6); rows.forEach((r, i) => buf.set(r, i * 6));
writeFileSync(new URL('./' + out, import.meta.url), Buffer.from(buf.buffer));
let gaps = 0; for (let i = 1; i < rows.length; i++) if (rows[i][0] - rows[i - 1][0] !== ms) gaps++;
console.log(sym, iv, rows.length, 'mum,', gaps, 'boşluk,', new Date(rows[0][0]).toISOString().slice(0, 10), '→', new Date(rows.at(-1)[0]).toISOString().slice(0, 10));
