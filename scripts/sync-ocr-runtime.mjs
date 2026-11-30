import { copyFileSync, existsSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';

const ROOT = process.cwd();
const SRC_DIR = join(ROOT, 'node_modules', 'onnxruntime-web', 'dist');
const DST_DIR = join(ROOT, 'public', 'ocr');

const RUNTIME_FILES = [
  'ort.wasm.min.mjs',
  'ort-wasm-simd-threaded.mjs',
  'ort-wasm-simd-threaded.wasm',
];

mkdirSync(DST_DIR, { recursive: true });

for (const file of RUNTIME_FILES) {
  const src = join(SRC_DIR, file);
  const dst = join(DST_DIR, file);
  if (!existsSync(src)) {
    console.error(`Missing onnxruntime-web runtime file: ${src}`);
    process.exit(1);
  }
  copyFileSync(src, dst);
}

console.log(`Synced ${RUNTIME_FILES.length} ONNX Runtime WASM files to public/ocr/`);
