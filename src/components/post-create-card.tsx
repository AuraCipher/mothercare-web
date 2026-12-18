'use client';

import { useCallback, useEffect, useState } from 'react';
import { X } from 'lucide-react';

/**
 * Reads `?created=1` once on mount, opens the popup, then removes the flag
 * from the URL so a refresh never re-triggers it.
 */
export function usePostCreateFlag(router: { replace: (url: string) => void }) {
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const params = new URLSearchParams(window.location.search);
    if (params.get('created') !== '1') return;
    setOpen(true);
    params.delete('created');
    const query = params.toString();
    router.replace(`${window.location.pathname}${query ? `?${query}` : ''}`);
  }, [router]);

  const close = useCallback(() => setOpen(false), []);
  return { open, close };
}

export type PostCreateCardProps = {
  open: boolean;
  title: string;
  subtitle?: string;
  createButtonLabel: string;
  onCreateNew: () => void;
  onClose: () => void;
};

/**
 * One shared "record created" popup used by Students, Teachers and Staff.
 * Enter → create another, Esc / backdrop / Close → dismiss and stay on the
 * detail page. Enter while the Cross button is focused closes instead.
 */
export default function PostCreateCard({
  open,
  title,
  subtitle,
  createButtonLabel,
  onCreateNew,
  onClose,
}: PostCreateCardProps) {
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        onClose();
        return;
      }
      if (event.key !== 'Enter') return;

      const target = event.target as HTMLElement | null;
      const onCloseControl = target?.closest('[data-post-create-close="true"]');
      if (onCloseControl) {
        event.preventDefault();
        onClose();
        return;
      }
      // Prevent the auto-focused button's native click from firing a second time.
      event.preventDefault();
      onCreateNew();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose, onCreateNew]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-[80] flex items-center justify-center bg-black/60 p-4"
      onClick={(event) => { if (event.target === event.currentTarget) onClose(); }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        onClick={(event) => event.stopPropagation()}
        className="relative w-full max-w-sm rounded-xl border border-warm-card-border bg-[#1a1614] p-6 shadow-2xl"
      >
        <button
          type="button"
          aria-label="Close"
          data-post-create-close="true"
          onClick={onClose}
          className="absolute right-3 top-3 rounded-lg p-1 text-warm-muted transition-colors hover:text-warm-cream"
        >
          <X size={16} />
        </button>

        <div className="pr-8">
          <h2 className="text-base font-medium text-warm-cream">{title}</h2>
          {subtitle && <p className="mt-1 truncate text-xs text-warm-muted">{subtitle}</p>}
          <p className="mt-2 text-[11px] text-warm-muted/70">
            Press <kbd className="rounded border border-warm-card-border px-1">Enter</kbd> to add another, or Esc to close.
          </p>
        </div>

        <div className="mt-5 flex gap-2">
          <button
            type="button"
            data-post-create-close="true"
            onClick={onClose}
            className="flex-1 rounded-lg border border-warm-card-border py-2 text-xs text-warm-muted transition-colors hover:text-warm-cream"
          >
            Close
          </button>
          <button
            type="button"
            autoFocus
            onClick={onCreateNew}
            className="flex-1 rounded-lg bg-warm-accent py-2 text-xs font-medium text-[#1a1614] transition-opacity hover:opacity-90"
          >
            {createButtonLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
