/* Varlığa özel sinyaller (analysis/xrp/signals.mjs ile birebir aynı hesap; RAPOR bölüm 17).
 * Her sinyal, tüm geçmiş veride en kazançlı 5 ayarın pozisyon ortalamasıdır. Ayar başına:
 *   L: uzun ufuk trend skoru (rejim), S: kısa ufuk trend skoru (zamanlama);
 *   skor = ortalama[ ln(C_t / C_{t−h}) / (σ·√h) ], ±2 kırpılıp /2  (σ: 20 günlük üssel oynaklık)
 *   rejim↑ & zamanlama↑ → 1 · rejim↑ & zamanlama↓ → x · rejim↓ & zamanlama↑ → y · ikisi ↓ → 0
 *   dip: rejim↑ iken S < −dip → 1 · risk: min(1, σ_ref / σ) (σ_ref: son 2 yılın ortanca oynaklığı)
 * ETH ve XRP için bölüm 17.1'deki öneri: pozisyonun yarısı sinyal, yarısı "BTC > SMA50".
 * Tüm hesaplar nedenseldir: i. değer yalnızca 0..i kapanışlarına bağlıdır. Yalnızca günlük mumlar. */
(function (root) {
  'use strict';
  // [uzun ufuklar | null, kısa ufuklar, a, b, x (geri çekilme payı), y (ralli payı), dip, risk]
  const DEFS = {
    'BIMAS.IS': {
      name: 'BIMAS_Signal',
      oos: 'yıllık +%31,4 (al-tut +%31,8), en büyük düşüş −%33,5 · 2011–2026',
      rule: 'Hep yatırımda kalır: 20 yıllık veride hiçbir zamanlama kuralı al-tutu geçemedi.',
      cfg: [[null, [5, 10, 20], 0, -0.1, 1, 0, 0, 0], [null, [5, 10, 20], 0, 0, 1, 0, 0, 0], [null, [5, 10, 20], 0, 0.1, 1, 0, 0, 0], [null, [10, 20, 40], 0, -0.1, 1, 0, 0, 0], [null, [10, 20, 40], 0, 0, 1, 0, 0, 0]],
    },
    'ASELS.IS': {
      name: 'ASELS_Signal',
      oos: 'yıllık +%43,2 (al-tut +%50,9), en büyük düşüş −%46 (al-tut −%63) · 2011–2026',
      rule: 'Uzun (40–160 gün) ya da kısa (5–20 gün) trendden biri yukarıysa yatırımda; ikisi birden aşağı dönünce nakit.',
      cfg: [[[40, 80, 160], [5, 10, 20], 0, -0.1, 1, 1, 0, 0], [[40, 80, 160], [5, 10, 20], 0, 0.1, 1, 1, 0, 0], [[40, 80, 160], [5, 10, 20], -0.1, -0.1, 1, 1, 0, 0], [[40, 80, 160], [5, 10, 20], 0, -0.1, 1, 0.5, 0, 0], [[120, 250], [5, 10, 20], 0, 0.1, 1, 1, 0, 0]],
    },
    BTCUSDT: {
      name: 'BTC_Signal',
      oos: 'yıllık +%34,1 (al-tut +%30,0), en büyük düşüş −%55 (al-tut −%77) · 2020–2026',
      rule: 'Kısa trend (10–40 gün) yukarıysa yatırımda; uzun trend (80–320 gün) yukarıyken sert geri çekilmede dipten alır; diğer durumlarda nakit.',
      cfg: [[[80, 160, 320], [10, 20, 40], 0, 0.1, 0, 1, 0.7, 0], [[80, 160, 320], [10, 20, 40], 0.1, 0.1, 0, 1, 0.7, 0], [[120, 250], [10, 20, 40], 0, 0.1, 0, 1, 0.7, 0], [[40, 80, 160], [10, 20, 40], -0.1, 0.1, 0, 1, 0.7, 0], [[80, 160, 320], [10, 20, 40], -0.1, 0.1, 0, 1, 0.7, 0]],
    },
    ETHUSDT: {
      name: 'ETH_Signal',
      btc: true,
      oos: 'BTC trendiyle yıllık +%63,5 (tek başına +%36,9, al-tut +%41,1), en büyük düşüş −%61 (al-tut −%79) · 2020–2026',
      rule: 'Kısa trend (10–40 gün) yukarıysa yatırımda, uzun trend yukarıyken geri çekilmede dipten alır. Pozisyonun yarısını bu sinyal, yarısını BTC\'nin 50 günlük ortalamanın üstünde olup olmadığı yönetir.',
      cfg: [[[80, 160, 320], [10, 20, 40], -0.1, 0.1, 0, 1, 0.4, 0], [[80, 160, 320], [10, 20, 40], -0.1, 0.1, 0, 0.5, 0.4, 0], [[120, 250], [10, 20, 40], 0.1, 0.1, 0, 1, 0.4, 0], [[40, 80, 160], [10, 20, 40], 0, 0.1, 0, 1, 0.4, 0], [[40, 80, 160], [10, 20, 40], 0, 0.1, 0, 0.5, 0.4, 0]],
    },
    XRPUSDT: {
      name: 'XRP_Signal',
      btc: true,
      oos: 'BTC trendiyle yıllık +%37,3 (tek başına +%16,6, al-tut +%21,6), en büyük düşüş −%58 (al-tut −%83) · 2021–2026',
      rule: 'Kısa trend (5–20 gün) yukarıysa yatırımda, uzun trend (120–250 gün) yukarıyken geri çekilmede dipten alır. Pozisyonun yarısını bu sinyal, yarısını BTC\'nin 50 günlük ortalamanın üstünde olup olmadığı yönetir.',
      cfg: [[[120, 250], [5, 10, 20], -0.1, 0.1, 0, 1, 0.4, 0], [[120, 250], [5, 10, 20], 0, 0.1, 0, 1, 0.4, 0], [[80, 160, 320], [5, 10, 20], 0.1, 0.1, 0, 1, 0.4, 0], [[120, 250], [5, 10, 20], 0.1, 0.1, 0, 1, 0.4, 0], [[120, 250], [5, 10, 20], 0, 0.1, 0, 1, 0.4, 1]],
    },
  };
  const VOLN = 20, REFN = 504, HYST = 0.05, BAND = 0.25;
  // Isınma: en uzun ufuk (320) + oynaklık; bundan önce pozisyon 0
  const WARM = 330;

  function vol(lc) {
    const n = lc.length, sig = new Float64Array(n).fill(NaN), lam = 1 - 2 / (VOLN + 1);
    let v = NaN;
    for (let i = 1; i < n; i++) { const r = lc[i] - lc[i - 1]; v = isNaN(v) ? r * r + 1e-8 : lam * v + (1 - lam) * r * r; if (i >= VOLN) sig[i] = Math.sqrt(v); }
    return sig;
  }
  function score(lc, sig, H) {
    const n = lc.length, s = new Float64Array(n).fill(NaN), maxH = Math.max(...H);
    for (let i = maxH; i < n; i++) {
      if (isNaN(sig[i])) continue;
      let a = 0;
      for (const h of H) { const z = (lc[i] - lc[i - h]) / (sig[i] * Math.sqrt(h)); a += Math.max(-2, Math.min(2, z)) / 2; }
      s[i] = a / H.length;
    }
    return s;
  }
  function refVol(sig) {
    const n = sig.length, ref = new Float64Array(n).fill(NaN);
    for (let i = REFN; i < n; i += 5) {
      const w = Array.from(sig.subarray(i - REFN, i)).filter((x) => !isNaN(x)).sort((a, b) => a - b);
      const m = w[w.length >> 1];
      for (let k = i; k < Math.min(n, i + 5); k++) ref[k] = m;
    }
    return ref;
  }
  function onePos(lc, sig, cache, c) {
    const [lh, sh, a, b, x, y, dip, risk] = c;
    const key = (H) => H.join(',');
    const L = lh ? (cache[key(lh)] ||= score(lc, sig, lh)) : null;
    const S = (cache[key(sh)] ||= score(lc, sig, sh));
    const ref = risk ? (cache.ref ||= refVol(sig)) : null;
    const n = lc.length, pos = new Float64Array(n);
    let cur = 0, lu = 1, su = 0;
    for (let i = 0; i < n; i++) {
      if ((L && isNaN(L[i])) || isNaN(S[i])) { pos[i] = 0; continue; }
      if (L) { if (L[i] > a + HYST) lu = 1; else if (L[i] < a - HYST) lu = 0; }
      if (S[i] > b + HYST) su = 1; else if (S[i] < b - HYST) su = 0;
      let tr = lu ? (su ? 1 : x) : (su ? y : 0);
      if (lu && dip && S[i] < -dip) tr = 1;
      const rk = risk ? (isNaN(ref[i]) ? 1 : Math.min(1, ref[i] / sig[i])) : 1;
      const tgt = tr * rk;
      if (tgt === 0 || Math.abs(tgt - cur) >= BAND || (tgt === 1 && cur < 1 && 1 - cur >= BAND / 2)) cur = tgt;
      pos[i] = cur;
    }
    return { pos, L, S };
  }
  /**
   * closes: günlük kapanışlar. btcUp: (isteğe bağlı) aynı günlere hizalanmış 0/1 "BTC > SMA50" dizisi.
   * Döner: { target: Float64Array (0..1), parts: { own, regimeUp, shortScore } }
   */
  function compute(sym, closes, btcUp) {
    const def = DEFS[sym];
    const lc = closes.map(Math.log), sig = vol(lc), cache = {};
    const n = closes.length, own = new Float64Array(n);
    let firstL = null, firstS = null;
    for (const c of def.cfg) {
      const r = onePos(lc, sig, cache, c);
      for (let i = 0; i < n; i++) own[i] += r.pos[i] / def.cfg.length;
      if (!firstS) { firstL = r.L; firstS = r.S; }
    }
    const target = def.btc && btcUp ? Float64Array.from(own, (s, i) => 0.5 * s + 0.5 * (btcUp[i] || 0)) : own;
    return { target, own, L: firstL, S: firstS };
  }
  // BTC kapanışlarından "BTC > SMA50" dizisini, hedef zaman damgalarına hizalı üretir (o gün ya da önce kapanmış son değer)
  function btcTrend(times, btcRows) {
    const c = btcRows.map((p) => p[1]), up = new Uint8Array(c.length);
    let s = 0;
    for (let i = 0; i < c.length; i++) { s += c[i]; if (i >= 50) s -= c[i - 50]; if (i >= 49) up[i] = c[i] > s / 50 ? 1 : 0; }
    const out = new Uint8Array(times.length);
    let j = 0;
    for (let i = 0; i < times.length; i++) {
      while (j + 1 < btcRows.length && btcRows[j + 1][0] <= times[i]) j++;
      out[i] = btcRows.length && btcRows[j][0] <= times[i] ? up[j] : 0;
    }
    return out;
  }
  root.PPSignals = { DEFS, WARM, compute, btcTrend, has: (sym) => !!DEFS[sym] };
})(typeof window !== 'undefined' ? window : globalThis);
