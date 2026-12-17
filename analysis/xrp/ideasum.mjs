// Öneri testlerinin özeti: getiri, düşüş, getiri/düşüş oranı, piyasada kalma oranı
import { readFileSync, readdirSync } from 'node:fs';
const p = (x) => (x * 100).toFixed(1).padStart(7) + '%';
const YR = ['2024', '2025', '2026'];
const pre = process.argv[2] || 'I';
const L = {};
for (const f of readdirSync(new URL('.', import.meta.url)).filter((f) => new RegExp(`^${pre}_.*\\.json$`).test(f))) {
  const [, a, y] = f.match(/^[A-Z]_(.*)_(\d{4})\.json$/);
  for (const r of JSON.parse(readFileSync(new URL('./' + f, import.meta.url)))) ((L[r.name] ??= {})[a + '|' + r.tf] ??= {})[y] = r;
}
const names = Object.keys(L);
const groups = [
  ['Kripto 4-12 sa (4 coin × 3 periyot)', (k) => !k.startsWith('d_'), () => true],
  ['Kripto 8 sa (4 coin)', (k) => !k.startsWith('d_') && k.endsWith('|480'), () => true],
  ['Altcoin 8 sa (XRP/ETH/SOL)', (k) => /^(xrp|eth|sol)\|480$/.test(k), () => true],
  ['Günlük 14 varlık', (k) => k.startsWith('d_'), (n) => !/^(2|3a|3b|3c)/.test(n)],
];
for (const [g, fk, fn] of groups) {
  console.log('\n== ' + g);
  for (const n of names.filter(fn)) {
    const ks = Object.keys(L[n]).filter(fk); if (!ks.length) continue;
    const tot = ks.map((k) => YR.reduce((a, y) => a * (1 + L[n][k][y].ret), 1) - 1);
    const b = ks.map((k) => YR.reduce((a, y) => a * (1 + L[names[0]][k][y].ret), 1) - 1);
    const dd = ks.map((k) => Math.min(...YR.map((y) => L[n][k][y].dd)));
    const s = [...tot].sort((x, y) => x - y);
    const mean = tot.reduce((x, y) => x + y) / tot.length, mdd = dd.reduce((x, y) => x + y) / dd.length;
    const expo = ks.reduce((a, k) => a + YR.reduce((x, y) => x + L[n][k][y].expo, 0) / 3, 0) / ks.length;
    const calmar = ks.map((k, i) => (Math.pow(1 + tot[i], 1 / 3) - 1) / Math.max(0.01, -dd[i])).sort((x, y) => x - y);
    console.log(n.padEnd(36), 'medyan3y', p(s[s.length >> 1]), 'ort', p(mean), 'en kötü', p(s[0]), '| yıllar', YR.map((y) => p(ks.reduce((a, k) => a + L[n][k][y].ret, 0) / ks.length)).join(''), '| ort.DD', p(mdd), '| yıllık getiri/DD', calmar[calmar.length >> 1].toFixed(2), '| piyasada', p(expo), '| temelden iyi', tot.filter((t, i) => t > b[i] + 1e-9).length + '/' + ks.length);
  }
}
