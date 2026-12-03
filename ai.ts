/**
 * Modulo AI on-device: MobileCLIP (encoder immagini) eseguito con TensorFlow Lite.
 *
 * Fa due cose:
 *  1. produce un embedding (vettore che "descrive" il contenuto) per trovare
 *     duplicati semantici: stessa scena da angolazioni diverse, stesso meme, ecc.
 *  2. classificazione zero-shot: confronta l'embedding con frasi di testo
 *     ("una foto di uno scontrino", "una foto scattata per sbaglio in tasca"...)
 *     i cui embedding sono precalcolati in labels.json.
 *
 * Se il modello non è configurato (config.ts), l'app funziona solo con le euristiche.
 */
import { loadTensorflowModel, TensorflowModel } from 'react-native-fast-tflite';
import { AI_MODEL, AI_LABELS } from '../config';
import { loadRgb } from './image';

type Label = { text: string; suggest: boolean; weight: number; reason: string; embedding: number[] };
type LabelsFile = { image_size: number; mean: number[]; std: number[]; logit_scale: number; labels: Label[] };

let model: TensorflowModel | null = null;
let cfg: LabelsFile | null = null;

export async function initAI(): Promise<boolean> {
  if (!AI_MODEL || !AI_LABELS) return false;
  try {
    model = await loadTensorflowModel(AI_MODEL);
    cfg = AI_LABELS as LabelsFile;
    return true;
  } catch (e) {
    console.warn('Modello AI non caricato, uso solo le euristiche', e);
    return false;
  }
}

export const aiReady = () => model !== null && cfg !== null;

export type AiResult = {
  embedding: Float32Array;
  matches: { reason: string; text: string; prob: number; weight: number }[];
};

export async function analyzeWithAI(uri: string): Promise<AiResult | null> {
  if (!model || !cfg) return null;
  const size = cfg.image_size;
  const img = await loadRgb(uri, size, size);

  // Tensore NCHW float32 normalizzato (formato esportato da PyTorch)
  const input = new Float32Array(3 * size * size);
  const plane = size * size;
  for (let i = 0; i < plane; i++) {
    for (let c = 0; c < 3; c++) {
      input[c * plane + i] = (img.data[i * 4 + c] / 255 - cfg.mean[c]) / cfg.std[c];
    }
  }

  const [out] = model.runSync([input]);
  const emb = normalize(Float32Array.from(out as unknown as ArrayLike<number>));

  // Zero-shot: softmax delle similarità con tutte le frasi
  const logits = cfg.labels.map((l) => cfg!.logit_scale * dot(emb, l.embedding));
  const max = Math.max(...logits);
  const exps = logits.map((v) => Math.exp(v - max));
  const total = exps.reduce((a, b) => a + b, 0);

  const matches = cfg.labels
    .map((l, i) => ({ reason: l.reason, text: l.text, prob: exps[i] / total, weight: l.weight, suggest: l.suggest }))
    .filter((m) => m.suggest && m.prob > 0.4)
    .map(({ suggest, ...m }) => m);

  return { embedding: emb, matches };
}

export function cosine(a: Float32Array, b: Float32Array): number {
  return dot(a, b); // gli embedding sono già normalizzati
}

function dot(a: ArrayLike<number>, b: ArrayLike<number>) {
  let s = 0;
  for (let i = 0; i < a.length; i++) s += a[i] * b[i];
  return s;
}

function normalize(v: Float32Array) {
  const n = Math.sqrt(dot(v, v)) || 1;
  for (let i = 0; i < v.length; i++) v[i] /= n;
  return v;
}
