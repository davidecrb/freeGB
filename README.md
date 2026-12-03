# Pulisci Galleria

App per Android e iOS che analizza la galleria **direttamente sul telefono** e propone le foto superflue da eliminare: duplicati e raffiche, foto sfocate, troppo scure o bruciate, screenshot e, con il modulo AI, scontrini, meme, chat, foto scattate per sbaglio.

## Avvio

```bash
npm install
npx expo install --fix        # allinea le versioni dei pacchetti all'SDK Expo
npx expo prebuild
npx expo run:android          # oppure: npx expo run:ios (serve un Mac)
```

Serve una *development build* (non Expo Go), perché TensorFlow Lite usa codice nativo.

## Installare l'app sul telefono

**Android, con GitHub (gratis):** carica il progetto in un repository GitHub. Il workflow `.github/workflows/android-apk.yml` compila l'APK in circa 10 minuti. Lo trovi in *Actions → ultima esecuzione → Artifacts*.

**Android o iOS, con Expo EAS:** `npm i -g eas-cli`, `eas login`, `eas build -p android --profile preview`. Alla fine ricevi un link e un QR code per scaricare l'APK. Per iOS serve un account Apple Developer.

## Attivare l'AI (facoltativo)

```bash
pip install torch open_clip_torch ai-edge-torch
python scripts/export_mobileclip.py
```

Poi in `src/config.ts` sostituisci i due `null` con le `require` commentate. Senza modello l'app funziona solo con le analisi classiche.

## Struttura

```
App.tsx                    interfaccia: scansione, griglia per categoria, selezione, eliminazione
src/config.ts              soglie e configurazione del modello
src/scanner.ts             legge la galleria, analizza in parallelo, raggruppa duplicati, calcola il punteggio
src/analysis/image.ts      ridimensionamento e decodifica delle foto
src/analysis/quality.ts    nitidezza (Laplaciano), esposizione, impronta percettiva (dHash)
src/analysis/ai.ts         MobileCLIP via TFLite: embedding e classificazione zero-shot
scripts/export_mobileclip.py   esporta il modello e le frasi di classificazione
```

## Come viene calcolato il punteggio

Ogni foto raccoglie dei "motivi" con un peso (es. sfocata 0,75, duplicato 0,85). Il punteggio finale è `1 − Π(1 − peso)`: più indizi indipendenti si sommano, più la foto è probabilmente da buttare. Sopra 0,5 viene proposta, sopra 0,75 arriva già selezionata. L'eliminazione passa sempre dalla conferma del sistema operativo.

## Prossimi passi

- Cache dei risultati (id foto + data modifica) per rendere istantanee le scansioni successive
- Scansione in background con notifica a fine analisi
- Calibrazione delle soglie su un campione reale di foto, e apprendimento dalle scelte dell'utente
- Su iOS, spostare le foto in "Eliminati di recente" spiegandolo bene all'utente (lo fa già il sistema)
