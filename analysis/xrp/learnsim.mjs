// Sayfadaki "Öğrenen bot"un birebir çevrimdışı benzetimi + iyileştirme varyantları
// Her şey nedensel: t mumundaki karar yalnızca 0..t kapanışlarını kullanır.
import * as Lb from './lib.mjs';
import { fibPos, fibFeat, swings } from './fib.mjs';
import { btcFilter, htfFilter, annVol } from './mtf.mjs';
import { mktFilter, and } from './cryptomkt.mjs';
import { supertrend } from './supertrend.mjs';
import { newExperts } from './indnew.mjs';
const { FEE, TEST_START, MID, END, resample, sma, ema, rsi, rollStd, er, kama, stateful, idxAt } = Lb;

/* ---- Sayfadaki 5 kural uzmanı (bot.js ile aynı mantık) ---- */
function pageExperts(d) {
  const c = d.C, n = c.length;
  const s9 = sma(c, 9), s21 = sma(c, 21), r14 = rsi(c, 14), m20 = sma(c, 20), sd = rollStd(c, m20, 20);
  const e12 = ema(c, 12), e26 = ema(c, 26); const m = new Float64Array(n); for (let i = 0; i < n; i++) m[i] = e12[i] - e26[i]; const sg = ema(m, 9);
  const ok = (i) => i >= 35;
  return {
    sma: stateful(n, (i) => (!ok(i) ? 0 : s9[i] > s21[i] ? 1 : 0)),
    rsi: stateful(n, (i) => (!ok(i) ? 0 : r14[i] < 30 ? 1 : r14[i] > 70 ? 0 : -1)),
    macd: stateful(n, (i) => (!ok(i) ? 0 : m[i] > sg[i] ? 1 : 0)),
    boll: stateful(n, (i) => (!ok(i) ? 0 : c[i] < m20[i] - 2 * sd[i] ? 1 : c[i] > m20[i] ? 0 : -1)),
    combo: stateful(n, (i) => { if (!ok(i)) return 0; const up = m20[i] + 2 * sd[i], lo = m20[i] - 2 * sd[i]; const pb = up > lo ? (c[i] - lo) / (up - lo) : 0.5; const sc = (s9[i] > s21[i] ? 1 : -1) + (m[i] > sg[i] ? 1 : -1) + (r14[i] < 35 ? 1 : r14[i] > 65 ? -1 : 0) + (pb < 0.15 ? 1 : pb > 0.85 ? -1 : 0); return sc >= 2 ? 1 : sc <= -2 ? 0 : -1; }),
    _ind: { s9, s21, r14, m, sg, m20, sd },
  };
}
/* ---- Kaufman uzmanları ---- */
function kaufmanExperts(d) {
  const c = d.C, n = c.length;
  const k = kama(c, 20), e20 = er(c, 20), a = ema(c, 9), b = ema(c, 21);
  const dk = new Float64Array(n); for (let i = 1; i < n; i++) dk[i] = k[i] - k[i - 1];
  let lo = Infinity, hi = -Infinity;
  const kamaF = stateful(n, (i, s) => {
    if (isNaN(k[i]) || i < 35) return 0;
    let mu = 0; for (let j = i - 19; j <= i; j++) mu += dk[j]; mu /= 20; let v = 0; for (let j = i - 19; j <= i; j++) v += (dk[j] - mu) ** 2; const f = Math.sqrt(v / 20);
    lo = Math.min(lo, k[i]); hi = Math.max(hi, k[i]);
    if (s === 0 && k[i] - lo > f) { hi = k[i]; return 1; }
    if (s === 1 && hi - k[i] > f) { lo = k[i]; return 0; }
    return -1;
  });
  const emaEr = stateful(n, (i, st) => { if (i < 35 || isNaN(e20[i])) return 0; if (a[i] < b[i]) return 0; if (st === 0 && a[i] > b[i] && e20[i] > 0.3) return 1; return -1; });
  return { kama: kamaF, emaEr, _k: k, _er: e20 };
}

/* ---- Özellikler ---- */
function features(d, base, kauf, i, extra) {
  const c = d.C, p = c[i];
  const ret = (q) => (i >= q ? p / c[i - q] - 1 : 0);
  const { s9, s21, r14, m, sg, m20, sd } = base._ind;
  const up = m20[i] + 2 * sd[i], lo = m20[i] - 2 * sd[i];
  const pb = up > lo ? (p - lo) / (up - lo) : 0.5;
  let vol = 0; if (i > 21) { let mu = 0; for (let j = i - 19; j <= i; j++) mu += c[j] / c[j - 1] - 1; mu /= 20; for (let j = i - 19; j <= i; j++) vol += (c[j] / c[j - 1] - 1 - mu) ** 2; vol = Math.sqrt(vol / 20); }
  const f = [ret(1), ret(5), ret(20), (r14[i] - 50) / 50, ((m[i] - sg[i]) / p) * 100, s9[i] / s21[i] - 1, pb - 0.5, vol];
  if (extra) {
    const k = kauf._k, e = kauf._er;
    const sgn = Math.sign(c[i] - c[i - 20] || 0);
    f.push(e[i] * sgn, p / k[i] - 1, i > 0 ? (k[i] / k[i - 1] - 1) * 100 : 0); // yönlü ER, KAMA'ya uzaklık, KAMA eğimi
  }
  return f.map((x) => (isFinite(x) ? x : 0));
}

/* ---- Öğrenen bot ---- */
function runLearner(d, opt) {
  const c = d.C, n = c.length;
  const base = pageExperts(d), kauf = kaufmanExperts(d);
  const experts = [['sma', base.sma], ['rsi', base.rsi], ['macd', base.macd], ['boll', base.boll], ['combo', base.combo]];
  if (opt.kaufman) experts.push(['kama', kauf.kama], ['emaEr', kauf.emaEr]);
  if (opt.extra) for (const e of opt.extra(d)) experts.push(e); // ek uzmanlar (ör. Fibonacci)
  const ML = experts.length; experts.push(['ml', new Uint8Array(n)]);
  if (opt.cash) experts.push(['cash', new Uint8Array(n)]);
  if (opt.hold) experts.push(['hold', new Uint8Array(n).fill(1)]); // "Al ve tut" uzmanı: hep pozisyonda
  const K = experts.length;
  const fx = opt.featX ? opt.featX(d) : null; // ek ML özellikleri: i -> dizi
  const NF = (opt.kaufman && opt.mlFeat ? 11 : 8) + (fx ? fx.nf : 0);
  const w = new Float64Array(NF + 1), mean = new Float64Array(NF), m2 = new Float64Array(NF); let cnt = 0;
  const score = new Float64Array(K), pos = new Uint8Array(K), wt = new Float64Array(K).fill(1 / K);
  const sw = opt.fibExit ? swings(d, opt.fibExit) : null;
  const decay = opt.timeDecay ? Math.pow(0.97, d.min / 1440) : 0.97;
  const labelThr = opt.costLabel ? 2 * FEE : 0;
  const a = idxAt(d.T, TEST_START), mid = idxAt(d.T, MID);
  let prevX = null, prevP = 0.5, seen = 0;
  let cash = 1, qty = 0, entry = 0, armed = true, trades = 0, wins = 0, entryCost = 0, expo = 0, nT = 0;
  const filt = opt.filt ? opt.filt(d) : null;
  const xf = opt.exitF ? opt.exitF(d) : null; // ayrı çıkış filtresi: 0 olunca sat
  const vol = opt.volTarget ? annVol(d, 30) : null;
  let eq = 1, peak = 1, dd = 0, eqMid = NaN, hits = 0, tot = 0;
  for (let i = 1; i < n; i++) {
    const r = c[i] / c[i - 1] - 1;
    // 1) dünü öğren
    for (let k = 0; k < K; k++) score[k] = score[k] * decay + pos[k] * r;
    if (prevX) {
      const y = r > labelThr ? 1 : 0;
      if (i > a) { tot++; if ((prevP > 0.5) === (r > 0)) hits++; }
      for (let k = 0; k <= NF; k++) w[k] += opt.lr * ((y - prevP) * prevX[k] - 0.001 * w[k]);
      seen++;
    }
    if (i < 35) continue;
    // 2) uzman görüşleri
    for (let k = 0; k < K; k++) {
      let np;
      if (k === ML) {
        const raw = features(d, base, kauf, i, opt.kaufman && opt.mlFeat);
        if (fx) raw.push(...fx.at(i).map((x) => (isFinite(x) ? x : 0)));
        cnt++; const x = [];
        for (let j = 0; j < NF; j++) { const dd0 = raw[j] - mean[j]; mean[j] += dd0 / cnt; m2[j] += dd0 * (raw[j] - mean[j]); const s = cnt > 2 ? Math.sqrt(m2[j] / (cnt - 1)) : 1; x.push(Math.max(-4, Math.min(4, s > 0 ? (raw[j] - mean[j]) / s : 0))); }
        x.push(1);
        let z = 0; for (let j = 0; j <= NF; j++) z += w[j] * x[j];
        const p = 1 / (1 + Math.exp(-Math.max(-30, Math.min(30, z))));
        prevX = x; prevP = p;
        np = seen >= 10 && p > (opt.mlThr ?? 0.5) ? 1 : 0;
      } else if (experts[k][0] === 'cash') np = 0;
      else if (experts[k][0] === 'hold') np = 1;
      else np = experts[k][1][i];
      if (np !== pos[k]) score[k] -= FEE;
      pos[k] = np;
    }
    // 3) güven
    let mx = -Infinity; for (let k = 0; k < K; k++) mx = Math.max(mx, score[k] * opt.temp);
    let sum = 0; for (let k = 0; k < K; k++) { wt[k] = Math.exp(score[k] * opt.temp - mx); sum += wt[k]; }
    let vote = 0; for (let k = 0; k < K; k++) { wt[k] /= sum; vote += wt[k] * pos[k]; }
    // 4) işlem (test yılı)
    if (i < a) continue;
    if (i === a) { cash = 1; qty = 0; eq = 1; peak = 1; }
    const price = c[i];
    let gateOk = true;
    if (opt.erGate) gateOk = kauf._er[i] > opt.erGate && price > kauf._k[i];
    const BUY = opt.buyAt ?? 0.55, SELL = opt.sellAt ?? 0.45;
    if (vote < BUY) armed = true;
    const fOk = !filt || filt[i] === 1;
    if (opt.rec) { opt.rec.push([i, vote, gateOk ? 1 : 0, fOk ? 1 : 0]); continue; } // yalnızca kayıt: işlemi sltp.mjs / partial.mjs yapar
    const frac = vol ? Math.min(1, opt.volTarget / Math.max(1e-9, vol[i] || Infinity)) : 1;
    if (qty === 0 && vote >= BUY && armed && gateOk && fOk) { const inv = cash * frac; entryCost = inv; qty = (inv * (1 - FEE)) / price; cash -= inv; trades++; entry = price; }
    else if (qty > 0 && (vote <= SELL || (opt.gateExit && !gateOk) || (opt.filtExit && !fOk) || (xf && xf[i] === 0) || (opt.exitKama && price < kauf._k[i]) || (sw && d.H[i] >= sw.H[i - 1] * 0.99 && price < sw.H[i - 1]))) { const got = qty * price * (1 - FEE); cash += got; qty = 0; if (got > entryCost) wins++; }
    else if (qty > 0 && opt.volRebal) {
      // oynaklık değiştikçe pozisyonu hedefe çek (yalnızca fark %25'i aşınca: komisyonu sınırlar)
      const e0 = cash + qty * price, tgt = frac * e0, cur = qty * price;
      if (Math.abs(tgt - cur) > 0.25 * e0) { if (tgt > cur) { const inv = Math.min(cash, tgt - cur); qty += (inv * (1 - FEE)) / price; cash -= inv; entryCost += inv; } else { const sq = (cur - tgt) / price; cash += sq * price * (1 - FEE); entryCost *= (qty - sq) / qty; qty -= sq; } }
    }
    eq = cash + qty * price; peak = Math.max(peak, eq); dd = Math.min(dd, eq / peak - 1); expo += (qty * price) / eq; nT++;
    if (i === mid - 1) eqMid = eq;
  }
  let bdd = 0, bpk = 0; for (let j = a - 1; j < n; j++) { bpk = Math.max(bpk, c[j]); bdd = Math.min(bdd, c[j] / bpk - 1); }
  return { ret: eq - 1, is: eqMid - 1, oos: eq / eqMid - 1, dd, trades, win: trades ? wins / trades : 0, acc: tot ? hits / tot : 0, expo: nT ? expo / nT : 0, bh: c[n - 1] / c[a - 1] - 1, bhdd: bdd };
}

const BASE7 = { temp: 25, lr: 0.05, cash: true, kaufman: true, mlFeat: true, costLabel: true, timeDecay: true, erGate: 0.3, gateExit: true };
const G = { temp: 25, lr: 0.05, cash: true, kaufman: true, mlFeat: true, costLabel: true, timeDecay: true, gateExit: true };
const PB = process.env.PROF === 'daily' ? { temp: 25, lr: 0.05, cash: true, kaufman: true } : { ...G, erGate: 0.4, ...(process.env.SET === 'beat' ? { filt: (d) => htfFilter(d, 1440, 'sma50') } : {}) };
const fx1 = (d) => [['fib618', fibPos(d, { N: 100, lvl: 0.618, exit: 'fail' })]];
const fx2 = (d) => [['fib382', fibPos(d, { N: 100, lvl: 0.382, exit: 'fail' })], ['fib618', fibPos(d, { N: 100, lvl: 0.618, exit: 'fail' })]];
const sma200x = (d) => { const s2 = sma(d.C, Math.round(200 * 1440 / d.min)); return [['sma200', Uint8Array.from(d.C, (c, i) => (isNaN(s2[i]) ? 1 : c > s2[i] ? 1 : 0))]]; };
// Dipten dönüş uzmanı: RSI14 30'un altından yukarı dönünce pozisyona gir; RSI>70 ya da 30 mum sonra çık
const dipPos = (d, N = 30) => { const r = rsi(d.C, 14), p = new Uint8Array(d.C.length); let k = -1; for (let i = 1; i < d.C.length; i++) { if (k < 0 && r[i - 1] < 30 && r[i] >= 30) k = 0; else if (k >= 0) { k++; if (r[i] > 70 || k >= N) k = -1; } p[i] = k >= 0 ? 1 : 0; } return p; };
// Hacim uzmanı: OBV kendi 50 günlük ortalamasının ve fiyat SMA50'nin üstündeyken pozisyonda
const obvPos = (d) => { const n = d.C.length, o = new Float64Array(n); for (let i = 1; i < n; i++) o[i] = o[i - 1] + (d.C[i] > d.C[i - 1] ? d.V[i] : d.C[i] < d.C[i - 1] ? -d.V[i] : 0); const o50 = sma(o, 50), s50 = sma(d.C, 50); return Uint8Array.from(d.C, (c, i) => (o[i] > o50[i] && c > s50[i] ? 1 : 0)); };
// Chaikin para akışı uzmanı: CMF20 > +0,05 al, < −0,05 sat
const cmfPos = (d) => { const n = d.C.length, mf = new Float64Array(n); for (let i = 0; i < n; i++) mf[i] = d.H[i] > d.L[i] ? (((d.C[i] - d.L[i]) - (d.H[i] - d.C[i])) / (d.H[i] - d.L[i])) * d.V[i] : 0; const a = sma(mf, 20), v = sma(d.V, 20); return stateful(n, (i) => { const x = a[i] / (v[i] || 1); return x > 0.05 ? 1 : x < -0.05 ? 0 : -1; }); };
const PD = { ...PB, cash: false, hold: true, buyAt: 0.5, sellAt: 0.2 }; // sayfadaki günlük profil
// Kripto sayfa profili (8 saat, Kaufman kapısı + günlük SMA50 onayı) ve piyasa göstergeleri
const PC = { ...G, erGate: 0.4 };
const d50 = (d) => htfFilter(d, 1440, 'sma50');
const IS_BTC = /btc/i.test(process.env.DATA || '');
const dom = (d, k = 'sma50') => mktFilter(d, IS_BTC ? 'domUp' : 'domDown', k); // alt için dominans düşüşü, BTC için yükselişi
// Supertrend (yalnızca kapanmış mumlar; yön 1 = yukarı)
const stPos = (d, per = 10, m = 3) => Uint8Array.from(supertrend(d.H, d.L, d.C, per, m), (x) => (x > 0 ? 1 : 0));
const NX = (w) => (d) => newExperts(d, w);
const VARIANTS = (process.env.SET === 'newx') ? (process.env.PROF === 'daily' ? [
  ['Sayfa günlük profili', PD],
  ['+ TGS uzmanı', { ...PD, extra: NX(['tgs']) }],
  ['+ OA uzmanı', { ...PD, extra: NX(['oa']) }],
  ['+ TGS+UGİ uzmanı', { ...PD, extra: NX(['ugi']) }],
  ['+ TGS, OA, TGS+UGİ', { ...PD, extra: NX(['tgs', 'oa', 'ugi']) }],
] : [
  ['Sayfa kripto profili', { ...PC, filt: (d) => and(d50(d), stPos(d)) }],
  ['+ TGS uzmanı', { ...PC, filt: (d) => and(d50(d), stPos(d)), extra: NX(['tgs']) }],
  ['+ OA uzmanı', { ...PC, filt: (d) => and(d50(d), stPos(d)), extra: NX(['oa']) }],
  ['+ TGS+UGİ uzmanı', { ...PC, filt: (d) => and(d50(d), stPos(d)), extra: NX(['ugi']) }],
  ['+ TGS, OA, TGS+UGİ', { ...PC, filt: (d) => and(d50(d), stPos(d)), extra: NX(['tgs', 'oa', 'ugi']) }],
]) : (process.env.SET === 'risk') ? (process.env.PROF === 'daily' ? [
  ['R1 Temkinli (sayfa: al %50, sat %20)', PD],
  ['R2 al %50, sat %35', { ...PD, sellAt: 0.35 }],
  ['R2b al %45, sat %40', { ...PD, buyAt: 0.45, sellAt: 0.4 }],
  ['R3 al %50, sat %50', { ...PD, sellAt: 0.5 }],
  ['R3b Al-tut uzmanı yok, Nakit var, %50/%50', { ...PB, buyAt: 0.5, sellAt: 0.5 }],
  ['R3c Al-tut yok, %55/%45', { ...PB }],
] : [
  ['R1 Temkinli (sayfa: kapı + SMA50 + ST)', { ...PC, filt: (d) => and(d50(d), stPos(d)) }],
  ['R2 kapı + SMA50 (ST yok)', { ...PC, filt: d50 }],
  ['R2b kapı ER>0,3, filtresiz', { ...G, erGate: 0.3 }],
  ['R2c kapı ER>0,4, filtresiz', PC],
  ['R2d kapı ER>0,3 yalnız giriş, filtresiz', { ...G, erGate: 0.3, gateExit: false }],
  ['R3 kapısız, filtresiz %55/%45', { ...G, gateExit: false }],
  ['R3b kapısız, filtresiz %50/%50', { ...G, gateExit: false, buyAt: 0.5, sellAt: 0.5 }],
  ['R3c ST çıkışı, kapısız', { ...G, gateExit: false, filt: stPos, exitF: stPos }],
]) : (process.env.SET === 'st') ? (process.env.PROF === 'daily' ? [
  ['Sayfa günlük profili', PD],
  ['+ Supertrend(10,3) uzmanı', { ...PD, extra: (d) => [['st', stPos(d)]] }],
  ['+ Supertrend(20,3) uzmanı', { ...PD, extra: (d) => [['st', stPos(d, 20, 3)]] }],
  ['+ Supertrend(10,3) çıkışı', { ...PD, exitF: (d) => stPos(d) }],
  ['+ Supertrend(20,4) çıkışı', { ...PD, exitF: (d) => stPos(d, 20, 4) }],
] : [
  ['Sayfa kripto profili', { ...PC, filt: d50 }],
  ['+ Supertrend(10,3) uzmanı', { ...PC, filt: d50, extra: (d) => [['st', stPos(d)]] }],
  ['+ Supertrend(10,3) giriş filtresi', { ...PC, filt: (d) => and(d50(d), stPos(d)) }],
  ['+ Supertrend(10,3) çıkışı', { ...PC, filt: d50, exitF: (d) => stPos(d) }],
  ['+ ST(10,3) uzmanı + çıkışı', { ...PC, filt: d50, extra: (d) => [['st', stPos(d)]], exitF: (d) => stPos(d) }],
  ['+ ST(10,3) uzmanı, Kaufman kapısı yerine ST kapısı', { ...G, filt: (d) => and(d50(d), stPos(d)), extra: (d) => [['st', stPos(d)]] }],
  ['Yalnızca ST kapısı (Kaufman kapısı yok)', { ...G, filt: (d) => and(d50(d), stPos(d)) }],
]) : (process.env.SET === 'dom') ? [
  ['Sayfa kripto profili', { ...PC, filt: d50 }],
  ['+ Altcoin piyasası yükselişte (giriş)', { ...PC, filt: (d) => and(d50(d), mktFilter(d, 'alt')) }],
  ['+ Dominans uygun (giriş)', { ...PC, filt: (d) => and(d50(d), dom(d)) }],
  ['+ Dominans düşüyor (giriş, BTC dahil)', { ...PC, filt: (d) => and(d50(d), mktFilter(d, 'domDown')) }],
  ['+ Altcoin piyasası + dominans (giriş)', { ...PC, filt: (d) => and(d50(d), mktFilter(d, 'alt'), dom(d)) }],
  ['+ Dominans ters dönünce sat (çıkış)', { ...PC, filt: d50, exitF: (d) => dom(d) }],
  ['+ Altcoin piyasası düşüşe geçince sat (çıkış)', { ...PC, filt: d50, exitF: (d) => mktFilter(d, 'alt') }],
  ['+ Alt piyasası giriş + çıkış', { ...PC, filt: (d) => and(d50(d), mktFilter(d, 'alt')), exitF: (d) => mktFilter(d, 'alt') }],
  ['+ Dominans (KAMA, giriş)', { ...PC, filt: (d) => and(d50(d), dom(d, 'kama')) }],
] : (process.env.SET === 'dipvol') ? [
  ['Sayfa günlük profili', PD],
  ['+ Dipten dönüş uzmanı', { ...PD, extra: (d) => [['dip', dipPos(d)]] }],
  ['+ OBV hacim uzmanı', { ...PD, extra: (d) => [['obv', obvPos(d)]] }],
  ['+ CMF hacim uzmanı', { ...PD, extra: (d) => [['cmf', cmfPos(d)]] }],
  ['+ Dip + OBV + CMF', { ...PD, extra: (d) => [['dip', dipPos(d)], ['obv', obvPos(d)], ['cmf', cmfPos(d)]] }],
] : (process.env.SET === 'beat') ? [
  ['Temel profil (sayfa)', PB],
  ['A + Al-tut uzmanı', { ...PB, hold: true }],
  ['B Varsayılan yatırımda: al %50, sat %30', { ...PB, buyAt: 0.5, sellAt: 0.3 }],
  ['B2 Varsayılan yatırımda: al %50, sat %20', { ...PB, buyAt: 0.5, sellAt: 0.2 }],
  ['A+B Al-tut uzmanı + al %50, sat %30', { ...PB, hold: true, buyAt: 0.5, sellAt: 0.3 }],
  ['A+B2 Al-tut uzmanı + al %50, sat %20', { ...PB, hold: true, buyAt: 0.5, sellAt: 0.2 }],
  ['A+B2 Nakitsiz', { ...PB, cash: false, hold: true, buyAt: 0.5, sellAt: 0.2 }],
  ['X1 A+B2 Nakitsiz + SMA200 trend uzmanı', { ...PB, cash: false, hold: true, buyAt: 0.5, sellAt: 0.2, extra: sma200x }],
  ['X2 Al-tut + SMA200 uzmanı, al %50 sat %30, nakitsiz', { ...PB, cash: false, hold: true, buyAt: 0.5, sellAt: 0.3, extra: sma200x }],
  ['X3 A+B2 + SMA200 uzmanı (Nakit var)', { ...PB, hold: true, buyAt: 0.5, sellAt: 0.2, extra: sma200x }],
] : (process.env.SET === 'ideas') ? [
  ['Temel profil', PB],
  ['1a Oynaklık hedefi %60', { ...PB, volTarget: 0.6 }],
  ['1b Oynaklık hedefi %80', { ...PB, volTarget: 0.8 }],
  ['1c Oynaklık %60 + yeniden dengeleme', { ...PB, volTarget: 0.6, volRebal: true }],
  ['1d Oynaklık hedefi %20 (hisse)', { ...PB, volTarget: 0.2 }],
  ['2a BTC > KAMA (giriş)', { ...PB, filt: (d) => btcFilter(d, 'kama') }],
  ['2b BTC > KAMA (giriş+çıkış)', { ...PB, filt: (d) => btcFilter(d, 'kama'), filtExit: true }],
  ['2c BTC > SMA50 (giriş)', { ...PB, filt: (d) => btcFilter(d, 'sma50') }],
  ['3a Günlük > KAMA (giriş)', { ...PB, filt: (d) => htfFilter(d, 1440, 'kama') }],
  ['3b Günlük > KAMA (giriş+çıkış)', { ...PB, filt: (d) => htfFilter(d, 1440, 'kama'), filtExit: true }],
  ['3c Günlük > SMA50 (giriş)', { ...PB, filt: (d) => htfFilter(d, 1440, 'sma50') }],
  ['3d Haftalık > KAMA (giriş)', { ...PB, filt: (d) => htfFilter(d, 10080, 'kama') }],
] : (process.env.SET === 'fib') ? [
  ['Temel profil', PB],
  ['+ Fib uzmanı (0,618)', { ...PB, extra: fx1 }],
  ['+ 2 Fib uzmanı (0,382 ve 0,618)', { ...PB, extra: fx2 }],
  ['+ Fib ML özellikleri', { ...PB, mlFeat: true, featX: (d) => fibFeat(d, 100) }],
  ['+ 2 Fib uzmanı + ML özellikleri', { ...PB, mlFeat: true, extra: fx2, featX: (d) => fibFeat(d, 100) }],
  ['+ direnci aşamazsa sat', { ...PB, fibExit: 100 }],
  ['+ 2 uzman + direnç çıkışı', { ...PB, extra: fx2, fibExit: 100 }],
] : (process.env.SET === 'y3') ? [
  ['V0 eski sayfa', { temp: 25, lr: 0.05 }],
  ['V2 kapısız (günlük profil)', { temp: 25, lr: 0.05, cash: true, kaufman: true }],
  ['V5 kapısız + ML Kaufman', { ...G, gateExit: false }],
  ['V7 ER>0,4 (kripto profili)', { ...G, erGate: 0.4 }],
  ['V7 ER>0,3', { ...G, erGate: 0.3 }],
  ['V7 ER>0,2', { ...G, erGate: 0.2 }],
  ['V7 ER>0,4 yalnız giriş', { ...G, erGate: 0.4, gateExit: false }],
  ['V7 yalnız fiyat>KAMA', { ...G, erGate: 1e-9 }],
  ['V8 ER>0,4 giriş, KAMA altı çıkış', { ...G, erGate: 0.4, gateExit: false, exitKama: true }],
  ['V8 ER>0,3 giriş, KAMA altı çıkış', { ...G, erGate: 0.3, gateExit: false, exitKama: true }],
  ['V8 ER>0,5 giriş, KAMA altı çıkış', { ...G, erGate: 0.5, gateExit: false, exitKama: true }],
  ['V7 ER>0,5', { ...G, erGate: 0.5 }],
] : (process.env.SET === 'daily') ? [
  ['V0 mevcut sayfa', { temp: 25, lr: 0.05 }],
  ['V2 + Nakit + Kaufman uzmanları', { temp: 25, lr: 0.05, cash: true, kaufman: true }],
  ['V4 + ML özellikleri + maliyet etiketi', { temp: 25, lr: 0.05, cash: true, kaufman: true, mlFeat: true, costLabel: true }],
  ['V4 Nakitsiz', { temp: 25, lr: 0.05, kaufman: true, mlFeat: true, costLabel: true }],
  ['V4 + kapı ER>0,2 (çıkış dahil)', { temp: 25, lr: 0.05, cash: true, kaufman: true, mlFeat: true, costLabel: true, erGate: 0.2, gateExit: true }],
  ['V7 kapı ER>0,4', { ...BASE7, erGate: 0.4 }],
] : (process.env.SET === 'robust') ? [
  ['V0 mevcut sayfa', { temp: 25, lr: 0.05 }],
  ['V7 tüm iyileştirmeler', BASE7],
  ['V8 = V7 − zaman tutarlı hafıza', { ...BASE7, timeDecay: false }],
  ['V8 kapı ER>0,2', { ...BASE7, timeDecay: false, erGate: 0.2 }],
  ['V8 kapı ER>0,4', { ...BASE7, timeDecay: false, erGate: 0.4 }],
  ['V7 kapı ER>0,2', { ...BASE7, erGate: 0.2 }],
  ['V7 kapı ER>0,4', { ...BASE7, erGate: 0.4 }],
] : [
  ['V0 mevcut sayfa', { temp: 25, lr: 0.05 }],
  ['V1 + Nakit uzmanı', { temp: 25, lr: 0.05, cash: true }],
  ['V2 + Kaufman uzmanları (KAMA filtre, EMA+ER)', { temp: 25, lr: 0.05, cash: true, kaufman: true }],
  ['V3 + ML\'ye ER/KAMA özellikleri', { temp: 25, lr: 0.05, cash: true, kaufman: true, mlFeat: true }],
  ['V4 + maliyet duyarlı etiket', { temp: 25, lr: 0.05, cash: true, kaufman: true, mlFeat: true, costLabel: true }],
  ['V5 + zaman tutarlı hafıza', { temp: 25, lr: 0.05, cash: true, kaufman: true, mlFeat: true, costLabel: true, timeDecay: true }],
  ['V6 + Kaufman rejim kapısı (ER>0,3 ve fiyat>KAMA)', { temp: 25, lr: 0.05, cash: true, kaufman: true, mlFeat: true, costLabel: true, timeDecay: true, erGate: 0.3, gateExit: false }],
  ['V7 V6 + kapı çıkışı da yönetir', { temp: 25, lr: 0.05, cash: true, kaufman: true, mlFeat: true, costLabel: true, timeDecay: true, erGate: 0.3, gateExit: true }],
];
export { runLearner, pageExperts, kaufmanExperts };
export const PROFILE_OPT = { crypto: { ...G, erGate: 0.4, filt: (d) => htfFilter(d, 1440, 'sma50') }, daily: { temp: 25, lr: 0.05, cash: true, kaufman: true } };
const isMain = process.argv[1] && import.meta.url.endsWith(process.argv[1].replace(/\\/g, '/').split('/').pop());
const TFS = isMain ? (process.env.TFS || '15,60,240,480,720,1440').split(',').map(Number) : [];
const tfName = (m) => (m < 60 ? `${m} dk` : m < 1440 ? `${m / 60} saat` : '1 gün');
const p = (x) => (x * 100).toFixed(1).padStart(7) + '%';
const out = [];
for (const m of TFS) {
  const d = resample(m);
  const a = idxAt(d.T, TEST_START);
  console.log(`\n=== ${tfName(m)} (al-tut ${p(d.C[d.C.length - 1] / d.C[a - 1] - 1)}) ===`);
  for (const [name, opt] of VARIANTS) {
    const r = runLearner(d, opt);
    out.push({ tf: m, name, ...r });
    console.log(name.padEnd(50), 'yıl', p(r.ret), 'IS', p(r.is), 'OOS', p(r.oos), 'DD', p(r.dd), 'işlem', String(r.trades).padStart(4), 'kazanan', (r.win * 100).toFixed(0).padStart(3) + '%', 'ML yön isabeti', (r.acc * 100).toFixed(1) + '%');
  }
}
import { writeFileSync } from 'node:fs';
if (isMain) writeFileSync(new URL('./' + (process.env.OUT || 'learn_results.json'), import.meta.url), JSON.stringify(out));
