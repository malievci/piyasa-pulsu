// Fibonacci stratejileri: 3 yıl, her yıl ayrı (yalnızca alım, %0,22 gidiş-dönüş maliyet)
import { writeFileSync } from 'node:fs';
import * as Lb from './lib.mjs';
import { fibPos } from './fib.mjs';
const { resample, idxAt, netReturns, stats } = Lb;
const YEARS = [['2024', '2023-12-17', '2024-12-17'], ['2025', '2024-12-17', '2025-12-17'], ['2026', '2025-12-17', '2026-12-17']];
const out = [];
for (const m of (process.env.TFS || '240,480,720,1440').split(',').map(Number)) {
  const d = resample(m);
  for (const N of [50, 100, 200]) for (const lvl of [0.382, 0.5, 0.618]) for (const exit of ['tp', 'fail', 'ext']) {
    const pos = fibPos(d, { N, lvl, exit });
    const net = netReturns(d.C, pos);
    const ys = YEARS.map(([, a, b]) => stats(d, pos, net, idxAt(d.T, Date.parse(a)), idxAt(d.T, Date.parse(b))));
    const bh = YEARS.map(([, a, b]) => { const A = idxAt(d.T, Date.parse(a)), B = idxAt(d.T, Date.parse(b)); return d.C[B - 1] / d.C[A - 1] - 1; });
    out.push({ tf: m, N, lvl, exit, ys, bh });
  }
}
writeFileSync(new URL('./' + process.env.OUT, import.meta.url), JSON.stringify(out));
