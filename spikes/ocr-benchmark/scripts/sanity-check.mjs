import fs from 'node:fs/promises';
import path from 'node:path';
import sharp from 'sharp';
import { downscaleIfNeeded, warpPerspectiveRGBA, extractCell, prepareCellVariants } from '../lib/preprocess.mjs';
import { createPaddleAdapter } from '../lib/paddle-adapter.mjs';
import { createTesseractAdapter } from '../lib/tesseract-adapter.mjs';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const gt = JSON.parse(await fs.readFile(path.join(ROOT, 'dataset/ground-truth.json'), 'utf-8'));

const tests = [
  { cardId: '01a-fortuna', row: 0, col: 2, expected: '22' },
  { cardId: '04-vintage-n35', row: 0, col: 8, expected: '80' },
  { cardId: '02-smorfia-12', row: 0, col: 1, expected: '12' },
];

const paddle = await createPaddleAdapter(
  path.join(ROOT, 'models'),
  path.join(ROOT, 'node_modules/onnxruntime-web/dist')
);
const tess = await createTesseractAdapter(path.join(ROOT, 'models'));

console.log(`Init ms: paddle=${paddle.initMs.toFixed(0)}ms, tess=${tess.initMs.toFixed(0)}ms`);

for (const t of tests) {
  const card = gt.cards.find((c) => c.id === t.cardId);
  const { data: rawData, info } = await sharp(path.join(ROOT, 'dataset/images', card.image))
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });

  const scaled = downscaleIfNeeded(new Uint8ClampedArray(rawData), info.width, info.height, 1200);
  const scaleFactor = scaled.width / info.width;
  const corners = card.corners.map(([x, y]) => [x * scaleFactor, y * scaleFactor]);
  const warped = warpPerspectiveRGBA(scaled.data, scaled.width, scaled.height, corners, card.gridCols);
  const cell = extractCell(warped.data, warped.width, warped.height, t.row, t.col, card.gridCols, 0.10);

  for (const mode of ['naive', 'smart']) {
    const variants = prepareCellVariants(cell.data, cell.width, cell.height, mode);
    for (const v of variants) {
      const pRes = await paddle.recognize(v.data, v.width, v.height);
      const tRes = await tess.recognize(v.data, v.width, v.height);
      console.log(
        `[${t.cardId} (${t.row},${t.col}) exp=${t.expected}] ${mode}/${v.name}: ` +
        `paddle="${pRes.text}"(${pRes.confidence.toFixed(2)}) | tess="${tRes.text}"(${tRes.confidence.toFixed(2)})`
      );
    }
  }
}

await paddle.dispose();
await tess.dispose();
