// Zarar durdur / kâr al taramasının özeti (3 yıl)
import { readFileSync, readdirSync } from 'node:fs';
const p = (x) => (x * 100).toFixed(1).padStart(7) + '%';
const pc = (x) => (x ? '%' + Math.round(x * 100) : '—');
const files = readdirSync(new URL('.', import.meta.url)).filter((f) => /^S_.*\.json$/.test(f));
const cell = {}; // key: asset|tf|mode|sl|tp|ts -> {year: res}
for (const f of files) {
  const [, asset, yr] = f.match(/^S_(.*)_(\d{4})\.json$/);
  for (const r of JSON.parse(readFileSync(new URL('./' + f, import.meta.url)))) {
    (cell[`${asset}|${r.tf}|${r.mode}|${r.sl}|${r.tp}|${r.ts}`] ??= {})[yr] = r;
  }
}
const YR = ['2024', '2025', '2026'];
function table(title, filt, mode, top = 12) {
  const groups = {};
  for (const [k, v] of Object.entries(cell)) {
    const [asset, tf, md, sl, tp, ts] = k.split('|');
    if (md !== mode || !filt(asset, +tf)) continue;
    (groups[`${sl}|${tp}|${ts}`] ??= []).push({ asset, tf, ys: YR.map((y) => v[y]) });
  }
  const base = groups['0|0|0'];
  const baseTot = Object.fromEntries(base.map((b) => [b.asset + b.tf, b.ys.reduce((a, r) => a * (1 + r.ret), 1) - 1]));
  const rows = Object.entries(groups).map(([k, arr]) => {
    const [sl, tp, ts] = k.split('|').map(Number);
    const tot = arr.map((b) => b.ys.reduce((a, r) => a * (1 + r.ret), 1) - 1);
    const sorted = [...tot].sort((a, b) => a - b);
    const byY = YR.map((_, j) => arr.reduce((a, b) => a + b.ys[j].ret, 0) / arr.length);
    return {
      sl, tp, ts, mean: tot.reduce((a, b) => a + b, 0) / tot.length, med: sorted[sorted.length >> 1], min: sorted[0],
      dd: arr.reduce((a, b) => a + Math.min(...b.ys.map((r) => r.dd)), 0) / arr.length,
      beat: arr.filter((b, i) => tot[i] > baseTot[b.asset + b.tf] + 1e-9).length, n: arr.length, byY,
      risk: arr.reduce((a, b) => a + b.ys.reduce((s, r) => s + r.risk, 0), 0) / arr.length,
    };
  });
  rows.sort((a, b) => b.med - a.med);
  const fmt = (r) => `SL ${pc(r.sl).padStart(4)} TP ${pc(r.tp).padStart(5)} İZ ${pc(r.ts).padStart(4)} | medyan ${p(r.med)} ort ${p(r.mean)} en kötü ${p(r.min)} | yıllar${r.byY.map(p).join('')} | ort.DD ${p(r.dd)} | yalın bottan iyi ${r.beat}/${r.n} | risk çıkışı/3y ${r.risk.toFixed(1)}`;
  console.log(`\n=== ${title} (${mode}) ===`);
  console.log('YALIN  ' + fmt(rows.find((r) => !r.sl && !r.tp && !r.ts)));
  rows.slice(0, top).forEach((r, i) => console.log(String(i + 1).padStart(2) + '.    ' + fmt(r)));
  console.log('-- yalnızca SL:'); rows.filter((r) => r.sl && !r.tp && !r.ts).sort((a, b) => a.sl - b.sl).forEach((r) => console.log('       ' + fmt(r)));
  console.log('-- yalnızca TP:'); rows.filter((r) => !r.sl && r.tp && !r.ts).sort((a, b) => a.tp - b.tp).forEach((r) => console.log('       ' + fmt(r)));
  console.log('-- yalnızca iz süren:'); rows.filter((r) => !r.sl && !r.tp && r.ts).sort((a, b) => a.ts - b.ts).forEach((r) => console.log('       ' + fmt(r)));
}
const crypto = (a) => !a.startsWith('d_');
const sel = process.argv[2] || 'all';
if (sel === 'all' || sel === 'c8') { table('Kripto 8 saat (4 coin)', (a, tf) => crypto(a) && tf === 480, 'close'); table('Kripto 8 saat (4 coin)', (a, tf) => crypto(a) && tf === 480, 'intrabar', 6); }
if (sel === 'all' || sel === 'c') table('Kripto 4-12 saat (4 coin × 3 periyot)', (a) => crypto(a), 'close', 8);
if (sel === 'all' || sel === 'x') table('Yalnız XRP 8 saat', (a, tf) => a === 'xrp' && tf === 480, 'close', 8);
if (sel === 'all' || sel === 'd') table('Günlük piyasa (14 varlık)', (a) => !crypto(a), 'close', 8);
