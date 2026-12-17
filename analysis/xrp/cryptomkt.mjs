// Kripto piyasa göstergeleri (günlük, nedensel):
//  - Altcoin endeksi (USDT): 9 altcoinin eşit ağırlıklı, günlük dengelenen getiri endeksi → altcoin piyasasının trendi
//  - Alt/BTC endeksi: aynı altcoinlerin BTC cinsinden endeksi → BTC dominansının yönü için vekil
//    (alt/BTC yükseliyorsa altcoinler BTC'den güçlü = dominans düşüyor)
// Gerçek dominans geçmişi ücretsiz kaynaklarda yok; vekil Binance fiyatlarıyla hesaplanır, sayfada da aynısı kullanılır.
import { readFileSync } from 'node:fs';
import * as Lb from './lib.mjs';
const { sma, kama } = Lb;
export const ALTS = ['eth', 'bnb', 'sol', 'xrp', 'doge', 'ada', 'trx', 'avax', 'link'];
const DAY = 864e5;
function daily(file) {
  const raw = new Float64Array(readFileSync(new URL('./' + file, import.meta.url)).buffer.slice(0));
  const m = new Map();
  for (let i = 0; i < raw.length; i += 6) { const b = Math.floor(raw[i] / DAY) * DAY; if (raw[i] + 3600e3 <= b + DAY) m.set(b, raw[i + 4]); }
  // yalnızca tamamlanmış günler (son saat 23:00 mumu var mı?)
  const full = new Set(); for (let i = 0; i < raw.length; i += 6) if (raw[i] % DAY === 23 * 3600e3) full.add(Math.floor(raw[i] / DAY) * DAY);
  return new Map([...m].filter(([t]) => full.has(t)));
}
let M = null;
export function market() {
  if (M) return M;
  const btc = daily('btcusdt_1h3y.bin'), alts = ALTS.map((a) => daily(`${a}usdt_1h3y.bin`));
  const T = [...btc.keys()].filter((t) => alts.every((m) => m.has(t))).sort((a, b) => a - b);
  const idx = [1], ab = [1];
  for (let j = 1; j < T.length; j++) {
    let r = 0, rb = 0; const bR = btc.get(T[j]) / btc.get(T[j - 1]);
    for (const m of alts) { const x = m.get(T[j]) / m.get(T[j - 1]); r += x - 1; rb += x / bR - 1; }
    idx.push(idx[j - 1] * (1 + r / alts.length)); ab.push(ab[j - 1] * (1 + rb / alts.length));
  }
  const f = (a) => Float64Array.from(a);
  M = { T, alt: f(idx), altBtc: f(ab), btc: f(T.map((t) => btc.get(t))) };
  return M;
}
function up(a, kind) { const r = kind === 'kama' ? kama(a, 20) : sma(a, kind === 'sma20' ? 20 : 50); return Uint8Array.from(a, (x, j) => (isNaN(r[j]) ? 1 : x > r[j] ? 1 : 0)); }
// d mumunun kapanışında bilinen son tamamlanmış gün
function align(d, T) { const out = new Int32Array(d.T.length).fill(-1); let j = -1; for (let i = 0; i < d.T.length; i++) { const close = d.T[i] + d.min * 60e3; while (j + 1 < T.length && T[j + 1] + DAY <= close) j++; out[i] = j; } return out; }
// which: 'alt' = altcoin piyasası yükselişte; 'domDown' = dominans düşüyor; 'domUp' = dominans yükseliyor
export function mktFilter(d, which, kind = 'sma50') {
  const m = market(), a = align(d, m.T);
  const s = which === 'alt' ? up(m.alt, kind) : which === 'btc' ? up(m.btc, kind) : up(m.altBtc, kind);
  return Uint8Array.from(a, (j) => (j < 0 ? 1 : which === 'domUp' ? 1 - s[j] : s[j]));
}
export const and = (...xs) => Uint8Array.from(xs[0], (_, i) => (xs.every((x) => x[i]) ? 1 : 0));
