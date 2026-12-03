import { Gray, resample } from './image';

/**
 * Nitidezza: varianza del Laplaciano.
 * Una foto a fuoco ha bordi netti → valori alti; una mossa/sfocata → valori bassi.
 */
export function sharpness(g: Gray): number {
  const { w, h, px } = g;
  let sum = 0, sumSq = 0, n = 0;
  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      const i = y * w + x;
      const l = 4 * px[i] - px[i - 1] - px[i + 1] - px[i - w] - px[i + w];
      sum += l; sumSq += l * l; n++;
    }
  }
  const mean = sum / n;
  return sumSq / n - mean * mean;
}

/** Esposizione: luminosità media e quota di pixel quasi neri / quasi bianchi. */
export function exposure(g: Gray) {
  let sum = 0, dark = 0, bright = 0;
  for (const v of g.px) {
    sum += v;
    if (v < 20) dark++;
    else if (v > 240) bright++;
  }
  const n = g.px.length;
  return { mean: sum / n, darkRatio: dark / n, brightRatio: bright / n };
}

/**
 * dHash (difference hash) a 64 bit: impronta percettiva.
 * Due foto quasi uguali (raffica, stessa scena, ricompressa) hanno hash vicini.
 */
export function dHash(g: Gray): Uint8Array {
  const s = resample(g, 9, 8);
  const bits = new Uint8Array(64);
  for (let y = 0; y < 8; y++)
    for (let x = 0; x < 8; x++)
      bits[y * 8 + x] = s[y * 9 + x] < s[y * 9 + x + 1] ? 1 : 0;
  return bits;
}

export function hamming(a: Uint8Array, b: Uint8Array): number {
  let d = 0;
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) d++;
  return d;
}
