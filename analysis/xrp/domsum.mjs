// Altcoin trendi / BTC dominansı filtreleri: 10 coin × 3 yıl × 2 başlangıç, 8 saat, 1 yıl ön eğitim
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
const p = (x) => (x >= 0 ? '+' : '') + (x * 100).toFixed(1) + '%';
const COINS = ['btc', 'eth', 'bnb', 'sol', 'xrp', 'doge', 'ada', 'trx', 'avax', 'link'];
const iso = (t) => new Date(t).toISOString().slice(0, 10);
const TF = process.env.TFS || '480';
const rows = {};
for (const c of COINS) for (const y of [2024, 2025, 2026]) for (const o of [0, 15]) {
  const A = Date.UTC(y - 1, 11, 17) - o * 864e5, B = Date.UTC(y, 11, 17) - o * 864e5;
  const env = { ...process.env, DATA: `${c}usdt_1h3y.bin`, BARMIN: '60', TFS: TF, SET: process.env.SET || 'dom', TEST_START: iso(A), TEST_END: iso(B), DATA_FROM: iso(A - 397 * 864e5), OUT: 'tmp_dom.json' };
  delete env.PROF;
  execFileSync('node', ['learnsim.mjs'], { env, cwd: new URL('.', import.meta.url), stdio: 'ignore' });
  for (const r of JSON.parse(readFileSync(new URL('./tmp_dom.json', import.meta.url)))) (rows[r.name] ??= []).push({ ...r, c, y });
}
const avg = (a, f) => a.reduce((x, y) => x + f(y), 0) / a.length;
const base = Object.values(rows)[0];
console.log(`Al-tut ort ${p(avg(base, (r) => r.bh))} | yıllar ${[2024, 2025, 2026].map((y) => p(avg(base.filter((r) => r.y === y), (r) => r.bh))).join(' ')}`);
for (const [name, rs] of Object.entries(rows)) {
  const alt = rs.filter((r) => r.c !== 'btc'), btc = rs.filter((r) => r.c === 'btc');
  console.log(name.padEnd(46), `ort ${p(avg(rs, (r) => r.ret)).padStart(7)} | alt ${p(avg(alt, (r) => r.ret))} BTC ${p(avg(btc, (r) => r.ret))} | yıllar ${[2024, 2025, 2026].map((y) => p(avg(rs.filter((r) => r.y === y), (r) => r.ret))).join(' ')} | DD ${p(avg(rs, (r) => r.dd))} | temelden iyi ${rs.filter((r, i) => r.ret > base[i].ret + 1e-9).length} kötü ${rs.filter((r, i) => r.ret < base[i].ret - 1e-9).length} /${rs.length} | işlem ${avg(rs, (r) => r.trades).toFixed(1)} | yatırımda %${(avg(rs, (r) => r.expo) * 100).toFixed(0)}`);
}
