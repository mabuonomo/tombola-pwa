import { useEffect, useState } from 'react';
import { defaultStorage, type GameStorage } from '../storage/db.ts';

function loadImageElement(blob: Blob): Promise<{ image: HTMLImageElement; cleanup: () => void }> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(blob);
    const img = new Image();
    img.onload = () => resolve({ image: img, cleanup: () => URL.revokeObjectURL(url) });
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('Impossibile decodificare immagine.'));
    };
    img.src = url;
  });
}

function canvasToJpegBlob(canvas: HTMLCanvasElement, quality: number): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (blob) resolve(blob);
        else reject(new Error('Compressione JPEG non riuscita.'));
      },
      'image/jpeg',
      quality,
    );
  });
}

/**
 * Downscales a captured card photo to at most `maxWidth` px (JPEG ~0.82)
 * and releases decoded bitmaps and canvas backing stores immediately.
 */
export async function downscalePhoto(
  file: Blob,
  maxWidth = 1200,
  quality = 0.82,
): Promise<Blob> {
  const canvas = document.createElement('canvas');
  let bitmap: ImageBitmap | null = null;
  let cleanupFallback: (() => void) | null = null;

  try {
    let source: CanvasImageSource;
    let srcWidth: number;
    let srcHeight: number;

    if (typeof createImageBitmap === 'function') {
      bitmap = await createImageBitmap(file);
      source = bitmap;
      srcWidth = bitmap.width;
      srcHeight = bitmap.height;
    } else {
      const loaded = await loadImageElement(file);
      source = loaded.image;
      srcWidth = loaded.image.naturalWidth || loaded.image.width;
      srcHeight = loaded.image.naturalHeight || loaded.image.height;
      cleanupFallback = loaded.cleanup;
    }

    const scale = srcWidth > maxWidth ? maxWidth / srcWidth : 1;
    const targetWidth = Math.max(1, Math.round(srcWidth * scale));
    const targetHeight = Math.max(1, Math.round(srcHeight * scale));

    canvas.width = targetWidth;
    canvas.height = targetHeight;

    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Contesto 2D non disponibile.');
    }

    ctx.drawImage(source, 0, 0, targetWidth, targetHeight);
    return await canvasToJpegBlob(canvas, quality);
  } finally {
    bitmap?.close();
    cleanupFallback?.();
    canvas.width = 0;
    canvas.height = 0;
  }
}

/** Lazily loads a card photo Blob from PhotoStore and revokes its Object URL on cleanup. */
export function useCardPhotoUrl(
  cardId: string | null,
  hasPhoto: boolean,
  storage: GameStorage = defaultStorage,
): string | null {
  const [url, setUrl] = useState<string | null>(null);

  useEffect(() => {
    if (!cardId || !hasPhoto) {
      setUrl(null);
      return;
    }

    let cancelled = false;
    let objectUrl: string | null = null;

    void storage.getPhoto(cardId).then((blob) => {
      if (cancelled || !blob) return;
      objectUrl = URL.createObjectURL(blob);
      setUrl(objectUrl);
    });

    return () => {
      cancelled = true;
      if (objectUrl) {
        URL.revokeObjectURL(objectUrl);
      }
    };
  }, [cardId, hasPhoto, storage]);

  return url;
}
