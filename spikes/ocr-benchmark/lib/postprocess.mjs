/**
 * Column decade validation and candidate filtering for Tombola 3x9 grids.
 */

export function validRangeForCol(col) {
  if (col === 0) return [1, 9];
  if (col === 8) return [80, 90];
  return [col * 10, col * 10 + 9];
}

export function isValidForCol(num, col) {
  const [min, max] = validRangeForCol(col);
  return Number.isInteger(num) && num >= min && num <= max;
}

/**
 * Extracts digit tokens from OCR text and validates against the column's Tombola decade.
 * Also applies a single-character OCR confusion repair only when strictly disambiguated
 * by column range? No — for benchmarking raw vs constrained accuracy cleanly, we parse exact
 * digit tokens first without guessing digits.
 */
export function parseCellCandidate(rawText, confidence, col, minConfidence = 0.45) {
  const cleaned = (rawText ?? '').trim();
  if (!cleaned) {
    return { value: null, confidence: confidence ?? 0, rawText: cleaned, reason: 'empty' };
  }

  // Reject mixed long text (e.g. Smorfia captions) unless a clear isolated 1-2 digit token is at the start
  const matches = cleaned.match(/\d{1,2}/g);
  if (!matches || matches.length === 0) {
    return { value: null, confidence: confidence ?? 0, rawText: cleaned, reason: 'no_digits' };
  }

  // Prefer tokens that fall inside this column's valid Tombola range
  const validTokens = [];
  for (const tok of matches) {
    // Reject leading zero like "05" unless single "0"
    if (tok.length === 2 && tok.startsWith('0')) continue;
    const n = Number(tok);
    if (isValidForCol(n, col)) {
      validTokens.push(n);
    }
  }

  if (validTokens.length === 0) {
    return { value: null, confidence: confidence ?? 0, rawText: cleaned, reason: 'out_of_decade' };
  }

  if ((confidence ?? 0) < minConfidence) {
    return {
      value: null,
      confidence: confidence ?? 0,
      rawText: cleaned,
      reason: 'low_confidence',
    };
  }

  // If raw text had lots of extra non-digit garbage (e.g. illustration false positive), reject
  const alphaCount = (cleaned.match(/[a-zA-Z]/g) || []).length;
  if (alphaCount > 3) {
    return { value: null, confidence: confidence ?? 0, rawText: cleaned, reason: 'noisy_text' };
  }

  return {
    value: validTokens[0],
    confidence: confidence ?? 0,
    rawText: cleaned,
    reason: 'ok',
  };
}
