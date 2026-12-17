// Oy gücü sonraki getiriyi öngörüyor mu? (kapı ve günlük trend açıkken, sonraki 6 mum)
import * as Lb from './lib.mjs';
import { runLearner, PROFILE_OPT } from './learnsim.mjs';
const d = Lb.resample(+process.env.TF), rec = [];
runLearner(d, { ...PROFILE_OPT.crypto, rec });
const B = [[0.55, 0.65], [0.65, 0.75], [0.75, 1.01]], H = 6, acc = B.map(() => []);
for (const [i, v, g, f] of rec) { if (!g || !f || i + H >= d.C.length) continue; const k = B.findIndex(([a, b]) => v >= a && v < b); if (k >= 0) acc[k].push(d.C[i + H] / d.C[i] - 1); }
console.log(process.env.DATA.slice(0, 3), B.map(([a, b], k) => `oy ${a * 100}-${Math.min(100, b * 100)}%: n=${acc[k].length} ort ${(acc[k].reduce((x, y) => x + y, 0) / Math.max(1, acc[k].length) * 100).toFixed(2)}% yükselen %${(acc[k].filter((x) => x > 0).length / Math.max(1, acc[k].length) * 100).toFixed(0)}`).join(' | '));
