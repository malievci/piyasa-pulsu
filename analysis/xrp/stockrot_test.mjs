import { UNIVERSES, load, rotate, buyHold } from './stockrot.mjs';
const p = (x) => (x >= 0 ? '+' : '') + (x * 100).toFixed(1) + '%';
const YEARS = ['2024', '2025', '2026'];
const OFFS = [0, 10, 20, 30]; // takvim günü kaydırma (sağlamlık)
const CFG = [];
for (const L of [21, 63, 126]) for (const K of [1, 2, 3, 5]) for (const R of [5, 21]) for (const filt of ['none', 'abs', 'mkt']) CFG.push({ L, K, R, filt });
for (const [uname, Uc] of Object.entries(UNIVERSES)) {
  const U = load([...Uc.syms, Uc.index]); const idx = U.px.pop();
  const win = [];
  for (const y of YEARS) for (const o of OFFS) {
    const A = Date.UTC(+y - 1, 11, 17) - o * 864e5, B = Date.UTC(+y, 11, 17) - o * 864e5;
    win.push({ y, o, a: U.days.findIndex((t) => t >= A), b: U.days.findIndex((t) => t >= B) });
  }
  win.forEach((w) => { if (w.b < 0) w.b = U.days.length; });
  const ew = win.map((w) => buyHold(U, w.a, w.b));
  const ix = win.map((w) => { const r = idx[w.b - 1] / idx[w.a - 1] - 1; let t = 0, d = 0; for (let i = w.a - 1; i < w.b; i++) { t = Math.max(t, idx[i]); d = Math.min(d, idx[i] / t - 1); } return { ret: r, dd: d }; });
  const avg = (a, f) => a.reduce((x, y) => x + f(y), 0) / a.length;
  console.log(`\n===== ${uname.toUpperCase()} (${Uc.syms.length} hisse) — ${win.length} pencere (3 yıl × 4 başlangıç)`);
  console.log('Eşit ağırlık al-tut'.padEnd(34), 'ort yıllık', p(avg(ew, (r) => r.ret)).padStart(7), '| yıllar', YEARS.map((y) => p(avg(ew.filter((_, i) => win[i].y === y), (r) => r.ret))).join(' '), '| ort.DD', p(avg(ew, (r) => r.dd)));
  console.log('Endeks'.padEnd(34), 'ort yıllık', p(avg(ix, (r) => r.ret)).padStart(7), '| yıllar', YEARS.map((y) => p(avg(ix.filter((_, i) => win[i].y === y), (r) => r.ret))).join(' '), '| ort.DD', p(avg(ix, (r) => r.dd)));
  const rows = CFG.map((c) => { const rs = win.map((w) => rotate(U, idx, w.a, w.b, c)); return { c, rs, m: avg(rs, (r) => r.ret), dd: avg(rs, (r) => r.dd), beat: rs.filter((r, i) => r.ret > ew[i].ret).length, beatIx: rs.filter((r, i) => r.ret > ix[i].ret).length, yr: YEARS.map((y) => avg(rs.filter((_, i) => win[i].y === y), (r) => r.ret)), turn: avg(rs, (r) => r.turn), expo: avg(rs, (r) => r.expo) }; });
  rows.sort((a, b) => b.m - a.m);
  const f = (r) => `L${r.c.L} K${r.c.K} R${r.c.R} ${r.c.filt}`.padEnd(22) + ` ort yıllık ${p(r.m).padStart(7)} | yıllar ${r.yr.map(p).join(' ')} | ort.DD ${p(r.dd)} | sepeti geçti ${r.beat}/${win.length} endeksi ${r.beatIx}/${win.length} | devir/yıl ${r.turn.toFixed(1)} | yatırımda %${(r.expo * 100).toFixed(0)}`;
  console.log('-- en iyi 10'); rows.slice(0, 10).forEach((r) => console.log(f(r)));
  console.log('-- en kötü 3'); rows.slice(-3).forEach((r) => console.log(f(r)));
  const sorted = rows.map((r) => r.m).sort((a, b) => a - b);
  console.log(`-- ${rows.length} ayarın medyanı ${p(sorted[sorted.length >> 1])}; sepeti ortalamada geçen ayar sayısı ${rows.filter((r) => r.m > avg(ew, (x) => x.ret)).length}/${rows.length}`);
  for (const [h, g] of [['L', (r) => r.c.L], ['K', (r) => r.c.K], ['R', (r) => r.c.R], ['filtre', (r) => r.c.filt]]) {
    const gr = {}; for (const r of rows) (gr[g(r)] ??= []).push(r);
    console.log(`   ${h}: ` + Object.entries(gr).map(([k, a]) => `${k} → ort ${p(avg(a, (r) => r.m))}, DD ${p(avg(a, (r) => r.dd))}, sepeti geçme %${(avg(a, (r) => r.beat / win.length) * 100).toFixed(0)}`).join(' | '));
  }
}
