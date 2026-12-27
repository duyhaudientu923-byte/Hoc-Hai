import { useEffect, useState } from 'react';
import { ArrowLeft, Download, ExternalLink, Loader2 } from 'lucide-react';
import { getEmbeddableUrl } from '../lib/schedule';

export interface ViewerTarget {
  kind: 'url' | 'blob';
  title: string;
  subtitle?: string;
  url: string;
  mime?: string;
  fileName?: string;
  onDownload?: () => void;
}

interface InAppViewerProps {
  target: ViewerTarget | null;
  onClose: () => void;
  allowExternalOpen?: boolean;
}

export function InAppViewer({
  target,
  onClose,
  allowExternalOpen = true,
}: InAppViewerProps) {
  const [textContent, setTextContent] = useState<string | null>(null);
  const [loadingText, setLoadingText] = useState(false);

  const isText =
    target?.kind === 'blob' &&
    Boolean(
      target.mime?.startsWith('text/') ||
        /\.(txt|md|csv|json|log)$/i.test(target.fileName || ''),
    );
  const isImage =
    target?.kind === 'blob' && Boolean(target.mime?.startsWith('image/'));
  const isPdf =
    target?.kind === 'blob' && Boolean(target.mime === 'application/pdf' || /\.pdf$/i.test(target.fileName || ''));

  useEffect(() => {
    let active = true;
    setTextContent(null);
    if (target && isText) {
      setLoadingText(true);
      fetch(target.url)
        .then((res) => res.text())
        .then((txt) => {
          if (active) setTextContent(txt);
        })
        .catch(() => {
          if (active) setTextContent('Không đọc được nội dung tệp văn bản.');
        })
        .finally(() => {
          if (active) setLoadingText(false);
        });
    }
    return () => {
      active = false;
    };
  }, [target, isText]);

  if (!target) return null;

  const embedInfo =
    target.kind === 'url' ? getEmbeddableUrl(target.url) : { embedUrl: target.url, isYouTube: false };

  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-slate-900">
      <div className="flex items-center justify-between gap-3 bg-white border-b border-slate-200 px-3 sm:px-5 h-14 shrink-0">
        <div className="flex items-center gap-2 min-w-0">
          <button
            type="button"
            onClick={onClose}
            className="inline-flex items-center gap-1.5 min-h-[40px] px-3 rounded-lg bg-slate-100 text-slate-800 text-sm font-medium hover:bg-slate-200 transition-colors whitespace-nowrap shrink-0"
          >
            <ArrowLeft className="w-4 h-4" />
            Quay lại
          </button>
          <div className="min-w-0 pl-1">
            <p className="text-sm font-semibold text-slate-900 truncate">{target.title}</p>
            {target.subtitle && (
              <p className="text-xs text-slate-500 truncate hidden sm:block">{target.subtitle}</p>
            )}
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {target.kind === 'blob' && target.onDownload && (
            <button
              type="button"
              onClick={target.onDownload}
              className="inline-flex items-center gap-1.5 min-h-[38px] px-3 rounded-lg bg-teal-700 text-white text-xs sm:text-sm font-medium hover:bg-teal-800 transition-colors whitespace-nowrap shrink-0"
            >
              <Download className="w-4 h-4" />
              Tải về
            </button>
          )}
          {target.kind === 'url' && allowExternalOpen && (
            <a
              href={target.url}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 min-h-[38px] px-3 rounded-lg border border-slate-300 bg-white text-slate-700 text-xs sm:text-sm font-medium hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0"
            >
              <ExternalLink className="w-4 h-4" />
              <span className="hidden sm:inline">Mở trang gốc</span>
            </a>
          )}
        </div>
      </div>

      <div className="flex-1 bg-slate-100 overflow-auto relative">
        {target.kind === 'url' && (
          <div className="h-full w-full flex flex-col">
            {!embedInfo.isYouTube && (
              <div className="bg-amber-50 border-b border-amber-200 px-4 py-2 text-xs text-amber-900 flex flex-wrap items-center justify-between gap-2">
                <span>
                  Nếu trang web không cho phép hiển thị bên trong khung ứng dụng, bạn có thể mở trực tiếp trang gốc do phụ huynh duyệt.
                </span>
                {allowExternalOpen && (
                  <a
                    href={target.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="font-semibold underline whitespace-nowrap"
                  >
                    Mở {new URL(target.url).hostname}
                  </a>
                )}
              </div>
            )}
            <iframe
              src={embedInfo.embedUrl}
              title={target.title}
              className="w-full flex-1 bg-white border-0"
              allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
              allowFullScreen
              sandbox="allow-scripts allow-same-origin allow-forms allow-popups allow-presentation"
            />
          </div>
        )}

        {isImage && (
          <div className="min-h-full flex items-center justify-center p-4 bg-slate-900">
            <img
              src={target.url}
              alt={target.title}
              className="max-w-full max-h-[calc(100vh-5rem)] rounded-lg object-contain bg-white"
            />
          </div>
        )}

        {isPdf && (
          <iframe
            src={target.url}
            title={target.title}
            className="w-full h-full bg-white border-0"
          />
        )}

        {isText && (
          <div className="max-w-3xl mx-auto p-6">
            <div className="bg-white border border-slate-200 rounded-xl p-6">
              {loadingText ? (
                <div className="flex items-center gap-2 text-sm text-slate-500">
                  <Loader2 className="w-4 h-4 animate-spin" />
                  Đang mở tệp văn bản...
                </div>
              ) : (
                <pre className="whitespace-pre-wrap font-mono text-sm text-slate-800 leading-relaxed">
                  {textContent}
                </pre>
              )}
            </div>
          </div>
        )}

        {target.kind === 'blob' && !isImage && !isPdf && !isText && (
          <div className="min-h-full flex items-center justify-center p-6">
            <div className="max-w-md w-full bg-white border border-slate-200 rounded-2xl p-6 text-center">
              <p className="text-base font-semibold text-slate-900">
                {target.fileName || target.title}
              </p>
              <p className="mt-2 text-sm text-slate-600">
                Định dạng tệp này không hỗ trợ xem trực tiếp trong ứng dụng. Nhấn Tải về để mở trên máy.
              </p>
              {target.onDownload && (
                <button
                  type="button"
                  onClick={target.onDownload}
                  className="mt-5 inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-teal-700 text-white text-sm font-medium hover:bg-teal-800 transition-colors"
                >
                  <Download className="w-4 h-4" />
                  Tải tệp về máy
                </button>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
