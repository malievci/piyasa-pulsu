// Öğrenen bota dipten dönüş / hacim uzmanları: 25 hisse × 3 yıl × 4 başlangıç kaydırması
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { UNIVERSES } from './stockrot.mjs';
const p = (x) => (x >= 0 ? '+' : '') + (x * 100).toFixed(1) + '%';
const syms = [...UNIVERSES.bist.syms, ...UNIVERSES.us.syms];
const iso = (t) => new Date(t).toISOString().slice(0, 10);
const rows = {};
for (const s of syms) for (const y of [2024, 2025, 2026]) for (const o of [0, 10, 20, 30]) {
  const A = Date.UTC(y - 1, 11, 17) - o * 864e5, B = Date.UTC(y, 11, 17) - o * 864e5;
  const env = { ...process.env, DATA: 'y5_' + s.replace(/[^A-Za-z0-9]/g, '_') + '.bin', BARMIN: '1440', TFS: '1440', PROF: 'daily', SET: process.env.SET || 'dipvol', TEST_START: iso(A), TEST_END: iso(B), DATA_FROM: iso(A - 397 * 864e5), OUT: 'tmp_dvl.json' };
  execFileSync('node', ['learnsim.mjs'], { env, cwd: new URL('.', import.meta.url), stdio: 'ignore' });
  for (const r of JSON.parse(readFileSync(new URL('./tmp_dvl.json', import.meta.url)))) (rows[r.name] ??= []).push({ ...r, s, y, m: s.endsWith('.IS') ? 'b' : 'u' });
}
const avg = (a, f) => a.reduce((x, y) => x + f(y), 0) / a.length;
const base = Object.values(rows)[0];
console.log(`Al-tut ort ${p(avg(base, (r) => r.bh))} (BIST ${p(avg(base.filter((r) => r.m === 'b'), (r) => r.bh))}, ABD ${p(avg(base.filter((r) => r.m === 'u'), (r) => r.bh))}) DD ${p(avg(base, (r) => r.bhdd))}`);
for (const [name, rs] of Object.entries(rows)) {
  const bear = rs.filter((r) => r.bh < 0);
  console.log(name.padEnd(26), `ort ${p(avg(rs, (r) => r.ret))} (BIST ${p(avg(rs.filter((r) => r.m === 'b'), (r) => r.ret))}, ABD ${p(avg(rs.filter((r) => r.m === 'u'), (r) => r.ret))}) | DD ${p(avg(rs, (r) => r.dd))} | düşen yıllar ${p(avg(bear, (r) => r.ret))} (al-tut ${p(avg(bear, (r) => r.bh))}) | temelden iyi ${rs.filter((r, i) => r.ret > base[i].ret).length}/${rs.length} | al-tutu geçti ${rs.filter((r) => r.ret > r.bh).length} | yatırımda %${(avg(rs, (r) => r.expo) * 100).toFixed(0)} | işlem ${avg(rs, (r) => r.trades).toFixed(1)}`);
}
