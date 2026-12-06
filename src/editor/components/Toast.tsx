import { CheckCircle2, Info, X, XCircle } from 'lucide-react';

export interface ToastItem {
  id: string;
  message: string;
  variant: 'success' | 'error' | 'info';
}

interface ToastContainerProps {
  toasts: ToastItem[];
  onDismiss: (id: string) => void;
}

export function ToastContainer({ toasts, onDismiss }: ToastContainerProps) {
  const latestMessage = toasts.length > 0 ? toasts[toasts.length - 1].message : '';

  return (
    <>
      {/* Persistent live region outside toolbar for screen-reader announcements */}
      <p role="status" aria-live="polite" className="sr-only">
        {latestMessage}
      </p>

      <div className="fixed bottom-4 right-4 z-50 flex flex-col gap-2 pointer-events-none max-w-sm">
        {toasts.map((toast) => {
          const accent =
            toast.variant === 'error'
              ? '#f43f5e'
              : toast.variant === 'success'
                ? '#22c55e'
                : '#6366f1';

          return (
            <div
              key={toast.id}
              className="pointer-events-auto flex items-center gap-2.5 px-3.5 py-2.5 rounded-xl border text-[13px] font-medium pm-surface"
              style={{
                boxShadow: 'var(--pm-shadow)',
                borderColor: 'var(--pm-border-strong)',
              }}
            >
              {toast.variant === 'success' && (
                <CheckCircle2 className="w-4 h-4 shrink-0" style={{ color: accent }} aria-hidden="true" />
              )}
              {toast.variant === 'error' && (
                <XCircle className="w-4 h-4 shrink-0" style={{ color: accent }} aria-hidden="true" />
              )}
              {toast.variant === 'info' && (
                <Info className="w-4 h-4 shrink-0" style={{ color: accent }} aria-hidden="true" />
              )}
              <span className="flex-1 leading-snug">{toast.message}</span>
              <button
                type="button"
                aria-label="Dismiss notification"
                onClick={() => onDismiss(toast.id)}
                className="p-0.5 rounded hover:opacity-80 cursor-pointer bg-transparent border-0"
                style={{ color: 'var(--pm-text-muted)' }}
              >
                <X className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            </div>
          );
        })}
      </div>
    </>
  );
}
