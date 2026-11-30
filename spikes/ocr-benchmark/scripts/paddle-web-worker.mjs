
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
      dict = dictTxt.replace(/\r/g, '').split('\n');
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
