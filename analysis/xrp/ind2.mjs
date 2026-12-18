// Yeni gösterge, 2. tasarım: BIMAS, ASELS, BTC, ETH, XRP; mümkün olan en uzun günlük geçmiş.
// Tasarım → doğrulama → sınav. Parametreler yalnızca tasarım döneminde seçilir (varlık sınıfı başına tek set),
// rakip göstergeler de aynı dönemde kendi en iyi ayarlarına getirilir.
//   node ind2.mjs            → tasarım + doğrulama (sınav gizli)
//   SHOW_TEST=1 node ind2.mjs → sınav dönemini de yazdır
import { readFileSync, writeFileSync } from 'node:fs';
const DIR = new URL('.', import.meta.url);
const D = (s) => Date.parse(s + 'T00:00:00Z');
const ASSETS = [
  { name: 'BIMAS', file: 'max_bimas_1d.bin', cls: 'hisse', from: D('2005-07-22') },
  { name: 'ASELS', file: 'max_asels_1d.bin', cls: 'hisse', from: D('2001-01-01') },
  { name: 'BTC', file: 'max_btcusdt_1d.bin', cls: 'kripto', from: D('2017-08-17') },
  { name: 'ETH', file: 'max_ethusdt_1d.bin', cls: 'kripto', from: D('2017-08-17') },
  { name: 'XRP', file: 'max_xrpusdt_1d.bin', cls: 'kripto', from: D('2018-05-04') },
];
const CLS = {
  hisse: { fee: 0.002, ann: 252, periods: { t1: [D('2006-01-01'), D('2011-01-01')], t2: [D('2011-01-01'), D('2016-01-01')], tasarım: [D('2006-01-01'), D('2016-01-01')], doğrulama: [D('2016-01-01'), D('2021-01-01')], sınav: [D('2021-01-01'), D('2026-12-19')] } },
  kripto: { fee: 0.001, ann: 365, periods: { t1: [D('2018-03-01'), D('2020-01-01')], t2: [D('2020-01-01'), D('2022-01-01')], tasarım: [D('2018-03-01'), D('2022-01-01')], doğrulama: [D('2022-01-01'), D('2023-07-01')], sınav: [D('2023-07-01'), D('2026-12-19')] } },
};
function load(a) {
  const r = new Float64Array(readFileSync(new URL(a.file, DIR)).buffer.slice(0));
  const T = [], O = [], H = [], L = [], C = [], V = [];
  for (let i = 0; i < r.length; i += 6) if (r[i] >= a.from) { T.push(r[i]); O.push(r[i + 1]); H.push(r[i + 2]); L.push(r[i + 3]); C.push(r[i + 4]); V.push(r[i + 5]); }
  return { T, O, H, L, C, V };
}

/* ----------------- yardımcılar ----------------- */
const smaA = (x, n) => { const o = new Float64Array(x.length).fill(NaN); let s = 0; for (let i = 0; i < x.length; i++) { s += x[i]; if (i >= n) s -= x[i - n]; if (i >= n - 1) o[i] = s / n; } return o; };
const emaA = (x, n) => { const o = new Float64Array(x.length), k = 2 / (n + 1); o[0] = x[0]; for (let i = 1; i < x.length; i++) o[i] = o[i - 1] + k * (x[i] - o[i - 1]); return o; };
const rsiA = (c, n) => { const o = new Float64Array(c.length).fill(50); let g = 0, l = 0; for (let i = 1; i < c.length; i++) { const d = c[i] - c[i - 1]; const up = Math.max(d, 0), dn = Math.max(-d, 0); if (i <= n) { g += up / n; l += dn / n; } else { g = (g * (n - 1) + up) / n; l = (l * (n - 1) + dn) / n; } if (i >= n) o[i] = l === 0 ? 100 : 100 - 100 / (1 + g / l); } return o; };
const stdA = (x, n) => { const m = smaA(x, n), o = new Float64Array(x.length).fill(NaN); for (let i = n - 1; i < x.length; i++) { let v = 0; for (let j = i - n + 1; j <= i; j++) v += (x[j] - m[i]) ** 2; o[i] = Math.sqrt(v / n); } return o; };
const atrA = (d, n) => { const o = new Float64Array(d.C.length).fill(NaN); let a = 0; for (let i = 1; i < d.C.length; i++) { const tr = Math.max(d.H[i] - d.L[i], Math.abs(d.H[i] - d.C[i - 1]), Math.abs(d.L[i] - d.C[i - 1])); a = i <= n ? a + tr / n : (a * (n - 1) + tr) / n; if (i >= n) o[i] = a; } return o; };
const rollMax = (x, n) => x.map((_, i) => { let m = -Infinity; for (let j = Math.max(0, i - n + 1); j <= i; j++) m = Math.max(m, x[j]); return m; });
const rollMin = (x, n) => x.map((_, i) => { let m = Infinity; for (let j = Math.max(0, i - n + 1); j <= i; j++) m = Math.min(m, x[j]); return m; });
const state = (n, f) => { const p = new Float64Array(n); let s = 0; for (let i = 0; i < n; i++) { const v = f(i, s); if (v === 1 || v === 0) s = v; p[i] = s; } return p; };
const kamaA = (c, n) => { const o = new Float64Array(c.length).fill(NaN), f = 2 / 3, s = 2 / 31; o[n] = c[n]; for (let i = n + 1; i < c.length; i++) { let v = 0; for (let j = i - n + 1; j <= i; j++) v += Math.abs(c[j] - c[j - 1]); const e = v > 0 ? Math.abs(c[i] - c[i - n]) / v : 0; const sc = (e * (f - s) + s) ** 2; o[i] = o[i - 1] + sc * (c[i] - o[i - 1]); } return o; };

/* ----------------- RAKİP GÖSTERGELER (ikili: 1 yatırımda, 0 nakit) ----------------- */
function rivals(d) {
  const C = d.C, n = C.length, out = {};
  out['Al ve tut'] = new Float64Array(n).fill(1);
  for (const N of [20, 50, 100, 200]) { const m = smaA(C, N); out[`SMA${N}`] = Float64Array.from(C, (c, i) => (c > m[i] ? 1 : 0)); }
  for (const [a, b] of [[10, 50], [20, 100], [50, 200]]) { const f = smaA(C, a), s = smaA(C, b); out[`SMA${a}/${b} kesişim`] = Float64Array.from(C, (_, i) => (f[i] > s[i] ? 1 : 0)); }
  { const e12 = emaA(C, 12), e26 = emaA(C, 26), m = e12.map((x, i) => x - e26[i]), sg = emaA(m, 9); out['MACD > sinyal'] = Float64Array.from(m, (x, i) => (i > 35 && x > sg[i] ? 1 : 0)); out['MACD > 0'] = Float64Array.from(m, (x, i) => (i > 35 && x > 0 ? 1 : 0)); }
  { const r = rsiA(C, 14); out['RSI 30/70 dönüş'] = state(n, (i) => (r[i] < 30 ? 1 : r[i] > 70 ? 0 : -1)); out['RSI > 50'] = Float64Array.from(r, (x) => (x > 50 ? 1 : 0)); }
  { const m = smaA(C, 20), s = stdA(C, 20); out['Bollinger dönüş'] = state(n, (i) => (C[i] < m[i] - 2 * s[i] ? 1 : C[i] > m[i] ? 0 : -1)); out['Bollinger kırılım'] = state(n, (i) => (C[i] > m[i] + 2 * s[i] ? 1 : C[i] < m[i] ? 0 : -1)); }
  for (const [p, k] of [[10, 3], [10, 2], [20, 3]]) {
    const a = atrA(d, p); let up = NaN, dn = NaN, dir = 1; const o = new Float64Array(n);
    for (let i = 1; i < n; i++) { if (isNaN(a[i])) continue; const mid = (d.H[i] + d.L[i]) / 2, bu = mid + k * a[i], bl = mid - k * a[i]; up = isNaN(up) || bu < up || C[i - 1] > up ? bu : up; dn = isNaN(dn) || bl > dn || C[i - 1] < dn ? bl : dn; dir = dir === 1 ? (C[i] < dn ? -1 : 1) : (C[i] > up ? 1 : -1); o[i] = dir > 0 ? 1 : 0; }
    out[`Supertrend(${p},${k})`] = o;
  }
  for (const N of [10, 20, 30]) { const k = kamaA(C, N); out[`KAMA(${N})`] = Float64Array.from(C, (c, i) => (c > k[i] ? 1 : 0)); }
  for (const [a, b] of [[20, 10], [55, 20], [100, 50]]) { const hi = rollMax(d.H, a), lo = rollMin(d.L, b); out[`Donchian ${a}/${b}`] = state(n, (i) => (i > a && C[i] >= hi[i - 1] ? 1 : i > b && C[i] <= lo[i - 1] ? 0 : -1)); }
  { // Ichimoku: fiyat bulutun üstünde
    const mid = (h, l, p) => h.map((_, i) => (i < p - 1 ? NaN : (Math.max(...h.slice(i - p + 1, i + 1)) + Math.min(...l.slice(i - p + 1, i + 1))) / 2));
    const ten = mid(d.H, d.L, 9), kij = mid(d.H, d.L, 26), sb = mid(d.H, d.L, 52);
    out['Ichimoku bulut üstü'] = Float64Array.from(C, (c, i) => { if (i < 78) return 0; const a = (ten[i - 26] + kij[i - 26]) / 2, b = sb[i - 26]; return c > Math.max(a, b) ? 1 : 0; });
  }
  { // ADX/DMI
    const N = 14; let tr = 0, pd = 0, md = 0, adx = 0; const o = new Float64Array(n);
    for (let i = 1; i < n; i++) {
      const up = d.H[i] - d.H[i - 1], dn = d.L[i - 1] - d.L[i]; const p = up > dn && up > 0 ? up : 0, m = dn > up && dn > 0 ? dn : 0;
      const t = Math.max(d.H[i] - d.L[i], Math.abs(d.H[i] - C[i - 1]), Math.abs(d.L[i] - C[i - 1]));
      tr = tr - tr / N + t; pd = pd - pd / N + p; md = md - md / N + m;
      const pdi = tr ? pd / tr : 0, mdi = tr ? md / tr : 0, dx = pdi + mdi ? Math.abs(pdi - mdi) / (pdi + mdi) : 0; adx = adx + (dx - adx) / N;
      o[i] = i > 3 * N && pdi > mdi && adx > 0.2 ? 1 : 0;
    }
    out['ADX>20 ve +DI>-DI'] = o;
  }
  { // Parabolic SAR (0,02/0,2)
    let up = true, sar = d.L[0], ep = d.H[0], af = 0.02; const o = new Float64Array(n);
    for (let i = 1; i < n; i++) {
      sar = sar + af * (ep - sar);
      if (up) { sar = Math.min(sar, d.L[i - 1], d.L[Math.max(0, i - 2)]); if (d.L[i] < sar) { up = false; sar = ep; ep = d.L[i]; af = 0.02; } else if (d.H[i] > ep) { ep = d.H[i]; af = Math.min(0.2, af + 0.02); } }
      else { sar = Math.max(sar, d.H[i - 1], d.H[Math.max(0, i - 2)]); if (d.H[i] > sar) { up = true; sar = ep; ep = d.H[i]; af = 0.02; } else if (d.L[i] < ep) { ep = d.L[i]; af = Math.min(0.2, af + 0.02); } }
      o[i] = up ? 1 : 0;
    }
    out['Parabolic SAR'] = o;
  }
  for (const N of [126, 252]) out[`Momentum ${N}g > 0`] = Float64Array.from(C, (c, i) => (i >= N && c > C[i - N] ? 1 : 0));
  return out;
}

/* ----------------- YENİ GÖSTERGE: Oynaklığa Göre Ayarlı Çok Ufuklu Trend (OÇT) -----------------
   1) σ: günlük log getirilerin üssel ortalamalı oynaklığı (yarı ömür ~ volN gün).
   2) Trend skoru: her ufuk h için z_h = ln(C_t / C_{t-h}) / (σ·√h), ±2 ile kırpılıp /2 → [-1, 1];
      ufukların ortalaması. Tek bir ortalamaya bağlı kalmaz; kısa ve uzun vadenin uzlaşısını ölçer
      ve hareketi varlığın kendi gürültüsüne böler (sakin yükseliş = güçlü, çalkantılı sıçrama = zayıf).
   3) Trend payı: (skor − θ) / w, 0..1 aralığına kırpılır (w = 0 ise basamak).
   4) Risk payı: min(1, c · σ_ref / σ). σ_ref = varlığın son 2 yıldaki ortanca oynaklığı → mutlak eşik yok,
      her varlık kendi "normal" riskine göre ölçülür. Oynaklık patlayınca pozisyon otomatik küçülür.
   5) Hedef pozisyon = trend payı × risk payı; işlem yalnızca hedef mevcut pozisyondan `band` kadar
      uzaklaşınca (ya da hedef 0 olunca) yapılır → komisyon kontrolü. Kaldıraç ve açığa satış yok.        */
const MEMO = new WeakMap();
const memo = (C, k, f) => { let m = MEMO.get(C); if (!m) MEMO.set(C, (m = new Map())); if (!m.has(k)) m.set(k, f()); return m.get(k); };
export function oct(C, p) {
  const n = C.length;
  const { sig, lc } = memo(C, 'sig' + p.volN, () => volOf(C, p.volN));
  const score = memo(C, `sc${p.volN}:${p.hs}`, () => scoreOf(lc, sig, p.hs));
  const ref = p.c ? memo(C, `ref${p.volN}:${p.refN}`, () => refOf(sig, p.refN)) : null;
  const pos = new Float64Array(n); let cur = 0;
  for (let i = 0; i < n; i++) {
    if (isNaN(score[i])) { pos[i] = 0; continue; }
    const tr = p.w > 0 ? Math.max(0, Math.min(1, (score[i] - p.th) / p.w)) : score[i] > p.th ? 1 : 0;
    const rk = p.c ? (isNaN(ref[i]) ? 1 : Math.min(1, (p.c * ref[i]) / sig[i])) : 1;
    const tgt = tr * rk;
    if (tgt === 0 || Math.abs(tgt - cur) >= p.band || (tgt === 1 && cur < 1 && 1 - cur >= p.band / 2)) cur = tgt;
    pos[i] = cur;
  }
  return { pos, score, sig };
}
function volOf(C, volN) {
  const n = C.length, lc = C.map(Math.log), sig = new Float64Array(n).fill(NaN), lam = 1 - 2 / (volN + 1);
  let v = NaN;
  for (let i = 1; i < n; i++) { const r = lc[i] - lc[i - 1]; v = isNaN(v) ? r * r + 1e-8 : lam * v + (1 - lam) * r * r; if (i >= volN) sig[i] = Math.sqrt(v); }
  return { sig, lc };
}
function scoreOf(lc, sig, H) {
  const n = lc.length, score = new Float64Array(n).fill(NaN), maxH = Math.max(...H);
  for (let i = maxH; i < n; i++) { if (isNaN(sig[i])) continue; let s = 0; for (const h of H) { const z = (lc[i] - lc[i - h]) / (sig[i] * Math.sqrt(h)); s += Math.max(-2, Math.min(2, z)) / 2; } score[i] = s / H.length; }
  return score;
}
function refOf(sig, RW) {
  const n = sig.length, ref = new Float64Array(n).fill(NaN);
  for (let i = RW; i < n; i += 5) { const w = Array.from(sig.subarray(i - RW, i)).filter((x) => !isNaN(x)).sort((a, b) => a - b); const m = w[w.length >> 1]; for (let k = i; k < Math.min(n, i + 5); k++) ref[k] = m; }
  return ref;
}
/* OÇT-2: iki katmanlı. Uzun ufuk skoru rejimi, kısa ufuk skoru zamanlamayı belirler; dört durumun her birine bir pay.
   uzun↑ kısa↑ → 1 | uzun↑ kısa↓ (geri çekilme) → x | uzun↓ kısa↑ (ayı rallisi) → y | uzun↓ kısa↓ → 0.
   Ardından aynı risk payı (c · σ_ref / σ) ve işlem bandı.                                                     */
export function oct2(C, p) {
  const n = C.length;
  const { sig, lc } = memo(C, 'sig' + p.volN, () => volOf(C, p.volN));
  const L = memo(C, `sc${p.volN}:${p.lh}`, () => scoreOf(lc, sig, p.lh)), S = memo(C, `sc${p.volN}:${p.sh}`, () => scoreOf(lc, sig, p.sh));
  const ref = p.c ? memo(C, `ref${p.volN}:${p.refN}`, () => refOf(sig, p.refN)) : null;
  const pos = new Float64Array(n); let cur = 0, lu = 0, su = 0;
  for (let i = 0; i < n; i++) {
    if (isNaN(L[i]) || isNaN(S[i])) { pos[i] = 0; continue; }
    // küçük histerezis: rejim yalnızca ±h aşılınca değişir
    if (L[i] > p.a + p.h) lu = 1; else if (L[i] < p.a - p.h) lu = 0;
    if (S[i] > p.b + p.h) su = 1; else if (S[i] < p.b - p.h) su = 0;
    const tr = lu ? (su ? 1 : p.x) : (su ? p.y : 0);
    const rk = p.c ? (isNaN(ref[i]) ? 1 : Math.min(1, (p.c * ref[i]) / sig[i])) : 1;
    const tgt = tr * rk;
    if (tgt === 0 || Math.abs(tgt - cur) >= p.band || (tgt === 1 && cur < 1 && 1 - cur >= p.band / 2)) cur = tgt;
    pos[i] = cur;
  }
  return { pos };
}
const octGrid = () => {
  const g = [];
  const LH = { 'L80-320': [80, 160, 320], 'L120-250': [120, 250], 'L40-160': [40, 80, 160] }, SH = { 'S5-20': [5, 10, 20], 'S10-40': [10, 20, 40] };
  for (const [ln, lh] of Object.entries(LH)) for (const [sn, sh] of Object.entries(SH)) for (const a of [-0.1, 0, 0.1]) for (const b of [0, 0.1]) for (const x of [0, 0.5, 1]) for (const y of [0, 0.5]) for (const c of [0, 1]) for (const h of [0, 0.05])
    g.push({ v2: true, label: `OÇT2 ${ln} ${sn} a=${a} b=${b} geri.=${x} ralli=${y} c=${c || 'yok'} h=${h}`, lh, sh, a, b, x, y, c, h, band: 0.25, volN: 20, refN: 504 });
  const HS = { kısa: [5, 10, 20, 40], orta: [10, 20, 40, 80, 160], uzun: [20, 40, 80, 160, 320], geniş: [5, 10, 20, 40, 80, 160, 320] };
  for (const [hn, hs] of Object.entries(HS)) for (const th of [-0.1, 0, 0.1, 0.2, 0.3]) for (const w of [0, 0.2, 0.4]) for (const c of [0, 0.8, 1, 1.25]) for (const band of [0.1, 0.25])
    g.push({ label: `OÇT ufuk=${hn} θ=${th} w=${w} c=${c || 'yok'} bant=${band}`, hs, th, w, c, band, volN: 20, refN: 504 });
  return g;
};

/* ----------------- değerlendirme (kesirli pozisyon; i−1 kapanışındaki karar i mumuna uygulanır) ----------------- */
function evalPos(d, pos, a, b, fee, ann) {
  let eq = 1, top = 1, dd = 0, cur = 0, turn = 0, held = 0; const rets = [];
  for (let i = a; i < b; i++) {
    const prev = eq;
    if (i > a) eq *= 1 + cur * (d.C[i] / d.C[i - 1] - 1);
    const want = pos[i] || 0;
    if (want !== cur) { eq *= 1 - Math.abs(want - cur) * fee; turn += Math.abs(want - cur); cur = want; }
    rets.push(eq / prev - 1); top = Math.max(top, eq); dd = Math.min(dd, eq / top - 1); held += cur;
  }
  const mu = rets.reduce((x, y) => x + y, 0) / rets.length, sd = Math.sqrt(rets.reduce((x, y) => x + (y - mu) ** 2, 0) / rets.length);
  const yrs = (b - a) / ann;
  const cagr = eq ** (1 / yrs) - 1;
  return { ret: eq - 1, cagr, dd, sharpe: sd > 0 ? (mu / sd) * Math.sqrt(ann) : 0, calmar: dd < 0 ? cagr / -dd : 0, turn: turn / 2 / yrs, expo: held / (b - a) };
}
const idx = (T, t) => { const i = T.findIndex((x) => x >= t); return i < 0 ? T.length : i; };

export { ASSETS, CLS, load, rivals, evalPos, volOf, scoreOf, refOf, memo, idx };
const isMain = process.argv[1] && import.meta.url.endsWith(process.argv[1].replace(/\\/g, '/').split('/').pop());
if (isMain) {
/* ----------------- ÇALIŞTIR ----------------- */
const SHOW = !!process.env.SHOW_TEST;
const PER = SHOW ? ['tasarım', 'doğrulama', 'sınav'] : ['tasarım', 'doğrulama'];
const PER_ALL = ['t1', 't2', ...PER];
const data = ASSETS.map((a) => ({ ...a, d: load(a) }));
const R = {}; // name -> asset -> period -> result
const put = (name, a, per, r) => (((R[name] ??= {})[a.name] ??= {})[per] = r);
const grid = octGrid();
for (const a of data) {
  const P = CLS[a.cls], ix = Object.fromEntries(Object.entries(P.periods).map(([k, [s, e]]) => [k, [idx(a.d.T, s), idx(a.d.T, e)]]));
  const all = rivals(a.d);
  for (const [nm, pos] of Object.entries(all)) for (const per of PER_ALL) put(nm, a, per, evalPos(a.d, pos, ...ix[per], P.fee, P.ann));
  for (const g of grid) { const { pos } = (g.v2 ? oct2 : oct)(a.d.C, g); for (const per of PER_ALL) put(g.label, a, per, evalPos(a.d, pos, ...ix[per], P.fee, P.ann)); }
}
const names = Object.keys(R), isOct = (n) => n.startsWith('OÇT');
const clsAssets = (c) => data.filter((a) => a.cls === c).map((a) => a.name);
const mean = (xs) => xs.reduce((x, y) => x + y, 0) / xs.length;
const sc = (n, c, per, k = 'sharpe') => mean(clsAssets(c).map((a) => R[n][a][per][k]));
const p = (x) => (x >= 0 ? '+' : '') + (x * 100).toFixed(1) + '%';
const out = {};
for (const c of ['hisse', 'kripto']) {
  // Seçim: tasarım döneminde ortalama Sharpe; plato kontrolü için komşu ayarların ortalaması da verilir
  const rob = (n) => mean(clsAssets(c).map((a) => Math.min(R[n][a].t1.sharpe, R[n][a].t2.sharpe)));
  const pick = (filter) => names.filter(filter).sort((x, y) => rob(y) - rob(x))[0];
  const bestRival = pick((n) => !isOct(n) && n !== 'Al ve tut');
  const octs = names.filter(isOct).sort((x, y) => rob(y) - rob(x));
  const best = octs[0];
  out[c] = { best, bestRival };
  console.log(`\n================ ${c.toUpperCase()} (${clsAssets(c).join(', ')}) ================`);
  console.log('Sağlamlığa göre (tasarımın iki yarısındaki Sharpe değerinin küçüğü, varlık ortalaması) ilk 8 OÇT ayarı:');
  for (const n of octs.slice(0, 8)) console.log('  ', n.padEnd(64), 'sağlamlık', rob(n).toFixed(2), '| tasarım', sc(n, c, 'tasarım').toFixed(2), '→ doğrulama', sc(n, c, 'doğrulama').toFixed(2));
  console.log('  Rakiplerin sağlamlık sırası:', names.filter((n) => !isOct(n)).sort((x, y) => rob(y) - rob(x)).slice(0, 5).map((n) => `${n} ${rob(n).toFixed(2)}`).join(', '));
  const rivRank = names.filter((n) => !isOct(n)).sort((x, y) => rob(y) - rob(x));
  const row = (n) => {
    const cells = [];
    for (const per of PER) for (const a of clsAssets(c)) { const r = R[n][a][per]; cells.push(`${a} ${per.slice(0, 3)}: Sh ${r.sharpe.toFixed(2)} CAGR ${p(r.cagr)} DD ${p(r.dd)}`); }
    return cells;
  };
  console.log('\nKarşılaştırma (her dönem için varlık başına Sharpe / yıllık getiri / en büyük düşüş):');
  const show = [best, ...rivRank.slice(0, 6), ...(rivRank.slice(0, 6).includes('Al ve tut') ? [] : ['Al ve tut'])];
  for (const per of PER) {
    console.log(`\n  -- ${per} --`);
    for (const n of show) {
      const cells = clsAssets(c).map((a) => { const r = R[n][a][per]; return `${a} Sh ${r.sharpe.toFixed(2).padStart(5)} CAGR ${p(r.cagr).padStart(7)} DD ${p(r.dd).padStart(7)}`; });
      console.log(`  ${(n === best ? '★ ' : '  ') + n.slice(0, 44).padEnd(46)} ort.Sh ${sc(n, c, per).toFixed(2).padStart(5)} | ${cells.join(' | ')} | işlem/yıl ${mean(clsAssets(c).map((a) => R[n][a][per].turn)).toFixed(1)}`);
    }
    // sıralama: OÇT kaçıncı?
    const rank = names.filter((n) => !isOct(n) || n === best).sort((x, y) => sc(y, c, per) - sc(x, c, per));
    console.log(`  → ${per}: seçilen OÇT, ${rank.length} gösterge arasında ort. Sharpe'ta ${rank.indexOf(best) + 1}. sırada; CAGR'de ${names.filter((n) => !isOct(n) || n === best).sort((x, y) => sc(y, c, per, 'cagr') - sc(x, c, per, 'cagr')).indexOf(best) + 1}. sırada`);
  }
}
// ---- Parametre toplulukları: tek ayar yerine birçok ayarın pozisyon ortalaması ----
console.log('\n================ TOPLULUK SÜRÜMLERİ ================');
const byLabel = Object.fromEntries(grid.map((g) => [g.label, g]));
const ens = {};
for (const c of ['hisse', 'kripto']) {
  const rob = (n) => mean(clsAssets(c).map((a) => R[n][a].t1.sharpe ? Math.min(R[n][a].t1.sharpe, R[n][a].t2.sharpe) : 0));
  const v2 = names.filter((n) => n.startsWith('OÇT2')).sort((x, y) => rob(y) - rob(x));
  const sets = { 'OÇT2 topluluk: en sağlam 10': v2.slice(0, 10), 'OÇT2 topluluk: en sağlam 50': v2.slice(0, 50), 'OÇT2 topluluk: TÜM ayarlar (seçimsiz)': v2,
    'OÇT2 topluluk: c=1, a,b,ufuk serbest (seçimsiz)': v2.filter((n) => n.includes('c=1 ')), };
  for (const a of data.filter((x) => x.cls === c)) {
    const P = CLS[a.cls], ix = Object.fromEntries(Object.entries(P.periods).map(([k, [s0, e]]) => [k, [idx(a.d.T, s0), idx(a.d.T, e)]]));
    for (const [nm, labels] of Object.entries(sets)) {
      const n = a.d.C.length, acc = new Float64Array(n);
      for (const l of labels) { const { pos } = oct2(a.d.C, byLabel[l]); for (let i = 0; i < n; i++) acc[i] += pos[i] / labels.length; }
      // topluluk ortalaması sürekli değişir: işlem bandı 0,1 ile kademeli
      const q = new Float64Array(n); let cur = 0; for (let i = 0; i < n; i++) { if (acc[i] < 0.02) cur = 0; else if (Math.abs(acc[i] - cur) >= 0.1) cur = acc[i]; q[i] = cur; }
      for (const per of PER_ALL) put(nm, a, per, evalPos(a.d, q, ...ix[per], P.fee, P.ann));
    }
  }
  for (const nm of Object.keys(sets)) {
    console.log(`\n${c} · ${nm}`);
    for (const per of PER) {
      const cells = clsAssets(c).map((a) => { const r = R[nm][a][per]; return `${a} Sh ${r.sharpe.toFixed(2).padStart(5)} CAGR ${p(r.cagr).padStart(7)} DD ${p(r.dd).padStart(7)}`; });
      const pool = names.filter((n) => !isOct(n));
      const rk = [...pool, nm].sort((x, y) => sc(y, c, per) - sc(x, c, per)).indexOf(nm) + 1;
      const rkC = [...pool, nm].sort((x, y) => sc(y, c, per, 'cagr') - sc(x, c, per, 'cagr')).indexOf(nm) + 1, rkD = [...pool, nm].sort((x, y) => sc(y, c, per, 'dd') - sc(x, c, per, 'dd')).indexOf(nm) + 1;
      console.log(`  ${per.padEnd(10)} ort.Sh ${sc(nm, c, per).toFixed(2).padStart(5)} (sıra: Sharpe ${rk}, getiri ${rkC}, düşüş ${rkD} / ${pool.length + 1}) | ${cells.join(' | ')} | işlem/yıl ${mean(clsAssets(c).map((a) => R[nm][a][per].turn)).toFixed(1)}`);
    }
  }
}
if (SHOW) for (const c of ['hisse', 'kripto']) {
  const nm = 'OÇT2 topluluk: en sağlam 50', pool = [...names.filter((n) => !isOct(n)), nm];
  console.log(`\n=== SINAV · ${c} · tüm göstergeler (ort. getiriye göre) ===`);
  for (const n of pool.sort((x, y) => sc(y, c, 'sınav', 'cagr') - sc(x, c, 'sınav', 'cagr'))) console.log(`  ${(n === nm ? '★ ' : '  ') + n.padEnd(30)} getiri ${p(sc(n, c, 'sınav', 'cagr')).padStart(7)}  Sharpe ${sc(n, c, 'sınav').toFixed(2).padStart(5)}  düşüş ${p(sc(n, c, 'sınav', 'dd')).padStart(7)} | ` + clsAssets(c).map((a) => `${a} ${p(R[n][a].sınav.cagr)}`).join(' '));
}
writeFileSync(new URL('ind2_pick.json', DIR), JSON.stringify(out));
}
