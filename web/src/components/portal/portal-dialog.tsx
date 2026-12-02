"use client";

/**
 * A small modal for the portal (Exit, Privacy, Submit), on the native <dialog> element: the browser
 * traps focus, Esc closes it and the page behind is inert. No new dependency.
 */
import { X } from "lucide-react";
import { useEffect, useRef } from "react";

export function PortalDialog({
  open,
  onClose,
  title,
  closeLabel,
  children,
  testId,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  closeLabel: string;
  children: React.ReactNode;
  testId?: string;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);
  return (
    <dialog
      ref={ref}
      onClose={onClose}
      onClick={(e) => e.target === ref.current && onClose()}
      aria-labelledby={testId ? `${testId}-title` : undefined}
      className="m-auto w-[min(34rem,calc(100vw-2rem))] rounded-2xl border border-line bg-surface p-0 text-ink shadow-raise backdrop:bg-night/40"
      data-testid={testId}
    >
      <div className="flex max-h-[85svh] flex-col">
        <div className="flex items-start justify-between gap-4 border-b border-line px-6 py-4">
          <h2 id={testId ? `${testId}-title` : undefined} className="display text-xl">
            {title}
          </h2>
          <button type="button" onClick={onClose} className="btn btn-quiet btn-sm -mr-2 -mt-1 min-h-10 min-w-10 px-2" aria-label={closeLabel}>
            <X className="size-4" aria-hidden />
          </button>
        </div>
        <div className="overflow-y-auto px-6 py-5">{children}</div>
      </div>
    </dialog>
  );
}
