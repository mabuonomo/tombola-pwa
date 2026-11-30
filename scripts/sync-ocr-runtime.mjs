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

let copied = 0;
let reused = 0;

for (const file of RUNTIME_FILES) {
  const src = join(SRC_DIR, file);
  const dst = join(DST_DIR, file);
  if (existsSync(src)) {
    copyFileSync(src, dst);
    copied++;
  } else if (existsSync(dst)) {
    reused++;
  } else {
    console.error(
      `Missing onnxruntime-web runtime file: ${src}\nRun 'npm ci' or 'docker compose up --build -V' to populate node_modules.`,
    );
    process.exit(1);
  }
}

if (reused > 0) {
  console.warn(
    `Warning: node_modules/onnxruntime-web not found; reused ${reused} existing runtime file(s) in public/ocr/. Run 'npm ci' or 'docker compose up --build -V' to refresh.`,
  );
}
if (copied > 0) {
  console.log(`Synced ${copied} ONNX Runtime WASM files to public/ocr/`);
}
