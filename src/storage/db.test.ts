import 'fake-indexeddb/auto';
import { createStore, set } from 'idb-keyval';
import { describe, expect, it } from 'vitest';
import { createEmptyGrid, createInitialGameState, type CardMeta } from '../engine/types.ts';
import {
  createWakeLockController,
  type WakeLockDocumentLike,
  type WakeLockNavigatorLike,
} from '../platform/wakeLock.ts';
import { createGameStorage } from './db.ts';

function makeStorePair(suffix: string) {
  return {
    gameStore: createStore(`test-game-${suffix}`, 'game-store'),
    photoStore: createStore(`test-photo-${suffix}`, 'photo-store'),
  };
}

describe('Split GameStore / PhotoStore & WakeLock', () => {
  it('persists cards/game separately from photos and cleans up photos on card deletion (D6=A)', async () => {
    const storage = createGameStorage(makeStorePair(`roundtrip-${Date.now()}`));
    const card: CardMeta = {
      id: 'c1',
      label: 'Cartella #1',
      grid: createEmptyGrid(),
      hasPhoto: true,
      createdAt: 100,
    };
    card.grid[0][0] = 5;

    const game = { ...createInitialGameState(), drawnNumbers: [5] };
    const photoBlob = new Blob(['fake-jpeg-bytes'], { type: 'image/jpeg' });

    expect(await storage.putPhoto('c1', photoBlob)).toEqual({ ok: true });
    expect(await storage.saveAll([card], game)).toEqual({ ok: true });

    const loaded = await storage.load();
    expect(loaded.cards).toEqual([card]);
    expect(loaded.game.drawnNumbers).toEqual([5]);

    const loadedPhoto = await storage.getPhoto('c1');
    expect(loadedPhoto).toBeDefined();
    expect(loadedPhoto?.size).toBe(photoBlob.size);

    await storage.deleteCardWithPhoto('c1', [], game);
    expect(await storage.getPhoto('c1')).toBeUndefined();
    const afterDelete = await storage.load();
    expect(afterDelete.cards).toEqual([]);
  });

  it('isolates QuotaExceededError in PhotoStore without corrupting GameStore', async () => {
    const stores = makeStorePair(`quota-${Date.now()}`);
    const failingPhotoStore: typeof stores.photoStore = async () => {
      const err = new Error('Quota exceeded');
      err.name = 'QuotaExceededError';
      throw err;
    };

    const storage = createGameStorage({
      gameStore: stores.gameStore,
      photoStore: failingPhotoStore,
    });

    const card: CardMeta = {
      id: 'c1',
      label: 'Cartella #1',
      grid: createEmptyGrid(),
      hasPhoto: false,
      createdAt: 100,
    };
    const game = createInitialGameState();

    const photoRes = await storage.putPhoto('c1', new Blob(['x']));
    expect(photoRes.ok).toBe(false);
    expect(await storage.saveAll([card], game)).toEqual({ ok: true });

    const loaded = await storage.load();
    expect(loaded.cards).toHaveLength(1);
  });

  it('recovers cleanly from corrupt or empty GameStore payload', async () => {
    const stores = makeStorePair(`corrupt-${Date.now()}`);
    await set('tombola:state:v1', { unexpected: true }, stores.gameStore);
    const storage = createGameStorage(stores);

    const loaded = await storage.load();
    expect(loaded.cards).toEqual([]);
    expect(loaded.game.drawnNumbers).toEqual([]);
  });

  it('handles WakeLock NotAllowedError on visibilitychange and re-arms on next user gesture', async () => {
    let allowRequest = true;
    let releaseHandler: (() => void) | undefined;
    let requestCount = 0;

    const nav: WakeLockNavigatorLike = {
      wakeLock: {
        async request() {
          requestCount++;
          if (!allowRequest) {
            const err = new Error('Permission denied');
            err.name = 'NotAllowedError';
            throw err;
          }
          return {
            released: false,
            async release() {},
            addEventListener(_type, listener) {
              releaseHandler = listener;
            },
          };
        },
      },
    };

    let visibilityListener: (() => void) | undefined;
    const doc: WakeLockDocumentLike = {
      visibilityState: 'visible',
      addEventListener(_type, listener) {
        visibilityListener = listener;
      },
      removeEventListener() {
        visibilityListener = undefined;
      },
    };

    const controller = createWakeLockController(nav, doc);
    expect(await controller.activate()).toBe(true);
    expect(controller.isActive()).toBe(true);

    // Simulate OS releasing on background, then returning without gesture permission
    releaseHandler?.();
    allowRequest = false;
    visibilityListener?.();
    await Promise.resolve();
    expect(controller.isActive()).toBe(false);
    expect(controller.needsRearm()).toBe(true);

    // Next user gesture re-arms WakeLock
    allowRequest = true;
    expect(await controller.onUserGesture()).toBe(true);
    expect(controller.isActive()).toBe(true);
    expect(controller.needsRearm()).toBe(false);
    expect(requestCount).toBe(3);

    await controller.release();
    expect(visibilityListener).toBeUndefined();
  });
});
