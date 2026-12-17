// Çoklu zaman dilimi ve çapraz varlık filtreleri — nedensel hizalama:
// t mumu kapanırken yalnızca o ana kadar KAPANMIŞ üst periyot / BTC mumları kullanılır.
import { readFileSync } from 'node:fs';
import * as Lb from './lib.mjs';
const { kama, sma } = Lb;

function loadResample(file, min) {
  const raw = new Float64Array(readFileSync(new URL('./' + file, import.meta.url)).buffer.slice(0));
  const ms = min * 60e3, T = [], C = [];
  let cur = -1;
  for (let i = 0; i < raw.length; i += 6) {
    const b = Math.floor(raw[i] / ms) * ms;
    if (b !== cur) { cur = b; T.push(b); C.push(raw[i + 4]); } else C[C.length - 1] = raw[i + 4];
  }
  return { T, C: Float64Array.from(C), ms };
}
const cache = new Map();
function series(file, min) { const k = file + min; if (!cache.has(k)) cache.set(k, loadResample(file, min)); return cache.get(k); }
// d'nin her mumu için: kapanış anına kadar kapanmış son o-mumunun indisi
function align(d, o) {
  const out = new Int32Array(d.T.length).fill(-1); let j = -1;
  for (let i = 0; i < d.T.length; i++) {
    const close = d.T[i] + d.min * 60e3;
    while (j + 1 < o.T.length && o.T[j + 1] + o.ms <= close) j++;
    out[i] = j;
  }
  return out;
}
function trendUp(o, kind) {
  const ref = kind === 'kama' ? kama(o.C, 20) : sma(o.C, 50);
  return Uint8Array.from(o.C, (c, j) => (isNaN(ref[j]) ? 1 : c > ref[j] ? 1 : 0));
}
// BTC trendi yukarı mı? (BTC mumları, işlem yapılan periyotta)
export function btcFilter(d, kind) {
  const o = series(process.env.BTC || 'btcusdt_1h3y.bin', d.min), up = trendUp(o, kind), a = align(d, o);
  return Uint8Array.from(a, (j) => (j < 0 ? 1 : up[j]));
}
// Aynı varlığın üst periyot trendi (ör. 1440 = günlük, 10080 = haftalık)
export function htfFilter(d, min, kind) {
  const o = series(process.env.DATA, min), up = trendUp(o, kind), a = align(d, o);
  return Uint8Array.from(a, (j) => (j < 0 ? 1 : up[j]));
}
// Yıllıklaştırılmış gerçekleşen oynaklık (son `days` gün)
export function annVol(d, days) {
  const c = d.C, n = c.length, nb = Math.max(5, Math.round((days * 1440) / d.min)), out = new Float64Array(n).fill(NaN);
  let s = 0, s2 = 0; const r = new Float64Array(n);
  for (let i = 1; i < n; i++) { r[i] = Math.log(c[i] / c[i - 1]); s += r[i]; s2 += r[i] * r[i]; if (i > nb) { s -= r[i - nb]; s2 -= r[i - nb] * r[i - nb]; } if (i >= nb) out[i] = Math.sqrt(Math.max(0, s2 / nb - (s / nb) ** 2) * ((365 * 1440) / d.min)); }
  return out;
}
