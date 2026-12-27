import { CheckCircle2, MessageSquare, ShieldAlert, X } from 'lucide-react';

export interface LiveToastItem {
  id: string;
  kind: 'message' | 'alert' | 'info';
  title: string;
  body: string;
  actionLabel?: string;
  onAction?: () => void;
}

interface LiveToastStackProps {
  items: LiveToastItem[];
  onDismiss: (id: string) => void;
}

export function LiveToastStack({ items, onDismiss }: LiveToastStackProps) {
  if (items.length === 0) return null;

  return (
    <div
      aria-live="polite"
      className="fixed top-4 right-4 z-[60] flex flex-col gap-2.5 w-[calc(100vw-2rem)] max-w-sm pointer-events-none"
    >
      {items.map((item) => {
        const isAlert = item.kind === 'alert';
        const isMsg = item.kind === 'message';
        return (
          <div
            key={item.id}
            role={isAlert ? 'alert' : 'status'}
            className={`pointer-events-auto rounded-2xl border p-4 shadow-lg bg-white transition-all ${
              isAlert
                ? 'border-red-300'
                : isMsg
                  ? 'border-teal-300'
                  : 'border-slate-200'
            }`}
          >
            <div className="flex items-start gap-3">
              <div
                className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${
                  isAlert
                    ? 'bg-red-50 text-red-700'
                    : isMsg
                      ? 'bg-teal-50 text-teal-700'
                      : 'bg-slate-100 text-slate-700'
                }`}
              >
                {isAlert ? (
                  <ShieldAlert className="w-5 h-5" />
                ) : isMsg ? (
                  <MessageSquare className="w-5 h-5" />
                ) : (
                  <CheckCircle2 className="w-5 h-5" />
                )}
              </div>
              <div className="min-w-0 flex-1">
                <p
                  className={`text-sm font-semibold leading-snug ${
                    isAlert ? 'text-red-900' : 'text-slate-900'
                  }`}
                >
                  {item.title}
                </p>
                <p className="mt-1 text-xs text-slate-600 leading-relaxed line-clamp-3">
                  {item.body}
                </p>
                {item.actionLabel && item.onAction && (
                  <button
                    type="button"
                    onClick={() => {
                      item.onAction?.();
                      onDismiss(item.id);
                    }}
                    className={`mt-2.5 text-xs font-semibold hover:underline ${
                      isAlert ? 'text-red-700' : 'text-teal-700'
                    }`}
                  >
                    {item.actionLabel} →
                  </button>
                )}
              </div>
              <button
                type="button"
                onClick={() => onDismiss(item.id)}
                aria-label="Đóng thông báo"
                className="w-7 h-7 rounded-lg flex items-center justify-center text-slate-400 hover:bg-slate-100 hover:text-slate-700 shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>
        );
      })}
    </div>
  );
}
