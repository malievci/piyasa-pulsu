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
  if (!PP) return;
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
    const perTick = Math.max(1, Math.round(S.speed / 30));
    const delay = Math.max(16, 1000 / Math.min(S.speed, 30));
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
    $('#botSpeedField').hidden = mode !== 'replay';
    $('#botModeHint').textContent = mode === 'live'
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
    });
  }
  function renderAll() {
    lastChartDraw = 0;
    renderKpis(); renderStatus(); renderAnalysis(); renderCharts(); renderTrades();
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
    if (!S || !S.lastPrice) { $('#botKpis').replaceChildren(); return; }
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
    const strat = STRATEGIES[S.strategy].name;
    let text;
    let cls;
    if (S.running && S.mode === 'live') {
      const secs = S.nextClose ? Math.max(0, Math.round((S.nextClose - (Date.now() + skew)) / 1000)) : null;
      const cd = secs == null ? '' : ` · sonraki analiz ${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, '0')}`;
      cls = S.conn ? 'live' : 'warn';
      text = `${S.conn ? 'Canlı çalışıyor' : 'Bağlanıyor…'} · ${S.code} · ${INTERVAL_LABEL[S.interval]} mumlar${cd} · son fiyat ${PP.fmtNum(S.lastPrice, S.item)}`;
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
      h('td', null, h('span', { class: `side ${t.side === 'AL' ? 'up' : 'down'}`, text: t.side === 'AL' ? '▲ AL' : '▼ SAT' })),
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
