import { readFileSync, readdirSync } from 'node:fs';
const p = (x) => (x * 100).toFixed(1).padStart(7) + '%';
const dir = new URL('.', import.meta.url);
const load = (re) => readdirSync(dir).filter((f) => re.test(f)).flatMap((f) => JSON.parse(readFileSync(new URL(f, dir))).map((r) => ({ a: f, ...r, tot: r.ys.reduce((x, y) => x * (1 + y.ret), 1) - 1, dd: Math.min(...r.ys.map((y) => y.dd)), tr: r.ys.reduce((x, y) => x + y.trades, 0), win: r.ys.reduce((x, y) => x + y.win * y.trades, 0) / Math.max(1, r.ys.reduce((x, y) => x + y.trades, 0)), bhT: r.bh.reduce((x, y) => x * (1 + y), 1) - 1 })));
for (const [nm, re] of [['KRİPTO (4 coin × 4/8/12/24 sa)', /^F_(xrp|btc|eth|sol)\.json$/], ['GÜNLÜK (14 varlık)', /^F_d_/]]) {
  const A = load(re); console.log('\n=== ' + nm + ' ===');
  const by = (k) => { const g = {}; for (const r of A) (g[k(r)] ??= []).push(r); return Object.entries(g).map(([k, a]) => { const t = a.map((r) => r.tot).sort((x, y) => x - y); return { k, n: a.length, med: t[t.length >> 1], mean: t.reduce((x, y) => x + y) / t.length, pos: a.filter((r) => r.tot > 0).length, all3: a.filter((r) => r.ys.every((y) => y.ret > 0)).length, dd: a.reduce((x, r) => x + r.dd, 0) / a.length, tr: a.reduce((x, r) => x + r.tr, 0) / a.length, win: a.reduce((x, r) => x + r.win, 0) / a.length, yr: [0, 1, 2].map((j) => a.reduce((x, r) => x + r.ys[j].ret, 0) / a.length) }; }).sort((a, b) => b.med - a.med); };
  const f = (r) => r.k.padEnd(22) + ' medyan3y' + p(r.med) + ' ort' + p(r.mean) + ' | yıllar' + r.yr.map(p).join('') + ' | 3y kârlı ' + r.pos + '/' + r.n + ' her yıl ' + r.all3 + '/' + r.n + ' | DD' + p(r.dd) + ' | işlem/3y ' + r.tr.toFixed(1) + ' kazanan %' + (r.win * 100).toFixed(0);
  const t = A.map((r) => r.tot).sort((x, y) => x - y);
  const bh = [...new Set(A.map((r) => r.a + r.tf))].map((k) => A.find((r) => r.a + r.tf === k).bhT).sort((x, y) => x - y);
  console.log('TÜMÜ ' + A.length + ' yapılandırma: medyan3y' + p(t[t.length >> 1]) + ' | al-tut 3y medyan' + p(bh[bh.length >> 1]));
  for (const [h, k] of [['seviye', (r) => 'seviye ' + r.lvl], ['çıkış', (r) => 'çıkış ' + r.exit], ['pencere', (r) => 'N ' + r.N], ['periyot', (r) => 'tf ' + r.tf]]) { console.log('-- ' + h); by(k).forEach((r) => console.log(f(r))); }
  console.log('-- en iyi 5 (varlıklar arası medyan)'); by((r) => r.tf + '|N' + r.N + '|' + r.lvl + '|' + r.exit).slice(0, 5).forEach((r) => console.log(f(r)));
}
