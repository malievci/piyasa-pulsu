// Öğrenen bot için zarar durdur (SL) / kâr al (TP) / iz süren stop (TS) taraması.
// Uzmanların oyu SL/TP'den bağımsız olduğu için bot bir kez çalıştırılır; oy ve kapı
// kayıtları üzerinde her kombinasyon ayrı ayrı işlenir.
//  mode 'close'   : sayfadaki öğrenen mod gibi; kontrol mum kapanışında, satış kapanış fiyatından
//  mode 'intrabar': gerçek borsa emri gibi; mum içi en düşük/en yüksek değere değince seviyeden
//                   (boşlukla açılırsa açılış fiyatından) gerçekleşir; aynı mumda ikisi de olursa önce stop
import { writeFileSync } from 'node:fs';
import * as Lb from './lib.mjs';
import { runLearner, PROFILE_OPT } from './learnsim.mjs';
const { FEE, resample, idxAt } = Lb;
const prof = process.env.PROF || 'crypto';
const TFS = (process.env.TFS || '480').split(',').map(Number);
const SL = [0, 0.03, 0.05, 0.08, 0.1, 0.15, 0.2, 0.25];
const TP = [0, 0.05, 0.1, 0.15, 0.2, 0.3, 0.5, 1];
const TS = [0, 0.05, 0.1, 0.15, 0.2, 0.25, 0.3];
const combos = [];
for (const sl of SL) for (const tp of TP) combos.push({ sl, tp, ts: 0 });
for (const ts of TS.slice(1)) for (const tp of [0, 0.3, 0.5]) combos.push({ sl: 0, tp, ts });

function trade(d, rec, o, mode) {
  const c = d.C;
  let cash = 1, qty = 0, entry = 0, peak = 0, armed = true, eq = 1, top = 1, dd = 0, trades = 0, wins = 0, cost = 0, risk = 0;
  const exit = (px) => { cash = qty * px * (1 - FEE); qty = 0; if (cash > cost) wins++; };
  for (const [i, vote, gate] of rec) {
    const px = c[i];
    if (qty > 0) {
      let hit = null;
      if (mode === 'intrabar') {
        const op = d.O[i], lo = d.L[i], hi = d.H[i];
        const stops = [];
        if (o.sl) stops.push(entry * (1 - o.sl));
        if (o.ts) stops.push(peak * (1 - o.ts));
        const stopLv = stops.length ? Math.max(...stops) : -Infinity;
        if (lo <= stopLv) hit = Math.min(op, stopLv);
        else if (o.tp && hi >= entry * (1 + o.tp)) hit = Math.max(op, entry * (1 + o.tp));
        peak = Math.max(peak, hi);
      } else {
        peak = Math.max(peak, px);
        if ((o.sl && px <= entry * (1 - o.sl)) || (o.ts && px <= peak * (1 - o.ts)) || (o.tp && px >= entry * (1 + o.tp))) hit = px;
      }
      if (hit !== null) { exit(hit); armed = false; risk++; }
    }
    if (vote < 0.55) armed = true;
    if (qty === 0 && vote >= 0.55 && armed && gate) { cost = cash; qty = (cash * (1 - FEE)) / px; cash = 0; entry = px; peak = px; trades++; }
    else if (qty > 0 && (vote <= 0.45 || !gate)) exit(px);
    eq = cash + qty * px; top = Math.max(top, eq); dd = Math.min(dd, eq / top - 1);
  }
  return { ret: eq - 1, dd, trades, win: trades ? wins / trades : 0, risk };
}

const out = [];
for (const m of TFS) {
  const d = resample(m);
  const rec = [];
  const opt = { ...PROFILE_OPT[prof], rec, gateExit: prof === 'crypto' };
  if (prof === 'daily') opt.erGate = 0;
  runLearner(d, opt);
  if (prof === 'daily') for (const r of rec) r[2] = 1;
  for (const mode of prof === 'crypto' ? ['close', 'intrabar'] : ['close'])
    for (const o of combos) out.push({ tf: m, mode, ...o, ...trade(d, rec, o, mode) });
}
writeFileSync(new URL('./' + process.env.OUT, import.meta.url), JSON.stringify(out));
