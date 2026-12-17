// "Kullanıcı 5 hisse seçerse" sağlamlık testi: rastgele 5'li alt kümeler
import { UNIVERSES, load, rotate, buyHold } from './stockrot.mjs';
const p = (x) => (x >= 0 ? '+' : '') + (x * 100).toFixed(1) + '%';
let seed = 7; const rnd = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);
const YEARS = ['2024', '2025', '2026'], OFFS = [0, 15];
const CFG = [
  { L: 126, K: 1, R: 5, filt: 'none' }, { L: 126, K: 1, R: 21, filt: 'none' }, { L: 126, K: 2, R: 5, filt: 'none' }, { L: 126, K: 2, R: 21, filt: 'none' },
  { L: 63, K: 1, R: 5, filt: 'none' }, { L: 63, K: 2, R: 21, filt: 'none' }, { L: 21, K: 1, R: 5, filt: 'none' }, { L: 126, K: 2, R: 21, filt: 'abs' },
];
for (const [uname, Uc] of Object.entries(UNIVERSES)) {
  const U = load(Uc.syms);
  const subs = []; const N = Uc.syms.length;
  while (subs.length < 150) { const s = new Set(); while (s.size < 5) s.add(Math.floor(rnd() * N)); const k = [...s].sort((a, b) => a - b); if (!subs.some((x) => x.join() === k.join())) subs.push(k); if (subs.length >= 252) break; }
  const wins = []; for (const y of YEARS) for (const o of OFFS) { const A = Date.UTC(+y - 1, 11, 17) - o * 864e5, B = Date.UTC(+y, 11, 17) - o * 864e5; let b = U.days.findIndex((t) => t >= B); wins.push({ y, a: U.days.findIndex((t) => t >= A), b: b < 0 ? U.days.length : b }); }
  console.log(`\n===== ${uname.toUpperCase()}: ${subs.length} rastgele 5'li sepet × ${wins.length} pencere`);
  for (const c of CFG) {
    let n = 0, beat = 0, sR = 0, sB = 0, sDD = 0, sBDD = 0; const byY = Object.fromEntries(YEARS.map((y) => [y, [0, 0, 0]]));
    for (const ks of subs) {
      const Us = { days: U.days, px: ks.map((k) => U.px[k]) };
      for (const w of wins) { const r = rotate(Us, null, w.a, w.b, c), b = buyHold(Us, w.a, w.b); n++; sR += r.ret; sB += b.ret; sDD += r.dd; sBDD += b.dd; if (r.ret > b.ret) beat++; byY[w.y][0] += r.ret; byY[w.y][1] += b.ret; byY[w.y][2]++; }
    }
    console.log(`L${c.L} K${c.K} R${c.R} ${c.filt}`.padEnd(20), 'ort yıllık', p(sR / n).padStart(7), 'sepet al-tut', p(sB / n).padStart(7), '| sepeti geçti', `%${(beat / n * 100).toFixed(0)}`, '| yıllar (rotasyon/sepet)', YEARS.map((y) => p(byY[y][0] / byY[y][2]) + '/' + p(byY[y][1] / byY[y][2])).join(' '), '| ort.DD', p(sDD / n), 'sepet', p(sBDD / n));
  }
}
