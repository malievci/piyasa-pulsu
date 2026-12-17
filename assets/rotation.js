/* Piyasa Pulsu — Hisse Rotasyonu
 * Seçilen hisseler arasında momentum rotasyonu (yalnızca alım, açığa satış yok):
 * her yeniden dengeleme gününde son L işlem gününün getirisine göre en güçlü K hisse
 * eşit ağırlıkla tutulur, diğerleri satılır. Karşılaştırma: aynı hisselerin eşit
 * ağırlıkla alınıp tutulduğu sepet.
 * Varsayılanlar (6 aylık momentum, en güçlü 2 hisse, haftalık dengeleme, dip payı açık)
 * analysis/xrp/RAPOR.md 10. ve 11. bölümlerdeki 3 yıllık testlerle seçildi.
 * Dip payı: RSI 30'un altından dönen ve zirvesinden en çok düşmüş hisseye ayrı bir eşit pay.
 * Hacim onayı (isteğe bağlı): momentum seçimini OBV'si yükselen hisselerle sınırlar.
 * Kripto: BTC dominansına (alt/BTC endeksi) göre altcoin / BTC / nakit geçişi (bölüm 12). Geleceği görmez: t günündeki seçim yalnızca t'ye kadarki kapanışlarla yapılır.
 */
(() => {
  'use strict';
  const PP = window.PP;
  if (!PP) return;
  const { h } = PP;
  const $ = (s) => document.querySelector(s);
  const nf = PP.nf;
  const DAY = 864e5;
  const MARKETS = [['bist', 'BIST hisseleri'], ['us', 'ABD hisseleri'], ['crypto', 'Kripto (BTC dominansına göre)']];
  let market = 'bist';
  const picks = { bist: null, us: null, crypto: null }; // null = hepsi seçili
  let result = null;

  const groupOf = (id) => PP.groups().find((g) => g.id === id);
  const itemsOf = (id) => {
    const g = groupOf(id);
    if (!g) return [];
    if (id === 'crypto') return g.keys.map((k) => PP.items.get(k)).filter(Boolean);
    return g.keys.map((k) => PP.items.get(k)).filter((it) => it && it.hist && it.hist.length > 150);
  };
  const money = (v, unit) => (unit === '₺' ? `${nf(2).format(v)} ₺` : `${v < 0 ? '−' : ''}${unit || '$'}${nf(2).format(Math.abs(v))}`);
  const pct = (p) => PP.fmtPct(p * 100);
  const tone = (p) => (p > 0 ? 'up' : p < 0 ? 'down' : '');
  // dönem getirisinden yıllık bileşik ortalama
  const annual = (ret, from, to) => (1 + ret) ** (1 / Math.max(1 / 365, (to - from) / (365.25 * DAY))) - 1;
  const yearly = (r, ret) => (r.years > 1 ? ` · yıllık ${pct(annual(ret, r.from, r.to))}` : '');

  /* ---------- Hesap ---------- */
  // RSI(14), Wilder
  function rsi14(c) {
    const r = new Array(c.length).fill(NaN);
    let g = 0;
    let l = 0;
    for (let i = 1; i < c.length; i++) {
      const d = c[i] - c[i - 1];
      const up = Math.max(d, 0);
      const dn = Math.max(-d, 0);
      if (i <= 14) { g += up / 14; l += dn / 14; } else { g = (g * 13 + up) / 14; l = (l * 13 + dn) / 14; }
      if (i >= 14) r[i] = 100 - 100 / (1 + g / (l || 1e-12));
    }
    return r;
  }
  // Dipten dönüş sinyali: RSI 30'un altından yukarı dönünce açılır; RSI 70'i aşınca ya da 30 gün sonra kapanır
  function dipSignal(c) {
    const r = rsi14(c);
    const out = new Array(c.length).fill(false);
    let k = -1;
    for (let i = 15; i < c.length; i++) {
      if (k < 0 && r[i - 1] < 30 && r[i] >= 30) k = 0;
      else if (k >= 0) { k++; if (r[i] > 70 || k >= 30) k = -1; }
      out[i] = k >= 0;
    }
    return out;
  }
  // Hacim onayı: OBV (yükseliş günlerinin hacmi − düşüş günlerinin hacmi) kendi 50 günlük ortalamasının üstünde mi?
  function obvUp(c, v) {
    const obv = [0];
    for (let i = 1; i < c.length; i++) obv.push(obv[i - 1] + (c[i] > c[i - 1] ? v[i] : c[i] < c[i - 1] ? -v[i] : 0));
    let s = 0;
    return obv.map((x, i) => {
      s += x;
      if (i >= 50) s -= obv[i - 50];
      return i >= 49 && x > s / 50;
    });
  }

  function simulate(items, { L, K, R, fee, capital, dip, vol, years = 1 }) {
    // Ortak işlem günlerine hizala
    const maps = items.map((it) => new Map(it.hist.map(([t, v], j) => [Math.floor(t / DAY), [v, it.vol ? it.vol[j] || 0 : 0]])));
    const days = [...maps[0].keys()].filter((d) => maps.every((m) => m.has(d))).sort((a, b) => a - b);
    const px = maps.map((m) => days.map((d) => m.get(d)[0]));
    if (vol && !items.every((it) => it.vol)) throw new Error('Hacim verisi henüz yüklenmedi; hacim onayını kapatıp deneyin.');
    const dipOn = dip ? px.map(dipSignal) : null;
    const obvOn = vol ? px.map((c, k) => obvUp(c, days.map((d) => maps[k].get(d)[1]))) : null;
    const hi252 = (k, i) => Math.max(...px[k].slice(Math.max(0, i - 251), i + 1));
    const n = items.length;
    const N = days.length;
    const want = Date.now() - years * 365 * DAY;
    let a = days.findIndex((d) => d * DAY >= want);
    if (a < 0 || N - a < 20) throw new Error('Seçilen hisselerde bu süre için yeterli ortak veri yok.');
    const short = a < L || days[Math.max(a, L)] * DAY - want > 20 * DAY;
    if (short) a = L;
    if (N - a < 20) throw new Error(`${L} günlük momentum için yeterli geçmiş veri yok; daha kısa bir süre seçin.`);
    const mom = (k, i) => px[k][i] / px[k][i - L] - 1;

    // i günü kapanışında seçim: momentumda ilk K (hacim onayı açıksa önce onaylılar arasından),
    // dip payı açıksa dipten dönüş sinyali veren ve zirvesinden en çok düşmüş hisse ayrı bir pay alır
    function choose(i) {
      const rank = items.map((_, k) => [k, mom(k, i)]).sort((x, y) => y[1] - x[1]);
      const okRank = vol ? rank.filter(([k]) => obvOn[k][i]) : rank;
      const sel = okRank.slice(0, K).map(([k]) => k);
      for (const [k] of rank) { if (sel.length >= K) break; if (!sel.includes(k)) sel.push(k); }
      let dipK = -1;
      if (dip) {
        const c = items.map((_, k) => k).filter((k) => dipOn[k][i] && !sel.includes(k))
          .map((k) => [k, px[k][i] / hi252(k, i)]).sort((x, y) => x[1] - y[1]);
        if (c.length) dipK = c[0][0];
      }
      return { sel, dipK };
    }

    let w = new Array(n).fill(0);
    let eq = capital;
    let top = eq;
    let dd = 0;
    let feeSum = 0;
    let switches = 0;
    const eqS = [];
    const events = [];
    for (let i = a; i < N; i++) {
      if (i > a) {
        let r = 0;
        for (let k = 0; k < n; k++) r += w[k] * (px[k][i] / px[k][i - 1] - 1);
        eq *= 1 + r;
        for (let k = 0; k < n; k++) w[k] = (w[k] * px[k][i]) / px[k][i - 1] / (1 + r || 1);
      }
      if ((i - a) % R === 0) {
        const { sel, dipK } = choose(i);
        const all = dipK >= 0 ? [...sel, dipK] : sel;
        const nw = new Array(n).fill(0);
        all.forEach((k) => { nw[k] = 1 / all.length; });
        let tv = 0;
        for (let k = 0; k < n; k++) tv += Math.abs(nw[k] - w[k]);
        const cost = eq * fee * tv;
        eq -= cost;
        feeSum += cost;
        const prev = w.map((x, k) => (x > 1e-9 ? k : -1)).filter((k) => k >= 0);
        const out = prev.filter((k) => !all.includes(k));
        const inn = all.filter((k) => !prev.includes(k));
        if (inn.length) switches += inn.length;
        events.push({ t: days[i] * DAY, sel: all.map((k) => [k, mom(k, i)]), dipK, inn, out, value: eq });
        w = nw;
      }
      top = Math.max(top, eq);
      dd = Math.min(dd, eq / top - 1);
      eqS.push([days[i] * DAY, eq]);
    }
    // Eşit ağırlıklı sepet: başlangıçta alınıp tutulur (bir kez komisyon)
    const bhS = [];
    let bTop = 0;
    let bDd = 0;
    for (let i = a; i < N; i++) {
      let v = 0;
      for (let k = 0; k < n; k++) v += px[k][i] / px[k][a] / n;
      v *= capital * (1 - fee);
      bTop = Math.max(bTop, v);
      bDd = Math.min(bDd, v / bTop - 1);
      bhS.push([days[i] * DAY, v]);
    }
    const single = items.map((it, k) => ({ it, ret: px[k][N - 1] / px[k][a] - 1, held: 0 }));
    // Hangi hisse ne kadar süre tutuldu
    events.forEach((e, j) => {
      const until = j + 1 < events.length ? events[j + 1].t : days[N - 1] * DAY;
      e.sel.forEach(([k]) => { single[k].held += (until - e.t) / DAY; });
    });
    const today = choose(N - 1);
    const now = items.map((it, k) => ({
      it, k, mom: mom(k, N - 1), pick: today.sel.includes(k) ? 'mom' : today.dipK === k ? 'dip' : null,
      dip: dip && dipOn[k][N - 1], vol: vol ? obvOn[k][N - 1] : null,
    })).sort((x, y) => y.mom - x.mom);
    return {
      items, eqS, bhS, events, single, now, K, L, R, short, capital, dip, vol, years,
      ret: eq / capital - 1, dd, bh: bhS[bhS.length - 1][1] / capital - 1, bhDd: bDd,
      feeSum, switches, from: days[a] * DAY, to: days[N - 1] * DAY, unit: items[0].unit,
      held: last(events).sel.map(([k]) => k),
    };
  }
  const last = (a) => a[a.length - 1];

  /* ---------- Kripto: BTC dominansına göre geçiş ----------
   * Her gün kapanışında (Binance günlük mumları, UTC):
   *  - Alt/BTC endeksi = seçili altcoinlerin BTC cinsinden eşit ağırlıklı endeksi. 50 günlük ortalamasının
   *    üstündeyse altcoinler BTC'den güçlü, yani BTC dominansı düşüyor demektir.
   *  - Altcoin endeksi (USDT) 50 günlük ortalamasının üstündeyse altcoin piyasası yükselişte.
   *  1) Dominans düşüyor ve altcoin piyasası yükselişte → son 60 günün en güçlü K altcoini (eşit ağırlık)
   *  2) Değilse BTC 50 günlük ortalamasının üstündeyse → BTC
   *  3) Değilse → nakit (USDT)
   * Gerçek dominans geçmişi ücretsiz kaynaklarda olmadığından analizde de sayfada da bu vekil kullanılır
   * (analysis/xrp/RAPOR.md bölüm 12).
   */
  const DOM_L = 50;
  const ALT_MOM = 60;
  const kCache = new Map();
  async function dailyCloses(sym, years) {
    const key = `${sym}:${years}`;
    const c = kCache.get(key);
    if (c && Date.now() - c.at < 10 * 60e3) return c.rows;
    // seçilen süre + göstergelerin ısınması (60 gün momentum, 50 gün ortalama)
    const rows = (await PP.klinesFrom(sym, '1d', Date.now() - (years * 365 + 130) * DAY)).filter(([t]) => t + DAY <= Date.now());
    kCache.set(key, { at: Date.now(), rows });
    return rows;
  }
  let domNow = null;
  async function realDominance() {
    if (domNow && Date.now() - domNow.at < 10 * 60e3) return domNow.v;
    try {
      const r = await fetch('https://api.coingecko.com/api/v3/global');
      const v = (await r.json()).data.market_cap_percentage.btc;
      domNow = { at: Date.now(), v };
      return v;
    } catch (e) { return null; }
  }
  const smaArr = (a, n) => { let s = 0; return a.map((x, i) => { s += x; if (i >= n) s -= a[i - n]; return i >= n - 1 ? s / n : NaN; }); };

  function simulateCrypto(items, rows, { K, fee, capital, years = 1 }) {
    // items[0] = BTC
    const maps = rows.map((r) => new Map(r.map(([t, v]) => [t, v])));
    const days = [...maps[0].keys()].filter((t) => maps.every((m) => m.has(t))).sort((a, b) => a - b);
    const px = maps.map((m) => days.map((t) => m.get(t)));
    const n = items.length;
    const N = days.length;
    const NA = n - 1;
    const alt = [1];
    const ab = [1];
    for (let j = 1; j < N; j++) {
      let r = 0;
      let rb = 0;
      const bR = px[0][j] / px[0][j - 1];
      for (let k = 1; k < n; k++) { const x = px[k][j] / px[k][j - 1]; r += x - 1; rb += x / bR - 1; }
      alt.push(alt[j - 1] * (1 + r / NA));
      ab.push(ab[j - 1] * (1 + rb / NA));
    }
    const sB = smaArr(px[0], DOM_L);
    const sA = smaArr(alt, DOM_L);
    const sD = smaArr(ab, DOM_L);
    const mom = (k, j) => px[k][j] / px[k][j - ALT_MOM] - 1;
    const state = (j) => ({
      domDown: ab[j] > sD[j], altUp: alt[j] > sA[j], btcUp: px[0][j] > sB[j],
      dom: ab[j] / sD[j] - 1, altGap: alt[j] / sA[j] - 1, btcGap: px[0][j] / sB[j] - 1,
    });
    const choose = (j) => {
      const st = state(j);
      if (st.domDown && st.altUp) {
        const sel = Array.from({ length: NA }, (_, i) => i + 1).sort((a, b) => mom(b, j) - mom(a, j)).slice(0, K);
        return { regime: 'alt', sel };
      }
      if (st.btcUp) return { regime: 'btc', sel: [0] };
      return { regime: 'cash', sel: [] };
    };
    const want = Date.now() - years * 365 * DAY;
    let a = days.findIndex((t) => t >= want);
    const warm = Math.max(DOM_L, ALT_MOM) + 1;
    if (a < warm) a = warm;
    const short = days[a] - want > 20 * DAY; // en kısa geçmişli coin yüzünden geç başladı
    if (N - a < 30) throw new Error('Seçilen coinlerde yeterli ortak geçmiş veri yok.');

    let w = new Array(n).fill(0);
    let eq = capital;
    let top = eq;
    let dd = 0;
    let feeSum = 0;
    let switches = 0;
    let prevRegime = null;
    const regDays = { alt: 0, btc: 0, cash: 0 };
    const eqS = [];
    const events = [];
    for (let i = a; i < N; i++) {
      if (i > a) {
        let r = 0;
        for (let k = 0; k < n; k++) r += w[k] * (px[k][i] / px[k][i - 1] - 1);
        eq *= 1 + r;
        for (let k = 0; k < n; k++) w[k] = (w[k] * px[k][i]) / px[k][i - 1] / (1 + r || 1);
      }
      const { regime, sel } = choose(i);
      regDays[regime]++;
      const nw = new Array(n).fill(0);
      sel.forEach((k) => { nw[k] = 1 / sel.length; });
      let tv = 0;
      for (let k = 0; k < n; k++) tv += Math.abs(nw[k] - w[k]);
      // küçük ağırlık kaymalarında işlem yapma (komisyonu sınırlar); rejim ya da coin değişince yap
      const prev = w.map((x, k) => (x > 1e-9 ? k : -1)).filter((k) => k >= 0);
      const changed = regime !== prevRegime || sel.some((k) => !prev.includes(k)) || prev.some((k) => !sel.includes(k));
      if (changed && tv > 1e-9) {
        const cost = eq * fee * tv;
        eq -= cost;
        feeSum += cost;
        const out = prev.filter((k) => !sel.includes(k));
        const inn = sel.filter((k) => !prev.includes(k));
        switches += inn.length;
        events.push({ t: days[i], regime, sel: sel.map((k) => [k, k ? mom(k, i) : px[0][i] / sB[i] - 1]), inn, out, value: eq, st: state(i) });
        w = nw;
      }
      prevRegime = regime;
      top = Math.max(top, eq);
      dd = Math.min(dd, eq / top - 1);
      eqS.push([days[i], eq]);
    }
    const line = (f) => { let t0 = 0; let d0 = 0; const pts = []; for (let i = a; i < N; i++) { const v = capital * (1 - fee) * f(i); t0 = Math.max(t0, v); d0 = Math.min(d0, v / t0 - 1); pts.push([days[i], v]); } return { pts, dd: d0, ret: pts[pts.length - 1][1] / capital - 1 }; };
    const btcBH = line((i) => px[0][i] / px[0][a]);
    const basket = line((i) => { let v = 0; for (let k = 0; k < n; k++) v += px[k][i] / px[k][a] / n; return v; });
    const single = items.map((it, k) => ({ it, ret: px[k][N - 1] / px[k][a] - 1, held: 0 }));
    events.forEach((e, j) => {
      const until = j + 1 < events.length ? events[j + 1].t : days[N - 1];
      e.sel.forEach(([k]) => { single[k].held += (until - e.t) / DAY; });
    });
    const today = choose(N - 1);
    const lastEv = events.length ? events[events.length - 1] : null;
    const held = lastEv ? lastEv.sel.map(([k]) => k) : [];
    const now = items.map((it, k) => ({ it, k, mom: k ? mom(k, N - 1) : px[0][N - 1] / px[0][N - 1 - ALT_MOM] - 1, pick: today.sel.includes(k) ? 'mom' : null }))
      .sort((x, y) => (x.k === 0 ? -1 : y.k === 0 ? 1 : y.mom - x.mom));
    return {
      kind: 'crypto', items, eqS, bhS: btcBH.pts, bh: btcBH.ret, bhDd: btcBH.dd, basket, events, single, now, K, capital, held,
      ret: eq / capital - 1, dd, feeSum, switches, from: days[a], to: days[N - 1], unit: '$', today, st: state(N - 1), regDays, years, short,
      total: N - a,
    };
  }

  /* ---------- Arayüz ---------- */
  function renderPicks() {
    const list = itemsOf(market);
    const box = $('#rotPicks');
    if (!list.length) { box.replaceChildren(h('p', { class: 'hint', text: 'Hisse verisi yükleniyor…' })); return; }
    const sel = picks[market] || new Set(list.map((it) => it.key));
    picks[market] = sel;
    box.replaceChildren(...list.map((it) => h('label', { class: 'rot-pick' },
      h('input', { type: 'checkbox', value: it.key, checked: sel.has(it.key), disabled: it.key === 'BTCUSDT', title: it.key === 'BTCUSDT' ? 'BTC her zaman dahildir' : null, onchange: (e) => { if (e.target.checked) sel.add(it.key); else sel.delete(it.key); syncCount(); } }),
      h('span', { text: it.code }))));
    syncCount();
  }
  function syncCount() {
    const n = picks[market] ? picks[market].size : 0;
    const k = +$('#rotK').value;
    if (market === 'crypto') {
      const na = n - 1; // BTC her zaman dahil
      $('#rotCount').textContent = `BTC + ${na} altcoin`;
      const bad = na < Math.max(2, k);
      $('#rotRun').disabled = bad;
      $('#rotMsg').hidden = !bad;
      $('#rotMsg').textContent = bad ? `Aynı anda ${k} altcoin tutulacaksa en az ${Math.max(2, k)} altcoin seçin.` : '';
      return;
    }
    $('#rotCount').textContent = `${n} hisse seçili`;
    const bad = n < 2 || n <= k;
    $('#rotRun').disabled = bad;
    $('#rotMsg').hidden = !bad;
    $('#rotMsg').textContent = n < 2 ? 'En az 2 hisse seçin.' : bad ? `Aynı anda ${k} hisse tutulacaksa en az ${k + 1} hisse seçin.` : '';
  }
  function kpi(label, val, sub, cls, big) {
    return h('div', { class: `kpi${big ? ' big' : ''}` },
      h('div', { class: 'kpi-label', text: label }),
      h('div', { class: `kpi-val ${cls || ''}`, text: val }),
      sub ? h('div', { class: 'kpi-sub', text: sub }) : null);
  }
  // Bugünkü sıralamaya göre bir sonraki dengelemede yapılacak işlem
  function action(top, held, dip) {
    const tag = dip ? ' (dip)' : '';
    if (top && held) return h('strong', { class: 'up', text: `● Tut${tag}` });
    if (top) return h('strong', { class: 'up', text: `▲ Al${tag}` });
    if (held) return h('strong', { class: 'down', text: '▼ Sat' });
    return h('span', { class: 'muted', text: '—' });
  }
  function render() {
    const r = result;
    $('#rotEmpty').hidden = !!r;
    $('#rotDash').hidden = !r;
    $('#rotRegime').hidden = !(r && r.kind === 'crypto');
    if (!r) return;
    if (r.kind === 'crypto') { renderCrypto(r); return; }
    $('#rotBhKey').textContent = 'Eşit ağırlıklı sepet';
    const u = r.unit;
    const diff = r.ret - r.bh;
    $('#rotStatus').replaceChildren(h('span', { class: 'dot' }), h('strong', { text: `${PP.dtDate.format(r.from)} – ${PP.dtDate.format(r.to)}` }),
      h('span', { class: 'muted', text: ` · ${r.items.length} hisse arasından en güçlü ${r.K} · ${r.L === 21 ? '1 aylık' : r.L === 63 ? '3 aylık' : '6 aylık'} momentum · ${r.R === 5 ? 'haftalık' : 'aylık'} dengeleme${r.dip ? ' · dip payı' : ''}${r.vol ? ' · hacim onayı' : ''}${r.short ? ' · veri kısıtlı, test dönemi kısaldı' : ''}` }));
    $('#rotKpis').replaceChildren(
      kpi('Rotasyon portföyü', money(r.capital * (1 + r.ret), u), `${pct(r.ret)}${yearly(r, r.ret)} · başlangıç ${money(r.capital, u)}`, tone(r.ret), true),
      kpi('Eşit ağırlıklı sepet (al ve tut)', money(r.capital * (1 + r.bh), u), `${pct(r.bh)}${yearly(r, r.bh)}`),
      kpi('Fark', `${diff >= 0 ? '+' : '−'}${nf(1).format(Math.abs(diff) * 100)} puan`, diff >= 0 ? 'Rotasyon önde' : 'Sepet önde', tone(diff)),
      kpi('En büyük düşüş', PP.fmtPct(r.dd * 100), `Sepet: ${PP.fmtPct(r.bhDd * 100)}`),
      kpi('Hisse değişimi', String(r.switches), `Ödenen komisyon ${money(r.feeSum, u)}`));
    PP.lineChart($('#rotEqChart'), {
      series: [{ pts: r.eqS, cls: 's-bot', name: 'Rotasyon' }, { pts: r.bhS, cls: 's-bh', name: 'Eşit ağırlıklı sepet' }],
      fmt: (v) => money(v, u),
      baseline: r.capital,
    });
    // Bugünkü sıralama
    $('#rotNow').replaceChildren(...r.now.map((x, j) => h('tr', null,
      h('td', null, h('span', { class: 'ex-name' }, `${j + 1}. ${x.it.code}`), h('span', { class: 'muted small', text: ` ${x.it.name}` })),
      h('td', { class: `num ${tone(x.mom)}`, text: pct(x.mom) }),
      h('td', null, action(!!x.pick, r.held.includes(x.k), x.pick === 'dip')),
      h('td', null, [x.dip ? h('span', { class: 'rtag up', text: 'Dipten dönüş' }) : null, x.vol === true ? h('span', { class: 'rtag', text: 'Hacim onaylı' }) : x.vol === false ? h('span', { class: 'rtag muted', text: 'Hacim zayıf' }) : null].filter(Boolean)),
      h('td', { class: 'num', text: r.single[x.k].held >= 1 ? `${Math.round(r.single[x.k].held)} gün` : '—' }),
      h('td', { class: `num ${tone(r.single[x.k].ret)}`, text: pct(r.single[x.k].ret) }))));
    // Değişim geçmişi
    const code = (k) => r.items[k].code;
    $('#rotEvents').replaceChildren(...r.events.slice().reverse().filter((e, j, arr) => e.inn.length || e.out.length || j === arr.length - 1).map((e) => h('tr', null,
      h('td', { text: PP.dtDate.format(e.t) }),
      h('td', null, e.sel.map(([k, m]) => `${code(k)} (${k === e.dipK ? 'dip' : pct(m)})`).join(', ')),
      h('td', { class: 'reason' }, e === r.events[0] ? `İlk alım: ${e.inn.map(code).join(', ')}`
        : [e.out.length ? `Çıkan: ${e.out.map(code).join(', ')}` : '', e.inn.length ? `Giren: ${e.inn.map(code).join(', ')}` : ''].filter(Boolean).join(' · ') || 'Değişiklik yok'),
      h('td', { class: 'num', text: money(e.value, u) }))));
  }

  const REG = { alt: 'Altcoin dönemi', btc: 'BTC dönemi', cash: 'Nakit' };
  function renderCrypto(r) {
    const u = r.unit;
    const diff = r.ret - r.bh;
    const st = r.st;
    const gap = (x) => `${x >= 0 ? '+' : '−'}%${nf(1).format(Math.abs(x) * 100)}`;
    $('#rotStatus').replaceChildren(h('span', { class: 'dot' }), h('strong', { text: `${PP.dtDate.format(r.from)} – ${PP.dtDate.format(r.to)}` }),
      h('span', { class: 'muted', text: ` · BTC + ${r.items.length - 1} altcoin${r.short ? ' · en kısa geçmişli coin yüzünden test geç başladı' : ''} · günlük karar · zamanın dağılımı: altcoin %${Math.round((r.regDays.alt / r.total) * 100)}, BTC %${Math.round((r.regDays.btc / r.total) * 100)}, nakit %${Math.round((r.regDays.cash / r.total) * 100)}` }));
    const chip = (label, ok, txt, sub) => h('div', { class: `reg-chip ${ok ? 'up' : 'down'}` }, h('span', { class: 'reg-l', text: label }), h('strong', { text: txt }), h('span', { class: 'muted small', text: sub }));
    const dec = r.today.regime === 'alt' ? `En güçlü ${r.K} altcoin: ${r.today.sel.map((k) => r.items[k].code).join(', ')}` : r.today.regime === 'btc' ? 'BTC tut' : 'Nakitte bekle (USDT)';
    const real = h('span', { class: 'muted small', id: 'rotDomReal', text: 'Gerçek BTC dominansı yükleniyor…' });
    $('#rotRegime').replaceChildren(
      chip('BTC dominansı (vekil)', st.domDown, st.domDown ? '▼ Düşüyor' : '▲ Yükseliyor', `Alt/BTC endeksi 50 günlük ortalamaya göre ${gap(st.dom)}`),
      chip('Altcoin piyasası', st.altUp, st.altUp ? '▲ Yükselişte' : '▼ Düşüşte', `Altcoin endeksi 50 günlük ortalamaya göre ${gap(st.altGap)}`),
      chip('BTC trendi', st.btcUp, st.btcUp ? '▲ Ortalamanın üstünde' : '▼ Ortalamanın altında', `BTC 50 günlük ortalamaya göre ${gap(st.btcGap)}`),
      h('div', { class: 'reg-chip dec' }, h('span', { class: 'reg-l', text: 'Bugünkü karar' }), h('strong', { text: `${REG[r.today.regime]} → ${dec}` }), real));
    realDominance().then((v) => { const el = $('#rotDomReal'); if (el) el.textContent = v == null ? 'Gerçek dominans alınamadı' : `Gerçek BTC dominansı şu an %${nf(1).format(v)} (CoinGecko)`; });
    $('#rotKpis').replaceChildren(
      kpi('Dominans rotasyonu', money(r.capital * (1 + r.ret), u), `${pct(r.ret)}${yearly(r, r.ret)} · başlangıç ${money(r.capital, u)}`, tone(r.ret), true),
      kpi('BTC al ve tut', money(r.capital * (1 + r.bh), u), `${pct(r.bh)}${yearly(r, r.bh)} · ${r.items.length} coin sepeti ${pct(r.basket.ret)}`),
      kpi('Fark (BTC\'ye göre)', `${diff >= 0 ? '+' : '−'}${nf(1).format(Math.abs(diff) * 100)} puan`, diff >= 0 ? 'Rotasyon önde' : 'BTC önde', tone(diff)),
      kpi('En büyük düşüş', PP.fmtPct(r.dd * 100), `BTC: ${PP.fmtPct(r.bhDd * 100)} · sepet: ${PP.fmtPct(r.basket.dd * 100)}`),
      kpi('Coin değişimi', String(r.switches), `Ödenen komisyon ${money(r.feeSum, u)}`));
    $('#rotBhKey').textContent = 'BTC al ve tut';
    PP.lineChart($('#rotEqChart'), {
      series: [{ pts: r.eqS, cls: 's-bot', name: 'Dominans rotasyonu' }, { pts: r.bhS, cls: 's-bh', name: 'BTC al ve tut' }],
      fmt: (v) => money(v, u),
      baseline: r.capital,
    });
    $('#rotNow').replaceChildren(...r.now.map((x, j) => h('tr', null,
      h('td', null, h('span', { class: 'ex-name' }, `${j + 1}. ${x.it.code}`), h('span', { class: 'muted small', text: ` ${x.it.name}` })),
      h('td', { class: `num ${tone(x.mom)}`, text: pct(x.mom) }),
      h('td', null, action(!!x.pick, r.held.includes(x.k), false)),
      h('td', null, x.k === 0 ? h('span', { class: `rtag ${st.btcUp ? 'up' : ''}`, text: st.btcUp ? 'Trend üstünde' : 'Trend altında' }) : (x.pick ? h('span', { class: 'rtag up', text: `İlk ${r.K}` }) : null)),
      h('td', { class: 'num', text: r.single[x.k].held >= 1 ? `${Math.round(r.single[x.k].held)} gün` : '—' }),
      h('td', { class: `num ${tone(r.single[x.k].ret)}`, text: pct(r.single[x.k].ret) }))));
    const code = (k) => r.items[k].code;
    $('#rotEvents').replaceChildren(...r.events.slice().reverse().map((e) => h('tr', null,
      h('td', { text: PP.dtDate.format(e.t) }),
      h('td', null, e.sel.length ? e.sel.map(([k]) => code(k)).join(', ') : 'Nakit (USDT)'),
      h('td', { class: 'reason' }, `${REG[e.regime]} (dominans ${e.st.domDown ? 'düşüyor' : 'yükseliyor'}, altcoinler ${e.st.altUp ? 'yükselişte' : 'düşüşte'}, BTC ${e.st.btcUp ? 'trend üstünde' : 'trend altında'})${e.out.length ? ` · Çıkan: ${e.out.map(code).join(', ')}` : ''}${e.inn.length ? ` · Giren: ${e.inn.map(code).join(', ')}` : ''}`),
      h('td', { class: 'num', text: money(e.value, u) }))));
  }

  async function runCrypto() {
    const list = itemsOf('crypto').filter((it) => picks.crypto.has(it.key) || it.key === 'BTCUSDT')
      .sort((a, b) => (a.key === 'BTCUSDT' ? -1 : b.key === 'BTCUSDT' ? 1 : 0));
    const btn = $('#rotRun');
    btn.disabled = true;
    const label = btn.textContent;
    btn.textContent = 'Veriler alınıyor…';
    try {
      const years = +$('#rotYears').value || 1;
      const rows = await Promise.all(list.map((it) => dailyCloses(it.key, years)));
      result = simulateCrypto(list, rows, {
        years,
        K: +$('#rotK').value,
        fee: Math.max(0, +$('#rotFee').value || 0) / 100,
        capital: Math.max(1, +$('#rotCapital').value || 10000),
      });
      $('#rotMsg').hidden = true;
    } catch (e) {
      result = null;
      $('#rotMsg').textContent = `Kripto verisi alınamadı: ${e.message}`;
      $('#rotMsg').hidden = false;
    } finally {
      btn.textContent = label;
      btn.disabled = false;
    }
    render();
    if (result) $('#rotDash').scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }

  async function run(ev) {
    ev.preventDefault();
    if (market === 'crypto') { runCrypto(); return; }
    const years = +$('#rotYears').value || 1;
    let list = itemsOf(market).filter((it) => picks[market].has(it.key));
    // 1 yıldan uzun testlerde 7 yıllık geçmiş dosyaları (yoksa 2 yıllık veriyle devam)
    if (years > 1) {
      const btn = $('#rotRun');
      const label = btn.textContent;
      btn.disabled = true;
      btn.textContent = 'Veriler alınıyor…';
      const longs = await Promise.all(list.map((it) => PP.longHist(it.key)));
      btn.textContent = label;
      btn.disabled = false;
      list = list.map((it, k) => (longs[k] ? { ...it, hist: longs[k].hist, vol: longs[k].vol } : it));
    }
    const opt = {
      years,
      L: +$('#rotL').value, K: +$('#rotK').value, R: +$('#rotR').value,
      fee: Math.max(0, +$('#rotFee').value || 0) / 100,
      capital: Math.max(1, +$('#rotCapital').value || 100000),
      dip: $('#rotDip').checked,
      vol: $('#rotVol').checked,
    };
    try {
      result = simulate(list, opt);
      $('#rotMsg').hidden = true;
    } catch (e) {
      result = null;
      $('#rotMsg').textContent = e.message;
      $('#rotMsg').hidden = false;
    }
    render();
    if (result) $('#rotDash').scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }

  function init() {
    $('#rotMarket').replaceChildren(...MARKETS.map(([id, t]) => h('option', { value: id, text: t })));
    $('#rotMarket').addEventListener('change', (e) => {
      market = e.target.value;
      $('#rotCapital').value = market === 'bist' ? 100000 : 10000;
      $('#rotCurLabel').textContent = market === 'bist' ? '(TRY)' : market === 'crypto' ? '(USDT)' : '(USD)';
      const cr = market === 'crypto';
      document.querySelectorAll('#rot [data-stock]').forEach((el) => { el.hidden = cr; });
      document.querySelectorAll('#rot [data-crypto]').forEach((el) => { el.hidden = !cr; });
      $('#rotK').value = cr ? '3' : '2';
      $('#rotKLabel').textContent = cr ? 'Altcoin döneminde tutulan' : 'Aynı anda tutulan';
      $('#rotPicksLabel').textContent = cr ? 'Coinler' : 'Hisseler';
      $('#rotEvTitle').textContent = cr ? 'Coin değişimleri' : 'Hisse değişimleri';
      [...$('#rotK').options].forEach((op) => { op.textContent = `${op.value} ${cr ? 'coin' : 'hisse'}`; });
      result = null;
      renderPicks();
      render();
    });
    $('#rotAll').addEventListener('click', () => { picks[market] = new Set(itemsOf(market).map((it) => it.key)); renderPicks(); });
    $('#rotNone').addEventListener('click', () => { picks[market] = new Set(); renderPicks(); });
    $('#rotK').addEventListener('change', syncCount);
    $('#rotForm').addEventListener('submit', run);
    document.addEventListener('pp:data', () => { renderPicks(); });
    let lastW = 0;
    window.addEventListener('resize', () => {
      const w = $('#rotEqChart').clientWidth;
      if (result && Math.abs(w - lastW) > 20) { lastW = w; render(); }
    });
    if (PP.groups().length) renderPicks();
  }
  init();
})();
