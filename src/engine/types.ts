export type PrizeType = 'ambo' | 'terna' | 'quaterna' | 'cinquina' | 'tombola';

export interface PrizeDefinition {
  type: PrizeType;
  label: string;
  threshold: 2 | 3 | 4 | 5 | 'all';
  isRowPrize: boolean;
}

/** Single source of truth for prize order (lowest -> highest) and thresholds. */
export const PRIZE_DEFINITIONS: readonly PrizeDefinition[] = [
  { type: 'ambo', label: 'Ambo', threshold: 2, isRowPrize: true },
  { type: 'terna', label: 'Terna', threshold: 3, isRowPrize: true },
  { type: 'quaterna', label: 'Quaterna', threshold: 4, isRowPrize: true },
  { type: 'cinquina', label: 'Cinquina', threshold: 5, isRowPrize: true },
  { type: 'tombola', label: 'Tombola', threshold: 'all', isRowPrize: false },
] as const;

export const PRIZE_ORDER_HIGHEST_FIRST: readonly PrizeType[] = [
  'tombola',
  'cinquina',
  'quaterna',
  'terna',
  'ambo',
] as const;

export interface RowRef {
  cardId: string;
  rowIndex: number;
}

export interface PrizeClaim {
  claimed: boolean;
  source?: 'manual' | 'self';
  triggerNumber?: number;
  winningRows?: RowRef[];
  winningCardIds?: string[];
}

/** 3 rows x 9 columns grid of Tombola numbers (1..90) or null for blank cells. */
export type CardGrid = (number | null)[][];

/** Domain card metadata (binary photo Blobs live separately in PhotoStore). */
export interface CardMeta {
  id: string;
  label: string;
  grid: CardGrid;
  hasPhoto: boolean;
  createdAt: number;
}

export interface GameState {
  drawnNumbers: number[];
  claimedPrizes: Record<PrizeType, PrizeClaim>;
  allowSameRowUpgrade: boolean;
}

export interface TriggeredPrize {
  prize: PrizeType;
  winningRows: RowRef[];
  winningCardIds: string[];
}

export interface HotNumber {
  number: number;
  prize: PrizeType;
  cardId: string;
  cardLabel: string;
  rowIndex?: number;
}

export interface CardProgress {
  cardId: string;
  nextPrize: PrizeType | null;
  missingForNextPrize: number;
  matchedCount: number;
  totalCount: number;
}

export interface GameEvaluation {
  nextActivePrize: PrizeType | null;
  newlyEligiblePrizes: TriggeredPrize[];
  hotNumbers: HotNumber[];
  cardProgress: Record<string, CardProgress>;
  sortedCardIds: string[];
}

export function createEmptyGrid(): CardGrid {
  return Array.from({ length: 3 }, () => Array<number | null>(9).fill(null));
}

export function createInitialGameState(allowSameRowUpgrade = true): GameState {
  return {
    drawnNumbers: [],
    claimedPrizes: {
      ambo: { claimed: false },
      terna: { claimed: false },
      quaterna: { claimed: false },
      cinquina: { claimed: false },
      tombola: { claimed: false },
    },
    allowSameRowUpgrade,
  };
}
