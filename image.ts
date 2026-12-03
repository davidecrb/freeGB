import * as ImageManipulator from 'expo-image-manipulator';
import jpeg from 'jpeg-js';
import { Buffer } from 'buffer';

export type Gray = { w: number; h: number; px: Float32Array };
export type Rgb = { w: number; h: number; data: Uint8Array }; // RGBA

/** Ridimensiona la foto e la decodifica in pixel (tutto in locale). */
export async function loadRgb(uri: string, width: number, height?: number): Promise<Rgb> {
  const resize = height ? { width, height } : { width };
  const r = await ImageManipulator.manipulateAsync(uri, [{ resize }], {
    base64: true,
    compress: 0.92,
    format: ImageManipulator.SaveFormat.JPEG,
  });
  const raw = jpeg.decode(Buffer.from(r.base64!, 'base64'), { useTArray: true });
  return { w: raw.width, h: raw.height, data: raw.data as Uint8Array };
}

export function toGray(img: Rgb): Gray {
  const px = new Float32Array(img.w * img.h);
  for (let i = 0; i < px.length; i++) {
    const o = i * 4;
    px[i] = 0.299 * img.data[o] + 0.587 * img.data[o + 1] + 0.114 * img.data[o + 2];
  }
  return { w: img.w, h: img.h, px };
}

/** Riduce un'immagine in scala di grigi a w×h facendo la media dei blocchi. */
export function resample(g: Gray, w: number, h: number): Float32Array {
  const out = new Float32Array(w * h);
  for (let y = 0; y < h; y++) {
    const y0 = Math.floor((y * g.h) / h), y1 = Math.max(y0 + 1, Math.floor(((y + 1) * g.h) / h));
    for (let x = 0; x < w; x++) {
      const x0 = Math.floor((x * g.w) / w), x1 = Math.max(x0 + 1, Math.floor(((x + 1) * g.w) / w));
      let sum = 0, n = 0;
      for (let yy = y0; yy < y1; yy++) for (let xx = x0; xx < x1; xx++) { sum += g.px[yy * g.w + xx]; n++; }
      out[y * w + x] = sum / n;
    }
  }
  return out;
}
