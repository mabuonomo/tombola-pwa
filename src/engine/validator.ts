import type { CardGrid } from './types.ts';

export interface ColumnRange {
  min: number;
  max: number;
  values: number[];
}

export interface GridWarning {
  kind: 'row_count' | 'out_of_decade';
  message: string;
  rowIndex?: number;
  colIndex?: number;
}

export interface GridError {
  kind: 'empty_card' | 'duplicate_number' | 'out_of_range';
  message: string;
  number?: number;
}

export interface GridValidationResult {
  valid: boolean;
  errors: GridError[];
  warnings: GridWarning[];
}

export interface KeypadParseResult {
  valid: boolean;
  value: number | null;
}

/**
 * Single source of truth for Italian Tombola column decades:
 * - col 0: 1..9 (9 numbers)
 * - cols 1..7: c*10..c*10+9 (10 numbers)
 * - col 8: 80..90 (11 numbers)
 */
export function getColumnRange(col: number): ColumnRange {
  if (!Number.isInteger(col) || col < 0 || col > 8) {
    throw new RangeError(`Column index out of bounds: ${col}`);
  }
  const min = col === 0 ? 1 : col * 10;
  const max = col === 8 ? 90 : col * 10 + 9;
  const values: number[] = [];
  for (let n = min; n <= max; n++) {
    values.push(n);
  }
  return { min, max, values };
}

/** Validates a 3x9 card grid: blocking errors (empty/duplicates/range) and overridable yellow warnings. */
export function validateCardGrid(grid: CardGrid): GridValidationResult {
  const errors: GridError[] = [];
  const warnings: GridWarning[] = [];
  const seen = new Map<number, { row: number; col: number }>();
  let totalNumbers = 0;

  for (let rowIndex = 0; rowIndex < 3; rowIndex++) {
    const row = grid[rowIndex] ?? [];
    let rowCount = 0;

    for (let colIndex = 0; colIndex < 9; colIndex++) {
      const cell = row[colIndex] ?? null;
      if (cell === null) continue;

      if (!Number.isInteger(cell) || cell < 1 || cell > 90) {
        errors.push({
          kind: 'out_of_range',
          message: `Numero fuori intervallo 1-90 (${cell}) in riga ${rowIndex + 1}, colonna ${colIndex + 1}.`,
          number: cell,
        });
        continue;
      }

      totalNumbers++;
      rowCount++;

      const prev = seen.get(cell);
      if (prev) {
        errors.push({
          kind: 'duplicate_number',
          message: `Il numero ${cell} è ripetuto nella stessa cartella.`,
          number: cell,
        });
      } else {
        seen.set(cell, { row: rowIndex, col: colIndex });
      }

      const { min, max } = getColumnRange(colIndex);
      if (cell < min || cell > max) {
        warnings.push({
          kind: 'out_of_decade',
          message: `Il numero ${cell} è fuori dalla decina attesa (${min}-${max}) in colonna ${colIndex + 1}.`,
          rowIndex,
          colIndex,
        });
      }
    }

    if (rowCount !== 5) {
      warnings.push({
        kind: 'row_count',
        message: `La riga ${rowIndex + 1} ha ${rowCount} numeri invece di 5.`,
        rowIndex,
      });
    }
  }

  if (totalNumbers === 0) {
    errors.push({
      kind: 'empty_card',
      message: 'Inserisci almeno un numero nella cartella prima di salvare.',
    });
  }

  return {
    valid: errors.length === 0,
    errors,
    warnings,
  };
}

/**
 * Validates raw 1-2 digit keypad input (D11=A):
 * - "0", "00", "", "91".."99" -> invalid
 * - "1".."9", "01".."09", "10".."90" -> valid normalized 1..90
 */
export function parseKeypadInput(raw: string): KeypadParseResult {
  const trimmed = raw.trim();
  if (!/^\d{1,2}$/.test(trimmed)) {
    return { valid: false, value: null };
  }
  const value = Number(trimmed);
  if (!Number.isInteger(value) || value < 1 || value > 90) {
    return { valid: false, value: null };
  }
  return { valid: true, value };
}
