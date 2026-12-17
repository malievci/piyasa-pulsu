// Al-tutla karşılaştırma özeti: her varlık-yıl için bot − al-tut farkı
import { readFileSync, readdirSync } from 'node:fs';
const dir = new URL('.', import.meta.url);
const p = (x) => (x >= 0 ? '+' : '') + (x * 100).toFixed(1) + '%';
const YR = ['2024', '2025', '2026'];
const rows = {}; // name -> [{asset, y, ret, dd, bh, bhdd, expo}]
for (const f of readdirSync(dir)) {
  let m;
  if ((m = f.match(/^W_(.*)_(\d{4})\.json$/))) for (const r of JSON.parse(readFileSync(new URL(f, dir)))) (rows['L ' + r.name] ??= []).push({ asset: m[1], y: m[2], ...r });
  if ((m = f.match(/^R_(.*)\.json$/))) for (const r of JSON.parse(readFileSync(new URL(f, dir)))) r.ys.forEach((x, k) => (rows['K ' + r.name] ??= []).push({ asset: m[1], y: YR[k], ...x }));
}
// Çekirdek + uydu: yarısı hep al-tut, yarısı sayfadaki bot (yıllık yeniden dengeleme)
rows['E Çekirdek %50 al-tut + %50 bot'] = rows['L Temel profil (sayfa)'].map((r) => ({ ...r, ret: 0.5 * r.bh + 0.5 * r.ret, dd: NaN, expo: 0.5 + 0.5 * r.expo }));
const comp = (a) => a.reduce((x, y) => x * (1 + y), 1) - 1;
const asset = process.argv[2];
for (const [g, fk] of [['GÜNLÜK HİSSE/ENDEKS/DÖVİZ/EMTİA (14 varlık × 3 yıl)', (a) => a.startsWith('d_')], ['KRİPTO 8 sa (4 coin × 3 yıl)', (a) => !a.startsWith('d_')]]) {
  console.log('\n=== ' + g);
  const bhRows = rows['L Temel profil (sayfa)'].filter((r) => fk(r.asset));
  const bhTot = [...new Set(bhRows.map((r) => r.asset))].map((a) => comp(YR.map((y) => bhRows.find((r) => r.asset === a && r.y === y).bh)));
  console.log('Al ve tut'.padEnd(46), '3y ort', p(bhTot.reduce((x, y) => x + y) / bhTot.length).padStart(8), '| ort.DD', p(bhRows.reduce((x, r) => x + r.bhdd, 0) / bhRows.length));
  for (const [n, rs0] of Object.entries(rows)) {
    const rs = rs0.filter((r) => fk(r.asset)); if (!rs.length) continue;
    const assets = [...new Set(rs.map((r) => r.asset))];
    const tot = assets.map((a) => comp(YR.map((y) => rs.find((r) => r.asset === a && r.y === y).ret)));
    const beatY = rs.filter((r) => r.ret > r.bh).length;
    const beat3 = assets.filter((a, k) => tot[k] > bhTot[k]).length;
    const up = rs.filter((r) => r.bh > 0.15), dn = rs.filter((r) => r.bh < 0);
    const capUp = up.reduce((x, r) => x + r.ret, 0) / up.reduce((x, r) => x + r.bh, 0);
    const dd = rs.filter((r) => !isNaN(r.dd)); const ddBetter = dd.filter((r) => r.dd > r.bhdd).length;
    console.log(n.padEnd(46), '3y ort', p(tot.reduce((x, y) => x + y) / tot.length).padStart(8), '| al-tutu geçti: yıl', `${beatY}/${rs.length}`, '3y', `${beat3}/${assets.length}`,
      '| yükselişin yakalanan payı', (capUp * 100).toFixed(0) + '%', '| düşüş yıllarında ort', p(dn.reduce((x, r) => x + r.ret - r.bh, 0) / Math.max(1, dn.length)), 'fark',
      '| ort.DD', dd.length ? p(dd.reduce((x, r) => x + r.dd, 0) / dd.length) : '   —', dd.length ? `(al-tuttan az ${ddBetter}/${dd.length})` : '', '| piyasada', (rs.reduce((x, r) => x + r.expo, 0) / rs.length * 100).toFixed(0) + '%');
  }
}
if (asset) {
  console.log('\n=== ' + asset);
  for (const [n, rs0] of Object.entries(rows)) { const rs = rs0.filter((r) => r.asset === asset).sort((a, b) => a.y.localeCompare(b.y)); if (rs.length) console.log(n.padEnd(46), rs.map((r) => `${r.y} ${p(r.ret)} (al-tut ${p(r.bh)})`).join(' | '), '| 3y', p(comp(rs.map((r) => r.ret))), 'al-tut', p(comp(rs.map((r) => r.bh)))); }
}
