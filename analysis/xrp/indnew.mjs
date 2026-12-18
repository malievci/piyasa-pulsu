// Yeni gösterge yapı taşları (bkz. RAPOR bölüm 15). Hepsi nedensel.
// 1) Trend Güven Skoru (TGS): log fiyatın son N mumdaki doğrusal regresyon eğiminin t-istatistiği.
//    Eğimi gürültüye böler: sessiz ve düzenli yükseliş yüksek puan, sert ama dağınık hareket düşük puan alır.
export function tgs(C, N) {
  const n = C.length, t = new Float64Array(n).fill(NaN), y = C.map(Math.log);
  const xm = (N - 1) / 2; let sxx = 0; for (let k = 0; k < N; k++) sxx += (k - xm) ** 2;
  for (let i = N - 1; i < n; i++) {
    let ym = 0; for (let k = 0; k < N; k++) ym += y[i - N + 1 + k]; ym /= N;
    let sxy = 0; for (let k = 0; k < N; k++) sxy += (k - xm) * (y[i - N + 1 + k] - ym);
    const b = sxy / sxx, a = ym - b * xm; let sse = 0;
    for (let k = 0; k < N; k++) sse += (y[i - N + 1 + k] - a - b * k) ** 2;
    const se = Math.sqrt(sse / (N - 2) / sxx); t[i] = se > 0 ? b / se : 0;
  }
  return t;
}
// 2) Oynaklık Asimetrisi (OA): yukarı yönlü yarı-sapma / aşağı yönlü yarı-sapma (son N mum).
//    Sağlıklı yükselişte düşüş günleri küçük kalır; dağıtım tepelerinde sert düşüş günleri belirir.
export function asym(C, N) {
  const n = C.length, out = new Float64Array(n).fill(NaN); let u = 0, d = 0; const r = new Float64Array(n);
  for (let i = 1; i < n; i++) r[i] = Math.log(C[i] / C[i - 1]);
  for (let i = 1; i < n; i++) {
    u += r[i] > 0 ? r[i] ** 2 : 0; d += r[i] < 0 ? r[i] ** 2 : 0;
    if (i > N) { const o = r[i - N]; u -= o > 0 ? o * o : 0; d -= o < 0 ? o * o : 0; }
    if (i >= N) out[i] = d > 1e-12 ? Math.sqrt(Math.max(u, 0) / d) : 3;
  }
  return out;
}
// 3) Kendi Geri Çekilmesine Göre Uyarlanan İz (UGİ): varlığın son M mumdaki "tipik geri çekilme"
//    derinliğini (zirveden uzaklıkların q-yüzdeliği) ölçer; pozisyondayken zirveden bu derinliğin
//    m katı kadar düşülürse çıkar. Sabit yüzde ya da ATR yerine varlığın kendi geri çekilme dağılımı.
export function pullbackDepth(C, M, q) {
  const n = C.length, out = new Float64Array(n).fill(NaN), dd = new Float64Array(n);
  for (let i = 0; i < n; i++) dd[i] = 1 - C[i] / runMax(C, i, M);
  for (let i = M; i < n; i++) { const w = Array.from(dd.subarray(i - M + 1, i + 1)).sort((a, b) => a - b); out[i] = w[Math.min(M - 1, Math.floor(q * M))]; }
  return out;
}
export function runMax(C, i, M) { let m = -Infinity; for (let j = Math.max(0, i - M + 1); j <= i; j++) m = Math.max(m, C[j]); return m; }

// Durum makinesi yardımcıları
export function hyst(n, onF, offF, start = 0) {
  const p = new Uint8Array(n); let s = 0;
  for (let i = start; i < n; i++) { if (s === 0 && onF(i)) s = 1; else if (s === 1 && offF(i)) s = 0; p[i] = s; }
  return p;
}
// Giriş koşulu + UGİ çıkışı
export function withTrail(C, entry, depth, m, reentry) {
  const n = C.length, p = new Uint8Array(n); let s = 0, hi = 0, cool = false;
  for (let i = 0; i < n; i++) {
    if (s === 1) { hi = Math.max(hi, C[i]); if (C[i] < hi * (1 - m * depth[i])) { s = 0; cool = true; } }
    else { if (!entry(i)) cool = false; if (entry(i) && !(reentry && cool) && !isNaN(depth[i])) { s = 1; hi = C[i]; } }
    p[i] = s;
  }
  return p;
}

// 4) Aşağı Yön Panik Ölçeri (APÖ): son S mumun aşağı yönlü yarı-sapması, varlığın kendi son 1 yılındaki
//    dağılımının hangi yüzdeliğinde? (0..1). Mutlak eşik yok: her varlık kendi "normal" korkusuna göre ölçülür.
export function panicRank(C, S, Y) {
  const n = C.length, out = new Float64Array(n).fill(NaN), ds = new Float64Array(n).fill(NaN); let acc = 0;
  const r = new Float64Array(n); for (let i = 1; i < n; i++) { const x = Math.log(C[i] / C[i - 1]); r[i] = x < 0 ? x * x : 0; }
  for (let i = 1; i < n; i++) { acc += r[i]; if (i > S) acc -= r[i - S]; if (i >= S) ds[i] = Math.sqrt(Math.max(acc, 0) / S); }
  for (let i = S + Y; i < n; i++) { let below = 0; for (let j = i - Y; j < i; j++) if (ds[j] < ds[i]) below++; out[i] = below / Y; }
  return out;
}


// Öğrenen bot için uzman konumları (gün cinsinden pencereler mum sayısına çevrilir)
export function newExperts(d, which = ['tgs', 'oa']) {
  const pd = 1440 / d.min, B = (x) => Math.max(3, Math.round(x * pd)), C = d.C, n = C.length, out = [];
  const t = tgs(C, B(20));
  if (which.includes('tgs')) out.push(['tgs', hyst(n, (i) => t[i] > 6, (i) => t[i] < 0)]);
  if (which.includes('oa')) { const r = asym(C, B(20)); out.push(['oa', hyst(n, (i) => r[i] > 1.1, (i) => r[i] < 1)]); }
  if (which.includes('ugi')) out.push(['ugi', withTrail(C, (i) => t[i] > 6, pullbackDepth(C, B(120), 0.8), 1.5, true)]);
  return out;
}
