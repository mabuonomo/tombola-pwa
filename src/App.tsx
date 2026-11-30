import { useEffect, useMemo, useRef, useState } from 'react';
import { ShareQrModal } from './components/ShareQrModal.tsx';
import {
  applyDraw,
  confirmPrizeClaim,
  evaluateGame,
  reconcileCardsChange,
  removeDraw,
  resetGame,
  toggleManualPrize,
} from './engine/prizes.ts';
import {
  createInitialGameState,
  type CardMeta,
  type GameState,
  type TriggeredPrize,
} from './engine/types.ts';
import { createWakeLockController, triggerPrizeFeedback } from './platform/wakeLock.ts';
import { defaultScannerAdapter } from './scanner/paddleAdapter.ts';
import type { ScannerStatus } from './scanner/types.ts';
import { CardEditor, type CardEditorSavePayload } from './screens/CardEditor.tsx';
import { GameBoard } from './screens/GameBoard.tsx';
import { PrizeVerifyModal } from './screens/PrizeVerifyModal.tsx';
import { defaultStorage } from './storage/db.ts';

function generateCardId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `card-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

export function App() {
  const [loaded, setLoaded] = useState(false);
  const [cards, setCards] = useState<CardMeta[]>([]);
  const [game, setGame] = useState<GameState>(() => createInitialGameState());

  const [soundEnabled, setSoundEnabled] = useState(true);
  const [lockCardOrder, setLockCardOrder] = useState(false);
  const [storageWarning, setStorageWarning] = useState<string | null>(null);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  const [editorOpen, setEditorOpen] = useState(false);
  const [editingCard, setEditingCard] = useState<CardMeta | null>(null);
  const [shareQrOpen, setShareQrOpen] = useState(false);
  const [prizeQueue, setPrizeQueue] = useState<TriggeredPrize[]>([]);
  const [lastTriggerNumber, setLastTriggerNumber] = useState<number | null>(null);
  const [scannerStatus, setScannerStatus] = useState<ScannerStatus>('idle');
  const [scannerProgress, setScannerProgress] = useState<{ loaded: number; total: number } | null>(
    null,
  );
  const [scannerError, setScannerError] = useState<string | null>(null);

  const wakeLockRef = useRef(createWakeLockController());
  const toastTimerRef = useRef<number | null>(null);

  function showToast(msg: string) {
    setToastMessage(msg);
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
    }
    toastTimerRef.current = window.setTimeout(() => {
      setToastMessage(null);
    }, 2600);
  }

  useEffect(() => {
    let active = true;
    void defaultStorage.load().then((res) => {
      if (!active) return;
      setCards(res.cards);
      setGame(res.game);
      if (res.error) {
        setStorageWarning(`Modalità memoria temporanea: ${res.error}`);
      }
      setLoaded(true);
    });

    const controller = wakeLockRef.current;
    const syncScannerStatus = () => {
      void defaultScannerAdapter.getStatus().then((status) => {
        if (active) setScannerStatus(status);
      });
    };
    syncScannerStatus();
    window.addEventListener('online', syncScannerStatus);
    window.addEventListener('offline', syncScannerStatus);

    return () => {
      active = false;
      window.removeEventListener('online', syncScannerStatus);
      window.removeEventListener('offline', syncScannerStatus);
      void controller.release();
      if (toastTimerRef.current !== null) {
        window.clearTimeout(toastTimerRef.current);
      }
    };
  }, []);

  async function handlePrepareOfflineScanner() {
    setScannerError(null);
    setScannerStatus('preparing');
    setScannerProgress({ loaded: 0, total: 5 });
    try {
      await defaultScannerAdapter.prepareOfflineAssets((loaded, total) => {
        setScannerProgress({ loaded, total });
      });
      setScannerStatus('ready');
      showToast('Scanner OCR pronto per uso offline!');
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'Download risorse OCR non riuscito.';
      setScannerError(msg);
      const nextStatus = await defaultScannerAdapter.getStatus();
      setScannerStatus(nextStatus);
    } finally {
      setScannerProgress(null);
    }
  }

  async function persistState(nextCards: CardMeta[], nextGame: GameState) {
    const res = await defaultStorage.saveAll(nextCards, nextGame);
    if (!res.ok) {
      setStorageWarning(`Attenzione salvataggio locale: ${res.error}`);
    } else {
      setStorageWarning(null);
    }
  }

  const evaluation = useMemo(() => evaluateGame(cards, game), [cards, game]);

  function handleDraw(n: number) {
    void wakeLockRef.current.onUserGesture();
    const res = applyDraw(cards, game, n);
    if (res.invalid) return;
    if (res.alreadyDrawn) {
      showToast(`Numero ${n} già uscito`);
      return;
    }

    setGame(res.game);
    void persistState(cards, res.game);

    if (res.newlyTriggered.length > 0) {
      setLastTriggerNumber(n);
      setPrizeQueue(res.newlyTriggered);
      triggerPrizeFeedback(soundEnabled);
    }
  }

  function handleRemoveDraw(n: number) {
    void wakeLockRef.current.onUserGesture();
    const nextGame = removeDraw(cards, game, n);
    setGame(nextGame);
    setPrizeQueue([]);
    void persistState(cards, nextGame);
  }

  function handleUndo() {
    if (game.drawnNumbers.length === 0) return;
    const last = game.drawnNumbers[game.drawnNumbers.length - 1];
    handleRemoveDraw(last);
    showToast(`Annullato ultimo numero (${last})`);
  }

  function handleClaimSelf(item: TriggeredPrize) {
    const trigger = lastTriggerNumber ?? game.drawnNumbers[game.drawnNumbers.length - 1];
    const nextGame = confirmPrizeClaim(
      game,
      item.prize,
      'self',
      trigger,
      item.winningRows,
      item.winningCardIds,
    );
    setGame(nextGame);
    setPrizeQueue((prev) => prev.slice(1));
    void persistState(cards, nextGame);
  }

  function handleClaimManual(item: TriggeredPrize) {
    const nextGame = confirmPrizeClaim(game, item.prize, 'manual');
    setGame(nextGame);
    setPrizeQueue((prev) => prev.slice(1));
    void persistState(cards, nextGame);
  }

  function handleDismissPrize() {
    setPrizeQueue((prev) => prev.slice(1));
  }

  async function handleSaveCard(payload: CardEditorSavePayload) {
    const cardId = payload.id ?? generateCardId();
    const prevCard = payload.id ? cards.find((c) => c.id === payload.id) : undefined;
    let hasPhoto = prevCard?.hasPhoto ?? false;

    if (payload.photoAction === 'replace' && payload.newPhotoBlob) {
      const photoRes = await defaultStorage.putPhoto(cardId, payload.newPhotoBlob);
      if (photoRes.ok) {
        hasPhoto = true;
      } else {
        hasPhoto = false;
        setStorageWarning(
          `Foto non salvata (${photoRes.error}). La cartella digitale resta salvata.`,
        );
      }
    } else if (payload.photoAction === 'remove') {
      await defaultStorage.removePhoto(cardId);
      hasPhoto = false;
    }

    const updatedCard: CardMeta = {
      id: cardId,
      label: payload.label,
      grid: payload.grid,
      hasPhoto,
      createdAt: prevCard?.createdAt ?? Date.now(),
    };

    const nextCards = prevCard
      ? cards.map((c) => (c.id === cardId ? updatedCard : c))
      : [...cards, updatedCard];

    const nextGame = reconcileCardsChange(nextCards, game);
    setCards(nextCards);
    setGame(nextGame);
    setEditorOpen(false);
    setEditingCard(null);
    await persistState(nextCards, nextGame);
  }

  function handleRenameCard(cardId: string, newLabel: string) {
    const nextCards = cards.map((c) => (c.id === cardId ? { ...c, label: newLabel } : c));
    setCards(nextCards);
    void persistState(nextCards, game);
  }

  function handleDeleteCard(cardId: string) {
    const nextCards = cards.filter((c) => c.id !== cardId);
    const nextGame = reconcileCardsChange(nextCards, game);
    setCards(nextCards);
    setGame(nextGame);
    void defaultStorage.deleteCardWithPhoto(cardId, nextCards, nextGame).then((res) => {
      if (!res.ok) {
        setStorageWarning(`Attenzione salvataggio locale: ${res.error}`);
      }
    });
  }

  function handleToggleManualPrize(prize: Parameters<typeof toggleManualPrize>[1]) {
    void wakeLockRef.current.onUserGesture();
    const nextGame = toggleManualPrize(game, prize);
    setGame(nextGame);
    void persistState(cards, nextGame);
  }

  function handleNewGame() {
    const nextGame = resetGame(game);
    setGame(nextGame);
    setPrizeQueue([]);
    setLastTriggerNumber(null);
    void persistState(cards, nextGame);
    showToast('Nuova partita pronta!');
  }

  function handleToggleAllowSameRowUpgrade() {
    const nextGame: GameState = {
      ...game,
      allowSameRowUpgrade: !game.allowSameRowUpgrade,
    };
    setGame(nextGame);
    void persistState(cards, nextGame);
  }

  if (!loaded) {
    return (
      <div className="app-ambient-bg flex min-h-dvh items-center justify-center text-sm font-semibold text-zinc-400">
        Caricamento cartelle...
      </div>
    );
  }

  return (
    <>
      <GameBoard
        cards={cards}
        game={game}
        evaluation={evaluation}
        soundEnabled={soundEnabled}
        lockCardOrder={lockCardOrder}
        storageWarning={storageWarning}
        toastMessage={toastMessage}
        onAddCard={() => {
          setEditingCard(null);
          setEditorOpen(true);
        }}
        onEditCard={(card) => {
          setEditingCard(card);
          setEditorOpen(true);
        }}
        onRenameCard={handleRenameCard}
        onDeleteCard={handleDeleteCard}
        onDraw={handleDraw}
        onRemoveDraw={handleRemoveDraw}
        onUndo={handleUndo}
        onToggleManualPrize={handleToggleManualPrize}
        onNewGame={handleNewGame}
        onToggleAllowSameRowUpgrade={handleToggleAllowSameRowUpgrade}
        onToggleSound={() => setSoundEnabled((prev) => !prev)}
        onToggleLockCardOrder={() => setLockCardOrder((prev) => !prev)}
        onOpenShareQr={() => setShareQrOpen(true)}
        scannerStatus={scannerStatus}
        scannerProgress={scannerProgress}
        scannerError={scannerError}
        onPrepareOfflineScanner={handlePrepareOfflineScanner}
      />

      <CardEditor
        open={editorOpen}
        editingCard={editingCard}
        defaultLabel={`Cartella #${cards.length + 1}`}
        onSave={handleSaveCard}
        onClose={() => {
          setEditorOpen(false);
          setEditingCard(null);
        }}
      />

      <PrizeVerifyModal
        open={prizeQueue.length > 0}
        queue={prizeQueue}
        cards={cards}
        drawnNumbers={game.drawnNumbers}
        lastDrawnNumber={
          lastTriggerNumber ?? game.drawnNumbers[game.drawnNumbers.length - 1] ?? null
        }
        onClaimSelf={handleClaimSelf}
        onClaimManual={handleClaimManual}
        onDismiss={handleDismissPrize}
      />

      <ShareQrModal open={shareQrOpen} onClose={() => setShareQrOpen(false)} />
    </>
  );
}

export default App;
