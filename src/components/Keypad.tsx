import { useState } from 'react';
import { parseKeypadInput } from '../engine/validator.ts';

interface KeypadProps {
  drawnNumbers: number[];
  disabled?: boolean;
  onDraw: (n: number) => void;
  onUndo: () => void;
}

const DIGITS = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '0'] as const;

export function Keypad({ drawnNumbers, disabled = false, onDraw, onUndo }: KeypadProps) {
  const [raw, setRaw] = useState('');

  const parsed = parseKeypadInput(raw);
  const isInvalidNonEmpty = raw.length > 0 && !parsed.valid;
  const recentFive = drawnNumbers.slice(-5).reverse();

  function handleDigit(d: string) {
    if (disabled) return;
    setRaw((prev) => (prev.length >= 2 ? d : prev + d));
  }

  function handleBackspace() {
    setRaw((prev) => prev.slice(0, -1));
  }

  function handleSubmit() {
    if (disabled || !parsed.valid || parsed.value === null) return;
    onDraw(parsed.value);
    setRaw('');
  }

  return (
    <footer
      aria-label="Tastierino numeri estratti"
      className="fixed inset-x-0 bottom-0 z-30 border-t border-stone-300 bg-[#FAF6EF]/95 shadow-[0_-6px_20px_rgba(28,25,23,0.08)] backdrop-blur-sm"
      style={{
        paddingBottom: 'max(0.65rem, env(safe-area-inset-bottom, 0px))',
        paddingLeft: 'max(0.75rem, env(safe-area-inset-left, 0px))',
        paddingRight: 'max(0.75rem, env(safe-area-inset-right, 0px))',
      }}
    >
      <div className="mx-auto flex max-w-2xl flex-col gap-2 pt-2">
        {/* Recent drawn pills + Undo */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex min-w-0 items-center gap-1.5 overflow-x-auto">
            <span className="shrink-0 text-[11px] font-semibold uppercase tracking-wide text-stone-500">
              Ultimi:
            </span>
            {recentFive.length === 0 ? (
              <span className="text-xs text-stone-500">Nessuno estratto</span>
            ) : (
              recentFive.map((num, idx) => (
                <span
                  key={`${num}-${idx}`}
                  className={`inline-flex h-7 min-w-7 items-center justify-center rounded-full px-2 text-xs font-bold ${
                    idx === 0
                      ? 'bg-[#B91C1C] text-white ring-2 ring-[#B91C1C]/30'
                      : 'bg-stone-200 text-stone-800'
                  }`}
                >
                  {num}
                </span>
              ))
            )}
          </div>

          <button
            type="button"
            onClick={onUndo}
            disabled={disabled || drawnNumbers.length === 0}
            className="shrink-0 rounded-xl border border-stone-300 bg-white px-3 py-1.5 text-sm font-bold text-stone-800 shadow-xs transition hover:bg-stone-100 disabled:cursor-not-allowed disabled:opacity-40"
          >
            Undo
          </button>
        </div>

        {/* Display + Segna */}
        <div className="flex items-stretch gap-2">
          <div
            aria-live="polite"
            className={`flex flex-1 items-center justify-between rounded-xl border px-3 py-1.5 ${
              isInvalidNonEmpty
                ? 'border-red-400 bg-red-50 text-red-800'
                : 'border-stone-300 bg-white text-[#1C1917]'
            }`}
          >
            <span className="text-xs font-semibold text-stone-500">Numero</span>
            <div className="flex items-baseline gap-2">
              {isInvalidNonEmpty && (
                <span className="text-[11px] font-semibold text-red-700">Solo 1–90</span>
              )}
              <span className="min-w-[2ch] text-right font-mono text-2xl font-extrabold tabular-nums">
                {raw || '—'}
              </span>
            </div>
          </div>

          <button
            type="button"
            onClick={handleBackspace}
            disabled={raw.length === 0}
            aria-label="Cancella cifra"
            className="rounded-xl border border-stone-300 bg-white px-3.5 text-base font-bold text-stone-700 hover:bg-stone-100 disabled:opacity-40"
          >
            ⌫
          </button>

          <button
            type="button"
            onClick={handleSubmit}
            disabled={disabled || !parsed.valid}
            className="rounded-xl bg-[#B91C1C] px-5 text-base font-extrabold text-white shadow-sm transition hover:bg-[#991B1B] active:scale-[0.98] disabled:cursor-not-allowed disabled:bg-stone-300 disabled:text-stone-500"
          >
            Segna
          </button>
        </div>

        {/* Tactile 0-9 keypad */}
        <div className="grid grid-cols-5 gap-1.5">
          {DIGITS.map((d) => (
            <button
              key={d}
              type="button"
              disabled={disabled}
              onClick={() => handleDigit(d)}
              className="min-h-11 rounded-xl border border-stone-300 bg-white text-lg font-extrabold text-[#1C1917] shadow-2xs transition hover:bg-stone-50 active:scale-95 active:bg-stone-100 disabled:opacity-40"
            >
              {d}
            </button>
          ))}
        </div>
      </div>
    </footer>
  );
}
