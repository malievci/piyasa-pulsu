// 3 yıllık sonuçların özeti
import { readFileSync, readdirSync } from 'node:fs';
const J = (f) => JSON.parse(readFileSync(new URL('./' + f, import.meta.url)));
const p = (x) => (x * 100).toFixed(1).padStart(7) + '%';
const tfN = (m) => (m < 60 ? `${m} dk` : m < 1440 ? `${m / 60} sa` : '1 gün');
const YRS = ['2024', '2025', '2026'];
const comp = (rs) => rs.reduce((a, r) => a * (1 + r), 1) - 1;
console.log('##### Strateji ızgarası (yalnızca alım), yıllar 2024 / 2025 / 2026 #####');
for (const c of ['xrp', 'btc', 'eth', 'sol']) {
  const g = J(`grid3y_${c}.json`);
  console.log(`\n== ${c.toUpperCase()}  al-tut: ${g[0].bh.map(p).join(' ')} ==`);
  for (const m of [...new Set(g.map((r) => r.tf))]) {
    const rs = g.filter((r) => r.tf === m);
    const all3 = rs.filter((r) => r.y.every((y) => y.ret > 0)).length;
    const best = rs.map((r) => ({ ...r, tot: comp(r.y.map((y) => y.ret)), worst: Math.min(...r.y.map((y) => y.ret)) })).sort((a, b) => b.tot - a.tot);
    const med = best.map((r) => r.tot).sort((a, b) => a - b)[best.length >> 1];
    console.log(tfN(m).padEnd(6), 'maliyet/hareket', rs[0].diag.map((x) => x.cost.toFixed(2)).join('/'), 'ER10', rs[0].diag.map((x) => x.er10.toFixed(2)).join('/'),
      '| 3 yılda da kârlı', `${all3}/${rs.length}`, '| medyan 3y', p(med), '| en iyi:', best.slice(0, 2).map((r) => `${r.name} 3y${p(r.tot)} [${r.y.map((y) => p(y.ret).trim()).join(' ')}] DD${p(Math.min(...r.y.map((y) => y.dd)))}`).join(' ; '));
  }
}
console.log('\n##### Öğrenen bot varyantları #####');
const L = {};
for (const f of readdirSync(new URL('.', import.meta.url)).filter((f) => /^L_.*\.json$/.test(f))) {
  const [, asset, yr] = f.match(/^L_(.*)_(\d{4})\.json$/);
  for (const r of J(f)) ((L[r.name] ??= {})[`${asset}|${r.tf}`] ??= {})[yr] = r;
}
const names = Object.keys(L);
const groups = { kripto: (k) => !k.startsWith('d_'), 'kripto 4-12sa': (k) => !k.startsWith('d_') && /\|(240|480|720)$/.test(k), 'günlük piyasa': (k) => k.startsWith('d_') };
for (const [gn, fk] of Object.entries(groups)) {
  console.log(`\n== ${gn} ==`);
  for (const n of names) {
    const keys = Object.keys(L[n]).filter(fk);
    const tot = keys.map((k) => comp(YRS.map((y) => L[n][k][y].ret)));
    const byY = YRS.map((y) => keys.reduce((a, k) => a + L[n][k][y].ret, 0) / keys.length);
    const dd = keys.reduce((a, k) => a + Math.min(...YRS.map((y) => L[n][k][y].dd)), 0) / keys.length;
    const beatV0 = keys.filter((k) => comp(YRS.map((y) => L[n][k][y].ret)) > comp(YRS.map((y) => L[names[0]][k][y].ret)) + 1e-9).length;
    const posY = keys.reduce((a, k) => a + YRS.filter((y) => L[n][k][y].ret > 0).length, 0);
    const med = [...tot].sort((a, b) => a - b)[tot.length >> 1];
    console.log(n.padEnd(30), 'yıllık ort', byY.map(p).join(''), '| 3y medyan', p(med), 'ort', p(tot.reduce((a, b) => a + b, 0) / tot.length), '| ort.DD', p(dd), '| V0dan iyi', `${beatV0}/${keys.length}`, '| kârlı yıl', `${posY}/${keys.length * 3}`);
  }
}
