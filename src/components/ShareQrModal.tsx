import { useId, useMemo, useState } from 'react';
import { renderSVG } from 'uqr';
import { ModalDialog } from './ModalDialog.tsx';

interface ShareQrModalProps {
  open: boolean;
  onClose: () => void;
}

export function ShareQrModal({ open, onClose }: ShareQrModalProps) {
  const titleId = useId();
  const [copied, setCopied] = useState(false);

  const shareUrl = useMemo(() => {
    if (typeof window === 'undefined') return 'https://tombola.local';
    return `${window.location.origin}${window.location.pathname}`;
  }, []);

  const qrSvg = useMemo(() => {
    return renderSVG(shareUrl, {
      border: 2,
      pixelSize: 6,
      blackColor: '#1C1917',
      whiteColor: '#FFFFFF',
    });
  }, [shareUrl]);

  async function handleCopy() {
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  }

  return (
    <ModalDialog
      open={open}
      onClose={onClose}
      labelledBy={titleId}
      lightDismiss
      className="w-full max-w-sm"
    >
      <div className="flex flex-col items-center gap-4 p-5 text-center">
        <div className="flex w-full items-center justify-between">
          <h1 id={titleId} className="text-lg font-extrabold text-[#1C1917]">
            Condividi al tavolo
          </h1>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-stone-300 bg-white px-3 py-1.5 text-sm font-semibold text-stone-700 hover:bg-stone-100"
          >
            Chiudi
          </button>
        </div>

        <p className="text-sm text-stone-700">
          Fai inquadrare questo QR ai parenti: l&apos;app si apre gratis sul browser e funziona subito offline.
        </p>

        <div
          className="rounded-2xl border border-stone-200 bg-white p-3 shadow-sm [&>svg]:h-48 [&>svg]:w-48"
          aria-label={`Codice QR per ${shareUrl}`}
          dangerouslySetInnerHTML={{ __html: qrSvg }}
        />

        <code className="w-full rounded-lg bg-stone-100 px-3 py-1.5 text-xs text-stone-700">
          {shareUrl}
        </code>

        <button
          type="button"
          autoFocus
          onClick={() => void handleCopy()}
          className="w-full rounded-xl bg-[#B91C1C] px-4 py-2.5 text-sm font-bold text-white hover:bg-[#991B1B]"
        >
          {copied ? 'Link copiato!' : 'Copia link'}
        </button>

        <p className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
          Suggerimento iPhone: premi <strong>Condividi → Aggiungi alla schermata Home</strong> per proteggere le cartelle anche dopo 7 giorni offline.
        </p>
      </div>
    </ModalDialog>
  );
}
