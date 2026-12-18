// Varlığa özel sinyaller: BIMAS_Signal, ASELS_Signal, BTC_Signal, ETH_Signal, XRP_Signal.
// Her varlık aynı yapı taşı ailesinden kendi ayarını seçer; hedef kendi içinde en yüksek kazanç (log büyüme).
// Dürüst ölçüm: İLERİYE YÜRÜYEN TEST. Her yılın başında yalnızca o güne kadarki veriyle seçim yapılır
// (en yüksek kazançlı 5 ayarın pozisyon ortalaması) ve o yıl hiç görülmemiş veride işlem yapılır.
// Karşılaştırma: al-tut, 28 klasik gösterge ayarı ve "klasik göstergeler arasından aynı yöntemle seçim".
import { writeFileSync } from 'node:fs';
import { ASSETS, CLS, load, rivals, evalPos, volOf, scoreOf, refOf, memo } from './ind2.mjs';

const D = (s) => Date.parse(s + 'T00:00:00Z');
const OOS_FROM = { BIMAS: 2011, ASELS: 2011, BTC: 2020, ETH: 2020, XRP: 2021 };
const TOPK = 5;

/* ---------- Sinyal ailesi ----------
   L: uzun ufuk trend skoru (rejim), S: kısa ufuk trend skoru (zamanlama); skor = ortalama[ ln(C_t/C_{t-h}) / (σ√h) ], ±2 kırpılıp /2.
   Rejim↑ & zamanlama↑ → 1 · rejim↑ & zamanlama↓ → x (geri çekilme payı) · rejim↓ & zamanlama↑ → y (ralli payı) · ikisi ↓ → 0
   Dip alma: rejim↑ iken S < −d (sert geri çekilme) → 1.  Risk payı (c=1): min(1, σ_ref/σ).  L = yok → rejim hep ↑.      */
const LH = { 'L40-160': [40, 80, 160], 'L80-320': [80, 160, 320], 'L120-250': [120, 250], yok: null };
const SH = { 'S5-20': [5, 10, 20], 'S10-40': [10, 20, 40], 'S20-80': [20, 40, 80] };
function grid() {
  const g = [];
  for (const [ln, lh] of Object.entries(LH)) for (const [sn, sh] of Object.entries(SH))
    for (const a of lh ? [-0.1, 0, 0.1] : [0]) for (const b of [-0.1, 0, 0.1]) for (const x of [0, 0.5, 1]) for (const y of lh ? [0, 0.5, 1] : [0])
      for (const dip of [0, 0.4, 0.7]) for (const c of [0, 1]) {
        if (x === 1 && dip) continue; // x=1 zaten geri çekilmede tam pozisyon
        g.push({ ln, sn, lh, sh, a, b, x, y, dip, c, h: 0.05, band: 0.25, volN: 20, refN: 504 });
      }
  return g;
}
const label = (p) => `${p.ln} ${p.sn} a=${p.a} b=${p.b} geri=${p.x} ralli=${p.y} dip=${p.dip || 'yok'} risk=${p.c ? 'açık' : 'kapalı'}`;
export function signalPos(C, p) {
  const n = C.length;
  const { sig, lc } = memo(C, 'sig' + p.volN, () => volOf(C, p.volN));
  const L = p.lh ? memo(C, `sc${p.volN}:${p.lh}`, () => scoreOf(lc, sig, p.lh)) : null, S = memo(C, `sc${p.volN}:${p.sh}`, () => scoreOf(lc, sig, p.sh));
  const ref = p.c ? memo(C, `ref${p.volN}:${p.refN}`, () => refOf(sig, p.refN)) : null;
  const pos = new Float64Array(n); let cur = 0, lu = 1, su = 0;
  for (let i = 0; i < n; i++) {
    if ((L && isNaN(L[i])) || isNaN(S[i])) { pos[i] = 0; continue; }
    if (L) { if (L[i] > p.a + p.h) lu = 1; else if (L[i] < p.a - p.h) lu = 0; }
    if (S[i] > p.b + p.h) su = 1; else if (S[i] < p.b - p.h) su = 0;
    let tr = lu ? (su ? 1 : p.x) : (su ? p.y : 0);
    if (lu && p.dip && S[i] < -p.dip) tr = 1;
    const rk = p.c ? (isNaN(ref[i]) ? 1 : Math.min(1, ref[i] / sig[i])) : 1;
    const tgt = tr * rk;
    if (tgt === 0 || Math.abs(tgt - cur) >= p.band || (tgt === 1 && cur < 1 && 1 - cur >= p.band / 2)) cur = tgt;
    pos[i] = cur;
  }
  return pos;
}

// Günlük net log getirilerin birikimli toplamı (komisyon dahil): pencere kazancı O(1)
function cumLog(C, pos, fee) {
  const n = C.length, cum = new Float32Array(n); let s = 0, cur = 0;
  for (let i = 1; i < n; i++) {
    if (cur) s += Math.log(1 + cur * (C[i] / C[i - 1] - 1));
    if (pos[i] !== cur) { s += Math.log(1 - Math.abs(pos[i] - cur) * fee); cur = pos[i]; }
    cum[i] = s;
  }
  return cum;
}
const firstValid = (pos) => { let i = 0; while (i < pos.length && !pos[i]) i++; return i; };
const idxT = (T, t) => { let lo = 0, hi = T.length; while (lo < hi) { const m = (lo + hi) >> 1; if (T[m] < t) lo = m + 1; else hi = m; } return lo; };
const p = (x) => (x >= 0 ? '+' : '') + (x * 100).toFixed(1) + '%';

const G = grid();
export function wfSignal(A) {
  const d = load(A), C = d.C, n = C.length, P = CLS[A.cls], fee = P.fee;
  // eğitim başlangıcı: en uzun ufuk + referans oynaklık penceresi dolduktan sonra
  const t0 = A.cls === 'hisse' ? 320 + 504 + 5 : 330; // kripto: kısa geçmiş, risk payı referansı dolana kadar 1 sayılır
  const sigs = G.map((g) => { const pos = signalPos(C, g); return { g, cum: cumLog(C, pos, fee) }; });
  const riv = Object.entries(rivals(d)).map(([nm, pos]) => ({ nm, pos, cum: cumLog(C, pos, fee) }));
  const y0 = OOS_FROM[A.name], yEnd = new Date(d.T[n - 1]).getUTCFullYear();
  const oos = new Float64Array(n), oosRiv = new Float64Array(n); const picks = [];
  for (let y = y0; y <= yEnd; y++) {
    const a = idxT(d.T, D(`${y}-01-01`)), b = Math.min(n, idxT(d.T, D(`${y + 1}-01-01`)));
    if (a >= n) break;
    const gain = (cum) => cum[a - 1] - cum[t0];
    const top = sigs.map((s, k) => [k, gain(s.cum)]).sort((u, v) => v[1] - u[1]).slice(0, TOPK);
    const posK = top.map(([k]) => signalPos(C, sigs[k].g));
    for (let i = a; i < b; i++) oos[i] = posK.reduce((s, q) => s + q[i], 0) / TOPK;
    const bestR = riv.filter((r) => r.nm !== 'Al ve tut').map((r) => [r, gain(r.cum)]).sort((u, v) => v[1] - u[1])[0][0];
    for (let i = a; i < b; i++) oosRiv[i] = bestR.pos[i];
    picks.push({ y, sig: label(sigs[top[0][0]].g), riv: bestR.nm });
  }
  return { d, C, n, P, fee, t0, sigs, riv, y0, yEnd, oos, oosRiv, picks };
}
if (process.argv[1]?.endsWith("signals.mjs")) console.log(`Sinyal ailesi: ${G.length} ayar; klasik rakip: 28 ayar. Seçim: her yıl başında geçmişteki en kazançlı ${TOPK} ayarın ortalaması.\n`);
const report = {};
const isMain = process.argv[1] && import.meta.url.endsWith(process.argv[1].replace(/\\/g, '/').split('/').pop());
if (isMain) {
for (const A of ASSETS) {
  const { d, C, n, P, fee, t0, sigs, riv, y0, yEnd, oos, oosRiv, picks } = wfSignal(A);
  // OOS dönemi değerlendirmesi
  const a = idxT(d.T, D(`${y0}-01-01`));
  const ev = (pos) => evalPos(d, pos, a, n, fee, P.ann);
  const rows = [[`${A.name}_Signal (ileriye yürüyen)`, ev(oos)], ['Klasik gösterge seçimi (aynı yöntem)', ev(oosRiv)], ['Al ve tut', ev(riv.find((r) => r.nm === 'Al ve tut').pos)]];
  const rivFixed = riv.filter((r) => r.nm !== 'Al ve tut').map((r) => [r.nm, ev(r.pos)]).sort((u, v) => v[1].cagr - u[1].cagr);
  rows.push([`En iyi klasik (geriye bakarak!): ${rivFixed[0][0]}`, rivFixed[0][1]]);
  const sma = rivFixed.find((r) => r[0] === 'SMA50'); rows.push(['SMA50', sma[1]]);
  const rankAll = [[`${A.name}_Signal`, rows[0][1]], ...rivFixed, ['Al ve tut', rows[2][1]]].sort((u, v) => v[1].cagr - u[1].cagr).findIndex((r) => r[0] === `${A.name}_Signal`) + 1;
  // Bugün için son ayar: tüm veriyle en kazançlı 5 ayar
  const finalTop = sigs.map((s, k) => [k, s.cum[n - 1] - s.cum[t0]]).sort((u, v) => v[1] - u[1]).slice(0, TOPK).map(([k]) => sigs[k].g);
  console.log(`================ ${A.name}_Signal · ileriye yürüyen test ${y0} → bugün (${((n - a) / P.ann).toFixed(1)} yıl) ================`);
  for (const [nm, r] of rows) console.log(`  ${nm.padEnd(52)} yıllık ${p(r.cagr).padStart(7)}  toplam ${p(r.ret).padStart(9)}  Sharpe ${r.sharpe.toFixed(2).padStart(5)}  düşüş ${p(r.dd).padStart(7)}  işlem/yıl ${r.turn.toFixed(1).padStart(4)}  yatırımda %${(r.expo * 100).toFixed(0)}`);
  console.log(`  → yıllık getiride 30 aday (sinyal + 28 klasik + al-tut) arasında ${rankAll}. sırada`);
  // yıl yıl
  const yrs = picks.map(({ y }) => { const s = idxT(d.T, D(`${y}-01-01`)), e = Math.min(n, idxT(d.T, D(`${y + 1}-01-01`))); const f = (pos) => evalPos(d, pos, s, e, fee, P.ann).ret; return `${y}: ${p(f(oos))} / ${p(f(riv.find((r) => r.nm === 'Al ve tut').pos))}`; });
  console.log('  Yıl yıl (sinyal / al-tut):', yrs.join(' · '));
  console.log('  Bugünkü ayar (tüm geçmişle en kazançlı 5):'); finalTop.forEach((g) => console.log('     ', label(g)));
  console.log('  Yıllara göre seçilen birinci ayar:', picks.map((q) => `${q.y}: ${q.sig}`).slice(-3).join(' | '), '\n');
  report[A.name] = { rows: rows.map(([nm, r]) => ({ nm, ...r })), rankAll, final: finalTop.map(label), years: yrs };
}
writeFileSync(new URL('signals_results.json', import.meta.url), JSON.stringify(report));
}
