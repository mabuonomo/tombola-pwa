import { useEffect, useId, useMemo, useState } from 'react';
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
      className={`w-full ${showTabelloniere ? 'max-w-2xl bg-stone-950 text-white border-stone-700' : 'max-w-md'}`}
    >
      {!showTabelloniere ? (
        <div className="flex flex-col gap-4 p-5 text-center">
          <div className="flex items-center justify-between text-xs font-bold uppercase tracking-wider text-stone-500">
            <span className="rounded-full bg-emerald-100 px-2.5 py-1 text-emerald-800">
              Numero {lastDrawnNumber ?? '—'}
            </span>
            {queue.length > 1 && (
              <span className="rounded-full bg-amber-100 px-2.5 py-1 text-amber-900">
                Premio 1 di {queue.length}
              </span>
            )}
          </div>

          <div className="py-2">
            <p className="text-xs font-extrabold uppercase tracking-widest text-[#B91C1C]">
              Hai fatto
            </p>
            <h1 id={titleId} className="mt-1 text-4xl font-black tracking-tight text-[#15803D]">
              {prizeName.toUpperCase()}!
            </h1>
            {activeCard && (
              <p className="mt-1 text-sm font-semibold text-stone-700">
                {affectedCards.map((c) => c.label).join(' · ')}
              </p>
            )}
          </div>

          <div className="flex flex-wrap justify-center gap-2 rounded-2xl border border-emerald-200 bg-emerald-50 p-3">
            {winningNumbersForActiveCard.map((n) => (
              <span
                key={n}
                className={`inline-flex h-11 min-w-11 items-center justify-center rounded-xl px-2 text-lg font-black ${
                  n === lastDrawnNumber
                    ? 'bg-[#B91C1C] text-white ring-2 ring-[#B91C1C]/40'
                    : 'bg-white text-emerald-900 border border-emerald-300'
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
              className="w-full rounded-xl bg-[#15803D] px-4 py-3 text-base font-extrabold text-white shadow-sm hover:bg-[#166534]"
            >
              Segna premio vinto
            </button>

            <button
              type="button"
              onClick={() => setShowTabelloniere(true)}
              className="w-full rounded-xl border-2 border-[#1C1917] bg-white px-4 py-2.5 text-sm font-extrabold text-[#1C1917] hover:bg-stone-100"
            >
              Mostra al Tabelloniere
            </button>

            <div className="grid grid-cols-2 gap-2 pt-1">
              <button
                type="button"
                onClick={() => onClaimManual(current)}
                className="rounded-xl border border-amber-300 bg-amber-50 px-3 py-2 text-xs font-bold text-amber-950 hover:bg-amber-100"
              >
                Già vinto da altri
              </button>
              <button
                type="button"
                onClick={() => onDismiss(current)}
                className="rounded-xl border border-stone-300 bg-white px-3 py-2 text-xs font-semibold text-stone-700 hover:bg-stone-100"
              >
                Chiudi
              </button>
            </div>
          </div>
        </div>
      ) : (
        <div className="flex flex-col gap-4 bg-stone-950 p-5 text-white">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <p className="text-xs font-bold uppercase tracking-widest text-amber-400">
                Verifica Tabelloniere — {prizeName}
              </p>
              <h1 id={titleId} className="text-xl font-black text-white">
                {activeCard?.label ?? 'Cartella'}
              </h1>
            </div>
            <button
              type="button"
              onClick={() => setShowTabelloniere(false)}
              className="rounded-xl border border-stone-600 bg-stone-800 px-3.5 py-2 text-sm font-bold text-white hover:bg-stone-700"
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
                  className={`rounded-lg px-3 py-1.5 text-xs font-bold ${
                    idx === selectedCardIdx
                      ? 'bg-amber-400 text-stone-950'
                      : 'bg-stone-800 text-stone-200 hover:bg-stone-700'
                  }`}
                >
                  {card.label}
                </button>
              ))}
            </div>
          )}

          {/* Giant high-contrast winning numbers */}
          <div className="flex flex-wrap justify-center gap-2.5 rounded-2xl border border-stone-800 bg-stone-900 p-4">
            {winningNumbersForActiveCard.map((n) => (
              <span
                key={n}
                className="inline-flex h-16 min-w-16 items-center justify-center rounded-2xl bg-amber-400 px-3 text-3xl font-black text-stone-950 shadow"
              >
                {n}
              </span>
            ))}
          </div>

          {/* Photo if present, or high-contrast 3x9 digital grid fallback (D10=A) */}
          {activeCard?.hasPhoto && activePhotoUrl ? (
            <div className="flex flex-col gap-2">
              <p className="text-xs font-semibold uppercase tracking-wide text-stone-400">
                Foto cartella fisica
              </p>
              <img
                src={activePhotoUrl}
                alt={`Foto originale ${activeCard.label}`}
                className="max-h-72 w-full rounded-xl border border-stone-700 bg-black object-contain"
              />
            </div>
          ) : (
            <div className="flex flex-col gap-2">
              <div className="flex items-center justify-between">
                <p className="text-xs font-semibold uppercase tracking-wide text-stone-400">
                  Griglia digitale 3x9
                </p>
                <span className="rounded-full bg-stone-800 px-2.5 py-0.5 text-[11px] font-medium text-stone-300">
                  Nessuna foto salvata
                </span>
              </div>
              {activeCard && (
                <div
                  role="region"
                  aria-label={`Griglia verifica ${activeCard.label}`}
                  tabIndex={0}
                  className="overflow-x-auto rounded-xl border border-stone-700 bg-stone-900 p-2"
                >
                  <div className="grid min-w-[300px] grid-cols-9 gap-1.5">
                    {activeCard.grid.map((row, rowIndex) =>
                      row.map((cell, colIndex) => {
                        const isDrawn = cell !== null && drawnSet.has(cell);
                        const isWinningCell = isDrawn && winningRowSetForActiveCard.has(rowIndex);
                        return (
                          <div
                            key={`${rowIndex}-${colIndex}`}
                            className={`flex aspect-square items-center justify-center rounded-lg text-sm font-black sm:text-base ${
                              cell === null
                                ? 'bg-stone-950/60 text-stone-700'
                                : isWinningCell
                                  ? 'bg-amber-400 text-stone-950 ring-2 ring-amber-200'
                                  : isDrawn
                                    ? 'bg-emerald-700 text-white'
                                    : 'bg-stone-800 text-stone-300'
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
              className="rounded-xl bg-[#15803D] px-4 py-3 text-sm font-extrabold text-white hover:bg-[#166534]"
            >
              Segna premio vinto
            </button>
            <button
              type="button"
              onClick={() => onClaimManual(current)}
              className="rounded-xl border border-amber-400/50 bg-stone-900 px-4 py-3 text-sm font-bold text-amber-300 hover:bg-stone-800"
            >
              Già vinto da altri
            </button>
          </div>
        </div>
      )}
    </ModalDialog>
  );
}
