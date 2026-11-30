export interface ParsedCellCandidate {
  value: number | null;
  confidence: number;
  needsReview: boolean;
  rawText: string;
  reason:
    | 'ok'
    | 'repaired_ok'
    | 'empty'
    | 'no_digits'
    | 'out_of_decade'
    | 'low_confidence'
    | 'noisy_text';
}

export function validRangeForCol(col: number): [number, number] {
  if (col === 0) return [1, 9];
  if (col === 8) return [80, 90];
  return [col * 10, col * 10 + 9];
}

export function isValidForCol(num: number, col: number): boolean {
  const [min, max] = validRangeForCol(col);
  return Number.isInteger(num) && num >= min && num <= max;
}

const CONFUSION_MAP: Record<string, string> = {
  B: '8',
  O: '0',
  D: '0',
  Q: '0',
  I: '1',
  l: '1',
  T: '1',
  S: '5',
  s: '5',
  Z: '2',
  z: '2',
  G: '6',
};

function repairToken(token: string): string {
  let out = '';
  for (const ch of token) {
    out += CONFUSION_MAP[ch] ?? ch;
  }
  return out;
}

export function parseCellCandidate(
  rawText: string,
  confidence: number,
  col: number,
  minConfidence = 0.45,
): ParsedCellCandidate {
  const cleaned = (rawText ?? '').trim();
  const conf = Number.isFinite(confidence) ? confidence : 0;

  if (!cleaned) {
    return { value: null, confidence: conf, needsReview: false, rawText: cleaned, reason: 'empty' };
  }

  const alphaCount = (cleaned.match(/[a-zA-Z]/g) || []).length;
  if (alphaCount > 3) {
    return {
      value: null,
      confidence: conf,
      needsReview: false,
      rawText: cleaned,
      reason: 'noisy_text',
    };
  }

  const matches = cleaned.match(/\d{1,2}/g) ?? [];
  const validTokens: number[] = [];
  for (const tok of matches) {
    if (tok.length === 2 && tok.startsWith('0')) continue;
    const n = Number(tok);
    if (isValidForCol(n, col)) {
      validTokens.push(n);
    }
  }

  if (validTokens.length > 0) {
    if (conf < minConfidence) {
      return {
        value: null,
        confidence: conf,
        needsReview: true,
        rawText: cleaned,
        reason: 'low_confidence',
      };
    }
    return {
      value: validTokens[0],
      confidence: conf,
      needsReview: conf < 0.78,
      rawText: cleaned,
      reason: 'ok',
    };
  }

  // Controlled visual confusion repair (e.g. "B5" -> 85, "8O" -> 80) always flagged for review
  if (conf >= 0.55 && cleaned.length <= 3) {
    const repaired = repairToken(cleaned).match(/\d{1,2}/g) ?? [];
    for (const tok of repaired) {
      if (tok.length === 2 && tok.startsWith('0')) continue;
      const n = Number(tok);
      if (isValidForCol(n, col)) {
        return {
          value: n,
          confidence: conf,
          needsReview: true,
          rawText: cleaned,
          reason: 'repaired_ok',
        };
      }
    }
  }

  const hasAnyDigits = matches.length > 0;
  return {
    value: null,
    confidence: conf,
    needsReview: hasAnyDigits,
    rawText: cleaned,
    reason: hasAnyDigits ? 'out_of_decade' : 'no_digits',
  };
}
