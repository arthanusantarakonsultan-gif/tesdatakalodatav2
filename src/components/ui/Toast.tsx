import { CheckCircle2, Info, AlertTriangle, XCircle, X } from 'lucide-react';
import type { ToastMessage } from '../../types';

interface ToastContainerProps {
  toasts: ToastMessage[];
  onDismiss: (id: string) => void;
}

export function ToastContainer({ toasts, onDismiss }: ToastContainerProps) {
  if (toasts.length === 0) return null;

  return (
    <div
      className="fixed bottom-20 lg:bottom-6 right-4 z-[80] flex flex-col gap-2 max-w-[340px] w-[calc(100vw-2rem)] pointer-events-none"
      aria-live="polite"
    >
      {toasts.map((t) => {
        const icon =
          t.tone === 'success' ? (
            <CheckCircle2 className="w-4 h-4 text-success shrink-0" />
          ) : t.tone === 'warning' ? (
            <AlertTriangle className="w-4 h-4 text-warning shrink-0" />
          ) : t.tone === 'error' ? (
            <XCircle className="w-4 h-4 text-error shrink-0" />
          ) : (
            <Info className="w-4 h-4 text-promo shrink-0" />
          );

        return (
          <div
            key={t.id}
            className="pointer-events-auto flex items-center gap-2.5 px-3.5 py-2.5 rounded-[10px] bg-surface border border-border-subtle text-on-surface shadow-xl text-[13px]"
          >
            {icon}
            <span className="flex-1 leading-snug">{t.text}</span>
            <button
              type="button"
              onClick={() => onDismiss(t.id)}
              aria-label="Tutup notifikasi"
              className="p-1 text-on-surface-muted hover:text-on-surface rounded-md transition-colors"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        );
      })}
    </div>
  );
}
