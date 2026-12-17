// domrot.mjs stratejisinin parametre hassasiyeti (günlük karar)
process.env.NOMAIN = '1';
const { make, run, T, n, avg, p } = await import('./domrot.mjs');
const DAY = 864e5;
const wins = []; for (const y of [2024, 2025, 2026]) for (const o of [0, 10, 20, 30]) { const a = T.findIndex((t) => t >= Date.UTC(y - 1, 11, 17) - o * DAY); let b = T.findIndex((t) => t >= Date.UTC(y, 11, 17) - o * DAY); wins.push({ y, a, b: b < 0 ? n : b }); }
const res = [];
for (const L of [30, 40, 50, 60, 75, 100]) for (const [mname, opt] of [['sepet', {}], ['en güçlü 3 (30g)', { K: 3, mL: 30 }], ['en güçlü 3 (60g)', { K: 3, mL: 60 }], ['en güçlü 2 (60g)', { K: 2, mL: 60 }], ['en güçlü 5 (60g)', { K: 5, mL: 60 }]]) {
  const f = make(L, opt); const rs = wins.map(({ y, a, b }) => ({ y, ...run(f, a, b, 1) }));
  const yr = [2024, 2025, 2026].map((y) => avg(rs.filter((r) => r.y === y), (r) => r.ret));
  res.push({ L, mname, m: avg(rs, (r) => r.ret), c3: yr.reduce((x, y) => x * (1 + y), 1) - 1, yr, dd: avg(rs, (r) => r.dd) });
}
for (const r of res) console.log(`SMA${r.L}`.padEnd(7), r.mname.padEnd(18), `ort yıllık ${p(r.m).padStart(7)} | 3 yıl ${p(r.c3).padStart(8)} | yıllar ${r.yr.map(p).join(' ')} | DD ${p(r.dd)}`);
// BTC > SMA_L temel çizgisi
const { up, px } = await import('./domrot.mjs');
for (const L of [30, 40, 50, 60, 75, 100]) { const u = up(px[0], L); const f = (j) => [u[j] ? 1 : 0, ...new Array(9).fill(0)]; const rs = wins.map(({ y, a, b }) => ({ y, ...run(f, a, b, 1) })); const yr = [2024, 2025, 2026].map((y) => avg(rs.filter((r) => r.y === y), (r) => r.ret)); console.log(`BTC>SMA${L}`.padEnd(26), `3 yıl ${p(yr.reduce((x, y) => x * (1 + y), 1) - 1)} | yıllar ${yr.map(p).join(' ')} | DD ${p(avg(rs, (r) => r.dd))}`); }
