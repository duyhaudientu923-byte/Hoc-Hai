import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Bell,
  BellRing,
  BookOpen,
  Calendar,
  CheckCircle2,
  CheckSquare,
  ChevronLeft,
  ChevronRight,
  Circle,
  Download,
  ExternalLink,
  Eye,
  Film,
  Globe,
  Home,
  Loader2,
  Lock,
  Maximize2,
  Menu,
  MessageSquare,
  Paperclip,
  ShieldAlert,
  X,
} from 'lucide-react';
import {
  APP_ICON_IMAGE,
  REST_CALM_IMAGE,
  WEEKDAYS_FULL,
  WEEKDAYS_SHORT,
  type ChatMessage,
  type Family,
  type Lesson,
  type ScheduleWindow,
  type Student,
  type StudyTask,
  type TimetableEntry,
  type WebLink,
} from '../types/app';
import {
  evaluateSchedule,
  findNextWindowByMode,
  formatClock,
  formatCountdown,
  formatDayOffsetLabel,
  formatDurationShort,
  formatFileSize,
  formatTimestamp,
  getTodayScheduleTimeline,
  modeLabel,
  playGentleChime,
} from '../lib/schedule';
import {
  fetchLessonFileBlob,
  recordFocusAlert,
  recordStudentAck,
  sendChatMessage,
  toggleTaskCompleted,
} from '../lib/dataService';
import { ChatPanel } from './ChatPanel';
import { CountdownClock } from './CountdownClock';
import { InAppViewer, type ViewerTarget } from './InAppViewer';
import { PinModal } from './PinModal';
import { PWAInstallButton } from './PWAInstallButton';
import { LiveToastStack, type LiveToastItem } from './LiveToastStack';
import {
  getNotificationPermission,
  requestNotificationPermission,
  showSystemNotification,
  type NotifPermission,
} from '../lib/notifications';

export type StudentTab =
  | 'today'
  | 'timetable'
  | 'lessons'
  | 'study-links'
  | 'tasks'
  | 'entertainment'
  | 'chat';

interface StudentWorkspaceProps {
  uid: string;
  family: Family;
  student: Student;
  schedules: ScheduleWindow[];
  timetable: TimetableEntry[];
  tasks: StudyTask[];
  lessons: Lesson[];
  links: WebLink[];
  messages: ChatMessage[];
  onParentUnlock: () => void;
}

const NAV_ITEMS: { id: StudentTab; label: string; icon: typeof Home }[] = [
  { id: 'today', label: 'Hôm nay', icon: Home },
  { id: 'timetable', label: 'Thời khóa biểu', icon: Calendar },
  { id: 'lessons', label: 'Bài học', icon: BookOpen },
  { id: 'study-links', label: 'Trang web học', icon: Globe },
  { id: 'tasks', label: 'Việc cần làm', icon: CheckSquare },
  { id: 'entertainment', label: 'Giải trí', icon: Film },
  { id: 'chat', label: 'Nhắn tin', icon: MessageSquare },
];

export function StudentWorkspace({
  uid,
  family,
  student,
  schedules,
  timetable,
  tasks,
  lessons,
  links,
  messages,
  onParentUnlock,
}: StudentWorkspaceProps) {
  const [now, setNow] = useState(() => new Date());
  const [activeTab, setActiveTab] = useState<StudentTab>('today');
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [pinModalOpen, setPinModalOpen] = useState(false);
  const [lockedChatOpen, setLockedChatOpen] = useState(false);
  const [viewer, setViewer] = useState<ViewerTarget | null>(null);
  const [activeBlobUrl, setActiveBlobUrl] = useState<string | null>(null);
  const [loadingFileId, setLoadingFileId] = useState<string | null>(null);
  const [fileError, setFileError] = useState('');
  const [selectedDay, setSelectedDay] = useState(() => new Date().getDay());
  const [isFullscreen, setIsFullscreen] = useState(
    () => typeof document !== 'undefined' && Boolean(document.fullscreenElement),
  );
  const [focusWarning, setFocusWarning] = useState('');

  // Track mode transitions to prompt student for confirmation
  const [dismissedWindowKey, setDismissedWindowKey] = useState<string | null>(() => {
    try {
      return localStorage.getItem(`hcc_ack_${student.id}`);
    } catch {
      return null;
    }
  });
  const [promptVisible, setPromptVisible] = useState(false);
  const [prepLeadMinutes, setPrepLeadMinutes] = useState<number>(() => {
    try {
      const saved = localStorage.getItem(`hcc_prep_min_${student.id}`);
      if (saved === null) return 10;
      const n = Number.parseInt(saved, 10);
      return [0, 5, 10, 15, 30].includes(n) ? n : 10;
    } catch {
      return 10;
    }
  });
  const [dismissedPrepKey, setDismissedPrepKey] = useState<string | null>(() => {
    try {
      return localStorage.getItem(`hcc_prep_ack_${student.id}`);
    } catch {
      return null;
    }
  });
  const [prepModalVisible, setPrepModalVisible] = useState(false);
  const chimedPrepStagesRef = useRef<Set<string>>(new Set());
  const lastAlertAtRef = useRef<number>(0);
  const [unreadMessages, setUnreadMessages] = useState(0);
  const [toasts, setToasts] = useState<LiveToastItem[]>([]);
  const [notifPerm, setNotifPerm] = useState<NotifPermission>(() => getNotificationPermission());
  const seenMsgIdsRef = useRef<Set<string> | null>(null);

  const pushToast = (toast: Omit<LiveToastItem, 'id'>) => {
    const id = `${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    setToasts((prev) => [{ ...toast, id }, ...prev].slice(0, 3));
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 7000);
  };

  // Clear unread chat count when viewing chat tab or locked chat dialog
  useEffect(() => {
    if (activeTab === 'chat' || lockedChatOpen) {
      setUnreadMessages(0);
    }
  }, [activeTab, lockedChatOpen]);

  // Notify student in real time when parent sends a new message
  useEffect(() => {
    if (seenMsgIdsRef.current === null) {
      seenMsgIdsRef.current = new Set(messages.map((m) => m.id));
      return;
    }
    const seen = seenMsgIdsRef.current;
    const incoming = messages.filter((m) => !seen.has(m.id));
    incoming.forEach((m) => seen.add(m.id));

    const parentMsgs = incoming.filter((m) => m.senderRole === 'parent');
    if (parentMsgs.length === 0) return;

    const latest = parentMsgs[parentMsgs.length - 1];
    const viewingChat = activeTab === 'chat' || lockedChatOpen;
    if (!viewingChat) {
      setUnreadMessages((c) => c + parentMsgs.length);
    }
    playGentleChime('study');
    pushToast({
      kind: 'message',
      title: `Tin nhắn mới từ ${latest.senderName}`,
      body: latest.text,
      actionLabel: viewingChat ? undefined : 'Xem tin nhắn',
      onAction: () => {
        if (scheduleState.mode === 'locked') {
          setLockedChatOpen(true);
        } else {
          setActiveTab('chat');
        }
      },
    });
    showSystemNotification({
      title: `HọcCùngCon · ${latest.senderName}`,
      body: latest.text,
      tag: `msg-${latest.id}`,
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [messages]);

  // Tick live clock every second
  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), 1000);
    return () => window.clearInterval(timer);
  }, []);

  const scheduleState = useMemo(
    () => evaluateSchedule(schedules, student.overrideMode, now),
    [schedules, student.overrideMode, now],
  );

  const nextStudy = useMemo(
    () => (scheduleState.mode === 'study' ? null : findNextWindowByMode(schedules, 'study', now)),
    [schedules, scheduleState.mode, now],
  );

  const nextBreak = useMemo(
    () => (scheduleState.mode === 'break' ? null : findNextWindowByMode(schedules, 'break', now)),
    [schedules, scheduleState.mode, now],
  );

  const todayTimeline = useMemo(
    () => getTodayScheduleTimeline(schedules, now),
    [schedules, now],
  );

  const studyPrepKey = useMemo(() => {
    if (!nextStudy) return null;
    const target = new Date(now.getTime() + nextStudy.seconds * 1000);
    const yyyy = target.getFullYear();
    const mm = String(target.getMonth() + 1).padStart(2, '0');
    const dd = String(target.getDate()).padStart(2, '0');
    return `${nextStudy.window.id}:${nextStudy.window.startTime}:${yyyy}-${mm}-${dd}`;
  }, [nextStudy, now]);

  const isPreStudyActive =
    prepLeadMinutes > 0 &&
    scheduleState.mode !== 'study' &&
    nextStudy !== null &&
    nextStudy.seconds > 0 &&
    nextStudy.seconds <= prepLeadMinutes * 60;

  const isPreStudyUrgent = isPreStudyActive && nextStudy !== null && nextStudy.seconds <= 60;

  // Trigger pre-study reminder modal, chime, toast & system notification once per stage
  useEffect(() => {
    if (!isPreStudyActive || !nextStudy || !studyPrepKey) {
      setPrepModalVisible(false);
      return;
    }

    const stage = nextStudy.seconds <= 60 ? '1m' : 'lead';
    const stageKey = `${studyPrepKey}:${stage}`;
    const alreadyDismissed = dismissedPrepKey === studyPrepKey;

    if (!chimedPrepStagesRef.current.has(stageKey) && !alreadyDismissed) {
      chimedPrepStagesRef.current.add(stageKey);
      playGentleChime('study');

      const minLeft = Math.max(1, Math.ceil(nextStudy.seconds / 60));
      const detailText = nextStudy.window.note
        ? `${nextStudy.window.title} (${nextStudy.window.startTime}) · ${nextStudy.window.note}`
        : `Khung giờ "${nextStudy.window.title}" bắt đầu lúc ${nextStudy.window.startTime}. Hãy chuẩn bị sách vở và bàn học nhé!`;

      setPrepModalVisible(true);
      pushToast({
        kind: 'message',
        title: `Sắp đến giờ học (còn ${minLeft} phút)`,
        body: detailText,
      });
      showSystemNotification({
        title: `HọcCùngCon · Còn ${minLeft} phút nữa đến giờ học`,
        body: detailText,
        tag: `prep-${studyPrepKey}-${stage}`,
      });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isPreStudyActive, isPreStudyUrgent, studyPrepKey, dismissedPrepKey]);

  const handleUpdatePrepLead = (minutes: number) => {
    setPrepLeadMinutes(minutes);
    try {
      localStorage.setItem(`hcc_prep_min_${student.id}`, String(minutes));
    } catch {
      // Ignore storage errors
    }
  };

  const handleDismissPreStudy = () => {
    if (!studyPrepKey) return;
    setPrepModalVisible(false);
    setDismissedPrepKey(studyPrepKey);
    try {
      localStorage.setItem(`hcc_prep_ack_${student.id}`, studyPrepKey);
    } catch {
      // Ignore storage errors
    }
  };

  // Revoke blob URLs cleanly when viewer closes
  useEffect(() => {
    if (!viewer && activeBlobUrl) {
      URL.revokeObjectURL(activeBlobUrl);
      setActiveBlobUrl(null);
    }
  }, [viewer, activeBlobUrl]);

  // Show confirmation prompt when entering a new study or break window
  useEffect(() => {
    if (scheduleState.mode === 'study' || scheduleState.mode === 'break') {
      if (dismissedWindowKey !== scheduleState.windowKey) {
        setPromptVisible(true);
        playGentleChime(scheduleState.mode);
      }
    } else {
      setPromptVisible(false);
    }
  }, [scheduleState.windowKey, scheduleState.mode, dismissedWindowKey]);

  // Keep screen awake during study/break hours
  useEffect(() => {
    let wakeLock: { release: () => Promise<void> } | null = null;
    const requestLock = async () => {
      try {
        if ('wakeLock' in navigator && scheduleState.mode !== 'locked') {
          wakeLock = await (navigator as unknown as {
            wakeLock: { request: (type: 'screen') => Promise<{ release: () => Promise<void> }> };
          }).wakeLock.request('screen');
        }
      } catch {
        // Silently ignore if blocked by browser policy
      }
    };
    requestLock();
    return () => {
      wakeLock?.release().catch(() => {});
    };
  }, [scheduleState.mode]);

  // Prevent accidental tab closing & report focus exits to parent
  useEffect(() => {
    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      if (family.kioskStrictMode || scheduleState.mode !== 'locked') {
        e.preventDefault();
        e.returnValue = '';
      }
    };

    const reportAlert = (type: 'visibility' | 'fullscreen', detail: string) => {
      const ts = Date.now();
      if (ts - lastAlertAtRef.current < 10000) return;
      lastAlertAtRef.current = ts;
      recordFocusAlert(uid, student.id, type, detail).catch(() => {});
    };

    const handleVisibility = () => {
      if (!document.hidden) return;
      if (scheduleState.mode === 'study') {
        setFocusWarning(
          'Bạn vừa rời ứng dụng hoặc chuyển tab trong giờ học. Thông báo đã gửi tới phụ huynh.',
        );
        reportAlert(
          'visibility',
          `Rời ứng dụng / chuyển tab trong giờ học lúc ${formatClock(new Date())}`,
        );
      } else if (family.kioskStrictMode && scheduleState.mode === 'break') {
        reportAlert(
          'visibility',
          `Rời ứng dụng / chuyển tab trong giờ giải trí lúc ${formatClock(new Date())}`,
        );
      }
    };

    const handleWindowBlur = () => {
      // Ignore blur caused by clicking into an approved in-app iframe (e.g., YouTube or Khan Academy)
      window.setTimeout(() => {
        const activeEl = document.activeElement;
        if (activeEl && activeEl.tagName === 'IFRAME') return;
        if (document.hidden) return;
        if (scheduleState.mode === 'study') {
          setFocusWarning(
            'Bạn vừa hạ cửa sổ hoặc chuyển sang phần mềm khác trong giờ học. Phụ huynh đã được thông báo.',
          );
          reportAlert(
            'visibility',
            `Hạ / chuyển cửa sổ ứng dụng trong giờ học lúc ${formatClock(new Date())}`,
          );
        }
      }, 200);
    };

    const handleFullscreenChange = () => {
      const fs = Boolean(document.fullscreenElement);
      setIsFullscreen(fs);
      if (!fs && family.kioskStrictMode && scheduleState.mode === 'study') {
        setFocusWarning('Đã thoát chế độ toàn màn hình. Vui lòng bật lại để tiếp tục tập trung học.');
        reportAlert('fullscreen', `Thoát toàn màn hình trong giờ học lúc ${formatClock(new Date())}`);
      }
    };

    window.addEventListener('beforeunload', handleBeforeUnload);
    window.addEventListener('blur', handleWindowBlur);
    document.addEventListener('visibilitychange', handleVisibility);
    document.addEventListener('fullscreenchange', handleFullscreenChange);
    return () => {
      window.removeEventListener('beforeunload', handleBeforeUnload);
      window.removeEventListener('blur', handleWindowBlur);
      document.removeEventListener('visibilitychange', handleVisibility);
      document.removeEventListener('fullscreenchange', handleFullscreenChange);
    };
  }, [uid, student.id, family.kioskStrictMode, scheduleState.mode]);

  const enterFullscreen = async () => {
    try {
      if (document.documentElement.requestFullscreen && !document.fullscreenElement) {
        await document.documentElement.requestFullscreen();
      }
    } catch {
      // Some iOS Safari versions disallow programmatic fullscreen
    }
  };

  const handleAcknowledgeMode = async () => {
    if (scheduleState.mode === 'locked') return;
    const modeToAck = scheduleState.mode;
    const labelToAck = scheduleState.label;
    setDismissedWindowKey(scheduleState.windowKey);
    setPromptVisible(false);
    try {
      localStorage.setItem(`hcc_ack_${student.id}`, scheduleState.windowKey);
    } catch {
      // ignore storage error
    }
    if (family.kioskStrictMode) {
      enterFullscreen();
    }
    if (modeToAck === 'break') {
      setActiveTab('entertainment');
    }
    try {
      await recordStudentAck(uid, student.id, modeToAck, labelToAck);
    } catch {
      // ignore transient error
    }
  };

  const handleOpenLessonFile = async (lesson: Lesson, mode: 'view' | 'download') => {
    if (!lesson.hasFile) return;
    setLoadingFileId(lesson.id);
    setFileError('');
    try {
      const blob = await fetchLessonFileBlob(uid, student.id, lesson.id, lesson.fileMime);
      const url = URL.createObjectURL(blob);
      const triggerDownload = () => {
        const a = document.createElement('a');
        a.href = url;
        a.download = lesson.fileName || lesson.title;
        document.body.appendChild(a);
        a.click();
        a.remove();
      };
      if (mode === 'download') {
        triggerDownload();
        window.setTimeout(() => URL.revokeObjectURL(url), 5000);
      } else {
        setActiveBlobUrl(url);
        setViewer({
          kind: 'blob',
          title: lesson.title,
          subtitle: `${lesson.fileName} · ${formatFileSize(lesson.fileSize)}`,
          url,
          mime: lesson.fileMime,
          fileName: lesson.fileName,
          onDownload: triggerDownload,
        });
      }
    } catch (e) {
      setFileError(e instanceof Error ? e.message : 'Không tải được tệp bài học.');
    } finally {
      setLoadingFileId(null);
    }
  };

  const studyLinks = useMemo(() => links.filter((l) => l.category === 'study'), [links]);
  const entertainmentLinks = useMemo(() => links.filter((l) => l.category === 'entertainment'), [links]);
  const pendingTasks = tasks.filter((t) => !t.completed);
  const completedCount = tasks.length - pendingTasks.length;

  const dayEntries = useMemo(
    () =>
      timetable
        .filter((e) => e.dayOfWeek === selectedDay)
        .sort((a, b) => a.startTime.localeCompare(b.startTime)),
    [timetable, selectedDay],
  );

  const preStudyModal =
    prepModalVisible && isPreStudyActive && nextStudy ? (
      <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4 backdrop-blur-xs">
        <div className="w-full max-w-md rounded-2xl bg-white border border-slate-200 p-6 text-center text-slate-900">
          <div className="w-12 h-12 rounded-2xl bg-teal-50 text-teal-700 flex items-center justify-center mx-auto">
            <BellRing className="w-6 h-6" />
          </div>
          <p className="mt-3 text-xs font-semibold text-teal-700">
            Nhắc nhở chuẩn bị đến giờ học
          </p>
          <h2 className="mt-1.5 text-xl font-semibold text-slate-900">
            {nextStudy.window.title}
          </h2>
          <p className="mt-2 font-mono text-3xl font-semibold tabular-nums text-teal-800">
            {formatCountdown(nextStudy.seconds)}
          </p>
          <p className="mt-2 text-sm text-slate-600 leading-relaxed">
            Bắt đầu lúc <span className="font-semibold text-slate-900">{nextStudy.window.startTime}</span>. Hãy thu gọn việc đang làm, chuẩn bị sách vở, bút và nước uống để vào học đúng giờ nhé.
          </p>
          {nextStudy.window.note && (
            <p className="mt-3 rounded-xl bg-teal-50 border border-teal-100 px-3.5 py-2.5 text-xs text-teal-900 text-left leading-relaxed">
              <span className="font-semibold">Lời dặn phụ huynh:</span> {nextStudy.window.note}
            </p>
          )}
          <div className="mt-6 flex flex-col gap-2">
            <button
              type="button"
              onClick={handleDismissPreStudy}
              className="min-h-[46px] w-full rounded-xl bg-teal-700 text-sm font-semibold text-white hover:bg-teal-800 transition-colors"
            >
              Con đã sẵn sàng chuẩn bị
            </button>
            <button
              type="button"
              onClick={() => setPrepModalVisible(false)}
              className="min-h-[38px] w-full rounded-lg text-xs font-medium text-slate-500 hover:bg-slate-100 transition-colors"
            >
              Thu gọn thông báo
            </button>
          </div>
        </div>
      </div>
    ) : null;

  // Calm full-screen LOCKED overlay during Hết giờ
  if (scheduleState.mode === 'locked') {
    return (
      <div className="min-h-screen relative flex flex-col justify-between bg-slate-950 text-white overflow-hidden">
        <img
          src={REST_CALM_IMAGE}
          alt="Góc học tập yên tĩnh vào giờ nghỉ"
          referrerPolicy="no-referrer"
          className="absolute inset-0 w-full h-full object-cover opacity-55"
        />
        <div className="absolute inset-0 bg-gradient-to-t from-slate-950 via-slate-950/75 to-slate-950/60" />

        <div className="relative z-10 flex items-center justify-between px-5 sm:px-8 h-16">
          <div className="flex items-center gap-3">
            <img
              src={APP_ICON_IMAGE}
              alt="HọcCùngCon"
              className="w-8 h-8 rounded-lg object-cover border border-white/15"
            />
            <span className="text-sm font-semibold text-white">{student.name}</span>
          </div>
          <span className="font-mono text-sm text-slate-200 tabular-nums">{formatClock(now)}</span>
        </div>

        <main className="relative z-10 flex-1 flex items-center justify-center px-6 py-10">
          <div className="max-w-xl w-full text-center">
            {isPreStudyActive && nextStudy && (
              <div className="mb-6 rounded-2xl bg-teal-900/80 border border-teal-400/40 px-4 py-3 text-left flex items-center justify-between gap-3">
                <div className="flex items-start gap-2.5 min-w-0">
                  <BellRing className="w-4 h-4 text-teal-300 shrink-0 mt-0.5" />
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-teal-200">
                      Sắp đến giờ học — hãy chuẩn bị sách vở!
                    </p>
                    <p className="text-xs text-slate-200 truncate mt-0.5">
                      {nextStudy.window.title} lúc {nextStudy.window.startTime}
                      {nextStudy.window.note ? ` · ${nextStudy.window.note}` : ''}
                    </p>
                  </div>
                </div>
                <span className="font-mono text-sm font-semibold text-white tabular-nums shrink-0">
                  {formatCountdown(nextStudy.seconds)}
                </span>
              </div>
            )}

            <p className="text-xs font-medium text-amber-300">Hết giờ mở máy</p>
            <h1 className="mt-2 text-3xl sm:text-4xl font-semibold tracking-tight text-white [text-wrap:balance]">
              {scheduleState.label}
            </h1>
            <p className="mt-4 text-sm sm:text-base text-slate-200 leading-relaxed">
              {family.lockMessage}
            </p>

            {nextStudy || nextBreak ? (
              <div className="mt-8 grid grid-cols-1 sm:grid-cols-2 gap-3 text-left">
                {nextStudy && (
                  <div className="rounded-2xl bg-slate-900/80 border border-teal-400/30 px-5 py-4">
                    <p className="text-[11px] font-medium text-teal-300">Giờ học tiếp theo</p>
                    <p className="mt-0.5 text-sm font-semibold text-white truncate">
                      {nextStudy.window.title}
                    </p>
                    <p className="text-xs text-slate-300 mt-0.5">
                      {formatDayOffsetLabel(nextStudy.dayOffset)} lúc {nextStudy.window.startTime}
                    </p>
                    <p className="mt-2 font-mono text-2xl font-semibold text-teal-200 tabular-nums">
                      {formatCountdown(nextStudy.seconds)}
                    </p>
                  </div>
                )}
                {nextBreak && (
                  <div className="rounded-2xl bg-slate-900/80 border border-amber-400/30 px-5 py-4">
                    <p className="text-[11px] font-medium text-amber-300">Giờ giải trí tiếp theo</p>
                    <p className="mt-0.5 text-sm font-semibold text-white truncate">
                      {nextBreak.window.title}
                    </p>
                    <p className="text-xs text-slate-300 mt-0.5">
                      {formatDayOffsetLabel(nextBreak.dayOffset)} lúc {nextBreak.window.startTime}
                    </p>
                    <p className="mt-2 font-mono text-2xl font-semibold text-amber-200 tabular-nums">
                      {formatCountdown(nextBreak.seconds)}
                    </p>
                  </div>
                )}
              </div>
            ) : (
              <div className="mt-8 inline-flex flex-col items-center px-6 py-4 rounded-2xl bg-slate-900/80 border border-white/10">
                <span className="text-xs text-slate-300">{scheduleState.nextChangeLabel}</span>
                {scheduleState.secondsRemaining !== null && (
                  <span className="mt-1 font-mono text-3xl font-semibold text-white tabular-nums tracking-wide">
                    {formatCountdown(scheduleState.secondsRemaining)}
                  </span>
                )}
              </div>
            )}

            <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
              <button
                type="button"
                onClick={() => setLockedChatOpen(true)}
                className="min-h-[44px] px-5 rounded-xl bg-white text-slate-900 text-sm font-semibold hover:bg-slate-100 transition-colors inline-flex items-center gap-2"
              >
                <MessageSquare className="w-4 h-4" />
                Nhắn tin cho phụ huynh
              </button>
            </div>
          </div>
        </main>

        <div className="relative z-10 px-5 sm:px-8 pb-6 flex items-center justify-between gap-4">
          <span className="text-xs text-slate-400">
            Ứng dụng tự động khóa theo lịch phụ huynh đã đặt.
          </span>
          <button
            type="button"
            onClick={() => setPinModalOpen(true)}
            className="min-h-[40px] px-3 rounded-lg text-xs font-medium text-slate-300 hover:text-white hover:bg-white/10 transition-colors inline-flex items-center gap-1.5 whitespace-nowrap"
          >
            <Lock className="w-3.5 h-3.5" />
            Phụ huynh mở khóa
          </button>
        </div>

        {lockedChatOpen && (
          <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/70 p-0 sm:p-4">
            <div className="w-full max-w-lg bg-white rounded-t-2xl sm:rounded-2xl overflow-hidden text-slate-900">
              <div className="flex items-center justify-between px-4 py-3 border-b border-slate-200">
                <span className="text-sm font-semibold">Gửi lời nhắn cho phụ huynh</span>
                <button
                  type="button"
                  onClick={() => setLockedChatOpen(false)}
                  aria-label="Đóng"
                  className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <div className="p-3">
                <ChatPanel
                  messages={messages}
                  role="student"
                  senderName={student.name}
                  peerLabel="Phụ huynh"
                  compact
                  quickReplies={[
                    'Bố/mẹ ơi, con muốn xin thêm 15 phút học bài ạ.',
                    'Con đã hoàn thành bài rồi ạ!',
                  ]}
                  onSend={(text) => sendChatMessage(uid, student.id, 'student', student.name, text)}
                />
              </div>
            </div>
          </div>
        )}

        <PinModal
          open={pinModalOpen}
          title="Phụ huynh mở khóa"
          subtitle="Nhập mã PIN để thoát chế độ Học sinh"
          expectedPin={family.parentPin}
          confirmLabel="Mở khóa"
          onClose={() => setPinModalOpen(false)}
          onSuccess={() => {
            setPinModalOpen(false);
            onParentUnlock();
          }}
        />
        <LiveToastStack
          items={toasts}
          onDismiss={(id) => setToasts((prev) => prev.filter((t) => t.id !== id))}
        />
        {preStudyModal}
      </div>
    );
  }

  const isBreak = scheduleState.mode === 'break';

  const selectTab = (tab: StudentTab) => {
    setActiveTab(tab);
    setMobileMenuOpen(false);
  };

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col lg:flex-row">
      {/* Desktop Left Collapsible Sidebar */}
      <aside
        className={`hidden lg:flex flex-col bg-white border-r border-slate-200 shrink-0 sticky top-0 h-screen transition-[width] duration-200 ${
          sidebarCollapsed ? 'w-[74px]' : 'w-[252px]'
        }`}
      >
        <div className="h-16 px-4 flex items-center justify-between border-b border-slate-200 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <img
              src={APP_ICON_IMAGE}
              alt="HọcCùngCon"
              className="w-8 h-8 rounded-lg object-cover shrink-0"
            />
            {!sidebarCollapsed && (
              <span className="text-sm font-semibold text-slate-900 truncate">
                {student.name}
              </span>
            )}
          </div>
          <button
            type="button"
            onClick={() => setSidebarCollapsed((c) => !c)}
            aria-label={sidebarCollapsed ? 'Mở rộng thanh bên' : 'Thu gọn thanh bên'}
            className="w-8 h-8 rounded-lg flex items-center justify-center text-slate-500 hover:bg-slate-100 transition-colors shrink-0"
          >
            {sidebarCollapsed ? (
              <ChevronRight className="w-4 h-4" />
            ) : (
              <ChevronLeft className="w-4 h-4" />
            )}
          </button>
        </div>

        <nav className="flex-1 p-3 space-y-1 overflow-y-auto">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            const entLocked = item.id === 'entertainment' && !isBreak;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => selectTab(item.id)}
                title={item.label}
                className={`w-full min-h-[44px] px-3 rounded-xl flex items-center gap-3 text-sm font-medium transition-colors whitespace-nowrap ${
                  active
                    ? isBreak
                      ? 'bg-amber-50 text-amber-900'
                      : 'bg-teal-50 text-teal-800'
                    : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                }`}
              >
                <Icon className="w-5 h-5 shrink-0" />
                {!sidebarCollapsed && (
                  <span className="flex-1 text-left truncate">{item.label}</span>
                )}
                {!sidebarCollapsed && item.id === 'chat' && unreadMessages > 0 && (
                  <span className="min-w-[20px] h-5 px-1.5 rounded-full bg-teal-700 text-white text-[11px] font-semibold flex items-center justify-center tabular-nums">
                    {unreadMessages > 99 ? '99+' : unreadMessages}
                  </span>
                )}
                {!sidebarCollapsed && entLocked && (
                  <Lock className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                )}
              </button>
            );
          })}
        </nav>

        <div className="p-3 border-t border-slate-200 space-y-1 shrink-0">
          {!sidebarCollapsed && (
            <div className="px-3 py-2 text-xs text-slate-500 space-y-1">
              <div>
                <p className="font-medium text-slate-700">{modeLabel(scheduleState.mode)}</p>
                <p className="mt-0.5 tabular-nums font-mono text-slate-900">
                  {scheduleState.secondsRemaining !== null
                    ? formatCountdown(scheduleState.secondsRemaining)
                    : formatClock(now)}
                </p>
              </div>
              {scheduleState.mode === 'study' && nextBreak && (
                <p className="text-[11px] text-amber-800 font-mono tabular-nums truncate">
                  Giải trí sau {formatCountdown(nextBreak.seconds)}
                </p>
              )}
              {scheduleState.mode === 'break' && nextStudy && (
                <p
                  className={`text-[11px] font-mono tabular-nums truncate ${
                    isPreStudyUrgent ? 'text-red-700 font-semibold' : 'text-teal-700'
                  }`}
                >
                  Học sau {formatCountdown(nextStudy.seconds)}
                </p>
              )}
            </div>
          )}
          <button
            type="button"
            onClick={() => setPinModalOpen(true)}
            title="Phụ huynh mở khóa"
            className="w-full min-h-[40px] px-3 rounded-lg flex items-center gap-2.5 text-xs font-medium text-slate-500 hover:bg-slate-100 hover:text-slate-800 transition-colors whitespace-nowrap"
          >
            <Lock className="w-4 h-4 shrink-0" />
            {!sidebarCollapsed && <span>Phụ huynh mở khóa</span>}
          </button>
        </div>
      </aside>

      {/* Mobile Slide-out Left Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-slate-900/50"
            onClick={() => setMobileMenuOpen(false)}
          />
          <aside className="relative z-10 w-[272px] max-w-[82vw] bg-white h-full flex flex-col">
            <div className="h-14 px-4 flex items-center justify-between border-b border-slate-200">
              <div className="flex items-center gap-2.5 min-w-0">
                <img
                  src={APP_ICON_IMAGE}
                  alt="HọcCùngCon"
                  className="w-7 h-7 rounded-lg object-cover"
                />
                <span className="text-sm font-semibold text-slate-900 truncate">
                  {student.name}
                </span>
              </div>
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                aria-label="Đóng menu"
                className="min-w-[40px] min-h-[40px] flex items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <nav className="flex-1 p-3 space-y-1 overflow-y-auto">
              {NAV_ITEMS.map((item) => {
                const Icon = item.icon;
                const active = activeTab === item.id;
                const entLocked = item.id === 'entertainment' && !isBreak;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => selectTab(item.id)}
                    className={`w-full min-h-[46px] px-3.5 rounded-xl flex items-center gap-3 text-sm font-medium transition-colors ${
                      active
                        ? isBreak
                          ? 'bg-amber-50 text-amber-900'
                          : 'bg-teal-50 text-teal-800'
                        : 'text-slate-700 hover:bg-slate-100'
                    }`}
                  >
                    <Icon className="w-5 h-5 shrink-0" />
                    <span className="flex-1 text-left">{item.label}</span>
                    {entLocked && <Lock className="w-3.5 h-3.5 text-slate-400" />}
                  </button>
                );
              })}
            </nav>
            <div className="p-3 border-t border-slate-200 space-y-2">
              <PWAInstallButton compact className="w-full" />
              <button
                type="button"
                onClick={() => {
                  setMobileMenuOpen(false);
                  setPinModalOpen(true);
                }}
                className="w-full min-h-[44px] px-3.5 rounded-lg flex items-center gap-2.5 text-xs font-medium text-slate-600 hover:bg-slate-100"
              >
                <Lock className="w-4 h-4" />
                Phụ huynh mở khóa
              </button>
            </div>
          </aside>
        </div>
      )}

      {/* Main Area */}
      <div className="flex-1 flex flex-col min-w-0 pb-16 lg:pb-0">
        {/* Compact Top Bar — NO close/exit button */}
        <header
          className={`sticky top-0 z-30 h-14 px-4 sm:px-6 flex items-center justify-between gap-4 border-b shrink-0 ${
            isBreak ? 'bg-amber-50/95 border-amber-200 backdrop-blur-sm' : 'bg-white/95 border-slate-200 backdrop-blur-sm'
          }`}
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Mở danh mục bên trái"
              className="lg:hidden min-w-[40px] min-h-[40px] -ml-2 flex items-center justify-center rounded-lg text-slate-700 hover:bg-slate-100"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="min-w-0">
              <p className="text-sm font-semibold text-slate-900 truncate">
                {NAV_ITEMS.find((n) => n.id === activeTab)?.label}
              </p>
              <p className="text-[11px] text-slate-500 truncate hidden sm:block">
                {modeLabel(scheduleState.mode)} · {scheduleState.label}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 sm:gap-3 shrink-0">
            <div className="hidden sm:block">
              <PWAInstallButton compact />
            </div>
            {notifPerm === 'default' && (
              <button
                type="button"
                onClick={async () => {
                  const res = await requestNotificationPermission();
                  setNotifPerm(res);
                }}
                title="Bật thông báo tin nhắn"
                className="min-h-[36px] px-2.5 rounded-lg bg-slate-100 text-slate-700 text-xs font-medium inline-flex items-center gap-1.5 hover:bg-slate-200 transition-colors whitespace-nowrap"
              >
                <Bell className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Bật thông báo</span>
              </button>
            )}
            {family.kioskStrictMode && !isFullscreen && (
              <button
                type="button"
                onClick={enterFullscreen}
                className="min-h-[36px] px-3 rounded-lg bg-slate-900 text-white text-xs font-medium inline-flex items-center gap-1.5 hover:bg-slate-800 transition-colors whitespace-nowrap"
              >
                <Maximize2 className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Toàn màn hình</span>
              </button>
            )}
            <div className="text-right leading-tight">
              <p className="font-mono text-sm font-semibold text-slate-900 tabular-nums">
                {formatClock(now)}
              </p>
              {scheduleState.secondsRemaining !== null && (
                <p
                  className={`font-mono text-[11px] tabular-nums ${
                    isBreak ? 'text-amber-800' : 'text-teal-700'
                  }`}
                >
                  {isBreak ? 'Giải trí còn' : scheduleState.mode === 'study' ? 'Học còn' : 'Mở sau'}{' '}
                  {formatCountdown(scheduleState.secondsRemaining)}
                </p>
              )}
            </div>
          </div>
        </header>

        {focusWarning && (
          <div className="bg-red-50 border-b border-red-200 px-4 sm:px-6 py-2.5 flex items-center justify-between gap-3 text-xs text-red-900">
            <div className="flex items-center gap-2 min-w-0">
              <ShieldAlert className="w-4 h-4 shrink-0 text-red-700" />
              <span className="truncate sm:whitespace-normal">{focusWarning}</span>
            </div>
            <button
              type="button"
              onClick={() => {
                setFocusWarning('');
                if (family.kioskStrictMode) enterFullscreen();
              }}
              className="font-semibold underline whitespace-nowrap shrink-0"
            >
              Tiếp tục học
            </button>
          </div>
        )}

        {isPreStudyActive && nextStudy && dismissedPrepKey !== studyPrepKey && (
          <div
            className={`border-b px-4 sm:px-6 py-2.5 flex flex-wrap items-center justify-between gap-3 text-xs ${
              isPreStudyUrgent
                ? 'bg-red-50 border-red-200 text-red-900'
                : 'bg-teal-50 border-teal-200 text-teal-900'
            }`}
          >
            <div className="flex items-start sm:items-center gap-2 min-w-0 flex-1">
              <BellRing
                className={`w-4 h-4 shrink-0 mt-0.5 sm:mt-0 ${
                  isPreStudyUrgent ? 'text-red-700' : 'text-teal-700'
                }`}
              />
              <span className="leading-relaxed">
                <strong className="font-semibold">
                  Sắp đến giờ học ({formatCountdown(nextStudy.seconds)}):
                </strong>{' '}
                {nextStudy.window.title} lúc {nextStudy.window.startTime}. Hãy chuẩn bị sách vở!
                {nextStudy.window.note ? ` · ${nextStudy.window.note}` : ''}
              </span>
            </div>
            <button
              type="button"
              onClick={handleDismissPreStudy}
              className={`min-h-[30px] px-3 rounded-lg font-semibold whitespace-nowrap shrink-0 transition-colors ${
                isPreStudyUrgent
                  ? 'bg-red-700 text-white hover:bg-red-800'
                  : 'bg-teal-700 text-white hover:bg-teal-800'
              }`}
            >
              Con đã sẵn sàng
            </button>
          </div>
        )}

        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-5xl w-full mx-auto">
          {activeTab === 'today' && (
            <div className="space-y-6">
              <CountdownClock
                mode={scheduleState.mode}
                eyebrow={`${modeLabel(scheduleState.mode)} · ${student.grade || 'Học sinh'}`}
                title={scheduleState.label}
                nextChangeLabel={scheduleState.nextChangeLabel}
                secondsRemaining={scheduleState.secondsRemaining}
                totalSeconds={scheduleState.totalSeconds}
                windowStart={scheduleState.window?.startTime}
                windowEnd={scheduleState.window?.endTime}
                nextStudy={nextStudy}
                nextBreak={nextBreak}
                allowQuickTimer
                storageKey={`hcc_timer_${student.id}_${scheduleState.mode}`}
              />

              {/* Automatic countdown list for parent-configured study & break schedules today */}
              <section className="bg-white border border-slate-200 rounded-2xl p-5">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-slate-100">
                  <div>
                    <h2 className="text-base font-semibold text-slate-900">
                      Lịch học & giải trí hôm nay
                    </h2>
                    <p className="text-xs text-slate-500 mt-0.5">
                      Tự động đếm ngược theo khung giờ phụ huynh đã cài đặt
                    </p>
                  </div>
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <span className="text-[11px] font-medium text-slate-500 inline-flex items-center gap-1 mr-1">
                      <BellRing className="w-3.5 h-3.5 text-teal-700" />
                      Nhắc học trước:
                    </span>
                    {[
                      { value: 5, label: '5p' },
                      { value: 10, label: '10p' },
                      { value: 15, label: '15p' },
                      { value: 30, label: '30p' },
                      { value: 0, label: 'Tắt' },
                    ].map((opt) => (
                      <button
                        key={opt.value}
                        type="button"
                        onClick={() => handleUpdatePrepLead(opt.value)}
                        className={`min-h-[28px] px-2.5 rounded-md border text-[11px] font-medium transition-colors whitespace-nowrap ${
                          prepLeadMinutes === opt.value
                            ? 'bg-teal-700 text-white border-teal-700'
                            : 'bg-white text-slate-600 border-slate-200 hover:border-teal-400'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>

                {todayTimeline.length === 0 ? (
                  <p className="py-6 text-sm text-slate-500 text-center">
                    Hôm nay chưa có khung giờ học hoặc giải trí nào được phụ huynh cài đặt.
                  </p>
                ) : (
                  <ul className="divide-y divide-slate-100 mt-1">
                    {todayTimeline.map((item) => {
                      const isStudyItem = item.window.mode === 'study';
                      const isBreakItem = item.window.mode === 'break';
                      const statusColor =
                        item.status === 'active'
                          ? isBreakItem
                            ? 'text-amber-900'
                            : isStudyItem
                              ? 'text-teal-800'
                              : 'text-slate-900'
                          : item.status === 'upcoming'
                            ? isBreakItem
                              ? 'text-amber-700'
                              : isStudyItem
                                ? 'text-teal-700'
                                : 'text-slate-600'
                            : 'text-slate-400';

                      return (
                        <li
                          key={item.window.id}
                          className="py-3 flex flex-wrap items-center justify-between gap-3"
                        >
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-2 flex-wrap">
                              <span
                                className={`text-sm font-semibold ${
                                  item.status === 'done' ? 'text-slate-400 line-through' : 'text-slate-900'
                                }`}
                              >
                                {item.window.title}
                              </span>
                              <span className="text-[11px] font-medium text-slate-500">
                                {modeLabel(item.window.mode)}
                              </span>
                            </div>
                            <p className="text-xs text-slate-500 mt-0.5 font-mono tabular-nums">
                              {item.window.startTime} – {item.window.endTime}
                              {item.totalSeconds > 0
                                ? ` · ${formatDurationShort(item.totalSeconds)}`
                                : ''}
                            </p>
                            {item.window.note && (
                              <p className="text-xs text-slate-600 mt-0.5">
                                {item.window.note}
                              </p>
                            )}
                          </div>

                          <div className={`text-right shrink-0 ${statusColor}`}>
                            {item.status === 'active' && item.countdownSeconds !== null ? (
                              <>
                                <p className="text-[11px] font-medium">Đang diễn ra · còn</p>
                                <p className="font-mono text-base font-semibold tabular-nums">
                                  {formatCountdown(item.countdownSeconds)}
                                </p>
                              </>
                            ) : item.status === 'upcoming' && item.countdownSeconds !== null ? (
                              <>
                                <p className="text-[11px] font-medium">Bắt đầu sau</p>
                                <p className="font-mono text-base font-semibold tabular-nums">
                                  {formatCountdown(item.countdownSeconds)}
                                </p>
                              </>
                            ) : (
                              <p className="text-xs font-medium">Đã qua</p>
                            )}
                          </div>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </section>

              <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
                <section className="lg:col-span-7 bg-white border border-slate-200 rounded-2xl p-5">
                  <div className="flex items-center justify-between gap-2 pb-3 border-b border-slate-100">
                    <h2 className="text-base font-semibold text-slate-900">Việc cần làm hôm nay</h2>
                    <span className="text-xs text-slate-500 tabular-nums">
                      {completedCount}/{tasks.length} hoàn thành
                    </span>
                  </div>
                  {tasks.length === 0 ? (
                    <p className="py-8 text-sm text-slate-500 text-center">
                      Chưa có việc cần làm nào được giao.
                    </p>
                  ) : (
                    <ul className="divide-y divide-slate-100 mt-1">
                      {tasks.slice(0, 6).map((task) => (
                        <li key={task.id}>
                          <button
                            type="button"
                            onClick={() =>
                              toggleTaskCompleted(uid, student.id, task.id, !task.completed)
                            }
                            className="w-full py-3.5 flex items-start gap-3 text-left hover:bg-slate-50 rounded-lg px-1 -mx-1 transition-colors"
                          >
                            {task.completed ? (
                              <CheckCircle2 className="w-5 h-5 text-teal-700 shrink-0 mt-0.5" />
                            ) : (
                              <Circle className="w-5 h-5 text-slate-300 shrink-0 mt-0.5" />
                            )}
                            <div className="min-w-0 flex-1">
                              <p
                                className={`text-sm font-medium ${
                                  task.completed ? 'line-through text-slate-400' : 'text-slate-900'
                                }`}
                              >
                                {task.title}
                              </p>
                              <p className="text-xs text-slate-500 mt-0.5">
                                {task.subject || 'Chung'}
                                {task.dueTime ? ` · Hạn ${task.dueTime}` : ''}
                              </p>
                            </div>
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}
                  {tasks.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setActiveTab('tasks')}
                      className="mt-3 text-xs font-semibold text-teal-700 hover:text-teal-800"
                    >
                      Xem tất cả việc cần làm →
                    </button>
                  )}
                </section>

                <section className="lg:col-span-5 space-y-4">
                  <div className="bg-white border border-slate-200 rounded-2xl p-5">
                    <div className="flex items-center justify-between gap-2 pb-3 border-b border-slate-100">
                      <h2 className="text-base font-semibold text-slate-900">Bài học mới</h2>
                      <span className="text-xs text-slate-500 tabular-nums">{lessons.length} bài</span>
                    </div>
                    {lessons.length === 0 ? (
                      <p className="py-6 text-sm text-slate-500 text-center">
                        Chưa có bài học nào từ phụ huynh.
                      </p>
                    ) : (
                      <ul className="divide-y divide-slate-100 mt-1">
                        {lessons.slice(0, 3).map((les) => (
                          <li key={les.id} className="py-3">
                            <p className="text-sm font-medium text-slate-900 truncate">
                              {les.title}
                            </p>
                            <p className="text-xs text-slate-500 mt-0.5">
                              {les.subject || 'Bài học'}
                              {les.hasFile ? ` · Kèm tệp ${les.fileName}` : ''}
                            </p>
                          </li>
                        ))}
                      </ul>
                    )}
                    <button
                      type="button"
                      onClick={() => setActiveTab('lessons')}
                      className="mt-2 text-xs font-semibold text-teal-700 hover:text-teal-800"
                    >
                      Mở danh sách bài học →
                    </button>
                  </div>

                  <button
                    type="button"
                    onClick={() => setActiveTab(isBreak ? 'entertainment' : 'study-links')}
                    className={`w-full text-left rounded-2xl border p-5 transition-colors ${
                      isBreak
                        ? 'bg-amber-50 border-amber-200 hover:bg-amber-100/70'
                        : 'bg-white border-slate-200 hover:bg-slate-50'
                    }`}
                  >
                    <p className="text-sm font-semibold text-slate-900">
                      {isBreak ? 'Thư mục giải trí đang mở' : 'Trang web học tập đã duyệt'}
                    </p>
                    <p className="mt-1 text-xs text-slate-600">
                      {isBreak
                        ? `Có ${entertainmentLinks.length} trang được phụ huynh cho phép trong giờ giải trí.`
                        : `Có ${studyLinks.length} liên kết học tập mở ngay trong ứng dụng.`}
                    </p>
                  </button>
                </section>
              </div>
            </div>
          )}

          {activeTab === 'timetable' && (
            <div className="space-y-6">
              <section className="bg-white border border-slate-200 rounded-2xl p-5">
                <h2 className="text-base font-semibold text-slate-900">Thời khóa biểu theo ngày</h2>
                <div className="mt-4 flex items-center gap-1.5 overflow-x-auto pb-1">
                  {[1, 2, 3, 4, 5, 6, 0].map((dayIdx) => (
                    <button
                      key={dayIdx}
                      type="button"
                      onClick={() => setSelectedDay(dayIdx)}
                      className={`min-h-[40px] px-3.5 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 transition-colors ${
                        selectedDay === dayIdx
                          ? 'bg-teal-700 text-white'
                          : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                      }`}
                    >
                      {WEEKDAYS_FULL[dayIdx]}
                    </button>
                  ))}
                </div>

                {dayEntries.length === 0 ? (
                  <p className="py-10 text-sm text-slate-500 text-center">
                    Không có môn học nào được xếp cho {WEEKDAYS_FULL[selectedDay]}.
                  </p>
                ) : (
                  <div className="mt-4 divide-y divide-slate-100">
                    {dayEntries.map((entry) => (
                      <div
                        key={entry.id}
                        className="py-3.5 flex flex-col sm:flex-row sm:items-center gap-2 sm:gap-5"
                      >
                        <span className="font-mono text-sm font-medium text-teal-800 tabular-nums w-32 shrink-0">
                          {entry.startTime} – {entry.endTime}
                        </span>
                        <div className="min-w-0 flex-1">
                          <p className="text-sm font-semibold text-slate-900">{entry.subject}</p>
                          {entry.note && (
                            <p className="text-xs text-slate-500 mt-0.5">{entry.note}</p>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </section>

              <section className="bg-white border border-slate-200 rounded-2xl p-5">
                <h2 className="text-base font-semibold text-slate-900">
                  Khung giờ mở máy, học tập & giải trí
                </h2>
                {schedules.length === 0 ? (
                  <p className="py-6 text-sm text-slate-500">Chưa có khung giờ nào.</p>
                ) : (
                  <div className="mt-3 divide-y divide-slate-100">
                    {schedules.map((sch) => (
                      <div
                        key={sch.id}
                        className="py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                      >
                        <div>
                          <p className="text-sm font-semibold text-slate-900">{sch.title}</p>
                          <p className="text-xs text-slate-500 mt-0.5">
                            {modeLabel(sch.mode)} ·{' '}
                            {sch.days.map((d) => WEEKDAYS_SHORT[d]).join(', ')}
                            {sch.note ? ` · ${sch.note}` : ''}
                          </p>
                        </div>
                        <span className="font-mono text-sm font-medium text-slate-800 tabular-nums shrink-0">
                          {sch.startTime} – {sch.endTime}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </section>
            </div>
          )}

          {activeTab === 'lessons' && (
            <div className="space-y-4">
              {fileError && (
                <div className="rounded-xl bg-red-50 border border-red-200 px-4 py-3 text-sm text-red-800">
                  {fileError}
                </div>
              )}
              {lessons.length === 0 ? (
                <div className="bg-white border border-slate-200 rounded-2xl p-10 text-center">
                  <BookOpen className="w-8 h-8 text-slate-300 mx-auto" />
                  <p className="mt-3 text-sm font-medium text-slate-700">Chưa có bài học nào</p>
                  <p className="mt-1 text-xs text-slate-500">
                    Bài học và file phụ huynh gửi sẽ xuất hiện tại đây ngay lập tức.
                  </p>
                </div>
              ) : (
                lessons.map((lesson) => (
                  <article
                    key={lesson.id}
                    className="bg-white border border-slate-200 rounded-2xl p-5"
                  >
                    <div className="flex flex-wrap items-baseline justify-between gap-2">
                      <h3 className="text-base font-semibold text-slate-900">{lesson.title}</h3>
                      <span className="text-xs text-slate-500 tabular-nums">
                        {lesson.subject || 'Bài học'} · {formatTimestamp(lesson.createdAt)}
                      </span>
                    </div>
                    {lesson.content && (
                      <p className="mt-3 text-sm text-slate-700 whitespace-pre-wrap leading-relaxed">
                        {lesson.content}
                      </p>
                    )}

                    {(lesson.hasFile || lesson.externalUrl) && (
                      <div className="mt-4 pt-4 border-t border-slate-100 flex flex-wrap items-center gap-2.5">
                        {lesson.hasFile && (
                          <>
                            <div className="flex items-center gap-1.5 text-xs text-slate-600 mr-auto min-w-0">
                              <Paperclip className="w-4 h-4 shrink-0 text-teal-700" />
                              <span className="truncate font-medium text-slate-800">
                                {lesson.fileName}
                              </span>
                              <span className="tabular-nums shrink-0">
                                · {formatFileSize(lesson.fileSize)}
                              </span>
                            </div>
                            <button
                              type="button"
                              disabled={loadingFileId === lesson.id}
                              onClick={() => handleOpenLessonFile(lesson, 'view')}
                              className="min-h-[40px] px-3.5 rounded-lg bg-teal-700 text-white text-xs font-medium inline-flex items-center gap-1.5 hover:bg-teal-800 disabled:opacity-60 transition-colors"
                            >
                              {loadingFileId === lesson.id ? (
                                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                              ) : (
                                <Eye className="w-3.5 h-3.5" />
                              )}
                              Xem ngay
                            </button>
                            <button
                              type="button"
                              disabled={loadingFileId === lesson.id}
                              onClick={() => handleOpenLessonFile(lesson, 'download')}
                              className="min-h-[40px] px-3.5 rounded-lg border border-slate-300 bg-white text-slate-700 text-xs font-medium inline-flex items-center gap-1.5 hover:bg-slate-50 transition-colors"
                            >
                              <Download className="w-3.5 h-3.5" />
                              Tải về
                            </button>
                          </>
                        )}

                        {lesson.externalUrl && (
                          <button
                            type="button"
                            onClick={() =>
                              setViewer({
                                kind: 'url',
                                title: lesson.title,
                                subtitle: lesson.externalUrl,
                                url: lesson.externalUrl,
                              })
                            }
                            className="min-h-[40px] px-3.5 rounded-lg border border-teal-700/30 bg-teal-50 text-teal-800 text-xs font-medium inline-flex items-center gap-1.5 hover:bg-teal-100 transition-colors"
                          >
                            <ExternalLink className="w-3.5 h-3.5" />
                            Mở liên kết bài học
                          </button>
                        )}
                      </div>
                    )}
                  </article>
                ))
              )}
            </div>
          )}

          {activeTab === 'study-links' && (
            <div className="space-y-4">
              {studyLinks.length === 0 ? (
                <div className="bg-white border border-slate-200 rounded-2xl p-10 text-center">
                  <Globe className="w-8 h-8 text-slate-300 mx-auto" />
                  <p className="mt-3 text-sm font-medium text-slate-700">
                    Chưa có trang web học tập
                  </p>
                  <p className="mt-1 text-xs text-slate-500">
                    Phụ huynh có thể thêm các trang học tập an toàn để mở trực tiếp trong ứng dụng.
                  </p>
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {studyLinks.map((lnk) => (
                    <button
                      key={lnk.id}
                      type="button"
                      onClick={() =>
                        setViewer({
                          kind: 'url',
                          title: lnk.title,
                          subtitle: lnk.url,
                          url: lnk.url,
                        })
                      }
                      className="text-left bg-white border border-slate-200 rounded-2xl p-5 hover:border-teal-700 hover:bg-teal-50/30 transition-colors flex flex-col justify-between gap-3"
                    >
                      <div>
                        <p className="text-base font-semibold text-slate-900">{lnk.title}</p>
                        {lnk.description && (
                          <p className="mt-1 text-xs text-slate-600 leading-relaxed">
                            {lnk.description}
                          </p>
                        )}
                      </div>
                      <p className="text-xs font-mono text-teal-700 truncate">{lnk.url}</p>
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}

          {activeTab === 'tasks' && (
            <section className="bg-white border border-slate-200 rounded-2xl p-5">
              <div className="flex items-center justify-between gap-2 pb-3 border-b border-slate-100">
                <h2 className="text-base font-semibold text-slate-900">Danh sách việc cần làm</h2>
                <span className="text-xs text-slate-500 tabular-nums">
                  {completedCount}/{tasks.length} đã xong
                </span>
              </div>
              {tasks.length === 0 ? (
                <p className="py-10 text-sm text-slate-500 text-center">
                  Không có việc cần làm nào.
                </p>
              ) : (
                <ul className="divide-y divide-slate-100 mt-1">
                  {tasks.map((task) => (
                    <li key={task.id}>
                      <button
                        type="button"
                        onClick={() =>
                          toggleTaskCompleted(uid, student.id, task.id, !task.completed)
                        }
                        className="w-full py-4 flex items-start gap-3.5 text-left hover:bg-slate-50 rounded-lg px-2 -mx-2 transition-colors"
                      >
                        {task.completed ? (
                          <CheckCircle2 className="w-5 h-5 text-teal-700 shrink-0 mt-0.5" />
                        ) : (
                          <Circle className="w-5 h-5 text-slate-300 shrink-0 mt-0.5" />
                        )}
                        <div className="min-w-0 flex-1">
                          <p
                            className={`text-sm font-medium ${
                              task.completed ? 'line-through text-slate-400' : 'text-slate-900'
                            }`}
                          >
                            {task.title}
                          </p>
                          <p className="text-xs text-slate-500 mt-0.5">
                            {task.subject || 'Chung'}
                            {task.dueTime ? ` · Hạn ${task.dueTime}` : ''}
                            {task.completed ? ' · Đã hoàn thành' : ''}
                          </p>
                        </div>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          )}

          {activeTab === 'entertainment' && (
            <div className="space-y-4">
              {!isBreak ? (
                <div className="space-y-4">
                  <div className="bg-white border border-slate-200 rounded-2xl p-8 sm:p-10 text-center">
                    <div className="w-12 h-12 rounded-2xl bg-slate-100 text-slate-500 flex items-center justify-center mx-auto">
                      <Lock className="w-6 h-6" />
                    </div>
                    <h2 className="mt-4 text-lg font-semibold text-slate-900">
                      Thư mục giải trí đang tạm khóa
                    </h2>
                    <p className="mt-2 text-sm text-slate-600 max-w-md mx-auto leading-relaxed">
                      Hiện đang là {modeLabel(scheduleState.mode)}. Thư mục giải trí (YouTube, trang thư giãn) sẽ tự động mở khi đến khung giờ giải trí do phụ huynh đặt.
                    </p>
                  </div>
                  {nextBreak && (
                    <CountdownClock
                      compact
                      mode={scheduleState.mode}
                      eyebrow="Đếm ngược đến giờ giải trí"
                      title={nextBreak.window.title}
                      nextChangeLabel={`Mở ${formatDayOffsetLabel(nextBreak.dayOffset)} lúc ${nextBreak.window.startTime}`}
                      compactHeading="Giờ giải trí tiếp theo mở sau"
                      compactSubtext={`${nextBreak.window.title} · ${formatDayOffsetLabel(nextBreak.dayOffset)} lúc ${nextBreak.window.startTime}`}
                      secondsRemaining={nextBreak.seconds}
                      totalSeconds={null}
                      overrideTargetSeconds={nextBreak.seconds}
                      overrideTotalSeconds={null}
                      overrideModeColor="break"
                    />
                  )}
                </div>
              ) : (
                <>
                  <CountdownClock
                    compact
                    mode="break"
                    eyebrow="Đang trong giờ giải trí"
                    title={scheduleState.label}
                    nextChangeLabel={scheduleState.nextChangeLabel}
                    compactHeading="Thời gian giải trí còn lại"
                    compactSubtext={
                      scheduleState.window
                        ? `${scheduleState.label} · ${scheduleState.window.startTime} – ${scheduleState.window.endTime}`
                        : scheduleState.nextChangeLabel
                    }
                    secondsRemaining={scheduleState.secondsRemaining}
                    totalSeconds={scheduleState.totalSeconds}
                    allowQuickTimer
                    storageKey={`hcc_timer_${student.id}_break`}
                  />
                  {entertainmentLinks.length === 0 ? (
                    <div className="bg-white border border-amber-200 rounded-2xl p-10 text-center">
                      <Film className="w-8 h-8 text-amber-600 mx-auto" />
                      <p className="mt-3 text-sm font-medium text-slate-800">
                        Đang là giờ giải trí nhưng chưa có trang nào
                      </p>
                      <p className="mt-1 text-xs text-slate-500">
                        Nhắn phụ huynh thêm link YouTube hoặc trang giải trí cho bạn nhé.
                      </p>
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    {entertainmentLinks.map((lnk) => (
                      <button
                        key={lnk.id}
                        type="button"
                        onClick={() =>
                          setViewer({
                            kind: 'url',
                            title: lnk.title,
                            subtitle: lnk.url,
                            url: lnk.url,
                          })
                        }
                        className="text-left bg-white border border-amber-200 rounded-2xl p-5 hover:border-amber-500 hover:bg-amber-50/40 transition-colors flex flex-col justify-between gap-3"
                      >
                        <div>
                          <p className="text-base font-semibold text-slate-900">{lnk.title}</p>
                          {lnk.description && (
                            <p className="mt-1 text-xs text-slate-600 leading-relaxed">
                              {lnk.description}
                            </p>
                          )}
                        </div>
                        <p className="text-xs font-mono text-amber-800 truncate">{lnk.url}</p>
                      </button>
                    ))}
                  </div>
                  )}
                </>
              )}
            </div>
          )}

          {activeTab === 'chat' && (
            <ChatPanel
              messages={messages}
              role="student"
              senderName={student.name}
              peerLabel="Phụ huynh"
              quickReplies={[
                'Con đã xong bài tập rồi ạ!',
                'Bố/mẹ giải thích giúp con bài này nhé.',
              ]}
              onSend={(text) => sendChatMessage(uid, student.id, 'student', student.name, text)}
            />
          )}
        </main>
      </div>

      {/* Mobile Bottom Thumb Bar (compact, 56px = well under 15% cap) */}
      <nav className="lg:hidden fixed bottom-0 left-0 right-0 z-30 h-16 bg-white/95 backdrop-blur-md border-t border-slate-200 grid grid-cols-5 items-center">
        {[
          { id: 'today' as StudentTab, label: 'Hôm nay', icon: Home },
          { id: 'lessons' as StudentTab, label: 'Bài học', icon: BookOpen },
          { id: 'tasks' as StudentTab, label: 'Việc', icon: CheckSquare },
          { id: 'entertainment' as StudentTab, label: 'Giải trí', icon: Film },
          { id: 'chat' as StudentTab, label: 'Nhắn tin', icon: MessageSquare },
        ].map((item) => {
          const Icon = item.icon;
          const active = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => selectTab(item.id)}
              className={`h-full flex flex-col items-center justify-center gap-0.5 text-[10px] font-medium transition-colors ${
                active
                  ? isBreak
                    ? 'text-amber-800'
                    : 'text-teal-700'
                  : 'text-slate-500'
              }`}
            >
              <span className="relative">
                <Icon className="w-5 h-5" />
                {item.id === 'chat' && unreadMessages > 0 && (
                  <span className="absolute -top-1.5 -right-2 min-w-[16px] h-4 px-1 rounded-full bg-teal-700 text-white text-[10px] font-semibold flex items-center justify-center tabular-nums">
                    {unreadMessages > 9 ? '9+' : unreadMessages}
                  </span>
                )}
              </span>
              <span className="truncate max-w-full px-1">{item.label}</span>
            </button>
          );
        })}
      </nav>

      {/* Mode Transition Confirmation Prompt */}
      {promptVisible && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4 backdrop-blur-xs">
          <div className="w-full max-w-md rounded-2xl bg-white border border-slate-200 p-6 text-center">
            <p
              className={`text-xs font-semibold ${
                scheduleState.mode === 'break' ? 'text-amber-800' : 'text-teal-700'
              }`}
            >
              Thông báo chuyển khung giờ
            </p>
            <h2 className="mt-2 text-xl font-semibold text-slate-900">
              {scheduleState.mode === 'break'
                ? 'Đã đến giờ giải trí!'
                : 'Đã đến giờ học bài!'}
            </h2>
            <p className="mt-2 text-sm text-slate-600 leading-relaxed">
              {scheduleState.mode === 'break'
                ? `Khung giờ "${scheduleState.label}" đã mở. Bạn có đồng ý chuyển sang thư mục giải trí không?`
                : `Khung giờ "${scheduleState.label}" đã bắt đầu. Bạn đã sẵn sàng tập trung học bài chưa?`}
            </p>
            <div className="mt-6 flex flex-col gap-2">
              <button
                type="button"
                onClick={handleAcknowledgeMode}
                className={`min-h-[48px] w-full rounded-xl text-sm font-semibold text-white transition-colors ${
                  scheduleState.mode === 'break'
                    ? 'bg-amber-700 hover:bg-amber-800'
                    : 'bg-teal-700 hover:bg-teal-800'
                }`}
              >
                {scheduleState.mode === 'break'
                  ? 'Đồng ý, mở giải trí'
                  : 'Đồng ý, bắt đầu học'}
              </button>
              <button
                type="button"
                onClick={() => {
                  setPromptVisible(false);
                  setDismissedWindowKey(scheduleState.windowKey);
                }}
                className="min-h-[40px] w-full rounded-lg text-xs font-medium text-slate-500 hover:bg-slate-100 transition-colors"
              >
                Nhắc tôi ở khung giờ tiếp theo
              </button>
            </div>
          </div>
        </div>
      )}

      <InAppViewer target={viewer} onClose={() => setViewer(null)} allowExternalOpen={true} />

      <PinModal
        open={pinModalOpen}
        title="Phụ huynh mở khóa"
        subtitle="Nhập mã PIN để thoát khỏi chế độ Học sinh"
        expectedPin={family.parentPin}
        confirmLabel="Mở khóa"
        onClose={() => setPinModalOpen(false)}
        onSuccess={() => {
          setPinModalOpen(false);
          onParentUnlock();
        }}
      />
      <LiveToastStack
        items={toasts}
        onDismiss={(id) => setToasts((prev) => prev.filter((t) => t.id !== id))}
      />
      {preStudyModal}
    </div>
  );
}
