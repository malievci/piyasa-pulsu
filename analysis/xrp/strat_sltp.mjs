// Sayfadaki 7 sabit strateji (Geri test modu) için zarar durdur / kâr al taraması, 3 yıl.
// Sinyaller bot.js ile aynı: 'buy' / 'sell' / bekle. Risk çıkışından sonra yeni giriş için
// sinyalin 'buy' dışına çıkması gerekir (sayfadaki "armed" kuralı). Kontrol mum kapanışında.
import { writeFileSync } from 'node:fs';
import * as Lb from './lib.mjs';
import { pageExperts, kaufmanExperts } from './learnsim.mjs';
const { FEE, resample, idxAt, ema } = Lb;
const YEARS = [['2024', '2023-12-17', '2024-12-17'], ['2025', '2024-12-17', '2025-12-17'], ['2026', '2025-12-17', '2026-12-17']];
const SL = [0, 0.03, 0.05, 0.08, 0.1, 0.15, 0.2];
const TP = [0, 0.05, 0.1, 0.15, 0.2, 0.3, 0.5];
const out = [];
for (const m of (process.env.TFS || '240,480').split(',').map(Number)) {
  const d = resample(m), c = d.C, n = c.length;
  const B = pageExperts(d), K = kaufmanExperts(d);
  const { s9, s21, r14, m: mc, sg, m20, sd } = B._ind;
  const e9 = ema(c, 9), e21 = ema(c, 21);
  const sig = {
    sma: (i) => (s9[i] > s21[i] ? 1 : -1),
    rsi: (i) => (r14[i] < 30 ? 1 : r14[i] > 70 ? -1 : 0),
    macd: (i) => (mc[i] > sg[i] ? 1 : -1),
    boll: (i) => (c[i] < m20[i] - 2 * sd[i] ? 1 : c[i] > m20[i] ? -1 : 0),
    kama: (i) => (K.kama[i] ? 1 : -1),
    emaer: (i) => (K.emaEr[i] ? 1 : e9[i] < e21[i] ? -1 : 0),
    combo: (i) => { const up = m20[i] + 2 * sd[i], lo = m20[i] - 2 * sd[i]; const pb = up > lo ? (c[i] - lo) / (up - lo) : 0.5; const s = (s9[i] > s21[i] ? 1 : -1) + (mc[i] > sg[i] ? 1 : -1) + (r14[i] < 35 ? 1 : r14[i] > 65 ? -1 : 0) + (pb < 0.15 ? 1 : pb > 0.85 ? -1 : 0); return s >= 2 ? 1 : s <= -2 ? -1 : 0; },
  };
  for (const [name, f] of Object.entries(sig)) for (const sl of SL) for (const tp of TP) {
    const ys = YEARS.map(([, A, Bd]) => {
      const a = idxAt(d.T, Date.parse(A)), b = idxAt(d.T, Date.parse(Bd));
      let cash = 1, qty = 0, entry = 0, armed = true, eq = 1, top = 1, dd = 0, risk = 0;
      for (let i = a; i < b; i++) {
        const px = c[i], s = f(i);
        if (qty > 0 && ((sl && px <= entry * (1 - sl)) || (tp && px >= entry * (1 + tp)))) { cash = qty * px * (1 - FEE); qty = 0; armed = false; risk++; }
        if (s !== 1) armed = true;
        if (s === 1 && qty === 0 && armed) { qty = (cash * (1 - FEE)) / px; cash = 0; entry = px; }
        else if (s === -1 && qty > 0) { cash = qty * px * (1 - FEE); qty = 0; }
        eq = cash + qty * px; top = Math.max(top, eq); dd = Math.min(dd, eq / top - 1);
      }
      return { ret: eq - 1, dd, risk };
    });
    out.push({ tf: m, name, sl, tp, ys });
  }
}
writeFileSync(new URL('./' + process.env.OUT, import.meta.url), JSON.stringify(out));
