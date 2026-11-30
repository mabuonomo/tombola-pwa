import { useEffect, useId, useMemo, useState } from 'react';
import { TrophyIcon } from '../components/Icons.tsx';
import { ModalDialog } from '../components/ModalDialog.tsx';
import {
  PRIZE_DEFINITIONS,
  type CardMeta,
  type PrizeType,
  type TriggeredPrize,
} from '../engine/types.ts';
import { useCardPhotoUrl } from '../media/photo.ts';

interface PrizeVerifyModalProps {
  open: boolean;
  queue: TriggeredPrize[];
  cards: CardMeta[];
  drawnNumbers: number[];
  lastDrawnNumber: number | null;
  onClaimSelf: (item: TriggeredPrize) => void;
  onClaimManual: (item: TriggeredPrize) => void;
  onDismiss: (item: TriggeredPrize) => void;
}

const PRIZE_LABEL: Record<PrizeType, string> = Object.fromEntries(
  PRIZE_DEFINITIONS.map((d) => [d.type, d.label]),
) as Record<PrizeType, string>;

export function PrizeVerifyModal({
  open,
  queue,
  cards,
  drawnNumbers,
  lastDrawnNumber,
  onClaimSelf,
  onClaimManual,
  onDismiss,
}: PrizeVerifyModalProps) {
  const titleId = useId();
  const [showTabelloniere, setShowTabelloniere] = useState(false);
  const [selectedCardIdx, setSelectedCardIdx] = useState(0);

  const current = queue[0] ?? null;

  useEffect(() => {
    setShowTabelloniere(false);
    setSelectedCardIdx(0);
  }, [current?.prize, open]);

  const drawnSet = useMemo(() => new Set(drawnNumbers), [drawnNumbers]);
  const cardMap = useMemo(() => new Map(cards.map((c) => [c.id, c])), [cards]);

  const affectedCards = useMemo(() => {
    if (!current) return [];
    const ids =
      current.prize === 'tombola'
        ? current.winningCardIds
        : Array.from(new Set(current.winningRows.map((r) => r.cardId)));
    return ids.map((id) => cardMap.get(id)).filter((c): c is CardMeta => Boolean(c));
  }, [current, cardMap]);

  const activeCard = affectedCards[selectedCardIdx] ?? affectedCards[0] ?? null;
  const activePhotoUrl = useCardPhotoUrl(
    open && showTabelloniere && activeCard ? activeCard.id : null,
    Boolean(open && showTabelloniere && activeCard?.hasPhoto),
  );

  const winningNumbersForActiveCard = useMemo(() => {
    if (!current || !activeCard) return [];
    if (current.prize === 'tombola') {
      const nums: number[] = [];
      for (const row of activeCard.grid) {
        for (const cell of row) {
          if (cell !== null && drawnSet.has(cell)) nums.push(cell);
        }
      }
      return nums;
    }
    const matchingRows = current.winningRows.filter((r) => r.cardId === activeCard.id);
    const nums = new Set<number>();
    for (const ref of matchingRows) {
      const row = activeCard.grid[ref.rowIndex] ?? [];
      for (const cell of row) {
        if (cell !== null && drawnSet.has(cell)) nums.add(cell);
      }
    }
    return Array.from(nums);
  }, [current, activeCard, drawnSet]);

  const winningRowSetForActiveCard = useMemo(() => {
    if (!current || !activeCard) return new Set<number>();
    if (current.prize === 'tombola') return new Set([0, 1, 2]);
    return new Set(
      current.winningRows
        .filter((r) => r.cardId === activeCard.id)
        .map((r) => r.rowIndex),
    );
  }, [current, activeCard]);

  if (!current) {
    return null;
  }

  const prizeName = PRIZE_LABEL[current.prize];

  return (
    <ModalDialog
      open={open}
      onClose={() => onDismiss(current)}
      labelledBy={titleId}
      className={`w-full ${showTabelloniere ? 'max-w-2xl border-white/15 bg-[#090B10]' : 'max-w-md'}`}
    >
      {!showTabelloniere ? (
        <div className="flex flex-col gap-4 p-6 text-center">
          <div className="flex items-center justify-between text-xs font-bold uppercase tracking-wider">
            <span className="rounded-full border border-emerald-400/35 bg-emerald-500/15 px-3 py-1 font-mono text-emerald-300">
              Numero {lastDrawnNumber ?? '—'}
            </span>
            {queue.length > 1 && (
              <span className="rounded-full border border-amber-400/35 bg-amber-500/15 px-3 py-1 text-amber-200">
                Premio 1 di {queue.length}
              </span>
            )}
          </div>

          <div className="flex flex-col items-center py-2">
            <span className="mb-2 inline-flex h-12 w-12 items-center justify-center rounded-2xl border border-emerald-400/35 bg-emerald-500/15 text-emerald-300 shadow-[0_0_28px_rgba(16,185,129,0.28)]">
              <TrophyIcon className="h-6 w-6" />
            </span>
            <p className="text-xs font-extrabold uppercase tracking-widest text-rose-400">
              Hai fatto
            </p>
            <h1 id={titleId} className="mt-1 text-4xl font-black tracking-tight text-emerald-300">
              {prizeName.toUpperCase()}!
            </h1>
            {activeCard && (
              <p className="mt-1 text-sm font-semibold text-zinc-300">
                {affectedCards.map((c) => c.label).join(' · ')}
              </p>
            )}
          </div>

          <div className="flex flex-wrap justify-center gap-2 rounded-2xl border border-emerald-400/25 bg-emerald-500/10 p-3.5">
            {winningNumbersForActiveCard.map((n) => (
              <span
                key={n}
                className={`inline-flex h-11 min-w-11 items-center justify-center rounded-xl px-2.5 font-mono text-lg font-black tabular-nums ${
                  n === lastDrawnNumber
                    ? 'bg-gradient-to-b from-rose-500 to-rose-700 text-white shadow-[0_4px_14px_rgba(225,29,72,0.45)] ring-1 ring-rose-300/50'
                    : 'border border-emerald-400/35 bg-[#0D1017] text-emerald-200'
                }`}
              >
                {n}
              </span>
            ))}
          </div>

          <div className="flex flex-col gap-2">
            <button
              type="button"
              autoFocus
              onClick={() => onClaimSelf(current)}
              className="w-full rounded-2xl bg-gradient-to-b from-emerald-500 to-emerald-700 px-4 py-3 text-base font-extrabold text-white shadow-[0_8px_22px_rgba(16,185,129,0.35)] transition hover:from-emerald-400 hover:to-emerald-600 active:scale-[0.98]"
            >
              Segna premio vinto
            </button>

            <button
              type="button"
              onClick={() => setShowTabelloniere(true)}
              className="w-full rounded-2xl border border-white/[0.14] bg-white/[0.06] px-4 py-2.5 text-sm font-extrabold text-zinc-100 transition hover:bg-white/[0.12] active:scale-[0.98]"
            >
              Mostra al Tabelloniere
            </button>

            <div className="grid grid-cols-2 gap-2 pt-1">
              <button
                type="button"
                onClick={() => onClaimManual(current)}
                className="rounded-xl border border-amber-400/30 bg-amber-500/10 px-3 py-2 text-xs font-bold text-amber-200 transition hover:bg-amber-500/20 active:scale-95"
              >
                Già vinto da altri
              </button>
              <button
                type="button"
                onClick={() => onDismiss(current)}
                className="rounded-xl border border-white/[0.1] bg-white/[0.05] px-3 py-2 text-xs font-semibold text-zinc-300 transition hover:bg-white/[0.1] active:scale-95"
              >
                Chiudi
              </button>
            </div>
          </div>
        </div>
      ) : (
        <div className="flex flex-col gap-4 bg-[#090B10] p-5 text-white">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <p className="text-xs font-bold uppercase tracking-widest text-amber-400">
                Verifica Tabelloniere — {prizeName}
              </p>
              <h1 id={titleId} className="text-xl font-black tracking-tight text-white">
                {activeCard?.label ?? 'Cartella'}
              </h1>
            </div>
            <button
              type="button"
              onClick={() => setShowTabelloniere(false)}
              className="rounded-xl border border-white/[0.15] bg-white/[0.08] px-3.5 py-2 text-sm font-bold text-white transition hover:bg-white/[0.15] active:scale-95"
            >
              Torna indietro
            </button>
          </div>

          {affectedCards.length > 1 && (
            <div className="flex flex-wrap gap-2">
              {affectedCards.map((card, idx) => (
                <button
                  key={card.id}
                  type="button"
                  onClick={() => setSelectedCardIdx(idx)}
                  className={`rounded-xl px-3 py-1.5 text-xs font-bold transition ${
                    idx === selectedCardIdx
                      ? 'bg-amber-400 text-zinc-950'
                      : 'bg-white/[0.08] text-zinc-200 hover:bg-white/[0.15]'
                  }`}
                >
                  {card.label}
                </button>
              ))}
            </div>
          )}

          {/* Giant high-contrast winning numbers */}
          <div className="flex flex-wrap justify-center gap-2.5 rounded-2xl border border-white/[0.1] bg-[#131722] p-4">
            {winningNumbersForActiveCard.map((n) => (
              <span
                key={n}
                className="inline-flex h-16 min-w-16 items-center justify-center rounded-2xl bg-amber-400 px-3 font-mono text-3xl font-black tabular-nums text-zinc-950 shadow-[0_6px_20px_rgba(251,191,36,0.3)]"
              >
                {n}
              </span>
            ))}
          </div>

          {/* Photo if present, or high-contrast 3x9 digital grid fallback */}
          {activeCard?.hasPhoto && activePhotoUrl ? (
            <div className="flex flex-col gap-2">
              <p className="text-xs font-semibold uppercase tracking-wide text-zinc-400">
                Foto cartella fisica
              </p>
              <img
                src={activePhotoUrl}
                alt={`Foto originale ${activeCard.label}`}
                className="max-h-72 w-full rounded-2xl border border-white/[0.12] bg-black object-contain"
              />
            </div>
          ) : (
            <div className="flex flex-col gap-2">
              <div className="flex items-center justify-between">
                <p className="text-xs font-semibold uppercase tracking-wide text-zinc-400">
                  Griglia digitale 3x9
                </p>
                <span className="rounded-full bg-white/[0.08] px-2.5 py-0.5 text-[11px] font-medium text-zinc-300">
                  Nessuna foto salvata
                </span>
              </div>
              {activeCard && (
                <div
                  role="region"
                  aria-label={`Griglia verifica ${activeCard.label}`}
                  tabIndex={0}
                  className="overflow-x-auto rounded-2xl border border-white/[0.1] bg-[#131722] p-2"
                >
                  <div className="grid min-w-[300px] grid-cols-9 gap-1.5">
                    {activeCard.grid.map((row, rowIndex) =>
                      row.map((cell, colIndex) => {
                        const isDrawn = cell !== null && drawnSet.has(cell);
                        const isWinningCell = isDrawn && winningRowSetForActiveCard.has(rowIndex);
                        return (
                          <div
                            key={`${rowIndex}-${colIndex}`}
                            className={`flex aspect-square items-center justify-center rounded-xl font-mono text-sm font-black tabular-nums sm:text-base ${
                              cell === null
                                ? 'bg-[#090B10]/70 text-zinc-700'
                                : isWinningCell
                                  ? 'bg-amber-400 text-zinc-950 ring-2 ring-amber-200'
                                  : isDrawn
                                    ? 'bg-emerald-600 text-white'
                                    : 'bg-white/[0.08] text-zinc-300'
                            }`}
                          >
                            {cell ?? ''}
                          </div>
                        );
                      }),
                    )}
                  </div>
                </div>
              )}
            </div>
          )}

          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            <button
              type="button"
              onClick={() => onClaimSelf(current)}
              className="rounded-2xl bg-gradient-to-b from-emerald-500 to-emerald-700 px-4 py-3 text-sm font-extrabold text-white shadow-[0_6px_18px_rgba(16,185,129,0.3)] transition hover:from-emerald-400 hover:to-emerald-600 active:scale-[0.98]"
            >
              Segna premio vinto
            </button>
            <button
              type="button"
              onClick={() => onClaimManual(current)}
              className="rounded-2xl border border-amber-400/40 bg-amber-500/10 px-4 py-3 text-sm font-bold text-amber-200 transition hover:bg-amber-500/20 active:scale-[0.98]"
            >
              Già vinto da altri
            </button>
          </div>
        </div>
      )}
    </ModalDialog>
  );
}
