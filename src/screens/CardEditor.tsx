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
      <div className="flex flex-col gap-4 p-4 sm:p-5">
        <div className="flex items-center justify-between gap-2">
          <h1 id={titleId} className="text-lg font-extrabold text-[#1C1917]">
            {editingCard ? `Modifica ${editingCard.label}` : 'Nuova Cartella'}
          </h1>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-stone-300 bg-white px-3 py-1.5 text-sm font-semibold text-stone-700 hover:bg-stone-100"
          >
            Annulla
          </button>
        </div>

        {/* Card name */}
        <div className="flex flex-col gap-1">
          <label htmlFor={labelInputId} className="text-xs font-bold uppercase tracking-wide text-stone-600">
            Nome cartella
          </label>
          <input
            id={labelInputId}
            type="text"
            value={label}
            onChange={(e) => setLabel(e.target.value)}
            maxLength={40}
            placeholder={defaultLabel}
            className="w-full rounded-xl border border-stone-300 bg-white px-3 py-2 text-base font-semibold text-[#1C1917] focus:border-[#B91C1C] focus:outline-none"
          />
        </div>

        {/* Optional quick photo capture */}
        <div className="flex flex-col gap-2 rounded-xl border border-stone-200 bg-white p-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <p className="text-sm font-bold text-[#1C1917]">Foto cartella (opzionale)</p>
              <p className="text-xs text-stone-600">
                Ridimensionata in locale a max 1200 px per la verifica al tabelloniere.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setScannerOpen(true)}
                className="inline-flex items-center justify-center rounded-xl bg-[#B91C1C] px-3 py-2 text-xs font-extrabold text-white shadow-xs hover:bg-[#991B1B]"
              >
                Scansiona con OCR
              </button>
              <label
                htmlFor={fileInputId}
                className="inline-flex cursor-pointer items-center justify-center rounded-xl border border-stone-300 bg-[#FAF6EF] px-3 py-2 text-xs font-bold text-[#1C1917] hover:bg-stone-100"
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
                  className="rounded-xl border border-stone-300 bg-white px-3 py-2 text-xs font-semibold text-stone-700 hover:bg-stone-100"
                >
                  Rimuovi
                </button>
              )}
            </div>
          </div>

          {scanSummary && (
            <p className="rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-1.5 text-xs font-semibold text-emerald-950">
              {scanSummary}
            </p>
          )}

          {photoError && (
            <p className="rounded-lg bg-amber-50 px-2.5 py-1.5 text-xs font-medium text-amber-900">
              {photoError}
            </p>
          )}

          {displayedPhotoUrl && (
            <img
              src={displayedPhotoUrl}
              alt={`Anteprima foto ${label || defaultLabel}`}
              className="max-h-40 w-full rounded-lg border border-stone-200 object-contain bg-stone-50"
            />
          )}
        </div>

        {/* Interactive 3x9 grid */}
        <div className="flex flex-col gap-2">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold uppercase tracking-wide text-stone-600">
              Griglia 3x9 — tocca una casella per inserire ({usedNumbersOnCard.size} numeri)
            </span>
          </div>

          <div
            role="region"
            aria-label="Griglia cartella 3 per 9"
            tabIndex={0}
            className="overflow-x-auto rounded-xl border-2 border-[#B91C1C]/30 bg-white p-1.5"
          >
            <div className="grid min-w-[300px] grid-cols-9 gap-1">
              {grid.map((row, rowIndex) =>
                row.map((cell, colIndex) => {
                  const needsReview = reviewCells.has(`${rowIndex}-${colIndex}`);
                  return (
                    <button
                      key={`${rowIndex}-${colIndex}`}
                      type="button"
                      aria-label={`Riga ${rowIndex + 1} colonna ${colIndex + 1}: ${cell ?? 'vuota'}${needsReview ? ' (da verificare)' : ''}`}
                      onClick={() => setActiveCell({ row: rowIndex, col: colIndex })}
                      className={`flex aspect-square min-h-10 items-center justify-center rounded-lg border text-sm font-extrabold transition sm:text-base ${
                        needsReview
                          ? 'border-amber-500 bg-amber-100 text-amber-950 ring-2 ring-amber-300 hover:bg-amber-200'
                          : cell !== null
                            ? 'border-[#B91C1C]/40 bg-[#FAF6EF] text-[#1C1917] hover:border-[#B91C1C]'
                            : 'border-dashed border-stone-300 bg-stone-50 text-stone-400 hover:border-stone-400 hover:bg-stone-100'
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
          <div className="rounded-xl border border-red-300 bg-red-50 p-3 text-xs text-red-900">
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
          <div className="rounded-xl border border-amber-300 bg-amber-50 p-3 text-xs text-amber-950">
            <p className="font-bold">Avvisi non bloccanti (puoi salvare comunque):</p>
            <ul className="mt-1 list-disc space-y-0.5 pl-4">
              {validation.warnings.map((warn, idx) => (
                <li key={idx}>{warn.message}</li>
              ))}
            </ul>
          </div>
        )}

        <div className="flex items-center justify-end gap-2 border-t border-stone-200 pt-3">
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl border border-stone-300 bg-white px-4 py-2.5 text-sm font-semibold text-stone-700 hover:bg-stone-100"
          >
            Annulla
          </button>
          <button
            type="button"
            disabled={!validation.valid || saving || processingPhoto}
            onClick={() => void handleSubmit()}
            className="rounded-xl bg-[#B91C1C] px-5 py-2.5 text-sm font-extrabold text-white shadow-sm hover:bg-[#991B1B] disabled:cursor-not-allowed disabled:bg-stone-300 disabled:text-stone-500"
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
