import { useId, useState } from 'react';
import { getColumnRange } from '../engine/validator.ts';
import { CloseIcon } from './Icons.tsx';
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
      <div className="flex flex-col gap-3.5 p-5">
        <div className="flex items-start justify-between gap-2">
          <div>
            <h1 id={titleId} className="text-lg font-extrabold tracking-tight text-zinc-100">
              Cella R{rowIndex + 1} · C{colIndex + 1}{' '}
              <span className="font-mono text-rose-400">
                ({range.min}–{range.max})
              </span>
            </h1>
            <p className="text-xs text-zinc-400">
              Decina colonna: {range.values.length} numeri
            </p>
          </div>
          <button
            type="button"
            onClick={handleClose}
            aria-label="Chiudi selettore numero"
            className="inline-flex items-center gap-1 rounded-xl border border-white/[0.1] bg-white/[0.05] px-3 py-1.5 text-xs font-semibold text-zinc-200 transition hover:bg-white/[0.1] active:scale-95"
          >
            <CloseIcon className="h-3.5 w-3.5" />
            Chiudi
          </button>
        </div>

        {cellCropUrl && (
          <div className="flex items-center justify-between gap-3 rounded-2xl border border-amber-400/30 bg-amber-500/10 px-3.5 py-2.5">
            <span className="text-xs font-bold text-amber-200">Ritaglio foto originale</span>
            <img
              src={cellCropUrl}
              alt={`Ritaglio cella R${rowIndex + 1} C${colIndex + 1}`}
              className="h-14 w-auto max-w-[140px] rounded-xl border border-white/15 bg-white object-contain shadow-sm"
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
                className={`min-h-11 rounded-2xl border font-mono text-base font-extrabold tabular-nums transition ${
                  isCurrent
                    ? 'border-rose-400 bg-gradient-to-b from-rose-500 to-rose-700 text-white shadow-[0_4px_14px_rgba(225,29,72,0.4)]'
                    : usedElsewhere
                      ? 'cursor-not-allowed border-white/[0.04] bg-white/[0.02] text-zinc-600 line-through'
                      : 'border-white/[0.1] bg-white/[0.06] text-zinc-100 shadow-[inset_0_1px_0_rgba(255,255,255,0.06)] hover:border-rose-400/50 hover:bg-rose-500/15 active:scale-95'
                }`}
              >
                {num}
              </button>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-white/[0.08] pt-3">
          <button
            type="button"
            onClick={() => setShowAll((prev) => !prev)}
            className="rounded-xl border border-amber-400/30 bg-amber-500/10 px-3 py-2 text-xs font-semibold text-amber-200 transition hover:bg-amber-500/20 active:scale-95"
          >
            {showAll ? `Solo decina (${range.min}-${range.max})` : 'Tutti 1-90 (non standard)'}
          </button>

          <button
            type="button"
            onClick={() => pick(null)}
            className="rounded-xl border border-white/[0.1] bg-white/[0.05] px-3.5 py-2 text-xs font-semibold text-zinc-200 transition hover:bg-white/[0.1] active:scale-95"
          >
            Vuota / Cancella
          </button>
        </div>
      </div>
    </ModalDialog>
  );
}
