import { useEffect, useRef, type ReactNode } from 'react';

interface ModalDialogProps {
  open: boolean;
  onClose: () => void;
  labelledBy?: string;
  ariaLabel?: string;
  lightDismiss?: boolean;
  className?: string;
  children: ReactNode;
}

/**
 * Native modal <dialog> wrapper using showModal(), top-layer focus containment,
 * returnValue reset, and pointer-position light-dismiss fallback for Safari.
 */
export function ModalDialog({
  open,
  onClose,
  labelledBy,
  ariaLabel,
  lightDismiss = false,
  className = '',
  children,
}: ModalDialogProps) {
  const ref = useRef<HTMLDialogElement>(null);
  const pressedOutsideRef = useRef(false);

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;

    if (open && !dialog.open) {
      dialog.showModal();
    } else if (!open && dialog.open) {
      dialog.returnValue = '';
      dialog.close();
    }
  }, [open]);

  function handleClose(e: React.SyntheticEvent<HTMLDialogElement>) {
    e.stopPropagation();
    const dialog = ref.current;
    if (e.target !== dialog) return;
    if (dialog) {
      dialog.returnValue = '';
    }
    onClose();
  }

  function isOutside(e: React.PointerEvent<HTMLDialogElement>, dialog: HTMLDialogElement): boolean {
    const rect = dialog.getBoundingClientRect();
    return (
      e.clientX < rect.left ||
      e.clientX > rect.right ||
      e.clientY < rect.top ||
      e.clientY > rect.bottom
    );
  }

  return (
    <dialog
      ref={ref}
      aria-labelledby={labelledBy}
      aria-label={labelledBy ? undefined : ariaLabel}
      {...(lightDismiss ? ({ closedby: 'any' } as Record<string, string>) : {})}
      onClose={handleClose}
      onPointerDown={(e) => {
        if (!lightDismiss || !ref.current) return;
        pressedOutsideRef.current = isOutside(e, ref.current);
      }}
      onPointerUp={(e) => {
        if (!lightDismiss || !ref.current) return;
        if (pressedOutsideRef.current && isOutside(e, ref.current)) {
          ref.current.close();
        }
        pressedOutsideRef.current = false;
      }}
      className={`rounded-3xl border border-white/[0.1] bg-[#151822] p-0 text-zinc-100 shadow-[0_24px_80px_rgba(0,0,0,0.75)] ${className}`}
    >
      {open ? children : null}
    </dialog>
  );
}
