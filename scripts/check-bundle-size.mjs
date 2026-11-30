import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { gzipSync } from 'node:zlib';

const DIST_DIR = join(process.cwd(), 'dist');
const BUDGET_BYTES = 200 * 1024; // 200 KB gzipped

function collectCoreFiles(dir) {
  const results = [];
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    const st = statSync(full);
    if (st.isDirectory()) {
      results.push(...collectCoreFiles(full));
    } else if (
      full === join(DIST_DIR, 'index.html') ||
      (full.startsWith(join(DIST_DIR, 'assets')) && /\.(js|css)$/.test(entry))
    ) {
      results.push(full);
    }
  }
  return results;
}

const files = collectCoreFiles(DIST_DIR);
let totalGzipBytes = 0;

console.log('Core app shell gzipped bundle breakdown:');
for (const file of files.sort()) {
  const raw = readFileSync(file);
  const gz = gzipSync(raw, { level: 9 }).length;
  totalGzipBytes += gz;
  console.log(`  - ${relative(DIST_DIR, file)}: ${(gz / 1024).toFixed(2)} KB gz (${(raw.length / 1024).toFixed(2)} KB raw)`);
}

const totalKb = (totalGzipBytes / 1024).toFixed(2);
console.log(`Total core shell: ${totalKb} KB gzipped (budget: 200.00 KB gzipped)`);

if (totalGzipBytes > BUDGET_BYTES) {
  console.error(`ERROR: Core app shell (${totalKb} KB gz) exceeds 200 KB gzipped budget!`);
  process.exit(1);
}
