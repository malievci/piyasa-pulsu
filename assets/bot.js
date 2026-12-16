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
  const INTERVAL_LABEL = { '1m': '1 dk', '5m': '5 dk', '15m': '15 dk', '1h': '1 saat' };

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
    S.cash = gross - fee;
    const pnl = S.cash - S.entryCost;
    S.trades.push({ t, side: 'SAT', price, qty: S.qty, amount: gross, fee, reason, pnl, pnlPct: (S.cash / S.entryCost - 1) * 100 });
    S.markers.push({ t, v: price, side: 'sell' });
    if (pnl > 0) S.wins++; else S.losses++;
    S.qty = 0;
    S.entry = null;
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

  function pushBar(t, close) {
    S.closes.push(close);
    S.times.push(t);
    if (S.closes.length > MAX_BARS) { S.closes.shift(); S.times.shift(); }
  }
  function pushEquity(t) {
    S.equity.push([t, value(), bhValue()]);
    if (S.equity.length > 3000) S.equity.splice(0, S.equity.length - 3000);
  }

  /* ---------- Canlı mod ---------- */
  async function warmLive() {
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
        decide(price, k.T);
        pushEquity(k.T);
        save();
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

  /* ---------- Öğrenen bot (1 yıl önceden bugüne, geleceği bilmeden) ----------
   * Altı "uzman" her gün pozisyon önerir: 5 kural tabanlı strateji + çevrimiçi
   * lojistik regresyon (ML). Bot, her uzmanın yakın geçmişteki GERÇEKLEŞEN getirisine
   * göre güven ağırlıklarını günceller (üstel unutmalı skor + softmax) ve ağırlıklı
   * oylamayla alır/satar. ML modeli her gün, bir önceki günkü tahmininin sonucunu
   * görerek (yalnızca geçmiş veriyle) kendini günceller. Hiçbir adımda gelecek veri
   * kullanılmaz: t günündeki karar yalnızca 0..t kapanışlarına dayanır.
   */
  const EXPERTS = [
    { id: 'sma', name: 'SMA kesişimi' },
    { id: 'rsi', name: 'RSI' },
    { id: 'macd', name: 'MACD' },
    { id: 'boll', name: 'Bollinger' },
    { id: 'combo', name: 'Karma skor' },
    { id: 'ml', name: 'Öğrenen model (ML)' },
  ];
  const LEARN = {
    decay: 0.97, // skor hafızası (~33 işlem günü yarı ömür)
    temp: 25, // skor farkının güvene etkisi
    lr: 0.05, // ML öğrenme hızı
    l2: 0.001, // ML düzenlileştirme
    buyAt: 0.55, // ağırlıklı oy eşiği: alım
    sellAt: 0.45, // ağırlıklı oy eşiği: satış
  };
  const NFEAT = 8;
  const sigmoid = (z) => 1 / (1 + Math.exp(-Math.max(-30, Math.min(30, z))));

  function learnFeatures(c) {
    const n = c.length;
    const p = c[n - 1];
    const ret = (k) => (n > k ? p / c[n - 1 - k] - 1 : 0);
    const r = last(rsiArr(c, 14));
    const { m, sig } = macdArr(c);
    const f9 = last(smaArr(c, 9));
    const s21 = last(smaArr(c, 21));
    const { up, lo } = bollArr(c);
    const pb = last(up) > last(lo) ? (p - last(lo)) / (last(up) - last(lo)) : 0.5;
    let vol = 0;
    if (n > 21) {
      const rs = [];
      for (let i = n - 20; i < n; i++) rs.push(c[i] / c[i - 1] - 1);
      const mu = rs.reduce((a, b) => a + b, 0) / rs.length;
      vol = Math.sqrt(rs.reduce((a, b) => a + (b - mu) ** 2, 0) / rs.length);
    }
    return [ret(1), ret(5), ret(20), (r - 50) / 50, ((last(m) - last(sig)) / p) * 100, f9 / s21 - 1, pb - 0.5, vol];
  }

  // Çevrimiçi standartlaştırma (Welford): yalnızca bugüne kadar görülen değerlerle
  function standardize(L, raw) {
    L.cnt++;
    const out = [];
    for (let k = 0; k < NFEAT; k++) {
      const x = isFinite(raw[k]) ? raw[k] : 0;
      const d = x - L.mean[k];
      L.mean[k] += d / L.cnt;
      L.m2[k] += d * (x - L.mean[k]);
      const sd = L.cnt > 2 ? Math.sqrt(L.m2[k] / (L.cnt - 1)) : 1;
      out.push(Math.max(-4, Math.min(4, sd > 0 ? (x - L.mean[k]) / sd : 0)));
    }
    out.push(1); // sabit terim
    return out;
  }

  async function prepareLearn() {
    let data;
    if (S.item.kind === 'crypto') {
      data = (await PP.klines(S.symbol, '1d', 1000)).slice(-731);
      data.pop(); // bugünkü mum henüz kapanmadı; yerine canlı fiyatı koy
      data.push([Date.now(), S.item.price || last(data)[1]]);
    } else {
      data = S.item.hist.slice();
    }
    const oneYearAgo = Date.now() - 365 * 864e5;
    let startIdx = data.findIndex((p) => p[0] >= oneYearAgo);
    if (startIdx < 0) throw new Error('Yeterli veri yok.');
    const minStart = WARMUP + 5;
    S.limitedPretrain = startIdx < 120;
    if (startIdx < minStart) startIdx = minStart;
    if (!S.pretrain) {
      // Ön eğitim kapalı: yalnızca göstergelerin ısınması için gereken kadar geçmiş
      const cut = Math.max(0, startIdx - WARMUP - 1);
      data = data.slice(cut);
      startIdx -= cut;
    }
    if (data.length - startIdx < 20) throw new Error('Bu varlık için yeterli geçmiş veri yok.');
    S.data = data;
    S.idx = 0;
    S.firstT = data[startIdx][0];
    S.L = {
      startIdx,
      w: new Array(NFEAT + 1).fill(0),
      mean: new Array(NFEAT).fill(0),
      m2: new Array(NFEAT).fill(0),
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
      tradeStarted: false,
    };
  }

  function learnStep() {
    const L = S.L;
    const i = S.idx;
    const [t, c] = S.data[i];
    const prevC = S.closes.length ? last(S.closes) : null;
    pushBar(t, c);
    S.lastPrice = c;
    S.lastTime = t;
    const trading = i >= L.startIdx;
    const learning = S.pretrain || trading;

    // 1) Dünkü kararların sonucunu gör ve öğren
    if (prevC != null && learning) {
      const r = c / prevC - 1;
      for (const e of EXPERTS) {
        const er = L.pos[e.id] * r;
        L.scores[e.id] = L.scores[e.id] * LEARN.decay + er;
        if (L.tradeStarted) L.exEq[e.id] *= 1 + er;
      }
      if (L.prevX) {
        const y = r > 0 ? 1 : 0;
        const hit = (L.prevP > 0.5) === (y === 1);
        L.total++; if (hit) L.hits++;
        if (L.tradeStarted) { L.tTotal++; if (hit) L.tHits++; }
        for (let k = 0; k <= NFEAT; k++) L.w[k] += LEARN.lr * ((y - L.prevP) * L.prevX[k] - LEARN.l2 * L.w[k]);
      }
    }
    if (S.closes.length < WARMUP) { S.idx++; return; }

    // 2) Uzmanların bugünkü görüşleri (yalnızca bugüne kadarki kapanışlar)
    const views = {};
    const setPos = (id, np) => {
      if (np !== L.pos[id]) {
        if (learning) L.scores[id] -= S.fee;
        if (L.tradeStarted) { L.exEq[id] *= 1 - S.fee; L.exTrades[id]++; }
      }
      L.pos[id] = np;
    };
    for (const e of EXPERTS) {
      if (e.id === 'ml') continue;
      const res = STRATEGIES[e.id].run(S.closes);
      views[e.id] = res;
      setPos(e.id, res.signal === 'buy' ? 1 : res.signal === 'sell' ? 0 : L.pos[e.id]);
    }
    const x = standardize(L, learnFeatures(S.closes));
    const p = sigmoid(L.w.reduce((a, wk, k) => a + wk * x[k], 0));
    if (learning) { L.prevX = x; L.prevP = p; }
    L.lastP = p;
    setPos('ml', L.total >= 10 && p > 0.5 ? 1 : 0);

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

    // 4) İşlem (yalnızca 1 yıl önceki başlangıçtan itibaren)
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
      let text;
      let tone = null;
      if (vote < LEARN.buyAt) S.armed = true;
      if (vote >= LEARN.buyAt && S.qty === 0 && S.armed) {
        buy(c, t, `${voteTxt} (en güvendikleri: ${backers})`);
        text = `ALDI: ${voteTxt}`; tone = 'up';
      } else if (vote <= LEARN.sellAt && S.qty > 0) {
        sell(c, t, `${voteTxt}; çoğunluk nakitte kalmayı öneriyor (${backers})`);
        text = `SATTI: ${voteTxt}`; tone = 'down';
      } else {
        text = S.qty > 0 ? `Pozisyonda kalıyor: ${voteTxt}` : `Nakitte bekliyor: ${voteTxt}`;
      }
      S.analysis = {
        t,
        text,
        tone,
        chips: EXPERTS.map((e) => ({
          label: e.id === 'ml' ? `ML (olasılık %${nf(0).format(p * 100)})` : e.name,
          value: `${L.pos[e.id] ? '▲ Al' : '■ Nakit'} · %${nf(0).format(L.weights[e.id] * 100)}`,
          tone: L.pos[e.id] ? 'up' : null,
        })),
      };
      pushEquity(t);
      L.weightHist.push([t, EXPERTS.map((e) => L.weights[e.id])]);
    }
    S.idx++;
  }

  function startLearn() {
    const instant = S.speed === 0;
    const perTick = instant ? 25 : Math.max(1, Math.round(S.speed / 30));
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
    const best = EXPERTS.slice().sort((a, b) => L.exEq[b.id] - L.exEq[a.id])[0];
    S.summary = {
      from: S.firstT,
      value: v,
      pct: (v / S.capital - 1) * 100,
      bh: bhValue(),
      bhPct: (bhValue() / S.capital - 1) * 100,
      best: best.name,
      bestValue: L.exEq[best.id],
    };
    finish(`Tamamlandı: 1 yıl önce başlasaydı bugün ${money(v)} olurdu (${pctFmt(S.summary.pct)}).`);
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
          h('li', null, 'En iyi tek strateji (sonradan bakınca): ', h('strong', { text: `${sm.best}: ${money(sm.bestValue)}` })),
          h('li', null, 'En büyük düşüş (maks. geri çekilme): ', h('strong', { text: pctFmt(maxDrawdown()) })),
          h('li', null, 'Model isabeti (işlem döneminde yön tahmini): ', h('strong', { text: L.tTotal ? `%${nf(1).format((L.tHits / L.tTotal) * 100)} (${L.tHits}/${L.tTotal})` : '—' }))),
        h('p', { class: 'muted', text: '"En iyi tek strateji" ancak geriye dönüp bakınca bilinebilir; bot o gün bunu bilmiyordu ve güvenini her gün yalnızca o güne kadar gördüklerine göre ayarladı.' }),
      );
    }
    $('#botMlAcc').textContent = L.total
      ? `ML isabeti: %${nf(1).format((L.hits / L.total) * 100)} (${L.total} günde öğrendi${L.tTotal ? `; işlem döneminde %${nf(1).format((L.tHits / L.tTotal) * 100)}` : ''})`
      : 'ML modeli henüz öğrenmeye başlamadı';
    $('#botExperts').replaceChildren(...EXPERTS.map((e, k) => {
      const w = L.weights[e.id] * 100;
      const exPct = (L.exEq[e.id] / S.capital - 1) * 100;
      return h('tr', null,
        h('td', null, h('span', { class: 'ex-name' }, h('i', { class: `sw c${k + 1}` }), e.name)),
        h('td', { class: L.pos[e.id] ? 'up' : 'flat', text: L.pos[e.id] ? '▲ Al' : '■ Nakitte' }),
        h('td', null, h('div', { class: 'wbar' }, h('span', { class: `c${k + 1}`, style: `width:${Math.max(1, w).toFixed(1)}%` }), h('b', { text: `%${nf(0).format(w)}` }))),
        h('td', { class: `num ${L.tradeStarted ? (exPct >= 0 ? 'up' : 'down') : ''}`, text: L.tradeStarted ? `${money(L.exEq[e.id])} (${pctFmt(exPct)})` : '—' }));
    }));
    $('#botWLegend').replaceChildren(...EXPERTS.map((e, k) => h('span', { class: 'lg' }, h('i', { class: `sw c${k + 1}` }), e.name)));
    if (performance.now() - lastWeightDraw > 350 || !S.running) {
      lastWeightDraw = performance.now();
      stackChart($('#botWChart'), L.weightHist);
    }
  }
  let lastWeightDraw = 0;

  // %100 yığılmış alan grafiği: uzman güven ağırlıklarının zaman içindeki payı
  function stackChart(box, hist) {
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
      svg.append(sv('path', { d: `${d}Z`, class: `area c${k + 1}` }));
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
      tx.textContent = PP.dtDay.format(t);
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
        h('i', { class: `sw c${k + 1}` }), h('strong', { text: `%${nf(0).format(hist[i][1][k] * 100)}` }), h('span', { text: ` ${ex.name}` }))),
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
      interval: $('#botInterval').value,
      speed: +$('#botSpeed').value,
      capital: num('#botCapital', 0),
      fee: Math.max(0, num('#botFee', 0)) / 100,
      sl: Math.max(0, num('#botSL', 0)) / 100,
      tp: Math.max(0, num('#botTP', 0)) / 100,
      pretrain: $('#botPretrain').checked,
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
        const data = f.item.kind === 'crypto' ? await PP.klines(S.symbol, '1h', 1000) : f.item.hist.slice();
        if (data.length < WARMUP + 5) throw new Error('Bu varlık için yeterli geçmiş veri yok.');
        S.data = data;
        for (let i = 0; i < WARMUP; i++) pushBar(data[i][0], data[i][1]);
        S.idx = WARMUP;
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
    $('#botIntervalField').hidden = mode !== 'live';
    $('#botSpeedField').hidden = mode === 'live';
    $('#botPretrainField').hidden = mode !== 'learn';
    $('#botStrategyField').hidden = mode === 'learn';
    $('#botStratDesc').hidden = mode === 'learn';
    $('#botModeHint').textContent = mode === 'learn'
      ? '1 yıl önceki güne gider ve bugüne kadar gün gün ilerler; hiçbir gün geleceği görmez. 5 strateji ile kendi kendine öğrenen bir ML modelini "uzman" olarak dinler, her birinin gerçekleşen başarısına göre güvenini günceller ve ağırlıklı oylamayla alıp satar. Sonunda bugün ne kadar kazanmış olacağını hesaplar.'
      : mode === 'live'
      ? 'Gerçek zamanlı Binance fiyatlarıyla çalışır; her mum kapanışında analiz yapıp karar verir. Siz durdurana kadar devam eder; sayfa yenilense de kaldığı yerden sürer.'
      : isCrypto
        ? 'Son ~41 günün saatlik mumlarını hızlandırılmış oynatır; son mumda bugünkü fiyata ulaşır.'
        : 'Son 1 yılın günlük kapanışlarını hızlandırılmış oynatır; son günde bugünkü fiyata ulaşır. (Canlı mod yalnızca kripto paralarda: borsa verisi 15 dakikada bir güncellenir.)';
    const cur = currencyOf(it);
    $('#botCurLabel').textContent = `(${cur})`;
    if (!capitalTouched) $('#botCapital').value = cur === 'TRY' ? 100000 : 10000;
    $('#botStratDesc').textContent = STRATEGIES[$('#botStrategy').value].desc;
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
    const strat = S.mode === 'learn' ? 'Öğrenen bot (6 uzman, ağırlıklı oylama)' : STRATEGIES[S.strategy].name;
    let text;
    let cls;
    if (S.running && S.mode === 'live') {
      const secs = S.nextClose ? Math.max(0, Math.round((S.nextClose - (Date.now() + skew)) / 1000)) : null;
      const cd = secs == null ? '' : ` · sonraki analiz ${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, '0')}`;
      cls = S.conn ? 'live' : 'warn';
      text = `${S.conn ? 'Canlı çalışıyor' : 'Bağlanıyor…'} · ${S.code} · ${INTERVAL_LABEL[S.interval]} mumlar${cd} · son fiyat ${PP.fmtNum(S.lastPrice, S.item)}`;
    } else if (S.running && S.mode === 'learn' && S.L) {
      cls = 'live';
      const pre = S.idx < S.L.startIdx;
      const date = S.lastTime ? PP.dtDate.format(S.lastTime) : '';
      text = pre
        ? `Ön eğitim (işlem yok, yalnızca öğreniyor) · ${S.code} · ${date} · ${S.idx}/${S.L.startIdx} gün`
        : `Öğrenerek işlem yapıyor · ${S.code} · ${date} · ${S.idx - S.L.startIdx}/${S.data.length - S.L.startIdx} gün`;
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
    const n = Math.min(S.times.length, S.mode === 'live' ? 240 : 400);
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
    const fx = (t) => (span <= 2 * 864e5 ? PP.dtTime.format(t) : PP.dtDay.format(t));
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
    $('#botForm').addEventListener('submit', start);
    $('#botStop').addEventListener('click', stop);
    $('#botReset').addEventListener('click', reset);
    $('#botAsset').addEventListener('change', syncMode);
    $('#botStrategy').addEventListener('change', syncMode);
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

  init();
})();
