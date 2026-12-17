// Dominansa göre BTC / altcoin / nakit geçişi (günlük kapanış, yalnızca alım, komisyon %0,1)
import { readFileSync } from 'node:fs';
import { ALTS } from './cryptomkt.mjs';
import * as Lb from './lib.mjs';
const { sma, kama } = Lb;
const FEE = 0.001, DAY = 864e5;
const p = (x) => (x >= 0 ? '+' : '') + (x * 100).toFixed(1) + '%';
function daily(file) { const raw = new Float64Array(readFileSync(new URL('./' + file, import.meta.url)).buffer.slice(0)); const m = new Map(); for (let i = 0; i < raw.length; i += 6) if (raw[i] % DAY === 23 * 3600e3) m.set(raw[i] - 23 * 3600e3, raw[i + 4]); return m; }
const ms = [daily('btcusdt_1h3y.bin'), ...ALTS.map((a) => daily(`${a}usdt_1h3y.bin`))];
const T = [...ms[0].keys()].filter((t) => ms.every((m) => m.has(t))).sort((a, b) => a - b);
const px = ms.map((m) => Float64Array.from(T, (t) => m.get(t))); // 0 = BTC, 1.. = altlar
const n = T.length, NA = ALTS.length;
// endeksler
const alt = [1], ab = [1];
for (let j = 1; j < n; j++) { let r = 0, rb = 0; const bR = px[0][j] / px[0][j - 1]; for (let k = 1; k <= NA; k++) { const x = px[k][j] / px[k][j - 1]; r += x - 1; rb += x / bR - 1; } alt.push(alt[j - 1] * (1 + r / NA)); ab.push(ab[j - 1] * (1 + rb / NA)); }
const up = (a, L) => { const s = L === 'kama' ? kama(Float64Array.from(a), 20) : sma(Float64Array.from(a), L); return a.map((x, j) => (isNaN(s[j]) ? false : x > s[j])); };
// strateji: j günü kapanışında hedef ağırlıklar (dizi, 0=BTC, 1..=alt) döndürür
function S(name, f) { return { name, f }; }
const mom = (k, j, L) => px[k][j] / px[k][j - L] - 1;
function topAlts(j, K, L) { return Array.from({ length: NA }, (_, i) => i + 1).sort((a, b) => mom(b, j, L) - mom(a, j, L)).slice(0, K); }
function make(L = 50, opt = {}) {
  const btcUp = up(px[0], L), altUp = up(alt, L), domDown = up(ab, L);
  return (j) => {
    const w = new Array(NA + 1).fill(0);
    if (domDown[j] && altUp[j]) { // altcoin dönemi
      if (opt.K) { const ks = topAlts(j, opt.K, opt.mL || 30).filter((k) => !opt.abs || mom(k, j, opt.mL || 30) > 0); ks.forEach((k) => { w[k] = 1 / opt.K; }); }
      else for (let k = 1; k <= NA; k++) w[k] = 1 / NA;
    } else if (btcUp[j] && !(opt.btcOnlyDomUp && domDown[j])) w[0] = 1; // BTC dönemi
    return w;
  };
}
const STRATS = [
  S('BTC al-tut', () => [1, ...new Array(NA).fill(0)]),
  S('Alt sepeti al-tut (eşit, günlük dengelenen)', () => [0, ...new Array(NA).fill(1 / NA)]),
  S('BTC > SMA50 ise BTC, değilse nakit', (() => { const u = up(px[0], 50); return (j) => [u[j] ? 1 : 0, ...new Array(NA).fill(0)]; })()),
  S('Dominans geçişi (SMA50): alt dönemi → alt sepeti, değilse BTC trendde → BTC, değilse nakit', make(50)),
  S('Dominans geçişi (SMA20)', make(20)),
  S('Dominans geçişi (KAMA)', make('kama')),
  S('Dominans geçişi + alt döneminde en güçlü 3 alt (30g)', make(50, { K: 3 })),
  S('Dominans geçişi + alt döneminde en güçlü 2 alt (30g)', make(50, { K: 2 })),
  S('Dominans geçişi (SMA50) + en güçlü 3 alt (60g)', make(50, { K: 3, mL: 60 })),
  S('Önceki coin rotasyonu: en güçlü 2 coin (30g), getirisi negatifse nakit', (j) => { const all = Array.from({ length: NA + 1 }, (_, i) => i).sort((a, b) => mom(b, j, 30) - mom(a, j, 30)).slice(0, 2).filter((k) => mom(k, j, 30) > 0); const w = new Array(NA + 1).fill(0); all.forEach((k) => { w[k] = 0.5; }); return w; }),
];
function run(f, a, b, R = 1) {
  let w = new Array(NA + 1).fill(0), eq = 1, top = 1, dd = 0, expo = 0, turn = 0, alt = 0;
  for (let j = a; j < b; j++) {
    if (j > a) { let r = 0; for (let k = 0; k <= NA; k++) r += w[k] * (px[k][j] / px[k][j - 1] - 1); eq *= 1 + r; for (let k = 0; k <= NA; k++) w[k] = (w[k] * px[k][j]) / px[k][j - 1] / (1 + r || 1); }
    if ((j - a) % R === 0) {
      const nw = f(j); let tv = 0; for (let k = 0; k <= NA; k++) tv += Math.abs(nw[k] - w[k]);
      // sayfadaki kural: yalnızca tutulan coinler değişince işlem (MEMBER=0 ile eski hali: %5'ten büyük kaymada yeniden dengele)
      const member = process.env.MEMBER !== '0' ? nw.some((x, k) => (x > 1e-9) !== (w[k] > 1e-9)) : tv > 0.05;
      if (member && tv > 1e-9) { eq *= 1 - FEE * tv; turn += tv; w = nw; }
    }
    top = Math.max(top, eq); dd = Math.min(dd, eq / top - 1); const s = w.reduce((x, y) => x + y, 0); expo += s; alt += s - w[0];
  }
  return { ret: eq - 1, dd, expo: expo / (b - a), alt: alt / (b - a), turn };
}
const avg = (a, fn) => a.reduce((x, y) => x + fn(y), 0) / a.length;
export { make, run, T, n, px, NA, avg, p, up, alt, ab };
for (const R of process.env.NOMAIN ? [] : [1, 7]) {
  console.log(`\n=== Karar sıklığı: ${R === 1 ? 'günlük' : 'haftalık'} — 3 yıl × 4 başlangıç`);
  for (const s of STRATS) {
    const rs = [];
    for (const y of [2024, 2025, 2026]) for (const o of [0, 10, 20, 30]) { const a = T.findIndex((t) => t >= Date.UTC(y - 1, 11, 17) - o * DAY); let b = T.findIndex((t) => t >= Date.UTC(y, 11, 17) - o * DAY); if (b < 0) b = n; rs.push({ y, ...run(s.f, a, b, R) }); }
    const c3 = [2024, 2025, 2026].reduce((x, y) => x * (1 + avg(rs.filter((r) => r.y === y), (r) => r.ret)), 1) - 1;
    console.log(s.name.padEnd(82), `ort yıllık ${p(avg(rs, (r) => r.ret)).padStart(7)} | yıllar ${[2024, 2025, 2026].map((y) => p(avg(rs.filter((r) => r.y === y), (r) => r.ret))).join(' ')} | 3 yıl ${p(c3)} | DD ${p(avg(rs, (r) => r.dd))} | yatırımda %${(avg(rs, (r) => r.expo) * 100).toFixed(0)} (alt %${(avg(rs, (r) => r.alt) * 100).toFixed(0)}) | devir ${avg(rs, (r) => r.turn).toFixed(1)}`);
  }
}
