import * as L from './lib.mjs';
const p = (x) => (x * 100).toFixed(1).padStart(7) + '%';
for (const m of [60, 240, 480, 720, 1440]) {
  const d = L.resample(m); const a = L.idxAt(d.T, L.TEST_START), mid = L.idxAt(d.T, L.MID), b = d.C.length;
  const rows = [];
  for (const s of L.buildStrategies(d)) {
    if (!/kesişimi|KAMA|Donchian|ER filtresi|MACD/.test(s.family)) continue;
    const pos = s.fn();
    let eq = 1, peak = 1, dd = 0, eqMid = 1;
    for (let t = a; t < b; t++) {
      const p0 = pos[t - 1] ? 1 : -1, p1 = pos[t] ? 1 : -1, p00 = pos[t - 2] ? 1 : -1;
      const r = p0 * (d.C[t] / d.C[t - 1] - 1) - L.FEE * Math.abs(p1 - p0);
      eq *= 1 + r; peak = Math.max(peak, eq); dd = Math.min(dd, eq / peak - 1); if (t === mid - 1) eqMid = eq;
    }
    rows.push({ name: s.name, ret: eq - 1, is: eqMid - 1, oos: eq / eqMid - 1, dd });
  }
  rows.sort((x, y) => y.ret - x.ret);
  const both = rows.filter((r) => r.is > 0 && r.oos > 0).length;
  console.log(`${m / 60} saat: iki yarıda da kârlı ${both}/${rows.length} | en iyi 3:`, rows.slice(0, 3).map((r) => `${r.name} ${p(r.ret)} (IS ${p(r.is)} OOS ${p(r.oos)} DD ${p(r.dd)})`).join(' ; '));
}
