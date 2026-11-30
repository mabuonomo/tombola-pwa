import { useId, useMemo, useState } from 'react';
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
  const hotSet = useMemo(() => new Set(evaluation.hotNumbers.map((h) => h.number)), [evaluation.hotNumbers]);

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
    <div className="min-h-dvh bg-[#FAF6EF] pb-72 text-[#1C1917]">
      {/* Compact Sticky Header */}
      <header
        className="sticky top-0 z-20 border-b border-stone-200 bg-[#FAF6EF]/95 backdrop-blur-sm"
        style={{
          paddingTop: 'max(0.6rem, env(safe-area-inset-top, 0px))',
          paddingLeft: 'max(0.75rem, env(safe-area-inset-left, 0px))',
          paddingRight: 'max(0.75rem, env(safe-area-inset-right, 0px))',
        }}
      >
        <div className="mx-auto flex max-w-2xl flex-col gap-2 pb-2.5">
          <div className="toolbar flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <span
                aria-hidden="true"
                className="inline-flex h-8 w-8 items-center justify-center rounded-xl bg-[#B91C1C] text-sm font-black text-white shadow-xs"
              >
                90
              </span>
              <div>
                <h1 className="text-base font-black leading-tight text-[#1C1917]">
                  Tombola Segnaposto
                </h1>
                <p className="text-[11px] font-medium text-stone-600">
                  {game.drawnNumbers.length}/90 estratti · {cards.length}{' '}
                  {cards.length === 1 ? 'cartella' : 'cartelle'}
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={onOpenShareQr}
                className="rounded-xl border border-stone-300 bg-white px-2.5 py-1.5 text-xs font-bold text-stone-800 hover:bg-stone-100"
              >
                Condividi QR
              </button>
              <button
                type="button"
                onClick={() => setRulesOpen(true)}
                className="rounded-xl border border-stone-300 bg-white px-2.5 py-1.5 text-xs font-bold text-stone-800 hover:bg-stone-100"
              >
                Regole
              </button>
              <button
                type="button"
                onClick={() => setNewGameOpen(true)}
                className="rounded-xl border border-red-300 bg-red-50 px-2.5 py-1.5 text-xs font-bold text-[#B91C1C] hover:bg-red-100"
              >
                Nuova Partita
              </button>
            </div>
          </div>

          {/* Prize toggles (already claimed by others vs won by user) */}
          <div
            role="group"
            aria-label="Premi già usciti"
            className="flex flex-wrap items-center gap-1.5"
          >
            <span className="text-[11px] font-bold uppercase tracking-wide text-stone-500">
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
                  className={`rounded-full border px-2.5 py-1 text-xs font-bold transition ${
                    isSelf
                      ? 'border-emerald-600 bg-emerald-600 text-white'
                      : isManual
                        ? 'border-stone-500 bg-stone-700 text-white line-through'
                        : 'border-stone-300 bg-white text-stone-800 hover:border-[#B91C1C]'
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
            className={`rounded-xl border px-3 py-2 text-xs ${
              evaluation.hotNumbers.length > 0
                ? 'border-amber-300 bg-amber-50 text-amber-950'
                : 'border-stone-200 bg-white text-stone-700'
            }`}
          >
            {cards.length === 0 ? (
              <span>Aggiungi le tue cartelle per attivare il Radar Numeri Caldi.</span>
            ) : evaluation.nextActivePrize === null ? (
              <span className="font-bold text-emerald-800">
                Tutti i premi della partita sono stati assegnati!
              </span>
            ) : evaluation.hotNumbers.length > 0 ? (
              <div className="flex flex-col gap-0.5">
                <span className="font-extrabold uppercase tracking-wide text-amber-900">
                  Radar Numeri Caldi (-1 da {PRIZE_LABEL[evaluation.nextActivePrize]}):
                </span>
                <span className="font-semibold">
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
            ) : (
              <span>
                Prossimo premio in palio:{' '}
                <strong>{PRIZE_LABEL[evaluation.nextActivePrize]}</strong> — nessun numero a -1 al
                momento.
              </span>
            )}
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="mx-auto flex max-w-2xl flex-col gap-4 px-3 pt-3">
        {storageWarning && (
          <div
            role="status"
            className="rounded-xl border border-amber-300 bg-amber-50 px-3.5 py-2.5 text-xs font-semibold text-amber-950"
          >
            {storageWarning}
          </div>
        )}

        {toastMessage && (
          <div
            role="status"
            aria-live="polite"
            className="rounded-xl border border-[#B91C1C]/30 bg-red-50 px-3.5 py-2 text-center text-xs font-bold text-[#991B1B]"
          >
            {toastMessage}
          </div>
        )}

        <div className="flex items-center justify-between gap-2">
          <h2 className="text-sm font-extrabold uppercase tracking-wide text-stone-700">
            Le tue cartelle
          </h2>
          <button
            type="button"
            onClick={onAddCard}
            className="rounded-xl bg-[#B91C1C] px-3.5 py-2 text-xs font-extrabold text-white shadow-xs hover:bg-[#991B1B]"
          >
            + Aggiungi Cartella
          </button>
        </div>

        {orderedCards.length === 0 ? (
          <section className="flex flex-col items-center gap-3 rounded-2xl border-2 border-dashed border-stone-300 bg-white/80 px-5 py-10 text-center">
            <p className="text-base font-extrabold text-[#1C1917]">
              Nessuna cartella inserita
            </p>
            <p className="max-w-sm text-sm text-stone-600">
              Inserisci le tue cartelle fisiche in 15 secondi con il mini-picker per decina. Poi
              segnerai ogni numero una volta sola per tutte insieme.
            </p>
            <button
              type="button"
              onClick={onAddCard}
              className="rounded-xl bg-[#B91C1C] px-5 py-3 text-sm font-extrabold text-white shadow-sm hover:bg-[#991B1B]"
            >
              + Inserisci la prima cartella
            </button>
          </section>
        ) : (
          <div className="flex flex-col gap-3">
            {orderedCards.map((card) => {
              const progress = evaluation.cardProgress[card.id];
              const missing = progress?.missingForNextPrize;
              const isHotCard = Number.isFinite(missing) && missing === 1;

              return (
                <article
                  key={card.id}
                  className={`rounded-2xl border-2 bg-white p-3 shadow-xs transition ${
                    isHotCard ? 'border-amber-400' : 'border-stone-200'
                  }`}
                >
                  <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <h3 className="text-base font-extrabold text-[#1C1917]">{card.label}</h3>
                      {progress && (
                        <span
                          className={`rounded-full px-2 py-0.5 text-[11px] font-bold ${
                            isHotCard
                              ? 'bg-amber-100 text-amber-900'
                              : 'bg-stone-100 text-stone-700'
                          }`}
                        >
                          {progress.nextPrize && Number.isFinite(missing)
                            ? `-${missing} ${PRIZE_LABEL[progress.nextPrize]}`
                            : `${progress.matchedCount}/${progress.totalCount}`}
                        </span>
                      )}
                      {card.hasPhoto && (
                        <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-800">
                          Foto OK
                        </span>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-1">
                      <button
                        type="button"
                        onClick={() => openRename(card)}
                        className="rounded-lg border border-stone-200 bg-stone-50 px-2 py-1 text-xs font-semibold text-stone-700 hover:bg-stone-100"
                      >
                        Rinomina
                      </button>
                      <button
                        type="button"
                        onClick={() => onEditCard(card)}
                        className="rounded-lg border border-stone-200 bg-stone-50 px-2 py-1 text-xs font-semibold text-stone-700 hover:bg-stone-100"
                      >
                        Modifica celle
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteCard(card)}
                        className="rounded-lg border border-red-200 bg-red-50 px-2 py-1 text-xs font-semibold text-red-800 hover:bg-red-100"
                      >
                        Elimina
                      </button>
                    </div>
                  </div>

                  {/* 3x9 playable card grid */}
                  <div
                    role="region"
                    aria-label={`Numeri ${card.label}`}
                    tabIndex={0}
                    className="overflow-x-auto"
                  >
                    <div className="grid min-w-[290px] grid-cols-9 gap-1">
                      {card.grid.map((row, rowIndex) =>
                        row.map((cell, colIndex) => {
                          if (cell === null) {
                            return (
                              <div
                                key={`${rowIndex}-${colIndex}`}
                                aria-hidden="true"
                                className="aspect-square rounded-lg bg-[#FAF6EF]"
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
                              className={`flex aspect-square items-center justify-center rounded-lg border text-sm font-black transition sm:text-base ${
                                isDrawn
                                  ? 'border-[#B91C1C] bg-[#B91C1C] text-white shadow-inner'
                                  : isHotNumber
                                    ? 'border-amber-400 bg-amber-50 text-amber-950 ring-1 ring-amber-300 hover:bg-amber-100'
                                    : 'border-stone-300 bg-white text-[#1C1917] hover:border-[#B91C1C] hover:bg-red-50'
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
        <div className="flex flex-col gap-4 p-5">
          <div className="flex items-center justify-between">
            <h1 id={rulesTitleId} className="text-lg font-extrabold text-[#1C1917]">
              Regole e Impostazioni
            </h1>
            <button
              type="button"
              onClick={() => setRulesOpen(false)}
              className="rounded-lg border border-stone-300 bg-white px-3 py-1.5 text-sm font-semibold text-stone-700 hover:bg-stone-100"
            >
              Chiudi
            </button>
          </div>

          <label className="flex cursor-pointer items-start justify-between gap-3 rounded-xl border border-stone-200 bg-white p-3">
            <div>
              <span className="block text-sm font-bold text-[#1C1917]">
                Stessa riga può vincere premi superiori
              </span>
              <span className="block text-xs text-stone-600">
                ON: Tombola classica (es. prima Ambo e poi Terna/Cinquina sulla stessa riga). OFF:
                una riga già premiata passa solo a Tombola.
              </span>
            </div>
            <input
              type="checkbox"
              checked={game.allowSameRowUpgrade}
              onChange={onToggleAllowSameRowUpgrade}
              className="mt-1 h-5 w-5 accent-[#B91C1C]"
            />
          </label>

          <label className="flex cursor-pointer items-start justify-between gap-3 rounded-xl border border-stone-200 bg-white p-3">
            <div>
              <span className="block text-sm font-bold text-[#1C1917]">
                Suono avviso vincita
              </span>
              <span className="block text-xs text-stone-600">
                Riproduce un breve accordo locale quando scatta un premio.
              </span>
            </div>
            <input
              type="checkbox"
              checked={soundEnabled}
              onChange={onToggleSound}
              className="mt-1 h-5 w-5 accent-[#B91C1C]"
            />
          </label>

          <label className="flex cursor-pointer items-start justify-between gap-3 rounded-xl border border-stone-200 bg-white p-3">
            <div>
              <span className="block text-sm font-bold text-[#1C1917]">
                Blocca ordine cartelle
              </span>
              <span className="block text-xs text-stone-600">
                Disattivo: porta automaticamente in cima le cartelle più vicine al prossimo premio.
              </span>
            </div>
            <input
              type="checkbox"
              checked={lockCardOrder}
              onChange={onToggleLockCardOrder}
              className="mt-1 h-5 w-5 accent-[#B91C1C]"
            />
          </label>

          <div className="rounded-xl border border-stone-200 bg-white p-3 text-xs text-stone-700">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <p className="font-bold text-stone-900">Scanner OCR Offline (PaddleOCR)</p>
                <p className="mt-0.5 text-stone-600">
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
                className={`rounded-full px-2.5 py-1 text-[11px] font-bold ${
                  scannerStatus === 'ready'
                    ? 'bg-emerald-100 text-emerald-900'
                    : scannerStatus === 'offline_unprepared'
                      ? 'bg-amber-100 text-amber-900'
                      : 'bg-stone-100 text-stone-700'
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
              <p className="mt-2 rounded-lg bg-red-50 px-2.5 py-1.5 font-medium text-red-900">
                {scannerError}
              </p>
            )}

            <button
              type="button"
              disabled={scannerStatus === 'preparing'}
              onClick={() => void onPrepareOfflineScanner()}
              className="mt-2.5 w-full rounded-xl border border-stone-300 bg-[#FAF6EF] px-3 py-2 text-xs font-extrabold text-[#1C1917] hover:bg-stone-100 disabled:cursor-not-allowed disabled:opacity-60"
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
          <h1 id={newGameTitleId} className="text-lg font-extrabold text-[#1C1917]">
            Iniziare una Nuova Partita?
          </h1>
          <p className="text-sm text-stone-700">
            Azzera tutti i numeri estratti e i premi assegnati, mantenendo intatte le tue{' '}
            <strong>{cards.length} cartelle</strong> salvate.
          </p>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              autoFocus
              onClick={() => setNewGameOpen(false)}
              className="rounded-xl border border-stone-300 bg-white px-4 py-2 text-sm font-bold text-stone-800 hover:bg-stone-100"
            >
              Annulla
            </button>
            <button
              type="button"
              onClick={() => {
                onNewGame();
                setNewGameOpen(false);
              }}
              className="rounded-xl bg-[#B91C1C] px-4 py-2 text-sm font-extrabold text-white hover:bg-[#991B1B]"
            >
              Azzera partita
            </button>
          </div>
        </div>
      </ModalDialog>

      {/* Confirm Remove Drawn Number (2nd tap protection) */}
      <ModalDialog
        open={confirmRemoveNumber !== null}
        onClose={() => setConfirmRemoveNumber(null)}
        labelledBy={removeNumTitleId}
        lightDismiss
        className="w-full max-w-sm"
      >
        <div className="flex flex-col gap-3 p-5">
          <h1 id={removeNumTitleId} className="text-lg font-extrabold text-[#1C1917]">
            Rimuovere il numero {confirmRemoveNumber}?
          </h1>
          <p className="text-sm text-stone-700">
            Verrà tolto dagli estratti su tutte le cartelle e gli eventuali premi collegati saranno
            ricalcolati.
          </p>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              autoFocus
              onClick={() => setConfirmRemoveNumber(null)}
              className="rounded-xl border border-stone-300 bg-white px-4 py-2 text-sm font-bold text-stone-800 hover:bg-stone-100"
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
              className="rounded-xl bg-[#B91C1C] px-4 py-2 text-sm font-extrabold text-white hover:bg-[#991B1B]"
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
          <h1 id={deleteCardTitleId} className="text-lg font-extrabold text-[#1C1917]">
            Eliminare {confirmDeleteCard?.label}?
          </h1>
          <p className="text-sm text-stone-700">
            La cartella e la sua eventuale foto verranno rimosse dal dispositivo e i premi in corso
            verranno aggiornati.
          </p>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              autoFocus
              onClick={() => setConfirmDeleteCard(null)}
              className="rounded-xl border border-stone-300 bg-white px-4 py-2 text-sm font-bold text-stone-800 hover:bg-stone-100"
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
              className="rounded-xl bg-[#B91C1C] px-4 py-2 text-sm font-extrabold text-white hover:bg-[#991B1B]"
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
          <h1 id={renameCardTitleId} className="text-lg font-extrabold text-[#1C1917]">
            Rinomina {renamingCard?.label}
          </h1>
          <input
            type="text"
            autoFocus
            value={renameDraft}
            onChange={(e) => setRenameDraft(e.target.value)}
            maxLength={40}
            className="w-full rounded-xl border border-stone-300 bg-white px-3 py-2 text-base font-semibold text-[#1C1917] focus:border-[#B91C1C] focus:outline-none"
          />
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setRenamingCard(null)}
              className="rounded-xl border border-stone-300 bg-white px-4 py-2 text-sm font-bold text-stone-800 hover:bg-stone-100"
            >
              Annulla
            </button>
            <button
              type="submit"
              className="rounded-xl bg-[#B91C1C] px-4 py-2 text-sm font-extrabold text-white hover:bg-[#991B1B]"
            >
              Salva nome
            </button>
          </div>
        </form>
      </ModalDialog>
    </div>
  );
}
