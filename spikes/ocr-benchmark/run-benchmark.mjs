import fs from 'node:fs/promises';
import path from 'node:path';
import sharp from 'sharp';
import { PSM } from 'tesseract.js';
import {
  downscaleIfNeeded,
  warpPerspectiveRGBA,
  extractCell,
  prepareCellVariants,
} from './lib/preprocess.mjs';
import { parseCellCandidate } from './lib/postprocess.mjs';
import { createPaddleAdapter } from './lib/paddle-adapter.mjs';
import { createTesseractAdapter } from './lib/tesseract-adapter.mjs';

const ROOT = path.dirname(new URL(import.meta.url).pathname);
const GT_PATH = path.join(ROOT, 'dataset/ground-truth.json');
const IMAGES_DIR = path.join(ROOT, 'dataset/images');
const MODELS_DIR = path.join(ROOT, 'models');
const ORT_WASM_DIR = path.join(ROOT, 'node_modules/onnxruntime-web/dist');

const gt = JSON.parse(await fs.readFile(GT_PATH, 'utf-8'));

// Preload and decode images once
const imageCache = new Map();
for (const card of gt.cards) {
  if (!imageCache.has(card.image)) {
    const { data, info } = await sharp(path.join(IMAGES_DIR, card.image))
      .ensureAlpha()
      .raw()
      .toBuffer({ resolveWithObject: true });
    const scaled = downscaleIfNeeded(new Uint8ClampedArray(data), info.width, info.height, 1200);
    imageCache.set(card.image, {
      origW: info.width,
      origH: info.height,
      ...scaled,
    });
  }
}

async function runConfig(label, adapter, mode, minConfidence) {
  const perCard = [];
  const errors = [];

  let totalCells = 0;
  let totalCorrect = 0;
  let filledTotal = 0;
  let filledCorrect = 0;
  let emptyTotal = 0;
  let emptyFP = 0;

  let full6Cells = 0;
  let full6Correct = 0;

  for (const card of gt.cards) {
    const img = imageCache.get(card.image);
    const scaleFactor = img.width / img.origW;
    const corners = card.corners.map(([x, y]) => [x * scaleFactor, y * scaleFactor]);

    const t0 = performance.now();
    const warped = warpPerspectiveRGBA(img.data, img.width, img.height, corners, card.gridCols);

    let cardCells = 0;
    let cardCorrect = 0;
    let cardFilled = 0;
    let cardFilledOk = 0;
    let cardEmpty = 0;
    let cardEmptyFP = 0;

    for (let r = 0; r < 3; r++) {
      for (let c = 0; c < card.gridCols; c++) {
        if (card.ignoredCols.includes(c)) continue;
        const expected = card.grid[r][c];
        const cell = extractCell(warped.data, warped.width, warped.height, r, c, card.gridCols, 0.10);
        const variants = prepareCellVariants(cell.data, cell.width, cell.height, mode);

        let chosen = { value: null, confidence: 0, rawText: '', reason: 'empty_crop', variant: '-' };
        for (const v of variants) {
          const ocr = await adapter.recognize(v.data, v.width, v.height);
          const cand = parseCellCandidate(ocr.text, ocr.confidence, c, minConfidence);
          if (cand.value !== null) {
            chosen = { ...cand, variant: v.name };
            break;
          }
          // Keep last non-empty diagnostic rawText if nothing matched
          if (ocr.text && !chosen.rawText) {
            chosen = { ...cand, variant: v.name };
          }
        }

        const got = chosen.value;
        const isCorrect = got === expected;

        cardCells++;
        totalCells++;
        if (isCorrect) {
          cardCorrect++;
          totalCorrect++;
        } else {
          errors.push({
            card: card.id,
            r,
            c,
            expected,
            got,
            rawText: chosen.rawText,
            conf: Number((chosen.confidence ?? 0).toFixed(2)),
            reason: chosen.reason,
            variant: chosen.variant,
          });
        }

        if (expected !== null) {
          cardFilled++;
          filledTotal++;
          if (isCorrect) {
            cardFilledOk++;
            filledCorrect++;
          }
        } else {
          cardEmpty++;
          emptyTotal++;
          if (got !== null) {
            cardEmptyFP++;
            emptyFP++;
          }
        }

        if (card.gridCols === 9) {
          full6Cells++;
          if (isCorrect) full6Correct++;
        }
      }
    }

    const cardMs = performance.now() - t0;
    perCard.push({
      id: card.id,
      cells: cardCells,
      correct: cardCorrect,
      accPct: (cardCorrect / cardCells) * 100,
      filled: `${cardFilledOk}/${cardFilled}`,
      emptyFP: `${cardEmptyFP}/${cardEmpty}`,
      ms: cardMs,
    });
  }

  const cardTimes = perCard.map((c) => c.ms);
  const meanMs = cardTimes.reduce((a, b) => a + b, 0) / cardTimes.length;
  const maxMs = Math.max(...cardTimes);

  console.log(`\n================================================================`);
  console.log(`CONFIG: ${label} | init=${adapter.initMs.toFixed(0)}ms | mode=${mode} | minConf=${minConfidence}`);
  console.log(
    `OVERALL: ${totalCorrect}/${totalCells} (${((totalCorrect / totalCells) * 100).toFixed(1)}%) | ` +
    `6-full: ${full6Correct}/${full6Cells} (${((full6Correct / full6Cells) * 100).toFixed(1)}%) | ` +
    `Filled: ${filledCorrect}/${filledTotal} (${((filledCorrect / filledTotal) * 100).toFixed(1)}%) | ` +
    `Empty FP: ${emptyFP}/${emptyTotal} | ` +
    `Latency mean=${meanMs.toFixed(0)}ms max=${maxMs.toFixed(0)}ms`
  );
  console.log('Per card:');
  for (const c of perCard) {
    console.log(
      `  ${c.id.padEnd(18)} ${String(c.correct).padStart(2)}/${c.cells} (${c.accPct.toFixed(1).padStart(5)}%)  ` +
      `filled=${c.filled.padEnd(6)} emptyFP=${c.emptyFP.padEnd(5)} ${c.ms.toFixed(0).padStart(5)}ms`
    );
  }
  console.log(`Errors (${errors.length}):`);
  for (const e of errors) {
    console.log(
      `  ${e.card.padEnd(18)} (${e.r},${e.c}) exp=${String(e.expected).padEnd(4)} got=${String(e.got).padEnd(4)} ` +
      `raw="${e.rawText}" conf=${e.conf} [${e.reason}/${e.variant}]`
    );
  }

  return {
    label,
    initMs: adapter.initMs,
    totalCorrect,
    totalCells,
    full6Correct,
    full6Cells,
    filledCorrect,
    filledTotal,
    emptyFP,
    emptyTotal,
    meanMs,
    maxMs,
    perCard,
    errors,
  };
}

const results = [];

// 1. PaddleOCR
const paddle = await createPaddleAdapter(MODELS_DIR, ORT_WASM_DIR);
results.push(await runConfig('PaddleOCR v4 (naive)', paddle, 'naive', 0.45));
results.push(await runConfig('PaddleOCR v4 (smart)', paddle, 'smart', 0.45));
await paddle.dispose();

// 2. Tesseract whitelist
const tessWl = await createTesseractAdapter(MODELS_DIR, {
  whitelist: '0123456789',
  psm: PSM.SINGLE_WORD,
});
results.push(await runConfig('Tesseract LSTM (wl, naive)', tessWl, 'naive', 0.45));
results.push(await runConfig('Tesseract LSTM (wl, smart)', tessWl, 'smart', 0.45));
await tessWl.dispose();

// 3. Tesseract open (no whitelist) + smart
const tessOpen = await createTesseractAdapter(MODELS_DIR, {
  whitelist: null,
  psm: PSM.SINGLE_WORD,
});
results.push(await runConfig('Tesseract LSTM (open, smart)', tessOpen, 'smart', 0.45));
await tessOpen.dispose();

await fs.writeFile(
  path.join(ROOT, 'debug/node-benchmark-results.json'),
  JSON.stringify(results, null, 2)
);
console.log('\nSaved debug/node-benchmark-results.json');
