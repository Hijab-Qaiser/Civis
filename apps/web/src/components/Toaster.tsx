import { AlertTriangle, CheckCircle2, Info, X, XCircle } from 'lucide-react';
import { useToasts, type ToastTone } from '../stores/toasts.ts';

const ICONS = { info: Info, success: CheckCircle2, warning: AlertTriangle, error: XCircle } as const;
const COLORS: Record<ToastTone, string> = { info: 'text-blue', success: 'text-mint', warning: 'text-pink', error: 'text-pink' };

export function Toaster() {
  const toasts = useToasts((s) => s.toasts);
  const dismiss = useToasts((s) => s.dismiss);
  return (
    <div aria-live="polite" aria-atomic="false" className="pointer-events-none fixed inset-x-0 top-3 z-50 flex flex-col items-center gap-2 px-3 md:top-auto md:bottom-24">
      {toasts.map((t) => {
          const Icon = ICONS[t.tone];
          return (
            <div
              key={t.id}
              role={t.tone === 'error' ? 'alert' : 'status'}
              className="toast-in panel pointer-events-auto flex w-[min(92vw,420px)] items-start gap-3 px-4 py-3"
            >
              <Icon aria-hidden className={`mt-0.5 size-[18px] shrink-0 ${COLORS[t.tone]}`} />
              <div className="min-w-0 flex-1">
                <p className="text-sm font-medium">{t.title}</p>
                {t.body ? <p className="mt-0.5 text-[13px] text-muted">{t.body}</p> : null}
              </div>
              <button type="button" onClick={() => dismiss(t.id)} aria-label="Dismiss message" className="-m-2 grid size-9 place-items-center rounded-lg text-muted hover:text-ink">
                <X aria-hidden className="size-4" />
              </button>
            </div>
          );
        })}
    </div>
  );
}
