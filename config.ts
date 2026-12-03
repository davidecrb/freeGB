// Soglie e impostazioni. Vanno calibrate su un campione reale di foto.

export const SCAN = {
  maxPhotos: 3000,          // quante foto analizzare (dalle più recenti)
  concurrency: 4,           // analisi in parallelo
  analysisSize: 128,        // lato (px) della miniatura usata per l'analisi
};

export const THRESHOLDS = {
  // Varianza del Laplaciano sulla miniatura: sotto = sfocata
  blurStrong: 80,
  blurMild: 160,
  // Luminosità media 0-255
  tooDark: 35,
  tooBright: 225,
  // Duplicati: distanza di Hamming massima tra dHash (su 64 bit)
  hashDistance: 8,
  // Duplicati semantici (AI): similarità coseno minima tra embedding
  embeddingSimilarity: 0.93,
  // Finestra temporale entro cui cercare scatti simili (raffiche)
  burstWindowMs: 30 * 60 * 1000,
  // Punteggio minimo per proporre una foto
  suggest: 0.5,
  // Punteggio sopra il quale la foto arriva già selezionata
  preselect: 0.75,
};

// Modulo AI opzionale (MobileCLIP via TensorFlow Lite).
// Dopo aver generato i file con scripts/export_mobileclip.py e averli copiati
// in assets/ai/, sostituisci null con le require commentate.
export const AI_MODEL: number | null = null; // require('../assets/ai/mobileclip_image.tflite')
export const AI_LABELS: unknown = null;      // require('../assets/ai/labels.json')
