// Seçilen hisseler arası momentum rotasyonu (yalnızca alım, açığa satış yok), günlük kapanış.
// Her R işlem gününde bir: son L günün getirisine göre en güçlü K hisseyi eşit ağırlıkla tut.
// Filtre: 'abs'  = getirisi ≤ 0 olan seçimin yerine nakit
//         'mkt'  = endeks 200 günlük ortalamanın altındaysa tamamen nakit
// Karar gün kapanışında, işlem aynı kapanıştan (sayfadaki gibi); maliyet: el değiştiren tutarın %0,11'i.
import { readFileSync } from 'node:fs';
export const FEE = 0.0011;
export const UNIVERSES = {
  bist: { index: 'XU100.IS', syms: ['THYAO.IS', 'ASELS.IS', 'GARAN.IS', 'AKBNK.IS', 'YKBNK.IS', 'ISCTR.IS', 'KCHOL.IS', 'SAHOL.IS', 'BIMAS.IS', 'TUPRS.IS', 'EREGL.IS', 'SISE.IS', 'FROTO.IS', 'TCELL.IS', 'PGSUS.IS'] },
  us: { index: '^GSPC', syms: ['AAPL', 'MSFT', 'NVDA', 'GOOGL', 'AMZN', 'META', 'TSLA', 'AVGO', 'JPM', 'BRK-B'] },
};
const file = (s) => 'y5_' + s.replace(/[^A-Za-z0-9]/g, '_') + '.bin';
export function load(syms) {
  const maps = syms.map((s) => { const raw = new Float64Array(readFileSync(new URL('./' + file(s), import.meta.url)).buffer.slice(0)); const m = new Map(); for (let i = 0; i < raw.length; i += 6) m.set(raw[i], raw[i + 4]); return m; });
  const days = [...maps[0].keys()].filter((t) => maps.every((m) => m.has(t))).sort((a, b) => a - b);
  return { days, px: maps.map((m) => Float64Array.from(days, (t) => m.get(t))) };
}
// a..b (b hariç) aralığında rotasyon; a'dan önceki veri yalnızca momentum için okunur
export function rotate(U, idx, a, b, { L, K, R, filt }) {
  const n = U.px.length;
  let w = new Float64Array(n), eq = 1, top = 1, dd = 0, turn = 0, held = 0;
  for (let i = a; i < b; i++) {
    if (i > a) { let r = 0; for (let k = 0; k < n; k++) r += w[k] * (U.px[k][i] / U.px[k][i - 1] - 1); eq *= 1 + r; let s = 0; for (let k = 0; k < n; k++) { w[k] = (w[k] * U.px[k][i]) / U.px[k][i - 1] / (1 + r); s += w[k]; } }
    top = Math.max(top, eq); dd = Math.min(dd, eq / top - 1);
    if ((i - a) % R === 0) {
      const mom = []; for (let k = 0; k < n; k++) mom.push([k, U.px[k][i] / U.px[k][i - L] - 1]);
      mom.sort((x, y) => y[1] - x[1]);
      let pick = mom.slice(0, K);
      if (filt === 'abs') pick = pick.filter(([, m]) => m > 0);
      if (filt === 'mkt' && idx) { let s = 0; for (let j = i - 199; j <= i; j++) s += idx[j]; if (idx[i] < s / 200) pick = []; }
      const nw = new Float64Array(n); for (const [k] of pick) nw[k] = 1 / K;
      let tv = 0; for (let k = 0; k < n; k++) tv += Math.abs(nw[k] - w[k]);
      eq *= 1 - FEE * tv; turn += tv; w = nw;
    }
    let s = 0; for (let k = 0; k < n; k++) s += w[k]; held += s;
  }
  return { ret: eq - 1, dd, turn, expo: held / (b - a) };
}
export function buyHold(U, a, b, sel = null) {
  // eşit ağırlıkla alınıp tutulan sepet
  const ks = sel || U.px.map((_, k) => k); let eq = 0, top = 0, dd = 0;
  for (let i = a - 1; i < b; i++) { let v = 0; for (const k of ks) v += U.px[k][i] / U.px[k][a - 1] / ks.length; top = Math.max(top, v); dd = Math.min(dd, v / top - 1); eq = v; }
  return { ret: eq - 1, dd };
}
