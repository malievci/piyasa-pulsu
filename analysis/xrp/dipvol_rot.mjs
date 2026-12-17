// Rotasyona dipten dönüş ve hacim eklemek. Ayrıca tek hissede birleşik kurallar.
import { UNIVERSES } from './stockrot.mjs';
import { loadOHLCV, indicators, run } from './dipvol.mjs';
const FEE = 0.0011;
const p = (x) => (x >= 0 ? '+' : '') + (x * 100).toFixed(1) + '%';
const avg = (a, f) => a.reduce((x, y) => x + f(y), 0) / a.length;
const WIN = []; for (const y of [2024, 2025, 2026]) for (const o of [0, 10, 20, 30]) WIN.push({ y, A: Date.UTC(y - 1, 11, 17) - o * 864e5, B: Date.UTC(y, 11, 17) - o * 864e5 });

// DIP2 sinyali (RSI14 30 altından dönüş, RSI>70 ya da N gün sonra çıkış), opsiyonel hacim onayı
function dip2(D, I, { lvl = 30, N = 30, vol = 0 } = {}) {
  const r = new Array(D.c.length).fill(0); let k = -1;
  for (let i = 260; i < D.c.length; i++) {
    if (k < 0 && I.rsi14[i - 1] < lvl && I.rsi14[i] >= lvl && (!vol || I.rv[i] > vol)) k = 0;
    else if (k >= 0) { k++; if (I.rsi14[i] > 70 || k >= N) k = -1; }
    r[i] = k >= 0 ? 1 : 0;
  }
  return r;
}
// ---- 1) Tek hisse: DIP2 varyantları ve birleşimler ----
const syms = [...UNIVERSES.bist.syms, ...UNIVERSES.us.syms];
const DATA = Object.fromEntries(syms.map((s) => { const D = loadOHLCV(s); return [s, { D, I: indicators(D) }]; }));
const SINGLE = {
  'Al-tut': (D) => D.c.map(() => 1),
  'DIP2 (RSI 30, 30 gün)': (D, I) => dip2(D, I),
  'DIP2 RSI 35': (D, I) => dip2(D, I, { lvl: 35 }),
  'DIP2 RSI 25': (D, I) => dip2(D, I, { lvl: 25 }),
  'DIP2 60 gün tut': (D, I) => dip2(D, I, { N: 60 }),
  'DIP2 + hacim onayı (1,2×)': (D, I) => dip2(D, I, { vol: 1.2 }),
  'SMA200 üstü VEYA DIP2': (D, I) => { const d = dip2(D, I); return D.c.map((x, i) => (x > I.s200[i] || d[i] ? 1 : 0)); },
  'SMA200 üstü VEYA DIP2 (60 gün)': (D, I) => { const d = dip2(D, I, { N: 60 }); return D.c.map((x, i) => (x > I.s200[i] || d[i] ? 1 : 0)); },
};
const MAIN = !process.env.SUBSETS;
if (MAIN) console.log('=== Tek hisse (25 hisse × 12 pencere)');
const bhRes = [];
for (const [name, f] of MAIN ? Object.entries(SINGLE) : []) {
  const rs = [];
  for (const s of syms) { const { D, I } = DATA[s]; const pos = f(D, I); for (const w of WIN) { const a = D.t.findIndex((t) => t >= w.A); let b = D.t.findIndex((t) => t >= w.B); if (b < 0) b = D.t.length; rs.push({ ...run(D, pos, a, b), mkt: s.endsWith('.IS') ? 'b' : 'u' }); } }
  if (name === 'Al-tut') bhRes.push(...rs);
  const bear = rs.filter((_, i) => bhRes[i].ret < 0);
  // getiri / yatırımda kalma: sermayenin boşta kalan kısmı başka işte kullanılabilir
  console.log(name.padEnd(32), `ort ${p(avg(rs, (r) => r.ret))} (BIST ${p(avg(rs.filter((r) => r.mkt === 'b'), (r) => r.ret))}, ABD ${p(avg(rs.filter((r) => r.mkt === 'u'), (r) => r.ret))}) DD ${p(avg(rs, (r) => r.dd))} | düşen yıllar ${p(avg(bear, (r) => r.ret))} | yatırımda %${(avg(rs, (r) => r.expo) * 100).toFixed(0)} | al-tutu geçti ${rs.filter((r, i) => r.ret > bhRes[i].ret).length}/300`);
}

// ---- 2) Rotasyon: skor ve uygunluk varyantları ----
function rotate(U, a, b, { K = 2, R = 5, score, ok = () => true, dipSlot = false }) {
  const n = U.length; let w = new Array(n).fill(0), eq = 1, top = 1, dd = 0;
  for (let i = a; i < b; i++) {
    if (i > a) { let r = 0; for (let k = 0; k < n; k++) r += w[k] * (U[k].D.c[i] / U[k].D.c[i - 1] - 1); eq *= 1 + r; for (let k = 0; k < n; k++) w[k] = (w[k] * U[k].D.c[i]) / U[k].D.c[i - 1] / (1 + r || 1); }
    if ((i - a) % R === 0) {
      const cand = U.map((u, k) => [k, score(u, i)]).filter(([k]) => ok(U[k], i)).sort((x, y) => y[1] - x[1]);
      let sel = cand.slice(0, K).map(([k]) => k);
      if (sel.length < K) for (const [k] of U.map((u, k) => [k, score(u, i)]).sort((x, y) => y[1] - x[1])) { if (sel.length >= K) break; if (!sel.includes(k)) sel.push(k); }
      const nw = new Array(n).fill(0);
      if (dipSlot) {
        // momentumdan K hisse + o gün DIP2 sinyali aktif olan en derin düşmüş hisse (varsa) ayrı pay
        const d = U.map((u, k) => [k, u.dip[i], u.D.c[i] / u.I.hi252[i]]).filter(([k, s]) => s && !sel.includes(k)).sort((x, y) => x[2] - y[2]);
        const all = d.length ? [...sel, d[0][0]] : sel; all.forEach((k) => { nw[k] = 1 / all.length; });
      } else sel.forEach((k) => { nw[k] = 1 / K; });
      let tv = 0; for (let k = 0; k < n; k++) tv += Math.abs(nw[k] - w[k]); eq *= 1 - FEE * tv; w = nw;
    }
    top = Math.max(top, eq); dd = Math.min(dd, eq / top - 1);
  }
  return { ret: eq - 1, dd };
}
const mom = (L, skip = 0) => (u, i) => u.D.c[i - skip] / u.D.c[i - L] - 1;
const VAR = {
  'Temel: 6 ay momentum, 2 hisse, haftalık (sayfa)': { score: mom(126) },
  '+ hacim onayı: OBV > OBV SMA50 olanlar arasından': { score: mom(126), ok: (u, i) => u.I.obv[i] > u.I.obv50[i] },
  '+ hacim onayı: CMF20 > 0 olanlar arasından': { score: mom(126), ok: (u, i) => u.I.cmf[i] > 0 },
  '+ hacim onayı: 20g hacim > 60g hacim': { score: mom(126), ok: (u, i) => u.I.v20[i] > u.I.v60[i] },
  'Hacim ağırlıklı skor: momentum + 0,5×CMF': { score: (u, i) => mom(126)(u, i) + 0.5 * u.I.cmf[i] },
  'Momentum, son ay hariç (6-1 ay)': { score: mom(126, 21) },
  '+ dip dilimi: DIP2 sinyali olan en derin düşmüş hisse 3. pay': { score: mom(126), dipSlot: true },
  '+ hacim onayı (OBV) + dip dilimi': { score: mom(126), ok: (u, i) => u.I.obv[i] > u.I.obv50[i], dipSlot: true },
  'Saf dipten dönüş rotasyonu: DIP2 aktif + en derin düşmüş 2 hisse': { score: (u, i) => (u.dip[i] ? 10 : 0) - u.D.c[i] / u.I.hi252[i], ok: (u, i) => u.dip[i] },
};
for (const [m, Uc] of MAIN ? Object.entries(UNIVERSES) : []) {
  // ortak günlere hizala
  const L0 = Uc.syms.map((s) => DATA[s]);
  const days = L0[0].D.t.filter((t) => L0.every((x) => x.D.t.includes(t)));
  const U = L0.map(({ D }) => { const idx = days.map((t) => D.t.indexOf(t)); const D2 = {}; for (const k of Object.keys(D)) D2[k] = idx.map((j) => D[k][j]); const I = indicators(D2); return { D: D2, I, dip: dip2(D2, I) }; });
  const wins = WIN.map((w) => { const a = days.findIndex((t) => t >= w.A); let b = days.findIndex((t) => t >= w.B); return { y: w.y, a, b: b < 0 ? days.length : b }; });
  const ew = wins.map(({ a, b }) => { let v = 0; for (const u of U) v += u.D.c[b - 1] / u.D.c[a - 1] / U.length; return v - 1; });
  console.log(`\n=== Rotasyon ${m.toUpperCase()} — eşit ağırlık sepet ort ${p(avg(ew, (x) => x))}`);
  for (const [name, o] of Object.entries(VAR)) for (const K of [1, 2]) {
    const rs = wins.map(({ a, b }) => rotate(U, a, b, { ...o, K }));
    console.log(`${name} [K=${K}]`.padEnd(70), `ort ${p(avg(rs, (r) => r.ret)).padStart(7)} | yıllar ${[2024, 2025, 2026].map((y) => p(avg(rs.filter((_, i) => wins[i].y === y), (r) => r.ret))).join(' ')} | DD ${p(avg(rs, (r) => r.dd))} | sepeti geçti ${rs.filter((r, i) => r.ret > ew[i]).length}/12`);
  }
}

// ---- 3) Sağlamlık: rastgele 5'li sepetler (SUBSETS=1) ----
if (!MAIN) {
  const PICK = {
    'Temel (sayfa)': { score: mom(126) },
    '+ OBV onayı': { score: mom(126), ok: (u, i) => u.I.obv[i] > u.I.obv50[i] },
    '+ dip payı': { score: mom(126), dipSlot: true },
    '+ OBV onayı + dip payı': { score: mom(126), ok: (u, i) => u.I.obv[i] > u.I.obv50[i], dipSlot: true },
    '+ CMF onayı': { score: mom(126), ok: (u, i) => u.I.cmf[i] > 0 },
    '6-1 ay momentum': { score: mom(126, 21) },
    '6-1 ay + OBV + dip payı': { score: mom(126, 21), ok: (u, i) => u.I.obv[i] > u.I.obv50[i], dipSlot: true },
  };
  let seed = 11; const rnd = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);
  for (const [m, Uc] of Object.entries(UNIVERSES)) {
    const L0 = Uc.syms.map((s) => DATA[s]);
    const days = L0[0].D.t.filter((t) => L0.every((x) => x.D.t.includes(t)));
    const UA = L0.map(({ D }) => { const idx = days.map((t) => D.t.indexOf(t)); const D2 = {}; for (const k of Object.keys(D)) D2[k] = idx.map((j) => D[k][j]); const I = indicators(D2); return { D: D2, I, dip: dip2(D2, I) }; });
    const wins = []; for (const y of [2024, 2025, 2026]) for (const o of [0, 15]) { const A = Date.UTC(y - 1, 11, 17) - o * 864e5, B = Date.UTC(y, 11, 17) - o * 864e5; const a = days.findIndex((t) => t >= A); let b = days.findIndex((t) => t >= B); wins.push({ y, a, b: b < 0 ? days.length : b }); }
    const subs = []; while (subs.length < 120) { const s = new Set(); while (s.size < 5) s.add(Math.floor(rnd() * UA.length)); const k = [...s].sort((a, b) => a - b).join(); if (!subs.includes(k)) subs.push(k); }
    console.log(`\n=== ${m.toUpperCase()}: 120 rastgele 5'li sepet × 6 pencere`);
    const ews = []; for (const k of subs) { const U = k.split(',').map((x) => UA[+x]); for (const { a, b } of wins) { let v = 0; for (const u of U) v += u.D.c[b - 1] / u.D.c[a - 1] / 5; ews.push(v - 1); } }
    console.log('Eşit ağırlıklı sepet'.padEnd(28), `ort ${p(avg(ews, (x) => x))}`);
    for (const [name, o] of Object.entries(PICK)) for (const K of [1, 2]) {
      const rs = []; for (const k of subs) { const U = k.split(',').map((x) => UA[+x]); for (const { a, b } of wins) rs.push(rotate(U, a, b, { ...o, K })); }
      console.log(`${name} [K=${K}]`.padEnd(34), `ort ${p(avg(rs, (r) => r.ret)).padStart(7)} | DD ${p(avg(rs, (r) => r.dd))} | sepeti geçti %${(rs.filter((r, i) => r.ret > ews[i]).length / rs.length * 100).toFixed(0)} | yıllar ${[2024, 2025, 2026].map((y, yi) => p(avg(rs.filter((_, i) => wins[i % 6].y === y), (r) => r.ret))).join(' ')}`);
    }
  }
}
