import { useEffect, useId, useRef, useState } from 'react';
import { downscalePhoto } from '../media/photo.ts';
import {
  ScannerOfflineError,
  type CardScannerAdapter,
  type CardScanResult,
  type QuadCorners,
} from '../scanner/types.ts';
import { CornerAdjuster } from './CornerAdjuster.tsx';
import { ModalDialog } from './ModalDialog.tsx';

interface CardScannerModalProps {
  open: boolean;
  scannerAdapter: CardScannerAdapter;
  onScanComplete: (result: CardScanResult, photoBlob: Blob) => void;
  onManualFallback: (photoBlob: Blob, warningMessage?: string) => void;
  onClose: () => void;
}

type Step = 'capture' | 'adjust' | 'scanning';

export function CardScannerModal({
  open,
  scannerAdapter,
  onScanComplete,
  onManualFallback,
  onClose,
}: CardScannerModalProps) {
  const titleId = useId();
  const fileInputId = useId();
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);

  const [step, setStep] = useState<Step>('capture');
  const [cameraState, setCameraState] = useState<'starting' | 'ready' | 'unavailable'>('starting');
  const [cameraHint, setCameraHint] = useState<string | null>(null);
  const [photoBlob, setPhotoBlob] = useState<Blob | null>(null);
  const [photoUrl, setPhotoUrl] = useState<string | null>(null);
  const [scanError, setScanError] = useState<string | null>(null);

  function stopCamera() {
    const stream = streamRef.current;
    if (stream) {
      for (const track of stream.getTracks()) {
        track.stop();
      }
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
  }

  useEffect(() => {
    if (!photoBlob) {
      setPhotoUrl(null);
      return;
    }
    const url = URL.createObjectURL(photoBlob);
    setPhotoUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [photoBlob]);

  useEffect(() => {
    if (!open) {
      stopCamera();
      setStep('capture');
      setPhotoBlob(null);
      setScanError(null);
      return;
    }

    if (step !== 'capture') {
      stopCamera();
      return;
    }

    let cancelled = false;

    async function startCamera() {
      setCameraState('starting');
      setCameraHint(null);

      if (
        typeof navigator === 'undefined' ||
        !navigator.mediaDevices ||
        typeof navigator.mediaDevices.getUserMedia !== 'function'
      ) {
        setCameraState('unavailable');
        setCameraHint('Fotocamera live non disponibile: carica o scatta una foto dal dispositivo.');
        return;
      }

      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: {
            facingMode: { ideal: 'environment' },
            width: { ideal: 1280 },
          },
          audio: false,
        });
        if (cancelled) {
          for (const track of stream.getTracks()) track.stop();
          return;
        }
        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play().catch(() => {});
        }
        setCameraState('ready');
      } catch {
        if (cancelled) return;
        setCameraState('unavailable');
        setCameraHint(
          'Permesso fotocamera non concesso o assente: usa il pulsante "Carica / Scatta foto".',
        );
      }
    }

    void startCamera();
    return () => {
      cancelled = true;
      stopCamera();
    };
  }, [open, step]);

  async function handleSnapFromCamera() {
    const video = videoRef.current;
    if (!video || video.videoWidth <= 0 || video.videoHeight <= 0) return;

    const canvas = document.createElement('canvas');
    try {
      const scale = video.videoWidth > 1200 ? 1200 / video.videoWidth : 1;
      canvas.width = Math.round(video.videoWidth * scale);
      canvas.height = Math.round(video.videoHeight * scale);
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      ctx.drawImage(video, 0, 0, canvas.width, canvas.height);

      const blob = await new Promise<Blob | null>((resolve) =>
        canvas.toBlob((b) => resolve(b), 'image/jpeg', 0.85),
      );
      if (blob) {
        stopCamera();
        setPhotoBlob(blob);
        setScanError(null);
        setStep('adjust');
      }
    } finally {
      canvas.width = 0;
      canvas.height = 0;
    }
  }

  async function handleFileSelect(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setScanError(null);
    try {
      const scaled = await downscalePhoto(file, 1200, 0.84);
      stopCamera();
      setPhotoBlob(scaled);
      setStep('adjust');
    } catch {
      setScanError('Impossibile leggere questa immagine.');
    }
  }

  async function handleConfirmScan(corners: QuadCorners) {
    if (!photoBlob) return;
    setScanError(null);
    setStep('scanning');

    try {
      const result = await scannerAdapter.scanDownscaledFrame(photoBlob, corners);
      onScanComplete(result, result.rectifiedPhotoBlob ?? photoBlob);
    } catch (err) {
      if (err instanceof ScannerOfflineError) {
        onManualFallback(
          photoBlob,
          'Scanner offline non ancora preparato: usa il mini-picker rapido.',
        );
        return;
      }
      const message =
        err instanceof Error
          ? err.message
          : 'Scansione OCR non riuscita: usa il mini-picker rapido.';
      onManualFallback(photoBlob, `${message} Puoi inserire i numeri a mano.`);
    }
  }

  return (
    <ModalDialog
      open={open}
      onClose={() => {
        stopCamera();
        onClose();
      }}
      labelledBy={titleId}
      className="w-full max-w-xl"
    >
      <div className="flex flex-col gap-4 p-5">
        <div className="flex items-center justify-between gap-2">
          <h1 id={titleId} className="text-lg font-extrabold tracking-tight text-zinc-100">
            Scansione Cartella 3×9
          </h1>
          <button
            type="button"
            onClick={() => {
              stopCamera();
              onClose();
            }}
            className="rounded-xl border border-white/[0.1] bg-white/[0.05] px-3 py-1.5 text-xs font-semibold text-zinc-200 transition hover:bg-white/[0.1] active:scale-95"
          >
            Chiudi
          </button>
        </div>

        {scanError && (
          <p className="rounded-2xl border border-amber-400/30 bg-amber-500/10 px-3.5 py-2.5 text-xs font-semibold text-amber-200">
            {scanError}
          </p>
        )}

        {step === 'capture' && (
          <div className="flex flex-col gap-3">
            {cameraState !== 'unavailable' && (
              <div className="relative overflow-hidden rounded-2xl border border-white/[0.1] bg-black">
                <video
                  ref={videoRef}
                  playsInline
                  muted
                  className="block max-h-[44vh] w-full object-cover"
                />
                {/* 3x9 guided viewfinder overlay */}
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-0 flex items-center justify-center p-5"
                >
                  <div className="grid aspect-[9/4] w-full max-w-md grid-cols-9 grid-rows-3 rounded-lg border-2 border-amber-400 shadow-[0_0_0_9999px_rgba(4,6,12,0.52)]">
                    {Array.from({ length: 27 }).map((_, idx) => (
                      <div key={idx} className="border border-amber-300/40" />
                    ))}
                  </div>
                </div>
              </div>
            )}

            {cameraHint && (
              <p className="rounded-2xl border border-white/[0.08] bg-[#0D1017] px-3.5 py-2.5 text-xs font-medium text-zinc-300">
                {cameraHint}
              </p>
            )}

            <div className="flex flex-wrap items-center justify-between gap-2">
              <label
                htmlFor={fileInputId}
                className="inline-flex cursor-pointer items-center justify-center rounded-2xl border border-white/[0.12] bg-white/[0.06] px-4 py-2.5 text-sm font-bold text-zinc-100 transition hover:bg-white/[0.12] active:scale-95"
              >
                Carica / Scatta foto
              </label>
              <input
                id={fileInputId}
                data-testid="scanner-file-input"
                type="file"
                accept="image/*"
                capture="environment"
                onChange={(e) => void handleFileSelect(e)}
                className="sr-only"
              />

              {cameraState === 'ready' && (
                <button
                  type="button"
                  onClick={() => void handleSnapFromCamera()}
                  className="rounded-2xl bg-gradient-to-b from-rose-500 to-rose-700 px-5 py-2.5 text-sm font-extrabold text-white shadow-[0_6px_20px_rgba(225,29,72,0.38)] transition hover:from-rose-400 hover:to-rose-600 active:scale-[0.98]"
                >
                  Scatta foto
                </button>
              )}
            </div>
          </div>
        )}

        {step === 'adjust' && photoUrl && photoBlob && (
          <CornerAdjuster
            photoUrl={photoUrl}
            onConfirmScan={(corners) => void handleConfirmScan(corners)}
            onUseManualOnly={() => onManualFallback(photoBlob)}
            onRetakePhoto={() => {
              setPhotoBlob(null);
              setStep('capture');
            }}
          />
        )}

        {step === 'scanning' && (
          <div className="flex flex-col items-center gap-3 rounded-2xl border border-white/[0.08] bg-[#0D1017] px-5 py-10 text-center">
            <div className="h-9 w-9 animate-spin rounded-full border-4 border-white/10 border-t-rose-500" />
            <p className="text-sm font-extrabold text-zinc-100">Lettura numeri in corso...</p>
            <p className="text-xs text-zinc-400">
              Riconoscimento locale in Web Worker (nessun dato inviato online).
            </p>
          </div>
        )}
      </div>
    </ModalDialog>
  );
}
