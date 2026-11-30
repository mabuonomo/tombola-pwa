import { createStore, del, get, set, type UseStore } from 'idb-keyval';
import { createInitialGameState, type CardMeta, type GameState } from '../engine/types.ts';

/*
 * Split IndexedDB storage boundary (D6=A):
 *
 *  [GameStore: "tombola-game-db"]        [PhotoStore: "tombola-photo-db"]
 *   ├── "state:v1" -> {                   └── "<cardId>" -> Blob (~120-200 KB JPEG)
 *   │     schemaVersion: 1,
 *   │     cards: CardMeta[], (<2 KB JSON)
 *   │     game: GameState
 *   │   }
 *
 * QuotaExceededError or private-mode failures in PhotoStore are isolated so
 * GameStore remains intact and playable without losing game progress.
 */

const GAME_STORAGE_KEY = 'tombola:state:v1';

export interface PersistedGamePayload {
  schemaVersion: 1;
  cards: CardMeta[];
  game: GameState;
}

export type StoreWriteResult =
  | { ok: true }
  | { ok: false; error: string };

export interface GameStorage {
  load(): Promise<{ cards: CardMeta[]; game: GameState; error?: string }>;
  saveAll(cards: CardMeta[], game: GameState): Promise<StoreWriteResult>;
  putPhoto(cardId: string, blob: Blob): Promise<StoreWriteResult>;
  getPhoto(cardId: string): Promise<Blob | undefined>;
  removePhoto(cardId: string): Promise<StoreWriteResult>;
  deleteCardWithPhoto(cardId: string, remainingCards: CardMeta[], game: GameState): Promise<StoreWriteResult>;
}

function isValidPersistedPayload(raw: unknown): raw is PersistedGamePayload {
  if (!raw || typeof raw !== 'object') return false;
  const candidate = raw as Partial<PersistedGamePayload>;
  return (
    candidate.schemaVersion === 1 &&
    Array.isArray(candidate.cards) &&
    typeof candidate.game === 'object' &&
    candidate.game !== null &&
    Array.isArray(candidate.game.drawnNumbers) &&
    typeof candidate.game.claimedPrizes === 'object'
  );
}

function formatStorageError(err: unknown): string {
  if (err instanceof Error) {
    if (err.name === 'QuotaExceededError') {
      return 'Spazio di archiviazione insufficiente sul dispositivo.';
    }
    return err.message || 'Errore di accesso allo storage locale.';
  }
  return 'Errore sconosciuto di accesso allo storage locale.';
}

export function createGameStorage(stores?: {
  gameStore: UseStore;
  photoStore: UseStore;
}): GameStorage {
  const gameStore = stores?.gameStore ?? createStore('tombola-game-db', 'game-store');
  const photoStore = stores?.photoStore ?? createStore('tombola-photo-db', 'photo-store');

  async function load(): Promise<{ cards: CardMeta[]; game: GameState; error?: string }> {
    try {
      const raw = await get<unknown>(GAME_STORAGE_KEY, gameStore);
      if (isValidPersistedPayload(raw)) {
        return { cards: raw.cards, game: raw.game };
      }
      return { cards: [], game: createInitialGameState() };
    } catch (err) {
      return {
        cards: [],
        game: createInitialGameState(),
        error: formatStorageError(err),
      };
    }
  }

  async function saveAll(cards: CardMeta[], game: GameState): Promise<StoreWriteResult> {
    try {
      const payload: PersistedGamePayload = {
        schemaVersion: 1,
        cards,
        game,
      };
      await set(GAME_STORAGE_KEY, payload, gameStore);
      return { ok: true };
    } catch (err) {
      return { ok: false, error: formatStorageError(err) };
    }
  }

  async function putPhoto(cardId: string, blob: Blob): Promise<StoreWriteResult> {
    try {
      await set(cardId, blob, photoStore);
      return { ok: true };
    } catch (err) {
      return { ok: false, error: formatStorageError(err) };
    }
  }

  async function getPhoto(cardId: string): Promise<Blob | undefined> {
    try {
      return await get<Blob>(cardId, photoStore);
    } catch {
      return undefined;
    }
  }

  async function removePhoto(cardId: string): Promise<StoreWriteResult> {
    try {
      await del(cardId, photoStore);
      return { ok: true };
    } catch (err) {
      return { ok: false, error: formatStorageError(err) };
    }
  }

  async function deleteCardWithPhoto(
    cardId: string,
    remainingCards: CardMeta[],
    game: GameState,
  ): Promise<StoreWriteResult> {
    const gameWrite = await saveAll(remainingCards, game);
    await removePhoto(cardId);
    return gameWrite;
  }

  return {
    load,
    saveAll,
    putPhoto,
    getPhoto,
    removePhoto,
    deleteCardWithPhoto,
  };
}

export const defaultStorage = createGameStorage();
