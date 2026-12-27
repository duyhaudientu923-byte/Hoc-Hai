import { useState, useEffect } from 'react';
import { Delete, Lock, X } from 'lucide-react';

interface PinModalProps {
  open: boolean;
  title: string;
  subtitle: string;
  expectedPin: string;
  onSuccess: () => void;
  onClose: () => void;
  confirmLabel?: string;
}

export function PinModal({
  open,
  title,
  subtitle,
  expectedPin,
  onSuccess,
  onClose,
  confirmLabel = 'Xác nhận',
}: PinModalProps) {
  const [pin, setPin] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    if (open) {
      setPin('');
      setError('');
    }
  }, [open]);

  if (!open) return null;

  const verify = (value: string) => {
    if (value.trim() === expectedPin.trim()) {
      setError('');
      setPin('');
      onSuccess();
    } else {
      setError('Mã PIN chưa chính xác. Vui lòng thử lại.');
      setPin('');
    }
  };

  const handleDigit = (digit: string) => {
    setError('');
    if (pin.length >= 8) return;
    setPin((prev) => prev + digit);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4 backdrop-blur-xs">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="pin-modal-title"
        className="w-full max-w-sm rounded-2xl bg-white border border-slate-200 p-6"
      >
        <div className="flex items-start justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-teal-50 text-teal-700 flex items-center justify-center shrink-0">
              <Lock className="w-5 h-5" />
            </div>
            <div>
              <h2 id="pin-modal-title" className="text-base font-semibold text-slate-900">
                {title}
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">{subtitle}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng"
            className="min-w-[40px] min-h-[40px] flex items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            verify(pin);
          }}
          className="mt-5"
        >
          <input
            type="password"
            inputMode="numeric"
            autoComplete="off"
            autoFocus
            value={pin}
            onChange={(e) => {
              setError('');
              setPin(e.target.value.replace(/[^0-9]/g, '').slice(0, 8));
            }}
            placeholder="Nhập mã PIN"
            className="w-full rounded-xl border border-slate-300 bg-slate-50 px-4 py-3 text-center font-mono text-xl tracking-[0.35em] text-slate-900 tabular-nums focus:border-teal-700 focus:bg-white focus:outline-none"
          />

          {error && <p className="mt-2 text-xs font-medium text-red-700 text-center">{error}</p>}

          <div className="mt-4 grid grid-cols-3 gap-2">
            {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((d) => (
              <button
                key={d}
                type="button"
                onClick={() => handleDigit(d)}
                className="min-h-[48px] rounded-xl bg-slate-100 text-base font-semibold text-slate-900 font-mono tabular-nums hover:bg-slate-200 active:scale-[0.98] transition-all"
              >
                {d}
              </button>
            ))}
            <button
              type="button"
              onClick={() => setPin('')}
              className="min-h-[48px] rounded-xl text-xs font-medium text-slate-600 hover:bg-slate-100 transition-colors"
            >
              Xóa hết
            </button>
            <button
              type="button"
              onClick={() => handleDigit('0')}
              className="min-h-[48px] rounded-xl bg-slate-100 text-base font-semibold text-slate-900 font-mono tabular-nums hover:bg-slate-200 active:scale-[0.98] transition-all"
            >
              0
            </button>
            <button
              type="button"
              onClick={() => setPin((prev) => prev.slice(0, -1))}
              aria-label="Xóa một số"
              className="min-h-[48px] rounded-xl flex items-center justify-center text-slate-600 hover:bg-slate-100 transition-colors"
            >
              <Delete className="w-5 h-5" />
            </button>
          </div>

          <div className="mt-5 flex gap-2">
            <button
              type="button"
              onClick={onClose}
              className="flex-1 min-h-[44px] rounded-lg border border-slate-300 bg-white text-sm font-medium text-slate-700 hover:bg-slate-50 transition-colors"
            >
              Hủy
            </button>
            <button
              type="submit"
              disabled={pin.length < 4}
              className="flex-1 min-h-[44px] rounded-lg bg-teal-700 text-sm font-medium text-white hover:bg-teal-800 disabled:opacity-50 transition-colors"
            >
              {confirmLabel}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
