import { describe, expect, it } from 'vitest';
import {
  computeHomography,
  cropSubRgba,
  DEFAULT_QUAD_CORNERS,
  extractCell,
  hasMeaningfulContrast,
  normalizedCornersToPixels,
  warpPerspectiveRGBA,
} from './geometry.ts';

describe('scanner/geometry', () => {
  it('computes identity-like homography for axis-aligned rectangle', () => {
    const h = computeHomography(
      [
        [0, 0],
        [900, 0],
        [900, 300],
        [0, 300],
      ],
      900,
      300,
    );
    expect(h[0]).toBeCloseTo(1, 5);
    expect(h[4]).toBeCloseTo(1, 5);
    expect(h[2]).toBeCloseTo(0, 5);
    expect(h[5]).toBeCloseTo(0, 5);
  });

  it('warps perspective quad and extracts 3x9 cell with expected dimensions', () => {
    const srcW = 200;
    const srcH = 100;
    const src = new Uint8ClampedArray(srcW * srcH * 4).fill(240);
    // Paint a dark square inside cell (row=1, col=4) roughly at center
    for (let y = 40; y < 60; y++) {
      for (let x = 90; x < 110; x++) {
        const idx = (y * srcW + x) * 4;
        src[idx] = 20;
        src[idx + 1] = 20;
        src[idx + 2] = 20;
        src[idx + 3] = 255;
      }
    }

    const warped = warpPerspectiveRGBA(
      src,
      srcW,
      srcH,
      [
        [0, 0],
        [srcW - 1, 0],
        [srcW - 1, srcH - 1],
        [0, srcH - 1],
      ],
      9,
    );

    expect(warped.width).toBe(900);
    expect(warped.height).toBeGreaterThanOrEqual(240);

    const centerCell = extractCell(warped.data, warped.width, warped.height, 1, 4, 9, 0.1);
    expect(hasMeaningfulContrast(centerCell.data)).toBe(true);

    const emptyCornerCell = extractCell(warped.data, warped.width, warped.height, 0, 0, 9, 0.1);
    expect(hasMeaningfulContrast(emptyCornerCell.data)).toBe(false);

    const sub = cropSubRgba(centerCell.data, centerCell.width, centerCell.height, 0, 0, 30, 30);
    expect(sub.width).toBe(30);
    expect(sub.height).toBe(30);
  });

  it('converts normalized quad corners to clamped pixel coordinates', () => {
    const px = normalizedCornersToPixels(DEFAULT_QUAD_CORNERS, 1000, 500);
    expect(px).toEqual([
      [60, 30],
      [940, 30],
      [940, 470],
      [60, 470],
    ]);
  });
});
