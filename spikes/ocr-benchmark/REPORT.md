# Spike 1 — Benchmark OCR su Foto Reali di Cartelle Tombola

Data: 2026-11-30  
Dataset: 5 foto reali (8 cartelle estratte: 6 complete 3×9 = 162 celle + 2 parziali 3×8 = 48 celle; **210 celle valutabili**, di cui **116 piene** e **94 vuote**).

## 1. Riepilogo Risultati (Confronto Diretto)

| Motore + Preprocessing | Accuratezza Totale (210 celle) | 6 Cartelle Complete (162 celle) | Celle Piene (116) | Falsi Positivi Vuote (94) | Latenza Init (Node / Browser) | Latenza Media / Max per Cartella | Peso Asset (Raw / Gzip) | Delta RAM Browser (Picco / Liberati a `terminate()`) |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| **PaddleOCR `en_PP-OCRv4_rec` (`naive`)** | **196/210 (93.3%)** | **148/162 (91.4%)** | **102/116 (87.9%)** | **0/94 (0.0%)** | 798 ms / 728 ms | Node: 942 / 1272 ms<br>Browser: 858–1103 ms | **21.54 MB / 10.41 MB** | **+167.4 MB** (`89.8 → 257.1 MB`)<br>Liberati: **114.9 MB** (`→ 142.3 MB`) |
| **PaddleOCR `en_PP-OCRv4_rec` (`smart`)** | 191/210 (91.0%) | 143/162 (88.3%) | 98/116 (84.5%) | 1/94 (1.1%) | 798 ms / — | Node: 783 / 1725 ms | **21.54 MB / 10.41 MB** | — |
| **Tesseract.js LSTM fast (`wl`, `naive`)** | 130/210 (61.9%) | 99/162 (61.1%) | 36/116 (31.0%) | 0/94 (0.0%) | 239 ms / — | Node: 303 / 355 ms | **4.82–5.83 MB / 2.96–3.33 MB** | — |
| **Tesseract.js LSTM fast (`wl`, `smart`)** | 164/210 (78.1%) | 123/162 (75.9%) | 70/116 (60.3%) | **0/94 (0.0%)** | 239 ms / 384 ms | Node: 311 / 530 ms<br>Browser: 299–481 ms | **4.82–5.83 MB / 2.96–3.33 MB** | **+118.1 MB** (`89.0 → 207.1 MB`)<br>Liberati: **55.8 MB** (`→ 151.2 MB`) |
| **Tesseract.js LSTM fast (`open`, `smart`)** | 166/210 (79.0%) | 125/162 (77.2%) | 72/116 (62.1%) | **0/94 (0.0%)** | 237 ms / — | Node: 335 / 537 ms | **4.82–5.83 MB / 2.96–3.33 MB** | — |

> **Nota sui numeri Browser (Playwright Chromium, Web Worker senza header COOP/COEP, single-thread WASM):** misurati su un campione di 3 cartelle (`01a-fortuna`, `02-smorfia-12`, `05-illustrata-n1`, 81 celle):
> - **PaddleOCR (`naive`)**: `76/81` (**93.8%**: `25/27`, `24/27`, `27/27`), ~0.86–1.10 s/cartella.
> - **Tesseract (`wl`, `smart`)**: `64/81` (**79.0%**: `23/27`, `19/27`, `22/27`), ~0.30–0.48 s/cartella.

---

## 2. Dettaglio Dimensioni Asset vs Budget (`<= 15 MB`)

### PaddleOCR (`onnxruntime-web@1.21.0` + `en_PP-OCRv4_rec_infer.onnx` FP32)
- `en_PP-OCRv4_rec_infer.onnx` (FP32): **7.30 MB** raw / **6.77 MB** gzip
- `en_dict.txt`: **190 B** raw / **152 B** gzip
- `ort-wasm-simd-threaded.wasm`: **14.16 MB** raw / **3.62 MB** gzip
- `ort-wasm-simd-threaded.mjs` + `ort.wasm.min.mjs`: **77 KB** raw / **26 KB** gzip
- **Totale scaricabile (gzipped):** **10.41 MB** (**<= 15 MB** rispettato sul trasferimento HTTP). Uncompressed su disco/cache: **21.54 MB**.
- *(Nota: una quantizzazione INT8 di `en_PP-OCRv4_rec_infer.onnx` ridurrebbe ulteriormente il modello da ~7.3 MB a ~3.5–4.5 MB raw, portando il totale gzipped a ~7–8 MB).*

### Tesseract.js (`tesseract.js@6.0.0` + `eng.traineddata.gz` `tessdata_fast` LSTM-only)
- `eng.traineddata.gz`: **1.89 MB** (già gzip)
- `tesseract-core-simd-lstm.wasm` (+ `.js`): **2.74 MB + 0.12 MB** raw / **1.01 MB + 0.03 MB** gzip *(oppure `tesseract-core-simd-lstm.wasm.js`: 3.77 MB raw / 1.40 MB gzip)*
- `worker.min.js` + `tesseract.esm.min.js`: **0.17 MB** raw / **0.04 MB** gzip
- **Totale scaricabile (gzipped):** **2.96 MB** (con `.wasm`) o **3.33 MB** (con `.wasm.js`).

---

## 3. Accuratezza per Tipologia di Cartella e Analisi Errori

### Resa per cartella (`PaddleOCR naive` vs `Tesseract wl+smart`)

| Cartella | Caratteristiche critiche | PaddleOCR (`naive`) | Tesseract (`wl+smart`) |
|---|---|---:|---:|
| `01a-fortuna` | Prospettiva trapezoidale alta, font serif | 25/27 (92.6%) | 22/27 (81.5%) |
| `01b-g185` | Stencil con aste spezzate, codice `G 185` in `(2,0)` | 21/27 (77.8%) | 15/27 (55.6%) |
| `01c-m213` | Cifre addossate ai bordi, codice `M 213` in `(2,0)` | 25/27 (92.6%) | 18/27 (66.7%) |
| `02-smorfia-12` | Disegni a colori nelle celle vuote + didascalie | **24/27 (88.9%)** | 20/27 (74.1%) |
| `03a-n37` | Font blu condensato vintage (8 colonne) | **24/24 (100.0%)** | 20/24 (83.3%) |
| `03b-n38` | Font blu condensato, colonne non ordinate | **24/24 (100.0%)** | 21/24 (87.5%) |
| `04-vintage-n35` | Inchiostro verde su crema, doppia cornice smussata | **26/27 (96.3%)** | 24/27 (88.9%) |
| `05-illustrata-n1` | Inclinata, macchia in `(1,2)`, dito in `(1,0)` | **27/27 (100.0%)** | 24/27 (88.9%) |

### Perché i due motori si comportano in modo opposto sul preprocessing
1. **Tesseract.js (`naive` = 31.0% celle piene → `smart` = 60.3%):** senza padding bianco intorno alle cifre, senza rimozione delle doppie cornici e senza ritaglio della fascia superiore per la Smorfia, Tesseract fallisce la segmentazione della riga (`PSM.SINGLE_WORD`). Anche con preprocessing `smart`, resta però a **78.1%–79.0%** complessivo (sotto la soglia target dell'**85%**), perché il modello generico LSTM fatica sulle cifre isolate tipo stencil (`01b-g185`) e sul font molto condensato (`01c-m213`, `03a/03b`).
2. **PaddleOCR `en_PP-OCRv4_rec` (`naive` = 93.3% totale, 0/94 falsi positivi):**
   - Eccelle su **tutti** i font e colori reali (blu condensato 100%, verde su carta crema 96.3%, cartella inclinata con macchia/dito 100%, Smorfia 88.9%) perché l'architettura CRNN/SVTR con `height=48` gestisce naturalmente le sfumature grayscale e le proporzioni strette.
   - **0 falsi positivi su 94 celle vuote**, incluse tutte le illustrazioni della Smorfia (`Pulcinella`, `fontana`, `gambe`, ecc.), i codici `G 185` / `M 213`, la macchia e il dito! Il filtro per decina di colonna scarta automaticamente eventuali letture testuali o spurie.
   - **Perché `smart` è sceso leggermente su `01b-g185` (`21/27 → 17/27`):** la binarizzazione Otsu di `cleanAndPadCrop` ha spezzato ulteriormente le cifre stencil già sottili di `01b-g185` (`44 → k`, `46 → kc`), mentre ha aiutato su `01a-fortuna` (`25/27 → 26/27`) e ha individuato `6` (`raw="5"`) nella cella difficile `(1,0)` della Smorfia dove `naive` aveva restituito stringa vuota.
   - **Errori residui su `PaddleOCR naive` (solo 14 su 210 celle):**
     - **Confusione visiva `B↔8` / `1↔7`:** `01a (1,8) 85 → "B5"`, `02 (0,7) 75 → "15"`, `02 (2,7) 76 → "16"`. Nota: con un eventuale fallback mirato (`B→8`, `O→0` se produce un numero valido nella decina della colonna, oppure attivando `upper-left` solo quando `naive` non trova nulla come in `02 (1,0)=6`), diversi di questi casi sono già recuperabili o comunque ben al di sopra dell'85%.
     - **Cifre stencil `01b-g185`:** `11→"41"`, `26→20`, `44→"A"`, `46→"AC"`, `12→19`, `53→59` (font molto usurato/spezzato).

---

## 4. Verifica Vincolo RAM Web Worker (`<= 25 MB`)

La misura reale nel processo renderer/worker di Chromium via Playwright (`browser-bench.mjs`) evidenzia un dato importante da conoscere prima della Milestone 2:
- **PaddleOCR (`onnxruntime-web`):** il delta di memoria RSS di processo durante la scansione è **+167.4 MB** (incluso WASM runtime `14.16 MB`, modello FP32 `7.30 MB`, arena ONNX e overhead V8/JIT), e **`worker.terminate()` libera immediatamente 114.9 MB**.
- **Tesseract.js:** il delta RSS è **+118.1 MB**, e `worker.terminate()` libera **55.8 MB**.

**Implicazione critica per iOS Safari:** nessuno dei due motori resta sotto 25 MB di RSS totale di processo mentre il worker è vivo, ma il pattern **`worker.terminate()` a fine scansione** previsto nel design doc e in `TODOS.md` restituisce subito oltre ~115 MB al sistema operativo. Resta comunque essenziale testare 6 scansioni consecutive su un **iPhone fisico** (e valutare la quantizzazione **INT8** di `en_PP-OCRv4_rec_infer.onnx` per dimezzare l'impronta dei pesi in memoria, oltre a una configurazione ONNX con arena memory pattern disabilitata/ridotta se necessario).

---

## 5. Raccomandazione per Milestone 2

1. **Motore scelto: `onnxruntime-web` + PaddleOCR `en_PP-OCRv4_rec` (con filtro decina di colonna).**
   - È l'unico dei due motori a superare ampiamente il criterio di successo dell'**85%** su foto reali eterogenee (**93.3% complessivo**, **91.4%** sulle 6 cartelle complete, **0/94 falsi positivi**, **~0.9–1.0 s/cartella** in browser Web Worker).
   - `Tesseract.js` si ferma al **78–79%** anche con preprocessing avanzato e fallisce su cartelle vintage/condensate e stencil.
2. **Strategia di preprocessing ibrida per Milestone 2:**
   - Usare il ritaglio **`naive` (margine 10% su RGB/grayscale naturale senza thresholding distruttivo)** come primo passaggio per PaddleOCR (evita di rompere font serif/stencil sottili come `01b-g185`).
   - Attivare i ritagli mirati **`upper-band` / `upper-left`** (senza binarizzazione aggressiva, solo crop geometrico + padding bianco) **solo in fallback** se il primo passaggio restituisce vuoto o confidenza bassa — utile per celle Smorfia come `(1,0)=6`.
   - Aggiungere al post-processing `B→8`, `O→0`, `S→5` **solo come candidato con `needsReview: true`** quando la decina della colonna lo valida, così la cella viene precompilata ma segnalata in giallo per la verifica 1-tap.
3. **Azioni prima di chiudere il setup Milestone 2:**
   - Quantizzare `en_PP-OCRv4_rec_infer.onnx` in **INT8** (riduce modello da 7.3 MB a ~3.5–4.5 MB e porta il bundle offline gzipped a **~7–8 MB**).
   - Validare **6 scansioni consecutive + `worker.terminate()`** su un iPhone fisico (Safari iOS) per confermare l'assenza di reload del tab.
   - Confermare l'UX di **4 maniglie d'angolo + omografia** su ogni acquisizione (live `getUserMedia` e upload), dato che in 4 foto su 5 la griglia 3×9 non coincide coi bordi fisici del cartoncino.
