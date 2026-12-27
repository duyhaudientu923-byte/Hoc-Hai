import { useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, Copy, Download, Monitor, Smartphone, WifiOff, X } from 'lucide-react';
import { useOnlineStatus, usePWAInstall } from '../hooks/usePWAInstall';

export function PWAInstallButton({
  compact = false,
  className = '',
}: {
  compact?: boolean;
  className?: string;
}) {
  const { isInstallable, isInstalled, isIOS, isAndroid, isInIframe, install } = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);
  const [copied, setCopied] = useState(false);

  if (isInstalled) return null;

  const handleClick = async () => {
    if (isInstallable) {
      const ok = await install();
      if (!ok) {
        setShowGuide(false);
      }
      return;
    }
    setShowGuide(true);
  };

  const handleCopyUrl = async () => {
    try {
      await navigator.clipboard.writeText(window.location.origin);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2500);
    } catch {
      // Clipboard may be blocked inside restricted browsers
    }
  };

  return (
    <>
      <button
        type="button"
        onClick={handleClick}
        className={`inline-flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0 rounded-lg font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-700 ${
          compact
            ? 'min-h-[36px] px-2.5 text-xs bg-teal-50 text-teal-800 border border-teal-200 hover:bg-teal-100'
            : 'min-h-[42px] px-4 text-sm bg-teal-700 text-white hover:bg-teal-800'
        } ${className}`}
      >
        <Download className={compact ? 'w-3.5 h-3.5 shrink-0' : 'w-4 h-4 shrink-0'} />
        <span>{compact ? 'Cài màn hình' : 'Cài ra màn hình chính'}</span>
      </button>

      {showGuide &&
        createPortal(
          <div className="fixed inset-0 z-[100] flex items-center justify-center bg-slate-900/55 p-4 backdrop-blur-xs">
            <div className="w-full max-w-md rounded-2xl bg-white border border-slate-200 p-6 text-slate-900">
              <div className="flex items-start justify-between gap-4">
                <div className="flex items-center gap-2.5">
                  <div className="w-9 h-9 rounded-xl bg-teal-50 text-teal-700 flex items-center justify-center shrink-0">
                    {isIOS || isAndroid ? (
                      <Smartphone className="w-5 h-5" />
                    ) : (
                      <Monitor className="w-5 h-5" />
                    )}
                  </div>
                  <div>
                    <h3 className="text-base font-semibold text-slate-900 leading-snug">
                      Cài ra màn hình (ẩn thanh địa chỉ)
                    </h3>
                    <p className="text-xs text-slate-500">
                      Mở như ứng dụng độc lập, toàn màn hình sạch đẹp
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setShowGuide(false)}
                  aria-label="Đóng"
                  className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {isInIframe && (
                <div className="mt-4 rounded-xl bg-amber-50 border border-amber-200 px-3.5 py-2.5 text-xs text-amber-900 leading-relaxed">
                  Bạn đang xem trong khung nhúng. Hãy sao chép đường dẫn bên dưới và mở trực tiếp bằng trình duyệt <strong>Chrome / Safari / Edge</strong> để cài ra màn hình chính không có thanh địa chỉ.
                </div>
              )}

              <div className="mt-4 space-y-3 text-sm text-slate-700">
                {isIOS ? (
                  <ol className="space-y-2 list-decimal list-inside leading-relaxed">
                    <li>Mở đường dẫn bằng trình duyệt <strong>Safari</strong>.</li>
                    <li>Nhấn biểu tượng <strong>Chia sẻ</strong> (ô vuông có mũi tên lên).</li>
                    <li>Chọn <strong>Thêm vào MH chính</strong> → nhấn <strong>Thêm</strong>.</li>
                    <li>Từ lần sau mở từ biểu tượng ngoài màn hình, thanh địa chỉ sẽ tự ẩn hoàn toàn.</li>
                  </ol>
                ) : isAndroid ? (
                  <ol className="space-y-2 list-decimal list-inside leading-relaxed">
                    <li>Mở đường dẫn bằng trình duyệt <strong>Chrome</strong> hoặc <strong>Samsung Internet</strong>.</li>
                    <li>Nhấn biểu tượng menu <strong>⋮</strong> (góc trên bên phải).</li>
                    <li>Chọn <strong>Cài đặt ứng dụng</strong> hoặc <strong>Thêm vào màn hình chính</strong>.</li>
                    <li>Xác nhận <strong>Cài đặt</strong> — biểu tượng <strong>HọcCùngCon</strong> sẽ xuất hiện và mở toàn màn hình không có thanh địa chỉ.</li>
                  </ol>
                ) : (
                  <ol className="space-y-2 list-decimal list-inside leading-relaxed">
                    <li>Mở đường dẫn bằng <strong>Chrome</strong> hoặc <strong>Microsoft Edge</strong>.</li>
                    <li>Nhấn biểu tượng <strong>Cài đặt ứng dụng</strong> (dấu màn hình có mũi tên) ở bên phải thanh địa chỉ, hoặc mở menu <strong>⋮ → Lưu và chia sẻ → Cài đặt HọcCùngCon</strong>.</li>
                    <li>Sau khi cài, ứng dụng mở trong cửa sổ riêng <strong>không có thanh địa chỉ</strong>.</li>
                  </ol>
                )}
              </div>

              <div className="mt-5 flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={handleCopyUrl}
                  className="flex-1 min-h-[42px] px-4 rounded-lg border border-slate-300 bg-white text-sm font-medium text-slate-800 hover:bg-slate-50 inline-flex items-center justify-center gap-1.5 whitespace-nowrap"
                >
                  {copied ? <Check className="w-4 h-4 text-teal-700" /> : <Copy className="w-4 h-4" />}
                  {copied ? 'Đã chép đường dẫn' : 'Chép link để mở trình duyệt'}
                </button>
                <button
                  type="button"
                  onClick={() => setShowGuide(false)}
                  className="min-h-[42px] px-5 rounded-lg bg-slate-900 text-sm font-medium text-white hover:bg-slate-800 transition-colors whitespace-nowrap"
                >
                  Đã hiểu
                </button>
              </div>
            </div>
          </div>,
          document.body,
        )}
    </>
  );
}

export function OfflineBanner() {
  const isOnline = useOnlineStatus();
  if (isOnline) return null;

  return (
    <div className="fixed bottom-4 left-4 right-4 sm:right-auto z-50 flex items-center gap-2 rounded-lg bg-amber-700 px-3.5 py-2 text-xs font-medium text-white">
      <WifiOff className="w-4 h-4 shrink-0" />
      <span>Đang ngoại tuyến — hiển thị dữ liệu đã lưu trên máy.</span>
    </div>
  );
}
