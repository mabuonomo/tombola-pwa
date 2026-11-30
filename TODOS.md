# TODOS

## Scanner OCR (Milestone 2)

### Milestone 2 — Plug-in Mirino 3x9 + Web Worker OCR (Implementato)

**Status:** Implementato dopo **Spike 1** ([REPORT.md](spikes/ocr-benchmark/REPORT.md)), in cui `onnxruntime-web` + PaddleOCR `en_PP-OCRv4_rec` ha ottenuto **93.3% (196/210)** su 5 foto reali (8 cartelle, **0/94 falsi positivi**) contro 78.1–79.0% di `Tesseract.js`.

**Cosa è stato fatto:**
- Mirino live 3×9 (`getUserMedia`) + fallback `<input type="file" capture="environment">` con regolazione prospettica a **4 maniglie d'angolo** su ogni scatto (`CornerAdjuster.tsx`).
- Web Worker isolato (`src/scanner/ocr.worker.ts`) con runtime WASM caricato lazy da `/ocr/` (zero impatto sul bundle core <=200 KB) e `worker.terminate()` garantito a fine scansione.
- Cache offline Workbox `CacheFirst` (`rangeRequests: true`, `statuses: [0, 200]`) + pulsante **"Prepara scanner offline"** con controllo `navigator.storage.estimate()`.
- Ritaglio cella originale mostrato sopra il mini-picker (`DecadePicker.tsx`) e celle incerte evidenziate in giallo in `CardEditor.tsx`.

**Verifica residua su hardware reale:**
- Testare 6 scansioni consecutive + `worker.terminate()` su iPhone fisico (Safari iOS) per confermare stabilità memoria senza reload del tab.
- Valutare eventuale quantizzazione INT8 di `en_PP-OCRv4_rec_infer.onnx` (ridurrebbe gli asset da ~10.4 MB gzip a ~7–8 MB gzip).

## Post-Natale (v2)

### v2 — Ascolto vocale online-only + Auto-riparazione "Serie da 6 cartelle"

**What:** Aggiungere ascolto vocale opzionale solo-online (Web Speech API con chip conferma 1-tap) e flag opzionale *"Serie completa 1-90 da 6 cartelle"* per dedurre per esclusione una cella illeggibile.

**Why:** Riduce ulteriormente l'attrito mani-libere in ambienti tranquilli e migliora l'auto-riparazione su serie da 6 cartelle complete.

**Context:** Rimandato a v2 nel design doc. Partire da `src/components/Keypad.tsx` per il chip vocale (solo se `navigator.onLine` e `SpeechRecognition` disponibile) e da `src/engine/validator.ts` per il controllo di copertura 1–90 su gruppi di 6 cartelle.

**Effort:** M
**Priority:** P3
**Depends on:** Milestone 1 (per voce), Milestone 2 OCR (per auto-riparazione celle OCR)
