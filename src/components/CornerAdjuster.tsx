import { useMemo, useRef, useState } from 'react';
import { computeHomography, DEFAULT_QUAD_CORNERS } from '../scanner/geometry.ts';
import type { QuadCorners } from '../scanner/types.ts';

interface CornerAdjusterProps {
  photoUrl: string;
  initialCorners?: QuadCorners;
  onConfirmScan: (corners: QuadCorners) => void;
  onUseManualOnly: () => void;
  onRetakePhoto: () => void;
}

const HANDLE_LABELS = [
  'Angolo in alto a sinistra',
  'Angolo in alto a destra',
  'Angolo in basso a destra',
  'Angolo in basso a sinistra',
] as const;

function projectPoint(h: number[], x: number, y: number): [number, number] {
  const denom = h[6] * x + h[7] * y + 1 || 1;
  return [(h[0] * x + h[1] * y + h[2]) / denom, (h[3] * x + h[4] * y + h[5]) / denom];
}

export function CornerAdjuster({
  photoUrl,
  initialCorners = DEFAULT_QUAD_CORNERS,
  onConfirmScan,
  onUseManualOnly,
  onRetakePhoto,
}: CornerAdjusterProps) {
  const [corners, setCorners] = useState<QuadCorners>(() =>
    initialCorners.map((pt) => ({ ...pt })) as QuadCorners,
  );
  const [draggingIdx, setDraggingIdx] = useState<number | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);

  const svgLines = useMemo(() => {
    const svgCorners: [number, number][] = corners.map((c) => [c.x * 1000, c.y * 1000]);
    const h = computeHomography(svgCorners, 900, 300);

    const verticalLines = Array.from({ length: 8 }, (_, i) => {
      const x = (i + 1) * 100;
      return {
        p1: projectPoint(h, x, 0),
        p2: projectPoint(h, x, 300),
      };
    });

    const horizontalLines = Array.from({ length: 2 }, (_, i) => {
      const y = (i + 1) * 100;
      return {
        p1: projectPoint(h, 0, y),
        p2: projectPoint(h, 900, y),
      };
    });

    const polygonPoints = svgCorners.map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join(' ');
    const maskPath = `M 0 0 H 1000 V 1000 H 0 Z M ${svgCorners
      .map(([x, y]) => `${x.toFixed(1)} ${y.toFixed(1)}`)
      .join(' L ')} Z`;

    return { verticalLines, horizontalLines, polygonPoints, maskPath };
  }, [corners]);

  function updateCornerFromPointer(idx: number, clientX: number, clientY: number) {
    const rect = containerRef.current?.getBoundingClientRect();
    if (!rect || rect.width <= 0 || rect.height <= 0) return;

    const nx = Math.max(0.01, Math.min(0.99, (clientX - rect.left) / rect.width));
    const ny = Math.max(0.01, Math.min(0.99, (clientY - rect.top) / rect.height));

    setCorners((prev) => {
      const next = prev.map((pt) => ({ ...pt })) as QuadCorners;
      next[idx] = { x: nx, y: ny };
      return next;
    });
  }

  function handleKeyDown(idx: number, e: React.KeyboardEvent<HTMLButtonElement>) {
    const step = e.shiftKey ? 0.03 : 0.01;
    let dx = 0;
    let dy = 0;
    if (e.key === 'ArrowLeft') dx = -step;
    else if (e.key === 'ArrowRight') dx = step;
    else if (e.key === 'ArrowUp') dy = -step;
    else if (e.key === 'ArrowDown') dy = step;
    else return;

    e.preventDefault();
    setCorners((prev) => {
      const next = prev.map((pt) => ({ ...pt })) as QuadCorners;
      next[idx] = {
        x: Math.max(0.01, Math.min(0.99, next[idx].x + dx)),
        y: Math.max(0.01, Math.min(0.99, next[idx].y + dy)),
      };
      return next;
    });
  }

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs font-medium text-zinc-300">
          Trascina i 4 angoli sui bordi esterni della griglia 3×9 (escludi testate o disegni
          esterni).
        </p>
        <button
          type="button"
          onClick={() =>
            setCorners(DEFAULT_QUAD_CORNERS.map((pt) => ({ ...pt })) as QuadCorners)
          }
          className="rounded-xl border border-white/[0.1] bg-white/[0.05] px-2.5 py-1 text-xs font-semibold text-zinc-200 transition hover:bg-white/[0.1] active:scale-95"
        >
          Ripristina angoli
        </button>
      </div>

      <div className="flex justify-center rounded-2xl border border-white/[0.08] bg-[#0B0D13] p-2">
        <div
          ref={containerRef}
          className="relative inline-block select-none overflow-hidden rounded-xl"
        >
          <img
            src={photoUrl}
            alt="Foto cartella da allineare"
            draggable={false}
            className="block max-h-[48vh] w-auto max-w-full select-none"
          />

          <svg
            viewBox="0 0 1000 1000"
            preserveAspectRatio="none"
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 h-full w-full"
          >
            <path d={svgLines.maskPath} fill="rgba(0, 0, 0, 0.48)" fillRule="evenodd" />
            <polygon
              points={svgLines.polygonPoints}
              fill="none"
              stroke="#FBBF24"
              strokeWidth={4}
            />
            {svgLines.verticalLines.map((line, idx) => (
              <line
                key={`v-${idx}`}
                x1={line.p1[0]}
                y1={line.p1[1]}
                x2={line.p2[0]}
                y2={line.p2[1]}
                stroke="rgba(251, 191, 36, 0.85)"
                strokeWidth={2}
              />
            ))}
            {svgLines.horizontalLines.map((line, idx) => (
              <line
                key={`h-${idx}`}
                x1={line.p1[0]}
                y1={line.p1[1]}
                x2={line.p2[0]}
                y2={line.p2[1]}
                stroke="rgba(251, 191, 36, 0.85)"
                strokeWidth={2}
              />
            ))}
          </svg>

          {corners.map((pt, idx) => (
            <button
              key={idx}
              type="button"
              data-testid={`corner-handle-${idx}`}
              aria-label={HANDLE_LABELS[idx]}
              onPointerDown={(e) => {
                e.currentTarget.setPointerCapture(e.pointerId);
                setDraggingIdx(idx);
                updateCornerFromPointer(idx, e.clientX, e.clientY);
              }}
              onPointerMove={(e) => {
                if (draggingIdx !== idx) return;
                updateCornerFromPointer(idx, e.clientX, e.clientY);
              }}
              onPointerUp={(e) => {
                if (draggingIdx === idx) {
                  setDraggingIdx(null);
                  if (e.currentTarget.hasPointerCapture(e.pointerId)) {
                    e.currentTarget.releasePointerCapture(e.pointerId);
                  }
                }
              }}
              onPointerCancel={() => setDraggingIdx(null)}
              onKeyDown={(e) => handleKeyDown(idx, e)}
              style={{
                left: `${pt.x * 100}%`,
                top: `${pt.y * 100}%`,
                touchAction: 'none',
              }}
              className="absolute flex h-11 w-11 -translate-x-1/2 -translate-y-1/2 cursor-grab items-center justify-center rounded-full focus:outline-none focus:ring-2 focus:ring-white active:cursor-grabbing"
            >
              <span
                className={`h-5 w-5 rounded-full border-2 border-white shadow-md ${
                  draggingIdx === idx ? 'scale-125 bg-[#B91C1C]' : 'bg-amber-400'
                }`}
              />
            </button>
          ))}
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={onRetakePhoto}
            className="rounded-xl border border-white/[0.1] bg-white/[0.05] px-3 py-2 text-xs font-bold text-zinc-200 transition hover:bg-white/[0.1] active:scale-95"
          >
            Cambia foto
          </button>
          <button
            type="button"
            onClick={onUseManualOnly}
            className="rounded-xl border border-white/[0.1] bg-white/[0.05] px-3 py-2 text-xs font-bold text-zinc-200 transition hover:bg-white/[0.1] active:scale-95"
          >
            Usa solo foto (manuale)
          </button>
        </div>
        <button
          type="button"
          onClick={() => onConfirmScan(corners)}
          className="rounded-2xl bg-gradient-to-b from-rose-500 to-rose-700 px-4 py-2.5 text-sm font-extrabold text-white shadow-[0_6px_20px_rgba(225,29,72,0.38)] transition hover:from-rose-400 hover:to-rose-600 active:scale-[0.98]"
        >
          Scansiona griglia (OCR)
        </button>
      </div>
    </div>
  );
}
