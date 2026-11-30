import type { CardGrid } from '../engine/types.ts';
import { DEFAULT_QUAD_CORNERS } from './geometry.ts';
import {
  OCR_ASSET_URLS,
  OCR_CACHE_NAME,
  ScannerOfflineError,
  type CardScannerAdapter,
  type CardScanResult,
  type CellScanResult,
  type QuadCorners,
  type ScannerStatus,
} from './types.ts';

interface WorkerPayload {
  grid: CardGrid;
  cells: CellScanResult[];
  warpedRgba: ArrayBuffer;
  warpedWidth: number;
  warpedHeight: number;
  durationMs: number;
}

type WorkerResponse =
  | { ok: true; result: WorkerPayload }
  | { ok: false; error: string };

const MIN_REQUIRED_FREE_BYTES = 30 * 1024 * 1024;

function loadImageElement(blob: Blob): Promise<{ image: HTMLImageElement; cleanup: () => void }> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(blob);
    const img = new Image();
    img.onload = () => resolve({ image: img, cleanup: () => URL.revokeObjectURL(url) });
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('Impossibile decodificare la foto.'));
    };
    img.src = url;
  });
}

async function decodeDownscaledRgba(
  blob: Blob,
  maxWidth = 1200,
): Promise<{ rgba: Uint8ClampedArray; width: number; height: number }> {
  const canvas = document.createElement('canvas');
  let bitmap: ImageBitmap | null = null;
  let cleanupFallback: (() => void) | null = null;

  try {
    let source: CanvasImageSource;
    let srcW: number;
    let srcH: number;

    if (typeof createImageBitmap === 'function') {
      bitmap = await createImageBitmap(blob);
      source = bitmap;
      srcW = bitmap.width;
      srcH = bitmap.height;
    } else {
      const loaded = await loadImageElement(blob);
      source = loaded.image;
      srcW = loaded.image.naturalWidth || loaded.image.width;
      srcH = loaded.image.naturalHeight || loaded.image.height;
      cleanupFallback = loaded.cleanup;
    }

    const scale = srcW > maxWidth ? maxWidth / srcW : 1;
    const width = Math.max(1, Math.round(srcW * scale));
    const height = Math.max(1, Math.round(srcH * scale));
    canvas.width = width;
    canvas.height = height;

    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Contesto 2D non disponibile.');
    ctx.drawImage(source, 0, 0, width, height);
    const imageData = ctx.getImageData(0, 0, width, height);
    return { rgba: imageData.data, width, height };
  } finally {
    bitmap?.close();
    cleanupFallback?.();
    canvas.width = 0;
    canvas.height = 0;
  }
}

function canvasToJpegBlob(canvas: HTMLCanvasElement, quality: number): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (blob) resolve(blob);
        else reject(new Error('Impossibile generare anteprima JPEG.'));
      },
      'image/jpeg',
      quality,
    );
  });
}

async function buildArtifactsFromWarped(
  warpedBuffer: ArrayBuffer,
  warpedWidth: number,
  warpedHeight: number,
): Promise<{ rectifiedPhotoBlob: Blob; cellCrops: Record<string, string> }> {
  const fullCanvas = document.createElement('canvas');
  const cellCanvas = document.createElement('canvas');

  try {
    fullCanvas.width = warpedWidth;
    fullCanvas.height = warpedHeight;
    const fullCtx = fullCanvas.getContext('2d');
    if (!fullCtx) throw new Error('Contesto 2D non disponibile.');

    const clamped = new Uint8ClampedArray(warpedBuffer);
    fullCtx.putImageData(new ImageData(clamped, warpedWidth, warpedHeight), 0, 0);
    const rectifiedPhotoBlob = await canvasToJpegBlob(fullCanvas, 0.84);

    const cellCrops: Record<string, string> = {};
    const cellW = warpedWidth / 9;
    const cellH = warpedHeight / 3;
    const cropCtx = cellCanvas.getContext('2d');

    if (cropCtx) {
      for (let r = 0; r < 3; r++) {
        for (let c = 0; c < 9; c++) {
          const sx = Math.max(0, Math.round(c * cellW + cellW * 0.04));
          const sy = Math.max(0, Math.round(r * cellH + cellH * 0.04));
          const sw = Math.max(1, Math.round(cellW * 0.92));
          const sh = Math.max(1, Math.round(cellH * 0.92));
          cellCanvas.width = sw;
          cellCanvas.height = sh;
          cropCtx.drawImage(fullCanvas, sx, sy, sw, sh, 0, 0, sw, sh);
          cellCrops[`${r}-${c}`] = cellCanvas.toDataURL('image/jpeg', 0.85);
        }
      }
    }

    return { rectifiedPhotoBlob, cellCrops };
  } finally {
    fullCanvas.width = 0;
    fullCanvas.height = 0;
    cellCanvas.width = 0;
    cellCanvas.height = 0;
  }
}

async function areAllOcrAssetsCached(): Promise<boolean> {
  if (typeof caches === 'undefined') return false;
  try {
    const cache = await caches.open(OCR_CACHE_NAME);
    const matches = await Promise.all(OCR_ASSET_URLS.map((url) => cache.match(url)));
    return matches.every(Boolean);
  } catch {
    return false;
  }
}

export function createPaddleScannerAdapter(): CardScannerAdapter {
  let preparing = false;

  return {
    async getStatus(): Promise<ScannerStatus> {
      if (preparing) return 'preparing';
      const cached = await areAllOcrAssetsCached();
      if (cached) return 'ready';
      if (typeof navigator !== 'undefined' && navigator.onLine === false) {
        return 'offline_unprepared';
      }
      return 'idle';
    },

    async prepareOfflineAssets(onProgress?: (loaded: number, total: number) => void): Promise<void> {
      if (typeof navigator !== 'undefined' && navigator.onLine === false) {
        throw new ScannerOfflineError(
          'Sei offline: collegati a internet una volta per preparare lo scanner offline.',
        );
      }

      if (typeof navigator !== 'undefined' && navigator.storage?.estimate) {
        try {
          const est = await navigator.storage.estimate();
          if (
            typeof est.quota === 'number' &&
            typeof est.usage === 'number' &&
            est.quota - est.usage < MIN_REQUIRED_FREE_BYTES
          ) {
            throw new Error(
              'Spazio di archiviazione insufficiente (servono almeno 30 MB liberi).',
            );
          }
        } catch (err) {
          if (err instanceof Error && err.message.includes('Spazio di archiviazione')) {
            throw err;
          }
        }
      }

      preparing = true;
      try {
        const cache = typeof caches !== 'undefined' ? await caches.open(OCR_CACHE_NAME) : null;
        const total = OCR_ASSET_URLS.length;
        onProgress?.(0, total);

        for (let i = 0; i < total; i++) {
          const url = OCR_ASSET_URLS[i];
          const response = await fetch(url);
          if (!response.ok && response.status !== 0) {
            throw new Error(`Download asset OCR fallito (${url}: HTTP ${response.status}).`);
          }
          if (cache) {
            await cache.put(url, response.clone());
          }
          onProgress?.(i + 1, total);
        }
      } finally {
        preparing = false;
      }
    },

    async scanDownscaledFrame(
      image: Blob,
      corners: QuadCorners = DEFAULT_QUAD_CORNERS,
    ): Promise<CardScanResult> {
      const status = await this.getStatus();
      if (status === 'offline_unprepared') {
        throw new ScannerOfflineError();
      }

      const { rgba, width, height } = await decodeDownscaledRgba(image, 1200);
      const worker = new Worker(new URL('./ocr.worker.ts', import.meta.url), {
        type: 'module',
      });

      try {
        const payload = await new Promise<WorkerPayload>((resolve, reject) => {
          worker.onmessage = (event: MessageEvent<WorkerResponse>) => {
            if (event.data.ok) {
              resolve(event.data.result);
            } else {
              reject(new Error(event.data.error));
            }
          };
          worker.onerror = (err) => {
            reject(new Error(err.message || 'Errore imprevisto nel Web Worker OCR.'));
          };

          const transferableBuffer = rgba.buffer;
          worker.postMessage({ rgba: transferableBuffer, width, height, corners }, [
            transferableBuffer,
          ]);
        });

        const artifacts = await buildArtifactsFromWarped(
          payload.warpedRgba,
          payload.warpedWidth,
          payload.warpedHeight,
        );

        return {
          grid: payload.grid,
          cells: payload.cells,
          durationMs: payload.durationMs,
          cellCrops: artifacts.cellCrops,
          rectifiedPhotoBlob: artifacts.rectifiedPhotoBlob,
        };
      } finally {
        // Critical iOS WebKit rule: terminate worker immediately after scan so WASM heap is reclaimed.
        worker.terminate();
      }
    },

    async dispose(): Promise<void> {
      // Workers are short-lived and terminated per scan.
    },
  };
}

export const defaultScannerAdapter = createPaddleScannerAdapter();
