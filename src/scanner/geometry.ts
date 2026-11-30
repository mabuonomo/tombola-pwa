import type { QuadCorners } from './types.ts';

export interface RgbaImage {
  data: Uint8ClampedArray;
  width: number;
  height: number;
}

export const DEFAULT_QUAD_CORNERS: QuadCorners = [
  { x: 0.06, y: 0.06 },
  { x: 0.94, y: 0.06 },
  { x: 0.94, y: 0.94 },
  { x: 0.06, y: 0.94 },
];

export function normalizedCornersToPixels(
  corners: QuadCorners,
  width: number,
  height: number,
): [number, number][] {
  return corners.map((pt) => [
    Math.max(0, Math.min(width - 1, pt.x * width)),
    Math.max(0, Math.min(height - 1, pt.y * height)),
  ]);
}

/**
 * Solves 8x8 linear system for homography mapping dst (x, y) -> src (u, v).
 * `srcCorners` = [TL, TR, BR, BL] in source coordinates.
 */
export function computeHomography(
  srcCorners: readonly [number, number][],
  dstW: number,
  dstH: number,
): number[] {
  const dstCorners: [number, number][] = [
    [0, 0],
    [dstW, 0],
    [dstW, dstH],
    [0, dstH],
  ];

  const A: number[][] = [];
  const b: number[] = [];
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

  return aug.map((row) => row[n]);
}

export function warpPerspectiveRGBA(
  srcRgba: Uint8ClampedArray,
  srcW: number,
  srcH: number,
  srcCorners: readonly [number, number][],
  gridCols = 9,
): RgbaImage {
  const [tl, tr, br, bl] = srcCorners;
  const topW = Math.hypot(tr[0] - tl[0], tr[1] - tl[1]);
  const botW = Math.hypot(br[0] - bl[0], br[1] - bl[1]);
  const leftH = Math.hypot(bl[0] - tl[0], bl[1] - tl[1]);
  const rightH = Math.hypot(br[0] - tr[0], br[1] - tr[1]);
  const avgW = Math.max(1, 0.5 * (topW + botW));
  const avgH = Math.max(1, 0.5 * (leftH + rightH));

  const dstW = gridCols * 100;
  const dstH = Math.max(240, Math.min(540, Math.round(dstW * (avgH / avgW))));
  const h = computeHomography(srcCorners, dstW, dstH);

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

export function extractCell(
  warpedRgba: Uint8ClampedArray,
  warpedW: number,
  warpedH: number,
  row: number,
  col: number,
  gridCols = 9,
  inset = 0.1,
): RgbaImage {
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

export function cropSubRgba(
  rgba: Uint8ClampedArray,
  width: number,
  height: number,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
): RgbaImage {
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

/** Quick luminance contrast check to skip geometric fallback crops on blank paper cells. */
export function hasMeaningfulContrast(rgba: Uint8ClampedArray, minDelta = 35): boolean {
  const hist = new Int32Array(256);
  const n = rgba.length / 4;
  if (n <= 0) return false;
  for (let i = 0; i < n; i++) {
    const lum = Math.round(0.299 * rgba[i * 4] + 0.587 * rgba[i * 4 + 1] + 0.114 * rgba[i * 4 + 2]);
    hist[lum]++;
  }
  let p05 = 0;
  let p90 = 255;
  let acc = 0;
  const t05 = Math.floor(n * 0.05);
  const t90 = Math.floor(n * 0.9);
  for (let i = 0; i < 256; i++) {
    acc += hist[i];
    if (acc >= t05) {
      p05 = i;
      break;
    }
  }
  acc = 0;
  for (let i = 0; i < 256; i++) {
    acc += hist[i];
    if (acc >= t90) {
      p90 = i;
      break;
    }
  }
  return p90 - p05 >= minDelta;
}
