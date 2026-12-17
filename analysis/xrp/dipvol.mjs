// Dipten dönüş ve hacim stratejileri — tek hisse, günlük OHLCV, yalnızca alım.
// İşlem gün kapanışında (sayfa ile aynı), komisyon %0,11. 3 yıl × 4 başlangıç kaydırması.
import { readFileSync } from 'node:fs';
import { UNIVERSES } from './stockrot.mjs';
const FEE = 0.0011;
const p = (x) => (x >= 0 ? '+' : '') + (x * 100).toFixed(1) + '%';
const file = (s) => 'y5_' + s.replace(/[^A-Za-z0-9]/g, '_') + '.bin';
export function loadOHLCV(s) {
  const b = new Float64Array(readFileSync(new URL('./' + file(s), import.meta.url)).buffer.slice(0));
  const n = b.length / 6, D = { t: [], o: [], h: [], l: [], c: [], v: [] };
  for (let i = 0; i < n; i++) ['t', 'o', 'h', 'l', 'c', 'v'].forEach((k, j) => D[k].push(b[i * 6 + j]));
  return D;
}
const sma = (a, n) => { const r = new Array(a.length).fill(NaN); let s = 0; for (let i = 0; i < a.length; i++) { s += a[i]; if (i >= n) s -= a[i - n]; if (i >= n - 1) r[i] = s / n; } return r; };
const rollMax = (a, n) => a.map((_, i) => (i < n - 1 ? NaN : Math.max(...a.slice(i - n + 1, i + 1))));
const rollMin = (a, n) => a.map((_, i) => (i < n - 1 ? NaN : Math.min(...a.slice(i - n + 1, i + 1))));
function rsi(c, n = 14) { const r = new Array(c.length).fill(NaN); let g = 0, l = 0; for (let i = 1; i < c.length; i++) { const d = c[i] - c[i - 1], up = Math.max(d, 0), dn = Math.max(-d, 0); if (i <= n) { g += up / n; l += dn / n; if (i === n) r[i] = 100 - 100 / (1 + g / (l || 1e-12)); } else { g = (g * (n - 1) + up) / n; l = (l * (n - 1) + dn) / n; r[i] = 100 - 100 / (1 + g / (l || 1e-12)); } } return r; }
export function indicators(D) {
  const { c, h, l, v } = D, n = c.length;
  const obv = [0]; for (let i = 1; i < n; i++) obv.push(obv[i - 1] + (c[i] > c[i - 1] ? v[i] : c[i] < c[i - 1] ? -v[i] : 0));
  const mfv = c.map((x, i) => (h[i] > l[i] ? (((x - l[i]) - (h[i] - x)) / (h[i] - l[i])) * v[i] : 0));
  const s20mfv = sma(mfv, 20), s20v = sma(v, 20), s60v = sma(v, 60);
  return {
    s20: sma(c, 20), s50: sma(c, 50), s200: sma(c, 200), hi252: rollMax(c, 252), hi50: rollMax(c, 50), lo20: rollMin(c, 20), hi10: rollMax(c, 10),
    rsi14: rsi(c, 14), rsi2: rsi(c, 2), obv, obv50: sma(obv, 50), cmf: s20mfv.map((x, i) => x / (s20v[i] || 1)), rv: v.map((x, i) => x / (s20v[i] || 1)), v20: s20v, v60: s60v,
  };
}
// Her strateji: (D, I) => pozisyon dizisi (0/1), i günü kapanışında karar
export const STRATS = {
  'Al-tut': (D) => D.c.map(() => 1),
  'Fiyat>SMA200 (önceki en iyi kural)': (D, I) => D.c.map((x, i) => (x > I.s200[i] ? 1 : 0)),
  // --- Dipten dönüş ---
  'DIP1: 1 yıl zirvesinden −%25+ düşmüş, 10 gün zirvesini aşınca al; SMA50 altında sat': (D, I) => stateful(D, (i, inn) => {
    const dd = D.c[i] / I.hi252[i] - 1;
    if (!inn) return dd < -0.25 && D.c[i] >= I.hi10[i] && D.c[i] > D.c[i - 1];
    return D.c[i] >= I.s50[i] || (D.c[i] >= I.lo20[i] * 1.0 && D.c[i] > I.s20[i]);
  }),
  'DIP2: RSI14 30 altından yukarı dönünce al; RSI>70 veya 30 gün sonra sat': (D, I) => holdN(D, (i) => I.rsi14[i - 1] < 30 && I.rsi14[i] >= 30, (i) => I.rsi14[i] > 70, 30),
  'DIP3: hacim patlaması (2×) + sert düşüş günü sonrası dönüş; 20 gün tut': (D, I) => holdN(D, (i) => { for (let j = i - 5; j < i; j++) if (I.rv[j] > 2 && D.c[j] / D.c[j - 1] - 1 < -0.04) return D.c[i] > D.h[i - 1]; return false; }, () => false, 20),
  'DIP4: dipten %15 yükselmiş ve SMA20 üstü (derin düşüşten sonra); SMA50 altına inince sat': (D, I) => stateful(D, (i, inn) => {
    if (!inn) return D.c[i] / I.hi252[i] - 1 < -0.2 && D.c[i] / I.lo20[i] - 1 > 0.15 && D.c[i] > I.s20[i];
    return D.c[i] > I.s50[i] || D.c[i] > I.s20[i];
  }),
  'DIP5: SMA200 üstünde RSI2<10 al, kapanış SMA5... (RSI2>70) sat': (D, I) => stateful(D, (i, inn) => (!inn ? D.c[i] > I.s200[i] && I.rsi2[i] < 10 : !(I.rsi2[i] > 70))),
  // --- Hacim ---
  'VOL1: 50 gün zirvesi + hacim 1,5×; SMA50 altında sat': (D, I) => stateful(D, (i, inn) => (!inn ? D.c[i] >= I.hi50[i] && I.rv[i] > 1.5 : D.c[i] > I.s50[i])),
  'VOL2: OBV > OBV SMA50 ve fiyat > SMA50': (D, I) => D.c.map((x, i) => (I.obv[i] > I.obv50[i] && x > I.s50[i] ? 1 : 0)),
  'VOL3: Chaikin para akışı (CMF20) > +0,05 al, < −0,05 sat': (D, I) => stateful(D, (i, inn) => (!inn ? I.cmf[i] > 0.05 : I.cmf[i] > -0.05)),
  'VOL4: SMA200 üstü, ama düşüşte hacim yükselirse (dağıtım) sat': (D, I) => D.c.map((x, i) => (x > I.s200[i] && !(I.v20[i] > 1.3 * I.v60[i] && x < I.s20[i]) ? 1 : 0)),
  'VOL5: OBV > OBV SMA50 (fiyattan bağımsız)': (D, I) => D.c.map((x, i) => (I.obv[i] > I.obv50[i] ? 1 : 0)),
  // --- Birleşik ---
  'KOMB: SMA200 üstü VEYA DIP4 dönüşü': (D, I) => { const a = STRATS['DIP4: dipten %15 yükselmiş ve SMA20 üstü (derin düşüşten sonra); SMA50 altına inince sat'](D, I); return D.c.map((x, i) => (x > I.s200[i] || a[i] ? 1 : 0)); },
};
function stateful(D, f) { const r = new Array(D.c.length).fill(0); let inn = false; for (let i = 260; i < D.c.length; i++) { inn = f(i, inn) ? true : false; r[i] = inn ? 1 : 0; } return r; }
function holdN(D, entry, exit, N) { const r = new Array(D.c.length).fill(0); let k = -1; for (let i = 260; i < D.c.length; i++) { if (k < 0 && entry(i)) k = 0; else if (k >= 0) { k++; if (exit(i) || k >= N) k = -1; } r[i] = k >= 0 ? 1 : 0; } return r; }
export function run(D, pos, a, b) {
  let eq = 1, top = 1, dd = 0, held = 0, trades = 0, cur = 0;
  for (let i = a; i < b; i++) {
    if (i > a && cur) eq *= D.c[i] / D.c[i - 1];
    const want = pos[i];
    if (want !== cur) { eq *= 1 - FEE; cur = want; if (want) trades++; }
    top = Math.max(top, eq); dd = Math.min(dd, eq / top - 1); held += cur;
  }
  return { ret: eq - 1, dd, expo: held / (b - a), trades };
}
if (import.meta.url.endsWith(process.argv[1].replace(/\\/g, '/').split('/').pop())) {
  const syms = [...UNIVERSES.bist.syms, ...UNIVERSES.us.syms];
  const res = {};
  for (const s of syms) {
    const D = loadOHLCV(s), I = indicators(D);
    for (const [name, f] of Object.entries(STRATS)) {
      const pos = f(D, I);
      for (const y of [2024, 2025, 2026]) for (const o of [0, 10, 20, 30]) {
        const A = Date.UTC(y - 1, 11, 17) - o * 864e5, B = Date.UTC(y, 11, 17) - o * 864e5;
        const a = D.t.findIndex((t) => t >= A); let b = D.t.findIndex((t) => t >= B); if (b < 0) b = D.t.length;
        const r = run(D, pos, a, b);
        (res[name] ??= []).push({ s, y, ...r, mkt: s.endsWith('.IS') ? 'bist' : 'us' });
      }
    }
  }
  const bh = res['Al-tut'];
  const avg = (a, f) => a.reduce((x, y) => x + f(y), 0) / a.length;
  for (const [name, rs] of Object.entries(res)) {
    const beat = rs.filter((r, i) => r.ret > bh[i].ret).length;
    const bear = rs.filter((r, i) => bh[i].ret < 0), bearBH = bh.filter((r) => r.ret < 0);
    console.log(name);
    console.log(`   ort yıllık ${p(avg(rs, (r) => r.ret))} (BIST ${p(avg(rs.filter((r) => r.mkt === 'bist'), (r) => r.ret))}, ABD ${p(avg(rs.filter((r) => r.mkt === 'us'), (r) => r.ret))}) | ort.DD ${p(avg(rs, (r) => r.dd))} | al-tutu geçti ${beat}/${rs.length} | düşen yıllarda ${p(avg(bear, (r) => r.ret))} (al-tut ${p(avg(bearBH, (r) => r.ret))}, n=${bear.length}) | yatırımda %${(avg(rs, (r) => r.expo) * 100).toFixed(0)} | işlem/yıl ${avg(rs, (r) => r.trades).toFixed(1)}`);
  }
}
