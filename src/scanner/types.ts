import type { CardGrid } from '../engine/types.ts';

export interface CellScanResult {
  row: number;
  col: number;
  value: number | null;
  confidence: number;
  needsReview: boolean;
}

export interface CardScanResult {
  grid: CardGrid;
  cells: CellScanResult[];
  durationMs: number;
}

export type ScannerStatus =
  | 'idle'
  | 'preparing'
  | 'ready'
  | 'offline_unprepared'
  | 'error';

/** Milestone 2 extension seam for lazy-loaded Web Worker OCR scanners. */
export interface CardScannerAdapter {
  getStatus(): Promise<ScannerStatus>;
  prepareOfflineAssets(): Promise<void>;
  scanDownscaledFrame(image: Blob): Promise<CardScanResult>;
  dispose(): Promise<void>;
}
