/**
 * Pure-JS image preprocessing for 3x9 Tombola card grid rectification and cell extraction.
 * Operates exclusively on ImageData-compatible Uint8ClampedArray RGBA buffers so it can
 * run unmodified inside a browser Web Worker in Milestone 2.
 */

export function downscaleIfNeeded(rgba, width, height, maxWidth = 1200) {
  if (width <= maxWidth) {
    return { data: rgba, width, height };
  }
  const scale = maxWidth / width;
  const dstW = maxWidth;
  const dstH = Math.max(1, Math.round(height * scale));
  const out = new Uint8ClampedArray(dstW * dstH * 4);

  for (let y = 0; y < dstH; y++) {
    const sy = (y + 0.5) / scale - 0.5;
    const y0 = Math.max(0, Math.min(height - 1, Math.floor(sy)));
    const y1 = Math.max(0, Math.min(height - 1, y0 + 1));
    const fy = Math.max(0, sy - y0);

    for (let x = 0; x < dstW; x++) {
      const sx = (x + 0.5) / scale - 0.5;
      const x0 = Math.max(0, Math.min(width - 1, Math.floor(sx)));
      const x1 = Math.max(0, Math.min(width - 1, x0 + 1));
      const fx = Math.max(0, sx - x0);

      const i00 = (y0 * width + x0) * 4;
      const i10 = (y0 * width + x1) * 4;
      const i01 = (y1 * width + x0) * 4;
      const i11 = (y1 * width + x1) * 4;
      const dstIdx = (y * dstW + x) * 4;

      for (let c = 0; c < 3; c++) {
        const top = rgba[i00 + c] * (1 - fx) + rgba[i10 + c] * fx;
        const bot = rgba[i01 + c] * (1 - fx) + rgba[i11 + c] * fx;
        out[dstIdx + c] = Math.round(top * (1 - fy) + bot * fy);
      }
      out[dstIdx + 3] = 255;
    }
  }
  return { data: out, width: dstW, height: dstH };
}

/**
 * Solves 8x8 linear system for homography mapping dst (x, y) -> src (u, v).
 * corners = [TL, TR, BR, BL] in source coordinates.
 */
export function computeHomography(srcCorners, dstW, dstH) {
  const dstCorners = [
    [0, 0],
    [dstW, 0],
    [dstW, dstH],
    [0, dstH],
  ];

  const A = [];
  const b = [];
  for (let i = 0; i < 4; i++) {
    const [u, v] = srcCorners[i];
    const [x, y] = dstCorners[i];
    A.push([x, y, 1, 0, 0, 0, -u * x, -u * y]);
    b.push(u);
    A.push([0, 0, 0, x, y, 1, -v * x, -v * y]);
    b.push(v);
  }

  const n = 8;
  const aug = A.map((row, i) => [...row, b[i]]);
  for (let col = 0; col < n; col++) {
    let piv = col;
    for (let r = col + 1; r < n; r++) {
      if (Math.abs(aug[r][col]) > Math.abs(aug[piv][col])) piv = r;
    }
    [aug[col], aug[piv]] = [aug[piv], aug[col]];
    const div = aug[col][col] || 1e-12;
    for (let j = col; j <= n; j++) aug[col][j] /= div;
    for (let r = 0; r < n; r++) {
      if (r !== col && aug[r][col] !== 0) {
        const factor = aug[r][col];
        for (let j = col; j <= n; j++) {
          aug[r][j] -= factor * aug[col][j];
        }
      }
    }
  }

  return aug.map((row) => row[n]); // [h0..h7], h8 = 1
}

export function warpPerspectiveRGBA(srcRgba, srcW, srcH, corners, gridCols = 9) {
  const [tl, tr, br, bl] = corners;
  const topW = Math.hypot(tr[0] - tl[0], tr[1] - tl[1]);
  const botW = Math.hypot(br[0] - bl[0], br[1] - bl[1]);
  const leftH = Math.hypot(bl[0] - tl[0], bl[1] - tl[1]);
  const rightH = Math.hypot(br[0] - tr[0], br[1] - tr[1]);
  const avgW = Math.max(1, 0.5 * (topW + botW));
  const avgH = Math.max(1, 0.5 * (leftH + rightH));

  const dstW = gridCols * 100;
  const dstH = Math.max(240, Math.min(540, Math.round(dstW * (avgH / avgW))));
  const h = computeHomography(corners, dstW, dstH);

  const out = new Uint8ClampedArray(dstW * dstH * 4);
  for (let y = 0; y < dstH; y++) {
    for (let x = 0; x < dstW; x++) {
      const denom = h[6] * x + h[7] * y + 1;
      const u = (h[0] * x + h[1] * y + h[2]) / denom;
      const v = (h[3] * x + h[4] * y + h[5]) / denom;

      const x0 = Math.max(0, Math.min(srcW - 1, Math.floor(u)));
      const y0 = Math.max(0, Math.min(srcH - 1, Math.floor(v)));
      const x1 = Math.max(0, Math.min(srcW - 1, x0 + 1));
      const y1 = Math.max(0, Math.min(srcH - 1, y0 + 1));
      const fx = Math.max(0, Math.min(1, u - x0));
      const fy = Math.max(0, Math.min(1, v - y0));

      const i00 = (y0 * srcW + x0) * 4;
      const i10 = (y0 * srcW + x1) * 4;
      const i01 = (y1 * srcW + x0) * 4;
      const i11 = (y1 * srcW + x1) * 4;
      const dstIdx = (y * dstW + x) * 4;

      for (let c = 0; c < 3; c++) {
        const top = srcRgba[i00 + c] * (1 - fx) + srcRgba[i10 + c] * fx;
        const bot = srcRgba[i01 + c] * (1 - fx) + srcRgba[i11 + c] * fx;
        out[dstIdx + c] = Math.round(top * (1 - fy) + bot * fy);
      }
      out[dstIdx + 3] = 255;
    }
  }

  return { data: out, width: dstW, height: dstH };
}

export function extractCell(warpedRgba, warpedW, warpedH, row, col, gridCols = 9, inset = 0.10) {
  const cellW = warpedW / gridCols;
  const cellH = warpedH / 3;

  const rx0 = col * cellW;
  const ry0 = row * cellH;
  const rx1 = (col + 1) * cellW;
  const ry1 = (row + 1) * cellH;

  const mx = cellW * inset;
  const my = cellH * inset;

  const x0 = Math.max(0, Math.round(rx0 + mx));
  const y0 = Math.max(0, Math.round(ry0 + my));
  const x1 = Math.min(warpedW, Math.round(rx1 - mx));
  const y1 = Math.min(warpedH, Math.round(ry1 - my));

  const w = Math.max(1, x1 - x0);
  const h = Math.max(1, y1 - y0);
  const out = new Uint8ClampedArray(w * h * 4);

  for (let y = 0; y < h; y++) {
    const srcOff = ((y0 + y) * warpedW + x0) * 4;
    const dstOff = y * w * 4;
    out.set(warpedRgba.subarray(srcOff, srcOff + w * 4), dstOff);
  }
  return { data: out, width: w, height: h };
}

function cropSubRgba(rgba, width, height, x0, y0, x1, y1) {
  const cx0 = Math.max(0, Math.min(width - 1, Math.floor(x0)));
  const cy0 = Math.max(0, Math.min(height - 1, Math.floor(y0)));
  const cx1 = Math.max(cx0 + 1, Math.min(width, Math.ceil(x1)));
  const cy1 = Math.max(cy0 + 1, Math.min(height, Math.ceil(y1)));
  const w = cx1 - cx0;
  const h = cy1 - cy0;
  const out = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) {
    const s = ((cy0 + y) * width + cx0) * 4;
    out.set(rgba.subarray(s, s + w * 4), y * w * 4);
  }
  return { data: out, width: w, height: h };
}

function computeOtsuThreshold(gray) {
  const hist = new Int32Array(256);
  for (let i = 0; i < gray.length; i++) hist[gray[i]]++;
  const total = gray.length;
  let sumAll = 0;
  for (let i = 0; i < 256; i++) sumAll += i * hist[i];

  let sumB = 0;
  let wB = 0;
  let maxVar = -1;
  let bestT = 128;

  for (let t = 0; t < 256; t++) {
    wB += hist[t];
    if (wB === 0) continue;
    const wF = total - wB;
    if (wF === 0) break;
    sumB += t * hist[t];
    const mB = sumB / wB;
    const mF = (sumAll - sumB) / wF;
    const between = wB * wF * (mB - mF) * (mB - mF);
    if (between > maxVar) {
      maxVar = between;
      bestT = t;
    }
  }
  return bestT;
}

function percentileFromHist(hist, total, p) {
  const target = Math.floor(total * p);
  let acc = 0;
  for (let i = 0; i < 256; i++) {
    acc += hist[i];
    if (acc >= target) return i;
  }
  return 255;
}

/**
 * Shaves thin border-line remnants along the outer 3px of a binary mask without deleting
 * digits that happen to touch the border.
 */
function shaveThinEdgeLines(mask, w, h) {
  const out = new Uint8Array(mask);
  // Top and bottom 3 rows: erase pixel at (x, y) if edge thickness <= 4px
  for (let x = 0; x < w; x++) {
    if (out[x]) {
      let run = 0;
      while (run < Math.min(6, h) && out[run * w + x]) run++;
      if (run <= 4) {
        for (let r = 0; r < run; r++) out[r * w + x] = 0;
      }
    }
    if (out[(h - 1) * w + x]) {
      let run = 0;
      while (run < Math.min(6, h) && out[(h - 1 - run) * w + x]) run++;
      if (run <= 4) {
        for (let r = 0; r < run; r++) out[(h - 1 - r) * w + x] = 0;
      }
    }
  }
  // Left and right 3 cols
  for (let y = 0; y < h; y++) {
    if (out[y * w]) {
      let run = 0;
      while (run < Math.min(6, w) && out[y * w + run]) run++;
      if (run <= 4) {
        for (let c = 0; c < run; c++) out[y * w + c] = 0;
      }
    }
    if (out[y * w + (w - 1)]) {
      let run = 0;
      while (run < Math.min(6, w) && out[y * w + (w - 1 - run)]) run++;
      if (run <= 4) {
        for (let c = 0; c < run; c++) out[y * w + (w - 1 - c)] = 0;
      }
    }
  }
  return out;
}

function findConnectedComponents(mask, w, h) {
  const visited = new Uint8Array(w * h);
  const comps = [];
  const queue = new Int32Array(w * h);

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const start = y * w + x;
      if (!mask[start] || visited[start]) continue;

      let head = 0;
      let tail = 0;
      queue[tail++] = start;
      visited[start] = 1;

      let minX = x, maxX = x, minY = y, maxY = y, area = 0;
      while (head < tail) {
        const idx = queue[head++];
        const cx = idx % w;
        const cy = (idx - cx) / w;
        area++;
        if (cx < minX) minX = cx;
        if (cx > maxX) maxX = cx;
        if (cy < minY) minY = cy;
        if (cy > maxY) maxY = cy;

        // 4-connected neighbors
        if (cx > 0 && mask[idx - 1] && !visited[idx - 1]) {
          visited[idx - 1] = 1;
          queue[tail++] = idx - 1;
        }
        if (cx + 1 < w && mask[idx + 1] && !visited[idx + 1]) {
          visited[idx + 1] = 1;
          queue[tail++] = idx + 1;
        }
        if (cy > 0 && mask[idx - w] && !visited[idx - w]) {
          visited[idx - w] = 1;
          queue[tail++] = idx - w;
        }
        if (cy + 1 < h && mask[idx + w] && !visited[idx + w]) {
          visited[idx + w] = 1;
          queue[tail++] = idx + w;
        }
      }

      comps.push({
        minX,
        minY,
        maxX,
        maxY,
        w: maxX - minX + 1,
        h: maxY - minY + 1,
        area,
      });
    }
  }
  return comps;
}

/**
 * Normalizes a sub-crop into a high-contrast dark-on-white RGBA image padded with clean white border.
 * Filters out tiny speckles/corner codes and full-span border lines.
 */
function cleanAndPadCrop(rgba, w, h, fullCellH, { pad = 12, minRelHeight = 0.25 } = {}) {
  const n = w * h;
  const gray = new Uint8Array(n);
  const hist = new Int32Array(256);

  for (let i = 0; i < n; i++) {
    const r = rgba[i * 4];
    const g = rgba[i * 4 + 1];
    const b = rgba[i * 4 + 2];
    const lum = Math.round(0.299 * r + 0.587 * g + 0.114 * b);
    gray[i] = lum;
    hist[lum]++;
  }

  const p05 = percentileFromHist(hist, n, 0.05);
  const p90 = percentileFromHist(hist, n, 0.90);
  const contrast = p90 - p05;

  // Nearly blank/uniform paper cell -> return empty signal
  if (contrast < 28) {
    return { empty: true, data: rgba, width: w, height: h };
  }

  const otsu = computeOtsuThreshold(gray);
  const thresh = Math.max(p05 + 15, Math.min(p90 - 20, otsu));

  const rawMask = new Uint8Array(n);
  for (let i = 0; i < n; i++) {
    rawMask[i] = gray[i] < thresh ? 1 : 0;
  }

  const shaved = shaveThinEdgeLines(rawMask, w, h);
  const comps = findConnectedComponents(shaved, w, h);

  // Filter digit-like components relative to original cell height
  const validComps = comps.filter((c) => {
    if (c.area < 14) return false;
    // Reject tiny codes like G 185 / M 213 or Smorfia captions
    if (c.h < fullCellH * minRelHeight) return false;
    // Reject horizontal border lines
    if (c.w > w * 0.85 && c.h < h * 0.15) return false;
    // Reject vertical border lines
    if (c.h > h * 0.85 && c.w < w * 0.12) return false;
    return true;
  });

  if (validComps.length === 0) {
    return { empty: true, data: rgba, width: w, height: h };
  }

  // Keep components that belong to the primary digit cluster (discard stray lower captions/blobs)
  // Find max component height and keep components within reasonable vertical/height scale
  const maxH = Math.max(...validComps.map((c) => c.h));
  const kept = validComps.filter((c) => c.h >= maxH * 0.55);

  let bx0 = w, by0 = h, bx1 = 0, by1 = 0;
  for (const c of kept) {
    if (c.minX < bx0) bx0 = c.minX;
    if (c.minY < by0) by0 = c.minY;
    if (c.maxX > bx1) bx1 = c.maxX;
    if (c.maxY > by1) by1 = c.maxY;
  }

  // Build cleaned grayscale RGBA on pure white background with padding
  const cw = bx1 - bx0 + 1;
  const ch = by1 - by0 + 1;
  const outW = cw + pad * 2;
  const outH = ch + pad * 2;
  const out = new Uint8ClampedArray(outW * outH * 4);
  out.fill(255);

  const softWhite = Math.min(255, Math.max(thresh + 24, p90 - 8));
  const blackPt = Math.max(0, p05);
  const denom = Math.max(1, softWhite - blackPt);

  // Also build a mask of kept component bounding areas so rejected dust/captions are erased to white
  const keepMask = new Uint8Array(n);
  for (const c of kept) {
    for (let yy = c.minY; yy <= c.maxY; yy++) {
      for (let xx = c.minX; xx <= c.maxX; xx++) {
        if (shaved[yy * w + xx]) keepMask[yy * w + xx] = 1;
      }
    }
  }

  for (let y = 0; y < ch; y++) {
    for (let x = 0; x < cw; x++) {
      const sx = bx0 + x;
      const sy = by0 + y;
      const srcIdx = sy * w + sx;
      // Only preserve ink inside kept components (or 1px anti-aliased fringe next to kept mask)
      const nearKept =
        keepMask[srcIdx] ||
        (sx > 0 && keepMask[srcIdx - 1]) ||
        (sx + 1 < w && keepMask[srcIdx + 1]) ||
        (sy > 0 && keepMask[srcIdx - w]) ||
        (sy + 1 < h && keepMask[srcIdx + w]);

      let val = 255;
      if (nearKept) {
        const g = gray[srcIdx];
        if (g < softWhite) {
          val = Math.max(0, Math.min(255, Math.round(((g - blackPt) / denom) * 235)));
        }
      }
      const dstIdx = ((y + pad) * outW + (x + pad)) * 4;
      out[dstIdx] = val;
      out[dstIdx + 1] = val;
      out[dstIdx + 2] = val;
      out[dstIdx + 3] = 255;
    }
  }

  return { empty: false, data: out, width: outW, height: outH };
}

/**
 * Produces candidate crops for a single extracted cell:
 * - mode 'naive': raw 10% inset crop only
 * - mode 'smart': cleaned/padded full cell + upper-band (55%) + upper-left (58%x58%) variants
 */
export function prepareCellVariants(cellRgba, cellW, cellH, mode = 'smart') {
  if (mode === 'naive') {
    return [{ name: 'naive', data: cellRgba, width: cellW, height: cellH }];
  }

  const variants = [];

  const fullClean = cleanAndPadCrop(cellRgba, cellW, cellH, cellH, { minRelHeight: 0.27 });
  if (!fullClean.empty) {
    variants.push({ name: 'clean-full', data: fullClean.data, width: fullClean.width, height: fullClean.height });
  }

  // Smorfia / tall-cell upper 55% band (number above caption text)
  const upperCrop = cropSubRgba(cellRgba, cellW, cellH, 0, 0, cellW, cellH * 0.55);
  const upperClean = cleanAndPadCrop(upperCrop.data, upperCrop.width, upperCrop.height, cellH, {
    minRelHeight: 0.22,
  });
  if (!upperClean.empty) {
    variants.push({
      name: 'upper-band',
      data: upperClean.data,
      width: upperClean.width,
      height: upperClean.height,
    });
  }

  // Smorfia single-digit beside illustration (e.g. "6" in upper-left)
  const ulCrop = cropSubRgba(cellRgba, cellW, cellH, 0, 0, cellW * 0.58, cellH * 0.58);
  const ulClean = cleanAndPadCrop(ulCrop.data, ulCrop.width, ulCrop.height, cellH, {
    minRelHeight: 0.22,
  });
  if (!ulClean.empty) {
    variants.push({
      name: 'upper-left',
      data: ulClean.data,
      width: ulClean.width,
      height: ulClean.height,
    });
  }

  return variants;
}
