/* Piyasa Pulsu — Hisse Rotasyonu
 * Seçilen hisseler arasında momentum rotasyonu (yalnızca alım, açığa satış yok):
 * her yeniden dengeleme gününde son L işlem gününün getirisine göre en güçlü K hisse
 * eşit ağırlıkla tutulur, diğerleri satılır. Karşılaştırma: aynı hisselerin eşit
 * ağırlıkla alınıp tutulduğu sepet.
 * Varsayılanlar (6 aylık momentum, en güçlü 2 hisse, haftalık dengeleme)
 * analysis/xrp/RAPOR.md 10. bölümdeki 3 yıllık testle seçildi. Geleceği görmez: t günündeki seçim yalnızca t'ye kadarki kapanışlarla yapılır.
 */
(() => {
  'use strict';
  const PP = window.PP;
  if (!PP) return;
  const { h } = PP;
  const $ = (s) => document.querySelector(s);
  const nf = PP.nf;
  const DAY = 864e5;
  const MARKETS = [['bist', 'BIST hisseleri'], ['us', 'ABD hisseleri']];
  let market = 'bist';
  const picks = { bist: null, us: null }; // null = hepsi seçili
  let result = null;

  const groupOf = (id) => PP.groups().find((g) => g.id === id);
  const itemsOf = (id) => {
    const g = groupOf(id);
    return g ? g.keys.map((k) => PP.items.get(k)).filter((it) => it && it.hist && it.hist.length > 150) : [];
  };
  const money = (v, unit) => (unit === '₺' ? `${nf(2).format(v)} ₺` : `${v < 0 ? '−' : ''}${unit || '$'}${nf(2).format(Math.abs(v))}`);
  const pct = (p) => PP.fmtPct(p * 100);
  const tone = (p) => (p > 0 ? 'up' : p < 0 ? 'down' : '');

  /* ---------- Hesap ---------- */
  function simulate(items, { L, K, R, fee, capital }) {
    // Ortak işlem günlerine hizala
    const maps = items.map((it) => new Map(it.hist.map(([t, v]) => [Math.floor(t / DAY), v])));
    const days = [...maps[0].keys()].filter((d) => maps.every((m) => m.has(d))).sort((a, b) => a - b);
    const px = maps.map((m) => days.map((d) => m.get(d)));
    const n = items.length;
    const N = days.length;
    let a = days.findIndex((d) => d * DAY >= Date.now() - 365 * DAY);
    if (a < 0 || N - a < 20) throw new Error('Seçilen hisselerde son bir yıl için yeterli ortak veri yok.');
    const short = a < L;
    if (short) a = L;
    if (N - a < 20) throw new Error(`${L} günlük momentum için yeterli geçmiş veri yok; daha kısa bir süre seçin.`);
    const mom = (k, i) => px[k][i] / px[k][i - L] - 1;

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
        const rank = items.map((_, k) => [k, mom(k, i)]).sort((x, y) => y[1] - x[1]);
        const sel = rank.slice(0, K).map(([k]) => k);
        const nw = new Array(n).fill(0);
        sel.forEach((k) => { nw[k] = 1 / K; });
        let tv = 0;
        for (let k = 0; k < n; k++) tv += Math.abs(nw[k] - w[k]);
        const cost = eq * fee * tv;
        eq -= cost;
        feeSum += cost;
        const prev = w.map((x, k) => (x > 1e-9 ? k : -1)).filter((k) => k >= 0);
        const out = prev.filter((k) => !sel.includes(k));
        const inn = sel.filter((k) => !prev.includes(k));
        if (inn.length) switches += inn.length;
        events.push({ t: days[i] * DAY, sel: sel.map((k) => [k, mom(k, i)]), inn, out, value: eq });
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
    const now = items.map((it, k) => ({ it, k, mom: mom(k, N - 1) })).sort((x, y) => y.mom - x.mom);
    return {
      items, eqS, bhS, events, single, now, K, L, R, short, capital,
      ret: eq / capital - 1, dd, bh: bhS[bhS.length - 1][1] / capital - 1, bhDd: bDd,
      feeSum, switches, from: days[a] * DAY, to: days[N - 1] * DAY, unit: items[0].unit,
      held: last(events).sel.map(([k]) => k),
    };
  }
  const last = (a) => a[a.length - 1];

  /* ---------- Arayüz ---------- */
  function renderPicks() {
    const list = itemsOf(market);
    const box = $('#rotPicks');
    if (!list.length) { box.replaceChildren(h('p', { class: 'hint', text: 'Hisse verisi yükleniyor…' })); return; }
    const sel = picks[market] || new Set(list.map((it) => it.key));
    picks[market] = sel;
    box.replaceChildren(...list.map((it) => h('label', { class: 'rot-pick' },
      h('input', { type: 'checkbox', value: it.key, checked: sel.has(it.key), onchange: (e) => { if (e.target.checked) sel.add(it.key); else sel.delete(it.key); syncCount(); } }),
      h('span', { text: it.code }))));
    syncCount();
  }
  function syncCount() {
    const n = picks[market] ? picks[market].size : 0;
    $('#rotCount').textContent = `${n} hisse seçili`;
    const k = +$('#rotK').value;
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
  function action(top, held) {
    if (top && held) return h('strong', { class: 'up', text: '● Tut' });
    if (top) return h('strong', { class: 'up', text: '▲ Al' });
    if (held) return h('strong', { class: 'down', text: '▼ Sat' });
    return h('span', { class: 'muted', text: '—' });
  }
  function render() {
    const r = result;
    $('#rotEmpty').hidden = !!r;
    $('#rotDash').hidden = !r;
    if (!r) return;
    const u = r.unit;
    const diff = r.ret - r.bh;
    $('#rotStatus').replaceChildren(h('span', { class: 'dot' }), h('strong', { text: `${PP.dtDate.format(r.from)} – ${PP.dtDate.format(r.to)}` }),
      h('span', { class: 'muted', text: ` · ${r.items.length} hisse arasından en güçlü ${r.K} · ${r.L === 21 ? '1 aylık' : r.L === 63 ? '3 aylık' : '6 aylık'} momentum · ${r.R === 5 ? 'haftalık' : 'aylık'} dengeleme${r.short ? ' · momentum için veri kısıtlı, test dönemi kısaldı' : ''}` }));
    $('#rotKpis').replaceChildren(
      kpi('Rotasyon portföyü', money(r.capital * (1 + r.ret), u), `${pct(r.ret)} · başlangıç ${money(r.capital, u)}`, tone(r.ret), true),
      kpi('Eşit ağırlıklı sepet (al ve tut)', money(r.capital * (1 + r.bh), u), pct(r.bh)),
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
      h('td', null, action(j < r.K, r.held.includes(x.k))),
      h('td', { class: 'num', text: r.single[x.k].held >= 1 ? `${Math.round(r.single[x.k].held)} gün` : '—' }),
      h('td', { class: `num ${tone(r.single[x.k].ret)}`, text: pct(r.single[x.k].ret) }))));
    // Değişim geçmişi
    const code = (k) => r.items[k].code;
    $('#rotEvents').replaceChildren(...r.events.slice().reverse().filter((e, j, arr) => e.inn.length || j === arr.length - 1).map((e) => h('tr', null,
      h('td', { text: PP.dtDate.format(e.t) }),
      h('td', null, e.sel.map(([k, m]) => `${code(k)} (${pct(m)})`).join(', ')),
      h('td', { class: 'reason' }, e.out.length ? `Çıkan: ${e.out.map(code).join(', ')} · Giren: ${e.inn.map(code).join(', ')}` : e.inn.length ? `İlk alım: ${e.inn.map(code).join(', ')}` : 'Değişiklik yok'),
      h('td', { class: 'num', text: money(e.value, u) }))));
  }

  function run(ev) {
    ev.preventDefault();
    const list = itemsOf(market).filter((it) => picks[market].has(it.key));
    const opt = {
      L: +$('#rotL').value, K: +$('#rotK').value, R: +$('#rotR').value,
      fee: Math.max(0, +$('#rotFee').value || 0) / 100,
      capital: Math.max(1, +$('#rotCapital').value || 100000),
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
      $('#rotCurLabel').textContent = market === 'bist' ? '(TRY)' : '(USD)';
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
