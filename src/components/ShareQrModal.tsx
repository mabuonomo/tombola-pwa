import { useId, useMemo, useState } from 'react';
import { renderSVG } from 'uqr';
import { CloseIcon } from './Icons.tsx';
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
      blackColor: '#0B0D13',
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
          <h1 id={titleId} className="text-lg font-extrabold tracking-tight text-zinc-100">
            Condividi al tavolo
          </h1>
          <button
            type="button"
            onClick={onClose}
            className="inline-flex items-center gap-1 rounded-xl border border-white/[0.1] bg-white/[0.05] px-3 py-1.5 text-xs font-semibold text-zinc-200 transition hover:bg-white/[0.1] active:scale-95"
          >
            <CloseIcon className="h-3.5 w-3.5" />
            Chiudi
          </button>
        </div>

        <p className="text-sm text-zinc-300">
          Fai inquadrare questo QR ai parenti: l&apos;app si apre gratis sul browser e funziona
          subito offline.
        </p>

        <div
          className="rounded-3xl border border-white/20 bg-white p-3.5 shadow-[0_12px_36px_rgba(0,0,0,0.45)] [&>svg]:h-48 [&>svg]:w-48"
          aria-label={`Codice QR per ${shareUrl}`}
          dangerouslySetInnerHTML={{ __html: qrSvg }}
        />

        <code className="w-full rounded-xl border border-white/[0.08] bg-[#0B0D13] px-3 py-2 font-mono text-xs text-zinc-300">
          {shareUrl}
        </code>

        <button
          type="button"
          autoFocus
          onClick={() => void handleCopy()}
          className="w-full rounded-2xl bg-gradient-to-b from-rose-500 to-rose-700 px-4 py-2.5 text-sm font-extrabold text-white shadow-[0_6px_20px_rgba(225,29,72,0.38)] transition hover:from-rose-400 hover:to-rose-600 active:scale-[0.98]"
        >
          {copied ? 'Link copiato!' : 'Copia link'}
        </button>

        <p className="rounded-2xl border border-amber-400/25 bg-amber-500/10 px-3.5 py-2.5 text-xs text-amber-200">
          Suggerimento iPhone: premi <strong>Condividi → Aggiungi alla schermata Home</strong> per
          proteggere le cartelle anche dopo 7 giorni offline.
        </p>
      </div>
    </ModalDialog>
  );
}
