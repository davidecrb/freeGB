"""
Genera i file per il modulo AI dell'app:
  assets/ai/mobileclip_image.tflite  -> encoder immagini MobileCLIP per TensorFlow Lite
  assets/ai/labels.json              -> frasi zero-shot con i loro embedding di testo

Requisiti (su un PC, non sul telefono):
  pip install torch open_clip_torch ai-edge-torch

Uso:
  python scripts/export_mobileclip.py
Poi in src/config.ts attiva le due require.
"""
import json
from pathlib import Path

import torch
import open_clip
import ai_edge_torch

MODEL, PRETRAINED = "MobileCLIP-S2", "datacompdr"
OUT = Path(__file__).resolve().parent.parent / "assets" / "ai"

# reason: testo mostrato all'utente. suggest=False sono classi "normali" che servono
# a non far scattare falsi positivi (la softmax deve avere alternative valide).
LABELS = [
    ("a photo of a paper receipt",                    True,  0.6, "Scontrino o ricevuta"),
    ("a photo of a document or a printed page",       True,  0.4, "Foto di un documento"),
    ("a photo of a whiteboard or a slide",            True,  0.4, "Lavagna o slide"),
    ("a meme with text on it",                        True,  0.6, "Meme"),
    ("a screenshot of a chat conversation",           True,  0.6, "Screenshot di una chat"),
    ("an accidental photo of the floor or a pocket",  True,  0.8, "Scattata per sbaglio"),
    ("a blurry photo of nothing in particular",       True,  0.7, "Foto senza soggetto"),
    ("a photo of a parking spot or a sign to remember", True, 0.5, "Promemoria (parcheggio, cartello)"),
    ("a photo of people",                             False, 0,   "Persone"),
    ("a selfie",                                      False, 0,   "Selfie"),
    ("a photo of a pet",                              False, 0,   "Animali"),
    ("a landscape or travel photo",                   False, 0,   "Paesaggio"),
    ("a photo of food",                               False, 0,   "Cibo"),
    ("a photo of a city or a building",               False, 0,   "Città"),
]


def main():
    OUT.mkdir(parents=True, exist_ok=True)
    model, _, _ = open_clip.create_model_and_transforms(MODEL, pretrained=PRETRAINED)
    model.eval()
    tokenizer = open_clip.get_tokenizer(MODEL)
    pcfg = model.visual.preprocess_cfg
    size = pcfg["size"][0] if isinstance(pcfg["size"], (list, tuple)) else pcfg["size"]

    with torch.no_grad():
        text = model.encode_text(tokenizer([t for t, *_ in LABELS]))
        text = text / text.norm(dim=-1, keepdim=True)

    labels = {
        "image_size": int(size),
        "mean": list(pcfg["mean"]),
        "std": list(pcfg["std"]),
        "logit_scale": float(model.logit_scale.exp()),
        "labels": [
            {"text": t, "suggest": s, "weight": w, "reason": r, "embedding": e.tolist()}
            for (t, s, w, r), e in zip(LABELS, text)
        ],
    }
    (OUT / "labels.json").write_text(json.dumps(labels))

    sample = (torch.randn(1, 3, size, size),)
    edge = ai_edge_torch.convert(model.visual.eval(), sample)
    edge.export(str(OUT / "mobileclip_image.tflite"))
    print("Creati:", OUT / "labels.json", OUT / "mobileclip_image.tflite")


if __name__ == "__main__":
    main()
