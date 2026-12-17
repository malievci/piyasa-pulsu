import { readFileSync } from 'node:fs';
const R = JSON.parse(readFileSync(new URL('./results.json', import.meta.url)));
const p = (x) => (x * 100).toFixed(1).padStart(7) + '%';
console.log('Test yılı:', new Date(R.TEST_START).toISOString().slice(0,10), '→', new Date(R.END).toISOString().slice(0,16), ' | Al-tut:', p(R.results[0].bh));
console.log('\n== Zaman dilimi teşhisi (Kaufman ER: 1=tam trend, 0=saf gürültü) ==');
console.log('periyot   ER10   ER20  medyan|getiri|  gidiş-dönüş maliyet/medyan hareket  otokor(lag1)');
for (const d of R.diag) console.log(d.tf.padEnd(8), d.er10.toFixed(3), d.er20.toFixed(3), p(d.medAbs), (d.costRatio).toFixed(2).padStart(10)+'x', d.ac1.toFixed(3).padStart(10));
console.log('\n== Her periyotta en iyi strateji (tam yıl) ve o periyodun ortalaması ==');
for (const d of R.diag) {
  const rows = R.results.filter(r => r.min === d.min);
  const best = rows.slice().sort((a,b)=>b.full.ret-a.full.ret)[0];
  const med = rows.map(r=>r.full.ret).sort((a,b)=>a-b)[rows.length>>1];
  const pos = rows.filter(r=>r.full.ret>0).length;
  const w = R.walk.find(x=>x.min===d.min);
  console.log(d.tf.padEnd(8), 'en iyi:', best.name.padEnd(24), p(best.full.ret), 'DD', p(best.full.dd), 'işlem', String(best.full.trades).padStart(5), '| medyan strateji', p(med), `| kârlı ${pos}/${rows.length}`, '| yürüyen-ileri', p(w.ret), 'DD', p(w.dd));
}
console.log('\n== Tam yıl ilk 15 (tüm periyotlar) ==');
for (const r of R.results.slice().sort((a,b)=>b.full.ret-a.full.ret).slice(0,15)) console.log(r.tf.padEnd(8), r.name.padEnd(26), 'yıl', p(r.full.ret), 'IS', p(r.is.ret), 'OOS', p(r.oos.ret), 'DD', p(r.full.dd), 'Sharpe', r.full.sharpe.toFixed(2), 'işlem', r.full.trades, 'kazanan', (r.full.win*100).toFixed(0)+'%', 'maruz', (r.full.exposure*100).toFixed(0)+'%');
console.log('\n== Dürüst seçim: IS (ilk 6 ay) en iyisi → OOS (son 6 ay) sonucu ==');
const isBest = R.results.slice().sort((a,b)=>b.is.ret-a.is.ret).slice(0,10);
for (const r of isBest) console.log(r.tf.padEnd(8), r.name.padEnd(26), 'IS', p(r.is.ret), '→ OOS', p(r.oos.ret), ' (OOS al-tut', p(R.results.find(x=>x.min===r.min && x.name===r.name).bh), ')');
console.log('\n== Strateji ailesi bazında: her ailenin en iyi periyodu (tam yıl) ve IS+OOS ikisi de pozitif olanların sayısı ==');
const fams = [...new Set(R.results.map(r=>r.family))];
for (const f of fams) { const rows = R.results.filter(r=>r.family===f); const b = rows.slice().sort((a,b)=>b.full.ret-a.full.ret)[0]; const both = rows.filter(r=>r.is.ret>0&&r.oos.ret>0).length; console.log(f.padEnd(30), b.tf.padEnd(8), b.name.padEnd(26), p(b.full.ret), 'IS', p(b.is.ret), 'OOS', p(b.oos.ret), `| iki yarıda da kârlı: ${both}/${rows.length}`); }
