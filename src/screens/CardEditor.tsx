import { useEffect, useId, useMemo, useState } from 'react';
import { CardScannerModal } from '../components/CardScannerModal.tsx';
import { DecadePicker } from '../components/DecadePicker.tsx';
import { ModalDialog } from '../components/ModalDialog.tsx';
import { createEmptyGrid, type CardGrid, type CardMeta } from '../engine/types.ts';
import { validateCardGrid } from '../engine/validator.ts';
import { downscalePhoto, useCardPhotoUrl } from '../media/photo.ts';
import { defaultScannerAdapter } from '../scanner/paddleAdapter.ts';
import type { CardScannerAdapter, CardScanResult } from '../scanner/types.ts';

export interface CardEditorSavePayload {
  id?: string;
  label: string;
  grid: CardGrid;
  photoAction: 'keep' | 'replace' | 'remove';
  newPhotoBlob?: Blob;
}

interface CardEditorProps {
  open: boolean;
  editingCard: CardMeta | null;
  defaultLabel: string;
  scannerAdapter?: CardScannerAdapter;
  onSave: (payload: CardEditorSavePayload) => Promise<void> | void;
  onClose: () => void;
}

function cloneGrid(grid: CardGrid): CardGrid {
  return grid.map((row) => [...row]);
}

export function CardEditor({
  open,
  editingCard,
  defaultLabel,
  scannerAdapter = defaultScannerAdapter,
  onSave,
  onClose,
}: CardEditorProps) {
  const titleId = useId();
  const labelInputId = useId();
  const fileInputId = useId();

  const [label, setLabel] = useState(defaultLabel);
  const [grid, setGrid] = useState<CardGrid>(createEmptyGrid);
  const [activeCell, setActiveCell] = useState<{ row: number; col: number } | null>(null);

  const [photoAction, setPhotoAction] = useState<'keep' | 'replace' | 'remove'>('keep');
  const [newPhotoBlob, setNewPhotoBlob] = useState<Blob | undefined>(undefined);
  const [newPhotoPreviewUrl, setNewPhotoPreviewUrl] = useState<string | null>(null);
  const [photoError, setPhotoError] = useState<string | null>(null);
  const [processingPhoto, setProcessingPhoto] = useState(false);
  const [saving, setSaving] = useState(false);
  const [scannerOpen, setScannerOpen] = useState(false);
  const [reviewCells, setReviewCells] = useState<Set<string>>(() => new Set());
  const [cellCrops, setCellCrops] = useState<Record<string, string>>({});
  const [scanSummary, setScanSummary] = useState<string | null>(null);

  const existingPhotoUrl = useCardPhotoUrl(
    open && editingCard && photoAction === 'keep' ? editingCard.id : null,
    Boolean(open && editingCard?.hasPhoto && photoAction === 'keep'),
  );

  useEffect(() => {
    if (!open) return;
    setLabel(editingCard?.label ?? defaultLabel);
    setGrid(editingCard ? cloneGrid(editingCard.grid) : createEmptyGrid());
    setActiveCell(null);
    setPhotoAction('keep');
    setNewPhotoBlob(undefined);
    setPhotoError(null);
    setProcessingPhoto(false);
    setSaving(false);
    setScannerOpen(false);
    setReviewCells(new Set());
    setCellCrops({});
    setScanSummary(null);
  }, [open, editingCard, defaultLabel]);

  useEffect(() => {
    if (!newPhotoBlob) {
      setNewPhotoPreviewUrl(null);
      return;
    }
    const url = URL.createObjectURL(newPhotoBlob);
    setNewPhotoPreviewUrl(url);
    return () => {
      URL.revokeObjectURL(url);
    };
  }, [newPhotoBlob]);

  const validation = useMemo(() => validateCardGrid(grid), [grid]);

  const usedNumbersOnCard = useMemo(() => {
    const set = new Set<number>();
    for (const row of grid) {
      for (const cell of row) {
        if (cell !== null) set.add(cell);
      }
    }
    return set;
  }, [grid]);

  const displayedPhotoUrl =
    photoAction === 'replace'
      ? newPhotoPreviewUrl
      : photoAction === 'keep'
        ? existingPhotoUrl
        : null;

  async function handlePhotoUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setPhotoError(null);
    setProcessingPhoto(true);
    try {
      const scaled = await downscalePhoto(file, 1200, 0.82);
      setNewPhotoBlob(scaled);
      setPhotoAction('replace');
    } catch {
      setPhotoError('Impossibile elaborare la foto: puoi comunque inserire i numeri a mano.');
    } finally {
      setProcessingPhoto(false);
    }
  }

  function handleRemovePhoto() {
    setNewPhotoBlob(undefined);
    setPhotoAction('remove');
    setPhotoError(null);
    setCellCrops({});
    setReviewCells(new Set());
    setScanSummary(null);
  }

  function handleScanComplete(result: CardScanResult, scannedPhotoBlob: Blob) {
    setGrid(cloneGrid(result.grid));
    setNewPhotoBlob(scannedPhotoBlob);
    setPhotoAction('replace');
    setPhotoError(null);
    setCellCrops(result.cellCrops ?? {});

    const nextReview = new Set<string>();
    let recognizedCount = 0;
    for (const cell of result.cells) {
      if (cell.value !== null) recognizedCount++;
      if (cell.needsReview) nextReview.add(`${cell.row}-${cell.col}`);
    }
    setReviewCells(nextReview);

    const seconds = (result.durationMs / 1000).toFixed(1);
    setScanSummary(
      `Scansione completata (${seconds}s): ${recognizedCount} numeri rilevati${
        nextReview.size > 0
          ? ` · ${nextReview.size} ${nextReview.size === 1 ? 'cella gialla da verificare' : 'celle gialle da verificare'}.`
          : '.'
      }`,
    );
    setScannerOpen(false);
  }

  function handleScanManualFallback(capturedBlob: Blob, warningMessage?: string) {
    setNewPhotoBlob(capturedBlob);
    setPhotoAction('replace');
    setPhotoError(warningMessage ?? null);
    setCellCrops({});
    setReviewCells(new Set());
    setScanSummary(null);
    setScannerOpen(false);
  }

  function handleCellSelect(value: number | null) {
    if (!activeCell) return;
    const { row, col } = activeCell;
    setGrid((prev) => {
      const next = cloneGrid(prev);
      next[row][col] = value;
      return next;
    });
    setReviewCells((prev) => {
      const key = `${row}-${col}`;
      if (!prev.has(key)) return prev;
      const next = new Set(prev);
      next.delete(key);
      return next;
    });
    setActiveCell(null);
  }

  async function handleSubmit() {
    if (!validation.valid || saving) return;
    setSaving(true);
    try {
      await onSave({
        id: editingCard?.id,
        label: label.trim() || defaultLabel,
        grid,
        photoAction,
        newPhotoBlob,
      });
    } finally {
      setSaving(false);
    }
  }

  return (
    <ModalDialog
      open={open}
      onClose={onClose}
      labelledBy={titleId}
      className="w-full max-w-xl"
    >
      <div className="flex flex-col gap-4 p-5">
        <div className="flex items-center justify-between gap-2">
          <h1 id={titleId} className="text-lg font-extrabold tracking-tight text-zinc-100">
            {editingCard ? `Modifica ${editingCard.label}` : 'Nuova Cartella'}
          </h1>
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl border border-white/[0.1] bg-white/[0.05] px-3 py-1.5 text-xs font-semibold text-zinc-200 transition hover:bg-white/[0.1] active:scale-95"
          >
            Annulla
          </button>
        </div>

        {/* Card name */}
        <div className="flex flex-col gap-1.5">
          <label
            htmlFor={labelInputId}
            className="text-xs font-bold uppercase tracking-wider text-zinc-400"
          >
            Nome cartella
          </label>
          <input
            id={labelInputId}
            type="text"
            value={label}
            onChange={(e) => setLabel(e.target.value)}
            maxLength={40}
            placeholder={defaultLabel}
            className="w-full rounded-2xl border border-white/[0.1] bg-[#0D1017] px-3.5 py-2.5 text-base font-semibold text-zinc-100 placeholder:text-zinc-500 focus:border-rose-400 focus:outline-none"
          />
        </div>

        {/* Optional OCR scan + quick photo capture */}
        <div className="flex flex-col gap-2.5 rounded-2xl border border-white/[0.08] bg-[#0D1017] p-3.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <p className="text-sm font-bold text-zinc-100">Foto cartella (opzionale)</p>
              <p className="text-xs text-zinc-400">
                Ridimensionata in locale a max 1200 px per la verifica al tabelloniere.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setScannerOpen(true)}
                className="inline-flex items-center justify-center rounded-xl bg-gradient-to-b from-rose-500 to-rose-700 px-3.5 py-2 text-xs font-extrabold text-white shadow-[0_4px_14px_rgba(225,29,72,0.38)] transition hover:from-rose-400 hover:to-rose-600 active:scale-95"
              >
                Scansiona con OCR
              </button>
              <label
                htmlFor={fileInputId}
                className="inline-flex cursor-pointer items-center justify-center rounded-xl border border-white/[0.1] bg-white/[0.05] px-3 py-2 text-xs font-bold text-zinc-200 transition hover:bg-white/[0.1] active:scale-95"
              >
                {processingPhoto ? 'Ridimensiono...' : displayedPhotoUrl ? 'Cambia foto' : 'Scatta / Carica foto'}
              </label>
              <input
                id={fileInputId}
                type="file"
                accept="image/*"
                capture="environment"
                onChange={(e) => void handlePhotoUpload(e)}
                className="sr-only"
              />
              {displayedPhotoUrl && (
                <button
                  type="button"
                  onClick={handleRemovePhoto}
                  className="rounded-xl border border-white/[0.1] bg-white/[0.04] px-3 py-2 text-xs font-semibold text-zinc-300 transition hover:bg-white/[0.1] active:scale-95"
                >
                  Rimuovi
                </button>
              )}
            </div>
          </div>

          {scanSummary && (
            <p className="rounded-xl border border-emerald-400/30 bg-emerald-500/10 px-3 py-2 text-xs font-semibold text-emerald-200">
              {scanSummary}
            </p>
          )}

          {photoError && (
            <p className="rounded-xl border border-amber-400/30 bg-amber-500/10 px-3 py-2 text-xs font-medium text-amber-200">
              {photoError}
            </p>
          )}

          {displayedPhotoUrl && (
            <img
              src={displayedPhotoUrl}
              alt={`Anteprima foto ${label || defaultLabel}`}
              className="max-h-40 w-full rounded-xl border border-white/[0.08] bg-[#0B0D13] object-contain"
            />
          )}
        </div>

        {/* Interactive 3x9 grid */}
        <div className="flex flex-col gap-2">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold uppercase tracking-wider text-zinc-400">
              Griglia 3x9 — tocca una casella per inserire ({usedNumbersOnCard.size} numeri)
            </span>
          </div>

          <div
            role="region"
            aria-label="Griglia cartella 3 per 9"
            tabIndex={0}
            className="overflow-x-auto rounded-2xl border border-white/[0.08] bg-[#0B0D13] p-2"
          >
            <div className="grid min-w-[300px] grid-cols-9 gap-1.5">
              {grid.map((row, rowIndex) =>
                row.map((cell, colIndex) => {
                  const needsReview = reviewCells.has(`${rowIndex}-${colIndex}`);
                  return (
                    <button
                      key={`${rowIndex}-${colIndex}`}
                      type="button"
                      aria-label={`Riga ${rowIndex + 1} colonna ${colIndex + 1}: ${cell ?? 'vuota'}${needsReview ? ' (da verificare)' : ''}`}
                      onClick={() => setActiveCell({ row: rowIndex, col: colIndex })}
                      className={`flex aspect-square min-h-10 items-center justify-center rounded-xl border font-mono text-sm font-extrabold tabular-nums transition sm:text-base ${
                        needsReview
                          ? 'hot-pulse border-amber-400/75 bg-amber-400/20 text-amber-200 hover:bg-amber-400/30 active:scale-95'
                          : cell !== null
                            ? 'border-rose-400/45 bg-[#1D2233] text-zinc-100 shadow-[inset_0_1px_0_rgba(255,255,255,0.06)] hover:border-rose-400 active:scale-95'
                            : 'border-dashed border-white/[0.1] bg-white/[0.025] text-zinc-500 hover:border-white/25 hover:bg-white/[0.06] active:scale-95'
                      }`}
                    >
                      {cell ?? '·'}
                    </button>
                  );
                }),
              )}
            </div>
          </div>
        </div>

        {/* Blocking errors */}
        {validation.errors.length > 0 && (
          <div className="rounded-2xl border border-rose-500/35 bg-rose-500/12 p-3 text-xs text-rose-200">
            <p className="font-bold">Correggi prima di salvare:</p>
            <ul className="mt-1 list-disc space-y-0.5 pl-4">
              {validation.errors.map((err, idx) => (
                <li key={idx}>{err.message}</li>
              ))}
            </ul>
          </div>
        )}

        {/* Overridable yellow warnings */}
        {validation.warnings.length > 0 && (
          <div className="rounded-2xl border border-amber-400/30 bg-amber-500/10 p-3 text-xs text-amber-200">
            <p className="font-bold">Avvisi non bloccanti (puoi salvare comunque):</p>
            <ul className="mt-1 list-disc space-y-0.5 pl-4">
              {validation.warnings.map((warn, idx) => (
                <li key={idx}>{warn.message}</li>
              ))}
            </ul>
          </div>
        )}

        <div className="flex items-center justify-end gap-2 border-t border-white/[0.08] pt-3">
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl border border-white/[0.1] bg-white/[0.05] px-4 py-2.5 text-sm font-semibold text-zinc-200 transition hover:bg-white/[0.1] active:scale-95"
          >
            Annulla
          </button>
          <button
            type="button"
            disabled={!validation.valid || saving || processingPhoto}
            onClick={() => void handleSubmit()}
            className="rounded-2xl bg-gradient-to-b from-rose-500 to-rose-700 px-5 py-2.5 text-sm font-extrabold text-white shadow-[0_6px_20px_rgba(225,29,72,0.38)] transition hover:from-rose-400 hover:to-rose-600 active:scale-[0.98] disabled:cursor-not-allowed disabled:from-zinc-800 disabled:to-zinc-800 disabled:text-zinc-500 disabled:shadow-none"
          >
            {saving ? 'Salvataggio...' : 'Salva Cartella'}
          </button>
        </div>
      </div>

      {activeCell && (
        <DecadePicker
          open={true}
          rowIndex={activeCell.row}
          colIndex={activeCell.col}
          currentValue={grid[activeCell.row][activeCell.col]}
          usedNumbersOnCard={usedNumbersOnCard}
          cellCropUrl={cellCrops[`${activeCell.row}-${activeCell.col}`]}
          onSelect={handleCellSelect}
          onClose={() => setActiveCell(null)}
        />
      )}

      <CardScannerModal
        open={scannerOpen}
        scannerAdapter={scannerAdapter}
        onScanComplete={handleScanComplete}
        onManualFallback={handleScanManualFallback}
        onClose={() => setScannerOpen(false)}
      />
    </ModalDialog>
  );
}
