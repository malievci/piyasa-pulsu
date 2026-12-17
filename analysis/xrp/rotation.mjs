// Coinler arası momentum rotasyonu (XRP/BTC/ETH/SOL), günlük kapanışlar, nedensel.
// Her R günde bir: son L günün getirisine göre en güçlü K coini eşit ağırlıkla tut;
// mutlak momentum filtresi: getirisi ≤ 0 olan coin yerine nakit. İsteğe bağlı: BTC > SMA50.
import { readFileSync } from 'node:fs';
const FEE = 0.0011;
const FILES = { XRP: 'xrpusdt_15m3y.bin', BTC: 'btcusdt_1h3y.bin', ETH: 'ethusdt_1h3y.bin', SOL: 'solusdt_1h3y.bin' };
const D = 864e5;
const daily = {};
for (const [k, f] of Object.entries(FILES)) {
  const raw = new Float64Array(readFileSync(new URL('./' + f, import.meta.url)).buffer.slice(0));
  const m = new Map(); for (let i = 0; i < raw.length; i += 6) m.set(Math.floor(raw[i] / D) * D, raw[i + 4]); // gün kapanışı
  daily[k] = m;
}
const coins = Object.keys(FILES);
const days = [...daily.BTC.keys()].filter((t) => coins.every((c) => daily[c].has(t))).sort((a, b) => a - b);
const px = (c, i) => daily[c].get(days[i]);
const btcSma = days.map((_, i) => (i < 49 ? NaN : days.slice(i - 49, i + 1).reduce((a, t) => a + daily.BTC.get(t), 0) / 50));
const YEARS = [['2024', '2023-12-17', '2024-12-17'], ['2025', '2024-12-17', '2025-12-17'], ['2026', '2025-12-17', '2026-12-17']];
const p = (x) => (x * 100).toFixed(1).padStart(7) + '%';
function run(L, K, R, btcF, A, B) {
  const a = days.findIndex((t) => t >= Date.parse(A)), b = days.findIndex((t) => t >= Date.parse(B)); const end = b < 0 ? days.length : b;
  let w = Object.fromEntries(coins.map((c) => [c, 0])), eq = 1, top = 1, dd = 0, turns = 0;
  for (let i = a; i < end; i++) {
    // gün içi getiri (dünkü kapanıştan bugüne), dünkü ağırlıklarla
    if (i > a) { let r = 0; for (const c of coins) r += w[c] * (px(c, i) / px(c, i - 1) - 1); eq *= 1 + r; for (const c of coins) w[c] = (w[c] * px(c, i)) / px(c, i - 1) / (1 + r); }
    top = Math.max(top, eq); dd = Math.min(dd, eq / top - 1);
    if ((i - a) % R === 0) {
      const mom = coins.map((c) => [c, px(c, i) / px(c, i - L) - 1]).sort((x, y) => y[1] - x[1]);
      const ok = !btcF || px('BTC', i) > btcSma[i];
      const pick = ok ? mom.slice(0, K).filter(([, m]) => m > 0).map(([c]) => c) : [];
      const nw = Object.fromEntries(coins.map((c) => [c, pick.includes(c) ? 1 / K : 0]));
      let tv = 0; for (const c of coins) tv += Math.abs(nw[c] - w[c]);
      if (tv > 1e-9) { eq *= 1 - FEE * tv; turns++; }
      w = nw;
    }
  }
  return { ret: eq - 1, dd, turns };
}
const rows = [];
for (const L of [14, 28, 56, 84]) for (const K of [1, 2]) for (const R of [7]) for (const btcF of [false, true]) {
  const ys = YEARS.map(([, A, B]) => run(L, K, R, btcF, A, B));
  rows.push({ name: `L${L} gün, en güçlü ${K}${btcF ? ', BTC>SMA50' : ''}`, ys, tot: ys.reduce((x, y) => x * (1 + y.ret), 1) - 1, dd: Math.min(...ys.map((y) => y.dd)) });
}
// karşılaştırma: 4 coin eşit ağırlık al-tut
const bh = YEARS.map(([, A, B]) => { const a = days.findIndex((t) => t >= Date.parse(A)), b = days.findIndex((t) => t >= Date.parse(B)); const e = b < 0 ? days.length - 1 : b - 1; return coins.reduce((s, c) => s + (px(c, e) / px(c, a) - 1) / 4, 0); });
console.log('4 coin eşit ağırlık al-tut'.padEnd(34), 'yıllar', bh.map(p).join(''), '| 3y', p(bh.reduce((x, y) => x * (1 + y), 1) - 1));
rows.sort((x, y) => y.tot - x.tot);
for (const r of rows) console.log(r.name.padEnd(34), 'yıllar', r.ys.map((y) => p(y.ret)).join(''), '| 3y', p(r.tot), '| DD', p(r.dd), '| her yıl kârlı', r.ys.every((y) => y.ret > 0) ? 'evet' : 'hayır', '| değişim/yıl', (r.ys.reduce((a, y) => a + y.turns, 0) / 3).toFixed(0));
const t = rows.map((r) => r.tot).sort((a, b) => a - b); console.log('medyan 3y', p(t[t.length >> 1]), '| 3y kârlı', rows.filter((r) => r.tot > 0).length + '/' + rows.length);
