// Kademeli alım / parçalı satış taraması (öğrenen bot, sayfadaki güncel profiller).
// Bot bir kez çalıştırılır; oy, Kaufman kapısı ve günlük trend kayıtları üzerinde
// her para yönetimi kuralı ayrı işlenir. Kontrol mum kapanışında, işlem kapanış fiyatından.
//  kademe  : oy → hedef pozisyon oranı (ör. %55 → 1/3, %65 → 2/3, %75 → tam)
//  azalt   : oy alt kademeye inince pozisyonu da küçült (yoksa yalnızca ekler)
//  tp / sl : [eşik, oran] listesi; oran ilk tam pozisyon büyüklüğüne göre
//            (ör. tp [[0.1, 0.5]] = ortalama maliyetin %10 üstünde pozisyonun yarısını sat)
// Kısmi satıştan sonra yeni ekleme için oy %55'in altına inip yeniden yükselmeli.
import { writeFileSync } from 'node:fs';
import * as Lb from './lib.mjs';
import { runLearner, PROFILE_OPT } from './learnsim.mjs';
const { FEE, resample } = Lb;
const prof = process.env.PROF || 'crypto';

const K3 = [[0.55, 1 / 3], [0.65, 2 / 3], [0.75, 1]];
const K3w = [[0.55, 1 / 3], [0.7, 2 / 3], [0.85, 1]];
const K2 = [[0.55, 0.5], [0.7, 1]];
export const RULES = [
  ['Temel: hepsi ya da hiç', {}],
  ['K1 kademe 1/3-2/3-tam (55/65/75), azaltır', { steps: K3, down: true }],
  ['K2 kademe 1/3-2/3-tam (55/70/85), azaltır', { steps: K3w, down: true }],
  ['K3 kademe 1/3-2/3-tam (55/65/75), yalnız ekler', { steps: K3 }],
  ['K4 kademe yarım-tam (55/70), yalnız ekler', { steps: K2 }],
  ['P1 kısmi kâr al: +%10\'da yarısı', { tp: [[0.1, 0.5]] }],
  ['P2 kısmi kâr al: +%20\'de yarısı', { tp: [[0.2, 0.5]] }],
  ['P3 kâr merdiveni: +%10 1/3, +%20 1/3', { tp: [[0.1, 1 / 3], [0.2, 1 / 3]] }],
  ['Z1 kısmi zarar kes: −%5\'te yarısı', { sl: [[0.05, 0.5]] }],
  ['Z2 kısmi zarar kes: −%10\'da yarısı', { sl: [[0.1, 0.5]] }],
  ['Z3 zarar merdiveni: −%5 yarısı, −%10 kalanı', { sl: [[0.05, 0.5], [0.1, 0.5]] }],
  ['C1 P2 + Z2', { tp: [[0.2, 0.5]], sl: [[0.1, 0.5]] }],
  ['C2 K3 + P2 + Z2', { steps: K3, tp: [[0.2, 0.5]], sl: [[0.1, 0.5]] }],
  ['C3 K1 + P1 + Z1', { steps: K3, down: true, tp: [[0.1, 0.5]], sl: [[0.05, 0.5]] }],
];

export function trade(d, rec, o) {
  const c = d.C;
  let cash = 1, qty = 0, avg = 0, ref = 0, armed = true, eq = 1, top = 1, dd = 0, fees = 0, n = 0, expo = 0, buys = 0, sells = 0;
  let tpDone = [], slDone = [];
  const buy = (amt, px) => { if (amt <= 1e-9) return; amt = Math.min(amt, cash); const q = (amt * (1 - FEE)) / px; avg = (avg * qty + px * q) / (qty + q); qty += q; cash -= amt; fees += amt * FEE; ref = Math.max(ref, qty); buys++; };
  const sell = (q, px) => { q = Math.min(q, qty); if (q <= 1e-12) return; cash += q * px * (1 - FEE); fees += q * px * FEE; qty -= q; sells++; if (qty < 1e-9 * ref) { qty = 0; ref = 0; avg = 0; tpDone = []; slDone = []; } };
  const target = (v) => { if (!o.steps) return null; let t = null; for (const [th, f] of o.steps) if (v >= th) t = f; return t; };
  for (const [i, vote, gate, fOk = 1] of rec) {
    const px = c[i];
    // 1) kısmi kâr al / zarar kes
    if (qty > 0) {
      (o.tp || []).forEach(([th, f], k) => { if (!tpDone[k] && px >= avg * (1 + th)) { tpDone[k] = 1; sell(f * ref, px); armed = false; } });
      if (qty > 0) (o.sl || []).forEach(([th, f], k) => { if (!slDone[k] && px <= avg * (1 - th)) { slDone[k] = 1; sell(f * ref, px); armed = false; } });
    }
    if (vote < 0.55) armed = true;
    const e0 = cash + qty * px;
    // 2) tam çıkış sinyalleri
    if (qty > 0 && (vote <= 0.45 || !gate)) sell(qty, px);
    else if (!o.steps) {
      if (qty === 0 && vote >= 0.55 && armed && gate && fOk) buy(cash, px);
    } else {
      // 3) kademeli hedef
      const t = target(vote), cur = (qty * px) / e0;
      if (t !== null && t > cur + 0.05 && armed && gate && fOk && !(qty > 0 && (tpDone.length || slDone.length))) buy((t - cur) * e0, px);
      else if (o.down && qty > 0 && vote < 0.55 ? false : o.down && t !== null && t < cur - 0.05) sell(((cur - t) * e0) / px, px);
    }
    eq = cash + qty * px; top = Math.max(top, eq); dd = Math.min(dd, eq / top - 1); expo += (qty * px) / eq; n++;
  }
  return { ret: eq - 1, dd, fees, expo: expo / n, buys, sells };
}

if (process.env.OUT) {
  const out = [];
  for (const m of (process.env.TFS || '480').split(',').map(Number)) {
    const d = resample(m), rec = [];
    runLearner(d, { ...PROFILE_OPT[prof], rec });
    for (const [name, o] of RULES) out.push({ tf: m, name, ...trade(d, rec, o) });
  }
  writeFileSync(new URL('./' + process.env.OUT, import.meta.url), JSON.stringify(out));
}
