import * as MediaLibrary from 'expo-media-library';
import * as FileSystem from 'expo-file-system/legacy';
import { SCAN, THRESHOLDS as T } from './config';
import { loadRgb, toGray } from './analysis/image';
import { sharpness, exposure, dHash, hamming } from './analysis/quality';
import { initAI, aiReady, analyzeWithAI, cosine } from './analysis/ai';

export type ReasonType = 'duplicate' | 'blurry' | 'dark' | 'bright' | 'screenshot' | 'ai';

export const REASON_LABELS: Record<ReasonType, string> = {
  duplicate: 'Duplicati e scatti simili',
  blurry: 'Sfocate o mosse',
  dark: 'Troppo scure',
  bright: 'Sovraesposte',
  screenshot: 'Screenshot',
  ai: "Contenuti poco utili (rilevati dall'AI)",
};

export type Reason = { type: ReasonType; weight: number; detail: string };

export type PhotoResult = {
  id: string;
  uri: string;          // uri per mostrare la miniatura
  created: number;
  width: number;
  height: number;
  bytes: number;
  sharpness: number;
  hash: Uint8Array;
  embedding?: Float32Array;
  reasons: Reason[];
  score: number;        // 0..1: quanto è probabile che sia superflua
};

export async function scanGallery(onProgress: (done: number, total: number) => void): Promise<PhotoResult[]> {
  await initAI();
  const assets = await fetchAssets(SCAN.maxPhotos);
  const results: PhotoResult[] = [];
  let done = 0;

  await runPool(assets, SCAN.concurrency, async (asset) => {
    try {
      results.push(await analyze(asset));
    } catch (e) {
      console.warn('Foto saltata', asset.filename, e);
    }
    onProgress(++done, assets.length);
  });

  markDuplicates(results);

  for (const r of results) {
    // Combina i motivi: 1 - Π(1 - peso). Più motivi indipendenti → punteggio più alto.
    r.score = 1 - r.reasons.reduce((p, x) => p * (1 - x.weight), 1);
  }
  return results.filter((r) => r.score >= T.suggest).sort((a, b) => b.score - a.score);
}

async function fetchAssets(limit: number) {
  const out: MediaLibrary.Asset[] = [];
  let after: string | undefined;
  while (out.length < limit) {
    const page = await MediaLibrary.getAssetsAsync({
      mediaType: MediaLibrary.MediaType.photo,
      first: Math.min(200, limit - out.length),
      after,
      sortBy: [[MediaLibrary.SortBy.creationTime, false]],
    });
    out.push(...page.assets);
    if (!page.hasNextPage) break;
    after = page.endCursor;
  }
  return out;
}

async function analyze(asset: MediaLibrary.Asset): Promise<PhotoResult> {
  // Su iOS asset.uri è "ph://...": serve il file locale per leggerlo
  const info = await MediaLibrary.getAssetInfoAsync(asset);
  const uri = info.localUri ?? asset.uri;

  const gray = toGray(await loadRgb(uri, SCAN.analysisSize));
  const sharp = sharpness(gray);
  const exp = exposure(gray);
  const reasons: Reason[] = [];

  const tooDark = exp.mean < T.tooDark || exp.darkRatio > 0.85;
  if (tooDark) reasons.push({ type: 'dark', weight: 0.7, detail: 'Quasi completamente nera' });

  // Una foto quasi nera ha pochi bordi per natura: la nitidezza lì non è affidabile
  if (!tooDark) {
    if (sharp < T.blurStrong) reasons.push({ type: 'blurry', weight: 0.75, detail: 'Molto sfocata' });
    else if (sharp < T.blurMild) reasons.push({ type: 'blurry', weight: 0.4, detail: 'Leggermente sfocata' });
  }

  if (exp.mean > T.tooBright || exp.brightRatio > 0.85)
    reasons.push({ type: 'bright', weight: 0.6, detail: 'Bruciata / quasi bianca' });

  const isScreenshot =
    (info.mediaSubtypes ?? []).includes('screenshot') ||
    /screenshot|screen_shot|schermata/i.test(asset.filename);
  if (isScreenshot) reasons.push({ type: 'screenshot', weight: 0.5, detail: 'Screenshot' });

  let embedding: Float32Array | undefined;
  if (aiReady()) {
    const ai = await analyzeWithAI(uri);
    if (ai) {
      embedding = ai.embedding;
      for (const m of ai.matches)
        reasons.push({ type: 'ai', weight: m.weight * m.prob, detail: m.reason });
    }
  }

  let bytes = 0;
  try {
    const f = await FileSystem.getInfoAsync(uri);
    if (f.exists) bytes = f.size ?? 0;
  } catch {}

  return {
    id: asset.id, uri, created: asset.creationTime, width: asset.width, height: asset.height,
    bytes, sharpness: sharp, hash: dHash(gray), embedding, reasons, score: 0,
  };
}

/**
 * Raggruppa le foto simili scattate a breve distanza (union-find) e, in ogni gruppo,
 * propone di eliminare tutte tranne la migliore (più nitida e con più risoluzione).
 */
function markDuplicates(items: PhotoResult[]) {
  const sorted = [...items].sort((a, b) => a.created - b.created);
  const parent = sorted.map((_, i) => i);
  const find = (i: number): number => (parent[i] === i ? i : (parent[i] = find(parent[i])));

  for (let i = 0; i < sorted.length; i++) {
    for (let j = i + 1; j < sorted.length && sorted[j].created - sorted[i].created < T.burstWindowMs; j++) {
      const a = sorted[i], b = sorted[j];
      const similar =
        hamming(a.hash, b.hash) <= T.hashDistance ||
        (a.embedding && b.embedding && cosine(a.embedding, b.embedding) >= T.embeddingSimilarity);
      if (similar) parent[find(j)] = find(i);
    }
  }

  const groups = new Map<number, PhotoResult[]>();
  sorted.forEach((p, i) => {
    const root = find(i);
    groups.set(root, [...(groups.get(root) ?? []), p]);
  });

  for (const group of groups.values()) {
    if (group.length < 2) continue;
    // La migliore: più nitida; a parità (entro il 15%) quella con più risoluzione e più dati (meno compressa)
    const better = (a: PhotoResult, b: PhotoResult) => {
      const ratio = b.sharpness / Math.max(a.sharpness, 1);
      if (ratio > 1.15) return b;
      if (ratio < 1 / 1.15) return a;
      const sa = a.width * a.height, sb = b.width * b.height;
      if (sa !== sb) return sb > sa ? b : a;
      return b.bytes > a.bytes ? b : a;
    };
    const best = group.reduce(better);
    for (const p of group) {
      if (p !== best)
        p.reasons.push({ type: 'duplicate', weight: 0.85, detail: `Simile ad altre ${group.length - 1}: tenuta la migliore` });
    }
  }
}

async function runPool<T>(items: T[], size: number, fn: (item: T) => Promise<void>) {
  let next = 0;
  const workers = Array.from({ length: size }, async () => {
    while (next < items.length) await fn(items[next++]);
  });
  await Promise.all(workers);
}
