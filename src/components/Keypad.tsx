import { useState } from 'react';
import { parseKeypadInput } from '../engine/validator.ts';
import { ChevronDownIcon, UndoIcon } from './Icons.tsx';

interface KeypadProps {
  drawnNumbers: number[];
  disabled?: boolean;
  onDraw: (n: number) => void;
  onUndo: () => void;
}

const DIGITS = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '0'] as const;

export function Keypad({ drawnNumbers, disabled = false, onDraw, onUndo }: KeypadProps) {
  const [raw, setRaw] = useState('');
  const [collapsed, setCollapsed] = useState(false);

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
      className="fixed inset-x-0 bottom-0 z-30 mx-auto max-w-2xl sm:bottom-3 sm:px-3"
      style={{
        paddingBottom: 'env(safe-area-inset-bottom, 0px)',
      }}
    >
      <div
        className="flex flex-col gap-2.5 rounded-t-3xl border border-b-0 border-white/[0.1] bg-[#141722]/92 px-3.5 pb-3 pt-2.5 shadow-[0_-14px_45px_rgba(0,0,0,0.65)] backdrop-blur-2xl sm:rounded-3xl sm:border-b sm:px-4"
        style={{
          boxShadow:
            'inset 0 1px 0 rgba(255,255,255,0.08), 0 -14px 45px rgba(0,0,0,0.65)',
        }}
      >
        {/* Top bar: Recent drawn tokens + Undo + Collapse */}
        <div className="flex items-center justify-between gap-2">
          <div className="flex min-w-0 items-center gap-1.5 overflow-x-auto py-0.5">
            <span className="shrink-0 text-[11px] font-semibold tracking-wide text-zinc-400">
              Ultimi:
            </span>
            {recentFive.length === 0 ? (
              <span className="text-xs text-zinc-500">Nessuno estratto</span>
            ) : (
              recentFive.map((num, idx) => (
                <span
                  key={`${num}-${idx}`}
                  className={`inline-flex h-7 min-w-7 items-center justify-center rounded-full px-2 font-mono text-xs font-extrabold tabular-nums transition ${
                    idx === 0
                      ? 'bg-gradient-to-b from-rose-500 to-rose-700 text-white shadow-[0_4px_14px_rgba(225,29,72,0.45)] ring-1 ring-rose-300/40'
                      : 'border border-white/[0.08] bg-white/[0.06] text-zinc-200'
                  }`}
                >
                  {num}
                </span>
              ))
            )}
          </div>

          <div className="flex shrink-0 items-center gap-1.5">
            <button
              type="button"
              onClick={onUndo}
              disabled={disabled || drawnNumbers.length === 0}
              className="inline-flex items-center gap-1.5 rounded-xl border border-white/[0.1] bg-white/[0.05] px-3 py-1.5 text-xs font-bold text-zinc-200 transition hover:bg-white/[0.1] active:scale-95 disabled:cursor-not-allowed disabled:opacity-35"
            >
              <UndoIcon className="h-3.5 w-3.5" />
              Undo
            </button>

            <button
              type="button"
              aria-expanded={!collapsed}
              aria-label={collapsed ? 'Mostra tastierino' : 'Nascondi tastierino'}
              onClick={() => setCollapsed((prev) => !prev)}
              className="inline-flex h-8 w-8 items-center justify-center rounded-xl border border-white/[0.08] bg-white/[0.04] text-zinc-400 transition hover:bg-white/[0.1] hover:text-zinc-100 active:scale-95"
            >
              <ChevronDownIcon
                className={`h-4 w-4 transition-transform duration-200 ${collapsed ? 'rotate-180' : ''}`}
              />
            </button>
          </div>
        </div>

        {!collapsed && (
          <>
            {/* Digital readout + Backspace + Primary Segna CTA */}
            <div className="flex items-stretch gap-2">
              <div
                aria-live="polite"
                className={`flex flex-1 items-center justify-between rounded-2xl border px-3.5 py-1.5 transition ${
                  isInvalidNonEmpty
                    ? 'border-rose-500/60 bg-rose-950/50 text-rose-200'
                    : 'border-white/[0.08] bg-[#0B0D13]/90 text-zinc-100'
                }`}
              >
                <span className="text-xs font-medium text-zinc-400">Numero</span>
                <div className="flex items-baseline gap-2">
                  {isInvalidNonEmpty && (
                    <span className="text-[11px] font-semibold text-rose-300">Solo 1–90</span>
                  )}
                  <span className="min-w-[2ch] text-right font-mono text-2xl font-extrabold tracking-tight tabular-nums">
                    {raw || '—'}
                  </span>
                </div>
              </div>

              <button
                type="button"
                onClick={handleBackspace}
                disabled={raw.length === 0}
                aria-label="Cancella cifra"
                className="rounded-2xl border border-white/[0.1] bg-white/[0.05] px-4 text-base font-bold text-zinc-200 transition hover:bg-white/[0.1] active:scale-95 disabled:opacity-35"
              >
                ⌫
              </button>

              <button
                type="button"
                onClick={handleSubmit}
                disabled={disabled || !parsed.valid}
                className="rounded-2xl bg-gradient-to-b from-rose-500 to-rose-700 px-5 text-base font-extrabold text-white shadow-[0_6px_20px_rgba(225,29,72,0.38)] transition hover:from-rose-400 hover:to-rose-600 active:scale-[0.97] disabled:cursor-not-allowed disabled:from-zinc-800 disabled:to-zinc-800 disabled:text-zinc-500 disabled:shadow-none"
              >
                Segna
              </button>
            </div>

            {/* Tactile 5x2 glass digit keys */}
            <div className="grid grid-cols-5 gap-1.5">
              {DIGITS.map((d) => (
                <button
                  key={d}
                  type="button"
                  disabled={disabled}
                  onClick={() => handleDigit(d)}
                  className="min-h-11 rounded-2xl border border-white/[0.09] bg-white/[0.06] font-mono text-lg font-extrabold text-zinc-100 shadow-[inset_0_1px_0_rgba(255,255,255,0.08)] transition hover:bg-white/[0.12] active:scale-95 active:bg-white/[0.16] disabled:opacity-35"
                >
                  {d}
                </button>
              ))}
            </div>
          </>
        )}
      </div>
    </footer>
  );
}
