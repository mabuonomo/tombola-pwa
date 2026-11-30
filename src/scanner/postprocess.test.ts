import { describe, expect, it } from 'vitest';
import { isValidForCol, parseCellCandidate, validRangeForCol } from './postprocess.ts';

describe('scanner/postprocess', () => {
  it('validates Tombola decade ranges including col 0 (1..9) and col 8 (80..90)', () => {
    expect(validRangeForCol(0)).toEqual([1, 9]);
    expect(validRangeForCol(4)).toEqual([40, 49]);
    expect(validRangeForCol(8)).toEqual([80, 90]);

    expect(isValidForCol(9, 0)).toBe(true);
    expect(isValidForCol(10, 0)).toBe(false);
    expect(isValidForCol(90, 8)).toBe(true);
    expect(isValidForCol(79, 8)).toBe(false);
  });

  it('accepts high-confidence decade matches without review', () => {
    const res = parseCellCandidate('49', 0.94, 4);
    expect(res.value).toBe(49);
    expect(res.needsReview).toBe(false);
    expect(res.reason).toBe('ok');
  });

  it('flags medium-confidence decade matches for user review', () => {
    const res = parseCellCandidate('26', 0.62, 2);
    expect(res.value).toBe(26);
    expect(res.needsReview).toBe(true);
    expect(res.reason).toBe('ok');
  });

  it('repairs single-glyph letter confusions (B->8, O->0) when decade matches and marks needsReview', () => {
    const b5 = parseCellCandidate('B5', 0.79, 8);
    expect(b5.value).toBe(85);
    expect(b5.needsReview).toBe(true);
    expect(b5.reason).toBe('repaired_ok');

    const eighty = parseCellCandidate('8O', 0.61, 8);
    expect(eighty.value).toBe(80);
    expect(eighty.needsReview).toBe(true);
  });

  it('rejects out-of-decade digits and flags them for review, while ignoring noisy illustration text', () => {
    const wrongDecade = parseCellCandidate('15', 0.87, 7);
    expect(wrongDecade.value).toBeNull();
    expect(wrongDecade.needsReview).toBe(true);
    expect(wrongDecade.reason).toBe('out_of_decade');

    const smorfiaCaption = parseCellCandidate('Pulcinella', 0.9, 8);
    expect(smorfiaCaption.value).toBeNull();
    expect(smorfiaCaption.needsReview).toBe(false);
    expect(smorfiaCaption.reason).toBe('noisy_text');
  });
});
