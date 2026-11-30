# TODOS

## Scanner OCR (Milestone 2)

### Milestone 2 — Plug-in Mirino 3x9 + Web Worker OCR (dopo Spike 1)

**What:** Implementare il plug-in scanner OCR offline (mirino live 3x9 + fallback upload con 4 maniglie d'angolo + Web Worker OCR) collegandolo a `src/scanner/types.ts`.

**Why:** Porta l'inserimento cartella sotto i 15 secondi con pre-compilazione automatica e ritaglio cella sopra il mini-picker per le sole celle incerte.

**Context:** Rimandato da Milestone 1 (`D2=A`) in attesa dello Spike 1 su 10 foto reali serali (cartelle lucide e con disegni della Smorfia) per scegliere tra `onnxruntime-web` (PaddleOCR rec INT8) e `Tesseract.js` rispettando `asset <=15 MB` e `picco RAM worker <=25 MB`. Vincoli critici iOS emersi in eng review: (1) terminare il Web Worker (`worker.terminate()`) a fine scansione perché la memoria lineare WASM non si riduce su WebKit; (2) usare Workbox runtime `CacheFirst` con `rangeRequests: true`, `cacheableResponse: { statuses: [0, 200] }` e controllo `navigator.storage.estimate()` nel pulsante `"Prepara scanner offline"`; (3) abilitare le 4 maniglie d'angolo anche sullo scatto live `getUserMedia` (`R3-6`).

**Effort:** M
**Priority:** P2
**Depends on:** Milestone 1 completata, Spike 1 (10 foto reali + test memoria su iPhone fisico)

## Post-Natale (v2)

### v2 — Ascolto vocale online-only + Auto-riparazione "Serie da 6 cartelle"

**What:** Aggiungere ascolto vocale opzionale solo-online (Web Speech API con chip conferma 1-tap) e flag opzionale *"Serie completa 1-90 da 6 cartelle"* per dedurre per esclusione una cella illeggibile.

**Why:** Riduce ulteriormente l'attrito mani-libere in ambienti tranquilli e migliora l'auto-riparazione su serie da 6 cartelle complete.

**Context:** Rimandato a v2 nel design doc. Partire da `src/components/Keypad.tsx` per il chip vocale (solo se `navigator.onLine` e `SpeechRecognition` disponibile) e da `src/engine/validator.ts` per il controllo di copertura 1–90 su gruppi di 6 cartelle.

**Effort:** M
**Priority:** P3
**Depends on:** Milestone 1 (per voce), Milestone 2 OCR (per auto-riparazione celle OCR)
