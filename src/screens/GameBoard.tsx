import { useId, useMemo, useState } from 'react';
import {
  CameraIcon,
  CheckIcon,
  EditIcon,
  FlameIcon,
  PencilIcon,
  QrIcon,
  RefreshIcon,
  SlidersIcon,
  SparkleIcon,
  TrashIcon,
} from '../components/Icons.tsx';
import { Keypad } from '../components/Keypad.tsx';
import { ModalDialog } from '../components/ModalDialog.tsx';
import {
  PRIZE_DEFINITIONS,
  type CardMeta,
  type GameEvaluation,
  type GameState,
  type PrizeType,
} from '../engine/types.ts';
import type { ScannerStatus } from '../scanner/types.ts';

interface GameBoardProps {
  cards: CardMeta[];
  game: GameState;
  evaluation: GameEvaluation;
  soundEnabled: boolean;
  lockCardOrder: boolean;
  storageWarning: string | null;
  toastMessage: string | null;
  scannerStatus: ScannerStatus;
  scannerProgress: { loaded: number; total: number } | null;
  scannerError: string | null;
  onPrepareOfflineScanner: () => Promise<void> | void;
  onAddCard: () => void;
  onEditCard: (card: CardMeta) => void;
  onRenameCard: (cardId: string, newLabel: string) => void;
  onDeleteCard: (cardId: string) => void;
  onDraw: (n: number) => void;
  onRemoveDraw: (n: number) => void;
  onUndo: () => void;
  onToggleManualPrize: (prize: PrizeType) => void;
  onNewGame: () => void;
  onToggleAllowSameRowUpgrade: () => void;
  onToggleSound: () => void;
  onToggleLockCardOrder: () => void;
  onOpenShareQr: () => void;
}

const PRIZE_LABEL: Record<PrizeType, string> = Object.fromEntries(
  PRIZE_DEFINITIONS.map((d) => [d.type, d.label]),
) as Record<PrizeType, string>;

export function GameBoard({
  cards,
  game,
  evaluation,
  soundEnabled,
  lockCardOrder,
  storageWarning,
  toastMessage,
  scannerStatus,
  scannerProgress,
  scannerError,
  onPrepareOfflineScanner,
  onAddCard,
  onEditCard,
  onRenameCard,
  onDeleteCard,
  onDraw,
  onRemoveDraw,
  onUndo,
  onToggleManualPrize,
  onNewGame,
  onToggleAllowSameRowUpgrade,
  onToggleSound,
  onToggleLockCardOrder,
  onOpenShareQr,
}: GameBoardProps) {
  const newGameTitleId = useId();
  const rulesTitleId = useId();
  const removeNumTitleId = useId();
  const deleteCardTitleId = useId();
  const renameCardTitleId = useId();

  const [rulesOpen, setRulesOpen] = useState(false);
  const [newGameOpen, setNewGameOpen] = useState(false);
  const [confirmRemoveNumber, setConfirmRemoveNumber] = useState<number | null>(null);
  const [confirmDeleteCard, setConfirmDeleteCard] = useState<CardMeta | null>(null);
  const [renamingCard, setRenamingCard] = useState<CardMeta | null>(null);
  const [renameDraft, setRenameDraft] = useState('');

  const drawnSet = useMemo(() => new Set(game.drawnNumbers), [game.drawnNumbers]);
  const hotSet = useMemo(
    () => new Set(evaluation.hotNumbers.map((h) => h.number)),
    [evaluation.hotNumbers],
  );

  const orderedCards = useMemo(() => {
    if (lockCardOrder) return cards;
    const map = new Map(cards.map((c) => [c.id, c]));
    return evaluation.sortedCardIds
      .map((id) => map.get(id))
      .filter((c): c is CardMeta => Boolean(c));
  }, [cards, lockCardOrder, evaluation.sortedCardIds]);

  function openRename(card: CardMeta) {
    setRenamingCard(card);
    setRenameDraft(card.label);
  }

  function submitRename() {
    if (!renamingCard) return;
    const trimmed = renameDraft.trim();
    if (trimmed) {
      onRenameCard(renamingCard.id, trimmed);
    }
    setRenamingCard(null);
  }

  return (
    <div className="app-ambient-bg min-h-dvh pb-72 text-zinc-100">
      {/* Frosted Sticky Header */}
      <header
        className="sticky top-0 z-20 border-b border-white/[0.07] bg-[#0B0D13]/80 backdrop-blur-2xl"
        style={{
          paddingTop: 'max(0.7rem, env(safe-area-inset-top, 0px))',
          paddingLeft: 'max(0.85rem, env(safe-area-inset-left, 0px))',
          paddingRight: 'max(0.85rem, env(safe-area-inset-right, 0px))',
        }}
      >
        <div className="mx-auto flex max-w-2xl flex-col gap-2.5 pb-3">
          <div className="toolbar flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <span
                aria-hidden="true"
                className="inline-flex h-10 w-10 items-center justify-center rounded-2xl bg-gradient-to-b from-rose-500 to-rose-700 font-mono text-sm font-black text-white shadow-[0_6px_18px_rgba(225,29,72,0.42)] ring-1 ring-white/20"
              >
                90
              </span>
              <div>
                <h1 className="text-base font-extrabold tracking-tight text-zinc-50 sm:text-lg">
                  Tombola Segnaposto
                </h1>
                <p className="text-xs font-medium text-zinc-400">
                  <span className="font-mono font-semibold text-zinc-200 tabular-nums">
                    {game.drawnNumbers.length}/90
                  </span>{' '}
                  estratti ·{' '}
                  <span className="font-mono font-semibold text-zinc-200 tabular-nums">
                    {cards.length}
                  </span>{' '}
                  {cards.length === 1 ? 'cartella' : 'cartelle'}
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={onOpenShareQr}
                className="inline-flex min-h-9 items-center gap-1.5 rounded-xl border border-white/[0.1] bg-white/[0.05] px-2.5 py-1.5 text-xs font-semibold text-zinc-200 transition hover:bg-white/[0.1] active:scale-95"
              >
                <QrIcon className="h-3.5 w-3.5 text-zinc-300" />
                Condividi QR
              </button>
              <button
                type="button"
                onClick={() => setRulesOpen(true)}
                className="inline-flex min-h-9 items-center gap-1.5 rounded-xl border border-white/[0.1] bg-white/[0.05] px-2.5 py-1.5 text-xs font-semibold text-zinc-200 transition hover:bg-white/[0.1] active:scale-95"
              >
                <SlidersIcon className="h-3.5 w-3.5 text-zinc-300" />
                Regole
              </button>
              <button
                type="button"
                onClick={() => setNewGameOpen(true)}
                className="inline-flex min-h-9 items-center gap-1.5 rounded-xl border border-rose-500/35 bg-rose-500/12 px-2.5 py-1.5 text-xs font-bold text-rose-300 transition hover:bg-rose-500/20 active:scale-95"
              >
                <RefreshIcon className="h-3.5 w-3.5" />
                Nuova Partita
              </button>
            </div>
          </div>

          {/* Prize toggles */}
          <div
            role="group"
            aria-label="Premi già usciti"
            className="flex w-full flex-nowrap items-center gap-1 rounded-2xl border border-white/[0.07] bg-white/[0.03] p-1 sm:inline-flex sm:w-auto sm:gap-1.5 sm:border-0 sm:bg-transparent sm:p-0"
          >
            <span className="mr-0.5 hidden text-[11px] font-semibold tracking-wide text-zinc-500 sm:inline">
              Premi:
            </span>
            {PRIZE_DEFINITIONS.map((def) => {
              const claim = game.claimedPrizes[def.type];
              const isSelf = claim.claimed && claim.source === 'self';
              const isManual = claim.claimed && claim.source === 'manual';
              return (
                <button
                  key={def.type}
                  type="button"
                  aria-pressed={claim.claimed}
                  onClick={() => onToggleManualPrize(def.type)}
                  className={`inline-flex min-h-9 min-w-0 flex-auto items-center justify-center whitespace-nowrap rounded-xl border px-1.5 py-1 text-[11px] font-bold transition active:scale-95 sm:min-h-8 sm:flex-none sm:rounded-full sm:px-3 sm:text-xs ${
                    isSelf
                      ? 'border-emerald-400/50 bg-emerald-500/20 text-emerald-300 shadow-[0_0_16px_rgba(16,185,129,0.2)]'
                      : isManual
                        ? 'border-white/[0.06] bg-white/[0.03] text-zinc-500 line-through'
                        : 'border-white/[0.08] bg-white/[0.05] text-zinc-200 hover:border-rose-400/50 hover:bg-white/[0.09]'
                  }`}
                >
                  {def.label}
                  {isSelf ? ' ✓' : ''}
                </button>
              );
            })}
          </div>

          {/* Radar Numeri Caldi */}
          <div
            aria-live="polite"
            className={`rounded-2xl border px-3.5 py-2.5 text-xs transition ${
              evaluation.hotNumbers.length > 0
                ? 'border-amber-400/35 bg-gradient-to-r from-amber-500/15 via-amber-500/10 to-transparent text-amber-100 shadow-[0_6px_22px_rgba(245,158,11,0.12)]'
                : 'border-white/[0.07] bg-white/[0.03] text-zinc-400'
            }`}
          >
            {cards.length === 0 ? (
              <span>Aggiungi le tue cartelle per attivare il Radar Numeri Caldi.</span>
            ) : evaluation.nextActivePrize === null ? (
              <span className="font-bold text-emerald-300">
                Tutti i premi della partita sono stati assegnati.
              </span>
            ) : evaluation.hotNumbers.length > 0 ? (
              <div className="flex items-start gap-2">
                <FlameIcon className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" />
                <div className="flex flex-col gap-0.5">
                  <span className="text-[11px] font-extrabold uppercase tracking-wider text-amber-300">
                    Radar Numeri Caldi (-1 da {PRIZE_LABEL[evaluation.nextActivePrize]}):
                  </span>
                  <span className="font-medium text-amber-50">
                    {evaluation.hotNumbers
                      .slice(0, 4)
                      .map(
                        (h) =>
                          `Ti serve il ${h.number} su ${h.cardLabel} per ${PRIZE_LABEL[h.prize]}`,
                      )
                      .join(' · ')}
                    {evaluation.hotNumbers.length > 4
                      ? ` (+${evaluation.hotNumbers.length - 4} altri)`
                      : ''}
                  </span>
                </div>
              </div>
            ) : (
              <span>
                Prossimo premio in palio:{' '}
                <strong className="font-bold text-zinc-200">
                  {PRIZE_LABEL[evaluation.nextActivePrize]}
                </strong>{' '}
                — nessun numero a -1 al momento.
              </span>
            )}
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="mx-auto flex max-w-2xl flex-col gap-4 px-3.5 pt-4">
        {storageWarning && (
          <div
            role="status"
            className="rounded-2xl border border-amber-400/30 bg-amber-500/10 px-4 py-3 text-xs font-semibold text-amber-200"
          >
            {storageWarning}
          </div>
        )}

        {toastMessage && (
          <div
            role="status"
            aria-live="polite"
            className="rounded-2xl border border-rose-400/35 bg-rose-500/15 px-4 py-2.5 text-center text-xs font-bold text-rose-100 shadow-[0_8px_24px_rgba(225,29,72,0.2)]"
          >
            {toastMessage}
          </div>
        )}

        <div className="flex items-center justify-between gap-2">
          <h2 className="text-xs font-bold uppercase tracking-widest text-zinc-400">
            Le tue cartelle
          </h2>
          <button
            type="button"
            onClick={onAddCard}
            className="inline-flex items-center gap-1.5 rounded-2xl bg-gradient-to-b from-rose-500 to-rose-700 px-3.5 py-2 text-xs font-extrabold text-white shadow-[0_6px_18px_rgba(225,29,72,0.36)] transition hover:from-rose-400 hover:to-rose-600 active:scale-95"
          >
            + Aggiungi Cartella
          </button>
        </div>

        {orderedCards.length === 0 ? (
          <section className="relative overflow-hidden rounded-3xl border border-white/[0.09] bg-[#151822]/90 px-6 py-10 text-center shadow-[0_20px_50px_rgba(0,0,0,0.45)]">
            {/* Decorative mini 3x9 stylized preview */}
            <div
              aria-hidden="true"
              className="mx-auto mb-5 grid w-48 grid-cols-9 gap-1 rounded-xl border border-white/[0.08] bg-[#0B0D13] p-2 opacity-80"
            >
              {[
                1, null, 24, null, 47, null, 62, 74, null, null, 16, null, 33, null, 58, null,
                81, 90, 9, null, 28, 39, null, 51, 69, null, null,
              ].map((val, i) => (
                <div
                  key={i}
                  className={`flex aspect-square items-center justify-center rounded-[4px] font-mono text-[8px] font-bold ${
                    val === 47
                      ? 'bg-amber-400 text-zinc-950'
                      : val === 1 || val === 24
                        ? 'bg-rose-600 text-white'
                        : val
                          ? 'bg-white/[0.1] text-zinc-300'
                          : 'bg-white/[0.02]'
                  }`}
                >
                  {val ?? ''}
                </div>
              ))}
            </div>

            <p className="text-xl font-extrabold tracking-tight text-zinc-50">
              Nessuna cartella inserita
            </p>
            <p className="mx-auto mt-2 max-w-sm text-sm leading-relaxed text-zinc-400">
              Scansiona le tue cartelle con la fotocamera OCR o inseriscile in 15 secondi con il
              mini-picker per decina. Poi segnerai ogni numero una volta sola per tutte insieme.
            </p>
            <button
              type="button"
              onClick={onAddCard}
              className="mt-6 inline-flex items-center gap-2 rounded-2xl bg-gradient-to-b from-rose-500 to-rose-700 px-6 py-3.5 text-sm font-extrabold text-white shadow-[0_8px_24px_rgba(225,29,72,0.4)] transition hover:from-rose-400 hover:to-rose-600 active:scale-[0.98]"
            >
              <CameraIcon className="h-4 w-4" />+ Inserisci la prima cartella
            </button>
          </section>
        ) : (
          <div className="flex flex-col gap-3.5">
            {orderedCards.map((card) => {
              const progress = evaluation.cardProgress[card.id];
              const missing = progress?.missingForNextPrize;
              const isHotCard = Number.isFinite(missing) && missing === 1;

              return (
                <article
                  key={card.id}
                  className={`rounded-3xl border bg-[#151822]/95 p-3.5 transition sm:p-4 ${
                    isHotCard
                      ? 'border-amber-400/50 shadow-[0_14px_40px_rgba(245,158,11,0.12)]'
                      : 'border-white/[0.08] shadow-[0_14px_36px_rgba(0,0,0,0.38)]'
                  }`}
                  style={{
                    boxShadow: isHotCard
                      ? 'inset 0 1px 0 rgba(251,191,36,0.18), 0 14px 40px rgba(245,158,11,0.12)'
                      : 'inset 0 1px 0 rgba(255,255,255,0.06), 0 14px 36px rgba(0,0,0,0.38)',
                  }}
                >
                  <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="text-base font-extrabold tracking-tight text-zinc-50">
                        {card.label}
                      </h3>
                      {progress && (
                        <span
                          className={`rounded-full border px-2.5 py-0.5 font-mono text-[11px] font-bold tabular-nums ${
                            isHotCard
                              ? 'border-amber-400/40 bg-amber-400/15 text-amber-300'
                              : 'border-white/[0.08] bg-white/[0.05] text-zinc-300'
                          }`}
                        >
                          {progress.nextPrize && Number.isFinite(missing)
                            ? `-${missing} ${PRIZE_LABEL[progress.nextPrize]}`
                            : `${progress.matchedCount}/${progress.totalCount}`}
                        </span>
                      )}
                      {card.hasPhoto && (
                        <span className="inline-flex items-center gap-1 rounded-full border border-emerald-400/30 bg-emerald-500/15 px-2 py-0.5 text-[11px] font-semibold text-emerald-300">
                          <CheckIcon className="h-3 w-3" />
                          Foto OK
                        </span>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-1">
                      <button
                        type="button"
                        onClick={() => openRename(card)}
                        className="inline-flex items-center gap-1 rounded-xl border border-white/[0.08] bg-white/[0.04] px-2.5 py-1 text-xs font-semibold text-zinc-300 transition hover:bg-white/[0.1] hover:text-zinc-100 active:scale-95"
                      >
                        <PencilIcon />
                        Rinomina
                      </button>
                      <button
                        type="button"
                        onClick={() => onEditCard(card)}
                        className="inline-flex items-center gap-1 rounded-xl border border-white/[0.08] bg-white/[0.04] px-2.5 py-1 text-xs font-semibold text-zinc-300 transition hover:bg-white/[0.1] hover:text-zinc-100 active:scale-95"
                      >
                        <EditIcon />
                        Modifica celle
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteCard(card)}
                        className="inline-flex items-center gap-1 rounded-xl border border-rose-500/25 bg-rose-500/10 px-2.5 py-1 text-xs font-semibold text-rose-300 transition hover:bg-rose-500/20 active:scale-95"
                      >
                        <TrashIcon />
                        Elimina
                      </button>
                    </div>
                  </div>

                  {/* Recessed 3x9 playable card tray */}
                  <div
                    role="region"
                    aria-label={`Numeri ${card.label}`}
                    tabIndex={0}
                    className="overflow-x-auto rounded-2xl border border-white/[0.06] bg-[#0B0D13]/90 p-1.5"
                  >
                    <div className="grid min-w-[290px] grid-cols-9 gap-1.5">
                      {card.grid.map((row, rowIndex) =>
                        row.map((cell, colIndex) => {
                          if (cell === null) {
                            return (
                              <div
                                key={`${rowIndex}-${colIndex}`}
                                aria-hidden="true"
                                className="aspect-square rounded-xl border border-white/[0.025] bg-white/[0.02]"
                              />
                            );
                          }
                          const isDrawn = drawnSet.has(cell);
                          const isHotNumber = !isDrawn && hotSet.has(cell);
                          return (
                            <button
                              key={`${rowIndex}-${colIndex}`}
                              type="button"
                              aria-pressed={isDrawn}
                              aria-label={`${card.label} numero ${cell}${isDrawn ? ' segnato' : ''}`}
                              onClick={() => {
                                if (isDrawn) {
                                  setConfirmRemoveNumber(cell);
                                } else {
                                  onDraw(cell);
                                }
                              }}
                              className={`flex aspect-square items-center justify-center rounded-xl border font-mono text-sm font-extrabold tabular-nums transition sm:text-base ${
                                isDrawn
                                  ? 'border-rose-400/70 bg-gradient-to-b from-rose-500 to-rose-700 text-white shadow-[0_4px_14px_rgba(225,29,72,0.42)] active:scale-90'
                                  : isHotNumber
                                    ? 'hot-pulse border-amber-400/70 bg-amber-400/18 text-amber-200 hover:bg-amber-400/28 active:scale-90'
                                    : 'border-white/[0.1] bg-[#1A1F2E] text-zinc-100 shadow-[inset_0_1px_0_rgba(255,255,255,0.06)] hover:border-rose-400/50 hover:bg-rose-500/15 active:scale-90'
                              }`}
                            >
                              {cell}
                            </button>
                          );
                        }),
                      )}
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </main>

      <Keypad drawnNumbers={game.drawnNumbers} onDraw={onDraw} onUndo={onUndo} />

      {/* Rules / Settings Modal */}
      <ModalDialog
        open={rulesOpen}
        onClose={() => setRulesOpen(false)}
        labelledBy={rulesTitleId}
        lightDismiss
        className="w-full max-w-md"
      >
        <div className="flex flex-col gap-3.5 p-5">
          <div className="flex items-center justify-between">
            <h1 id={rulesTitleId} className="text-lg font-extrabold tracking-tight text-zinc-100">
              Regole e Impostazioni
            </h1>
            <button
              type="button"
              onClick={() => setRulesOpen(false)}
              className="rounded-xl border border-white/[0.1] bg-white/[0.05] px-3 py-1.5 text-xs font-semibold text-zinc-200 transition hover:bg-white/[0.1] active:scale-95"
            >
              Chiudi
            </button>
          </div>

          <label className="flex cursor-pointer items-start justify-between gap-3 rounded-2xl border border-white/[0.08] bg-[#0D1017] p-3.5">
            <div>
              <span className="block text-sm font-bold text-zinc-100">
                Stessa riga può vincere premi superiori
              </span>
              <span className="mt-0.5 block text-xs leading-relaxed text-zinc-400">
                ON: Tombola classica (es. prima Ambo e poi Terna/Cinquina sulla stessa riga). OFF:
                una riga già premiata passa solo a Tombola.
              </span>
            </div>
            <input
              type="checkbox"
              checked={game.allowSameRowUpgrade}
              onChange={onToggleAllowSameRowUpgrade}
              className="mt-1 h-5 w-5 accent-rose-500"
            />
          </label>

          <label className="flex cursor-pointer items-start justify-between gap-3 rounded-2xl border border-white/[0.08] bg-[#0D1017] p-3.5">
            <div>
              <span className="block text-sm font-bold text-zinc-100">
                Suono avviso vincita
              </span>
              <span className="mt-0.5 block text-xs leading-relaxed text-zinc-400">
                Riproduce un breve accordo locale quando scatta un premio.
              </span>
            </div>
            <input
              type="checkbox"
              checked={soundEnabled}
              onChange={onToggleSound}
              className="mt-1 h-5 w-5 accent-rose-500"
            />
          </label>

          <label className="flex cursor-pointer items-start justify-between gap-3 rounded-2xl border border-white/[0.08] bg-[#0D1017] p-3.5">
            <div>
              <span className="block text-sm font-bold text-zinc-100">
                Blocca ordine cartelle
              </span>
              <span className="mt-0.5 block text-xs leading-relaxed text-zinc-400">
                Disattivo: porta automaticamente in cima le cartelle più vicine al prossimo premio.
              </span>
            </div>
            <input
              type="checkbox"
              checked={lockCardOrder}
              onChange={onToggleLockCardOrder}
              className="mt-1 h-5 w-5 accent-rose-500"
            />
          </label>

          <div className="rounded-2xl border border-white/[0.08] bg-[#0D1017] p-3.5 text-xs text-zinc-300">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <p className="flex items-center gap-1.5 text-sm font-bold text-zinc-100">
                  <SparkleIcon className="h-4 w-4 text-rose-400" />
                  Scanner OCR Offline (PaddleOCR)
                </p>
                <p className="mt-0.5 text-zinc-400">
                  {scannerStatus === 'ready'
                    ? 'Pronto offline (modello ~10 MB in cache locale).'
                    : scannerStatus === 'preparing'
                      ? `Scaricamento in corso (${scannerProgress?.loaded ?? 0}/${scannerProgress?.total ?? 5})...`
                      : scannerStatus === 'offline_unprepared'
                        ? 'Offline non preparato: usa il mini-picker o collegati per scaricare.'
                        : 'Scarica in anticipo (~10 MB gzip) per scansionare cartelle anche senza rete.'}
                </p>
              </div>
              <span
                className={`rounded-full border px-2.5 py-1 text-[11px] font-bold ${
                  scannerStatus === 'ready'
                    ? 'border-emerald-400/40 bg-emerald-500/15 text-emerald-300'
                    : scannerStatus === 'offline_unprepared'
                      ? 'border-amber-400/40 bg-amber-500/15 text-amber-200'
                      : 'border-white/[0.1] bg-white/[0.05] text-zinc-300'
                }`}
              >
                {scannerStatus === 'ready'
                  ? 'Pronto offline'
                  : scannerStatus === 'preparing'
                    ? 'Preparazione...'
                    : scannerStatus === 'offline_unprepared'
                      ? 'Non pronto'
                      : 'Da scaricare'}
              </span>
            </div>

            {scannerError && (
              <p className="mt-2 rounded-xl border border-rose-500/30 bg-rose-500/15 px-3 py-2 font-medium text-rose-200">
                {scannerError}
              </p>
            )}

            <button
              type="button"
              disabled={scannerStatus === 'preparing'}
              onClick={() => void onPrepareOfflineScanner()}
              className="mt-3 w-full rounded-xl border border-white/[0.12] bg-white/[0.06] px-3 py-2.5 text-xs font-extrabold text-zinc-100 transition hover:bg-white/[0.12] active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-50"
            >
              {scannerStatus === 'ready'
                ? 'Aggiorna / Verifica cache scanner offline'
                : scannerStatus === 'preparing'
                  ? 'Scaricamento risorse OCR...'
                  : 'Prepara scanner offline'}
            </button>
          </div>
        </div>
      </ModalDialog>

      {/* New Game Confirmation Modal */}
      <ModalDialog
        open={newGameOpen}
        onClose={() => setNewGameOpen(false)}
        labelledBy={newGameTitleId}
        className="w-full max-w-sm"
      >
        <div className="flex flex-col gap-3 p-5">
          <h1 id={newGameTitleId} className="text-lg font-extrabold text-zinc-100">
            Iniziare una Nuova Partita?
          </h1>
          <p className="text-sm text-zinc-300">
            Azzera tutti i numeri estratti e i premi assegnati, mantenendo intatte le tue{' '}
            <strong className="text-white">{cards.length} cartelle</strong> salvate.
          </p>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              autoFocus
              onClick={() => setNewGameOpen(false)}
              className="rounded-xl border border-white/[0.1] bg-white/[0.05] px-4 py-2 text-sm font-bold text-zinc-200 transition hover:bg-white/[0.1] active:scale-95"
            >
              Annulla
            </button>
            <button
              type="button"
              onClick={() => {
                onNewGame();
                setNewGameOpen(false);
              }}
              className="rounded-xl bg-gradient-to-b from-rose-500 to-rose-700 px-4 py-2 text-sm font-extrabold text-white shadow-[0_6px_18px_rgba(225,29,72,0.38)] transition hover:from-rose-400 hover:to-rose-600 active:scale-95"
            >
              Azzera partita
            </button>
          </div>
        </div>
      </ModalDialog>

      {/* Confirm Remove Drawn Number */}
      <ModalDialog
        open={confirmRemoveNumber !== null}
        onClose={() => setConfirmRemoveNumber(null)}
        labelledBy={removeNumTitleId}
        lightDismiss
        className="w-full max-w-sm"
      >
        <div className="flex flex-col gap-3 p-5">
          <h1 id={removeNumTitleId} className="text-lg font-extrabold text-zinc-100">
            Rimuovere il numero{' '}
            <span className="font-mono text-rose-400">{confirmRemoveNumber}</span>?
          </h1>
          <p className="text-sm text-zinc-300">
            Verrà tolto dagli estratti su tutte le cartelle e gli eventuali premi collegati saranno
            ricalcolati.
          </p>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              autoFocus
              onClick={() => setConfirmRemoveNumber(null)}
              className="rounded-xl border border-white/[0.1] bg-white/[0.05] px-4 py-2 text-sm font-bold text-zinc-200 transition hover:bg-white/[0.1] active:scale-95"
            >
              Annulla
            </button>
            <button
              type="button"
              onClick={() => {
                if (confirmRemoveNumber !== null) {
                  onRemoveDraw(confirmRemoveNumber);
                }
                setConfirmRemoveNumber(null);
              }}
              className="rounded-xl bg-gradient-to-b from-rose-500 to-rose-700 px-4 py-2 text-sm font-extrabold text-white shadow-[0_6px_18px_rgba(225,29,72,0.38)] transition hover:from-rose-400 hover:to-rose-600 active:scale-95"
            >
              Rimuovi numero
            </button>
          </div>
        </div>
      </ModalDialog>

      {/* Confirm Delete Card */}
      <ModalDialog
        open={confirmDeleteCard !== null}
        onClose={() => setConfirmDeleteCard(null)}
        labelledBy={deleteCardTitleId}
        className="w-full max-w-sm"
      >
        <div className="flex flex-col gap-3 p-5">
          <h1 id={deleteCardTitleId} className="text-lg font-extrabold text-zinc-100">
            Eliminare {confirmDeleteCard?.label}?
          </h1>
          <p className="text-sm text-zinc-300">
            La cartella e la sua eventuale foto verranno rimosse dal dispositivo e i premi in corso
            verranno aggiornati.
          </p>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              autoFocus
              onClick={() => setConfirmDeleteCard(null)}
              className="rounded-xl border border-white/[0.1] bg-white/[0.05] px-4 py-2 text-sm font-bold text-zinc-200 transition hover:bg-white/[0.1] active:scale-95"
            >
              Annulla
            </button>
            <button
              type="button"
              onClick={() => {
                if (confirmDeleteCard) {
                  onDeleteCard(confirmDeleteCard.id);
                }
                setConfirmDeleteCard(null);
              }}
              className="rounded-xl bg-gradient-to-b from-rose-500 to-rose-700 px-4 py-2 text-sm font-extrabold text-white shadow-[0_6px_18px_rgba(225,29,72,0.38)] transition hover:from-rose-400 hover:to-rose-600 active:scale-95"
            >
              Elimina
            </button>
          </div>
        </div>
      </ModalDialog>

      {/* Rename Card Modal */}
      <ModalDialog
        open={renamingCard !== null}
        onClose={() => setRenamingCard(null)}
        labelledBy={renameCardTitleId}
        lightDismiss
        className="w-full max-w-sm"
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            submitRename();
          }}
          className="flex flex-col gap-3 p-5"
        >
          <h1 id={renameCardTitleId} className="text-lg font-extrabold text-zinc-100">
            Rinomina {renamingCard?.label}
          </h1>
          <input
            type="text"
            autoFocus
            value={renameDraft}
            onChange={(e) => setRenameDraft(e.target.value)}
            maxLength={40}
            className="w-full rounded-xl border border-white/[0.12] bg-[#0B0D13] px-3.5 py-2.5 text-base font-semibold text-zinc-100 focus:border-rose-400 focus:outline-none"
          />
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setRenamingCard(null)}
              className="rounded-xl border border-white/[0.1] bg-white/[0.05] px-4 py-2 text-sm font-bold text-zinc-200 transition hover:bg-white/[0.1] active:scale-95"
            >
              Annulla
            </button>
            <button
              type="submit"
              className="rounded-xl bg-gradient-to-b from-rose-500 to-rose-700 px-4 py-2 text-sm font-extrabold text-white shadow-[0_6px_18px_rgba(225,29,72,0.38)] transition hover:from-rose-400 hover:to-rose-600 active:scale-95"
            >
              Salva nome
            </button>
          </div>
        </form>
      </ModalDialog>
    </div>
  );
}
