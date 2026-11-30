import path from 'node:path';
import sharp from 'sharp';
import { createWorker, PSM } from 'tesseract.js';

export async function createTesseractAdapter(
  modelsDir,
  { whitelist = '0123456789', psm = PSM.SINGLE_WORD } = {}
) {
  const t0 = performance.now();
  const worker = await createWorker('eng', 1, {
    langPath: modelsDir,
    gzip: true,
    cacheMethod: 'none',
    logger: () => {},
  });

  const params = {
    tessedit_pageseg_mode: psm,
  };
  if (whitelist !== null) {
    params.tessedit_char_whitelist = whitelist;
  }
  await worker.setParameters(params);

  const initMs = performance.now() - t0;

  return {
    name: `tesseract(${whitelist ? 'wl' : 'open'},psm=${psm})`,
    initMs,
    async recognize(rgba, width, height) {
      // Upscale small crops slightly (min height ~64px) and encode fast uncompressed PNG for Tesseract
      let pipe = sharp(rgba, { raw: { width, height, channels: 4 } });
      if (height < 64) {
        const scale = Math.ceil(64 / height);
        pipe = pipe.resize(width * scale, height * scale, { kernel: 'cubic' });
      }
      const pngBuf = await pipe.png({ compressionLevel: 1 }).toBuffer();
      const { data } = await worker.recognize(pngBuf);
      return {
        text: (data.text ?? '').trim(),
        confidence: typeof data.confidence === 'number' ? data.confidence / 100 : 0,
      };
    },
    async dispose() {
      await worker.terminate();
    },
  };
}
