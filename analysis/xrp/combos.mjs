// Varlığa özel sinyaller hangi göstergelerle birlikte kullanılmalı? (ileriye yürüyen sinyal pozisyonları üzerinde)
// Birleştirme: VE (s·r: gösterge onaylamazsa nakit), VEYA (max: biri al derse al), YARI (0,5·s + 0,5·r).
// Ortaklar: 28 klasik gösterge + piyasa geneli (hisse: BIST100 trendi; ETH/XRP: BTC trendi ve BTC_Signal).
// İki ölçüm: (1) sonradan bakınca her ortağın etkisi (kaçı iyileştirdi?), (2) dürüst: her yıl başında yalnızca
// geçmiş OOS döneme bakarak "tek" ya da en iyi ortak seçilir.
import { readFileSync } from 'node:fs';
import { ASSETS, rivals, evalPos } from './ind2.mjs';
import { wfSignal } from './signals.mjs';

const D = (s) => Date.parse(s + 'T00:00:00Z');
const idxT = (T, t) => { let lo = 0, hi = T.length; while (lo < hi) { const m = (lo + hi) >> 1; if (T[m] < t) lo = m + 1; else hi = m; } return lo; };
const p = (x) => (x >= 0 ? '+' : '') + (x * 100).toFixed(1) + '%';
const smaA = (x, n) => { const o = new Float64Array(x.length).fill(NaN); let s = 0; for (let i = 0; i < x.length; i++) { s += x[i]; if (i >= n) s -= x[i - n]; if (i >= n - 1) o[i] = s / n; } return o; };
// başka bir serinin sinyalini bu varlığın tarihlerine hizala (o tarihte ya da önce kapanmış son değer)
function align(T, T2, v2) { const o = new Float64Array(T.length); let j = 0; for (let i = 0; i < T.length; i++) { while (j + 1 < T2.length && T2[j + 1] <= T[i]) j++; o[i] = T2[j] <= T[i] ? v2[j] : 0; } return o; }
function loadRaw(file) { const r = new Float64Array(readFileSync(new URL(file, import.meta.url)).buffer.slice(0)); const T = [], C = []; for (let i = 0; i < r.length; i += 6) { T.push(r[i]); C.push(r[i + 4]); } return { T, C }; }

const W = Object.fromEntries(ASSETS.map((A) => [A.name, wfSignal(A)]));
const xu = loadRaw('max_xu100_1d.bin');
const mkt = (A, d) => {
  const o = {};
  if (A.cls === 'hisse') for (const N of [50, 200]) { const m = smaA(xu.C, N); o[`BIST100 > SMA${N}`] = align(d.T, xu.T, xu.C.map((c, i) => (c > m[i] ? 1 : 0))); }
  if (A.name === 'ETH' || A.name === 'XRP') {
    const b = W.BTC; const m = smaA(b.C, 50);
    o['BTC > SMA50'] = align(d.T, b.d.T, b.C.map((c, i) => (c > m[i] ? 1 : 0)));
    o['BTC_Signal'] = align(d.T, b.d.T, b.oos);
  }
  return o;
};
const MODES = { VE: (s, r) => s * r, VEYA: (s, r) => Math.max(s, r), YARI: (s, r) => 0.5 * s + 0.5 * r };

for (const A of ASSETS) {
  const w = W[A.name], d = w.d, n = d.C.length, fee = w.fee, ann = w.P.ann;
  const a0 = idxT(d.T, D(`${w.y0}-01-01`));
  const partners = { ...Object.fromEntries(Object.entries(rivals(d)).filter(([k]) => k !== 'Al ve tut')), ...mkt(A, d) };
  const combos = { Tek: w.oos };
  for (const [pn, r] of Object.entries(partners)) for (const [mn, f] of Object.entries(MODES)) combos[`${mn} ${pn}`] = Float64Array.from(w.oos, (s, i) => f(s, r[i]));
  const ev = (pos, a = a0, b = n) => evalPos(d, pos, a, b, fee, ann);
  const R = Object.fromEntries(Object.entries(combos).map(([k, pos]) => [k, ev(pos)]));
  const base = R.Tek;
  console.log(`\n================ ${A.name}_Signal · ${w.y0} → bugün · tek başına: yıllık ${p(base.cagr)}, Sharpe ${base.sharpe.toFixed(2)}, düşüş ${p(base.dd)} ================`);
  // (1) her mod için kaç ortak iyileştirdi + en iyi 3
  for (const mn of Object.keys(MODES)) {
    const ks = Object.keys(R).filter((k) => k.startsWith(mn + ' '));
    const up = ks.filter((k) => R[k].cagr > base.cagr).length, shUp = ks.filter((k) => R[k].sharpe > base.sharpe).length, ddUp = ks.filter((k) => R[k].dd > base.dd).length;
    const best = ks.sort((x, y) => R[y].cagr - R[x].cagr).slice(0, 3).map((k) => `${k.slice(mn.length + 1)} ${p(R[k].cagr)} (Sh ${R[k].sharpe.toFixed(2)}, düşüş ${p(R[k].dd)})`);
    console.log(`  ${mn.padEnd(5)} ${ks.length} ortaktan getiriyi artıran ${String(up).padStart(2)}, Sharpe'ı artıran ${String(shUp).padStart(2)}, düşüşü azaltan ${String(ddUp).padStart(2)} | sonradan en iyi: ${best.join(' · ')}`);
  }
  for (const k of Object.keys(R).filter((k) => /BIST100|BTC/.test(k))) console.log(`        piyasa ortağı ${k.padEnd(28)} yıllık ${p(R[k].cagr).padStart(7)} Sharpe ${R[k].sharpe.toFixed(2)} düşüş ${p(R[k].dd)}`);
  // (2) dürüst seçim: her yıl başında geçmiş OOS dönemde en kazançlı birleşim (Tek dahil)
  const names = Object.keys(combos), pos = new Float64Array(n), chosen = [];
  for (let y = w.y0; y <= w.yEnd; y++) {
    const a = idxT(d.T, D(`${y}-01-01`)), b = Math.min(n, idxT(d.T, D(`${y + 1}-01-01`))); if (a >= n) break;
    let pick = 'Tek';
    if (a - a0 > ann) { // en az 1 yıllık geçmiş
      const sc = (k) => Math.log(1 + ev(combos[k], a0, a).ret);
      pick = names.reduce((bst, k) => (sc(k) > sc(bst) ? k : bst), 'Tek');
    }
    for (let i = a; i < b; i++) pos[i] = combos[pick][i];
    chosen.push(`${y}: ${pick}`);
  }
  const wf = ev(pos);
  console.log(`  DÜRÜST (her yıl geçmişe bakarak seç): yıllık ${p(wf.cagr)} Sharpe ${wf.sharpe.toFixed(2)} düşüş ${p(wf.dd)}  ⇢ tek başına ${p(base.cagr)} / ${base.sharpe.toFixed(2)} / ${p(base.dd)}`);
  console.log('    seçimler:', chosen.join(' | '));
}
