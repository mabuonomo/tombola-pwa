import { useId, useState } from 'react';
import { getColumnRange } from '../engine/validator.ts';
import { ModalDialog } from './ModalDialog.tsx';

interface DecadePickerProps {
  open: boolean;
  rowIndex: number;
  colIndex: number;
  currentValue: number | null;
  usedNumbersOnCard: Set<number>;
  cellCropUrl?: string;
  onSelect: (value: number | null) => void;
  onClose: () => void;
}

const ALL_TOMBOLA_NUMBERS = Array.from({ length: 90 }, (_, i) => i + 1);

export function DecadePicker({
  open,
  rowIndex,
  colIndex,
  currentValue,
  usedNumbersOnCard,
  cellCropUrl,
  onSelect,
  onClose,
}: DecadePickerProps) {
  const titleId = useId();
  const [showAll, setShowAll] = useState(false);

  const range = getColumnRange(colIndex);
  const candidates = showAll ? ALL_TOMBOLA_NUMBERS : range.values;

  function pick(value: number | null) {
    setShowAll(false);
    onSelect(value);
  }

  function handleClose() {
    setShowAll(false);
    onClose();
  }

  return (
    <ModalDialog
      open={open}
      onClose={handleClose}
      labelledBy={titleId}
      lightDismiss
      className="w-full max-w-sm"
    >
      <div className="flex flex-col gap-3 p-4">
        <div className="flex items-start justify-between gap-2">
          <div>
            <h1 id={titleId} className="text-lg font-bold text-[#1C1917]">
              Cella R{rowIndex + 1} · C{colIndex + 1} ({range.min}–{range.max})
            </h1>
            <p className="text-xs text-stone-600">
              Decina colonna: {range.values.length} numeri
            </p>
          </div>
          <button
            type="button"
            onClick={handleClose}
            aria-label="Chiudi selettore numero"
            className="rounded-lg border border-stone-300 bg-white px-3 py-1.5 text-sm font-semibold text-stone-700 hover:bg-stone-100"
          >
            Chiudi
          </button>
        </div>

        {cellCropUrl && (
          <div className="flex items-center justify-between gap-3 rounded-xl border border-amber-300 bg-amber-50 px-3 py-2">
            <span className="text-xs font-bold text-amber-950">Ritaglio foto originale</span>
            <img
              src={cellCropUrl}
              alt={`Ritaglio cella R${rowIndex + 1} C${colIndex + 1}`}
              className="h-14 w-auto max-w-[140px] rounded-md border border-stone-300 bg-white object-contain"
            />
          </div>
        )}

        <div
          className={`grid gap-2 ${showAll ? 'max-h-72 grid-cols-6 overflow-y-auto pr-1' : 'grid-cols-4'}`}
        >
          {candidates.map((num, idx) => {
            const isCurrent = num === currentValue;
            const usedElsewhere = !isCurrent && usedNumbersOnCard.has(num);
            return (
              <button
                key={num}
                type="button"
                autoFocus={idx === 0}
                disabled={usedElsewhere}
                onClick={() => pick(num)}
                className={`min-h-11 rounded-xl border text-base font-bold transition ${
                  isCurrent
                    ? 'border-[#B91C1C] bg-[#B91C1C] text-white'
                    : usedElsewhere
                      ? 'cursor-not-allowed border-stone-200 bg-stone-100 text-stone-400 line-through'
                      : 'border-stone-300 bg-white text-[#1C1917] hover:border-[#B91C1C] hover:bg-red-50 active:scale-95'
                }`}
              >
                {num}
              </button>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-stone-200 pt-3">
          <button
            type="button"
            onClick={() => setShowAll((prev) => !prev)}
            className="rounded-xl border border-amber-300 bg-amber-50 px-3 py-2 text-xs font-semibold text-amber-900 hover:bg-amber-100"
          >
            {showAll ? `Solo decina (${range.min}-${range.max})` : 'Tutti 1-90 (non standard)'}
          </button>

          <button
            type="button"
            onClick={() => pick(null)}
            className="rounded-xl border border-stone-300 bg-white px-3.5 py-2 text-sm font-semibold text-stone-800 hover:bg-stone-100"
          >
            Vuota / Cancella
          </button>
        </div>
      </div>
    </ModalDialog>
  );
}
