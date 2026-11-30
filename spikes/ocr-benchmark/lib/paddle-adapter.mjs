import fs from 'node:fs/promises';
import path from 'node:path';
import * as ort from 'onnxruntime-web';

const TARGET_H = 48;

function resizeToHeightBgrFloat(rgba, srcW, srcH, targetH = TARGET_H) {
  const scale = targetH / srcH;
  const scaledW = Math.max(1, Math.round(srcW * scale));
  // Pad width to at least 48 and multiple of 4 (or clean white right-padding)
  const padW = Math.max(scaledW + 16, 64);
  const tensor = new Float32Array(3 * targetH * padW);
  // Fill with white normalized value (255/255 - 0.5)/0.5 = +1.0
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

      const r = (rgba[i00] * (1 - fx) + rgba[i10] * fx) * (1 - fy) +
                (rgba[i01] * (1 - fx) + rgba[i11] * fx) * fy;
      const g = (rgba[i00 + 1] * (1 - fx) + rgba[i10 + 1] * fx) * (1 - fy) +
                (rgba[i01 + 1] * (1 - fx) + rgba[i11 + 1] * fx) * fy;
      const b = (rgba[i00 + 2] * (1 - fx) + rgba[i10 + 2] * fx) * (1 - fy) +
                (rgba[i01 + 2] * (1 - fx) + rgba[i11 + 2] * fx) * fy;

      const pos = y * padW + x;
      // PaddleOCR rec models expect BGR normalized to [-1, 1]
      tensor[pos] = (b / 255 - 0.5) / 0.5;
      tensor[planeSize + pos] = (g / 255 - 0.5) / 0.5;
      tensor[2 * planeSize + pos] = (r / 255 - 0.5) / 0.5;
    }
  }

  return { data: tensor, dims: [1, 3, targetH, padW] };
}

function decodeCtc(logits, dims, dict) {
  // dims: [batch=1, T, numClasses]
  const [, timeSteps, numClasses] = dims;
  let prevIdx = 0;
  let text = '';
  let probSum = 0;
  let charCount = 0;

  for (let t = 0; t < timeSteps; t++) {
    const offset = t * numClasses;
    let bestIdx = 0;
    let bestVal = logits[offset];
    for (let c = 1; c < numClasses; c++) {
      if (logits[offset + c] > bestVal) {
        bestVal = logits[offset + c];
        bestIdx = c;
      }
    }

    // Determine whether logits are already softmax probabilities or raw logits
    // If bestVal <= 1.0 and min >= 0, treat as prob; otherwise softmax row
    let bestProb = bestVal;
    if (bestVal > 1.0001 || bestVal < 0) {
      let sumExp = 0;
      for (let c = 0; c < numClasses; c++) {
        sumExp += Math.exp(logits[offset + c] - bestVal);
      }
      bestProb = 1 / sumExp;
    }

    if (bestIdx !== 0 && bestIdx !== prevIdx) {
      // Index 0 = CTC blank; 1..dict.length = dict[idx-1]; dict.length+1 = ' '
      const ch = bestIdx <= dict.length ? dict[bestIdx - 1] : ' ';
      text += ch;
      probSum += bestProb;
      charCount++;
    }
    prevIdx = bestIdx;
  }

  return {
    text: text.trim(),
    confidence: charCount > 0 ? probSum / charCount : 0,
  };
}

export async function createPaddleAdapter(modelsDir, wasmDir) {
  const t0 = performance.now();
  ort.env.wasm.numThreads = 1;
  ort.env.wasm.proxy = false;
  if (wasmDir) {
    ort.env.wasm.wasmPaths = wasmDir.endsWith('/') ? wasmDir : wasmDir + '/';
  }

  const dictRaw = await fs.readFile(path.join(modelsDir, 'en_dict.txt'), 'utf-8');
  const dict = dictRaw.replace(/\r/g, '').split('\n');
  if (dict[dict.length - 1] === '') dict.pop();

  const modelBytes = await fs.readFile(path.join(modelsDir, 'en_PP-OCRv4_rec_infer.onnx'));
  const session = await ort.InferenceSession.create(modelBytes, {
    executionProviders: ['wasm'],
  });

  const inputName = session.inputNames[0];
  const outputName = session.outputNames[0];
  const initMs = performance.now() - t0;

  let checkedDims = false;

  return {
    name: 'paddle-ppocrv4',
    initMs,
    async recognize(rgba, width, height) {
      const { data, dims } = resizeToHeightBgrFloat(rgba, width, height);
      const inputTensor = new ort.Tensor('float32', data, dims);
      const outputs = await session.run({ [inputName]: inputTensor });
      const out = outputs[outputName];

      if (!checkedDims) {
        checkedDims = true;
        const numClasses = out.dims[2];
        // PaddleOCR en_dict has 95 lines + blank (index 0) + space (last index) = 97 classes
        if (numClasses !== dict.length + 2 && numClasses !== dict.length + 1) {
          throw new Error(
            `Output class count ${numClasses} does not match dict length ${dict.length} (+1/+2)`
          );
        }
      }

      const decoded = decodeCtc(out.data, out.dims, dict);
      inputTensor.dispose?.();
      out.dispose?.();
      return decoded;
    },
    async dispose() {
      await session.release();
    },
  };
}
