// 3 yıl × zaman dilimi × strateji (yalnızca alım, spot): her test yılı ayrı değerlendirilir.
// DATA=xrpusdt_15m3y.bin BARMIN=15 TFS=15,60,240,480,720,1440 node grid3y.mjs
import { writeFileSync } from 'node:fs';
import * as L from './lib.mjs';
const YEARS = [['2024', '2023-12-17', '2024-12-17'], ['2025', '2024-12-17', '2025-12-17'], ['2026', '2025-12-17', '2026-12-17']];
const TFS = (process.env.TFS || '15,60,240,480,720,1440').split(',').map(Number);
const out = [];
for (const m of TFS) {
  const d = L.resample(m);
  const win = YEARS.map(([y, a, b]) => [y, L.idxAt(d.T, Date.parse(a)), L.idxAt(d.T, Date.parse(b))]);
  const bh = win.map(([, a, b]) => d.C[b - 1] / d.C[a - 1] - 1);
  const er10 = L.er(d.C, 10);
  const diag = win.map(([, a, b]) => { const ab = []; let e = 0; for (let t = a; t < b; t++) { ab.push(Math.abs(d.C[t] / d.C[t - 1] - 1)); e += er10[t]; } ab.sort((x, y) => x - y); return { er10: e / (b - a), cost: (2 * L.FEE) / ab[ab.length >> 1] }; });
  for (const s of L.buildStrategies(d)) {
    const pos = s.fn(); const net = L.netReturns(d.C, pos);
    out.push({ tf: m, name: s.name, family: s.family, bh, diag, y: win.map(([, a, b]) => L.stats(d, pos, net, a, b)) });
  }
  console.error(m, 'dk bitti');
}
writeFileSync(new URL('./' + (process.env.OUT || 'grid3y.json'), import.meta.url), JSON.stringify(out));
