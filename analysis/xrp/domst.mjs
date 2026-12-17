// Dominans rotasyonunda BTC trendi: SMA50 yerine Supertrend (günlük BTC OHLC)
process.env.NOMAIN = '1';
const { run, T, n, px, NA, avg, p, up, alt, ab } = await import('./domrot.mjs');
const { supertrend, load } = await import('./supertrend.mjs');
const DAY = 864e5;
const b = load('btcusdt_1h3y.bin', 1440); const map = new Map(b.T.map((t, i) => [t, i]));
const bi = T.map((t) => map.get(t));
const H = bi.map((i) => b.H[i]), L = bi.map((i) => b.L[i]), C = bi.map((i) => b.C[i]);
const mom = (k, j) => px[k][j] / px[k][j - 60] - 1;
function make(btcUp, domDown = up(ab, 50), altUp = up(alt, 50)) {
  return (j) => { const w = new Array(NA + 1).fill(0); if (domDown[j] && altUp[j]) { Array.from({ length: NA }, (_, i) => i + 1).sort((x, y) => mom(y, j) - mom(x, j)).slice(0, 3).forEach((k) => { w[k] = 1 / 3; }); } else if (btcUp[j]) w[0] = 1; return w; };
}
const W = []; for (const y of [2024, 2025, 2026]) for (const o of [0, 10, 20, 30]) { const a = T.findIndex((t) => t >= Date.UTC(y - 1, 11, 17) - o * DAY); let e = T.findIndex((t) => t >= Date.UTC(y, 11, 17) - o * DAY); W.push({ y, a, b: e < 0 ? n : e }); }
const show = (name, f) => { const rs = W.map(({ y, a, b }) => ({ y, ...run(f, a, b, 1) })); const yr = [2024, 2025, 2026].map((y) => avg(rs.filter((r) => r.y === y), (r) => r.ret)); console.log(name.padEnd(52), `3 yıl ${p(yr.reduce((x, y) => x * (1 + y), 1) - 1).padStart(8)} | yıllar ${yr.map(p).join(' ')} | DD ${p(avg(rs, (r) => r.dd))}`); };
const stUp = (per, m) => Array.from(supertrend(H, L, C, per, m), (x) => x > 0);
show('Sayfa: BTC > SMA50', make(up(px[0], 50)));
for (const [per, m] of [[10, 2], [10, 3], [14, 3], [20, 3]]) show(`BTC trendi = Supertrend(${per},${m})`, make(stUp(per, m)));
const s50 = up(px[0], 50), st = stUp(10, 3);
show('BTC > SMA50 VE Supertrend(10,3)', make(s50.map((x, j) => x && st[j])));
// sadece BTC kısmı için karşılaştırma
for (const [nm, u] of [['Yalnız BTC: > SMA50', s50], ['Yalnız BTC: Supertrend(10,3)', st], ['Yalnız BTC: Supertrend(14,3)', stUp(14, 3)]]) show(nm, (j) => [u[j] ? 1 : 0, ...new Array(NA).fill(0)]);
