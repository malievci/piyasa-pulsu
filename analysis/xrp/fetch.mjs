// XRPUSDT 1 dakikalık mumları Binance'ten sayfalayarak indirir -> xrp_1m.bin (Float64: t,o,h,l,c,v)
import { writeFileSync } from 'node:fs';
const SYM = 'XRPUSDT';
const START = Date.UTC(2025, 9, 1); // 2025-10-01
const END = Date.now();
const STEP = 1000 * 60e3;
const chunks = [];
for (let t = START; t < END; t += STEP) chunks.push(t);
const out = new Map();
let done = 0;
async function get(t) {
  for (let a = 0; a < 6; a++) {
    try {
      const r = await fetch(`https://data-api.binance.vision/api/v3/klines?symbol=${SYM}&interval=1m&startTime=${t}&limit=1000`);
      if (r.status === 429 || r.status === 418) { await new Promise((s) => setTimeout(s, 5000 * (a + 1))); continue; }
      if (!r.ok) throw new Error(r.status);
      return await r.json();
    } catch (e) { await new Promise((s) => setTimeout(s, 1000 * (a + 1))); }
  }
  throw new Error('başarısız ' + t);
}
const queue = chunks.slice();
async function worker() {
  while (queue.length) {
    const t = queue.shift();
    const rows = await get(t);
    for (const k of rows) out.set(k[0], [k[0], +k[1], +k[2], +k[3], +k[4], +k[5]]);
    if (++done % 100 === 0) console.log(`${done}/${chunks.length}`);
  }
}
await Promise.all(Array.from({ length: 6 }, worker));
const rows = [...out.values()].sort((a, b) => a[0] - b[0]).filter((r) => r[0] + 60e3 <= END); // yalnızca kapanmış mumlar
const buf = new Float64Array(rows.length * 6);
rows.forEach((r, i) => buf.set(r, i * 6));
writeFileSync(new URL('./xrp_1m.bin', import.meta.url), Buffer.from(buf.buffer));
// boşluk kontrolü
let gaps = 0;
for (let i = 1; i < rows.length; i++) if (rows[i][0] - rows[i - 1][0] !== 60e3) gaps++;
console.log(`mum: ${rows.length}, ilk: ${new Date(rows[0][0]).toISOString()}, son: ${new Date(rows.at(-1)[0]).toISOString()}, boşluk: ${gaps}`);
