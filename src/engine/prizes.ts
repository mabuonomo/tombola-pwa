import {
  PRIZE_DEFINITIONS,
  PRIZE_ORDER_HIGHEST_FIRST,
  createInitialGameState,
  type CardMeta,
  type CardProgress,
  type GameEvaluation,
  type GameState,
  type HotNumber,
  type PrizeClaim,
  type PrizeDefinition,
  type PrizeType,
  type RowRef,
  type TriggeredPrize,
} from './types.ts';

/*
 * State transitions for prize evaluation, multi-prize queue, undo & card edits:
 *
 *                     applyDraw(n)
 * [PLAYING] ─────────────────────────────► [EVALUATE UNCLAIMED PRIZES]
 *    ▲                                              │
 *    │ (nessun premio) ◄────────────────────────────┤ (1+ premi: coda tombola -> ambo)
 *    │                                              ▼
 *    │                                       [ALERT QUEUE OPEN]
 *    │                                        ├── "Segna premio vinto" ──► claimed=true, source='self', triggerNumber=n
 *    │                                        ├── "Già vinto da altri" ──► claimed=true, source='manual' (no row lock)
 *    │                                        └── "Chiudi"             ──► resta unclaimed
 *    │                                              │
 *    │◄───────── (coda vuota) ──────────────────────┘
 *    │
 *    └── removeDraw(n) / reconcileCardsChange()
 *          └── per ogni premio source='self':
 *                pota winningRows/winningCardIds invalidati
 *                revoca (claimed=false) solo se triggerNumber===n OR lista vuota
 *                (premi source='manual' sempre intatti)
 */

const PRIZE_DEF_BY_TYPE: Record<PrizeType, PrizeDefinition> = Object.fromEntries(
  PRIZE_DEFINITIONS.map((def) => [def.type, def]),
) as Record<PrizeType, PrizeDefinition>;

function rowKey(ref: RowRef): string {
  return `${ref.cardId}:${ref.rowIndex}`;
}

function getRowNumbers(card: CardMeta, rowIndex: number): number[] {
  const row = card.grid[rowIndex] ?? [];
  const nums: number[] = [];
  for (const cell of row) {
    if (cell !== null) nums.push(cell);
  }
  return nums;
}

function getCardNumbers(card: CardMeta): number[] {
  const nums: number[] = [];
  for (let r = 0; r < 3; r++) {
    const row = card.grid[r] ?? [];
    for (const cell of row) {
      if (cell !== null) nums.push(cell);
    }
  }
  return nums;
}

function getLockedRowKeys(game: GameState): Set<string> {
  const locked = new Set<string>();
  if (game.allowSameRowUpgrade) return locked;

  for (const def of PRIZE_DEFINITIONS) {
    if (!def.isRowPrize) continue;
    const claim = game.claimedPrizes[def.type];
    if (claim.claimed && claim.source === 'self' && claim.winningRows) {
      for (const ref of claim.winningRows) {
        locked.add(rowKey(ref));
      }
    }
  }
  return locked;
}

function findQualifyingForPrize(
  cards: CardMeta[],
  drawnSet: Set<number>,
  lockedRows: Set<string>,
  prize: PrizeType,
): { winningRows: RowRef[]; winningCardIds: string[] } {
  const def = PRIZE_DEF_BY_TYPE[prize];
  if (!def.isRowPrize) {
    const winningCardIds: string[] = [];
    for (const card of cards) {
      const nums = getCardNumbers(card);
      // Guard: an empty card with 0 numbers must never satisfy Tombola.
      if (nums.length > 0 && nums.every((n) => drawnSet.has(n))) {
        winningCardIds.push(card.id);
      }
    }
    return { winningRows: [], winningCardIds };
  }

  const threshold = def.threshold as number;
  const winningRows: RowRef[] = [];
  for (const card of cards) {
    for (let rowIndex = 0; rowIndex < 3; rowIndex++) {
      const ref: RowRef = { cardId: card.id, rowIndex };
      if (lockedRows.has(rowKey(ref))) continue;
      const rowNums = getRowNumbers(card, rowIndex);
      if (rowNums.length < threshold) continue;
      let matched = 0;
      for (const num of rowNums) {
        if (drawnSet.has(num)) matched++;
      }
      if (matched >= threshold) {
        winningRows.push(ref);
      }
    }
  }
  return { winningRows, winningCardIds: [] };
}

function computeHotNumbers(
  cards: CardMeta[],
  drawnSet: Set<number>,
  lockedRows: Set<string>,
  nextActivePrize: PrizeType | null,
): HotNumber[] {
  if (!nextActivePrize) return [];
  const def = PRIZE_DEF_BY_TYPE[nextActivePrize];
  const hot: HotNumber[] = [];

  if (!def.isRowPrize) {
    for (const card of cards) {
      const nums = getCardNumbers(card);
      if (nums.length === 0) continue;
      const missing = nums.filter((n) => !drawnSet.has(n));
      if (missing.length === 1) {
        hot.push({
          number: missing[0],
          prize: nextActivePrize,
          cardId: card.id,
          cardLabel: card.label,
        });
      }
    }
    return hot;
  }

  const threshold = def.threshold as number;
  for (const card of cards) {
    for (let rowIndex = 0; rowIndex < 3; rowIndex++) {
      if (lockedRows.has(`${card.id}:${rowIndex}`)) continue;
      const rowNums = getRowNumbers(card, rowIndex);
      if (rowNums.length < threshold) continue;
      const matched = rowNums.filter((n) => drawnSet.has(n));
      if (matched.length === threshold - 1) {
        const undrawn = rowNums.filter((n) => !drawnSet.has(n));
        for (const num of undrawn) {
          hot.push({
            number: num,
            prize: nextActivePrize,
            cardId: card.id,
            cardLabel: card.label,
            rowIndex,
          });
        }
      }
    }
  }
  return hot;
}

function computeCardProgress(
  card: CardMeta,
  drawnSet: Set<number>,
  lockedRows: Set<string>,
  nextActivePrize: PrizeType | null,
): CardProgress {
  const nums = getCardNumbers(card);
  const totalCount = nums.length;
  let matchedCount = 0;
  for (const n of nums) {
    if (drawnSet.has(n)) matchedCount++;
  }

  if (!nextActivePrize) {
    return {
      cardId: card.id,
      nextPrize: null,
      missingForNextPrize: 0,
      matchedCount,
      totalCount,
    };
  }

  const def = PRIZE_DEF_BY_TYPE[nextActivePrize];
  if (!def.isRowPrize) {
    return {
      cardId: card.id,
      nextPrize: nextActivePrize,
      missingForNextPrize: totalCount === 0 ? Number.POSITIVE_INFINITY : Math.max(0, totalCount - matchedCount),
      matchedCount,
      totalCount,
    };
  }

  const threshold = def.threshold as number;
  let minMissing = Number.POSITIVE_INFINITY;
  for (let rowIndex = 0; rowIndex < 3; rowIndex++) {
    if (lockedRows.has(`${card.id}:${rowIndex}`)) continue;
    const rowNums = getRowNumbers(card, rowIndex);
    if (rowNums.length < threshold) continue;
    let rowMatched = 0;
    for (const n of rowNums) {
      if (drawnSet.has(n)) rowMatched++;
    }
    const missing = Math.max(0, threshold - rowMatched);
    if (missing < minMissing) minMissing = missing;
  }

  return {
    cardId: card.id,
    nextPrize: nextActivePrize,
    missingForNextPrize: minMissing,
    matchedCount,
    totalCount,
  };
}

/** Deterministic, idempotent evaluation of unclaimed prizes, Hot Numbers Radar, and card proximity sorting. */
export function evaluateGame(cards: CardMeta[], game: GameState): GameEvaluation {
  const drawnSet = new Set(game.drawnNumbers);
  const lockedRows = getLockedRowKeys(game);

  const nextActivePrize =
    PRIZE_DEFINITIONS.find((def) => !game.claimedPrizes[def.type].claimed)?.type ?? null;

  const newlyEligiblePrizes: TriggeredPrize[] = [];
  for (const prize of PRIZE_ORDER_HIGHEST_FIRST) {
    if (game.claimedPrizes[prize].claimed) continue;
    const { winningRows, winningCardIds } = findQualifyingForPrize(
      cards,
      drawnSet,
      lockedRows,
      prize,
    );
    if (winningRows.length > 0 || winningCardIds.length > 0) {
      newlyEligiblePrizes.push({ prize, winningRows, winningCardIds });
    }
  }

  const hotNumbers = computeHotNumbers(cards, drawnSet, lockedRows, nextActivePrize);

  const cardProgress: Record<string, CardProgress> = {};
  for (const card of cards) {
    cardProgress[card.id] = computeCardProgress(card, drawnSet, lockedRows, nextActivePrize);
  }

  const sortedCardIds = [...cards]
    .sort((a, b) => {
      const pa = cardProgress[a.id];
      const pb = cardProgress[b.id];
      if (pa.missingForNextPrize !== pb.missingForNextPrize) {
        return pa.missingForNextPrize - pb.missingForNextPrize;
      }
      if (pa.matchedCount !== pb.matchedCount) {
        return pb.matchedCount - pa.matchedCount;
      }
      return a.createdAt - b.createdAt;
    })
    .map((c) => c.id);

  return {
    nextActivePrize,
    newlyEligiblePrizes,
    hotNumbers,
    cardProgress,
    sortedCardIds,
  };
}

export interface ApplyDrawResult {
  game: GameState;
  alreadyDrawn: boolean;
  invalid: boolean;
  newlyTriggered: TriggeredPrize[];
}

export function applyDraw(cards: CardMeta[], game: GameState, n: number): ApplyDrawResult {
  if (!Number.isInteger(n) || n < 1 || n > 90) {
    return { game, alreadyDrawn: false, invalid: true, newlyTriggered: [] };
  }
  if (game.drawnNumbers.includes(n)) {
    return { game, alreadyDrawn: true, invalid: false, newlyTriggered: [] };
  }
  const nextGame: GameState = {
    ...game,
    drawnNumbers: [...game.drawnNumbers, n],
  };
  const evaluation = evaluateGame(cards, nextGame);
  return {
    game: nextGame,
    alreadyDrawn: false,
    invalid: false,
    newlyTriggered: evaluation.newlyEligiblePrizes,
  };
}

export function confirmPrizeClaim(
  game: GameState,
  prize: PrizeType,
  source: 'self' | 'manual',
  triggerNumber?: number,
  winningRows?: RowRef[],
  winningCardIds?: string[],
): GameState {
  const def = PRIZE_DEF_BY_TYPE[prize];
  const claim: PrizeClaim =
    source === 'manual'
      ? { claimed: true, source: 'manual' }
      : def.isRowPrize
        ? {
            claimed: true,
            source: 'self',
            triggerNumber,
            winningRows: winningRows ? [...winningRows] : [],
          }
        : {
            claimed: true,
            source: 'self',
            triggerNumber,
            winningCardIds: winningCardIds ? [...winningCardIds] : [],
          };

  return {
    ...game,
    claimedPrizes: {
      ...game.claimedPrizes,
      [prize]: claim,
    },
  };
}

export function toggleManualPrize(game: GameState, prize: PrizeType): GameState {
  const current = game.claimedPrizes[prize];
  const nextClaim: PrizeClaim = current.claimed
    ? { claimed: false }
    : { claimed: true, source: 'manual' };

  return {
    ...game,
    claimedPrizes: {
      ...game.claimedPrizes,
      [prize]: nextClaim,
    },
  };
}

function pruneSelfClaims(
  cards: CardMeta[],
  game: GameState,
  removedNumber: number | null,
): GameState {
  const cardMap = new Map(cards.map((c) => [c.id, c]));
  const drawnSet = new Set(game.drawnNumbers);
  const nextClaims: Record<PrizeType, PrizeClaim> = { ...game.claimedPrizes };

  for (const def of PRIZE_DEFINITIONS) {
    const claim = nextClaims[def.type];
    if (!claim.claimed || claim.source !== 'self') continue;

    if (removedNumber !== null && claim.triggerNumber === removedNumber) {
      nextClaims[def.type] = { claimed: false };
      continue;
    }

    if (def.isRowPrize) {
      const threshold = def.threshold as number;
      const validRows = (claim.winningRows ?? []).filter((ref) => {
        const card = cardMap.get(ref.cardId);
        if (!card) return false;
        const rowNums = getRowNumbers(card, ref.rowIndex);
        if (rowNums.length < threshold) return false;
        let matched = 0;
        for (const num of rowNums) {
          if (drawnSet.has(num)) matched++;
        }
        return matched >= threshold;
      });

      nextClaims[def.type] =
        validRows.length === 0
          ? { claimed: false }
          : { ...claim, winningRows: validRows };
    } else {
      const validCardIds = (claim.winningCardIds ?? []).filter((cardId) => {
        const card = cardMap.get(cardId);
        if (!card) return false;
        const nums = getCardNumbers(card);
        return nums.length > 0 && nums.every((num) => drawnSet.has(num));
      });

      nextClaims[def.type] =
        validCardIds.length === 0
          ? { claimed: false }
          : { ...claim, winningCardIds: validCardIds };
    }
  }

  return {
    ...game,
    claimedPrizes: nextClaims,
  };
}

/** Removes a drawn number (Undo or direct card tap) and prunes/revokes impacted self claims. */
export function removeDraw(cards: CardMeta[], game: GameState, n: number): GameState {
  if (!game.drawnNumbers.includes(n)) return game;
  const nextGame: GameState = {
    ...game,
    drawnNumbers: game.drawnNumbers.filter((x) => x !== n),
  };
  return pruneSelfClaims(cards, nextGame, n);
}

/** Re-validates self claims when a card is edited or deleted mid-game (D9=A). */
export function reconcileCardsChange(cards: CardMeta[], game: GameState): GameState {
  return pruneSelfClaims(cards, game, null);
}

export function resetGame(game: GameState): GameState {
  return createInitialGameState(game.allowSameRowUpgrade);
}
