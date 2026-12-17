import { writeFileSync } from 'node:fs';
const sym = process.argv[2];
const START = Date.UTC(2025, 9, 1);
const rows = [];
for (let t = START; t < Date.now(); ) {
  const r = await (await fetch(`https://data-api.binance.vision/api/v3/klines?symbol=${sym}&interval=1h&startTime=${t}&limit=1000`)).json();
  if (!r.length) break;
  for (const k of r) if (k[0] + 3600e3 <= Date.now()) rows.push([k[0], +k[1], +k[2], +k[3], +k[4], +k[5]]);
  t = r.at(-1)[0] + 3600e3;
}
const buf = new Float64Array(rows.length * 6); rows.forEach((r, i) => buf.set(r, i * 6));
writeFileSync(new URL(`./${sym.toLowerCase()}_1h.bin`, import.meta.url), Buffer.from(buf.buffer));
console.log(sym, rows.length, 'saatlik mum');
