import { writeFileSync } from 'node:fs';
const sym = process.argv[2];
const START = Date.UTC(2024, 10, 1);
const rows = [];
for (let t = START; t < Date.now(); ) {
  const r = await (await fetch(`https://data-api.binance.vision/api/v3/klines?symbol=${sym}&interval=4h&startTime=${t}&limit=1000`)).json();
  if (!r.length) break;
  for (const k of r) if (k[0] + 14400e3 <= Date.now()) rows.push([k[0], +k[1], +k[2], +k[3], +k[4], +k[5]]);
  t = r.at(-1)[0] + 14400e3;
}
const buf = new Float64Array(rows.length * 6); rows.forEach((r, i) => buf.set(r, i * 6));
writeFileSync(new URL(`./${sym.toLowerCase()}_4h2y.bin`, import.meta.url), Buffer.from(buf.buffer));
console.log(sym, rows.length, 'x 4 saatlik mum');
