// Supertrend testleri (yalnızca alım): yön yukarıyken pozisyonda, aşağı dönünce nakit.
// Supertrend: ATR(p) (Wilder), bant = (H+L)/2 ± m×ATR; kapanış üst bandı aşınca yukarı, alt bandın altına inince aşağı.
import { readFileSync } from 'node:fs';
import { UNIVERSES } from './stockrot.mjs';
const p = (x) => (x >= 0 ? '+' : '') + (x * 100).toFixed(1) + '%';
const avg = (a, f) => a.reduce((x, y) => x + f(y), 0) / a.length;
export function supertrend(H, L, C, per = 10, mult = 3) {
  const n = C.length, dir = new Int8Array(n).fill(1); let atr = NaN, up = NaN, dn = NaN, tr0 = 0;
  for (let i = 1; i < n; i++) {
    const tr = Math.max(H[i] - L[i], Math.abs(H[i] - C[i - 1]), Math.abs(L[i] - C[i - 1]));
    if (i <= per) { tr0 += tr; if (i === per) atr = tr0 / per; else { dir[i] = 1; continue; } } else atr = (atr * (per - 1) + tr) / per;
    const mid = (H[i] + L[i]) / 2, bu = mid + mult * atr, bl = mid - mult * atr;
    up = isNaN(up) || bu < up || C[i - 1] > up ? bu : up; // üst bant (direnç) yalnızca aşağı iner
    dn = isNaN(dn) || bl > dn || C[i - 1] < dn ? bl : dn; // alt bant (destek) yalnızca yukarı çıkar
    dir[i] = dir[i - 1] === 1 ? (C[i] < dn ? -1 : 1) : (C[i] > up ? 1 : -1);
  }
  return dir;
}
export function load(file, min) {
  const raw = new Float64Array(readFileSync(new URL('./' + file, import.meta.url)).buffer.slice(0));
  const ms = min * 60e3, T = [], H = [], L = [], C = []; let cur = -1, last = 0;
  for (let i = 0; i < raw.length; i += 6) {
    const b = Math.floor(raw[i] / ms) * ms; last = raw[i];
    if (b !== cur) { cur = b; T.push(b); H.push(raw[i + 2]); L.push(raw[i + 3]); C.push(raw[i + 4]); }
    else { const k = T.length - 1; H[k] = Math.max(H[k], raw[i + 2]); L[k] = Math.min(L[k], raw[i + 3]); C[k] = raw[i + 4]; }
  }
  if (min > 60 && last + 3600e3 < cur + ms) { T.pop(); H.pop(); L.pop(); C.pop(); } // yarım son mum
  return { T, H, L, C };
}
export function run(d, pos, a, b, fee) {
  let eq = 1, top = 1, dd = 0, cur = 0, trades = 0, held = 0;
  for (let i = a; i < b; i++) {
    if (i > a && cur) eq *= d.C[i] / d.C[i - 1];
    const want = pos[i] > 0 ? 1 : 0;
    if (want !== cur) { eq *= 1 - fee; cur = want; if (want) trades++; }
    top = Math.max(top, eq); dd = Math.min(dd, eq / top - 1); held += cur;
  }
  return { ret: eq - 1, dd, trades, expo: held / (b - a) };
}
const idx = (T, t) => { const i = T.findIndex((x) => x >= t); return i < 0 ? T.length : i; };
const SETS = [[7, 2], [10, 2], [10, 3], [14, 3], [20, 3], [20, 4], [30, 4]];
if (process.argv[1].endsWith('supertrend.mjs')) {
  const COINS = ['btc', 'eth', 'bnb', 'sol', 'xrp', 'doge', 'ada', 'trx', 'avax', 'link'];
  for (const [tfName, min] of [['4 saat', 240], ['8 saat', 480], ['1 gün', 1440]]) {
    console.log(`\n=== Kripto ${tfName} (10 coin × 3 yıl × 2 başlangıç) — işlem kapanışta, komisyon %0,11`);
    const ds = COINS.map((c) => load(`${c}usdt_1h3y.bin`, min));
    const W = []; for (const y of [2024, 2025, 2026]) for (const o of [0, 15]) W.push({ y, A: Date.UTC(y - 1, 11, 17) - o * 864e5, B: Date.UTC(y, 11, 17) - o * 864e5 });
    const bh = []; ds.forEach((d) => W.forEach((w) => bh.push(run(d, d.C.map(() => 1), idx(d.T, w.A), idx(d.T, w.B), 0.0011))));
    console.log('Al-tut'.padEnd(18), `ort yıllık ${p(avg(bh, (r) => r.ret))} | yıllar ${[2024, 2025, 2026].map((y) => p(avg(bh.filter((_, i) => W[i % W.length].y === y), (r) => r.ret))).join(' ')} | DD ${p(avg(bh, (r) => r.dd))}`);
    for (const [per, m] of SETS) {
      const rs = []; ds.forEach((d) => { const dir = supertrend(d.H, d.L, d.C, per, m); W.forEach((w) => rs.push(run(d, dir, idx(d.T, w.A), idx(d.T, w.B), 0.0011))); });
      console.log(`ST(${per},${m})`.padEnd(18), `ort yıllık ${p(avg(rs, (r) => r.ret)).padStart(7)} | yıllar ${[2024, 2025, 2026].map((y) => p(avg(rs.filter((_, i) => W[i % W.length].y === y), (r) => r.ret))).join(' ')} | DD ${p(avg(rs, (r) => r.dd))} | al-tutu geçti ${rs.filter((r, i) => r.ret > bh[i].ret).length}/${rs.length} | işlem/yıl ${avg(rs, (r) => r.trades).toFixed(1)} | yatırımda %${(avg(rs, (r) => r.expo) * 100).toFixed(0)}`);
    }
  }
  console.log('\n=== Hisseler günlük (25 hisse × 3 yıl × 4 başlangıç) — komisyon %0,11');
  const syms = [...UNIVERSES.bist.syms, ...UNIVERSES.us.syms];
  const ds = syms.map((s) => { const r = load('y5_' + s.replace(/[^A-Za-z0-9]/g, '_') + '.bin', 1440); return r; });
  const W = []; for (const y of [2024, 2025, 2026]) for (const o of [0, 10, 20, 30]) W.push({ y, A: Date.UTC(y - 1, 11, 17) - o * 864e5, B: Date.UTC(y, 11, 17) - o * 864e5 });
  const bh = []; ds.forEach((d) => W.forEach((w) => bh.push(run(d, d.C.map(() => 1), idx(d.T, w.A), idx(d.T, w.B), 0.0011))));
  const mk = (i) => (Math.floor(i / W.length) < 15 ? 'b' : 'u');
  console.log('Al-tut'.padEnd(18), `ort yıllık ${p(avg(bh, (r) => r.ret))} (BIST ${p(avg(bh.filter((_, i) => mk(i) === 'b'), (r) => r.ret))}, ABD ${p(avg(bh.filter((_, i) => mk(i) === 'u'), (r) => r.ret))}) | DD ${p(avg(bh, (r) => r.dd))}`);
  for (const [per, m] of SETS) {
    const rs = []; ds.forEach((d) => { const dir = supertrend(d.H, d.L, d.C, per, m); W.forEach((w) => rs.push(run(d, dir, idx(d.T, w.A), idx(d.T, w.B), 0.0011))); });
    const bear = rs.filter((_, i) => bh[i].ret < 0);
    console.log(`ST(${per},${m})`.padEnd(18), `ort yıllık ${p(avg(rs, (r) => r.ret)).padStart(7)} (BIST ${p(avg(rs.filter((_, i) => mk(i) === 'b'), (r) => r.ret))}, ABD ${p(avg(rs.filter((_, i) => mk(i) === 'u'), (r) => r.ret))}) | DD ${p(avg(rs, (r) => r.dd))} | düşen yıllar ${p(avg(bear, (r) => r.ret))} (al-tut ${p(avg(bh.filter((r) => r.ret < 0), (r) => r.ret))}) | al-tutu geçti ${rs.filter((r, i) => r.ret > bh[i].ret).length}/${rs.length} | işlem/yıl ${avg(rs, (r) => r.trades).toFixed(1)} | yatırımda %${(avg(rs, (r) => r.expo) * 100).toFixed(0)}`);
  }
}
