// Al-tutu yenmeye yönelik kural tabanlı trend stratejileri (günlük mumlar), her yıl ayrı.
// Mantık: varsayılan olarak yatırımda kal, yalnızca uzun vadeli trend bozulunca nakde geç.
import { writeFileSync } from 'node:fs';
import * as Lb from './lib.mjs';
const { resample, idxAt, netReturns, stats, sma, rsi, kama, stateful } = Lb;
const YEARS = [['2024', '2023-12-17', '2024-12-17'], ['2025', '2024-12-17', '2025-12-17'], ['2026', '2025-12-17', '2026-12-17']];
const d = resample(1440), c = d.C, n = c.length;
const s5 = sma(c, 5), s50 = sma(c, 50), s100 = sma(c, 100), s200 = sma(c, 200), r2 = rsi(c, 2), k50 = kama(c, 50);
const S = {
  'C1 Fiyat > SMA200': stateful(n, (i) => (isNaN(s200[i]) ? 1 : c[i] > s200[i] ? 1 : 0)),
  'C2 Fiyat > SMA100': stateful(n, (i) => (isNaN(s100[i]) ? 1 : c[i] > s100[i] ? 1 : 0)),
  'C3 Altın kesişim SMA50 > SMA200': stateful(n, (i) => (isNaN(s200[i]) ? 1 : s50[i] > s200[i] ? 1 : 0)),
  'C4 Fiyat > SMA200, %3 bant': stateful(n, (i) => (isNaN(s200[i]) ? 1 : c[i] > s200[i] * 1.03 ? 1 : c[i] < s200[i] * 0.97 ? 0 : -1)),
  'C5 Fiyat > KAMA(50)': stateful(n, (i) => (isNaN(k50[i]) ? 1 : c[i] > k50[i] ? 1 : 0)),
  'D1 Yükselişte dip al (RSI2<10, SMA200 üstü)': stateful(n, (i) => (isNaN(s200[i]) ? 0 : c[i] > s200[i] && r2[i] < 10 ? 1 : c[i] > s5[i] || c[i] < s200[i] ? 0 : -1)),
  'D2 C4 + dipte yeniden giriş': stateful(n, (i) => (isNaN(s200[i]) ? 1 : c[i] > s200[i] * 1.03 || (c[i] > s200[i] && r2[i] < 10) ? 1 : c[i] < s200[i] * 0.97 ? 0 : -1)),
};
const out = [];
for (const [name, pos] of Object.entries(S)) {
  const net = netReturns(c, pos);
  const ys = YEARS.map(([, A, B]) => {
    const a = idxAt(d.T, Date.parse(A)), b = idxAt(d.T, Date.parse(B));
    let pk = 0, bdd = 0; for (let j = a - 1; j < b; j++) { pk = Math.max(pk, c[j]); bdd = Math.min(bdd, c[j] / pk - 1); }
    const st = stats(d, pos, net, a, b);
    return { ret: st.ret, dd: st.dd, expo: st.exposure, bh: c[b - 1] / c[a - 1] - 1, bhdd: bdd };
  });
  out.push({ name, ys });
}
writeFileSync(new URL('./' + process.env.OUT, import.meta.url), JSON.stringify(out));
