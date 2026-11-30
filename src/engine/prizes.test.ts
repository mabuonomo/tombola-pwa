import { describe, expect, it } from 'vitest';
import {
  applyDraw,
  confirmPrizeClaim,
  evaluateGame,
  reconcileCardsChange,
  removeDraw,
  resetGame,
  toggleManualPrize,
} from './prizes.ts';
import { createEmptyGrid, createInitialGameState, type CardGrid, type CardMeta } from './types.ts';

function makeCard(id: string, rows: number[][], label = id, createdAt = 1): CardMeta {
  const grid: CardGrid = createEmptyGrid();
  rows.forEach((rowNums, r) => {
    rowNums.forEach((n, idx) => {
      const col = n === 90 ? 8 : Math.min(8, Math.floor(n / 10));
      const targetCol = grid[r][col] === null ? col : idx;
      grid[r][targetCol] = n;
    });
  });
  return { id, label, grid, hasPhoto: false, createdAt };
}

describe('Tombola prize engine', () => {
  it('detects Ambo, Terna, Quaterna, Cinquina, and Tombola cleanly', () => {
    const card = makeCard('c1', [
      [1, 12, 23, 34, 45],
      [2, 13, 24, 35, 46],
      [3, 14, 25, 36, 47],
    ]);
    let game = createInitialGameState(true);

    // Draw 1, 12 -> Ambo
    game = applyDraw([card], game, 1).game;
    const amboRes = applyDraw([card], game, 12);
    expect(amboRes.newlyTriggered.map((p) => p.prize)).toEqual(['ambo']);
    game = confirmPrizeClaim(
      amboRes.game,
      'ambo',
      'self',
      12,
      amboRes.newlyTriggered[0].winningRows,
    );

    // Draw 23 -> Terna on row 0 (allowSameRowUpgrade=true)
    const ternaRes = applyDraw([card], game, 23);
    expect(ternaRes.newlyTriggered.map((p) => p.prize)).toEqual(['terna']);
    game = confirmPrizeClaim(
      ternaRes.game,
      'terna',
      'self',
      23,
      ternaRes.newlyTriggered[0].winningRows,
    );

    // Draw 34 -> Quaterna
    const quatRes = applyDraw([card], game, 34);
    expect(quatRes.newlyTriggered.map((p) => p.prize)).toEqual(['quaterna']);
    game = confirmPrizeClaim(
      quatRes.game,
      'quaterna',
      'self',
      34,
      quatRes.newlyTriggered[0].winningRows,
    );

    // Draw 45 -> Cinquina
    const cinRes = applyDraw([card], game, 45);
    expect(cinRes.newlyTriggered.map((p) => p.prize)).toEqual(['cinquina']);
    game = confirmPrizeClaim(
      cinRes.game,
      'cinquina',
      'self',
      45,
      cinRes.newlyTriggered[0].winningRows,
    );

    // Draw remaining numbers except 47 -> Radar -1 for Tombola
    for (const n of [2, 13, 24, 35, 46, 3, 14, 25, 36]) {
      game = applyDraw([card], game, n).game;
    }
    const preTombolaEval = evaluateGame([card], game);
    expect(preTombolaEval.nextActivePrize).toBe('tombola');
    expect(preTombolaEval.hotNumbers).toEqual([
      { number: 47, prize: 'tombola', cardId: 'c1', cardLabel: 'c1' },
    ]);

    // Draw 47 -> Tombola
    const tombolaRes = applyDraw([card], game, 47);
    expect(tombolaRes.newlyTriggered).toEqual([
      { prize: 'tombola', winningRows: [], winningCardIds: ['c1'] },
    ]);
  });

  it('respects allowSameRowUpgrade=false by locking only self row prizes (still eligible for Tombola, manual never locks)', () => {
    const card = makeCard('c1', [
      [1, 12, 23, 34, 45],
      [2, 13, 24, 35, 46],
      [3, 14, 25, 36, 47],
    ]);
    let game = createInitialGameState(false);
    // Manual Ambo by another player does NOT lock user rows
    game = toggleManualPrize(game, 'ambo');
    expect(game.claimedPrizes.ambo).toEqual({ claimed: true, source: 'manual' });

    // User gets Terna on row 0 -> self locks row 0 for quaterna/cinquina & Radar
    game = applyDraw([card], game, 1).game;
    game = applyDraw([card], game, 12).game;
    const ternaRes = applyDraw([card], game, 23);
    expect(ternaRes.newlyTriggered.map((p) => p.prize)).toEqual(['terna']);
    game = confirmPrizeClaim(
      ternaRes.game,
      'terna',
      'self',
      23,
      ternaRes.newlyTriggered[0].winningRows,
    );

    // Drawing 34 on locked row 0 must NOT trigger Quaterna or appear in Radar
    const quatAttempt = applyDraw([card], game, 34);
    expect(quatAttempt.newlyTriggered).toEqual([]);
    const evalAfter34 = evaluateGame([card], quatAttempt.game);
    expect(evalAfter34.hotNumbers).toEqual([]);

    // Completing row 1 (unlocked) triggers Quaterna
    game = quatAttempt.game;
    game = applyDraw([card], game, 2).game;
    game = applyDraw([card], game, 13).game;
    game = applyDraw([card], game, 24).game;
    const quatRow1 = applyDraw([card], game, 35);
    expect(quatRow1.newlyTriggered).toEqual([
      { prize: 'quaterna', winningRows: [{ cardId: 'c1', rowIndex: 1 }], winningCardIds: [] },
    ]);

    // Locked row 0 still counts toward Tombola!
    game = confirmPrizeClaim(
      quatRow1.game,
      'quaterna',
      'self',
      35,
      quatRow1.newlyTriggered[0].winningRows,
    );
    game = confirmPrizeClaim(game, 'cinquina', 'manual');
    for (const n of [45, 46, 3, 14, 25, 36, 47]) {
      game = applyDraw([card], game, n).game;
    }
    expect(game.claimedPrizes.tombola.claimed).toBe(false);
    const finalEval = evaluateGame([card], game);
    expect(finalEval.newlyEligiblePrizes.map((p) => p.prize)).toEqual(['tombola']);
  });

  it('queues simultaneous prizes highest-first (e.g. Tombola + Cinquina) on the same draw (D7=A)', () => {
    const card = makeCard('c1', [
      [1, 12, 23, 34, 45],
      [2, 13, 24, 35, 46],
      [3, 14, 25, 36, 47],
    ]);
    let game = createInitialGameState(true);
    for (const p of ['ambo', 'terna', 'quaterna'] as const) {
      game = confirmPrizeClaim(game, p, 'manual');
    }
    // Draw all except 45 (which completes row 0 Cinquina AND full card Tombola)
    for (const n of [1, 12, 23, 34, 2, 13, 24, 35, 46, 3, 14, 25, 36, 47]) {
      game = applyDraw([card], game, n).game;
    }
    const res = applyDraw([card], game, 45);
    expect(res.newlyTriggered.map((t) => t.prize)).toEqual(['tombola', 'cinquina']);
  });

  it('prunes tied winningRows/winningCardIds on non-trigger removal without revoking, and revokes when triggerNumber removed or list empties', () => {
    const c1 = makeCard('c1', [[1, 12, 23, 34, 45], [2, 13, 24, 35, 46], [3, 14, 25, 36, 47]], 'C1', 1);
    const c2 = makeCard('c2', [[1, 52, 63, 74, 85], [4, 15, 26, 37, 48], [5, 16, 27, 38, 49]], 'C2', 2);
    let game = createInitialGameState(false);

    // Draw 12, 52 first (neither reaches Ambo), then 1 triggers tied Ambo on both c1 row 0 and c2 row 0!
    game = applyDraw([c1, c2], game, 12).game;
    game = applyDraw([c1, c2], game, 52).game;
    const amboTie = applyDraw([c1, c2], game, 1);
    expect(amboTie.newlyTriggered[0].winningRows).toEqual([
      { cardId: 'c1', rowIndex: 0 },
      { cardId: 'c2', rowIndex: 0 },
    ]);
    game = confirmPrizeClaim(
      amboTie.game,
      'ambo',
      'self',
      1,
      amboTie.newlyTriggered[0].winningRows,
    );

    // Removing non-trigger 12 prunes c1:0 (unlocking c1 row 0) while keeping Ambo claimed for c2:0
    const afterRemove12 = removeDraw([c1, c2], game, 12);
    expect(afterRemove12.claimedPrizes.ambo.claimed).toBe(true);
    expect(afterRemove12.claimedPrizes.ambo.winningRows).toEqual([{ cardId: 'c2', rowIndex: 0 }]);

    // Removing 52 leaves winningRows empty -> Ambo revoked!
    const afterRemove52 = removeDraw([c1, c2], afterRemove12, 52);
    expect(afterRemove52.claimedPrizes.ambo).toEqual({ claimed: false });

    // Removing triggerNumber 1 directly revokes entire tie immediately
    const afterRemoveTrigger = removeDraw([c1, c2], game, 1);
    expect(afterRemoveTrigger.claimedPrizes.ambo).toEqual({ claimed: false });
  });

  it('prunes/revokes Tombola winningCardIds properly on non-trigger removal and keeps manual claims intact', () => {
    const c1 = makeCard('c1', [[1, 12, 23, 34, 45], [2, 13, 24, 35, 46], [3, 14, 25, 36, 47]]);
    const c2 = makeCard('c2', [[1, 12, 23, 34, 45], [2, 13, 24, 35, 46], [3, 14, 25, 36, 88]]);
    let game = createInitialGameState(true);
    game = toggleManualPrize(game, 'ambo');
    for (const n of [1, 12, 23, 34, 45, 2, 13, 24, 35, 46, 3, 14, 25, 36, 47, 88]) {
      game = applyDraw([c1, c2], game, n).game;
    }
    game = confirmPrizeClaim(game, 'tombola', 'self', 88, [], ['c1', 'c2']);

    // Removing non-trigger 47 invalidates c1 only; c2 keeps Tombola claimed and manual Ambo stays intact
    const after47 = removeDraw([c1, c2], game, 47);
    expect(after47.claimedPrizes.tombola.claimed).toBe(true);
    expect(after47.claimedPrizes.tombola.winningCardIds).toEqual(['c2']);
    expect(after47.claimedPrizes.ambo).toEqual({ claimed: true, source: 'manual' });

    // Removing 14 leaves winningCardIds empty -> Tombola revoked
    const after14 = removeDraw([c1, c2], after47, 14);
    expect(after14.claimedPrizes.tombola).toEqual({ claimed: false });
  });

  it('reconciles self claims on mid-game card edit or delete (D9=A) and never triggers Tombola on empty card', () => {
    const emptyCard: CardMeta = {
      id: 'empty',
      label: 'Empty',
      grid: createEmptyGrid(),
      hasPhoto: false,
      createdAt: 1,
    };
    const emptyEval = evaluateGame([emptyCard], createInitialGameState(true));
    expect(emptyEval.newlyEligiblePrizes).toEqual([]);

    const c1 = makeCard('c1', [[1, 12, 23, 34, 45], [2, 13, 24, 35, 46], [3, 14, 25, 36, 47]]);
    let game = createInitialGameState(true);
    game = applyDraw([c1], game, 1).game;
    game = applyDraw([c1], game, 12).game;
    game = confirmPrizeClaim(game, 'ambo', 'self', 12, [{ cardId: 'c1', rowIndex: 0 }]);

    // Edit c1 so 12 is replaced by 19 (undrawn) -> self Ambo is revoked
    const editedC1 = makeCard('c1', [[1, 19, 23, 34, 45], [2, 13, 24, 35, 46], [3, 14, 25, 36, 47]]);
    const afterEdit = reconcileCardsChange([editedC1], game);
    expect(afterEdit.claimedPrizes.ambo).toEqual({ claimed: false });

    // Delete c1 -> self Ambo is revoked
    const afterDelete = reconcileCardsChange([], game);
    expect(afterDelete.claimedPrizes.ambo).toEqual({ claimed: false });
  });

  it('prevents duplicate draws, sorts cards by proximity to next active prize, and preserves allowSameRowUpgrade on reset', () => {
    const c1 = makeCard('c1', [[1, 12, 23, 34, 45], [2, 13, 24, 35, 46], [3, 14, 25, 36, 47]], 'C1', 1);
    const c2 = makeCard('c2', [[5, 16, 27, 38, 49], [6, 17, 28, 39, 50], [7, 18, 29, 40, 51]], 'C2', 2);
    let game = createInitialGameState(false);

    const first = applyDraw([c1, c2], game, 5);
    expect(first.alreadyDrawn).toBe(false);
    const dup = applyDraw([c1, c2], first.game, 5);
    expect(dup.alreadyDrawn).toBe(true);
    expect(dup.game.drawnNumbers).toEqual([5]);

    const evaluation = evaluateGame([c1, c2], dup.game);
    expect(evaluation.sortedCardIds).toEqual(['c2', 'c1']);

    const reset = resetGame(dup.game);
    expect(reset.drawnNumbers).toEqual([]);
    expect(reset.allowSameRowUpgrade).toBe(false);
  });
});
