/* Piyasa Pulsu: Al-Sat Botu (sanal para ile oyun)
 *
 * Seçilen varlık için teknik göstergelere göre alım-satım yapan bir simülasyon.
 *  - Canlı mod (kripto): Binance kline akışı; her mum kapanışında karar verir,
 *    her fiyat hareketinde portföyü değerler. Kullanıcı durdurana kadar çalışır ve
 *    sayfa yenilense de kaldığı yerden devam eder.
 *  - Hızlı geri test (tüm varlıklar): geçmiş veriyi hızlandırılmış oynatır.
 * Gerçek emir gönderilmez.
 */
'use strict';
(() => {
  const PP = window.PP;
  if (!PP) {
    // app.js eski bir sürümden (önbellekten) yüklendiyse yardımcılar yoktur
    const msg = document.getElementById('botMsg');
    if (msg) {
      msg.textContent = 'Sayfanın eski bir sürümü tarayıcı önbelleğinde kalmış. Lütfen sayfayı Ctrl+F5 (Mac: Cmd+Shift+R) ile yenileyin.';
      msg.hidden = false;
    }
    console.error('Piyasa Pulsu: window.PP bulunamadı; app.js eski sürüm olabilir.');
    return;
  }
  const { h, sv, nf } = PP;
  const $ = (s) => document.querySelector(s);
  const LS_KEY = 'pp-bot-v1';
  const WARMUP = 35; // MACD(12,26,9) için gereken en az mum
  const MAX_BARS = 1000;
  const CUR_SIGN = { TRY: '₺', USD: '$', USDT: '$', EUR: '€', GBP: '£', JPY: '¥' };
  const INTERVAL_LABEL = { '1m': '1 dk', '5m': '5 dk', '15m': '15 dk', '1h': '1 saat', '1d': '1 gün' };
  const SIG = () => window.PPSignals; // varlığa özel sinyaller (assets/signals.js)

  /* ---------- Göstergeler ---------- */
  function smaArr(a, n) {
    const out = new Array(a.length).fill(null);
    let s = 0;
    for (let i = 0; i < a.length; i++) {
      s += a[i];
      if (i >= n) s -= a[i - n];
      if (i >= n - 1) out[i] = s / n;
    }
    return out;
  }
  function emaArr(a, n) {
    const out = new Array(a.length).fill(null);
    const k = 2 / (n + 1);
    let e = null;
    for (let i = n - 1; i < a.length; i++) {
      if (e === null) {
        let s = 0;
        for (let j = i - n + 1; j <= i; j++) s += a[j];
        e = s / n;
      } else e = a[i] * k + e * (1 - k);
      out[i] = e;
    }
    return out;
  }
  function rsiArr(a, n = 14) {
    const out = new Array(a.length).fill(null);
    let g = 0;
    let l = 0;
    const val = () => (l === 0 ? 100 : 100 - 100 / (1 + g / l));
    for (let i = 1; i < a.length; i++) {
      const d = a[i] - a[i - 1];
      const up = Math.max(d, 0);
      const dn = Math.max(-d, 0);
      if (i <= n) {
        g += up; l += dn;
        if (i === n) { g /= n; l /= n; out[i] = val(); }
      } else {
        g = (g * (n - 1) + up) / n;
        l = (l * (n - 1) + dn) / n;
        out[i] = val();
      }
    }
    return out;
  }
  function macdArr(a) {
    const e12 = emaArr(a, 12);
    const e26 = emaArr(a, 26);
    const m = a.map((_, i) => (e12[i] != null && e26[i] != null ? e12[i] - e26[i] : null));
    const sig = new Array(a.length).fill(null);
    const start = m.findIndex((v) => v != null);
    if (start >= 0) emaArr(m.slice(start), 9).forEach((v, i) => { sig[start + i] = v; });
    return { m, sig };
  }
  function bollArr(a, n = 20, k = 2) {
    const mid = smaArr(a, n);
    const up = [];
    const lo = [];
    for (let i = 0; i < a.length; i++) {
      if (mid[i] == null) { up.push(null); lo.push(null); continue; }
      let s = 0;
      for (let j = i - n + 1; j <= i; j++) s += (a[j] - mid[i]) ** 2;
      const sd = Math.sqrt(s / n);
      up.push(mid[i] + k * sd);
      lo.push(mid[i] - k * sd);
    }
    return { mid, up, lo };
  }
  // Kaufman Verimlilik Oranı (ER): net hareket / toplam yol. 1 = kusursuz trend, 0 = saf gürültü
  function erArr(c, n = 20) {
    const out = new Array(c.length).fill(null);
    let path = 0;
    for (let i = 1; i < c.length; i++) {
      path += Math.abs(c[i] - c[i - 1]);
      if (i > n) path -= Math.abs(c[i - n] - c[i - n - 1]);
      if (i >= n) out[i] = path > 0 ? Math.abs(c[i] - c[i - n]) / path : 0;
    }
    return out;
  }
  // Kaufman Uyarlanabilir Hareketli Ortalama (KAMA): verimli piyasada hızlı, gürültüde yavaş
  function kamaArr(c, n = 20, fast = 2, slow = 30) {
    const e = erArr(c, n);
    const out = new Array(c.length).fill(null);
    const fs = 2 / (fast + 1);
    const ss = 2 / (slow + 1);
    let k = null;
    for (let i = 0; i < c.length; i++) {
      if (e[i] == null) continue;
      if (k == null) { k = c[i]; out[i] = k; continue; }
      k += (e[i] * (fs - ss) + ss) ** 2 * (c[i] - k);
      out[i] = k;
    }
    return out;
  }
  // Kaufman'ın KAMA dönüş kuralı + gürültü filtresi: filtre = kf × σ(ΔKAMA, 20).
  // KAMA son dibinden filtreyi aşacak kadar yükselince al, son tepesinden o kadar düşünce sat.
  function kamaFilterPos(c, kf = 1) {
    const k = kamaArr(c, 20);
    const pos = new Uint8Array(c.length);
    let s = 0;
    let lo = Infinity;
    let hi = -Infinity;
    for (let i = 0; i < c.length; i++) {
      if (i >= 35 && k[i] != null && k[i - 20] != null) {
        let mu = 0;
        for (let j = i - 19; j <= i; j++) mu += k[j] - k[j - 1];
        mu /= 20;
        let v = 0;
        for (let j = i - 19; j <= i; j++) v += (k[j] - k[j - 1] - mu) ** 2;
        const f = kf * Math.sqrt(v / 20);
        lo = Math.min(lo, k[i]); hi = Math.max(hi, k[i]);
        if (s === 0 && k[i] - lo > f) { s = 1; hi = k[i]; } else if (s === 1 && hi - k[i] > f) { s = 0; lo = k[i]; }
      }
      pos[i] = s;
    }
    return pos;
  }
  // EMA 9/21 trendi + Kaufman ER filtresi: yalnızca verimli (gürültüsüz) hareketlerde gir
  function emaErPos(c, th = 0.3) {
    const a = emaArr(c, 9);
    const b = emaArr(c, 21);
    const e = erArr(c, 20);
    const pos = new Uint8Array(c.length);
    let s = 0;
    for (let i = 35; i < c.length; i++) {
      if (a[i] < b[i]) s = 0;
      else if (s === 0 && e[i] > th) s = 1;
      pos[i] = s;
    }
    return pos;
  }
  const last = (a) => a[a.length - 1];
  const prev = (a) => a[a.length - 2];

  /* ---------- Stratejiler ----------
   * Her strateji kapanış dizisini alır ve şunu döndürür:
   *   signal: 'buy' | 'sell' | null, reason: karar gerekçesi, wait: beklerkenki açıklama,
   *   chips: gösterge okumaları
   */
  const fmtV = (v) => (v == null || !isFinite(v) ? '—' : PP.fmtNum(v, S ? S.item : null));
  const STRATEGIES = {
    sma: {
      name: 'Hareketli ortalama kesişimi (9/21)',
      desc: 'Kısa ortalama (SMA 9) uzun ortalamanın (SMA 21) üstündeyse trend yukarıdır: alır. Altına inerse satar. Trend takip eder.',
      run(c) {
        const f = smaArr(c, 9);
        const s = smaArr(c, 21);
        const f1 = last(f); const s1 = last(s); const f0 = prev(f); const s0 = prev(s);
        const up = f1 > s1;
        const chips = [
          { label: 'SMA 9', value: fmtV(f1) },
          { label: 'SMA 21', value: fmtV(s1) },
          { label: 'Trend', value: up ? 'Yukarı' : 'Aşağı', tone: up ? 'up' : 'down' },
        ];
        const crossed = f0 != null && s0 != null && (f0 > s0) !== up;
        return up
          ? { signal: 'buy', chips, reason: crossed ? 'SMA 9, SMA 21\'i yukarı kesti (altın kesişim)' : 'SMA 9, SMA 21\'in üstünde: yükseliş trendi' }
          : { signal: 'sell', chips, reason: crossed ? 'SMA 9, SMA 21\'i aşağı kesti (ölüm kesişimi)' : 'SMA 9, SMA 21\'in altında: düşüş trendi' };
      },
    },
    rsi: {
      name: 'RSI aşırı alım / satım (14)',
      desc: 'RSI 30\'un altına inince (aşırı satım) alır, 70\'in üstüne çıkınca (aşırı alım) satar. Arada pozisyonu korur.',
      run(c) {
        const r = last(rsiArr(c, 14));
        const tone = r < 30 ? 'up' : r > 70 ? 'down' : null;
        const chips = [{ label: 'RSI 14', value: r == null ? '—' : nf(1).format(r), tone },
          { label: 'Bölge', value: r < 30 ? 'Aşırı satım' : r > 70 ? 'Aşırı alım' : 'Nötr', tone }];
        if (r < 30) return { signal: 'buy', chips, reason: `RSI ${nf(1).format(r)}: aşırı satım bölgesi` };
        if (r > 70) return { signal: 'sell', chips, reason: `RSI ${nf(1).format(r)}: aşırı alım bölgesi` };
        return { signal: null, chips, wait: `RSI ${r == null ? '—' : nf(1).format(r)}: nötr bölgede, 30 altı ya da 70 üstü bekleniyor` };
      },
    },
    macd: {
      name: 'MACD kesişimi (12/26/9)',
      desc: 'MACD çizgisi sinyal çizgisinin üstündeyse momentum yukarıdır: alır. Altına inince satar.',
      run(c) {
        const { m, sig } = macdArr(c);
        const m1 = last(m); const s1 = last(sig);
        const up = m1 > s1;
        const crossed = prev(m) != null && prev(sig) != null && (prev(m) > prev(sig)) !== up;
        const chips = [
          { label: 'MACD', value: fmtV(m1) },
          { label: 'Sinyal', value: fmtV(s1) },
          { label: 'Histogram', value: fmtV(m1 - s1), tone: up ? 'up' : 'down' },
        ];
        return up
          ? { signal: 'buy', chips, reason: crossed ? 'MACD sinyal çizgisini yukarı kesti' : 'MACD sinyalin üstünde: pozitif momentum' }
          : { signal: 'sell', chips, reason: crossed ? 'MACD sinyal çizgisini aşağı kesti' : 'MACD sinyalin altında: negatif momentum' };
      },
    },
    boll: {
      name: 'Bollinger bantları (20, 2σ)',
      desc: 'Fiyat alt bandın altına inince ortalamaya dönüş beklentisiyle alır, orta bandın (SMA 20) üstüne çıkınca satar.',
      run(c) {
        const { mid, up, lo } = bollArr(c);
        const p = last(c); const m = last(mid); const u = last(up); const l = last(lo);
        const pb = u > l ? (p - l) / (u - l) : 0.5;
        const chips = [
          { label: 'Alt bant', value: fmtV(l) },
          { label: 'Orta', value: fmtV(m) },
          { label: 'Üst bant', value: fmtV(u) },
          { label: '%B', value: nf(2).format(pb), tone: pb < 0 ? 'up' : pb > 1 ? 'down' : null },
        ];
        if (p < l) return { signal: 'buy', chips, reason: 'Fiyat alt Bollinger bandının altında: aşırı düşüş' };
        if (p > m) return { signal: 'sell', chips, reason: 'Fiyat orta bandın üstünde: ortalamaya dönüş gerçekleşti', soft: true };
        return { signal: null, chips, wait: 'Fiyat bantların içinde; alt bant kırılımı bekleniyor' };
      },
    },
    kama: {
      name: 'Kaufman KAMA + gürültü filtresi (20, 1σ)',
      desc: 'Kaufman\'ın uyarlanabilir ortalaması (KAMA) piyasa verimliyken hızlanır, gürültülüyken yavaşlar. KAMA son dibinden 1σ\'lık gürültü filtresini aşacak kadar yükselince alır, son tepesinden o kadar düşünce satar.',
      run(c) {
        const pos = kamaFilterPos(c);
        const k = last(kamaArr(c, 20));
        const e = last(erArr(c, 20));
        const on = last(pos) === 1;
        const changed = pos.length > 1 && pos[pos.length - 2] !== last(pos);
        const chips = [
          { label: 'KAMA 20', value: fmtV(k) },
          { label: 'Kaufman ER', value: e == null ? '—' : nf(2).format(e), tone: e > 0.4 ? 'up' : null },
          { label: 'KAMA yönü', value: on ? 'Yukarı' : 'Aşağı', tone: on ? 'up' : 'down' },
        ];
        return on
          ? { signal: 'buy', chips, reason: changed ? 'KAMA dibinden gürültü filtresini aşarak yükseldi' : 'KAMA yükseliş yönünde' }
          : { signal: 'sell', chips, reason: changed ? 'KAMA tepesinden gürültü filtresini aşarak düştü' : 'KAMA düşüş yönünde' };
      },
    },
    emaer: {
      name: 'EMA 9/21 + Kaufman ER filtresi',
      desc: 'EMA 9, EMA 21\'in üstündeyken yalnızca Kaufman Verimlilik Oranı (ER 20) 0,3\'ü aşınca, yani hareket gürültü değil gerçek bir trendse alır. EMA 9, EMA 21\'in altına inince satar.',
      run(c) {
        const pos = emaErPos(c);
        const e = last(erArr(c, 20));
        const a = last(emaArr(c, 9));
        const b = last(emaArr(c, 21));
        const chips = [
          { label: 'EMA 9', value: fmtV(a) },
          { label: 'EMA 21', value: fmtV(b) },
          { label: 'Kaufman ER', value: e == null ? '—' : nf(2).format(e), tone: e > 0.3 ? 'up' : 'down' },
        ];
        if (last(pos) === 1) return { signal: 'buy', chips, reason: `EMA trendi yukarı ve ER ${nf(2).format(e)}: verimli hareket` };
        if (a < b) return { signal: 'sell', chips, reason: 'EMA 9, EMA 21\'in altında: trend aşağı' };
        return { signal: null, chips, wait: `EMA trendi yukarı ama ER ${e == null ? '—' : nf(2).format(e)}: hareket gürültülü, girişi bekliyor` };
      },
    },
    combo: {
      name: 'Karma skor (4 gösterge oylaması)',
      desc: 'SMA trendi, MACD, RSI ve Bollinger %B birer oy verir (−1 / 0 / +1). Toplam +2 ve üstündeyse alır, −2 ve altındaysa satar.',
      run(c) {
        const f = last(smaArr(c, 9)); const s = last(smaArr(c, 21));
        const { m, sig } = macdArr(c);
        const r = last(rsiArr(c, 14));
        const { up, lo } = bollArr(c);
        const pb = last(up) > last(lo) ? (last(c) - last(lo)) / (last(up) - last(lo)) : 0.5;
        const votes = [
          ['Trend', f > s ? 1 : -1],
          ['MACD', last(m) > last(sig) ? 1 : -1],
          ['RSI', r < 35 ? 1 : r > 65 ? -1 : 0],
          ['%B', pb < 0.15 ? 1 : pb > 0.85 ? -1 : 0],
        ];
        const score = votes.reduce((a, v) => a + v[1], 0);
        const chips = votes.map(([label, v]) => ({ label, value: v > 0 ? '+1' : v < 0 ? '−1' : '0', tone: v > 0 ? 'up' : v < 0 ? 'down' : null }))
          .concat({ label: 'Skor', value: (score > 0 ? '+' : score < 0 ? '−' : '') + Math.abs(score), tone: score >= 2 ? 'up' : score <= -2 ? 'down' : null });
        const detail = votes.map(([n, v]) => `${n} ${v > 0 ? '+1' : v < 0 ? '−1' : '0'}`).join(', ');
        if (score >= 2) return { signal: 'buy', chips, reason: `Karma skor +${score} (${detail})` };
        if (score <= -2) return { signal: 'sell', chips, reason: `Karma skor −${-score} (${detail})` };
        return { signal: null, chips, wait: `Karma skor ${score}: kararsız bölge, ±2 bekleniyor` };
      },
    },
  };

  /* ---------- Oturum durumu ---------- */
  let S = null; // aktif oturum
  let ws = null;
  let replayTimer = null;
  let tickTimer = null;
  let wsRetry = 0;
  let skew = 0;

  const money = (v) => {
    if (v == null || !isFinite(v)) return '—';
    const sign = CUR_SIGN[S.cur];
    const n = nf(2).format(v);
    return sign === '₺' ? `${n} ₺` : sign ? `${v < 0 ? '−' : ''}${sign}${nf(2).format(Math.abs(v))}` : `${n} ${S.cur}`;
  };
  const qtyFmt = (q) => nf(q >= 100 ? 2 : q >= 1 ? 4 : 6).format(q);
  const pctFmt = (p) => PP.fmtPct(p);
  const value = () => S.cash + S.qty * S.lastPrice;
  const bhValue = () => S.bhQty * S.lastPrice;

  function currencyOf(it) {
    if (!it) return 'USD';
    if (it.kind === 'crypto') return 'USDT';
    return it.currency || (it.unit === '₺' ? 'TRY' : 'USD');
  }

  function save() {
    if (!S || S.mode !== 'live') return;
    try {
      const { item, ...rest } = S;
      localStorage.setItem(LS_KEY, JSON.stringify(rest));
    } catch (e) { /* kota / gizli mod */ }
  }
  function clearSaved() {
    try { localStorage.removeItem(LS_KEY); } catch (e) { /* yok say */ }
  }

  /* ---------- İşlem motoru ---------- */
  function buy(price, t, reason) {
    const fee = S.cash * S.fee;
    const qty = (S.cash - fee) / price;
    S.entryCost = S.cash;
    S.entry = price;
    S.qty = qty;
    S.cash = 0;
    S.trades.push({ t, side: 'AL', price, qty, amount: qty * price, fee, reason });
    S.markers.push({ t, v: price, side: 'buy' });
  }
  function sell(price, t, reason) {
    const gross = S.qty * price;
    const fee = gross * S.fee;
    const got = gross - fee;
    S.cash += got; // kısmi pozisyonda nakit sıfır olmayabilir
    const pnl = got - S.entryCost;
    S.trades.push({ t, side: 'SAT', price, qty: S.qty, amount: gross, fee, reason, pnl, pnlPct: (got / S.entryCost - 1) * 100 });
    S.markers.push({ t, v: price, side: 'sell' });
    if (pnl > 0) S.wins++; else S.losses++;
    S.qty = 0;
    S.entry = null;
    S.entryCost = 0;
  }
  // Kısmi pozisyon: varlık payını sermayenin `frac` oranına getirir (varlığa özel sinyaller için)
  function rebalanceTo(frac, price, t, reason) {
    const v = S.cash + S.qty * price;
    const curV = S.qty * price;
    const tgtV = frac * v;
    if (frac <= 0.001) { if (S.qty > 0) sell(price, t, reason); return; }
    if (tgtV > curV) {
      const amount = Math.min(S.cash, tgtV - curV);
      if (amount < v * 0.005) return;
      const fee = amount * S.fee;
      const qty = (amount - fee) / price;
      S.qty += qty;
      S.cash -= amount;
      S.entryCost += amount;
      S.entry = S.entryCost / S.qty; // komisyon dahil ortalama maliyet (zarar durdur / kâr al buna göre)
      S.trades.push({ t, side: 'AL', price, qty, amount: qty * price, fee, reason });
      S.markers.push({ t, v: price, side: 'buy' });
    } else {
      const q = Math.min(S.qty, (curV - tgtV) / price);
      if (q * price < v * 0.005) return;
      const gross = q * price;
      const fee = gross * S.fee;
      const got = gross - fee;
      const cost = (S.entryCost * q) / S.qty;
      S.cash += got;
      S.entryCost -= cost;
      S.qty -= q;
      const pnl = got - cost;
      S.trades.push({ t, side: 'SAT', price, qty: q, amount: gross, fee, reason, pnl, pnlPct: (got / cost - 1) * 100 });
      S.markers.push({ t, v: price, side: 'sell' });
      if (pnl > 0) S.wins++; else S.losses++;
    }
  }

  // Zarar durdur / kâr al: her fiyat güncellemesinde
  function riskCheck(price, t) {
    if (S.qty <= 0 || !S.entry) return false;
    if (S.sl > 0 && price <= S.entry * (1 - S.sl)) {
      sell(price, t, `Zarar durdur tetiklendi (−%${nf(1).format(S.sl * 100)})`);
      S.armed = false;
      return true;
    }
    if (S.tp > 0 && price >= S.entry * (1 + S.tp)) {
      sell(price, t, `Kâr al tetiklendi (+%${nf(1).format(S.tp * 100)})`);
      S.armed = false;
      return true;
    }
    return false;
  }

  // Strateji kararı; fiyat = işlem fiyatı
  function decide(price, t) {
    if (S.strategy === 'signal') { decideSignal(price, t); return; }
    if (S.closes.length < WARMUP) return;
    const res = STRATEGIES[S.strategy].run(S.closes);
    S.analysis = { chips: res.chips, text: '', tone: null, t };
    if (res.signal !== 'buy') S.armed = true; // risk çıkışından sonra yeni giriş için sinyalin sıfırlanması gerekir
    if (res.signal === 'buy' && S.qty === 0) {
      if (S.armed) {
        buy(price, t, res.reason);
        S.analysis.text = `ALDI: ${res.reason}`;
        S.analysis.tone = 'up';
      } else {
        S.analysis.text = 'Risk çıkışı sonrası yeni giriş için sinyalin sıfırlanması bekleniyor';
      }
    } else if (res.signal === 'sell' && S.qty > 0) {
      sell(price, t, res.reason);
      S.analysis.text = `SATTI: ${res.reason}`;
      S.analysis.tone = 'down';
    } else if (res.signal === 'buy') {
      S.analysis.text = `Pozisyonda kalıyor: ${res.reason}`;
    } else if (res.signal === 'sell') {
      S.analysis.text = `Nakitte bekliyor: ${res.reason}`;
    } else {
      S.analysis.text = res.wait || 'Sinyal bekleniyor';
    }
  }

  // Varlığa özel sinyal: hedef pozisyon oranı (0..1). Geri testte bir kez, tüm veri üzerinde nedensel hesaplanır;
  // canlıda her günlük kapanışta kapanmış mumlardan yeniden hesaplanır.
  let btcDaily = null;
  let btcFetchedAt = 0;
  async function refreshBtc() {
    if (btcDaily && Date.now() - btcFetchedAt < 30 * 60e3) return;
    btcDaily = (await klinesRange('BTCUSDT', '1d', Date.now() - 200 * 864e5)).filter((k) => k[2] < Date.now());
    btcFetchedAt = Date.now();
  }
  function decideSignal(price, t) {
    const def = SIG().DEFS[S.symbol];
    let sig, i;
    if (S.sig) { sig = S.sig; i = S.idx - 1; }
    else {
      if (S.closes.length < SIG().WARM) { S.analysis = { chips: [], text: 'Sinyal için en az 330 günlük kapanış gerekiyor', tone: null, t }; return; }
      sig = SIG().compute(S.symbol, S.closes, def.btc && btcDaily ? SIG().btcTrend(S.times, btcDaily) : null);
      i = S.closes.length - 1;
    }
    const target = Math.round(sig.target[i] * 100) / 100;
    const own = sig.own[i];
    const btcPart = def.btc ? (target - 0.5 * own) * 2 : null;
    const curFrac = (S.qty * price) / (S.cash + S.qty * price);
    const fmtS = (x) => (x == null || isNaN(x) ? '—' : nf(2).format(x));
    const chips = [
      { label: 'Hedef pozisyon', value: `%${nf(0).format(target * 100)}`, tone: target > 0 ? 'up' : null },
      { label: 'Uzun trend skoru', value: fmtS(sig.L && sig.L[i]), tone: sig.L && sig.L[i] > 0 ? 'up' : sig.L ? 'down' : null },
      { label: 'Kısa trend skoru', value: fmtS(sig.S[i]), tone: sig.S[i] > 0 ? 'up' : 'down' },
    ].concat(def.btc ? [{ label: 'BTC > SMA50', value: btcPart > 0.5 ? 'Evet' : 'Hayır', tone: btcPart > 0.5 ? 'up' : 'down' }] : [])
      .concat([{ label: 'Şu anki pozisyon', value: `%${nf(0).format(curFrac * 100)}` }]);
    S.analysis = { chips, text: '', tone: null, t };
    const why = `${def.name}: hedef pozisyon %${nf(0).format(target * 100)} (kendi sinyali %${nf(0).format(own * 100)}${def.btc ? `, BTC trendi ${btcPart > 0.5 ? 'yukarı' : 'aşağı'}` : ''})`;
    if (S.sigLast == null) S.sigLast = 0;
    if (!S.armed) { // zarar durdur / kâr al sonrası: hedef değişene kadar yeniden girmez
      if (Math.abs(target - S.sigLast) >= 0.01) S.armed = true;
      else { S.sigLast = target; S.analysis.text = 'Risk çıkışı sonrası sinyalin değişmesi bekleniyor'; return; }
    }
    if (Math.abs(target - S.sigLast) >= 0.01) {
      const before = S.trades.length;
      rebalanceTo(target, price, t, why);
      S.sigLast = target;
      if (S.trades.length > before) {
        const up = last(S.trades).side === 'AL';
        S.analysis.text = `${up ? 'ALDI' : 'SATTI'}: ${why}`;
        S.analysis.tone = up ? 'up' : 'down';
        return;
      }
    }
    S.analysis.text = target > 0 ? `Pozisyonda kalıyor: ${why}` : `Nakitte bekliyor: ${why}`;
  }
  function stratName() {
    if (S.strategy === 'signal') { const d = SIG().DEFS[S.symbol]; return d ? `${d.name}${d.btc ? ' + BTC trendi' : ''}` : 'Varlığa özel sinyal'; }
    return STRATEGIES[S.strategy].name;
  }

  function pushBar(t, close) {
    S.closes.push(close);
    S.times.push(t);
    if (S.mode !== 'learn' && S.closes.length > MAX_BARS) { S.closes.shift(); S.times.shift(); }
  }
  function pushEquity(t) {
    S.equity.push([t, value(), bhValue()]);
    const cap = S.mode === 'learn' ? 60000 : 3000; // 6 yıllık saatlik mum ~53 bin
    if (S.equity.length > cap) S.equity.splice(0, S.equity.length - cap);
  }

  /* ---------- Canlı mod ---------- */
  async function warmLive() {
    if (S.strategy === 'signal') { // günlük kapanmış mumlar (~2 yıl) ve gerekirse BTC
      const rows = (await klinesRange(S.symbol, '1d', Date.now() - 800 * 864e5)).filter((k) => k[2] < Date.now());
      S.closes = rows.map((x) => x[1]);
      S.times = rows.map((x) => x[0]);
      if (SIG().DEFS[S.symbol].btc) await refreshBtc();
      return;
    }
    const k = await PP.klines(S.symbol, S.interval, 300);
    k.pop(); // son mum henüz kapanmadı
    S.closes = k.map((x) => x[1]);
    S.times = k.map((x) => x[0]);
  }

  function connectLive() {
    closeWS();
    const url = `${PP.BN_WS}${S.symbol.toLowerCase()}@kline_${S.interval}`;
    const sock = new WebSocket(url);
    ws = sock;
    sock.onopen = () => { wsRetry = 0; S.conn = true; scheduleRender(); };
    sock.onmessage = (ev) => {
      if (!S || !S.running || ws !== sock) return;
      let msg;
      try { msg = JSON.parse(ev.data); } catch (e) { return; }
      const k = msg.k;
      if (!k) return;
      const price = +k.c;
      const t = msg.E || Date.now();
      if (msg.E) skew = msg.E - Date.now(); // cihaz saati ile borsa saati arasındaki fark
      S.lastPrice = price;
      S.lastTime = t;
      S.nextClose = k.T;
      if (riskCheck(price, t)) { pushEquity(t); save(); }
      if (k.x) {
        pushBar(k.t, price);
        const go = () => { decide(price, k.T); pushEquity(k.T); save(); scheduleRender(); };
        if (S.strategy === 'signal' && SIG().DEFS[S.symbol].btc) refreshBtc().catch(() => {}).then(go);
        else go();
      }
      scheduleRender();
    };
    sock.onerror = () => sock.close();
    sock.onclose = () => {
      if (ws !== sock) return;
      ws = null;
      if (!S || !S.running) return;
      S.conn = false;
      scheduleRender();
      setTimeout(() => { if (S && S.running && !ws) connectLive(); }, Math.min(30000, 1500 * 2 ** wsRetry++));
    };
  }
  function closeWS() {
    if (ws) { const s = ws; ws = null; try { s.close(); } catch (e) { /* yok say */ } }
  }

  /* ---------- Geri test modu ---------- */
  function startReplay() {
    const instant = S.speed === 0;
    const perTick = instant ? 25 : Math.max(1, Math.round(S.speed / 30));
    const delay = instant ? 0 : Math.max(16, 1000 / Math.min(S.speed, 30));
    replayTimer = setInterval(() => {
      for (let n = 0; n < perTick; n++) {
        if (S.idx >= S.data.length) { finish('Geri test tamamlandı: veri sonuna gelindi.'); return; }
        const [t, close] = S.data[S.idx++];
        S.lastPrice = close;
        S.lastTime = t;
        pushBar(t, close);
        riskCheck(close, t);
        decide(close, t);
        pushEquity(t);
      }
      scheduleRender();
    }, delay);
  }

  /* ---------- Öğrenen bot (1–5 yıl önceden bugüne, geleceği bilmeden) ----------
   * Dokuz "uzman" her mumda pozisyon önerir: 5 kural stratejisi, 2 Kaufman stratejisi
   * (KAMA + gürültü filtresi, EMA + ER filtresi), çevrimiçi lojistik regresyon (ML) ve
   * hiçbir şey çalışmazken seçilebilen "Nakit". Bot her uzmanın GERÇEKLEŞEN getirisini
   * üstel unutmalı bir skorla izler (hafıza takvim süresiyle tutarlı), güven ağırlıklarını
   * softmax ile günceller ve ağırlıklı oylamayla alır/satar. Alımlar Kaufman rejim
   * kapısından geçer: yalnızca ER(20) > 0,4 ve fiyat KAMA'nın üstündeyken; kapı kapanınca
   * pozisyon kapatılır. ML, "komisyonu karşılayacak kadar yükselir mi?" sorusunu öğrenir.
   *
   * Göstergeler hız için tüm veri üzerinde bir kez hesaplanır, ama hepsi nedenseldir:
   * i. değer yalnızca 0..i kapanışlarına bağlıdır. Hiçbir adımda gelecek veri kullanılmaz.
   *
   * İki profil (analysis/xrp/RAPOR.md'deki çevrimdışı geri testlerle seçildi):
   *  - Kripto: rejim kapısı + ML'e Kaufman özellikleri + maliyet duyarlı etiket
   *    (XRP/BTC/ETH × 1 sa–1 gün: 15 kombinasyonun 14'ünde eski sürümden iyi)
   *  - Günlük hisse/endeks/döviz/emtia: Kaufman uzmanları + Nakit, kapı yok
   *    (14 varlıkta ortalama getiri %8,9 → %15,0; günlük veride kapı fazla seçici kaldı)
   * 3 yıllık doğrulama (2024–2026, XRP/BTC/ETH/SOL): her iki profil de korundu;
   * kripto için varsayılan mum 8 saat oldu (4 coinin hepsi 3 yılda kârlı, ort. +%100).
   * Günlük trend onayı (kripto): yeni alım için son kapanmış günlük mum 50 günlük
   * ortalamanın üstünde olmalı (3 yılda 8 saatte ort. +%100 → +%121, 12 kombinasyonun 8'inde iyi).
   */
  const EXPERTS_BASE = [
    { id: 'sma', name: 'SMA kesişimi', cls: 'c1' },
    { id: 'rsi', name: 'RSI', cls: 'c2' },
    { id: 'macd', name: 'MACD', cls: 'c3' },
    { id: 'boll', name: 'Bollinger', cls: 'c4' },
    { id: 'combo', name: 'Karma skor', cls: 'c5' },
    { id: 'kama', name: 'Kaufman KAMA', cls: 'c6' },
    { id: 'emaer', name: 'EMA + Kaufman ER', cls: 'c7' },
    { id: 'ml', name: 'Öğrenen model (ML)', cls: 'c8' },
  ];
  // Dokuzuncu uzman profile göre değişir: kriptoda "Nakit", günlük piyasada "Al ve tut".
  // İkisi de bir strateji değil, karşılaştırma seçeneği; bu yüzden nötr gri.
  const EXPERT_CASH = { id: 'cash', name: 'Nakit', cls: 'cx' };
  const EXPERT_HOLD = { id: 'hold', name: 'Al ve tut', cls: 'cx' };
  let EXPERTS = [...EXPERTS_BASE, EXPERT_CASH];
  const LEARN = {
    decayPerDay: 0.97, // skor hafızası: ~23 günlük yarı ömür, mum periyodundan bağımsız
    temp: 25, // skor farkının güvene etkisi
    lr: 0.05, // ML öğrenme hızı
    l2: 0.001, // ML düzenlileştirme
    erGate: 0.4, // Kaufman rejim kapısı: ER(20) eşiği
  };
  const LEARN_TF_MIN = { '1h': 60, '4h': 240, '8h': 480, '12h': 720, '1d': 1440 };
  const TF_LABEL = { '1h': '1 saat', '4h': '4 saat', '8h': '8 saat', '12h': '12 saat', '1d': '1 gün' };
  const NFEAT = 11; // en çok; günlük profil ilk 8 özelliği kullanır
  const PROFILES = {
    crypto: { name: 'Kripto profili', gate: true, kaufFeat: true, costLabel: true, dailyTrend: true, supertrend: true, hold: false, buyAt: 0.55, sellAt: 0.45 },
    // Günlük: "varsayılan yatırımda" — Al ve tut uzmanı, alım %50, satış ancak oy %20'ye inince
    // (3 yılda 14 varlık: ort. +%38 → +%71, yükselişin yakalanan payı %43 → %73)
    daily: { name: 'Günlük piyasa profili', gate: false, kaufFeat: false, costLabel: false, hold: true, buyAt: 0.5, sellAt: 0.2 },
  };
  // Risk seviyesi: filtreleri gevşetip al/sat eşiklerini yaklaştırır → daha çok işlem, daha çok risk.
  // Çevrimdışı ölçüm (analysis/xrp RAPOR bölüm 14): işlem sayısı artar ama ortalama getiri düşer.
  const RISK = {
    low: { label: 'Temkinli' },
    mid: { label: 'Dengeli', crypto: { erGate: 0.3, dailyTrend: false, supertrend: false }, daily: { buyAt: 0.45, sellAt: 0.4 } },
    high: { label: 'Atak', crypto: { gate: false, dailyTrend: false, supertrend: false, buyAt: 0.5, sellAt: 0.5 }, daily: { buyAt: 0.5, sellAt: 0.5 } },
  };
  const BN_REST = 'https://data-api.binance.vision/api/v3';
  const sigmoid = (z) => 1 / (1 + Math.exp(-Math.max(-30, Math.min(30, z))));

  // Tüm uzman pozisyonlarını ve ML özelliklerini nedensel olarak önceden hesapla
  function precomputeLearn(c) {
    const n = c.length;
    const s9 = smaArr(c, 9);
    const s21 = smaArr(c, 21);
    const r14 = rsiArr(c, 14);
    const { m, sig } = macdArr(c);
    const { mid: m20, up, lo } = bollArr(c);
    const k20 = kamaArr(c, 20);
    const e20 = erArr(c, 20);
    const st = (fn) => {
      const p = new Uint8Array(n);
      let s = 0;
      for (let i = WARMUP; i < n; i++) { const r = fn(i); if (r === 1) s = 1; else if (r === 0) s = 0; p[i] = s; }
      return p;
    };
    const pb = (i) => (up[i] > lo[i] ? (c[i] - lo[i]) / (up[i] - lo[i]) : 0.5);
    const pos = {
      sma: st((i) => (s9[i] > s21[i] ? 1 : 0)),
      rsi: st((i) => (r14[i] < 30 ? 1 : r14[i] > 70 ? 0 : -1)),
      macd: st((i) => (m[i] > sig[i] ? 1 : 0)),
      boll: st((i) => (c[i] < lo[i] ? 1 : c[i] > m20[i] ? 0 : -1)),
      combo: st((i) => {
        const sc = (s9[i] > s21[i] ? 1 : -1) + (m[i] > sig[i] ? 1 : -1) + (r14[i] < 35 ? 1 : r14[i] > 65 ? -1 : 0) + (pb(i) < 0.15 ? 1 : pb(i) > 0.85 ? -1 : 0);
        return sc >= 2 ? 1 : sc <= -2 ? 0 : -1;
      }),
      kama: kamaFilterPos(c),
      emaer: emaErPos(c),
    };
    const feat = new Array(n).fill(null);
    for (let i = WARMUP; i < n; i++) {
      const p = c[i];
      const ret = (q) => p / c[i - q] - 1;
      let mu = 0;
      for (let j = i - 19; j <= i; j++) mu += c[j] / c[j - 1] - 1;
      mu /= 20;
      let vol = 0;
      for (let j = i - 19; j <= i; j++) vol += (c[j] / c[j - 1] - 1 - mu) ** 2;
      feat[i] = [
        ret(1), ret(5), ret(20), (r14[i] - 50) / 50, ((m[i] - sig[i]) / p) * 100, s9[i] / s21[i] - 1, pb(i) - 0.5, Math.sqrt(vol / 20),
        e20[i] * Math.sign(p - c[i - 20]), // yönlü Kaufman ER
        p / k20[i] - 1, // KAMA'ya uzaklık
        (k20[i] / k20[i - 1] - 1) * 100, // KAMA eğimi
      ].map((x) => (isFinite(x) ? x : 0));
    }
    return { pos, feat, k20, e20 };
  }

  // Çevrimiçi standartlaştırma (Welford): yalnızca bugüne kadar görülen değerlerle
  function standardize(L, raw) {
    L.cnt++;
    const out = [];
    for (let k = 0; k < L.nf; k++) {
      const x = raw[k];
      const d = x - L.mean[k];
      L.mean[k] += d / L.cnt;
      L.m2[k] += d * (x - L.mean[k]);
      const sd = L.cnt > 2 ? Math.sqrt(L.m2[k] / (L.cnt - 1)) : 1;
      out.push(Math.max(-4, Math.min(4, sd > 0 ? (x - L.mean[k]) / sd : 0)));
    }
    out.push(1); // sabit terim
    return out;
  }

  // Binance mumlarını sayfalayarak indir (istek başına en çok 1000 mum)
  async function klinesRange(sym, interval, fromMs) {
    const out = [];
    let t = fromMs;
    for (let guard = 0; guard < 100; guard++) { // 5 yıl + ön eğitim, 1 saatlik mumda ~53 sayfa
      const r = await fetch(`${BN_REST}/klines?symbol=${sym}&interval=${interval}&startTime=${t}&limit=1000`);
      if (!r.ok) throw new Error(`Binance HTTP ${r.status}`);
      const rows = await r.json();
      for (const k of rows) out.push([k[0], +k[4], k[6], +k[2], +k[3]]); // açılış zamanı, kapanış, kapanış zamanı, yüksek, düşük
      if (rows.length < 1000) break;
      t = rows[rows.length - 1][0] + 1;
    }
    return out;
  }

  /**
   * Günlük trend onayı, nedensel: her mum kapanırken yalnızca o ana kadar KAPANMIŞ
   * günlük mumlara bakar; son günlük kapanış 50 günlük ortalamanın üstündeyse 1.
   */
  function dailyTrendUp(data, daily, barMin) {
    const dc = daily.map((k) => k[1]);
    const sma = smaArr(dc, 50);
    const out = new Uint8Array(data.length);
    let j = -1;
    data.forEach(([t], i) => {
      const barClose = i === data.length - 1 ? t : t + barMin * 60e3; // son nokta canlı fiyat
      while (j + 1 < daily.length && daily[j + 1][2] < barClose) j++;
      out[i] = j < 0 || sma[j] == null ? 1 : dc[j] > sma[j] ? 1 : 0;
    });
    return out;
  }

  // Hisse/endeks/döviz geçmişi: önce 7 yıllık uzun dosya, yoksa markets.json'daki 2 yıl
  async function stockHist(it) {
    const long = await PP.longHist(it.key);
    S.longOk = !!long;
    return long ? long.hist.slice() : it.hist.slice();
  }

  /**
   * Supertrend(10, 3): ATR (Wilder) bantları; yön yukarıyken 1. Kripto profilinde yalnızca yeni alımı
   * engelleyen bir giriş filtresi: 3 yıllık testte 60 denemenin 11'inde sonucu iyileştirdi, hiçbirinde
   * kötüleştirmedi (analysis/xrp/RAPOR.md bölüm 13). hl: her mum için [yüksek, düşük].
   */
  function supertrendUp(close, hl, per = 10, mult = 3) {
    const n = close.length;
    const out = new Uint8Array(n).fill(1);
    let atr = NaN;
    let up = NaN;
    let dn = NaN;
    let tr0 = 0;
    let dir = 1;
    for (let i = 1; i < n; i++) {
      const [H, Lo] = hl[i];
      const tr = Math.max(H - Lo, Math.abs(H - close[i - 1]), Math.abs(Lo - close[i - 1]));
      if (i <= per) {
        tr0 += tr;
        if (i < per) continue;
        atr = tr0 / per;
      } else atr = (atr * (per - 1) + tr) / per;
      const mid = (H + Lo) / 2;
      const bu = mid + mult * atr;
      const bl = mid - mult * atr;
      up = Number.isNaN(up) || bu < up || close[i - 1] > up ? bu : up;
      dn = Number.isNaN(dn) || bl > dn || close[i - 1] < dn ? bl : dn;
      dir = dir === 1 ? (close[i] < dn ? -1 : 1) : (close[i] > up ? 1 : -1);
      out[i] = dir > 0 ? 1 : 0;
    }
    return out;
  }

  async function prepareLearn() {
    let data;
    let dailyRows = null;
    let hl = null;
    if (S.item.kind === 'crypto') {
      S.barMin = LEARN_TF_MIN[S.learnTf] || 480;
      const rows = await klinesRange(S.symbol, S.learnTf, Date.now() - (S.years + 1) * 365 * 864e5 - (WARMUP + 5) * S.barMin * 60e3);
      const now = Date.now();
      const closed = rows.filter((k) => k[2] < now); // yalnızca kapanmış mumlar
      data = closed.map((k) => [k[0], k[1]]);
      hl = closed.map((k) => [k[3], k[4]]);
      data.push([now, S.item.price || last(data)[1]]); // son nokta: güncel fiyat
      hl.push([last(data)[1], last(data)[1]]);
      // Günlük trend onayı için günlük mumlar (50 günlük ortalama + ısınma)
      dailyRows = (await klinesRange(S.symbol, '1d', Date.now() - ((S.years + 1) * 365 + 80) * 864e5)).filter((k) => k[2] < now);
    } else {
      S.barMin = 1440;
      S.learnTf = '1d';
      data = await stockHist(S.item);
    }
    const startAt = Date.now() - S.years * 365 * 864e5;
    let startIdx = data.findIndex((p) => p[0] >= startAt);
    if (startIdx < 0) throw new Error('Yeterli veri yok.');
    // Ön eğitim en çok 1 yıl (+ gösterge ısınması): daha eski veriyi at
    const preFrom = startAt - 365 * 864e5;
    const keep = Math.max(0, Math.min(startIdx, data.findIndex((p) => p[0] >= preFrom)) - WARMUP);
    if (keep > 0) {
      data = data.slice(keep);
      if (hl) hl = hl.slice(keep);
      startIdx -= keep;
    }
    S.shortTest = data[startIdx][0] - startAt > 20 * 864e5; // veri istenen tarihten geç başlıyor
    const minStart = WARMUP + 5;
    S.limitedPretrain = startIdx < 120;
    if (startIdx < minStart) startIdx = minStart;
    if (!S.pretrain) {
      // Ön eğitim kapalı: yalnızca göstergelerin ısınması için gereken kadar geçmiş
      const cut = Math.max(0, startIdx - WARMUP - 1);
      data = data.slice(cut);
      if (hl) hl = hl.slice(cut);
      startIdx -= cut;
    }
    if (data.length - startIdx < 20) throw new Error('Bu varlık için yeterli geçmiş veri yok.');
    S.data = data;
    S.idx = 0;
    S.firstT = data[startIdx][0];
    const pk = S.item.kind === 'crypto' ? 'crypto' : 'daily';
    const rk = RISK[S.risk] ? S.risk : 'low';
    const profile = { ...PROFILES[pk], erGate: LEARN.erGate, ...(RISK[rk][pk] || {}), risk: rk };
    const nf = profile.kaufFeat ? NFEAT : 8;
    EXPERTS = [...EXPERTS_BASE, profile.hold ? EXPERT_HOLD : EXPERT_CASH];
    S.L = {
      startIdx,
      dUp: profile.dailyTrend && dailyRows ? dailyTrendUp(data, dailyRows, S.barMin) : null,
      stUp: profile.supertrend && hl ? supertrendUp(data.map((p) => p[1]), hl) : null,
      profile,
      nf,
      pre: precomputeLearn(data.map((p) => p[1])),
      decay: LEARN.decayPerDay ** (S.barMin / 1440),
      labelThr: profile.costLabel ? 2 * S.fee : 0, // kripto: gidiş-dönüş komisyonundan büyük yükseliş
      w: new Array(nf + 1).fill(0),
      mean: new Array(nf).fill(0),
      m2: new Array(nf).fill(0),
      cnt: 0,
      prevX: null,
      prevP: null,
      lastP: 0.5,
      hits: 0, total: 0, tHits: 0, tTotal: 0,
      scores: Object.fromEntries(EXPERTS.map((e) => [e.id, 0])),
      pos: Object.fromEntries(EXPERTS.map((e) => [e.id, 0])),
      weights: Object.fromEntries(EXPERTS.map((e) => [e.id, 1 / EXPERTS.length])),
      exEq: Object.fromEntries(EXPERTS.map((e) => [e.id, S.capital])),
      exTrades: Object.fromEntries(EXPERTS.map((e) => [e.id, 0])),
      weightHist: [],
      vote: 0,
      gate: false,
      tradeStarted: false,
    };
  }

  function learnStep() {
    const L = S.L;
    const P = L.pre;
    const i = S.idx;
    const [t, c] = S.data[i];
    const prevC = i > 0 ? S.data[i - 1][1] : null;
    pushBar(t, c);
    S.lastPrice = c;
    S.lastTime = t;
    const trading = i >= L.startIdx;
    const learning = S.pretrain || trading;

    // 1) Önceki mumdaki kararların sonucunu gör ve öğren
    if (prevC != null && learning) {
      const r = c / prevC - 1;
      for (const e of EXPERTS) {
        const er = L.pos[e.id] * r;
        L.scores[e.id] = L.scores[e.id] * L.decay + er;
        if (L.tradeStarted) L.exEq[e.id] *= 1 + er;
      }
      if (L.prevX) {
        const y = r > L.labelThr ? 1 : 0;
        const hit = (L.prevP > 0.5) === (r > 0);
        L.total++; if (hit) L.hits++;
        if (L.tradeStarted) { L.tTotal++; if (hit) L.tHits++; }
        for (let k = 0; k <= L.nf; k++) L.w[k] += LEARN.lr * ((y - L.prevP) * L.prevX[k] - LEARN.l2 * L.w[k]);
      }
    }
    if (i < WARMUP) { S.idx++; return; }

    // 2) Uzmanların bu mumdaki görüşleri
    const x = standardize(L, P.feat[i]);
    const p = sigmoid(L.w.reduce((a, wk, k) => a + wk * x[k], 0));
    if (learning) { L.prevX = x; L.prevP = p; }
    L.lastP = p;
    for (const e of EXPERTS) {
      const np = e.id === 'ml' ? (L.total >= 10 && p > 0.5 ? 1 : 0) : e.id === 'cash' ? 0 : e.id === 'hold' ? 1 : P.pos[e.id][i];
      if (np !== L.pos[e.id]) {
        if (learning) L.scores[e.id] -= S.fee;
        if (L.tradeStarted) { L.exEq[e.id] *= 1 - S.fee; L.exTrades[e.id]++; }
      }
      L.pos[e.id] = np;
    }

    // 3) Güven ağırlıkları: skorların softmax'ı
    if (learning) {
      const sc = EXPERTS.map((e) => L.scores[e.id] * LEARN.temp);
      const mx = Math.max(...sc);
      const ex = sc.map((v) => Math.exp(v - mx));
      const sum = ex.reduce((a, b) => a + b, 0);
      EXPERTS.forEach((e, k) => { L.weights[e.id] = ex[k] / sum; });
    }
    const vote = EXPERTS.reduce((a, e) => a + L.weights[e.id] * L.pos[e.id], 0);
    L.vote = vote;
    const er = P.e20[i];
    const kama = P.k20[i];
    L.gate = !L.profile.gate || (er > L.profile.erGate && c > kama);
    L.dailyOk = !L.dUp || L.dUp[i] === 1; // yalnızca yeni alımı engeller; çıkışı etkilemez
    L.stOk = !L.stUp || L.stUp[i] === 1; // Supertrend: yalnızca yeni alımı engeller

    // 4) İşlem (yalnızca seçilen süre kadar önceki başlangıçtan itibaren)
    if (trading) {
      if (!L.tradeStarted) {
        L.tradeStarted = true;
        S.firstT = t;
        S.startPrice = c;
        S.bhQty = (S.capital * (1 - S.fee)) / c;
        for (const e of EXPERTS) L.exEq[e.id] = S.capital * (L.pos[e.id] ? 1 - S.fee : 1);
      }
      riskCheck(c, t);
      const backers = EXPERTS.filter((e) => L.pos[e.id] === (vote >= 0.5 ? 1 : 0))
        .sort((a, b) => L.weights[b.id] - L.weights[a.id]).slice(0, 2)
        .map((e) => `${e.name} %${nf(0).format(L.weights[e.id] * 100)}`).join(', ');
      const voteTxt = `Ağırlıklı oy %${nf(0).format(vote * 100)} al`;
      const gateTxt = `Kaufman ER ${er == null ? '—' : nf(2).format(er)}${er > L.profile.erGate ? ' > ' : ' ≤ '}${nf(1).format(L.profile.erGate)}, fiyat KAMA'nın ${c > kama ? 'üstünde' : 'altında'}`;
      let text;
      let tone = null;
      if (vote < L.profile.buyAt) S.armed = true;
      if (S.qty === 0 && vote >= L.profile.buyAt && S.armed && L.gate && L.dailyOk && L.stOk) {
        buy(c, t, `${voteTxt} (en güvendikleri: ${backers})${L.profile.gate ? `; rejim kapısı açık: ${gateTxt}` : ''}`);
        text = `ALDI: ${voteTxt}${L.profile.gate ? ', Kaufman rejim kapısı açık' : ''}`; tone = 'up';
      } else if (S.qty > 0 && vote <= L.profile.sellAt) {
        sell(c, t, `${voteTxt}; çoğunluk nakitte kalmayı öneriyor (${backers})`);
        text = `SATTI: ${voteTxt}`; tone = 'down';
      } else if (S.qty > 0 && !L.gate) {
        sell(c, t, `Kaufman rejim kapısı kapandı: ${gateTxt}`);
        text = 'SATTI: Kaufman rejim kapısı kapandı (hareket gürültüye döndü ya da fiyat KAMA altına indi)'; tone = 'down';
      } else if (S.qty === 0 && vote >= L.profile.buyAt && !L.gate) {
        text = `Uzmanlar al diyor (${voteTxt}) ama rejim kapısı kapalı: ${gateTxt}`;
      } else if (S.qty === 0 && vote >= L.profile.buyAt && !L.dailyOk) {
        text = `Uzmanlar al diyor (${voteTxt}) ama günlük trend aşağı: günlük kapanış 50 günlük ortalamanın altında`;
      } else if (S.qty === 0 && vote >= L.profile.buyAt && !L.stOk) {
        text = `Uzmanlar al diyor (${voteTxt}) ama Supertrend(10,3) aşağı yönde`;
      } else {
        text = S.qty > 0 ? `Pozisyonda kalıyor: ${voteTxt}` : `Nakitte bekliyor: ${voteTxt}`;
      }
      S.analysis = {
        t,
        text,
        tone,
        chips: (L.profile.gate ? [{ label: 'Rejim kapısı', value: `${L.gate ? 'Açık' : 'Kapalı'} · ER ${er == null ? '—' : nf(2).format(er)}`, tone: L.gate ? 'up' : 'down' }] : [])
          .concat(L.dUp ? [{ label: 'Günlük trend', value: L.dailyOk ? 'Yukarı' : 'Aşağı', tone: L.dailyOk ? 'up' : 'down' }] : [])
          .concat(L.stUp ? [{ label: 'Supertrend (10,3)', value: L.stOk ? 'Yukarı' : 'Aşağı', tone: L.stOk ? 'up' : 'down' }] : [])
          .concat(EXPERTS.map((e) => ({
            label: e.id === 'ml' ? `ML (olasılık %${nf(0).format(p * 100)})` : e.name,
            value: `${L.pos[e.id] ? '▲ Al' : '■ Nakit'} · %${nf(0).format(L.weights[e.id] * 100)}`,
            tone: L.pos[e.id] ? 'up' : null,
          }))),
      };
      pushEquity(t);
      L.weightHist.push([t, EXPERTS.map((e) => L.weights[e.id])]);
    }
    S.idx++;
  }

  function startLearn() {
    const instant = S.speed === 0;
    const perTick = instant ? Math.max(40, Math.round(S.data.length / 250)) : Math.max(1, Math.round(S.speed / 30));
    const delay = instant ? 0 : Math.max(16, 1000 / Math.min(S.speed, 30));
    replayTimer = setInterval(() => {
      // Ön eğitim (işlem yok) 10 kat hızlı geçer
      const n = S.idx < S.L.startIdx ? perTick * 10 : perTick;
      for (let k = 0; k < n; k++) {
        if (S.idx >= S.data.length) { finishLearn(); return; }
        learnStep();
      }
      scheduleRender();
    }, delay);
  }

  function finishLearn() {
    const L = S.L;
    const v = value();
    const best = EXPERTS.filter((e) => e.id !== 'cash' && e.id !== 'hold').sort((a, b) => L.exEq[b.id] - L.exEq[a.id])[0];
    S.summary = {
      from: S.firstT,
      value: v,
      pct: (v / S.capital - 1) * 100,
      bh: bhValue(),
      bhPct: (bhValue() / S.capital - 1) * 100,
      best: best.name,
      bestValue: L.exEq[best.id],
    };
    finish(`Tamamlandı: ${PP.dtDate.format(S.firstT)} tarihinde başlasaydı bugün ${money(v)} olurdu (${pctFmt(S.summary.pct)}${S.years > 1 ? `; yıllık ortalama ${pctFmt(annualized(S.summary.pct, S.firstT))}` : ''}).`);
  }

  // Toplam getiriden (%) yıllık bileşik ortalama (%)
  function annualized(pct, fromT) {
    const yrs = Math.max(1 / 365, (Date.now() - fromT) / (365.25 * 864e5));
    return ((1 + pct / 100) ** (1 / yrs) - 1) * 100;
  }

  function maxDrawdown() {
    let peak = -Infinity;
    let dd = 0;
    for (const e of S.equity) { peak = Math.max(peak, e[1]); dd = Math.min(dd, e[1] / peak - 1); }
    return dd * 100;
  }

  function renderLearn() {
    const box = $('#botLearn');
    const on = !!(S && S.mode === 'learn' && S.L);
    box.hidden = !on;
    $('#botSummary').hidden = !(on && S.summary);
    if (!on) return;
    const L = S.L;
    if (S.summary) {
      const sm = S.summary;
      const diff = sm.value - S.capital;
      $('#botSummary').replaceChildren(
        h('div', { class: 'sum-main' },
          h('span', { class: 'muted', text: `${PP.dtDate.format(sm.from)} tarihinde ${money(S.capital)} ile başlasaydı bugün:` }),
          h('strong', { class: diff >= 0 ? 'up' : 'down', text: money(sm.value) }),
          h('span', { class: diff >= 0 ? 'up' : 'down', text: `${diff >= 0 ? '+' : '−'}${money(Math.abs(diff))} (${pctFmt(sm.pct)})` })),
        h('ul', { class: 'sum-list' },
          h('li', null, 'Al ve tut: ', h('strong', { text: `${money(sm.bh)} (${pctFmt(sm.bhPct)})` })),
          S.years > 1 ? h('li', null, 'Yıllık ortalama (bileşik): ', h('strong', { text: `bot ${pctFmt(annualized(sm.pct, sm.from))} · al ve tut ${pctFmt(annualized(sm.bhPct, sm.from))}` })) : null,
          S.shortTest ? h('li', null, h('span', { class: 'muted', text: 'Bu varlığın verisi istenen süreden daha kısa; test, verinin başladığı tarihten itibaren yapıldı.' })) : null,
          S.longOk === false ? h('li', null, h('span', { class: 'muted', text: 'Uzun geçmiş dosyası yüklenemedi; son 2 yıllık veri kullanıldı.' })) : null,
          h('li', null, 'En iyi tek strateji (sonradan bakınca): ', h('strong', { text: `${sm.best}: ${money(sm.bestValue)}` })),
          h('li', null, 'En büyük düşüş (maks. geri çekilme): ', h('strong', { text: pctFmt(maxDrawdown()) })),
          h('li', null, 'Model isabeti (işlem döneminde yön tahmini): ', h('strong', { text: L.tTotal ? `%${nf(1).format((L.tHits / L.tTotal) * 100)} (${L.tHits}/${L.tTotal})` : '—' }))),
        h('p', { class: 'muted', text: '"En iyi tek strateji" ancak geriye dönüp bakınca bilinebilir; bot o gün bunu bilmiyordu ve güvenini her gün yalnızca o güne kadar gördüklerine göre ayarladı.' }),
      );
    }
    $('#botMlAcc').textContent = L.total
      ? `ML isabeti: %${nf(1).format((L.hits / L.total) * 100)} (${L.total} mumda öğrendi${L.tTotal ? `; işlem döneminde %${nf(1).format((L.tHits / L.tTotal) * 100)}` : ''})`
      : 'ML modeli henüz öğrenmeye başlamadı';
    $('#botExperts').replaceChildren(...EXPERTS.map((e, k) => {
      const w = L.weights[e.id] * 100;
      const exPct = (L.exEq[e.id] / S.capital - 1) * 100;
      return h('tr', null,
        h('td', null, h('span', { class: 'ex-name' }, h('i', { class: `sw ${e.cls}` }), e.name)),
        h('td', { class: L.pos[e.id] ? 'up' : 'flat', text: L.pos[e.id] ? '▲ Al' : '■ Nakitte' }),
        h('td', null, h('div', { class: 'wbar' }, h('span', { class: e.cls, style: `width:${Math.max(1, w).toFixed(1)}%` }), h('b', { text: `%${nf(0).format(w)}` }))),
        h('td', { class: `num ${L.tradeStarted ? (exPct >= 0 ? 'up' : 'down') : ''}`, text: L.tradeStarted ? `${money(L.exEq[e.id])} (${pctFmt(exPct)})` : '—' }));
    }));
    $('#botWLegend').replaceChildren(...EXPERTS.map((e) => h('span', { class: 'lg' }, h('i', { class: `sw ${e.cls}` }), e.name)));
    if (performance.now() - lastWeightDraw > 350 || !S.running) {
      lastWeightDraw = performance.now();
      stackChart($('#botWChart'), L.weightHist);
    }
  }
  let lastWeightDraw = 0;

  // %100 yığılmış alan grafiği: uzman güven ağırlıklarının zaman içindeki payı
  function stackChart(box, hist) {
    if (hist.length > 160) {
      // Okunabilirlik için dönem ortalamalarına indir (en çok ~160 dilim)
      const size = Math.ceil(hist.length / 160);
      const out = [];
      for (let i = 0; i < hist.length; i += size) {
        const chunk = hist.slice(i, i + size);
        const avg = chunk[0][1].map((_, k) => chunk.reduce((a, r) => a + r[1][k], 0) / chunk.length);
        out.push([chunk[chunk.length - 1][0], avg]);
      }
      hist = out;
    }
    if (hist.length < 2) { box.replaceChildren(h('div', { class: 'chart-msg', text: 'İşlem dönemi başlayınca güven dağılımı burada çizilecek.' })); return; }
    const W = Math.max(260, box.clientWidth);
    const H = box.clientHeight || 190;
    const pad = { l: 6, r: 46, t: 8, b: 24 };
    const x0 = hist[0][0];
    const x1 = last(hist)[0];
    const X = (t) => pad.l + ((t - x0) / (x1 - x0 || 1)) * (W - pad.l - pad.r);
    const Y = (v) => pad.t + (1 - v) * (H - pad.t - pad.b);
    const svg = sv('svg', { width: W, height: H, viewBox: `0 0 ${W} ${H}`, role: 'img', 'aria-label': 'Uzman güven ağırlıkları' });
    const K = EXPERTS.length;
    const lower = hist.map(() => 0);
    for (let k = 0; k < K; k++) {
      const upper = hist.map((row, i) => lower[i] + row[1][k]);
      let d = hist.map((row, i) => `${i ? 'L' : 'M'}${X(row[0]).toFixed(1)},${Y(upper[i]).toFixed(1)}`).join('');
      for (let i = hist.length - 1; i >= 0; i--) d += `L${X(hist[i][0]).toFixed(1)},${Y(lower[i]).toFixed(1)}`;
      svg.append(sv('path', { d: `${d}Z`, class: `area ${EXPERTS[k].cls}` }));
      upper.forEach((v, i) => { lower[i] = v; });
    }
    for (const v of [0, 0.5, 1]) {
      const tx = sv('text', { x: W - pad.r + 8, y: Y(v) + 4, class: 'axis' });
      tx.textContent = `%${v * 100}`;
      svg.append(tx);
    }
    const nX = W < 460 ? 3 : 5;
    for (let i = 0; i < nX; i++) {
      const t = x0 + ((x1 - x0) * i) / (nX - 1);
      const tx = sv('text', { x: X(t), y: H - 6, class: 'axis', 'text-anchor': i === 0 ? 'start' : i === nX - 1 ? 'end' : 'middle' });
      tx.textContent = (x1 - x0 > 400 * 864e5 ? DT_MONTH_YEAR : PP.dtDay).format(t);
      svg.append(tx);
    }
    const xh = sv('line', { y1: pad.t, y2: H - pad.b, class: 'xh', visibility: 'hidden' });
    svg.append(xh);
    const tip = h('div', { class: 'tip', hidden: true });
    box.replaceChildren(svg, tip);
    svg.addEventListener('pointermove', (e) => {
      const rect = svg.getBoundingClientRect();
      const px = ((e.clientX - rect.left) * W) / rect.width;
      const t = x0 + ((px - pad.l) / (W - pad.l - pad.r)) * (x1 - x0);
      let lo = 0;
      let hi = hist.length - 1;
      while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (hist[mid][0] < t) lo = mid; else hi = mid; }
      const i = Math.abs(hist[lo][0] - t) <= Math.abs(hist[hi][0] - t) ? lo : hi;
      const cx = X(hist[i][0]);
      xh.setAttribute('x1', cx); xh.setAttribute('x2', cx); xh.setAttribute('visibility', 'visible');
      tip.replaceChildren(...EXPERTS.map((ex, k) => h('div', { class: 'tip-row' },
        h('i', { class: `sw ${ex.cls}` }), h('strong', { text: `%${nf(0).format(hist[i][1][k] * 100)}` }), h('span', { text: ` ${ex.name}` }))),
      h('span', { class: 'tip-date', text: PP.dtDate.format(hist[i][0]) }));
      tip.hidden = false;
      const tw = tip.offsetWidth;
      tip.style.left = `${Math.max(0, Math.min(W - tw, cx + (cx > W / 2 ? -tw - 12 : 12)))}px`;
    });
    svg.addEventListener('pointerleave', () => { xh.setAttribute('visibility', 'hidden'); tip.hidden = true; });
  }

  /* ---------- Başlat / durdur ---------- */
  function readForm() {
    const sym = $('#botAsset').value;
    const item = PP.items.get(sym);
    const num = (id, d) => { const v = parseFloat(String($(id).value).replace(',', '.')); return isFinite(v) ? v : d; };
    return {
      symbol: sym,
      item,
      mode: document.querySelector('input[name="botMode"]:checked').value,
      strategy: $('#botStrategy').value,
      interval: $('#botStrategy').value === 'signal' ? '1d' : $('#botInterval').value,
      speed: +$('#botSpeed').value,
      capital: num('#botCapital', 0),
      fee: Math.max(0, num('#botFee', 0)) / 100,
      sl: Math.max(0, num('#botSL', 0)) / 100,
      tp: Math.max(0, num('#botTP', 0)) / 100,
      pretrain: $('#botPretrain').checked,
      learnTf: $('#botLearnTf').value,
      risk: $('#botRisk').value,
      years: +$('#botYears').value || 1,
    };
  }

  async function start(e) {
    if (e) e.preventDefault();
    if (S && S.running) return;
    const f = readForm();
    if (!f.item) { flash('Önce bir varlık seçin.'); return; }
    if (!(f.capital > 0)) { flash('Geçerli bir sermaye girin.'); return; }
    if (f.mode === 'live' && f.item.kind !== 'crypto') { flash('Canlı mod yalnızca kripto paralarda kullanılabilir.'); return; }

    stopTimers();
    S = {
      ...f,
      code: f.item.code,
      name: f.item.name,
      cur: currencyOf(f.item),
      cash: f.capital,
      qty: 0,
      entry: null,
      entryCost: 0,
      armed: true,
      wins: 0,
      losses: 0,
      trades: [],
      markers: [],
      equity: [],
      closes: [],
      times: [],
      running: true,
      status: 'Hazırlanıyor…',
      startedAt: Date.now(),
      analysis: null,
    };
    setFormRunning(true);
    renderAll();

    try {
      if (S.mode === 'live') {
        await warmLive();
        const live = PP.items.get(S.symbol);
        S.lastPrice = live && isFinite(live.price) ? live.price : last(S.closes);
        S.lastTime = Date.now();
        S.startPrice = S.lastPrice;
        S.bhQty = (S.capital * (1 - S.fee)) / S.startPrice;
        S.firstT = S.lastTime;
        pushEquity(S.lastTime);
        decide(S.lastPrice, S.lastTime); // ilk analiz: kapanmış mumlara göre hemen karar
        pushEquity(S.lastTime);
        save();
        connectLive();
        tickTimer = setInterval(renderStatus, 1000);
      } else if (S.mode === 'learn') {
        await prepareLearn();
        startLearn();
      } else {
        let data;
        let warm = WARMUP;
        if (S.strategy === 'signal') {
          // Varlığa özel sinyal: günlük mumlar, seçilen süre + 330 günlük ısınma
          warm = SIG().WARM;
          if (f.item.kind === 'crypto') {
            data = (await klinesRange(S.symbol, '1d', Date.now() - (S.years * 365 + warm + 5) * 864e5)).filter((k) => k[2] < Date.now()).map((k) => [k[0], k[1]]);
          } else {
            const all = await stockHist(f.item);
            const from = all.findIndex((p) => p[0] >= Date.now() - S.years * 365 * 864e5);
            data = all.slice(Math.max(0, (from < 0 ? 0 : from) - warm));
          }
          if (data.length < warm + 5) throw new Error('Bu sinyal için yeterli geçmiş veri yok (en az ~1 yıl ısınma gerekiyor).');
          let btcUp = null;
          if (SIG().DEFS[S.symbol].btc) {
            const b = (await klinesRange('BTCUSDT', '1d', data[0][0] - 60 * 864e5)).filter((k) => k[2] < Date.now());
            btcUp = SIG().btcTrend(data.map((p) => p[0]), b);
          }
          S.sig = SIG().compute(S.symbol, data.map((p) => p[1]), btcUp);
        } else if (f.item.kind === 'crypto') data = await PP.klines(S.symbol, '1h', 1000);
        else {
          // Seçilen süre + göstergelerin ısınması kadar günlük kapanış
          const all = await stockHist(f.item);
          const from = all.findIndex((p) => p[0] >= Date.now() - S.years * 365 * 864e5);
          data = all.slice(Math.max(0, (from < 0 ? 0 : from) - WARMUP));
        }
        if (data.length < warm + 5) throw new Error('Bu varlık için yeterli geçmiş veri yok.');
        S.data = data;
        for (let i = 0; i < warm; i++) pushBar(data[i][0], data[i][1]);
        S.idx = warm;
        S.lastPrice = last(S.closes);
        S.lastTime = last(S.times);
        S.startPrice = S.lastPrice;
        S.bhQty = (S.capital * (1 - S.fee)) / S.startPrice;
        S.firstT = S.lastTime;
        pushEquity(S.lastTime);
        decide(S.lastPrice, S.lastTime);
        startReplay();
      }
    } catch (err) {
      finish(`Başlatılamadı: ${err.message || err}`);
      return;
    }
    renderAll();
  }

  function stopTimers() {
    closeWS();
    clearInterval(replayTimer); replayTimer = null;
    clearInterval(tickTimer); tickTimer = null;
  }

  function finish(msg) {
    if (!S) return;
    stopTimers();
    S.running = false;
    S.stoppedAt = Date.now();
    S.endMsg = msg;
    if (S.lastTime) pushEquity(S.lastTime);
    save();
    setFormRunning(false);
    renderAll();
  }

  function stop() {
    if (!S || !S.running) return;
    finish(`Bot kullanıcı tarafından durduruldu. ${S.qty > 0 ? 'Açık pozisyon son fiyattan değerleniyor.' : 'Tüm sermaye nakitte.'}`);
  }

  function reset() {
    if (S && S.running && !confirm('Bot çalışıyor. Durdurup sıfırlansın mı?')) return;
    stopTimers();
    S = null;
    clearSaved();
    setFormRunning(false);
    renderAll();
  }

  async function resume(saved) {
    S = { ...saved, item: PP.items.get(saved.symbol) };
    if (!S.running) { setFormRunning(false); renderAll(); return; }
    setFormRunning(true);
    S.resumed = true;
    try {
      await warmLive();
      connectLive();
      tickTimer = setInterval(renderStatus, 1000);
    } catch (e) {
      S.conn = false;
      setTimeout(() => { if (S && S.running) resume(S); }, 15000);
    }
    renderAll();
  }

  /* ---------- Form ---------- */
  function setFormRunning(on) {
    $('#botForm').querySelectorAll('input, select').forEach((el) => { el.disabled = on; });
    $('#botStart').disabled = on;
    $('#botStop').disabled = !on;
    $('#bot').classList.toggle('running', on);
    if (!on) syncMode();
  }
  let flashTimer;
  function flash(msg) {
    const el = $('#botMsg');
    el.textContent = msg;
    el.hidden = false;
    clearTimeout(flashTimer);
    flashTimer = setTimeout(() => { el.hidden = true; }, 5000);
  }

  let capitalTouched = false;
  function syncMode() {
    const it = PP.items.get($('#botAsset').value);
    const isCrypto = it && it.kind === 'crypto';
    const liveRadio = document.querySelector('input[name="botMode"][value="live"]');
    const replayRadio = document.querySelector('input[name="botMode"][value="replay"]');
    liveRadio.disabled = !isCrypto || (S && S.running);
    if (!isCrypto && liveRadio.checked) replayRadio.checked = true;
    const mode = document.querySelector('input[name="botMode"]:checked').value;
    // Strateji listesi: seçilen varlığın kendi sinyali varsa en üstte (varlık değişince otomatik seçilir)
    const sym = $('#botAsset').value;
    const sigDef = SIG() && SIG().DEFS[sym];
    const stSel = $('#botStrategy');
    if (stSel.dataset.asset !== sym) {
      const prevVal = stSel.value;
      stSel.replaceChildren(...(sigDef ? [h('option', { value: 'signal', text: `★ ${sigDef.name}${sigDef.btc ? ' + BTC trendi' : ''} (bu varlığa özel)` })] : []),
        ...Object.entries(STRATEGIES).map(([id, s]) => h('option', { value: id, text: s.name })));
      stSel.value = sigDef ? 'signal' : (prevVal && prevVal !== 'signal' ? prevVal : 'combo');
      stSel.dataset.asset = sym;
    }
    const isSig = stSel.value === 'signal';
    $('#botIntervalField').hidden = mode !== 'live' || isSig;
    $('#botSpeedField').hidden = mode === 'live';
    $('#botPretrainField').hidden = mode !== 'learn';
    $('#botRiskField').hidden = mode !== 'learn';
    const risk = $('#botRisk').value;
    $('#botRiskHint').textContent = risk === 'low' ? 'Az ama seçici işlem: sinyaller filtrelerden geçmeden alım yapılmaz.'
      : isCrypto
        ? (risk === 'mid' ? 'Kaufman kapısı gevşer (ER > 0,3), günlük trend ve Supertrend onayı aranmaz: işlem sayısı yaklaşık iki katına çıkar.'
          : 'Kapı ve filtreler kapalı, oy %50\'yi geçince alır, altına inince satar: işlem sayısı yaklaşık üç katına çıkar, düşüşler derinleşir.')
        : (risk === 'mid' ? 'Oy %45\'i geçince alır, %40\'a inince satar: işlem sayısı yaklaşık iki katına çıkar.'
          : 'Oy %50\'yi geçince alır, altına inince satar: işlem sayısı yaklaşık üç katına çıkar.');
    $('#botLearnTfField').hidden = !(mode === 'learn' && isCrypto);
    $('#botYearsField').hidden = !(mode === 'learn' || (mode === 'replay' && (!isCrypto || isSig)));
    const yrs = +$('#botYears').value || 1;
    $('#botStrategyField').hidden = mode === 'learn';
    $('#botStratDesc').hidden = mode === 'learn';
    $('#botModeHint').textContent = mode === 'learn'
      ? `${yrs} yıl önceki güne gider ve bugüne kadar ${isCrypto ? 'mum mum' : 'gün gün'} ilerler; hiçbir an geleceği görmez. 7 strateji (2'si Kaufman), kendi kendine öğrenen bir ML modeli ve ${isCrypto ? '"Nakit"' : '"Al ve tut"'} seçeneğini uzman olarak dinler, her birinin gerçekleşen başarısına göre güvenini günceller ve ağırlıklı oylamayla alıp satar. ${isCrypto ? 'Kriptoda alımlar ayrıca Kaufman rejim kapısından (ER > 0,4 ve fiyat KAMA üstünde) , günlük trend onayından (günlük kapanış 50 günlük ortalamanın üstünde) ve Supertrend(10,3) onayından geçer.' : 'Bu varlıkta günlük mumlar kullanılır. Bot "varsayılan olarak yatırımda" çalışır: oy %50\'yi geçince alır, ancak oy %20\'ye inince satar; böylece yükselen hisselerde trendin dışında kalmaz.'} Sonunda bugün ne kadar kazanmış olacağını hesaplar.`
      : mode === 'live'
      ? (isSig ? 'Gerçek zamanlı Binance fiyatlarıyla çalışır. Sinyal günlük mumlarla tasarlandığı için günde bir kez, günlük kapanışta (03:00 TSİ) karar verir; zarar durdur / kâr al anlık izlenir. Sayfa yenilense de kaldığı yerden sürer.'
        : 'Gerçek zamanlı Binance fiyatlarıyla çalışır; her mum kapanışında analiz yapıp karar verir. Siz durdurana kadar devam eder; sayfa yenilense de kaldığı yerden sürer.')
      : isCrypto && isSig
        ? `Son ${yrs} yılın günlük mumlarını hızlandırılmış oynatır (sinyal günlük mumla tasarlandı); son günde bugünkü fiyata ulaşır.`
      : isCrypto
        ? 'Son ~41 günün saatlik mumlarını hızlandırılmış oynatır; son mumda bugünkü fiyata ulaşır.'
        : `Son ${yrs} yılın günlük kapanışlarını hızlandırılmış oynatır; son günde bugünkü fiyata ulaşır. (Canlı mod yalnızca kripto paralarda: borsa verisi 15 dakikada bir güncellenir.)`;
    const cur = currencyOf(it);
    $('#botCurLabel').textContent = `(${cur})`;
    if (!capitalTouched) $('#botCapital').value = cur === 'TRY' ? 100000 : 10000;
    $('#botStratDesc').textContent = isSig
      ? `${sigDef.rule} Pozisyonu kısmi tutabilir (örn. %50). İleriye yürüyen testte (her yıl yalnızca geçmişle ayarlanarak): ${sigDef.oos}. Not: buradaki ayarlar bugüne kadarki tüm veriyle seçildi; bu yüzden geri test sonucu iyimserdir, gerçekçi beklenti ileriye yürüyen test değeridir.`
      : STRATEGIES[$('#botStrategy').value].desc;
  }

  function fillAssets() {
    const sel = $('#botAsset');
    const current = sel.value || (S && S.symbol) || 'BTCUSDT';
    const groups = PP.groups();
    if (!groups.length) return;
    sel.replaceChildren(...groups.map((g) => {
      const og = h('optgroup', { label: g.title });
      g.keys.forEach((k) => {
        const it = PP.items.get(k);
        if (it && (it.kind === 'crypto' || (it.hist && it.hist.length > WARMUP))) og.append(h('option', { value: k, text: `${it.code} · ${it.name}` }));
      });
      return og;
    }).filter((og) => og.children.length));
    if (PP.items.has(current)) sel.value = current;
    syncMode();
  }

  /* ---------- Çizim ---------- */
  let renderQueued = false;
  let lastChartDraw = 0;
  function scheduleRender() {
    if (renderQueued) return;
    renderQueued = true;
    requestAnimationFrame(() => {
      renderQueued = false;
      renderKpis();
      renderStatus();
      renderAnalysis();
      const now = performance.now();
      if (now - lastChartDraw > 350 || !S || !S.running) {
        lastChartDraw = now;
        renderCharts();
        renderTrades();
      }
      renderLearn();
    });
  }
  function renderAll() {
    lastChartDraw = 0;
    lastWeightDraw = 0;
    renderKpis(); renderStatus(); renderAnalysis(); renderCharts(); renderTrades(); renderLearn();
    $('#botEmpty').hidden = !!S;
    $('#botDash').hidden = !S;
  }

  function kpi(label, val, sub, tone, big) {
    return h('div', { class: `kpi${big ? ' big' : ''}` },
      h('div', { class: 'kpi-label', text: label }),
      h('div', { class: `kpi-val ${tone || ''}`, text: val }),
      sub ? h('div', { class: 'kpi-sub', text: sub }) : null);
  }

  function renderKpis() {
    if (!S || !S.lastPrice || !S.bhQty) { $('#botKpis').replaceChildren(); return; }
    const v = value();
    const pnl = v - S.capital;
    const pnlPct = (v / S.capital - 1) * 100;
    const bh = bhValue();
    const vsBh = (v / bh - 1) * 100;
    const closed = S.wins + S.losses;
    const tone = (x) => (x > 0 ? 'up' : x < 0 ? 'down' : '');
    $('#botKpis').replaceChildren(
      kpi('Portföyün şu anki değeri', money(v), `Başlangıç: ${money(S.capital)}`, '', true),
      kpi('Toplam kâr / zarar', `${pnl >= 0 ? '+' : '−'}${money(Math.abs(pnl))}`, pctFmt(pnlPct), tone(pnl)),
      kpi('Al ve tut olsaydı', money(bh), `Bot ${vsBh >= 0 ? 'önde' : 'geride'}: ${pctFmt(vsBh)}`),
      kpi('Pozisyon', S.qty > 0 ? `${qtyFmt(S.qty)} ${S.code}` : 'Nakitte',
        S.qty > 0 ? `Giriş ${PP.fmtNum(S.entry, S.item)} · ${pctFmt((S.lastPrice / S.entry - 1) * 100)}` : `Nakit: ${money(S.cash)}`),
      kpi('İşlemler', `${S.trades.length}`, closed ? `Kazanan ${S.wins}/${closed} (%${nf(0).format((S.wins / closed) * 100)})` : 'Kapanmış işlem yok'),
    );
  }

  function renderStatus() {
    const el = $('#botStatus');
    if (!S) { el.replaceChildren(); return; }
    const strat = S.mode === 'learn' ? `Öğrenen bot (9 uzman${S.L && S.L.profile.gate ? ' + Kaufman rejim kapısı' : ''}${S.L && S.L.dUp ? ' + günlük trend' : ''}${S.L && S.L.stUp ? ' + Supertrend' : ''}${S.L && S.L.profile.risk !== 'low' ? ` · risk: ${RISK[S.L.profile.risk].label}` : ''})` : stratName();
    let text;
    let cls;
    if (S.running && S.mode === 'live') {
      const secs = S.nextClose ? Math.max(0, Math.round((S.nextClose - (Date.now() + skew)) / 1000)) : null;
      const two = (x) => String(x).padStart(2, '0');
      const cd = secs == null ? '' : ` · sonraki analiz ${secs >= 3600 ? `${Math.floor(secs / 3600)} sa ${two(Math.floor((secs % 3600) / 60))} dk` : `${Math.floor(secs / 60)}:${two(secs % 60)}`}`;
      cls = S.conn ? 'live' : 'warn';
      text = `${S.conn ? 'Canlı çalışıyor' : 'Bağlanıyor…'} · ${S.code} · ${INTERVAL_LABEL[S.interval]} mumlar${cd} · son fiyat ${PP.fmtNum(S.lastPrice, S.item)}`;
    } else if (S.running && S.mode === 'learn' && S.L) {
      cls = 'live';
      const pre = S.idx < S.L.startIdx;
      const date = S.lastTime ? PP.dtDate.format(S.lastTime) : '';
      text = pre
        ? `Ön eğitim (işlem yok, yalnızca öğreniyor) · ${S.code} · ${TF_LABEL[S.learnTf] || ''} mumlar · ${date} · ${S.idx}/${S.L.startIdx} mum`
        : `Öğrenerek işlem yapıyor · ${S.code} · ${TF_LABEL[S.learnTf] || ''} mumlar · ${date} · ${S.idx - S.L.startIdx}/${S.data.length - S.L.startIdx} mum`;
    } else if (S.running) {
      cls = 'live';
      const total = S.data ? S.data.length - WARMUP : 0;
      const done = S.data ? S.idx - WARMUP : 0;
      text = `Geri test oynatılıyor · ${S.code} · ${S.lastTime ? PP.dtDate.format(S.lastTime) : ''} · ${done}/${total} mum`;
    } else {
      cls = 'stopped';
      text = S.endMsg || 'Durduruldu.';
    }
    el.className = `bot-status ${cls}`;
    el.replaceChildren(h('span', { class: 'dot' }), h('span', { text }), h('span', { class: 'muted', text: ` · ${strat}` }));
  }

  function renderAnalysis() {
    const box = $('#botAnalysis');
    if (!S || !S.analysis) { box.replaceChildren(); return; }
    const a = S.analysis;
    box.replaceChildren(
      h('div', { class: `bot-decision ${a.tone || ''}` },
        h('span', { class: 'muted', text: `Son analiz${a.t ? ` (${(S.mode === 'live' || S.item.kind === 'crypto' ? PP.dtFull : PP.dtDate).format(a.t)})` : ''}: ` }), a.text),
      h('div', { class: 'chips' }, a.chips.map((c) => h('span', { class: `chip ${c.tone || ''}` }, h('span', { class: 'muted', text: `${c.label} ` }), c.value))),
    );
  }

  function renderTrades() {
    const tb = $('#botTrades');
    if (!S || !S.trades.length) {
      tb.replaceChildren(h('tr', null, h('td', { colspan: 6, class: 'empty', text: S ? 'Henüz işlem yok; bot sinyal bekliyor.' : '' })));
      return;
    }
    const intraday = S.mode === 'live' || (S.item && S.item.kind === 'crypto');
    tb.replaceChildren(...S.trades.slice(-150).reverse().map((t) => h('tr', null,
      h('td', { text: intraday ? PP.dtFull.format(t.t) : PP.dtDate.format(t.t) }),
      h('td', null, h('span', { class: `tside ${t.side === 'AL' ? 'up' : 'down'}`, text: t.side === 'AL' ? '▲ AL' : '▼ SAT' })),
      h('td', { class: 'num', text: PP.fmtNum(t.price, S.item) }),
      h('td', { class: 'num', text: money(t.amount) }),
      h('td', { class: `num ${t.pnl == null ? '' : t.pnl >= 0 ? 'up' : 'down'}`, text: t.pnl == null ? '—' : `${t.pnl >= 0 ? '+' : '−'}${money(Math.abs(t.pnl))} (${pctFmt(t.pnlPct)})` }),
      h('td', { class: 'reason', text: t.reason }))));
  }

  function renderCharts() {
    if (!S || !S.times.length) {
      $('#botPriceChart').replaceChildren();
      $('#botEqChart').replaceChildren();
      return;
    }
    let n = Math.min(S.times.length, S.mode === 'live' ? 240 : 400);
    if (S.mode === 'learn' && S.firstT) {
      // Öğrenen mod: işlem döneminin tamamı + başlangıçtan önce kısa bir bağlam
      const k = S.times.findIndex((t) => t >= S.firstT);
      n = k < 0 ? Math.min(S.times.length, 400) : S.times.length - Math.max(0, k - 60);
    }
    const pricePts = [];
    for (let i = S.times.length - n; i < S.times.length; i++) pricePts.push([S.times[i], S.closes[i]]);
    if (S.mode === 'live' && S.lastTime && S.lastTime > last(pricePts)[0]) pricePts.push([S.lastTime, S.lastPrice]);
    const from = pricePts[0][0];
    lineChart($('#botPriceChart'), {
      series: [{ name: 'Fiyat', pts: pricePts, cls: 's-price' }],
      markers: S.markers.filter((m) => m.t >= from),
      fmt: (v) => PP.fmtNum(v, S.item),
      startT: S.firstT,
      intraday: S.mode === 'live' || S.item.kind === 'crypto',
    });
    const eq = S.equity.slice();
    if (S.running && S.mode === 'live' && S.lastTime > last(eq)[0]) eq.push([S.lastTime, value(), bhValue()]);
    lineChart($('#botEqChart'), {
      series: [
        { name: 'Bot', pts: eq.map((e) => [e[0], e[1]]), cls: 's-bot' },
        { name: 'Al ve tut', pts: eq.map((e) => [e[0], e[2]]), cls: 's-bh' },
      ],
      fmt: money,
      baseline: S.capital,
      intraday: S.mode === 'live' || S.item.kind === 'crypto',
    });
  }

  function niceTicks(min, max, count) {
    const span = max - min || Math.abs(max) || 1;
    const raw = span / count;
    const mag = 10 ** Math.floor(Math.log10(raw));
    const f = raw / mag;
    const step = (f < 1.5 ? 1 : f < 3 ? 2 : f < 7 ? 5 : 10) * mag;
    const out = [];
    for (let v = Math.ceil(min / step) * step; v <= max + step * 1e-9; v += step) out.push(+v.toPrecision(12));
    return out;
  }

  // Tek eksenli çizgi grafiği: artı imleç + tüm serileri listeleyen ipucu + al/sat işaretleri
  const DT_MONTH_YEAR = new Intl.DateTimeFormat('tr-TR', { month: 'short', year: 'numeric' }); // çok yıllı grafiklerin ekseni
  function lineChart(box, { series, markers = [], fmt, baseline, startT, intraday }) {
    const pts0 = series[0].pts;
    if (!pts0.length) { box.replaceChildren(); return; }
    const W = Math.max(260, box.clientWidth);
    const H = box.clientHeight || 220;
    const pad = { l: 6, r: 78, t: 12, b: 24 };
    let x0 = pts0[0][0];
    let x1 = last(pts0)[0];
    if (x1 === x0) { x0 -= 60e3; x1 += 60e3; }
    let y0 = Infinity;
    let y1 = -Infinity;
    for (const s of series) for (const [, v] of s.pts) { if (v < y0) y0 = v; if (v > y1) y1 = v; }
    for (const m of markers) { if (m.v < y0) y0 = m.v; if (m.v > y1) y1 = m.v; }
    if (baseline != null) { y0 = Math.min(y0, baseline); y1 = Math.max(y1, baseline); }
    const yp = (y1 - y0) * 0.1 || Math.abs(y1) * 0.005 || 1;
    y0 -= yp; y1 += yp;
    const X = (t) => pad.l + ((t - x0) / (x1 - x0)) * (W - pad.l - pad.r);
    const Y = (v) => pad.t + (1 - (v - y0) / (y1 - y0)) * (H - pad.t - pad.b);

    const svg = sv('svg', { width: W, height: H, viewBox: `0 0 ${W} ${H}`, role: 'img' });
    for (const v of niceTicks(y0, y1, 4)) {
      const y = Y(v);
      if (y < pad.t - 1 || y > H - pad.b + 1) continue;
      svg.append(sv('line', { x1: pad.l, x2: W - pad.r, y1: y, y2: y, class: 'grid' }));
      const tx = sv('text', { x: W - pad.r + 8, y: y + 4, class: 'axis' });
      tx.textContent = fmt(v);
      svg.append(tx);
    }
    const span = x1 - x0;
    const fx = (t) => (span <= 2 * 864e5 ? PP.dtTime.format(t) : span > 400 * 864e5 ? DT_MONTH_YEAR.format(t) : PP.dtDay.format(t));
    const nX = W < 460 ? 3 : 5;
    for (let i = 0; i < nX; i++) {
      const t = x0 + (span * i) / (nX - 1);
      const tx = sv('text', { x: X(t), y: H - 6, class: 'axis', 'text-anchor': i === 0 ? 'start' : i === nX - 1 ? 'end' : 'middle' });
      tx.textContent = fx(t);
      svg.append(tx);
    }
    if (baseline != null) svg.append(sv('line', { x1: pad.l, x2: W - pad.r, y1: Y(baseline), y2: Y(baseline), class: 'base' }));
    if (startT && startT > x0 && startT < x1) {
      // ısınma bölgesi (botun başlamadan önceki veriler)
      svg.append(sv('rect', { x: pad.l, y: pad.t, width: X(startT) - pad.l, height: H - pad.t - pad.b, class: 'warm' }));
    }
    for (const s of series.slice().reverse()) {
      const d = s.pts.map((p, i) => `${i ? 'L' : 'M'}${X(p[0]).toFixed(1)},${Y(p[1]).toFixed(1)}`).join('');
      svg.append(sv('path', { d, class: `bl ${s.cls}` }));
    }
    for (const m of markers) {
      const x = X(m.t);
      const y = Y(m.v);
      const d = m.side === 'buy'
        ? `M${x},${y + 4}l6,10h-12z`
        : `M${x},${y - 4}l6,-10h-12z`;
      svg.append(sv('path', { d, class: `mk ${m.side === 'buy' ? 'up' : 'down'}` }));
    }
    const xh = sv('line', { y1: pad.t, y2: H - pad.b, class: 'xh', visibility: 'hidden' });
    const dots = series.map((s) => sv('circle', { r: 4, class: `dot ${s.cls}`, visibility: 'hidden' }));
    svg.append(xh, ...dots);
    const tip = h('div', { class: 'tip', hidden: true });
    box.replaceChildren(svg, tip);

    const nearest = (pts, t) => {
      let lo = 0;
      let hi = pts.length - 1;
      while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (pts[mid][0] < t) lo = mid; else hi = mid; }
      return Math.abs(pts[lo][0] - t) <= Math.abs(pts[hi][0] - t) ? lo : hi;
    };
    svg.addEventListener('pointermove', (e) => {
      const rect = svg.getBoundingClientRect();
      const px = ((e.clientX - rect.left) * W) / rect.width;
      const t = x0 + ((px - pad.l) / (W - pad.l - pad.r)) * (x1 - x0);
      const i0 = nearest(pts0, t);
      const tt = pts0[i0][0];
      const cx = X(tt);
      xh.setAttribute('x1', cx); xh.setAttribute('x2', cx); xh.setAttribute('visibility', 'visible');
      const rows = [];
      series.forEach((s, k) => {
        const p = s.pts[nearest(s.pts, tt)];
        dots[k].setAttribute('cx', X(p[0])); dots[k].setAttribute('cy', Y(p[1])); dots[k].setAttribute('visibility', 'visible');
        rows.push(h('div', { class: 'tip-row' }, h('i', { class: `key ${s.cls}` }), h('strong', { text: fmt(p[1]) }), h('span', { text: ` ${s.name}` })));
      });
      const mk = markers.find((m) => Math.abs(X(m.t) - cx) < 3);
      if (mk) rows.push(h('div', { class: `tip-row ${mk.side === 'buy' ? 'up' : 'down'}`, text: mk.side === 'buy' ? '▲ Alım yapıldı' : '▼ Satış yapıldı' }));
      tip.replaceChildren(...rows, h('span', { class: 'tip-date', text: intraday ? PP.dtFull.format(tt) : PP.dtDate.format(tt) }));
      tip.hidden = false;
      const tw = tip.offsetWidth;
      tip.style.left = `${Math.max(0, Math.min(W - tw, cx + (cx > W / 2 ? -tw - 12 : 12)))}px`;
    });
    svg.addEventListener('pointerleave', () => {
      xh.setAttribute('visibility', 'hidden');
      dots.forEach((d) => d.setAttribute('visibility', 'hidden'));
      tip.hidden = true;
    });
  }

  /* ---------- Başlatma ---------- */
  function init() {
    $('#botStrategy').replaceChildren(...Object.entries(STRATEGIES).map(([id, s]) => h('option', { value: id, text: s.name })));
    $('#botStrategy').value = 'combo';
    $('#botStrategy').dataset.asset = '';
    $('#botForm').addEventListener('submit', start);
    $('#botStop').addEventListener('click', stop);
    $('#botReset').addEventListener('click', reset);
    $('#botAsset').addEventListener('change', syncMode);
    $('#botStrategy').addEventListener('change', syncMode);
    $('#botYears').addEventListener('change', syncMode);
    $('#botRisk').addEventListener('change', syncMode);
    document.querySelectorAll('input[name="botMode"]').forEach((r) => r.addEventListener('change', syncMode));
    $('#botCapital').addEventListener('input', () => { capitalTouched = true; });
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && S && S.running && document.activeElement && $('#bot').contains(document.activeElement)) stop();
    });
    $('#dBot').addEventListener('click', () => {
      const key = PP.state.selected;
      if (!(S && S.running) && PP.items.has(key)) {
        $('#botAsset').value = key;
        syncMode();
      }
      $('#bot').scrollIntoView({ behavior: 'smooth', block: 'start' });
    });
    let lastW = 0;
    new ResizeObserver((entries) => {
      const w = Math.round(entries[0].contentRect.width);
      if (w !== lastW) { lastW = w; renderCharts(); }
    }).observe($('#botPriceChart'));

    let first = true;
    document.addEventListener('pp:data', () => {
      if (!(S && S.running)) fillAssets();
      if (S && S.item == null) S.item = PP.items.get(S.symbol);
      if (first) {
        first = false;
        let saved = null;
        try { saved = JSON.parse(localStorage.getItem(LS_KEY) || 'null'); } catch (e) { /* bozuk kayıt */ }
        if (saved && saved.symbol && PP.items.has(saved.symbol)) {
          $('#botAsset').value = saved.symbol;
          resume(saved);
          return;
        }
      }
      if (!S) renderAll();
    });
    if (PP.groups().length) document.dispatchEvent(new CustomEvent('pp:data'));
    renderAll();
  }

  PP.lineChart = lineChart; // Hisse rotasyonu (assets/rotation.js) da kullanır
  init();
})();
