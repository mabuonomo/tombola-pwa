# 🎱 Tombola Segnaposto Offline (PWA)

Applicazione web progressiva (**PWA**) gratuita, standalone e **offline-first** per trasformare le proprie cartelle cartacee della Tombola in segnaposto digitali multi-cartella alle cene di famiglia 🎄🍷.

Niente più fagioli, bucce di mandarino o pezzetti di tovagliolo sul tavolo: zero backend, zero account, nessuna installazione dallo store e zero costi API. Si apre in 5 secondi via link o QR code su **iPhone e Android**, salva tutto in locale su **IndexedDB** e funziona anche senza campo in sala da pranzo 📵✨.

---

## ✨ Funzionalità Principali

- **📷 Scanner OCR 3×9 offline:**
  - Mirino guidato 3×9 tramite fotocamera live (`getUserMedia`) con fallback immediato `<input type="file" capture="environment">`.
  - Regolazione prospettica a **4 maniglie d'angolo** su ogni scatto ([CornerAdjuster.tsx](src/components/CornerAdjuster.tsx)) per isolare la griglia 3×9 anche su cartelle inclinate, in prospettiva o con testate decorative e disegni della Smorfia.
  - Riconoscimento 100% locale in **Web Worker** tramite `onnxruntime-web` + PaddleOCR (`en_PP-OCRv4_rec_infer.onnx`), con terminazione immediata del worker a fine scansione per liberare memoria WASM su iOS Safari.
  - Evidenziazione in giallo 🟨 delle eventuali celle incerte e visualizzazione del **ritaglio fotografico originale** sopra il mini-picker per correggere in 1 tap.
- **⚡ Inserimento lampo manuale (Mini-Picker per Decina):**
  - Toccare una casella nella colonna `c` apre solo i **9–11 numeri validi** di quella decina (`1–9`, `10–19`, …, `80–90`), con opzione *"Tutti 1-90 (non standard)"* e pulsante *"Vuota / Cancella"*.
  - Validazione con avvisi gialli non bloccanti (es. riga diversa da 5 numeri) per supportare anche cartelle regionali o non standard.
- **🧩 Tavolo multi-cartella con input unico:**
  - Tastierino numerico `0–9` con pulsante esplicito **`Segna`** (normalizza `01..09` in `1..9`, disabilita `0`, `00`, `91..99` ed evita duplicati), tap diretto sui numeri in cartella (con conferma al secondo tap per rimuovere) e **↩️ Undo** prominente.
  - Ordinamento automatico che porta in cima le cartelle più vicine al prossimo premio (con toggle per bloccare l'ordine 🔒).
  - Toggle rapidi sui premi già vinti da altri al tavolo (`Ambo`, `Terna`, `Quaterna`, `Cinquina`, `Tombola`) e regola configurabile *"Stessa riga può vincere premi superiori"*.
- **🔥 Radar "Numeri Caldi":**
  - Banner compatto sempre visibile che segnala i numeri a `-1` dal prossimo premio attivo in palio (es. *"Ti serve il 47 su Cartella #2 per Cinquina"*).
- **🏆 Verifica Vincita ("Mostra al Tabelloniere"):**
  - Vista ad alto contrasto con i numeri vincenti in grande affiancati alla foto rettificata della cartella fisica (o alla griglia digitale 3×9 se inserita senza foto).
- **🛡️ Affidabilità da tavolo & Offline stratificato:**
  - Persistenza completa su IndexedDB (cartelle, numeri estratti, premi e foto JPEG ridimensionate a max 1200 px).
  - 💡 `Screen Wake Lock API` per mantenere lo schermo acceso durante la partita.
  - 📱 Condivisione istantanea del link tramite modale **QR code**.
  - 📦 **Core App Shell precachata** (`~104 KB` gzipped, budget `<= 200 KB`) + cache `CacheFirst` on-demand degli asset OCR (`~10.4 MB` gzipped) scaricabili in anticipo dal pannello *Regole → **"Prepara scanner offline"***.

---

## 🛠️ Architettura e Stack

| Strato | Tecnologie |
|---|---|
| **🎨 Frontend & UI** | React 19, TypeScript, Tailwind CSS v4, Vite 6 |
| **📦 PWA & Offline** | `vite-plugin-pwa` (Workbox `generateSW`), CacheStorage (`tombola-ocr-assets-v1`) |
| **💾 Persistenza Locale** | IndexedDB (`idb-keyval`) |
| **📱 QR Code** | `uqr` |
| **🧠 Motore OCR Locale** | `onnxruntime-web` (WASM single-thread in Web Worker) + `en_PP-OCRv4_rec_infer.onnx` |
| **🧪 Test** | Vitest + `fake-indexeddb`, Playwright Chromium (test E2E offline) |

### 🔬 Scelta del motore OCR (Spike 1)

Prima della Milestone 2 è stato condotto un benchmark su **5 foto reali (8 cartelle, 210 celle valutabili: 116 piene e 94 vuote)** includendo cartelle della Smorfia, carte lucide in prospettiva, doppie cornici e font condensati vintage:

- **🥇 PaddleOCR `en_PP-OCRv4_rec` (`onnxruntime-web`)**: **93.3% accuratezza totale (196/210)**, **0/94 falsi positivi** su celle vuote/illustrate, ~0.9–1.0 s per cartella nel Web Worker browser, ~10.41 MB gzipped trasferiti.
- **🥈 Tesseract.js (LSTM fast)**: 78.1–79.0% anche con preprocessing dedicato.

Dettagli completi nel report [spikes/ocr-benchmark/REPORT.md](spikes/ocr-benchmark/REPORT.md).

---

## 🚀 Avvio Rapido

### 💻 Locale (Node.js 22+)

```bash
npm ci
npm run dev
```

L'app sarà disponibile su `http://localhost:5173`. Lo script `predev` sincronizza automaticamente i file runtime WASM di `onnxruntime-web` in `public/ocr/`.

Per eseguire la build di produzione e l'anteprima locale:

```bash
npm run build
npm run preview
```

### 🐳 Docker Compose

Avvio in modalità sviluppo (porta `5173`):

```bash
docker compose up
```

> 💡 Se hai appena aggiornato le dipendenze (es. `onnxruntime-web`), ricrea il volume `/app/node_modules` con:
> ```bash
> docker compose up --build -V
> ```

Avvio della build statica servita con Nginx (porta `4173`):

```bash
docker compose --profile preview up --build
```

---

## 🧪 Test e Verifiche

```bash
# 🔍 TypeScript typecheck
npm run typecheck

# ✅ Unit test motore premi, validatore 3x9, geometria, post-processing OCR e IndexedDB
npm test

# 📦 Build produzione + verifica budget core shell (<= 200 KB gzipped)
npm run build

# 🎭 Test end-to-end Playwright (inclusa scansione OCR offline in Web Worker)
npm run test:e2e
```

---

## ☁️ Deploy Statico (HTTPS)

L'app è completamente statica (`dist/`). Può essere distribuita gratuitamente su **Cloudflare Pages**, **Vercel** o qualsiasi hosting statico con **HTTPS** (necessario per `Service Worker` e accesso fotocamera `getUserMedia`).

- **Build command:** `npm run build`
- **Output directory:** `dist`
- Gli header di caching immutabile per `/assets/*` e `/ocr/*` e di sicurezza base sono già configurati in [public/_headers](public/_headers).

---

## 📁 Struttura del Repository

```text
├── docs/designs/tombola-segnaposto-pwa.md   # 📐 Design doc approvato
├── spikes/ocr-benchmark/                    # 🔬 Spike 1: dataset foto reali, benchmark e REPORT.md
├── public/
│   ├── _headers                             # 🔒 Header HTTP per hosting statico (Cloudflare Pages)
│   └── ocr/                                 # 🧠 Modello PaddleOCR ONNX + dizionario (runtime WASM copiato a build)
├── scripts/
│   ├── check-bundle-size.mjs                # 📏 Gate CI: core shell <= 200 KB gzipped
│   └── sync-ocr-runtime.mjs                 # 🔄 Sincronizza i file WASM di onnxruntime-web in public/ocr/
├── src/
│   ├── engine/                              # ⚙️ Motore deterministico premi, Radar Numeri Caldi e validatore 3x9
│   ├── media/                               # 🖼️ Ridimensionamento foto offscreen e gestione Object URL
│   ├── platform/                            # 💡 Screen Wake Lock API + feedback sonoro/vibrazione
│   ├── scanner/                             # 📷 Omografia, post-processing decine, Web Worker OCR e adapter
│   ├── storage/                             # 💾 Persistenza IndexedDB (cartelle, partita, blob foto)
│   ├── components/                          # 🧩 Tastierino, Mini-picker, Mirino/Scanner, CornerAdjuster, QR modal
│   └── screens/                             # 🖥️ Tavolo principale, Editor Cartella, Verifica Vincita
├── e2e/                                     # 🎭 Suite Playwright end-to-end (incl. test OCR offline)
└── TODOS.md                                 # 📋 Stato verifiche hardware iOS e roadmap v2
```

---

## 🗺️ Roadmap

Vedi [TODOS.md](TODOS.md) e [docs/designs/tombola-segnaposto-pwa.md](docs/designs/tombola-segnaposto-pwa.md) per i dettagli su:
- 📱 Verifica su hardware fisico iPhone (6 scansioni consecutive in Safari iOS) ed eventuale quantizzazione INT8 del modello ONNX.
- 🎙️ **v2 (post-Natale):** ascolto vocale opzionale solo-online con conferma 1-tap e deduzione automatica per serie complete da 6 cartelle (1–90).
