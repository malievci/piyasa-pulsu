// Fibonacci geri çekilme stratejileri — nedensel (t anında yalnızca 0..t verisi).
// Salınım: son N mumun en yüksek (H) ve en düşük (L) değeri. L, H'den önceyse yapı "yükseliş":
// fiyat H'den geri çekiliyor; seviye(r) = H − r·(H − L).
//  Giriş "destek buldu": son 3 mumda fiyat seviyeye indi (≤ seviye) ve kapanış seviyenin üstünde
//  (tepki); fiyat hâlâ H'nin altında. Zarar durdur: kapanış 0,786 seviyesinin altına inerse.
//  Çıkış modları:
//   'tp'   : önceki tepeye (H) ulaşınca sat (direnç)
//   'fail' : H'ye yaklaşır (≥ %99) ve onu kapanışta aşamazsa sat; aşarsa tut,
//            sonra kapanış H'nin altına dönerse ya da 1,618 uzantıya ulaşırsa sat
//   'ext'  : 1,618 uzantıya ulaşınca sat
import * as Lb from './lib.mjs';
const { idxAt, FEE } = Lb;

export function swings(d, N) {
  const n = d.C.length, H = new Float64Array(n), L = new Float64Array(n), up = new Uint8Array(n);
  const hi = d.H, lo = d.L;
  // monoton kuyruklarla kayan max/min
  const qh = [], ql = [];
  for (let i = 0; i < n; i++) {
    while (qh.length && hi[qh.at(-1)] <= hi[i]) qh.pop(); qh.push(i); if (qh[0] <= i - N) qh.shift();
    while (ql.length && lo[ql.at(-1)] >= lo[i]) ql.pop(); ql.push(i); if (ql[0] <= i - N) ql.shift();
    H[i] = hi[qh[0]]; L[i] = lo[ql[0]]; up[i] = ql[0] < qh[0] ? 1 : 0;
  }
  return { H, L, up };
}

export function fibPos(d, { N = 100, lvl = 0.618, exit = 'fail', minRange = 0.05, stopLvl = 0.786 }) {
  const c = d.C, n = c.length, { H, L, up } = swings(d, N);
  const pos = new Uint8Array(n);
  let s = 0, eH = 0, eL = 0, stop = 0, tested = false, broke = false;
  for (let i = N; i < n; i++) {
    if (s === 0) {
      const rng = H[i - 1] - L[i - 1];
      // yapı bir önceki mumda belirlenir; bu mum seviyeye değip üstünde kapanmalı
      if (up[i - 1] && rng / L[i - 1] > minRange) {
        const lv = H[i - 1] - lvl * rng;
        const touch = Math.min(d.L[i], c[i - 1], c[i - 2]); // son 3 mumda seviyeye indi (yalnızca kapanış verisinde de çalışır)
        if (touch <= lv && c[i] > lv && c[i] < H[i - 1] && c[i] > H[i - 1] - stopLvl * rng) {
          s = 1; eH = H[i - 1]; eL = L[i - 1]; stop = eH - stopLvl * (eH - eL); tested = false; broke = false;
        }
      }
    } else {
      const ext = eH + 0.618 * (eH - eL);
      if (c[i] < stop) s = 0; // destek kırıldı
      else if (exit === 'tp' && d.H[i] >= eH) s = 0;
      else if (exit === 'ext' && d.H[i] >= ext) s = 0;
      else if (exit === 'fail') {
        if (!broke && d.H[i] >= eH * 0.99) tested = true;
        if (tested && !broke) { if (c[i] > eH * 1.01) broke = true; else if (c[i] < eH) s = 0; }
        else if (broke && (c[i] < eH || d.H[i] >= ext)) s = 0;
      }
    }
    pos[i] = s;
  }
  return pos;
}

// ML özellikleri: salınımdaki konum, yapı yönü, en yakın Fibonacci seviyesine uzaklık
export function fibFeat(d, N = 100) {
  const { H, L, up } = swings(d, N), c = d.C, LV = [0.236, 0.382, 0.5, 0.618, 0.786];
  return {
    nf: 3,
    at: (i) => {
      const r = H[i] - L[i]; if (!(r > 0)) return [0, 0, 0];
      const posn = (c[i] - L[i]) / r; // 0 = dip, 1 = tepe
      const retr = up[i] ? 1 - posn : posn; // yapı yönünde geri çekilme oranı
      let dm = Infinity; for (const l of LV) if (Math.abs(retr - l) < Math.abs(dm)) dm = retr - l;
      return [posn - 0.5, up[i] ? 1 : -1, dm];
    },
  };
}
