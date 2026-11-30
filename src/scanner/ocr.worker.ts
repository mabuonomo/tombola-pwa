import type { CardGrid } from '../engine/types.ts';
import {
  cropSubRgba,
  extractCell,
  hasMeaningfulContrast,
  normalizedCornersToPixels,
  warpPerspectiveRGBA,
} from './geometry.ts';
import { parseCellCandidate } from './postprocess.ts';
import { OCR_CACHE_NAME, type CellScanResult, type QuadCorners } from './types.ts';

interface OrtTensor {
  data: Float32Array;
  dims: readonly number[];
  dispose?: () => void;
}

interface OrtSession {
  inputNames: readonly string[];
  outputNames: readonly string[];
  run(feeds: Record<string, OrtTensor>): Promise<Record<string, OrtTensor>>;
  release(): Promise<void>;
}

interface OrtModule {
  env: {
    wasm: {
      numThreads: number;
      proxy: boolean;
      wasmPaths: string | { mjs?: string; wasm?: string };
      wasmBinary?: ArrayBuffer;
    };
  };
  Tensor: new (type: 'float32', data: Float32Array, dims: readonly number[]) => OrtTensor;
  InferenceSession: {
    create(
      buffer: Uint8Array,
      options: { executionProviders: string[] },
    ): Promise<OrtSession>;
  };
}

interface WorkerScanRequest {
  rgba: ArrayBuffer;
  width: number;
  height: number;
  corners: QuadCorners;
}

const TARGET_H = 48;

function resizeToHeightBgrFloat(
  rgba: Uint8ClampedArray,
  srcW: number,
  srcH: number,
  targetH = TARGET_H,
): { data: Float32Array; dims: [number, number, number, number] } {
  const scale = targetH / srcH;
  const scaledW = Math.max(1, Math.round(srcW * scale));
  const padW = Math.max(scaledW + 16, 64);
  const tensor = new Float32Array(3 * targetH * padW);
  tensor.fill(1.0);

  const planeSize = targetH * padW;
  for (let y = 0; y < targetH; y++) {
    const sy = (y + 0.5) / scale - 0.5;
    const y0 = Math.max(0, Math.min(srcH - 1, Math.floor(sy)));
    const y1 = Math.max(0, Math.min(srcH - 1, y0 + 1));
    const fy = Math.max(0, sy - y0);

    for (let x = 0; x < scaledW; x++) {
      const sx = (x + 0.5) / scale - 0.5;
      const x0 = Math.max(0, Math.min(srcW - 1, Math.floor(sx)));
      const x1 = Math.max(0, Math.min(srcW - 1, x0 + 1));
      const fx = Math.max(0, sx - x0);

      const i00 = (y0 * srcW + x0) * 4;
      const i10 = (y0 * srcW + x1) * 4;
      const i01 = (y1 * srcW + x0) * 4;
      const i11 = (y1 * srcW + x1) * 4;

      const r =
        (rgba[i00] * (1 - fx) + rgba[i10] * fx) * (1 - fy) +
        (rgba[i01] * (1 - fx) + rgba[i11] * fx) * fy;
      const g =
        (rgba[i00 + 1] * (1 - fx) + rgba[i10 + 1] * fx) * (1 - fy) +
        (rgba[i01 + 1] * (1 - fx) + rgba[i11 + 1] * fx) * fy;
      const b =
        (rgba[i00 + 2] * (1 - fx) + rgba[i10 + 2] * fx) * (1 - fy) +
        (rgba[i01 + 2] * (1 - fx) + rgba[i11 + 2] * fx) * fy;

      const pos = y * padW + x;
      tensor[pos] = (b / 255 - 0.5) / 0.5;
      tensor[planeSize + pos] = (g / 255 - 0.5) / 0.5;
      tensor[2 * planeSize + pos] = (r / 255 - 0.5) / 0.5;
    }
  }

  return { data: tensor, dims: [1, 3, targetH, padW] };
}

function decodeCtc(
  logits: Float32Array,
  dims: readonly number[],
  dict: readonly string[],
): { text: string; confidence: number } {
  const [, timeSteps, numClasses] = dims;
  let prevIdx = 0;
  let text = '';
  let probSum = 0;
  let charCount = 0;

  for (let t = 0; t < timeSteps; t++) {
    const off = t * numClasses;
    let bestIdx = 0;
    let bestVal = logits[offsetIndex(off, 0)];
    for (let c = 1; c < numClasses; c++) {
      const val = logits[off + c];
      if (val > bestVal) {
        bestVal = val;
        bestIdx = c;
      }
    }

    let bestProb = bestVal;
    if (bestVal > 1.0001 || bestVal < 0) {
      let sumExp = 0;
      for (let c = 0; c < numClasses; c++) {
        sumExp += Math.exp(logits[off + c] - bestVal);
      }
      bestProb = 1 / sumExp;
    }

    if (bestIdx !== 0 && bestIdx !== prevIdx) {
      const ch = bestIdx <= dict.length ? dict[bestIdx - 1] : ' ';
      text += ch;
      probSum += bestProb;
      charCount++;
    }
    prevIdx = bestIdx;
  }

  return {
    text: text.trim(),
    confidence: charCount > 0 ? probSum / charCount : 0,
  };
}

function offsetIndex(off: number, c: number): number {
  return off + c;
}

const workerScope = self as unknown as {
  location: Location;
  onmessage: ((e: MessageEvent<WorkerScanRequest>) => void) | null;
  postMessage(message: unknown, transfer?: Transferable[]): void;
};

async function readOcrAsset(assetPath: string, origin: string): Promise<Response> {
  const fullUrl = new URL(assetPath, origin).href;

  if (typeof caches !== 'undefined') {
    try {
      const cache = await caches.open(OCR_CACHE_NAME);
      const cached = (await cache.match(assetPath)) ?? (await cache.match(fullUrl));
      if (cached) return cached;
    } catch {
      // Ignore CacheStorage lookup errors and fall back to network fetch.
    }
  }

  const res = await fetch(fullUrl);
  if (!res.ok && res.status !== 0) {
    throw new Error('Risorse OCR offline non disponibili nella cache.');
  }

  if (typeof caches !== 'undefined') {
    try {
      const cache = await caches.open(OCR_CACHE_NAME);
      await cache.put(assetPath, res.clone());
    } catch {
      // Best-effort cache fill.
    }
  }

  return res;
}

async function runOcr(req: WorkerScanRequest) {
  const t0 = performance.now();
  const origin = workerScope.location.origin;

  const [ortMainRes, ortGlueRes, ortWasmRes, dictRes, modelRes] = await Promise.all([
    readOcrAsset('/ocr/ort.wasm.min.mjs', origin),
    readOcrAsset('/ocr/ort-wasm-simd-threaded.mjs', origin),
    readOcrAsset('/ocr/ort-wasm-simd-threaded.wasm', origin),
    readOcrAsset('/ocr/en_dict.txt', origin),
    readOcrAsset('/ocr/en_PP-OCRv4_rec_infer.onnx', origin),
  ]);

  const [ortMainText, ortGlueText, ortWasmBuf, dictText, modelBuf] = await Promise.all([
    ortMainRes.text(),
    ortGlueRes.text(),
    ortWasmRes.arrayBuffer(),
    dictRes.text(),
    modelRes.arrayBuffer(),
  ]);

  const ortMainBlobUrl = URL.createObjectURL(
    new Blob([ortMainText], { type: 'text/javascript' }),
  );
  const ortGlueBlobUrl = URL.createObjectURL(
    new Blob([ortGlueText], { type: 'text/javascript' }),
  );

  let session: OrtSession | null = null;

  try {
    const ort = (await import(/* @vite-ignore */ ortMainBlobUrl)) as OrtModule;

    ort.env.wasm.numThreads = 1;
    ort.env.wasm.proxy = false;
    ort.env.wasm.wasmPaths = { mjs: ortGlueBlobUrl };
    ort.env.wasm.wasmBinary = ortWasmBuf;

    const dict = dictText.replace(/\r/g, '').split('\n');
    if (dict[dict.length - 1] === '') dict.pop();

    session = await ort.InferenceSession.create(new Uint8Array(modelBuf), {
      executionProviders: ['wasm'],
    });

    const inputName = session.inputNames[0];
    const outputName = session.outputNames[0];

    const recognizeCrop = async (rgba: Uint8ClampedArray, w: number, h: number) => {
      if (!session) throw new Error('Sessione OCR non inizializzata.');
      const { data, dims } = resizeToHeightBgrFloat(rgba, w, h);
      const inputTensor = new ort.Tensor('float32', data, dims);
      const outputs = await session.run({ [inputName]: inputTensor });
      const out = outputs[outputName];
      const decoded = decodeCtc(out.data, out.dims, dict);
      inputTensor.dispose?.();
      out.dispose?.();
      return decoded;
    };

    const srcRgba = new Uint8ClampedArray(req.rgba);
    const pixelCorners = normalizedCornersToPixels(req.corners, req.width, req.height);
    const warped = warpPerspectiveRGBA(srcRgba, req.width, req.height, pixelCorners, 9);

    const grid: CardGrid = [
      Array<number | null>(9).fill(null),
      Array<number | null>(9).fill(null),
      Array<number | null>(9).fill(null),
    ];
    const cells: CellScanResult[] = [];

    for (let r = 0; r < 3; r++) {
      for (let c = 0; c < 9; c++) {
        const cell = extractCell(warped.data, warped.width, warped.height, r, c, 9, 0.1);
        const primaryOcr = await recognizeCrop(cell.data, cell.width, cell.height);
        let best = parseCellCandidate(primaryOcr.text, primaryOcr.confidence, c, 0.45);

        // Smorfia / illustration fallback: try geometric upper sub-crops only if primary found nothing
        if (best.value === null && hasMeaningfulContrast(cell.data)) {
          const upperBand = cropSubRgba(
            cell.data,
            cell.width,
            cell.height,
            0,
            0,
            cell.width,
            cell.height * 0.56,
          );
          const upperOcr = await recognizeCrop(upperBand.data, upperBand.width, upperBand.height);
          const upperCand = parseCellCandidate(upperOcr.text, upperOcr.confidence, c, 0.45);
          if (upperCand.value !== null) {
            best = upperCand;
          } else {
            const upperLeft = cropSubRgba(
              cell.data,
              cell.width,
              cell.height,
              0,
              0,
              cell.width * 0.58,
              cell.height * 0.58,
            );
            const ulOcr = await recognizeCrop(upperLeft.data, upperLeft.width, upperLeft.height);
            const ulCand = parseCellCandidate(ulOcr.text, ulOcr.confidence, c, 0.45);
            if (ulCand.value !== null) {
              best = ulCand;
            }
          }
        }

        grid[r][c] = best.value;
        cells.push({
          row: r,
          col: c,
          value: best.value,
          confidence: best.confidence,
          needsReview: best.needsReview,
          rawText: best.rawText,
        });
      }
    }

    const durationMs = Math.round(performance.now() - t0);
    return {
      grid,
      cells,
      warpedRgba: warped.data.buffer,
      warpedWidth: warped.width,
      warpedHeight: warped.height,
      durationMs,
    };
  } finally {
    await session?.release();
    URL.revokeObjectURL(ortMainBlobUrl);
    URL.revokeObjectURL(ortGlueBlobUrl);
  }
}

workerScope.onmessage = (event) => {
  void runOcr(event.data)
    .then((result) => {
      workerScope.postMessage({ ok: true, result }, [result.warpedRgba]);
    })
    .catch((err: unknown) => {
      const message = err instanceof Error ? err.message : 'Errore scansione OCR.';
      workerScope.postMessage({ ok: false, error: message });
    });
};
