// XRP/USDT: zaman dilimi × strateji geri testi (yalnızca alım yönlü, spot)
// - Karar mum kapanışında; getiri bir sonraki mumdan itibaren (ileriye bakış yok)
// - Maliyet: taraf başına %0,1 komisyon + %0,01 kayma
// - Değerlendirme: test yılı (2025-12-17 → bugün), IS = ilk yarı, OOS = ikinci yarı
// - Ayrıca aylık kayan "yürüyen ileri" (walk-forward) seçim: son 90 güne göre en iyi
//   yapılandırmayı seç, sonraki 30 gün onunla işlem yap
import { readFileSync, writeFileSync } from 'node:fs';

const FEE = 0.001 + 0.0001;
const TEST_START = Date.UTC(2025, 11, 17);
const MID = Date.UTC(2026, 5, 17);
const raw = new Float64Array(readFileSync(new URL('./xrp_1m.bin', import.meta.url)).buffer.slice(0));
const N1 = raw.length / 6;
const END = raw[(N1 - 1) * 6] + 60e3;

/* ---------- Yeniden örnekleme ---------- */
function resample(min) {
  const ms = min * 60e3;
  const T = [], O = [], H = [], L = [], C = [], V = [];
  let cur = -1;
  for (let i = 0; i < N1; i++) {
    const t = raw[i * 6];
    const b = Math.floor(t / ms) * ms;
    if (b !== cur) {
      cur = b;
      T.push(b); O.push(raw[i * 6 + 1]); H.push(raw[i * 6 + 2]); L.push(raw[i * 6 + 3]); C.push(raw[i * 6 + 4]); V.push(raw[i * 6 + 5]);
    } else {
      const k = T.length - 1;
      H[k] = Math.max(H[k], raw[i * 6 + 2]); L[k] = Math.min(L[k], raw[i * 6 + 3]); C[k] = raw[i * 6 + 4]; V[k] += raw[i * 6 + 5];
    }
  }
  if (cur + ms > END) { T.pop(); O.pop(); H.pop(); L.pop(); C.pop(); V.pop(); } // yarım son mum
  const f = (a) => Float64Array.from(a);
  return { min, T: f(T), O: f(O), H: f(H), L: f(L), C: f(C), V: f(V) };
}

/* ---------- Göstergeler ---------- */
const nanArr = (n) => new Float64Array(n).fill(NaN);
function sma(a, n) { const o = nanArr(a.length); let s = 0; for (let i = 0; i < a.length; i++) { s += a[i]; if (i >= n) s -= a[i - n]; if (i >= n - 1) o[i] = s / n; } return o; }
function ema(a, n) { const o = nanArr(a.length); const k = 2 / (n + 1); let e = NaN; let s = 0; for (let i = 0; i < a.length; i++) { if (isNaN(a[i])) continue; if (isNaN(e)) { s += a[i]; if (i >= n - 1 && !isNaN(a[i - n + 1])) { e = 0; for (let j = i - n + 1; j <= i; j++) e += a[j]; e /= n; o[i] = e; } continue; } e = a[i] * k + e * (1 - k); o[i] = e; } return o; }
function rsi(a, n) { const o = nanArr(a.length); let g = 0, l = 0; for (let i = 1; i < a.length; i++) { const d = a[i] - a[i - 1]; const u = d > 0 ? d : 0, dn = d < 0 ? -d : 0; if (i <= n) { g += u; l += dn; if (i === n) { g /= n; l /= n; o[i] = l === 0 ? 100 : 100 - 100 / (1 + g / l); } } else { g = (g * (n - 1) + u) / n; l = (l * (n - 1) + dn) / n; o[i] = l === 0 ? 100 : 100 - 100 / (1 + g / l); } } return o; }
function rollStd(a, mid, n) { const o = nanArr(a.length); for (let i = n - 1; i < a.length; i++) { if (isNaN(mid[i])) continue; let s = 0; for (let j = i - n + 1; j <= i; j++) s += (a[j] - mid[i]) ** 2; o[i] = Math.sqrt(s / n); } return o; }
// Kaufman Verimlilik Oranı: net hareket / toplam yol
function er(c, n) { const o = nanArr(c.length); let path = 0; for (let i = 1; i < c.length; i++) { path += Math.abs(c[i] - c[i - 1]); if (i > n) path -= Math.abs(c[i - n] - c[i - n - 1]); if (i >= n) o[i] = path > 0 ? Math.abs(c[i] - c[i - n]) / path : 0; } return o; }
// Kaufman Uyarlanabilir Hareketli Ortalama
function kama(c, n, fast = 2, slow = 30) { const e = er(c, n); const o = nanArr(c.length); const fs = 2 / (fast + 1), ss = 2 / (slow + 1); let k = NaN; for (let i = 0; i < c.length; i++) { if (isNaN(e[i])) continue; if (isNaN(k)) { k = c[i]; o[i] = k; continue; } const sc = (e[i] * (fs - ss) + ss) ** 2; k = k + sc * (c[i] - k); o[i] = k; } return o; }

/* ---------- Stratejiler: pos[t] ∈ {0,1}, t mumunun kapanışında karar ---------- */
function stateful(n, fn) { const p = new Uint8Array(n); let s = 0; for (let i = 0; i < n; i++) { const r = fn(i, s); if (r === 1) s = 1; else if (r === 0) s = 0; p[i] = s; } return p; }
function buildStrategies(d) {
  const c = d.C, n = c.length, cache = new Map();
  const memo = (k, f) => { if (!cache.has(k)) cache.set(k, f()); return cache.get(k); };
  const S = memo.bind(null);
  const smaF = (p) => S(`sma${p}`, () => sma(c, p));
  const emaF = (p) => S(`ema${p}`, () => ema(c, p));
  const erF = (p) => S(`er${p}`, () => er(c, p));
  const kamaF = (p) => S(`kama${p}`, () => kama(c, p));
  const list = [];
  const add = (family, name, fn) => list.push({ family, name, fn });

  for (const [f, s] of [[5, 20], [9, 21], [10, 50], [20, 100], [50, 200]]) {
    add('SMA kesişimi', `SMA ${f}/${s}`, () => { const a = smaF(f), b = smaF(s); return stateful(n, (i) => (isNaN(b[i]) ? 0 : a[i] > b[i] ? 1 : 0)); });
    add('EMA kesişimi', `EMA ${f}/${s}`, () => { const a = emaF(f), b = emaF(s); return stateful(n, (i) => (isNaN(b[i]) ? 0 : a[i] > b[i] ? 1 : 0)); });
  }
  add('MACD', 'MACD 12/26/9', () => { const m = new Float64Array(n); const e1 = emaF(12), e2 = emaF(26); for (let i = 0; i < n; i++) m[i] = e1[i] - e2[i]; const sg = ema(m, 9); return stateful(n, (i) => (isNaN(sg[i]) ? 0 : m[i] > sg[i] ? 1 : 0)); });
  for (const [p, lo, hi] of [[14, 30, 70], [14, 25, 75], [2, 10, 90]]) {
    add('RSI ortalamaya dönüş', `RSI ${p} (${lo}/${hi})`, () => { const r = S(`rsi${p}`, () => rsi(c, p)); return stateful(n, (i) => (r[i] < lo ? 1 : r[i] > hi ? 0 : -1)); });
  }
  for (const k of [2, 2.5]) {
    add('Bollinger ortalamaya dönüş', `Bollinger 20/${k}`, () => { const m = smaF(20); const sd = S('sd20', () => rollStd(c, m, 20)); return stateful(n, (i) => (isNaN(sd[i]) ? -1 : c[i] < m[i] - k * sd[i] ? 1 : c[i] > m[i] ? 0 : -1)); });
  }
  for (const [a, b] of [[10, 5], [20, 10], [55, 20]]) {
    add('Donchian kırılımı', `Donchian ${a}/${b}`, () => { const H = d.H, L = d.L; return stateful(n, (i) => { if (i < a) return 0; let hh = -Infinity; for (let j = i - a; j < i; j++) hh = Math.max(hh, H[j]); let ll = Infinity; for (let j = i - b; j < i; j++) ll = Math.min(ll, L[j]); return c[i] > hh ? 1 : c[i] < ll ? 0 : -1; }); });
  }
  // Kaufman: fiyat KAMA üstünde
  for (const p of [10, 20]) add('Kaufman KAMA (fiyat > KAMA)', `Fiyat > KAMA ${p}`, () => { const k = kamaF(p); return stateful(n, (i) => (isNaN(k[i]) ? 0 : c[i] > k[i] ? 1 : 0)); });
  // Kaufman: KAMA dönüşü + gürültü filtresi (filtre = k × σ(ΔKAMA, 20))
  for (const p of [10, 20]) for (const kf of [0.1, 0.5, 1.0]) {
    add('Kaufman KAMA + filtre', `KAMA ${p} filtre ${kf}σ`, () => {
      const k = kamaF(p); const dk = new Float64Array(n); for (let i = 1; i < n; i++) dk[i] = k[i] - k[i - 1];
      let lo = Infinity, hi = -Infinity;
      return stateful(n, (i, s) => {
        if (isNaN(k[i]) || i < 21) return 0;
        let m = 0; for (let j = i - 19; j <= i; j++) m += dk[j]; m /= 20; let v = 0; for (let j = i - 19; j <= i; j++) v += (dk[j] - m) ** 2; const f = kf * Math.sqrt(v / 20);
        lo = Math.min(lo, k[i]); hi = Math.max(hi, k[i]);
        if (s === 0 && k[i] - lo > f) { hi = k[i]; return 1; }
        if (s === 1 && hi - k[i] > f) { lo = k[i]; return 0; }
        return -1;
      });
    });
  }
  // Kaufman ER rejim filtresi: EMA trendi yalnızca piyasa "verimli" iken
  for (const [f, s] of [[9, 21], [20, 50]]) for (const th of [0.2, 0.3, 0.4]) {
    add('EMA + Kaufman ER filtresi', `EMA ${f}/${s} + ER(20)>${th}`, () => { const a = emaF(f), b = emaF(s), e = erF(20); return stateful(n, (i, st) => { if (isNaN(b[i]) || isNaN(e[i])) return 0; if (a[i] < b[i]) return 0; if (st === 0 && a[i] > b[i] && e[i] > th) return 1; return -1; }); });
  }
  add('Karma skor (sayfadaki)', 'Karma skor', () => {
    const f9 = smaF(9), s21 = smaF(21), r = S('rsi14', () => rsi(c, 14)), m20 = smaF(20), sd = S('sd20', () => rollStd(c, m20, 20));
    const m = new Float64Array(n); const e1 = emaF(12), e2 = emaF(26); for (let i = 0; i < n; i++) m[i] = e1[i] - e2[i]; const sg = ema(m, 9);
    return stateful(n, (i) => { if (isNaN(sg[i]) || isNaN(sd[i])) return 0; const up = m20[i] + 2 * sd[i], lo = m20[i] - 2 * sd[i]; const pb = up > lo ? (c[i] - lo) / (up - lo) : 0.5; const sc = (f9[i] > s21[i] ? 1 : -1) + (m[i] > sg[i] ? 1 : -1) + (r[i] < 35 ? 1 : r[i] > 65 ? -1 : 0) + (pb < 0.15 ? 1 : pb > 0.85 ? -1 : 0); return sc >= 2 ? 1 : sc <= -2 ? 0 : -1; });
  });
  return list;
}

/* ---------- Değerlendirme ---------- */
function netReturns(c, pos) {
  const n = c.length, r = new Float32Array(n);
  for (let t = 1; t < n; t++) r[t] = (pos[t - 1] ? c[t] / c[t - 1] - 1 : 0) - FEE * Math.abs(pos[t] - pos[t - 1]);
  return r;
}
function idxAt(T, t) { let lo = 0, hi = T.length; while (lo < hi) { const m = (lo + hi) >> 1; if (T[m] < t) lo = m + 1; else hi = m; } return lo; }
function stats(d, pos, net, a, b) {
  let eq = 1, peak = 1, dd = 0, sum = 0, sq = 0, cnt = 0, exp = 0, trades = 0, wins = 0, entry = NaN;
  for (let t = a; t < b; t++) {
    eq *= 1 + net[t]; peak = Math.max(peak, eq); dd = Math.min(dd, eq / peak - 1);
    sum += net[t]; sq += net[t] * net[t]; cnt++; exp += pos[t];
    if (pos[t] && !pos[t - 1]) { trades++; entry = d.C[t]; }
    if (!pos[t] && pos[t - 1] && !isNaN(entry)) { if ((d.C[t] / entry) * (1 - FEE) ** 2 > 1) wins++; entry = NaN; }
  }
  const mean = sum / cnt, sd = Math.sqrt(Math.max(0, sq / cnt - mean * mean));
  const barsYear = (365 * 1440) / d.min;
  return { ret: eq - 1, dd, sharpe: sd > 0 ? (mean / sd) * Math.sqrt(barsYear) : 0, trades, win: trades ? wins / trades : 0, exposure: exp / cnt };
}

const TFS = [1, 3, 5, 15, 30, 60, 120, 240, 360, 480, 720, 1440];
const tfName = (m) => (m < 60 ? `${m} dk` : m < 1440 ? `${m / 60} saat` : '1 gün');
const results = [];
const diag = [];
const walk = [];
for (const m of TFS) {
  const t0 = Date.now();
  const d = resample(m);
  const a = idxAt(d.T, TEST_START), mid = idxAt(d.T, MID), b = d.C.length;
  // Zaman dilimi teşhisi: gürültü ve maliyet
  const e10 = er(d.C, 10), e20 = er(d.C, 20);
  let se10 = 0, se20 = 0, k = 0; const absr = [];
  let ac = 0, v = 0, mu = 0;
  for (let t = a; t < b; t++) { se10 += e10[t]; se20 += e20[t]; k++; absr.push(Math.abs(d.C[t] / d.C[t - 1] - 1)); mu += d.C[t] / d.C[t - 1] - 1; }
  mu /= k;
  for (let t = a + 1; t < b; t++) { const r0 = d.C[t - 1] / d.C[t - 2] - 1 - mu, r1 = d.C[t] / d.C[t - 1] - 1 - mu; ac += r0 * r1; v += r1 * r1; }
  absr.sort((x, y) => x - y);
  const medAbs = absr[absr.length >> 1];
  diag.push({ tf: tfName(m), min: m, bars: b - a, er10: se10 / k, er20: se20 / k, medAbs, costRatio: (2 * FEE) / medAbs, ac1: ac / v });
  const bh = d.C[b - 1] / d.C[a - 1] - 1;

  const strats = buildStrategies(d);
  const runs = [];
  for (const s of strats) {
    const pos = s.fn();
    const net = netReturns(d.C, pos);
    const full = stats(d, pos, net, a, b), is = stats(d, pos, net, a, mid), oos = stats(d, pos, net, mid, b);
    const row = { tf: tfName(m), min: m, family: s.family, name: s.name, full, is, oos, bh };
    results.push(row);
    runs.push({ row, pos, net });
  }
  // Aylık yürüyen-ileri seçim (bu zaman dilimi içinde): son 90 günün en iyi getirisi
  let eq = 1, peak = 1, dd = 0, prevPos = 0, picks = [];
  for (let start = TEST_START; start < END; start += 30 * 864e5) {
    const sA = idxAt(d.T, start), sB = idxAt(d.T, Math.min(END, start + 30 * 864e5)), lA = idxAt(d.T, start - 90 * 864e5);
    if (sA >= sB) break;
    let best = null, bestR = -Infinity;
    for (const r of runs) { let e = 1; for (let t = lA; t < sA; t++) e *= 1 + r.net[t]; if (e > bestR) { bestR = e; best = r; } }
    picks.push(best.row.name);
    eq *= 1 - FEE * Math.abs(best.pos[sA - 1] - prevPos);
    for (let t = sA; t < sB; t++) { eq *= 1 + best.net[t]; peak = Math.max(peak, eq); dd = Math.min(dd, eq / peak - 1); }
    prevPos = best.pos[sB - 1];
  }
  walk.push({ tf: tfName(m), min: m, ret: eq - 1, dd, picks });
  console.error(`${tfName(m)}: ${b - a} mum test, ${strats.length} strateji, ${((Date.now() - t0) / 1000).toFixed(1)} sn`);
}
writeFileSync(new URL('./results.json', import.meta.url), JSON.stringify({ FEE, TEST_START, MID, END, diag, results, walk }));
console.error('bitti');
