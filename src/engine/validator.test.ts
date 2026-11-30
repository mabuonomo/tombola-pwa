import { describe, expect, it } from 'vitest';
import { createEmptyGrid } from './types.ts';
import { getColumnRange, parseKeypadInput, validateCardGrid } from './validator.ts';

describe('Tombola 3x9 validator & keypad input', () => {
  it('returns exact decade ranges for columns 0..8 including 11 numbers in column 8', () => {
    const col0 = getColumnRange(0);
    expect(col0.min).toBe(1);
    expect(col0.max).toBe(9);
    expect(col0.values).toHaveLength(9);

    const col4 = getColumnRange(4);
    expect(col4.min).toBe(40);
    expect(col4.max).toBe(49);
    expect(col4.values).toHaveLength(10);

    const col8 = getColumnRange(8);
    expect(col8.min).toBe(80);
    expect(col8.max).toBe(90);
    expect(col8.values).toHaveLength(11);
    expect(col8.values[col8.values.length - 1]).toBe(90);
  });

  it('rejects empty or duplicate-number grids, while keeping row count and decade mismatches as overridable warnings', () => {
    const empty = createEmptyGrid();
    const emptyRes = validateCardGrid(empty);
    expect(emptyRes.valid).toBe(false);
    expect(emptyRes.errors.some((e) => e.kind === 'empty_card')).toBe(true);

    const dupGrid = createEmptyGrid();
    dupGrid[0][0] = 5;
    dupGrid[1][0] = 5;
    const dupRes = validateCardGrid(dupGrid);
    expect(dupRes.valid).toBe(false);
    expect(dupRes.errors.some((e) => e.kind === 'duplicate_number')).toBe(true);

    // Non-standard card: row with 4 numbers and out-of-decade placement is valid with warnings
    const nonStandard = createEmptyGrid();
    nonStandard[0][0] = 1;
    nonStandard[0][1] = 15;
    nonStandard[0][2] = 25;
    nonStandard[0][3] = 44; // out of col 3 decade (30-39)
    nonStandard[1][0] = 2;
    nonStandard[1][1] = 16;
    nonStandard[1][2] = 26;
    nonStandard[1][3] = 36;
    nonStandard[1][4] = 46;
    nonStandard[2][0] = 3;
    nonStandard[2][1] = 17;
    nonStandard[2][2] = 27;
    nonStandard[2][3] = 37;
    nonStandard[2][4] = 47;

    const warnRes = validateCardGrid(nonStandard);
    expect(warnRes.valid).toBe(true);
    expect(warnRes.warnings.some((w) => w.kind === 'row_count')).toBe(true);
    expect(warnRes.warnings.some((w) => w.kind === 'out_of_decade')).toBe(true);
  });

  it('parses keypad input normalizing 01..09 -> 1..9 and rejecting 0, 00, and 91..99 (D11=A)', () => {
    expect(parseKeypadInput('')).toEqual({ valid: false, value: null });
    expect(parseKeypadInput('0')).toEqual({ valid: false, value: null });
    expect(parseKeypadInput('00')).toEqual({ valid: false, value: null });
    expect(parseKeypadInput('91')).toEqual({ valid: false, value: null });
    expect(parseKeypadInput('99')).toEqual({ valid: false, value: null });

    expect(parseKeypadInput('1')).toEqual({ valid: true, value: 1 });
    expect(parseKeypadInput('01')).toEqual({ valid: true, value: 1 });
    expect(parseKeypadInput('07')).toEqual({ valid: true, value: 7 });
    expect(parseKeypadInput('09')).toEqual({ valid: true, value: 9 });
    expect(parseKeypadInput('10')).toEqual({ valid: true, value: 10 });
    expect(parseKeypadInput('90')).toEqual({ valid: true, value: 90 });
  });
});
