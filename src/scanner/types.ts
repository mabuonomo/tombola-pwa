import type { CardGrid } from '../engine/types.ts';

export interface NormalizedPoint {
  x: number;
  y: number;
}

/** [TopLeft, TopRight, BottomRight, BottomLeft] normalized in [0..1]. */
export type QuadCorners = [
  NormalizedPoint,
  NormalizedPoint,
  NormalizedPoint,
  NormalizedPoint,
];

export const OCR_CACHE_NAME = 'tombola-ocr-assets-v1';

export const OCR_ASSET_URLS = [
  '/ocr/ort.wasm.min.mjs',
  '/ocr/ort-wasm-simd-threaded.mjs',
  '/ocr/ort-wasm-simd-threaded.wasm',
  '/ocr/en_PP-OCRv4_rec_infer.onnx',
  '/ocr/en_dict.txt',
] as const;

export interface CellScanResult {
  row: number;
  col: number;
  value: number | null;
  confidence: number;
  needsReview: boolean;
  rawText?: string;
}

export interface CardScanResult {
  grid: CardGrid;
  cells: CellScanResult[];
  durationMs: number;
  cellCrops?: Record<string, string>;
  rectifiedPhotoBlob?: Blob;
}

export type ScannerStatus =
  | 'idle'
  | 'preparing'
  | 'ready'
  | 'offline_unprepared'
  | 'error';

export class ScannerOfflineError extends Error {
  constructor(
    message = 'Scanner offline non ancora preparato: usa il mini-picker rapido.',
  ) {
    super(message);
    this.name = 'ScannerOfflineError';
  }
}

/** Milestone 2 extension seam for lazy-loaded Web Worker OCR scanners. */
export interface CardScannerAdapter {
  getStatus(): Promise<ScannerStatus>;
  prepareOfflineAssets(onProgress?: (loaded: number, total: number) => void): Promise<void>;
  scanDownscaledFrame(image: Blob, corners?: QuadCorners): Promise<CardScanResult>;
  dispose(): Promise<void>;
}
