import http from 'node:http';
import fs from 'node:fs/promises';
import path from 'node:path';
import { execSync } from 'node:child_process';
import { chromium } from '../../node_modules/@playwright/test/index.mjs';

const ROOT = path.dirname(new URL(import.meta.url).pathname);

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.wasm': 'application/wasm',
  '.onnx': 'application/octet-stream',
  '.txt': 'text/plain; charset=utf-8',
  '.jpg': 'image/jpeg',
  '.png': 'image/png',
  '.gz': 'application/octet-stream',
};

const BENCH_HTML = `<!doctype html>
<html>
<head><meta charset="utf-8"><title>Tombola OCR Browser Bench</title></head>
<body>
<script type="module">
import TesseractMod from '/node_modules/tesseract.js/dist/tesseract.esm.min.js';
const { createWorker, PSM } = TesseractMod;

async function loadImageRGBA(url) {
  const res = await fetch(url);
  const blob = await res.blob();
  const bmp = await createImageBitmap(blob);
  const scale = bmp.width > 1200 ? 1200 / bmp.width : 1;
  const w = Math.round(bmp.width * scale);
  const h = Math.round(bmp.height * scale);
  const canvas = new OffscreenCanvas(w, h);
  const ctx = canvas.getContext('2d');
  ctx.drawImage(bmp, 0, 0, w, h);
  const imgData = ctx.getImageData(0, 0, w, h);
  bmp.close();
  return { data: imgData.data, width: w, height: h, scale };
}

window.runPaddleWorkerBench = async (cards) => {
  const worker = new Worker('/scripts/paddle-web-worker.mjs', { type: 'module' });
  const call = (msg, transfer = []) =>
    new Promise((resolve, reject) => {
      const handler = (e) => {
        worker.removeEventListener('message', handler);
        if (e.data.error) reject(new Error(e.data.error));
        else resolve(e.data);
      };
      worker.addEventListener('message', handler);
      worker.postMessage(msg, transfer);
    });

  const initRes = await call({ type: 'init' });
  const cardResults = [];
  for (const card of cards) {
    const img = await loadImageRGBA('/dataset/images/' + card.image);
    const corners = card.corners.map(([x, y]) => [x * img.scale, y * img.scale]);
    const bufCopy = img.data.slice();
    const scanRes = await call(
      {
        type: 'scan',
        rgba: bufCopy,
        width: img.width,
        height: img.height,
        corners,
        gridCols: card.gridCols,
        grid: card.grid,
      },
      [bufCopy.buffer]
    );
    cardResults.push({ id: card.id, ...scanRes });
  }
  const memAfterScan = await call({ type: 'mem' });
  worker.terminate();
  return { initMs: initRes.initMs, cardResults, memAfterScan };
};

window.runTesseractBench = async (cards) => {
  const t0 = performance.now();
  const worker = await createWorker('eng', 1, {
    workerPath: '/node_modules/tesseract.js/dist/worker.min.js',
    corePath: '/node_modules/tesseract.js-core/tesseract-core-simd-lstm.wasm.js',
    langPath: '/models',
    gzip: true,
    cacheMethod: 'none',
  });
  await worker.setParameters({
    tessedit_char_whitelist: '0123456789',
    tessedit_pageseg_mode: PSM.SINGLE_WORD,
  });
  const initMs = performance.now() - t0;

  const { warpPerspectiveRGBA, extractCell, prepareCellVariants } = await import('/lib/preprocess.mjs');
  const { parseCellCandidate } = await import('/lib/postprocess.mjs');

  const cardResults = [];
  for (const card of cards) {
    const img = await loadImageRGBA('/dataset/images/' + card.image);
    const corners = card.corners.map(([x, y]) => [x * img.scale, y * img.scale]);
    const s0 = performance.now();
    const warped = warpPerspectiveRGBA(img.data, img.width, img.height, corners, card.gridCols);

    let cells = 0;
    let correct = 0;
    const canvas = new OffscreenCanvas(100, 100);
    const ctx = canvas.getContext('2d');

    for (let r = 0; r < 3; r++) {
      for (let c = 0; c < card.gridCols; c++) {
        const cell = extractCell(warped.data, warped.width, warped.height, r, c, card.gridCols, 0.10);
        const variants = prepareCellVariants(cell.data, cell.width, cell.height, 'smart');
        let got = null;
        for (const v of variants) {
          const scale = v.height < 64 ? Math.ceil(64 / v.height) : 1;
          canvas.width = v.width;
          canvas.height = v.height;
          ctx.putImageData(new ImageData(v.data, v.width, v.height), 0, 0);
          let blob;
          if (scale > 1) {
            const up = new OffscreenCanvas(v.width * scale, v.height * scale);
            up.getContext('2d').drawImage(canvas, 0, 0, up.width, up.height);
            blob = await up.convertToBlob({ type: 'image/png' });
          } else {
            blob = await canvas.convertToBlob({ type: 'image/png' });
          }
          const { data } = await worker.recognize(blob);
          const cand = parseCellCandidate(data.text, (data.confidence ?? 0) / 100, c, 0.45);
          if (cand.value !== null) {
            got = cand.value;
            break;
          }
        }
        cells++;
        if (got === card.grid[r][c]) correct++;
      }
    }
    const scanMs = performance.now() - s0;
    cardResults.push({ id: card.id, cells, correct, scanMs });
  }

  await worker.terminate();
  return { initMs, cardResults };
};
</script>
</body>
</html>`;

const PADDLE_WORKER_JS = `
import * as ort from '/node_modules/onnxruntime-web/dist/ort.wasm.min.mjs';
import { warpPerspectiveRGBA, extractCell, prepareCellVariants } from '/lib/preprocess.mjs';
import { parseCellCandidate } from '/lib/postprocess.mjs';

let session = null;
let dict = [];
let inputName = '';
let outputName = '';

function resizeToHeightBgrFloat(rgba, srcW, srcH, targetH = 48) {
  const scale = targetH / srcH;
  const scaledW = Math.max(1, Math.round(srcW * scale));
  const padW = Math.max(scaledW + 16, 64);
  const tensor = new Float32Array(3 * targetH * padW);
  tensor.fill(1.0);
  const planeSize = targetH * padW;
  for (let y = 0; y < targetH; y++) {
    const sy = (y + 0.5) / scale - 0.5;
    const y0 = Math.max(0, Math.min(srcH - 1, Math.floor(sy)));
    const y1 = Math.max(0, Math.min(srcH - 1, y0 + 1));
    const fy = Math.max(0, sy - y0);
    for (let x = 0; x < scaledW; x++) {
      const sx = (x + 0.5) / scale - 0.5;
      const x0 = Math.max(0, Math.min(srcW - 1, Math.floor(sx)));
      const x1 = Math.max(0, Math.min(srcW - 1, x0 + 1));
      const fx = Math.max(0, sx - x0);
      const i00 = (y0 * srcW + x0) * 4;
      const i10 = (y0 * srcW + x1) * 4;
      const i01 = (y1 * srcW + x0) * 4;
      const i11 = (y1 * srcW + x1) * 4;
      const r = (rgba[i00] * (1 - fx) + rgba[i10] * fx) * (1 - fy) + (rgba[i01] * (1 - fx) + rgba[i11] * fx) * fy;
      const g = (rgba[i00 + 1] * (1 - fx) + rgba[i10 + 1] * fx) * (1 - fy) + (rgba[i01 + 1] * (1 - fx) + rgba[i11 + 1] * fx) * fy;
      const b = (rgba[i00 + 2] * (1 - fx) + rgba[i10 + 2] * fx) * (1 - fy) + (rgba[i01 + 2] * (1 - fx) + rgba[i11 + 2] * fx) * fy;
      const pos = y * padW + x;
      tensor[pos] = (b / 255 - 0.5) / 0.5;
      tensor[planeSize + pos] = (g / 255 - 0.5) / 0.5;
      tensor[2 * planeSize + pos] = (r / 255 - 0.5) / 0.5;
    }
  }
  return { data: tensor, dims: [1, 3, targetH, padW] };
}

function decodeCtc(logits, dims) {
  const [, timeSteps, numClasses] = dims;
  let prevIdx = 0, text = '', probSum = 0, charCount = 0;
  for (let t = 0; t < timeSteps; t++) {
    const off = t * numClasses;
    let bestIdx = 0, bestVal = logits[off];
    for (let c = 1; c < numClasses; c++) {
      if (logits[off + c] > bestVal) { bestVal = logits[off + c]; bestIdx = c; }
    }
    let bestProb = bestVal;
    if (bestVal > 1.0001 || bestVal < 0) {
      let sumExp = 0;
      for (let c = 0; c < numClasses; c++) sumExp += Math.exp(logits[off + c] - bestVal);
      bestProb = 1 / sumExp;
    }
    if (bestIdx !== 0 && bestIdx !== prevIdx) {
      text += bestIdx <= dict.length ? dict[bestIdx - 1] : ' ';
      probSum += bestProb;
      charCount++;
    }
    prevIdx = bestIdx;
  }
  return { text: text.trim(), confidence: charCount > 0 ? probSum / charCount : 0 };
}

self.onmessage = async (e) => {
  try {
    const msg = e.data;
    if (msg.type === 'init') {
      const t0 = performance.now();
      ort.env.wasm.numThreads = 1;
      ort.env.wasm.proxy = false;
      ort.env.wasm.wasmPaths = '/node_modules/onnxruntime-web/dist/';
      const [dictTxt, modelBuf] = await Promise.all([
        fetch('/models/en_dict.txt').then((r) => r.text()),
        fetch('/models/en_PP-OCRv4_rec_infer.onnx').then((r) => r.arrayBuffer()),
      ]);
      dict = dictTxt.replace(/\\r/g, '').split('\\n');
      if (dict[dict.length - 1] === '') dict.pop();
      session = await ort.InferenceSession.create(new Uint8Array(modelBuf), {
        executionProviders: ['wasm'],
      });
      inputName = session.inputNames[0];
      outputName = session.outputNames[0];
      self.postMessage({ initMs: performance.now() - t0 });
    } else if (msg.type === 'scan') {
      const t0 = performance.now();
      const warped = warpPerspectiveRGBA(msg.rgba, msg.width, msg.height, msg.corners, msg.gridCols);
      let cells = 0, correct = 0;
      for (let r = 0; r < 3; r++) {
        for (let c = 0; c < msg.gridCols; c++) {
          const cell = extractCell(warped.data, warped.width, warped.height, r, c, msg.gridCols, 0.10);
          const variants = prepareCellVariants(cell.data, cell.width, cell.height, 'naive');
          let got = null;
          for (const v of variants) {
            const { data, dims } = resizeToHeightBgrFloat(v.data, v.width, v.height);
            const inp = new ort.Tensor('float32', data, dims);
            const outMap = await session.run({ [inputName]: inp });
            const out = outMap[outputName];
            const dec = decodeCtc(out.data, out.dims);
            inp.dispose?.();
            out.dispose?.();
            const cand = parseCellCandidate(dec.text, dec.confidence, c, 0.45);
            if (cand.value !== null) { got = cand.value; break; }
          }
          cells++;
          if (got === msg.grid[r][c]) correct++;
        }
      }
      self.postMessage({ cells, correct, scanMs: performance.now() - t0 });
    } else if (msg.type === 'mem') {
      const pm = self.performance?.memory;
      self.postMessage({
        usedJSHeapSize: pm?.usedJSHeapSize ?? null,
        totalJSHeapSize: pm?.totalJSHeapSize ?? null,
      });
    }
  } catch (err) {
    self.postMessage({ error: String(err?.stack || err) });
  }
};
`;

await fs.writeFile(path.join(ROOT, 'scripts/paddle-web-worker.mjs'), PADDLE_WORKER_JS);

const server = http.createServer(async (req, res) => {
  const urlPath = (req.url || '/').split('?')[0];
  if (urlPath === '/' || urlPath === '/bench.html') {
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    res.end(BENCH_HTML);
    return;
  }
  const safePath = path.normalize(urlPath).replace(/^(\.\.(\/|\\|$))+/, '');
  const fullPath = path.join(ROOT, safePath);
  if (!fullPath.startsWith(ROOT)) {
    res.writeHead(403);
    res.end('Forbidden');
    return;
  }
  try {
    const data = await fs.readFile(fullPath);
    const ext = path.extname(fullPath);
    res.writeHead(200, { 'Content-Type': MIME_TYPES[ext] || 'application/octet-stream' });
    res.end(data);
  } catch {
    res.writeHead(404);
    res.end('Not found');
  }
});

await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
const port = server.address().port;
const baseUrl = `http://127.0.0.1:${port}`;

const gt = JSON.parse(await fs.readFile(path.join(ROOT, 'dataset/ground-truth.json'), 'utf-8'));
const sampleCards = gt.cards.filter((c) => ['01a-fortuna', '02-smorfia-12', '05-illustrata-n1'].includes(c.id));

function getRendererRssMap() {
  try {
    const out = execSync(`ps -eo pid,rss,args --no-headers`).toString();
    const map = new Map();
    for (const line of out.trim().split('\n')) {
      if (!line.includes('--type=renderer')) continue;
      const parts = line.trim().split(/\s+/);
      map.set(Number(parts[0]), Number(parts[1]));
    }
    return map;
  } catch {
    return new Map();
  }
}

function sumNewRendererRssMb(baselineMap) {
  const cur = getRendererRssMap();
  let totalKb = 0;
  let rendererCount = 0;
  for (const [pid, kb] of cur.entries()) {
    if (!baselineMap.has(pid)) {
      totalKb += kb;
      rendererCount++;
    }
  }
  return { mb: totalKb / 1024, rendererCount };
}

async function measureEngineIsolated(engine) {
  const preLaunchRenderers = getRendererRssMap();
  const browser = await chromium.launch({
    headless: true,
    args: ['--enable-precise-memory-info'],
  });
  const ctx = await browser.newContext();
  const page = await ctx.newPage();
  const cdp = await ctx.newCDPSession(page);
  await cdp.send('Performance.enable');
  await page.goto(`${baseUrl}/bench.html`, { waitUntil: 'networkidle' });
  await page.waitForTimeout(200);
  const rssBase = sumNewRendererRssMb(preLaunchRenderers);

  let res;
  if (engine === 'paddle') {
    res = await page.evaluate(async (cards) => {
      const worker = new Worker('/scripts/paddle-web-worker.mjs', { type: 'module' });
      const call = (msg, transfer = []) =>
        new Promise((resolve, reject) => {
          const handler = (e) => {
            worker.removeEventListener('message', handler);
            if (e.data.error) reject(new Error(e.data.error));
            else resolve(e.data);
          };
          worker.addEventListener('message', handler);
          worker.postMessage(msg, transfer);
        });
      const initRes = await call({ type: 'init' });
      const cardResults = [];
      for (const card of cards) {
        const resp = await fetch('/dataset/images/' + card.image);
        const bmp = await createImageBitmap(await resp.blob());
        const scale = bmp.width > 1200 ? 1200 / bmp.width : 1;
        const w = Math.round(bmp.width * scale);
        const h = Math.round(bmp.height * scale);
        const cvs = new OffscreenCanvas(w, h);
        cvs.getContext('2d').drawImage(bmp, 0, 0, w, h);
        const imgData = cvs.getContext('2d').getImageData(0, 0, w, h);
        bmp.close();
        const corners = card.corners.map(([x, y]) => [x * scale, y * scale]);
        const bufCopy = imgData.data.slice();
        const scanRes = await call(
          { type: 'scan', rgba: bufCopy, width: w, height: h, corners, gridCols: card.gridCols, grid: card.grid },
          [bufCopy.buffer]
        );
        cardResults.push({ id: card.id, ...scanRes });
      }
      window.__paddleWorker = worker;
      return { initMs: initRes.initMs, cardResults };
    }, sampleCards);
  } else {
    res = await page.evaluate(async (cards) => {
      const TesseractMod = (await import('/node_modules/tesseract.js/dist/tesseract.esm.min.js')).default;
      const { createWorker, PSM } = TesseractMod;
      const { warpPerspectiveRGBA, extractCell, prepareCellVariants } = await import('/lib/preprocess.mjs');
      const { parseCellCandidate } = await import('/lib/postprocess.mjs');

      const t0 = performance.now();
      const worker = await createWorker('eng', 1, {
        workerPath: '/node_modules/tesseract.js/dist/worker.min.js',
        corePath: '/node_modules/tesseract.js-core/tesseract-core-simd-lstm.wasm.js',
        langPath: '/models',
        gzip: true,
        cacheMethod: 'none',
      });
      await worker.setParameters({
        tessedit_char_whitelist: '0123456789',
        tessedit_pageseg_mode: PSM.SINGLE_WORD,
      });
      const initMs = performance.now() - t0;

      const cardResults = [];
      const canvas = new OffscreenCanvas(100, 100);
      const ctx = canvas.getContext('2d');
      for (const card of cards) {
        const resp = await fetch('/dataset/images/' + card.image);
        const bmp = await createImageBitmap(await resp.blob());
        const scale = bmp.width > 1200 ? 1200 / bmp.width : 1;
        const w = Math.round(bmp.width * scale);
        const h = Math.round(bmp.height * scale);
        const cvs = new OffscreenCanvas(w, h);
        cvs.getContext('2d').drawImage(bmp, 0, 0, w, h);
        const imgData = cvs.getContext('2d').getImageData(0, 0, w, h);
        bmp.close();
        const corners = card.corners.map(([x, y]) => [x * scale, y * scale]);

        const s0 = performance.now();
        const warped = warpPerspectiveRGBA(imgData.data, w, h, corners, card.gridCols);
        let cells = 0, correct = 0;
        for (let r = 0; r < 3; r++) {
          for (let c = 0; c < card.gridCols; c++) {
            const cell = extractCell(warped.data, warped.width, warped.height, r, c, card.gridCols, 0.10);
            const variants = prepareCellVariants(cell.data, cell.width, cell.height, 'smart');
            let got = null;
            for (const v of variants) {
              const sc = v.height < 64 ? Math.ceil(64 / v.height) : 1;
              canvas.width = v.width;
              canvas.height = v.height;
              ctx.putImageData(new ImageData(v.data, v.width, v.height), 0, 0);
              let blob;
              if (sc > 1) {
                const up = new OffscreenCanvas(v.width * sc, v.height * sc);
                up.getContext('2d').drawImage(canvas, 0, 0, up.width, up.height);
                blob = await up.convertToBlob({ type: 'image/png' });
              } else {
                blob = await canvas.convertToBlob({ type: 'image/png' });
              }
              const { data } = await worker.recognize(blob);
              const cand = parseCellCandidate(data.text, (data.confidence ?? 0) / 100, c, 0.45);
              if (cand.value !== null) { got = cand.value; break; }
            }
            cells++;
            if (got === card.grid[r][c]) correct++;
          }
        }
        cardResults.push({ id: card.id, cells, correct, scanMs: performance.now() - s0 });
      }
      window.__tessWorker = worker;
      return { initMs, cardResults };
    }, sampleCards);
  }

  const rssPeak = sumNewRendererRssMb(preLaunchRenderers);

  if (engine === 'paddle') {
    await page.evaluate(() => {
      window.__paddleWorker.terminate();
      delete window.__paddleWorker;
    });
  } else {
    await page.evaluate(async () => {
      await window.__tessWorker.terminate();
      delete window.__tessWorker;
    });
  }
  await page.waitForTimeout(500);
  const rssAfterTerminate = sumNewRendererRssMb(preLaunchRenderers);

  await ctx.close();
  await browser.close();

  return {
    ...res,
    rssBaseMb: Number(rssBase.mb.toFixed(1)),
    rssPeakMb: Number(rssPeak.mb.toFixed(1)),
    rssDeltaMb: Number((rssPeak.mb - rssBase.mb).toFixed(1)),
    rssAfterTerminateMb: Number(rssAfterTerminate.mb.toFixed(1)),
    rssFreedByTerminateMb: Number((rssPeak.mb - rssAfterTerminate.mb).toFixed(1)),
  };
}

const summary = {
  paddle: await measureEngineIsolated('paddle'),
  tesseract: await measureEngineIsolated('tesseract'),
};

server.close();

await fs.writeFile(path.join(ROOT, 'debug/browser-benchmark-results.json'), JSON.stringify(summary, null, 2));
console.log(JSON.stringify(summary, null, 2));
