#!/usr/bin/env python3
import json
import os
from PIL import Image, ImageDraw

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
GT_PATH = os.path.join(ROOT, "dataset", "ground-truth.json")
IMG_DIR = os.path.join(ROOT, "dataset", "images")
DEBUG_DIR = os.path.join(ROOT, "debug")
os.makedirs(DEBUG_DIR, exist_ok=True)


def solve_homography(src, dst):
    # Maps dst (x, y) -> src (u, v) for PIL Image.transform(..., Image.PERSPECTIVE)
    matrix = []
    for (u, v), (x, y) in zip(src, dst):
        matrix.append([x, y, 1, 0, 0, 0, -u * x, -u * y])
        matrix.append([0, 0, 0, x, y, 1, -v * x, -v * y])
    rhs = []
    for u, v in src:
        rhs.extend([u, v])
    # Gaussian elimination 8x8
    n = 8
    aug = [matrix[i] + [rhs[i]] for i in range(n)]
    for col in range(n):
        piv = max(range(col, n), key=lambda r: abs(aug[r][col]))
        aug[col], aug[piv] = aug[piv], aug[col]
        div = aug[col][col]
        for j in range(col, n + 1):
            aug[col][j] /= div
        for r in range(n):
            if r != col and aug[r][col] != 0:
                factor = aug[r][col]
                for j in range(col, n + 1):
                    aug[r][j] -= factor * aug[col][j]
    return tuple(aug[i][n] for i in range(n))


def card_aspect(corners):
    tl, tr, br, bl = corners
    top_w = ((tr[0] - tl[0]) ** 2 + (tr[1] - tl[1]) ** 2) ** 0.5
    bot_w = ((br[0] - bl[0]) ** 2 + (br[1] - bl[1]) ** 2) ** 0.5
    left_h = ((bl[0] - tl[0]) ** 2 + (bl[1] - tl[1]) ** 2) ** 0.5
    right_h = ((br[0] - tr[0]) ** 2 + (br[1] - tr[1]) ** 2) ** 0.5
    avg_w = 0.5 * (top_w + bot_w)
    avg_h = 0.5 * (left_h + right_h)
    return avg_h / max(avg_w, 1.0)


def main():
    with open(GT_PATH, "r", encoding="utf-8") as f:
        cards = json.load(f)["cards"]

    warped_tiles = []
    for card in cards:
        img_path = os.path.join(IMG_DIR, card["image"])
        im = Image.open(img_path).convert("RGB")
        grid_cols = card["gridCols"]
        corners = card["corners"]  # [TL, TR, BR, BL]

        dst_w = grid_cols * 100
        dst_h = max(240, min(540, round(dst_w * card_aspect(corners))))
        dst = [(0, 0), (dst_w, 0), (dst_w, dst_h), (0, dst_h)]
        coeffs = solve_homography(corners, dst)
        warped = im.transform((dst_w, dst_h), Image.PERSPECTIVE, coeffs, Image.BILINEAR)

        draw = ImageDraw.Draw(warped)
        # Draw outer border + 3 x gridCols dividers
        draw.rectangle([0, 0, dst_w - 1, dst_h - 1], outline=(255, 0, 0), width=2)
        for c in range(1, grid_cols):
            x = round(c * dst_w / grid_cols)
            draw.line([(x, 0), (x, dst_h)], fill=(255, 0, 0), width=2)
        for r in range(1, 3):
            y = round(r * dst_h / 3)
            draw.line([(0, y), (dst_w, y)], fill=(255, 0, 0), width=2)

        out_path = os.path.join(DEBUG_DIR, f"warped-{card['id']}.png")
        warped.save(out_path)
        warped_tiles.append((card["id"], warped))
        print(f"Saved {out_path} ({dst_w}x{dst_h})")

    # Build contact sheet
    pad = 16
    sheet_w = max(w.width for _, w in warped_tiles) + pad * 2
    sheet_h = sum(w.height + 24 + pad for _, w in warped_tiles) + pad
    sheet = Image.new("RGB", (sheet_w, sheet_h), (240, 240, 240))
    sdraw = ImageDraw.Draw(sheet)
    y_cursor = pad
    for cid, tile in warped_tiles:
        sdraw.text((pad, y_cursor), cid, fill=(0, 0, 0))
        y_cursor += 18
        sheet.paste(tile, (pad, y_cursor))
        y_cursor += tile.height + pad
    sheet_path = os.path.join(DEBUG_DIR, "all-warped.png")
    sheet.save(sheet_path)
    print(f"Saved contact sheet: {sheet_path}")


if __name__ == "__main__":
    main()
