/* Piyasa Pulsu: istemci uygulaması
 *
 * Veri kaynakları:
 *  - data/markets.json: GitHub Actions'ın Yahoo Finance'ten ürettiği dosya
 *    (endeksler, döviz, emtia, BIST ve ABD hisseleri; 1 yıllık günlük kapanış)
 *  - Binance herkese açık piyasa verisi: kripto fiyatları (REST + WebSocket ile canlı)
 *  - Frankfurter (ECB): döviz çevirici kurları
 */
'use strict';
(() => {
  const DATA_URL = 'data/markets.json';
  const BN = 'https://data-api.binance.vision/api/v3';
  const BN_WS = 'wss://data-stream.binance.vision/stream?streams=';
  const FX_API = ['https://api.frankfurter.dev/v1', 'https://api.frankfurter.app'];

  const COINS = [
    ['BTCUSDT', 'BTC', 'Bitcoin'], ['ETHUSDT', 'ETH', 'Ethereum'], ['BNBUSDT', 'BNB', 'BNB'],
    ['SOLUSDT', 'SOL', 'Solana'], ['XRPUSDT', 'XRP', 'XRP'], ['DOGEUSDT', 'DOGE', 'Dogecoin'],
    ['ADAUSDT', 'ADA', 'Cardano'], ['TRXUSDT', 'TRX', 'TRON'], ['AVAXUSDT', 'AVAX', 'Avalanche'],
    ['LINKUSDT', 'LINK', 'Chainlink'],
  ];
  const HERO = ['XU100.IS', 'USDTRY=X', 'EURTRY=X', 'GRAM-ALTIN', 'BZ=F', 'BTCUSDT'];
  const TAPE = ['XU100.IS', 'XU030.IS', '^GSPC', '^IXIC', '^GDAXI', 'USDTRY=X', 'EURTRY=X', 'EURUSD=X',
    'GC=F', 'GRAM-ALTIN', 'BZ=F', 'BTCUSDT', 'ETHUSDT', 'SOLUSDT', 'THYAO.IS', 'ASELS.IS', 'NVDA', 'AAPL'];
  const MOVER_GROUPS = ['bist', 'us', 'crypto'];
  const DEFAULT_SELECTED = 'XU100.IS';

  const RANGES = {
    yahoo: [['1A', 30], ['3A', 91], ['6A', 182], ['YB', 'ytd'], ['1Y', 366], ['2Y', 731]],
    crypto: [['1G', '15m', 96], ['7G', '1h', 168], ['1A', '4h', 180], ['3A', '1d', 90], ['1Y', '1d', 365]],
  };
  const RANGE_LABEL = { '1G': '1 gün', '7G': '7 gün', '1A': '1 ay', '3A': '3 ay', '6A': '6 ay', 'YB': 'yıl başından beri', '1Y': '1 yıl', '2Y': '2 yıl' };

  const state = {
    items: new Map(),
    groups: [],
    updated: null,
    marketsOk: null,
    cryptoOk: null,
    wsLive: false,
    tab: 'indices',
    sort: null,
    query: '',
    selected: null,
    range: { yahoo: '3A', crypto: '7G' },
    chartToken: 0,
  };
  const klineCache = new Map();
  const $ = (sel, root = document) => root.querySelector(sel);

  /* ---------- DOM yardımcıları ---------- */
  function h(tag, attrs, ...kids) {
    const el = document.createElement(tag);
    if (attrs) {
      for (const [k, v] of Object.entries(attrs)) {
        if (v == null || v === false) continue;
        if (k === 'class') el.className = v;
        else if (k === 'text') el.textContent = v;
        else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
        else el.setAttribute(k, v === true ? '' : v);
      }
    }
    for (const kid of kids.flat()) {
      if (kid == null || kid === false) continue;
      el.append(kid.nodeType ? kid : document.createTextNode(String(kid)));
    }
    return el;
  }
  const SVGNS = 'http://www.w3.org/2000/svg';
  function sv(tag, attrs) {
    const el = document.createElementNS(SVGNS, tag);
    for (const [k, v] of Object.entries(attrs || {})) el.setAttribute(k, v);
    return el;
  }

  /* ---------- Biçimlendirme ---------- */
  const nfCache = new Map();
  function nf(d) {
    let f = nfCache.get(d);
    if (!f) {
      f = new Intl.NumberFormat('tr-TR', { minimumFractionDigits: d, maximumFractionDigits: d });
      nfCache.set(d, f);
    }
    return f;
  }
  const compact = new Intl.NumberFormat('tr-TR', { notation: 'compact', maximumFractionDigits: 2 });
  function decimals(v, it) {
    const a = Math.abs(v);
    if (it && it.group === 'fx') return a >= 100 ? 2 : 4;
    if (a >= 1) return it && it.kind === 'crypto' && a < 10 ? 4 : 2;
    return a >= 0.01 ? 4 : 6;
  }
  function fmtNum(v, it) {
    if (v == null || !isFinite(v)) return '—';
    return nf(decimals(v, it)).format(v);
  }
  function fmtPrice(v, it) {
    const n = fmtNum(v, it);
    if (n === '—' || !it.unit) return n;
    return it.unit === '₺' ? `${n} ₺` : `${it.unit}${n}`;
  }
  function fmtPct(p, signed = true) {
    if (p == null || !isFinite(p)) return '—';
    const sign = signed ? (p > 0 ? '+' : p < 0 ? '−' : '') : '';
    return `${sign}%${nf(2).format(Math.abs(p))}`;
  }
  const dir = (p) => (p > 0.0005 ? 'up' : p < -0.0005 ? 'down' : 'flat');
  const arrow = (p) => (dir(p) === 'up' ? '▲ ' : dir(p) === 'down' ? '▼ ' : '');
  const dtDay = new Intl.DateTimeFormat('tr-TR', { day: 'numeric', month: 'short' });
  const dtMonth = new Intl.DateTimeFormat('tr-TR', { month: 'short', year: '2-digit' });
  const dtTime = new Intl.DateTimeFormat('tr-TR', { hour: '2-digit', minute: '2-digit' });
  const dtFull = new Intl.DateTimeFormat('tr-TR', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
  const dtDate = new Intl.DateTimeFormat('tr-TR', { day: 'numeric', month: 'long', year: 'numeric' });
  function ago(ms) {
    const m = Math.round((Date.now() - ms) / 60000);
    if (m < 1) return 'az önce';
    if (m < 60) return `${m} dk önce`;
    const hrs = Math.round(m / 60);
    if (hrs < 48) return `${hrs} sa önce`;
    return `${Math.round(hrs / 24)} gün önce`;
  }

  /* ---------- Canlı değer öğeleri ---------- */
  function livePrice(it, cls = '') {
    return h('span', { class: cls, 'data-key': it.key, 'data-live': 'price', 'data-v': it.price, text: fmtPrice(it.price, it) });
  }
  function liveChg(it, cls = 'chg') {
    const el = h('span', { class: cls, 'data-key': it.key, 'data-live': 'chg' });
    setChg(el, it.chgPct);
    return el;
  }
  function setChg(el, p) {
    el.textContent = arrow(p) + fmtPct(p, false);
    el.classList.remove('up', 'down', 'flat');
    el.classList.add(dir(p));
  }
  let liveQueued = false;
  function queueLive() {
    if (liveQueued) return;
    liveQueued = true;
    requestAnimationFrame(updateLive);
  }
  function updateLive() {
    liveQueued = false;
    document.querySelectorAll('[data-live]').forEach((el) => {
      const it = state.items.get(el.dataset.key);
      if (!it) return;
      if (el.dataset.live === 'price') {
        const text = fmtPrice(it.price, it);
        if (el.textContent === text) return;
        const before = parseFloat(el.dataset.v);
        el.textContent = text;
        el.dataset.v = it.price;
        if (isFinite(before) && before !== it.price) {
          el.classList.remove('flash-up', 'flash-down');
          void el.offsetWidth; // animasyonu yeniden başlat
          el.classList.add(it.price > before ? 'flash-up' : 'flash-down');
        }
      } else {
        setChg(el, it.chgPct);
      }
    });
  }

  /* ---------- Mini grafik ---------- */
  function spark(pts, w, hgt) {
    const svg = sv('svg', { viewBox: `0 0 ${w} ${hgt}`, width: w, height: hgt, class: 'spark', 'aria-hidden': 'true', preserveAspectRatio: 'none' });
    if (!pts || pts.length < 2) return svg;
    const vs = pts.map((p) => p[1]);
    let mn = Math.min(...vs);
    let mx = Math.max(...vs);
    if (mx === mn) { mx += 1; mn -= 1; }
    const n = pts.length;
    const d = vs.map((v, i) => `${i ? 'L' : 'M'}${(1 + (i / (n - 1)) * (w - 2)).toFixed(1)},${(hgt - 2 - ((v - mn) / (mx - mn)) * (hgt - 4)).toFixed(1)}`).join('');
    svg.append(sv('path', { d, class: vs[n - 1] >= vs[0] ? 'up' : 'down', 'vector-effect': 'non-scaling-stroke' }));
    return svg;
  }
  const sparkData = (it) => (it.kind === 'crypto' ? it.hist : it.hist.slice(-23));

  /* ---------- Veri yükleme ---------- */
  async function loadMarkets() {
    try {
      const r = await fetch(`${DATA_URL}?t=${Date.now()}`, { cache: 'no-store' });
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      const d = await r.json();
      state.updated = d.updated ? new Date(d.updated).getTime() : null;
      const groups = [];
      for (const g of d.groups || []) {
        groups.push({ id: g.id, title: g.title, keys: g.items.map((x) => x.symbol) });
        for (const x of g.items) {
          state.items.set(x.symbol, {
            ...x,
            key: x.symbol,
            group: g.id,
            kind: 'yahoo',
            time: x.time * 1000,
            hist: (x.hist || []).map(([t, v]) => [t * 1000, v]),
          });
        }
      }
      state.groups = groups.concat({ id: 'crypto', title: 'Kripto', keys: COINS.map((c) => c[0]) });
      state.marketsOk = true;
    } catch (e) {
      console.warn('markets.json yüklenemedi:', e);
      state.marketsOk = false;
      if (!state.groups.length) state.groups = [{ id: 'crypto', title: 'Kripto', keys: COINS.map((c) => c[0]) }];
    }
  }

  function cryptoItem(sym) {
    let it = state.items.get(sym);
    if (!it) {
      const c = COINS.find((x) => x[0] === sym);
      it = { key: sym, symbol: sym, code: c[1], name: c[2], unit: '$', group: 'crypto', kind: 'crypto', hist: [], exchange: 'Binance · USDT paritesi' };
      state.items.set(sym, it);
    }
    return it;
  }

  async function loadCrypto() {
    try {
      const syms = encodeURIComponent(JSON.stringify(COINS.map((c) => c[0])));
      const r = await fetch(`${BN}/ticker/24hr?symbols=${syms}`);
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      for (const t of await r.json()) {
        Object.assign(cryptoItem(t.symbol), {
          price: +t.lastPrice, prev: +t.openPrice, chgPct: +t.priceChangePercent,
          dayHigh: +t.highPrice, dayLow: +t.lowPrice, volume: +t.quoteVolume, time: t.closeTime,
        });
      }
      state.cryptoOk = true;
    } catch (e) {
      console.warn('Kripto verisi alınamadı:', e);
      state.cryptoOk = false;
    }
  }

  async function klines(sym, interval, limit) {
    const r = await fetch(`${BN}/klines?symbol=${sym}&interval=${interval}&limit=${limit}`);
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    return (await r.json()).map((k) => [k[0], +k[4]]);
  }

  // Binance mumlarını sayfalayarak çeker: [açılış zamanı, kapanış] (yalnızca kapanmış mumlar)
  async function klinesFrom(sym, interval, fromMs) {
    const out = [];
    let t = fromMs;
    for (let guard = 0; guard < 100; guard++) {
      const r = await fetch(`${BN}/klines?symbol=${sym}&interval=${interval}&startTime=${t}&limit=1000`);
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      const rows = await r.json();
      for (const k of rows) if (k[6] < Date.now()) out.push([k[0], +k[4]]);
      if (rows.length < 1000) break;
      t = rows[rows.length - 1][0] + 1;
    }
    return out;
  }

  // Geri testler için uzun geçmiş (data/hist/<sembol>.json, son 7 yıl). Yoksa null döner;
  // çağıran markets.json'daki 2 yıllık geçmişe düşer.
  const longCache = new Map();
  const histFile = (sym) => `${sym.replace(/[^A-Za-z0-9]/g, '_')}.json`;
  function longHist(key) {
    if (!longCache.has(key)) {
      longCache.set(key, fetch(`data/hist/${histFile(key)}`, { cache: 'no-cache' })
        .then((r) => (r.ok ? r.json() : null))
        .then((d) => (d && d.hist && d.hist.length ? { hist: d.hist.map(([t, v]) => [t * 1000, v]), vol: d.vol || null } : null))
        .catch(() => null));
    }
    return longCache.get(key);
  }

  async function loadCryptoSparks() {
    await Promise.all(COINS.map(async ([sym]) => {
      try { cryptoItem(sym).hist = await klines(sym, '1h', 168); } catch (e) { /* mini grafik olmadan devam */ }
    }));
  }

  let wsRetry = 0;
  function startWS() {
    if (!('WebSocket' in window)) return;
    let ws;
    try {
      ws = new WebSocket(BN_WS + COINS.map((c) => `${c[0].toLowerCase()}@miniTicker`).join('/'));
    } catch (e) { return; }
    ws.onopen = () => { wsRetry = 0; state.wsLive = true; renderStatus(); };
    ws.onmessage = (ev) => {
      let m;
      try { m = JSON.parse(ev.data).data; } catch (e) { return; }
      if (!m || !m.s) return;
      const it = state.items.get(m.s);
      if (!it || it.kind !== 'crypto') return;
      const p = +m.c;
      const o = +m.o;
      Object.assign(it, { price: p, prev: o, chgPct: o ? (p / o - 1) * 100 : it.chgPct, dayHigh: +m.h, dayLow: +m.l, volume: +m.q, time: m.E });
      queueLive();
    };
    ws.onerror = () => ws.close();
    ws.onclose = () => {
      state.wsLive = false;
      renderStatus();
      setTimeout(startWS, Math.min(60000, 2000 * 2 ** wsRetry++));
    };
  }

  /* ---------- Durum ---------- */
  function renderStatus() {
    const box = $('#status');
    const parts = [];
    let cls = 'error';
    if (state.updated) {
      parts.push(`Piyasa verisi: ${dtTime.format(state.updated)} (${ago(state.updated)})`);
      cls = Date.now() - state.updated > 6 * 3600e3 ? 'warn' : 'ok';
    } else if (state.marketsOk === false) {
      parts.push('Piyasa verisi yüklenemedi');
    }
    if (state.wsLive) { parts.unshift('Kripto canlı'); cls = cls === 'error' ? 'warn' : 'live'; }
    else if (state.cryptoOk) parts.unshift('Kripto: 30 sn');
    box.className = `status ${cls}`;
    $('.status-text', box).textContent = parts.join(' · ') || 'Yükleniyor…';
    box.title = state.updated ? `Son güncelleme: ${dtFull.format(state.updated)}` : '';
  }

  /* ---------- Şerit ve öne çıkanlar ---------- */
  function renderTape() {
    const items = TAPE.map((k) => state.items.get(k)).filter((it) => it && it.price != null);
    const make = (it, hidden) => h('button', {
      class: 'tape-item', type: 'button', tabindex: hidden ? '-1' : null, 'aria-hidden': hidden ? 'true' : null,
      onclick: () => select(it.key, true),
    }, h('span', { class: 'code', text: it.code }), livePrice(it), liveChg(it));
    $('#tape').replaceChildren(...items.map((it) => make(it, false)), ...items.map((it) => make(it, true)));
  }

  function renderHero() {
    const cards = HERO.map((k) => state.items.get(k)).filter(Boolean).map((it) => h('button', {
      class: `card hero-card${it.key === state.selected ? ' sel' : ''}`, type: 'button', 'data-hero': it.key,
      onclick: () => select(it.key, true),
    },
    h('span', { class: 'label' }, h('span', { text: it.name }), h('span', { class: 'muted', text: it.kind === 'crypto' ? '24 sa' : 'Günlük' })),
    livePrice(it, 'price'),
    liveChg(it, 'chg'),
    spark(sparkData(it), 160, 34)));
    $('#hero').replaceChildren(...cards);
  }

  /* ---------- Sekmeler ve tablo ---------- */
  function renderTabs() {
    const tabs = state.groups.map((g) => h('button', {
      class: 'tab', role: 'tab', type: 'button', 'aria-selected': String(g.id === state.tab && !state.query),
      onclick: () => {
        state.tab = g.id;
        state.query = '';
        $('#search').value = '';
        renderTabs();
        renderTable();
      },
    }, g.title));
    $('#tabs').replaceChildren(...tabs);
  }

  const norm = (s) => (s || '').toLocaleLowerCase('tr-TR').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/ı/g, 'i');
  function renderTable() {
    let rows;
    const note = $('#tableNote');
    if (state.query) {
      const q = norm(state.query);
      rows = [...state.items.values()].filter((it) => norm(`${it.code} ${it.name} ${it.key}`).includes(q));
      note.textContent = `Tüm piyasalarda "${state.query}" araması: ${rows.length} sonuç`;
    } else {
      const g = state.groups.find((x) => x.id === state.tab) || state.groups[0];
      rows = g ? g.keys.map((k) => state.items.get(k)).filter(Boolean) : [];
      note.textContent = state.tab === 'crypto'
        ? 'Kripto fiyatları USDT cinsindendir; değişim son 24 saatlik.'
        : 'Değişim, bir önceki işlem gününün kapanışına göredir. Veriler gecikmeli olabilir.';
    }
    if (state.sort) {
      const { key, dir: d } = state.sort;
      rows = rows.slice().sort((a, b) => {
        if (key === 'name') return d * a.code.localeCompare(b.code, 'tr');
        return d * ((a[key] ?? -Infinity) - (b[key] ?? -Infinity));
      });
    }
    document.querySelectorAll('.mtable th[data-sort]').forEach((th) => {
      th.setAttribute('aria-sort', state.sort && state.sort.key === th.dataset.sort ? (state.sort.dir > 0 ? 'ascending' : 'descending') : 'none');
    });
    $('#sparkHead').textContent = !state.query && state.tab === 'crypto' ? 'Son 7 gün' : 'Son 1 ay';

    const tbody = $('#tbody');
    if (!rows.length) {
      const msg = state.query ? 'Sonuç bulunamadı.'
        : state.marketsOk === false && state.tab !== 'crypto' ? 'Piyasa verisi yüklenemedi. GitHub Actions iş akışının en az bir kez çalıştığından emin olun.'
          : 'Yükleniyor…';
      tbody.replaceChildren(h('tr', null, h('td', { colspan: 4, class: 'empty', text: msg })));
      return;
    }
    tbody.replaceChildren(...rows.map((it) => h('tr', {
      tabindex: '0', class: it.key === state.selected ? 'sel' : null, 'data-row': it.key,
      onclick: () => select(it.key, true),
      onkeydown: (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); select(it.key, true); } },
    },
    h('td', null, h('div', { class: 'asset' },
      h('span', { class: 'code' }, it.code, it.stale ? h('span', { class: 'tag', title: 'Son çalıştırmada alınamadı; son bilinen değer gösteriliyor', text: 'eski' }) : null),
      h('span', { class: 'aname', text: it.name }))),
    h('td', { class: 'num price-cell' }, livePrice(it)),
    h('td', { class: 'num' }, liveChg(it, 'chg pill')),
    h('td', { class: 'spark-col' }, spark(sparkData(it), 100, 28)))));
  }

  /* ---------- Günün hareketlileri ---------- */
  function renderMovers() {
    const pool = [...state.items.values()].filter((it) => MOVER_GROUPS.includes(it.group) && isFinite(it.chgPct) && !it.stale);
    const sorted = pool.slice().sort((a, b) => b.chgPct - a.chgPct);
    const li = (it) => h('li', null, h('button', { type: 'button', onclick: () => select(it.key, true) },
      h('span', null, h('span', { class: 'm-code', text: it.code }), h('span', { class: 'm-name', text: it.name })),
      liveChg(it, 'chg')));
    $('#gainers').replaceChildren(...sorted.filter((x) => x.chgPct > 0).slice(0, 5).map(li));
    $('#losers').replaceChildren(...sorted.filter((x) => x.chgPct < 0).reverse().slice(0, 5).map(li));
  }

  /* ---------- Detay ve grafik ---------- */
  function select(key, scroll) {
    const it = state.items.get(key);
    if (!it) return;
    state.selected = key;
    if (scroll || state.items.has(decodeURIComponent(location.hash.slice(1)))) {
      try { history.replaceState(null, '', `#${encodeURIComponent(key)}`); } catch (e) { /* file:// */ }
    }
    document.querySelectorAll('tr[data-row]').forEach((tr) => tr.classList.toggle('sel', tr.dataset.row === key));
    document.querySelectorAll('[data-hero]').forEach((b) => b.classList.toggle('sel', b.dataset.hero === key));
    renderDetail();
    if (scroll && window.matchMedia('(max-width: 960px)').matches) {
      $('#detail').scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  }

  async function getSeries(it, range) {
    if (it.kind === 'yahoo') {
      const r = RANGES.yahoo.find((x) => x[0] === range);
      const from = r[1] === 'ytd' ? new Date(new Date().getFullYear(), 0, 1).getTime() : Date.now() - r[1] * 864e5;
      const pts = it.hist.filter((p) => p[0] >= from);
      if (r[0] === '2Y') return it.hist;
      return pts.length >= 2 ? pts : it.hist.slice(-Math.max(2, pts.length + 1));
    }
    const r = RANGES.crypto.find((x) => x[0] === range);
    const ck = `${it.key}|${range}`;
    const hit = klineCache.get(ck);
    if (hit && Date.now() - hit.t < 60e3) return hit.pts;
    const pts = await klines(it.key, r[1], r[2]);
    klineCache.set(ck, { t: Date.now(), pts });
    return pts;
  }

  async function renderDetail() {
    const it = state.items.get(state.selected);
    if (!it) return;
    const range = state.range[it.kind];

    $('#dName').textContent = it.name;
    $('#dSub').textContent = [it.code, it.exchange].filter(Boolean).join(' · ');
    $('#dPrice').replaceChildren(livePrice(it, 'big'));
    $('#dChg').replaceChildren(liveChg(it, 'chg'), h('span', { class: 'muted', text: it.kind === 'crypto' ? ' 24 saat' : ' günlük' }));

    $('#ranges').replaceChildren(...RANGES[it.kind].map(([id]) => h('button', {
      class: 'range', type: 'button', 'aria-pressed': String(id === range), title: RANGE_LABEL[id],
      onclick: () => { state.range[it.kind] = id; renderDetail(); },
    }, id)));

    const box = $('#chart');
    const token = ++state.chartToken;
    if (it.kind === 'crypto' && !klineCache.has(`${it.key}|${range}`)) {
      box.replaceChildren(h('div', { class: 'chart-msg', text: 'Grafik yükleniyor…' }));
    }
    let pts;
    try {
      pts = await getSeries(it, range);
    } catch (e) {
      if (token === state.chartToken) box.replaceChildren(h('div', { class: 'chart-msg', text: 'Grafik verisi alınamadı.' }));
      return;
    }
    if (token !== state.chartToken) return;
    if (it.kind === 'crypto' && pts.length && isFinite(it.price)) {
      pts = pts.slice();
      pts[pts.length - 1] = [pts[pts.length - 1][0], it.price];
    }
    chartState = { pts, it, range };
    drawChart();
    renderStats(it, pts, range);
  }

  function renderStats(it, pts, range) {
    const vs = pts.map((p) => p[1]);
    const first = vs[0];
    const last = vs[vs.length - 1];
    const periodChg = first ? (last / first - 1) * 100 : null;
    const usdtry = state.items.get('USDTRY=X');
    const rows = [];
    const add = (label, value, cls) => rows.push(h('div', null, h('dt', { text: label }), h('dd', { class: cls, text: value })));

    add(it.kind === 'crypto' ? '24 sa önce' : 'Önceki kapanış', fmtPrice(it.prev, it));
    add(`Değişim (${RANGE_LABEL[range]})`, arrow(periodChg) + fmtPct(periodChg, false), dir(periodChg));
    if (isFinite(it.dayLow) && isFinite(it.dayHigh) && it.dayLow != null) {
      add(it.kind === 'crypto' ? '24 sa aralık' : 'Gün aralığı', `${fmtNum(it.dayLow, it)} – ${fmtNum(it.dayHigh, it)}`);
    }
    add('Dönem en yüksek', fmtPrice(Math.max(...vs), it));
    add('Dönem en düşük', fmtPrice(Math.min(...vs), it));
    if (it.high52 != null) add('52 hafta aralığı', `${fmtNum(it.low52, it)} – ${fmtNum(it.high52, it)}`);
    if (it.volume) add('24 sa hacim', `$${compact.format(it.volume)}`);
    if (it.unit === '$' && usdtry && usdtry.price) add('TL karşılığı', `${fmtNum(it.price * usdtry.price, { kind: 'yahoo' })} ₺`);
    add('Veri zamanı', it.time ? `${dtFull.format(it.time)}${it.stale ? ' (eski)' : ''}` : '—');
    $('#dStats').replaceChildren(...rows);
  }

  let chartState = null;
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

  function drawChart() {
    const box = $('#chart');
    if (!chartState) return;
    const { pts, it } = chartState;
    if (!pts || pts.length < 2) {
      box.replaceChildren(h('div', { class: 'chart-msg', text: 'Bu aralık için yeterli veri yok.' }));
      return;
    }
    const W = Math.max(260, box.clientWidth);
    const H = box.clientHeight || 260;
    const pad = { l: 6, r: 62, t: 12, b: 24 };
    const xs = pts.map((p) => p[0]);
    const ys = pts.map((p) => p[1]);
    const x0 = xs[0];
    const x1 = xs[xs.length - 1];
    let y0 = Math.min(...ys);
    let y1 = Math.max(...ys);
    const yp = (y1 - y0) * 0.08 || Math.abs(y1) * 0.01 || 1;
    y0 -= yp; y1 += yp;
    const X = (t) => pad.l + ((t - x0) / (x1 - x0 || 1)) * (W - pad.l - pad.r);
    const Y = (v) => pad.t + (1 - (v - y0) / (y1 - y0)) * (H - pad.t - pad.b);
    const trend = ys[ys.length - 1] >= ys[0] ? 'up' : 'down';
    const gid = `g${Math.random().toString(36).slice(2, 8)}`;

    const svg = sv('svg', { width: W, height: H, viewBox: `0 0 ${W} ${H}`, class: trend, role: 'img', 'aria-label': `${it.name} fiyat grafiği` });
    const defs = sv('defs');
    const grad = sv('linearGradient', { id: gid, x1: 0, y1: 0, x2: 0, y2: 1 });
    grad.append(sv('stop', { offset: '0%', 'stop-color': 'currentColor', 'stop-opacity': '0.20' }),
      sv('stop', { offset: '100%', 'stop-color': 'currentColor', 'stop-opacity': '0' }));
    defs.append(grad);
    svg.append(defs);

    for (const v of niceTicks(y0, y1, 4)) {
      const y = Y(v);
      if (y < pad.t - 1 || y > H - pad.b + 1) continue;
      svg.append(sv('line', { x1: pad.l, x2: W - pad.r, y1: y, y2: y, class: 'grid' }));
      const t = sv('text', { x: W - pad.r + 8, y: y + 4, class: 'axis' });
      t.textContent = fmtNum(v, it);
      svg.append(t);
    }
    const span = x1 - x0;
    const fmtX = (t) => (span <= 2 * 864e5 ? dtTime.format(t) : span <= 200 * 864e5 ? dtDay.format(t) : dtMonth.format(t));
    const nX = W < 420 ? 3 : 5;
    for (let i = 0; i < nX; i++) {
      const t = x0 + (span * i) / (nX - 1);
      const tx = sv('text', { x: X(t), y: H - 6, class: 'axis', 'text-anchor': i === 0 ? 'start' : i === nX - 1 ? 'end' : 'middle' });
      tx.textContent = fmtX(t);
      svg.append(tx);
    }

    const line = pts.map((p, i) => `${i ? 'L' : 'M'}${X(p[0]).toFixed(1)},${Y(p[1]).toFixed(1)}`).join('');
    svg.append(sv('line', { x1: pad.l, x2: W - pad.r, y1: Y(ys[0]), y2: Y(ys[0]), class: 'base' }));
    svg.append(sv('path', { d: `${line}L${X(x1).toFixed(1)},${H - pad.b}L${X(x0).toFixed(1)},${H - pad.b}Z`, fill: `url(#${gid})` }));
    svg.append(sv('path', { d: line, class: 'line' }));

    const xh = sv('line', { y1: pad.t, y2: H - pad.b, class: 'xh', visibility: 'hidden' });
    const dot = sv('circle', { r: 4.5, class: 'dot', visibility: 'hidden' });
    svg.append(xh, dot);

    const tip = h('div', { class: 'tip', hidden: true });
    const tipVal = h('strong');
    const tipSub = h('span');
    tip.append(tipVal, tipSub);
    box.replaceChildren(svg, tip);

    let idx = -1;
    const intraday = span <= 8 * 864e5 && it.kind === 'crypto';
    function show(i) {
      idx = Math.max(0, Math.min(pts.length - 1, i));
      const [t, v] = pts[idx];
      const cx = X(t);
      const cy = Y(v);
      xh.setAttribute('x1', cx); xh.setAttribute('x2', cx);
      dot.setAttribute('cx', cx); dot.setAttribute('cy', cy);
      xh.setAttribute('visibility', 'visible');
      dot.setAttribute('visibility', 'visible');
      tipVal.textContent = fmtPrice(v, it);
      const ch = ys[0] ? (v / ys[0] - 1) * 100 : 0;
      tipSub.textContent = `${intraday ? dtFull.format(t) : dtDate.format(t)} · ${fmtPct(ch)}`;
      tip.hidden = false;
      const tw = tip.offsetWidth;
      tip.style.left = `${Math.max(0, Math.min(W - tw, cx + (cx > W / 2 ? -tw - 12 : 12)))}px`;
    }
    function hide() {
      idx = -1;
      xh.setAttribute('visibility', 'hidden');
      dot.setAttribute('visibility', 'hidden');
      tip.hidden = true;
    }
    function nearest(px) {
      let lo = 0;
      let hi = pts.length - 1;
      while (hi - lo > 1) {
        const mid = (lo + hi) >> 1;
        if (X(pts[mid][0]) < px) lo = mid; else hi = mid;
      }
      return Math.abs(X(pts[lo][0]) - px) <= Math.abs(X(pts[hi][0]) - px) ? lo : hi;
    }
    svg.addEventListener('pointermove', (e) => {
      const rect = svg.getBoundingClientRect();
      show(nearest(((e.clientX - rect.left) * W) / rect.width));
    });
    svg.addEventListener('pointerleave', hide);
    box.onkeydown = (e) => {
      if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
        e.preventDefault();
        show((idx < 0 ? pts.length - 1 : idx) + (e.key === 'ArrowLeft' ? -1 : 1));
      } else if (e.key === 'Escape') hide();
    };
    box.onblur = hide;
  }

  /* ---------- Döviz çevirici ---------- */
  const CUR_TR = {
    TRY: 'Türk Lirası', USD: 'ABD Doları', EUR: 'Euro', GBP: 'İngiliz Sterlini', CHF: 'İsviçre Frangı',
    JPY: 'Japon Yeni', CNY: 'Çin Yuanı', RUB: 'Rus Rublesi', SAR: 'Suudi Riyali', AED: 'BAE Dirhemi',
    CAD: 'Kanada Doları', AUD: 'Avustralya Doları', SEK: 'İsveç Kronu', NOK: 'Norveç Kronu',
    DKK: 'Danimarka Kronu', PLN: 'Polonya Zlotisi', HUF: 'Macar Forinti', CZK: 'Çek Korunası',
  };
  async function fxFetch(path) {
    for (const base of FX_API) {
      try {
        const r = await fetch(base + path);
        if (r.ok) return await r.json();
      } catch (e) { /* sıradaki sunucuyu dene */ }
    }
    throw new Error('Frankfurter erişilemedi');
  }
  async function initConverter() {
    const amount = $('#cvAmount');
    const from = $('#cvFrom');
    const to = $('#cvTo');
    const out = $('#cvOut');
    const note = $('#cvNote');
    let rates;
    try {
      const [names, latest] = await Promise.all([fxFetch('/currencies'), fxFetch('/latest?base=EUR')]);
      rates = { ...latest.rates, EUR: 1 };
      const codes = Object.keys(rates).sort((a, b) => {
        const pri = ['TRY', 'USD', 'EUR', 'GBP', 'CHF', 'JPY'];
        const pa = pri.indexOf(a);
        const pb = pri.indexOf(b);
        return (pa < 0 ? 99 : pa) - (pb < 0 ? 99 : pb) || a.localeCompare(b);
      });
      const opts = () => codes.map((c) => h('option', { value: c, title: CUR_TR[c] || names[c] || c, text: c }));
      from.replaceChildren(...opts());
      to.replaceChildren(...opts());
      from.value = 'USD';
      to.value = 'TRY';
      note.textContent = `Avrupa Merkez Bankası referans kuru · ${dtDate.format(new Date(latest.date))}`;
    } catch (e) {
      note.textContent = 'Kurlar şu anda alınamadı.';
      return;
    }
    const calc = () => {
      const a = parseFloat(String(amount.value).replace(',', '.'));
      if (!isFinite(a)) { out.textContent = '—'; return; }
      const v = (a / rates[from.value]) * rates[to.value];
      out.textContent = `${nf(v >= 100 ? 2 : 4).format(v)} ${to.value}`;
      out.title = `${CUR_TR[to.value] || to.value}`;
    };
    amount.addEventListener('input', calc);
    from.addEventListener('change', calc);
    to.addEventListener('change', calc);
    $('#cvSwap').addEventListener('click', () => {
      [from.value, to.value] = [to.value, from.value];
      calc();
    });
    calc();
  }

  /* ---------- Tema ---------- */
  function initTheme() {
    $('#themeBtn').addEventListener('click', () => {
      const root = document.documentElement;
      const cur = root.dataset.theme || (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light');
      const next = cur === 'dark' ? 'light' : 'dark';
      root.dataset.theme = next;
      try { localStorage.setItem('pp-theme', next); } catch (e) { /* gizli mod */ }
    });
  }

  /* ---------- Başlatma ---------- */
  function renderAll() {
    renderTabs();
    renderHero();
    renderTape();
    renderTable();
    renderMovers();
    renderStatus();
    if (!state.selected || !state.items.has(state.selected)) {
      const fromHash = decodeURIComponent(location.hash.slice(1));
      const key = state.items.has(fromHash) ? fromHash : state.items.has(DEFAULT_SELECTED) ? DEFAULT_SELECTED : state.items.keys().next().value;
      if (key) select(key, false);
    } else {
      renderDetail();
    }
    document.dispatchEvent(new CustomEvent('pp:data'));
  }

  function bindTable() {
    document.querySelectorAll('.mtable th[data-sort]').forEach((th) => {
      th.tabIndex = 0;
      const go = () => {
        const key = th.dataset.sort;
        if (!state.sort || state.sort.key !== key) state.sort = { key, dir: key === 'name' ? 1 : -1 };
        else if ((state.sort.dir === -1 && key !== 'name') || (state.sort.dir === 1 && key === 'name')) state.sort.dir *= -1;
        else state.sort = null;
        renderTable();
      };
      th.addEventListener('click', go);
      th.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); go(); } });
    });
    let timer;
    $('#search').addEventListener('input', (e) => {
      clearTimeout(timer);
      timer = setTimeout(() => {
        state.query = e.target.value.trim();
        renderTabs();
        renderTable();
      }, 120);
    });
  }

  async function init() {
    initTheme();
    bindTable();
    renderTable();
    initConverter();

    await Promise.all([loadMarkets(), loadCrypto().then(loadCryptoSparks)]);
    renderAll();
    startWS();

    let lastW = 0;
    new ResizeObserver((entries) => {
      const w = Math.round(entries[0].contentRect.width);
      if (w !== lastW) { lastW = w; drawChart(); }
    }).observe($('#chart'));

    // Yenileme döngüleri
    setInterval(async () => { await loadMarkets(); renderAll(); }, 5 * 60e3);
    setInterval(async () => {
      if (!state.wsLive) { await loadCrypto(); queueLive(); }
      renderMovers();
      renderStatus();
    }, 30e3);
    setInterval(async () => { await loadCryptoSparks(); renderHero(); if (state.tab === 'crypto') renderTable(); }, 10 * 60e3);
    document.addEventListener('visibilitychange', async () => {
      if (document.visibilityState === 'visible' && state.updated && Date.now() - state.updated > 10 * 60e3) {
        await loadMarkets();
        renderAll();
      }
    });
  }

  // Bot modülü (assets/bot.js) için ortak yardımcılar
  window.PP = {
    state,
    items: state.items,
    groups: () => state.groups,
    klines,
    klinesFrom,
    longHist,
    fmtNum,
    fmtPct,
    nf: (d) => nf(d),
    h,
    sv,
    dtFull,
    dtDate,
    dtDay,
    dtTime,
    BN_WS: 'wss://data-stream.binance.vision/ws/',
  };

  init();
})();
