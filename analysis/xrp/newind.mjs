// Yeni gösterge tasarımı: adaylar yalnızca TASARIM döneminde ayarlanır ve seçilir,
// sonra hiç görülmemiş SINAV döneminde mevcut göstergelerle karşılaştırılır.
// Hisseler: günlük (31 varlık), kripto: 8 saatlik (10 coin). Yalnızca alım (açığa satış yok).
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { supertrend } from './supertrend.mjs';
import { sma, kama } from './lib.mjs';
import { tgs, asym, pullbackDepth, panicRank, hyst, withTrail } from './indnew.mjs';

const DIR = new URL('.', import.meta.url);
const D = (s) => Date.parse(s + 'T00:00:00Z');
const MARKETS = {
  hisse: { files: readdirSync(DIR).filter((f) => /^y5_.*\.bin$/.test(f)), min: 1440, fee: 0.002, train: [D('2022-06-01'), D('2024-12-17')], test: [D('2024-12-17'), D('2026-12-18')] },
  kripto: { files: ['btc', 'eth', 'bnb', 'sol', 'xrp', 'doge', 'ada', 'trx', 'avax', 'link'].map((c) => `${c}usdt_1h3y.bin`), min: 480, fee: 0.0011, train: [D('2023-03-01'), D('2025-06-17')], test: [D('2025-06-17'), D('2026-12-18')] },
};

function load(file, min) {
  const raw = new Float64Array(readFileSync(new URL(file, DIR)).buffer.slice(0));
  const ms = min * 60e3, T = [], H = [], L = [], C = [], V = []; let cur = -1, last = 0;
  for (let i = 0; i < raw.length; i += 6) {
    const b = Math.floor(raw[i] / ms) * ms; last = raw[i];
    if (b !== cur) { cur = b; T.push(b); H.push(raw[i + 2]); L.push(raw[i + 3]); C.push(raw[i + 4]); V.push(raw[i + 5]); }
    else { const k = T.length - 1; H[k] = Math.max(H[k], raw[i + 2]); L[k] = Math.min(L[k], raw[i + 3]); C[k] = raw[i + 4]; V[k] += raw[i + 5]; }
  }
  if (min > 60 && min < 1440 && last + 3600e3 < cur + ms) { T.pop(); H.pop(); L.pop(); C.pop(); V.pop(); }
  return { T, H, L, C, V, perDay: 1440 / min };
}

/* ================= ADAY GÖSTERGELER (hepsi nedensel: i anında yalnızca 0..i) ================= */

/* ================= DEĞERLENDİRME ================= */
function evalPos(d, pos, a, b, fee) {
  let eq = 1, top = 1, dd = 0, cur = 0, trades = 0, held = 0; const rets = [];
  for (let i = a; i < b; i++) {
    const prev = eq;
    if (i > a && cur) eq *= d.C[i] / d.C[i - 1]; // i-1 kapanışında verilen kararla i mumu
    const want = pos[i] ? 1 : 0;
    if (want !== cur) { eq *= 1 - fee; cur = want; if (want) trades++; }
    rets.push(eq / prev - 1); top = Math.max(top, eq); dd = Math.min(dd, eq / top - 1); held += cur;
  }
  const mu = rets.reduce((x, y) => x + y, 0) / rets.length, sd = Math.sqrt(rets.reduce((x, y) => x + (y - mu) ** 2, 0) / rets.length);
  const yrs = (d.T[b - 1] - d.T[a]) / (365 * 864e5);
  return { ret: eq - 1, dd, trades: trades / yrs, expo: held / (b - a), sharpe: sd > 0 ? (mu / sd) * Math.sqrt(365 * d.perDay) : 0, cagr: eq ** (1 / yrs) - 1 };
}
const idx = (T, t) => { const i = T.findIndex((x) => x >= t); return i < 0 ? T.length : i; };

/* ================= ADAY UZAYI ================= */
function candidates(d) {
  const C = d.C, n = C.length, pd = d.perDay, B = (days) => Math.max(3, Math.round(days * pd));
  const out = {};
  const cache = new Map(); const memo = (k, f) => (cache.has(k) ? cache.get(k) : (cache.set(k, f()), cache.get(k)));
  for (const Nd of [20, 40, 60, 90]) {
    const t = memo('t' + Nd, () => tgs(C, B(Nd)));
    for (const on of [2, 4, 6, 8]) for (const off of [-2, 0, 2]) {
      if (off >= on) continue;
      out[`TGS N=${Nd}g giriş>${on} çıkış<${off}`] = hyst(n, (i) => t[i] > on, (i) => t[i] < off);
    }
    for (const An of [20, 40, 60]) {
      const r = memo('a' + An, () => asym(C, B(An)));
      for (const on of [4, 6]) for (const k of [1.0, 1.1, 1.2]) {
        out[`TGS×OA N=${Nd}g t>${on}, OA(${An}g)>${k}; çıkış t<0 ya da OA<${(k - 0.15).toFixed(2)}`] = hyst(n, (i) => t[i] > on && r[i] > k, (i) => t[i] < 0 || r[i] < k - 0.15);
      }
    }
    for (const M of [120, 250]) for (const q of [0.8, 0.9]) {
      const dep = memo(`p${M}${q}`, () => pullbackDepth(C, B(M), q));
      for (const on of [4, 6]) for (const m of [1.0, 1.5]) {
        out[`TGS+UGİ N=${Nd}g t>${on}, iz ${m}×derinlik(q${q},${M}g)`] = withTrail(C, (i) => t[i] > on, dep, m, true);
      }
    }
  }
  // Tur 2: varsayılan olarak yatırımda; yalnızca panik rejiminde (APÖ yüksek) ve fiyat ortalamanın altındayken nakde geç
  for (const Sd of [5, 10, 20]) {
    const pr = memo('pr' + Sd, () => panicRank(C, B(Sd), B(250)));
    for (const Ld of [20, 50]) {
      const m = memo('s' + Ld, () => sma(C, B(Ld)));
      for (const q of [0.8, 0.9, 0.95]) for (const back of [0.5, 0.7]) {
        out[`APÖ S=${Sd}g: çık APÖ>${q} ve fiyat<SMA${Ld}; dön APÖ<${back} ya da fiyat>SMA${Ld}`] = hyst(n, (i) => isNaN(pr[i]) || pr[i] < back || C[i] > m[i], (i) => pr[i] > q && C[i] < m[i]);
      }
      // Uzlaşı: TGS, OA ve APÖ'den en az ikisi olumsuzsa çık, hiçbiri olumsuz değilse dön
      for (const Nd of [20, 60]) {
        const t = memo('t' + Nd, () => tgs(C, B(Nd))), r = memo('a' + Nd, () => asym(C, B(Nd)));
        const bad = (i) => (t[i] < 0 ? 1 : 0) + (r[i] < 0.9 ? 1 : 0) + (pr[i] > 0.8 ? 1 : 0) + (C[i] < m[i] ? 1 : 0);
        for (const k of [2, 3]) out[`Uzlaşı S=${Sd}g N=${Nd}g SMA${Ld}: ${k}/4 olumsuzsa çık, ≤1 ise dön`] = hyst(n, (i) => isNaN(pr[i]) || bad(i) <= 1, (i) => bad(i) >= k);
      }
    }
  }
  for (const An of [20, 40, 60]) {
    const r = asym(C, B(An));
    for (const k of [1.1, 1.2, 1.3]) out[`OA(${An}g) > ${k}, çıkış < 1`] = hyst(n, (i) => r[i] > k, (i) => r[i] < 1);
  }
  return out;
}
function benchmarks(d) {
  const C = d.C, n = C.length, pd = d.perDay;
  const s50 = sma(C, Math.round(50 * pd)), s200 = sma(C, Math.round(200 * pd)), k = kama(C, 20), st = supertrend(d.H, d.L, C, 10, 3);
  return {
    'Al ve tut': new Uint8Array(n).fill(1),
    'Fiyat > SMA50 (gün)': Uint8Array.from(C, (c, i) => (c > s50[i] ? 1 : 0)),
    'Fiyat > SMA200 (gün)': Uint8Array.from(C, (c, i) => (isNaN(s200[i]) || c > s200[i] ? 1 : 0)),
    'Supertrend(10,3)': Uint8Array.from(st, (x) => (x > 0 ? 1 : 0)),
    'Fiyat > KAMA(20)': Uint8Array.from(C, (c, i) => (c > k[i] ? 1 : 0)),
  };
}

/* ================= ÇALIŞTIR ================= */
const p = (x) => (x >= 0 ? '+' : '') + (x * 100).toFixed(1) + '%';
const med = (a) => { const s = [...a].sort((x, y) => x - y); return s[Math.floor(s.length / 2)]; };
const avg = (a) => a.reduce((x, y) => x + y, 0) / a.length;
const res = {}; // market -> name -> {train:[], test:[]}
for (const [mk, M] of Object.entries(MARKETS)) {
  res[mk] = {};
  for (const f of M.files) {
    const d = load(f, M.min);
    const [a1, b1, a2, b2] = [idx(d.T, M.train[0]), idx(d.T, M.train[1]), idx(d.T, M.test[0]), idx(d.T, M.test[1])];
    const all = { ...benchmarks(d), ...candidates(d) };
    for (const [name, pos] of Object.entries(all)) {
      const r = (res[mk][name] ??= { train: [], test: [] });
      r.train.push({ f, ...evalPos(d, pos, a1, b1, M.fee) }); r.test.push({ f, ...evalPos(d, pos, a2, b2, M.fee) });
    }
  }
}
// Seçim ölçütü (yalnızca tasarım dönemi): iki piyasada ortanca Sharpe'ın ortalaması
const names = Object.keys(res.hisse);
const score = (nm, per) => avg(Object.keys(res).map((mk) => med(res[mk][nm][per].map((r) => r.sharpe))));
const cand = names.filter((n) => !Object.keys(benchmarks({ C: [1], H: [1], L: [1], perDay: 1 })).includes(n));
const ranked = cand.map((n) => [n, score(n, 'train')]).sort((x, y) => y[1] - x[1]);
const line = (nm) => {
  const s = [];
  for (const mk of Object.keys(res)) for (const per of ['train', 'test']) {
    const rs = res[mk][nm][per], bh = res[mk]['Al ve tut'][per];
    s.push(`${mk[0].toUpperCase()}-${per === 'train' ? 'tas' : 'SNV'}: CAGR ${p(avg(rs.map((r) => r.cagr)))} Sh ${med(rs.map((r) => r.sharpe)).toFixed(2)} DD ${p(avg(rs.map((r) => r.dd)))} işl/y ${avg(rs.map((r) => r.trades)).toFixed(1)} alttan-iyi-Sh ${rs.filter((r, i) => r.sharpe > bh[i].sharpe).length}/${rs.length}`);
  }
  return s.join(' | ');
};
if (process.env.ROUND === '2') {
  const tr = (nm) => Object.keys(res).map((mk) => { const rs = res[mk][nm].train, bh = res[mk]['Al ve tut'].train; return `${mk}: CAGR ${p(avg(rs.map((r) => r.cagr)))} Sh ${med(rs.map((r) => r.sharpe)).toFixed(2)} DD ${p(avg(rs.map((r) => r.dd)))} işl/y ${avg(rs.map((r) => r.trades)).toFixed(1)} yatırımda %${(avg(rs.map((r) => r.expo)) * 100).toFixed(0)} Sh>al-tut ${rs.filter((r, i) => r.sharpe > bh[i].sharpe).length}/${rs.length}`; }).join(' | ');
  console.log('YALNIZCA TASARIM DÖNEMİ\n');
  for (const n of ['Al ve tut', 'Fiyat > SMA50 (gün)', 'Supertrend(10,3)']) console.log(n.padEnd(72), tr(n));
  console.log('');
  for (const [n, sc] of ranked.slice(0, 15)) console.log(sc.toFixed(2), n.padEnd(67), tr(n));
  process.exit(0);
}
if (process.env.FINAL) {
  for (const n of ['Al ve tut', 'Fiyat > SMA50 (gün)', 'Fiyat > SMA200 (gün)', 'Supertrend(10,3)', 'Fiyat > KAMA(20)', ...process.env.FINAL.split('||')]) {
    console.log('\n' + n);
    for (const mk of Object.keys(res)) for (const per of ['train', 'test']) {
      const rs = res[mk][n][per], bh = res[mk]['Al ve tut'][per];
      console.log(`  ${mk.padEnd(6)} ${per === 'train' ? 'tasarım' : 'SINAV  '} CAGR ${p(avg(rs.map((r) => r.cagr))).padStart(7)}  Sharpe(ort.) ${med(rs.map((r) => r.sharpe)).toFixed(2).padStart(5)}  DD ${p(avg(rs.map((r) => r.dd))).padStart(7)}  işlem/yıl ${avg(rs.map((r) => r.trades)).toFixed(1).padStart(4)}  yatırımda %${(avg(rs.map((r) => r.expo)) * 100).toFixed(0).padStart(3)}  Sharpe al-tuttan iyi ${rs.filter((r, i) => r.sharpe > bh[i].sharpe).length}/${rs.length}  DD al-tuttan iyi ${rs.filter((r, i) => r.dd > bh[i].dd).length}/${rs.length}`);
    }
  }
  process.exit(0);
}
console.log(`Aday sayısı: ${cand.length}\n\n=== MEVCUT GÖSTERGELER ===`);
for (const n of Object.keys(benchmarks({ C: [1], H: [1], L: [1], perDay: 1 }))) console.log(n.padEnd(60), line(n));
console.log('\n=== TASARIM DÖNEMİNE GÖRE EN İYİ 12 ADAY ===');
for (const [n] of ranked.slice(0, 12)) console.log(n.padEnd(60), line(n));
console.log('\n=== AİLE BAZINDA EN İYİ (tasarım) ===');
for (const fam of ['TGS N', 'TGS×OA', 'TGS+UGİ', 'OA(']) { const b = ranked.find(([n]) => n.startsWith(fam)); if (b) console.log(b[0].padEnd(60), line(b[0])); }
writeFileSync(new URL('newind_results.json', DIR), JSON.stringify({ ranked: ranked.slice(0, 30), res: Object.fromEntries(Object.entries(res).map(([mk, o]) => [mk, Object.fromEntries(Object.entries(o).filter(([n]) => ranked.slice(0, 30).some(([r]) => r === n) || !cand.includes(n)))])) }));
