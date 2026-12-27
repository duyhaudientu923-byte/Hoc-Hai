import { useEffect, useRef, useState } from 'react';
import { MessageSquare, Send } from 'lucide-react';
import type { ChatMessage, SenderRole } from '../types/app';
import { LIMITS } from '../types/app';
import { formatTimeOnly } from '../lib/schedule';

interface ChatPanelProps {
  messages: ChatMessage[];
  role: SenderRole;
  senderName: string;
  peerLabel: string;
  onSend: (text: string) => Promise<void>;
  quickReplies?: string[];
  compact?: boolean;
}

export function ChatPanel({
  messages,
  role,
  peerLabel,
  onSend,
  quickReplies = [],
  compact = false,
}: ChatPanelProps) {
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');
  const bottomRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length]);

  const submit = async (textToSend: string) => {
    const clean = textToSend.trim();
    if (!clean || sending) return;
    setSending(true);
    setError('');
    try {
      await onSend(clean);
      setDraft('');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Không gửi được tin nhắn.');
    } finally {
      setSending(false);
    }
  };

  return (
    <div
      className={`flex flex-col bg-white border border-slate-200 rounded-2xl overflow-hidden ${
        compact ? 'h-[420px]' : 'h-[calc(100vh-11rem)] min-h-[420px]'
      }`}
    >
      <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between gap-3 bg-slate-50/70">
        <div className="min-w-0">
          <h3 className="text-sm font-semibold text-slate-900 truncate">
            Nhắn tin với {peerLabel}
          </h3>
          <p className="text-xs text-slate-500">Đồng bộ trực tiếp giữa hai thiết bị</p>
        </div>
        <span className="text-xs text-slate-500 tabular-nums shrink-0">
          {messages.length} tin nhắn
        </span>
      </div>

      <div className="flex-1 overflow-y-auto px-4 py-4 space-y-3 bg-slate-50/40">
        {messages.length === 0 ? (
          <div className="h-full flex flex-col items-center justify-center text-center px-6">
            <div className="w-11 h-11 rounded-xl bg-slate-100 text-slate-500 flex items-center justify-center">
              <MessageSquare className="w-5 h-5" />
            </div>
            <p className="mt-3 text-sm font-medium text-slate-700">Chưa có tin nhắn nào</p>
            <p className="mt-1 text-xs text-slate-500 max-w-xs">
              Gửi lời nhắn đầu tiên để trao đổi bài học hoặc nhắc giờ nghỉ ngơi.
            </p>
          </div>
        ) : (
          messages.map((msg) => {
            const isMine = msg.senderRole === role;
            return (
              <div
                key={msg.id}
                className={`flex flex-col ${isMine ? 'items-end' : 'items-start'}`}
              >
                <div className="flex items-center gap-1.5 mb-1 text-[11px] text-slate-500 px-1">
                  <span className="font-medium text-slate-700">{msg.senderName}</span>
                  <span aria-hidden="true">·</span>
                  <span className="tabular-nums">{formatTimeOnly(msg.createdAt) || 'Đang gửi'}</span>
                </div>
                <div
                  className={`max-w-[82%] rounded-2xl px-3.5 py-2.5 text-sm leading-relaxed whitespace-pre-wrap break-words ${
                    isMine
                      ? 'bg-teal-700 text-white rounded-br-sm'
                      : 'bg-white text-slate-900 border border-slate-200 rounded-bl-sm'
                  }`}
                >
                  {msg.text}
                </div>
              </div>
            );
          })
        )}
        <div ref={bottomRef} />
      </div>

      {quickReplies.length > 0 && (
        <div className="px-4 py-2 border-t border-slate-100 bg-white flex items-center gap-2 overflow-x-auto">
          {quickReplies.map((qr) => (
            <button
              key={qr}
              type="button"
              onClick={() => submit(qr)}
              disabled={sending}
              className="px-3 py-1.5 rounded-lg bg-slate-100 text-xs font-medium text-slate-700 hover:bg-slate-200 transition-colors whitespace-nowrap shrink-0"
            >
              {qr}
            </button>
          ))}
        </div>
      )}

      {error && (
        <p className="px-4 py-1.5 text-xs text-red-700 bg-red-50 border-t border-red-100">
          {error}
        </p>
      )}

      <form
        onSubmit={(e) => {
          e.preventDefault();
          submit(draft);
        }}
        className="p-3 border-t border-slate-200 bg-white flex items-end gap-2"
      >
        <input
          type="text"
          value={draft}
          maxLength={LIMITS.messageText}
          onChange={(e) => setDraft(e.target.value)}
          placeholder="Nhập tin nhắn..."
          className="flex-1 min-h-[44px] rounded-xl border border-slate-300 bg-slate-50 px-3.5 text-sm text-slate-900 focus:border-teal-700 focus:bg-white focus:outline-none"
        />
        <button
          type="submit"
          disabled={!draft.trim() || sending}
          className="min-h-[44px] px-4 rounded-xl bg-teal-700 text-white text-sm font-medium inline-flex items-center gap-1.5 hover:bg-teal-800 disabled:opacity-50 transition-colors shrink-0"
        >
          <Send className="w-4 h-4" />
          <span className="hidden sm:inline">Gửi</span>
        </button>
      </form>
    </div>
  );
}
