import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeftRight,
  Bell,
  BellRing,
  BookOpen,
  Calendar,
  CheckCircle2,
  CheckSquare,
  Circle,
  Copy,
  Download,
  Film,
  Globe,
  LayoutDashboard,
  Link2,
  Loader2,
  LogOut,
  Menu,
  MessageSquare,
  Monitor,
  Package,
  Paperclip,
  Plus,
  Settings,
  ShieldAlert,
  Smartphone,
  Sparkles,
  Trash2,
  Upload,
  Users,
  X,
} from 'lucide-react';
import {
  APP_ICON_IMAGE,
  AVATAR_COLORS,
  LIMITS,
  WEEKDAYS_FULL,
  WEEKDAYS_SHORT,
  type ChatMessage,
  type Family,
  type FocusAlert,
  type Lesson,
  type LinkCategory,
  type OverrideMode,
  type ScheduleMode,
  type ScheduleWindow,
  type Student,
  type StudyTask,
  type TimetableEntry,
  type WebLink,
} from '../types/app';
import {
  clearStudentAlerts,
  createOrUpdateFamily,
  createStudent,
  deleteLesson,
  deleteScheduleWindow,
  deleteStudent,
  deleteTask,
  deleteTimetableEntry,
  deleteWebLink,
  fetchLessonFileBlob,
  saveScheduleWindow,
  saveTask,
  saveTimetableEntry,
  saveWebLink,
  seedStarterDataForStudent,
  sendChatMessage,
  sendLessonWithOptionalFile,
  toggleTaskCompleted,
  updateStudent,
} from '../lib/dataService';
import {
  evaluateSchedule,
  findNextScheduleStart,
  findNextWindowByMode,
  formatClock,
  formatCountdown,
  formatDayOffsetLabel,
  formatFileSize,
  formatTimestamp,
  isWindowActiveAt,
  modeLabel,
  playGentleChime,
  secondsUntilTime,
} from '../lib/schedule';
import { ChatPanel } from './ChatPanel';
import { CountdownClock } from './CountdownClock';
import { InAppViewer, type ViewerTarget } from './InAppViewer';
import { PWAInstallButton } from './PWAInstallButton';
import { LiveToastStack, type LiveToastItem } from './LiveToastStack';
import {
  getNotificationPermission,
  requestNotificationPermission,
  showSystemNotification,
  type NotifPermission,
} from '../lib/notifications';

export type ParentTab =
  | 'overview'
  | 'students'
  | 'schedule'
  | 'lessons'
  | 'links'
  | 'tasks'
  | 'chat'
  | 'settings';

interface ParentDashboardProps {
  uid: string;
  userEmail: string;
  family: Family;
  students: Student[];
  selectedStudentId: string | null;
  onSelectStudent: (id: string) => void;
  schedules: ScheduleWindow[];
  timetable: TimetableEntry[];
  tasks: StudyTask[];
  lessons: Lesson[];
  links: WebLink[];
  messages: ChatMessage[];
  alerts: FocusAlert[];
  onSwitchRole: () => void;
  onSignOut: () => Promise<void>;
}

const PARENT_NAV: { id: ParentTab; label: string; icon: typeof LayoutDashboard }[] = [
  { id: 'overview', label: 'Tổng quan', icon: LayoutDashboard },
  { id: 'students', label: 'Học sinh', icon: Users },
  { id: 'schedule', label: 'Khung giờ & TKB', icon: Calendar },
  { id: 'lessons', label: 'Bài học & File', icon: BookOpen },
  { id: 'links', label: 'Link học & Giải trí', icon: Link2 },
  { id: 'tasks', label: 'Việc cần làm', icon: CheckSquare },
  { id: 'chat', label: 'Nhắn tin', icon: MessageSquare },
  { id: 'settings', label: 'Cài đặt & Khóa máy', icon: Settings },
];

export function ParentDashboard({
  uid,
  userEmail,
  family,
  students,
  selectedStudentId,
  onSelectStudent,
  schedules,
  timetable,
  tasks,
  lessons,
  links,
  messages,
  alerts,
  onSwitchRole,
  onSignOut,
}: ParentDashboardProps) {
  const [tab, setTab] = useState<ParentTab>('overview');
  const [mobileDrawerOpen, setMobileDrawerOpen] = useState(false);
  const [feedback, setFeedback] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [viewer, setViewer] = useState<ViewerTarget | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [notifPerm, setNotifPerm] = useState<NotifPermission>(() => getNotificationPermission());
  const [unreadMessages, setUnreadMessages] = useState(0);
  const [unreadAlerts, setUnreadAlerts] = useState(0);
  const [toasts, setToasts] = useState<LiveToastItem[]>([]);
  const seenMsgIdsRef = useRef<Set<string> | null>(null);
  const seenAlertIdsRef = useRef<Set<string> | null>(null);
  const prevStudentIdRef = useRef<string | null>(null);

  const selectedStudent = students.find((s) => s.id === selectedStudentId) || students[0] || null;
  const [now, setNow] = useState(() => new Date());

  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), 1000);
    return () => window.clearInterval(timer);
  }, []);

  const activeState = useMemo(
    () =>
      selectedStudent
        ? evaluateSchedule(schedules, selectedStudent.overrideMode, now)
        : null,
    [schedules, selectedStudent, now],
  );

  const nextStudy = useMemo(
    () =>
      activeState && activeState.mode !== 'study'
        ? findNextWindowByMode(schedules, 'study', now)
        : null,
    [schedules, activeState, now],
  );

  const nextBreak = useMemo(
    () =>
      activeState && activeState.mode !== 'break'
        ? findNextWindowByMode(schedules, 'break', now)
        : null,
    [schedules, activeState, now],
  );

  const notify = (kind: 'ok' | 'err', text: string) => {
    setFeedback({ kind, text });
    window.setTimeout(() => setFeedback(null), 4000);
  };

  const pushToast = (toast: Omit<LiveToastItem, 'id'>) => {
    const id = `${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    setToasts((prev) => [{ ...toast, id }, ...prev].slice(0, 4));
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, toast.kind === 'alert' ? 10000 : 7000);
  };

  // Reset seen caches when switching selected student
  useEffect(() => {
    const currentId = selectedStudent?.id ?? null;
    if (prevStudentIdRef.current !== currentId) {
      prevStudentIdRef.current = currentId;
      seenMsgIdsRef.current = null;
      seenAlertIdsRef.current = null;
      setUnreadMessages(0);
      setUnreadAlerts(0);
    }
  }, [selectedStudent?.id]);

  // Clear unread counters when opening corresponding tab
  useEffect(() => {
    if (tab === 'chat') setUnreadMessages(0);
    if (tab === 'overview') setUnreadAlerts(0);
  }, [tab]);

  // Real-time notifications for new student messages
  useEffect(() => {
    if (!selectedStudent) return;
    if (seenMsgIdsRef.current === null) {
      seenMsgIdsRef.current = new Set(messages.map((m) => m.id));
      return;
    }
    const seen = seenMsgIdsRef.current;
    const incoming = messages.filter((m) => !seen.has(m.id));
    incoming.forEach((m) => seen.add(m.id));

    const studentMsgs = incoming.filter((m) => m.senderRole === 'student');
    if (studentMsgs.length === 0) return;

    const latest = studentMsgs[studentMsgs.length - 1];
    if (tab !== 'chat') {
      setUnreadMessages((c) => c + studentMsgs.length);
    }
    playGentleChime('study');
    pushToast({
      kind: 'message',
      title: `Tin nhắn mới từ ${latest.senderName}`,
      body: latest.text,
      actionLabel: tab === 'chat' ? undefined : 'Mở nhắn tin',
      onAction: () => setTab('chat'),
    });
    showSystemNotification({
      title: `HọcCùngCon · Tin nhắn từ ${latest.senderName}`,
      body: latest.text,
      tag: `msg-${latest.id}`,
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [messages, selectedStudent?.id]);

  // Real-time notifications for student leaving app / lowering window / exiting fullscreen
  useEffect(() => {
    if (!selectedStudent) return;
    if (seenAlertIdsRef.current === null) {
      seenAlertIdsRef.current = new Set(alerts.map((a) => a.id));
      return;
    }
    const seen = seenAlertIdsRef.current;
    const incoming = alerts.filter((a) => !seen.has(a.id));
    incoming.forEach((a) => seen.add(a.id));

    if (incoming.length === 0) return;
    const latest = incoming[0];
    const isUrgent = latest.type !== 'mode_ack';

    if (isUrgent && tab !== 'overview') {
      setUnreadAlerts((c) => c + incoming.filter((a) => a.type !== 'mode_ack').length);
    }

    playGentleChime(isUrgent ? 'alert' : 'study');
    pushToast({
      kind: isUrgent ? 'alert' : 'info',
      title: isUrgent
        ? `Cảnh báo: ${selectedStudent.name} vừa rời/hạ ứng dụng`
        : `${selectedStudent.name} đã xác nhận`,
      body: latest.detail,
      actionLabel: tab === 'overview' ? undefined : 'Xem nhật ký',
      onAction: () => setTab('overview'),
    });
    showSystemNotification({
      title: isUrgent
        ? `Cảnh báo · ${selectedStudent.name}`
        : `Xác nhận · ${selectedStudent.name}`,
      body: latest.detail,
      tag: isUrgent ? `alert-${latest.id}` : `ack-${latest.id}`,
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [alerts, selectedStudent?.id]);

  // --- Student form state ---
  const [newStName, setNewStName] = useState('');
  const [newStGrade, setNewStGrade] = useState('');
  const [newStCode, setNewStCode] = useState('');
  const [newStColor, setNewStColor] = useState<string>(AVATAR_COLORS[0]);

  // --- Schedule form state ---
  const [schTitle, setSchTitle] = useState('');
  const [schMode, setSchMode] = useState<ScheduleMode>('study');
  const [schStart, setSchStart] = useState('19:00');
  const [schEnd, setSchEnd] = useState('21:00');
  const [schDays, setSchDays] = useState<number[]>([1, 2, 3, 4, 5, 6, 0]);
  const [schNote, setSchNote] = useState('');

  // --- Timetable form state ---
  const [ttDay, setTtDay] = useState<number>(new Date().getDay());
  const [ttStart, setTtStart] = useState('19:00');
  const [ttEnd, setTtEnd] = useState('19:45');
  const [ttSubject, setTtSubject] = useState('');
  const [ttNote, setTtNote] = useState('');

  // --- Lesson form state ---
  const [lesTitle, setLesTitle] = useState('');
  const [lesSubject, setLesSubject] = useState('');
  const [lesContent, setLesContent] = useState('');
  const [lesUrl, setLesUrl] = useState('');
  const [lesFile, setLesFile] = useState<File | null>(null);

  // --- Link form state ---
  const [lnkTitle, setLnkTitle] = useState('');
  const [lnkUrl, setLnkUrl] = useState('');
  const [lnkCategory, setLnkCategory] = useState<LinkCategory>('study');
  const [lnkDesc, setLnkDesc] = useState('');

  // --- Task form state ---
  const [taskTitle, setTaskTitle] = useState('');
  const [taskSubject, setTaskSubject] = useState('');
  const [taskDue, setTaskDue] = useState('');

  // --- Settings form state ---
  const [setFamilyName, setSetFamilyName] = useState(family.familyName);
  const [setParentPin, setSetParentPin] = useState(family.parentPin);
  const [setLockMsg, setSetLockMsg] = useState(family.lockMessage);
  const [setKioskStrict, setSetKioskStrict] = useState(family.kioskStrictMode);

  const runAction = async (fn: () => Promise<void>, successMsg: string) => {
    setBusy(true);
    try {
      await fn();
      notify('ok', successMsg);
    } catch (e) {
      notify('err', e instanceof Error ? e.message : 'Thao tác chưa thành công.');
    } finally {
      setBusy(false);
    }
  };

  const selectTab = (next: ParentTab) => {
    setTab(next);
    setMobileDrawerOpen(false);
  };

  const toggleDay = (d: number) => {
    setSchDays((prev) =>
      prev.includes(d) ? prev.filter((x) => x !== d) : [...prev, d],
    );
  };

  const handleCopyAccess = async (st: Student) => {
    try {
      await navigator.clipboard.writeText(`Học sinh: ${st.name} | Mã truy cập: ${st.accessCode}`);
      setCopiedId(st.id);
      window.setTimeout(() => setCopiedId(null), 2000);
    } catch {
      notify('err', 'Không sao chép được vào bộ nhớ tạm.');
    }
  };

  const completedTasks = tasks.filter((t) => t.completed).length;

  const noStudentGuard = (
    <div className="bg-white border border-slate-200 rounded-2xl p-8 text-center">
      <Users className="w-8 h-8 text-slate-300 mx-auto" />
      <p className="mt-3 text-base font-semibold text-slate-900">Chưa có hồ sơ học sinh</p>
      <p className="mt-1 text-sm text-slate-600">
        Hãy tạo ít nhất một học sinh kèm mã truy cập để bắt đầu cấu hình lịch học và bài tập.
      </p>
      <button
        type="button"
        onClick={() => setTab('students')}
        className="mt-4 min-h-[42px] px-4 rounded-lg bg-teal-700 text-white text-sm font-medium hover:bg-teal-800 transition-colors"
      >
        Thêm học sinh ngay
      </button>
    </div>
  );

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col lg:flex-row">
      {/* Desktop Left Sidebar */}
      <aside className="hidden lg:flex flex-col w-[256px] bg-white border-r border-slate-200 shrink-0 sticky top-0 h-screen">
        <div className="h-16 px-5 flex items-center gap-2.5 border-b border-slate-200 shrink-0">
          <img
            src={APP_ICON_IMAGE}
            alt="HọcCùngCon"
            className="w-8 h-8 rounded-lg object-cover shrink-0"
          />
          <div className="min-w-0">
            <p className="text-sm font-semibold text-slate-900 truncate">HọcCùngCon</p>
            <p className="text-[11px] text-slate-500 truncate">Phụ huynh</p>
          </div>
        </div>

        <nav className="flex-1 p-3 space-y-1 overflow-y-auto">
          {PARENT_NAV.map((item) => {
            const Icon = item.icon;
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => selectTab(item.id)}
                className={`w-full min-h-[42px] px-3 rounded-xl flex items-center gap-3 text-sm font-medium transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-teal-50 text-teal-800'
                    : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span className="flex-1 text-left truncate">{item.label}</span>
                {item.id === 'chat' && unreadMessages > 0 && (
                  <span className="min-w-[20px] h-5 px-1.5 rounded-full bg-teal-700 text-white text-[11px] font-semibold flex items-center justify-center tabular-nums">
                    {unreadMessages > 99 ? '99+' : unreadMessages}
                  </span>
                )}
                {item.id === 'overview' && unreadAlerts > 0 && (
                  <span className="min-w-[20px] h-5 px-1.5 rounded-full bg-red-700 text-white text-[11px] font-semibold flex items-center justify-center tabular-nums">
                    {unreadAlerts > 99 ? '99+' : unreadAlerts}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        <div className="p-3 border-t border-slate-200 space-y-1 shrink-0">
          <PWAInstallButton compact />
          <button
            type="button"
            onClick={onSwitchRole}
            className="w-full min-h-[40px] px-3 rounded-lg flex items-center gap-2.5 text-xs font-medium text-slate-600 hover:bg-slate-100 transition-colors"
          >
            <ArrowLeftRight className="w-4 h-4 shrink-0" />
            Đổi vai trò
          </button>
          <button
            type="button"
            onClick={onSignOut}
            className="w-full min-h-[40px] px-3 rounded-lg flex items-center gap-2.5 text-xs font-medium text-slate-500 hover:bg-slate-100 hover:text-red-700 transition-colors"
          >
            <LogOut className="w-4 h-4 shrink-0" />
            Đăng xuất tài khoản
          </button>
        </div>
      </aside>

      {/* Mobile Drawer */}
      {mobileDrawerOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div className="fixed inset-0 bg-slate-900/50" onClick={() => setMobileDrawerOpen(false)} />
          <aside className="relative z-10 w-[272px] max-w-[82vw] bg-white h-full flex flex-col">
            <div className="h-14 px-4 flex items-center justify-between border-b border-slate-200">
              <span className="text-sm font-semibold text-slate-900">Bảng Phụ huynh</span>
              <button
                type="button"
                onClick={() => setMobileDrawerOpen(false)}
                aria-label="Đóng"
                className="min-w-[40px] min-h-[40px] flex items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <nav className="flex-1 p-3 space-y-1 overflow-y-auto">
              {PARENT_NAV.map((item) => {
                const Icon = item.icon;
                const active = tab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => selectTab(item.id)}
                    className={`w-full min-h-[44px] px-3.5 rounded-xl flex items-center gap-3 text-sm font-medium ${
                      active ? 'bg-teal-50 text-teal-800' : 'text-slate-700 hover:bg-slate-100'
                    }`}
                  >
                    <Icon className="w-4 h-4 shrink-0" />
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </nav>
            <div className="p-3 border-t border-slate-200 space-y-1">
              <button
                type="button"
                onClick={onSwitchRole}
                className="w-full min-h-[42px] px-3 rounded-lg flex items-center gap-2 text-xs font-medium text-slate-600 hover:bg-slate-100"
              >
                <ArrowLeftRight className="w-4 h-4" />
                Đổi vai trò
              </button>
              <button
                type="button"
                onClick={onSignOut}
                className="w-full min-h-[42px] px-3 rounded-lg flex items-center gap-2 text-xs font-medium text-red-700 hover:bg-red-50"
              >
                <LogOut className="w-4 h-4" />
                Đăng xuất
              </button>
            </div>
          </aside>
        </div>
      )}

      {/* Main Content */}
      <div className="flex-1 flex flex-col min-w-0 pb-16 lg:pb-0">
        <header className="sticky top-0 z-30 h-16 px-4 sm:px-6 bg-white/95 backdrop-blur-sm border-b border-slate-200 flex items-center justify-between gap-4 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <button
              type="button"
              onClick={() => setMobileDrawerOpen(true)}
              aria-label="Mở menu"
              className="lg:hidden min-w-[40px] min-h-[40px] -ml-2 flex items-center justify-center rounded-lg text-slate-700 hover:bg-slate-100"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="min-w-0">
              <h1 className="text-sm sm:text-base font-semibold text-slate-900 truncate">
                {PARENT_NAV.find((n) => n.id === tab)?.label}
              </h1>
              <p className="text-[11px] text-slate-500 truncate hidden sm:block">
                {family.familyName} · {userEmail}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {notifPerm !== 'unsupported' && notifPerm !== 'granted' && (
              <button
                type="button"
                onClick={async () => {
                  const res = await requestNotificationPermission();
                  setNotifPerm(res);
                  if (res === 'granted') {
                    notify('ok', 'Đã bật thông báo tin nhắn & cảnh báo học sinh rời ứng dụng.');
                  } else if (res === 'denied') {
                    notify('err', 'Trình duyệt đang chặn thông báo. Hãy bật lại trong cài đặt trang web.');
                  }
                }}
                className="min-h-[38px] px-2.5 sm:px-3 rounded-lg bg-teal-50 text-teal-800 border border-teal-200 text-xs font-medium inline-flex items-center gap-1.5 hover:bg-teal-100 transition-colors whitespace-nowrap"
              >
                <Bell className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Bật thông báo</span>
              </button>
            )}
            {students.length > 0 && (
              <div className="flex items-center gap-2 shrink-0">
                <label htmlFor="student-select" className="hidden sm:inline text-xs text-slate-500">
                  Học sinh:
                </label>
                <select
                  id="student-select"
                  value={selectedStudent?.id || ''}
                  onChange={(e) => onSelectStudent(e.target.value)}
                  className="min-h-[38px] max-w-[140px] sm:max-w-[200px] rounded-lg border border-slate-300 bg-white px-2.5 text-xs sm:text-sm font-medium text-slate-900 focus:border-teal-700 focus:outline-none"
                >
                  {students.map((st) => (
                    <option key={st.id} value={st.id}>
                      {st.name}
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>
        </header>

        {feedback && (
          <div
            className={`px-4 sm:px-6 py-2.5 text-xs sm:text-sm font-medium border-b ${
              feedback.kind === 'ok'
                ? 'bg-teal-50 text-teal-900 border-teal-200'
                : 'bg-red-50 text-red-800 border-red-200'
            }`}
          >
            {feedback.text}
          </div>
        )}

        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-6xl w-full mx-auto space-y-6">
          {/* OVERVIEW TAB */}
          {tab === 'overview' &&
            (!selectedStudent ? (
              noStudentGuard
            ) : (
              <>
                <div className="space-y-3">
                  {activeState ? (
                    <CountdownClock
                      mode={activeState.mode}
                      eyebrow={`Trạng thái của ${selectedStudent.name} · ${formatClock(now)}`}
                      title={`${modeLabel(activeState.mode)} — ${activeState.label}`}
                      nextChangeLabel={activeState.nextChangeLabel}
                      secondsRemaining={activeState.secondsRemaining}
                      totalSeconds={activeState.totalSeconds}
                      windowStart={activeState.window?.startTime}
                      windowEnd={activeState.window?.endTime}
                      nextStudy={nextStudy}
                      nextBreak={nextBreak}
                    />
                  ) : (
                    <section className="bg-white border border-slate-200 rounded-2xl p-5 sm:p-6">
                      <p className="text-xs font-medium text-slate-500">
                        Trạng thái hiện tại của {selectedStudent.name} ·{' '}
                        <span className="font-mono tabular-nums">{formatClock(now)}</span>
                      </p>
                      <h2 className="mt-1 text-2xl font-semibold text-slate-900">Đang đồng bộ</h2>
                    </section>
                  )}

                  <div className="flex flex-wrap gap-2">
                    {(
                      [
                        { id: 'auto', label: 'Tự động theo lịch' },
                        { id: 'study', label: 'Mở giờ học' },
                        { id: 'break', label: 'Mở giải trí' },
                        { id: 'locked', label: 'Khóa máy ngay' },
                      ] as { id: OverrideMode; label: string }[]
                    ).map((opt) => {
                      const active = selectedStudent.overrideMode === opt.id;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          disabled={busy}
                          onClick={() =>
                            runAction(
                              () =>
                                updateStudent(uid, selectedStudent.id, {
                                  overrideMode: opt.id,
                                }),
                              `Đã chuyển ${selectedStudent.name} sang chế độ "${opt.label}".`,
                            )
                          }
                          className={`min-h-[40px] px-3.5 rounded-lg text-xs font-medium border transition-colors whitespace-nowrap ${
                            active
                              ? opt.id === 'locked'
                                ? 'bg-slate-900 text-white border-slate-900'
                                : opt.id === 'break'
                                  ? 'bg-amber-700 text-white border-amber-700'
                                  : 'bg-teal-700 text-white border-teal-700'
                              : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                          }`}
                        >
                          {opt.label}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Metrics Strip */}
                <section className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                  {[
                    {
                      label: 'Việc hoàn thành',
                      value: `${completedTasks}/${tasks.length}`,
                      sub: 'Đồng bộ trực tiếp',
                    },
                    {
                      label: 'Bài học & file',
                      value: String(lessons.length),
                      sub: `${lessons.filter((l) => l.hasFile).length} có tệp đính kèm`,
                    },
                    {
                      label: 'Xác nhận gần nhất',
                      value:
                        selectedStudent.lastAckMode === 'none'
                          ? 'Chưa có'
                          : selectedStudent.lastAckMode === 'study'
                            ? 'Đã vào học'
                            : 'Đã giải trí',
                      sub: selectedStudent.lastAckLabel || 'Chờ học sinh ấn đồng ý',
                    },
                    {
                      label: 'Cảnh báo rời app',
                      value: String(selectedStudent.focusAlertCount),
                      sub: 'Trong giờ học tập trung',
                    },
                  ].map((m) => (
                    <div
                      key={m.label}
                      className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5"
                    >
                      <p className="text-xs text-slate-500">{m.label}</p>
                      <p className="mt-1.5 text-xl sm:text-2xl font-semibold text-slate-900 tabular-nums">
                        {m.value}
                      </p>
                      <p className="mt-1 text-xs text-slate-500 truncate">{m.sub}</p>
                    </div>
                  ))}
                </section>

                {schedules.length === 0 && tasks.length === 0 && (
                  <section className="bg-teal-50/70 border border-teal-200 rounded-2xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                    <div>
                      <h3 className="text-sm font-semibold text-teal-950">
                        Khởi tạo nhanh dữ liệu mẫu cho {selectedStudent.name}
                      </h3>
                      <p className="mt-1 text-xs text-teal-900/80">
                        Thêm sẵn khung giờ học tối, giờ giải trí, giờ ngủ, thời khóa biểu, việc cần làm, link Khan Academy và YouTube để bạn chỉnh sửa nhanh.
                      </p>
                    </div>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() =>
                        runAction(
                          () => seedStarterDataForStudent(uid, selectedStudent.id),
                          'Đã tạo dữ liệu mẫu thành công.',
                        )
                      }
                      className="min-h-[42px] px-4 rounded-lg bg-teal-700 text-white text-sm font-medium inline-flex items-center justify-center gap-2 hover:bg-teal-800 whitespace-nowrap shrink-0"
                    >
                      <Sparkles className="w-4 h-4" />
                      Tạo dữ liệu mẫu
                    </button>
                  </section>
                )}

                <section className="bg-white border border-slate-200 rounded-2xl p-5">
                  <div className="flex items-center justify-between gap-2 pb-3 border-b border-slate-100">
                    <h3 className="text-base font-semibold text-slate-900">
                      Nhật ký xác nhận & cảnh báo rời ứng dụng
                    </h3>
                    {alerts.length > 0 && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() =>
                          runAction(
                            () =>
                              clearStudentAlerts(
                                uid,
                                selectedStudent.id,
                                alerts.map((a) => a.id),
                              ),
                            'Đã xóa nhật ký cảnh báo.',
                          )
                        }
                        className="text-xs font-medium text-slate-500 hover:text-red-700 transition-colors"
                      >
                        Xóa tất cả
                      </button>
                    )}
                  </div>
                  {alerts.length === 0 ? (
                    <p className="py-8 text-sm text-slate-500 text-center">
                      Chưa có cảnh báo hay xác nhận mới nào từ thiết bị học sinh.
                    </p>
                  ) : (
                    <ul className="divide-y divide-slate-100 mt-1">
                      {alerts.slice(0, 12).map((alt) => (
                        <li
                          key={alt.id}
                          className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-1 text-sm"
                        >
                          <div className="flex items-center gap-2 min-w-0">
                            {alt.type === 'mode_ack' ? (
                              <CheckCircle2 className="w-4 h-4 text-teal-700 shrink-0" />
                            ) : (
                              <ShieldAlert className="w-4 h-4 text-red-700 shrink-0" />
                            )}
                            <span className="text-slate-800 truncate sm:whitespace-normal">
                              {alt.detail}
                            </span>
                          </div>
                          <span className="text-xs text-slate-500 font-mono tabular-nums shrink-0 pl-6 sm:pl-0">
                            {formatTimestamp(alt.createdAt)}
                          </span>
                        </li>
                      ))}
                    </ul>
                  )}
                </section>
              </>
            ))}

          {/* STUDENTS TAB */}
          {tab === 'students' && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
              <section className="lg:col-span-5 bg-white border border-slate-200 rounded-2xl p-5">
                <h2 className="text-base font-semibold text-slate-900">Thêm hồ sơ học sinh</h2>
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    runAction(async () => {
                      const newId = await createStudent(uid, {
                        name: newStName,
                        grade: newStGrade,
                        accessCode: newStCode,
                        avatarColor: newStColor,
                      });
                      onSelectStudent(newId);
                      setNewStName('');
                      setNewStGrade('');
                      setNewStCode('');
                    }, 'Đã thêm học sinh mới.');
                  }}
                  className="mt-4 space-y-3.5"
                >
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Tên học sinh
                    </label>
                    <input
                      type="text"
                      required
                      maxLength={LIMITS.studentName}
                      value={newStName}
                      onChange={(e) => setNewStName(e.target.value)}
                      placeholder="VD: Minh Anh"
                      className="w-full min-h-[42px] rounded-lg border border-slate-300 px-3 text-sm focus:border-teal-700 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">Lớp</label>
                    <input
                      type="text"
                      maxLength={LIMITS.grade}
                      value={newStGrade}
                      onChange={(e) => setNewStGrade(e.target.value)}
                      placeholder="VD: Lớp 7B"
                      className="w-full min-h-[42px] rounded-lg border border-slate-300 px-3 text-sm focus:border-teal-700 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Mã học sinh (4–12 chữ/số)
                    </label>
                    <input
                      type="text"
                      required
                      maxLength={12}
                      value={newStCode}
                      onChange={(e) =>
                        setNewStCode(e.target.value.replace(/[^a-zA-Z0-9]/g, ''))
                      }
                      placeholder="VD: 2026"
                      className="w-full min-h-[42px] rounded-lg border border-slate-300 px-3 text-sm font-mono focus:border-teal-700 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1.5">
                      Màu nhận diện
                    </label>
                    <div className="flex gap-2">
                      {AVATAR_COLORS.map((hex) => (
                        <button
                          key={hex}
                          type="button"
                          onClick={() => setNewStColor(hex)}
                          aria-label={`Màu ${hex}`}
                          className={`w-8 h-8 rounded-full transition-transform ${
                            newStColor === hex ? 'ring-2 ring-offset-2 ring-slate-900 scale-105' : ''
                          }`}
                          style={{ backgroundColor: hex }}
                        />
                      ))}
                    </div>
                  </div>
                  <button
                    type="submit"
                    disabled={busy}
                    className="w-full min-h-[44px] rounded-lg bg-teal-700 text-white text-sm font-medium inline-flex items-center justify-center gap-1.5 hover:bg-teal-800 disabled:opacity-60"
                  >
                    <Plus className="w-4 h-4" />
                    Tạo hồ sơ học sinh
                  </button>
                </form>
              </section>

              <section className="lg:col-span-7 bg-white border border-slate-200 rounded-2xl p-5">
                <h2 className="text-base font-semibold text-slate-900">
                  Danh sách học sinh ({students.length})
                </h2>
                {students.length === 0 ? (
                  <p className="py-10 text-sm text-slate-500 text-center">
                    Chưa có học sinh nào trong tài khoản gia đình.
                  </p>
                ) : (
                  <ul className="divide-y divide-slate-100 mt-3">
                    {students.map((st) => (
                      <li
                        key={st.id}
                        className="py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                      >
                        <div className="flex items-center gap-3.5 min-w-0">
                          <div
                            className="w-10 h-10 rounded-xl text-white font-semibold flex items-center justify-center shrink-0"
                            style={{ backgroundColor: st.avatarColor }}
                          >
                            {st.name.slice(0, 1).toUpperCase()}
                          </div>
                          <div className="min-w-0">
                            <p className="text-sm font-semibold text-slate-900 truncate">
                              {st.name}
                            </p>
                            <p className="text-xs text-slate-500">
                              {st.grade || 'Chưa ghi lớp'} · Mã:{' '}
                              <span className="font-mono font-semibold text-slate-800">
                                {st.accessCode}
                              </span>
                            </p>
                          </div>
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          <button
                            type="button"
                            onClick={() => handleCopyAccess(st)}
                            className="min-h-[36px] px-3 rounded-lg border border-slate-300 bg-white text-xs font-medium text-slate-700 hover:bg-slate-50 inline-flex items-center gap-1.5"
                          >
                            <Copy className="w-3.5 h-3.5" />
                            {copiedId === st.id ? 'Đã chép' : 'Chép mã'}
                          </button>
                          <button
                            type="button"
                            onClick={() => onSelectStudent(st.id)}
                            className={`min-h-[36px] px-3 rounded-lg text-xs font-medium ${
                              selectedStudent?.id === st.id
                                ? 'bg-teal-50 text-teal-800'
                                : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                            }`}
                          >
                            {selectedStudent?.id === st.id ? 'Đang quản lý' : 'Chọn'}
                          </button>
                          <button
                            type="button"
                            aria-label="Xóa học sinh"
                            onClick={() => {
                              runAction(
                                () => deleteStudent(uid, st.id),
                                `Đã xóa hồ sơ ${st.name}.`,
                              );
                            }}
                            className="min-w-[36px] min-h-[36px] flex items-center justify-center rounded-lg text-slate-400 hover:text-red-700 hover:bg-red-50"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
              </section>
            </div>
          )}

          {/* SCHEDULE & TIMETABLE TAB */}
          {tab === 'schedule' &&
            (!selectedStudent ? (
              noStudentGuard
            ) : (
              <div className="space-y-6">
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
                  <section className="lg:col-span-5 bg-white border border-slate-200 rounded-2xl p-5">
                    <h2 className="text-base font-semibold text-slate-900">
                      Đặt khung giờ mới
                    </h2>
                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        runAction(async () => {
                          await saveScheduleWindow(uid, selectedStudent.id, {
                            title: schTitle,
                            mode: schMode,
                            startTime: schStart,
                            endTime: schEnd,
                            days: schDays,
                            note: schNote,
                          });
                          setSchTitle('');
                          setSchNote('');
                        }, 'Đã lưu khung giờ.');
                      }}
                      className="mt-4 space-y-3.5"
                    >
                      <input
                        type="text"
                        required
                        maxLength={LIMITS.scheduleTitle}
                        value={schTitle}
                        onChange={(e) => setSchTitle(e.target.value)}
                        placeholder="Tên khung giờ (VD: Học buổi tối)"
                        className="w-full min-h-[42px] rounded-lg border border-slate-300 px-3 text-sm focus:border-teal-700 focus:outline-none"
                      />
                      <div className="grid grid-cols-3 gap-1.5 bg-slate-100 p-1 rounded-lg">
                        {(
                          [
                            { id: 'study', label: 'Giờ học' },
                            { id: 'break', label: 'Giải trí' },
                            { id: 'locked', label: 'Hết giờ' },
                          ] as { id: ScheduleMode; label: string }[]
                        ).map((m) => (
                          <button
                            key={m.id}
                            type="button"
                            onClick={() => setSchMode(m.id)}
                            className={`min-h-[36px] rounded-md text-xs font-medium transition-colors ${
                              schMode === m.id
                                ? 'bg-white text-slate-900 shadow-xs'
                                : 'text-slate-600 hover:text-slate-900'
                            }`}
                          >
                            {m.label}
                          </button>
                        ))}
                      </div>
                      <div className="grid grid-cols-2 gap-3">
                        <div>
                          <label className="block text-xs text-slate-600 mb-1">Bắt đầu</label>
                          <input
                            type="time"
                            required
                            value={schStart}
                            onChange={(e) => setSchStart(e.target.value)}
                            className="w-full min-h-[42px] rounded-lg border border-slate-300 px-3 text-sm font-mono tabular-nums focus:border-teal-700 focus:outline-none"
                          />
                        </div>
                        <div>
                          <label className="block text-xs text-slate-600 mb-1">Kết thúc</label>
                          <input
                            type="time"
                            required
                            value={schEnd}
                            onChange={(e) => setSchEnd(e.target.value)}
                            className="w-full min-h-[42px] rounded-lg border border-slate-300 px-3 text-sm font-mono tabular-nums focus:border-teal-700 focus:outline-none"
                          />
                        </div>
                      </div>
                      <div>
                        <label className="block text-xs text-slate-600 mb-1.5">Ngày áp dụng</label>
                        <div className="flex flex-wrap gap-1.5">
                          {[1, 2, 3, 4, 5, 6, 0].map((d) => (
                            <button
                              key={d}
                              type="button"
                              onClick={() => toggleDay(d)}
                              className={`min-w-[38px] min-h-[36px] rounded-lg text-xs font-medium border transition-colors ${
                                schDays.includes(d)
                                  ? 'bg-teal-700 text-white border-teal-700'
                                  : 'bg-white text-slate-600 border-slate-300'
                              }`}
                            >
                              {WEEKDAYS_SHORT[d]}
                            </button>
                          ))}
                        </div>
                      </div>
                      <input
                        type="text"
                        maxLength={LIMITS.scheduleNote}
                        value={schNote}
                        onChange={(e) => setSchNote(e.target.value)}
                        placeholder={
                          schMode === 'study'
                            ? 'Lời nhắc chuẩn bị (VD: Sách Toán, bút, nước uống)'
                            : 'Ghi chú ngắn (không bắt buộc)'
                        }
                        className="w-full min-h-[42px] rounded-lg border border-slate-300 px-3 text-sm focus:border-teal-700 focus:outline-none"
                      />
                      <p className="text-[11px] text-slate-500 leading-relaxed">
                        Mọi khung giờ học và giải trí sau khi thêm sẽ tự động hiển thị đồng hồ đếm ngược bên phía học sinh. Với giờ học, hệ thống tự động nhắc chuẩn bị trước giờ bắt đầu kèm lời dặn trong mục ghi chú.
                      </p>
                      <button
                        type="submit"
                        disabled={busy}
                        className="w-full min-h-[44px] rounded-lg bg-teal-700 text-white text-sm font-medium hover:bg-teal-800 disabled:opacity-60"
                      >
                        Thêm khung giờ
                      </button>
                    </form>
                  </section>

                  <section className="lg:col-span-7 bg-white border border-slate-200 rounded-2xl p-5">
                    <h2 className="text-base font-semibold text-slate-900">
                      Các khung giờ của {selectedStudent.name}
                    </h2>
                    {schedules.length === 0 ? (
                      <p className="py-8 text-sm text-slate-500 text-center">
                        Chưa có khung giờ nào. Ngoài khung giờ mở, máy học sinh sẽ tự động khóa.
                      </p>
                    ) : (
                      <ul className="divide-y divide-slate-100 mt-3">
                        {schedules.map((sch) => {
                          const isActiveNow = isWindowActiveAt(sch, now);
                          const activeSec = isActiveNow ? secondsUntilTime(sch.endTime, now) : null;
                          const nextInfo = isActiveNow ? null : findNextScheduleStart([sch], now);
                          return (
                            <li
                              key={sch.id}
                              className="py-3.5 flex items-center justify-between gap-3"
                            >
                              <div className="min-w-0 flex-1">
                                <p className="text-sm font-semibold text-slate-900">{sch.title}</p>
                                <p className="text-xs text-slate-500 mt-0.5">
                                  {modeLabel(sch.mode)} ·{' '}
                                  <span className="font-mono tabular-nums text-slate-800">
                                    {sch.startTime}–{sch.endTime}
                                  </span>{' '}
                                  · {sch.days.map((d) => WEEKDAYS_SHORT[d]).join(', ')}
                                </p>
                                {sch.note && (
                                  <p className="text-xs text-slate-600 mt-0.5 truncate">
                                    Nhắc: {sch.note}
                                  </p>
                                )}
                              </div>
                              <div className="flex items-center gap-2 shrink-0">
                                {isActiveNow && activeSec !== null ? (
                                  <div className="text-right">
                                    <p
                                      className={`text-[10px] font-medium ${
                                        sch.mode === 'break' ? 'text-amber-800' : 'text-teal-700'
                                      }`}
                                    >
                                      Đang diễn ra
                                    </p>
                                    <p
                                      className={`font-mono text-xs font-semibold tabular-nums ${
                                        sch.mode === 'break' ? 'text-amber-900' : 'text-teal-800'
                                      }`}
                                    >
                                      Còn {formatCountdown(activeSec)}
                                    </p>
                                  </div>
                                ) : nextInfo ? (
                                  <div className="text-right">
                                    <p className="text-[10px] text-slate-500">
                                      Mở {formatDayOffsetLabel(nextInfo.dayOffset)}
                                    </p>
                                    <p className="font-mono text-xs font-semibold text-slate-700 tabular-nums">
                                      {formatCountdown(nextInfo.seconds)}
                                    </p>
                                  </div>
                                ) : null}
                                <button
                                  type="button"
                                  aria-label="Xóa khung giờ"
                                  onClick={() =>
                                    runAction(
                                      () => deleteScheduleWindow(uid, selectedStudent.id, sch.id),
                                      'Đã xóa khung giờ.',
                                    )
                                  }
                                  className="min-w-[36px] min-h-[36px] flex items-center justify-center rounded-lg text-slate-400 hover:text-red-700 hover:bg-red-50 shrink-0"
                                >
                                  <Trash2 className="w-4 h-4" />
                                </button>
                              </div>
                            </li>
                          );
                        })}
                      </ul>
                    )}
                  </section>
                </div>

                {/* Weekly Subject Timetable */}
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
                  <section className="lg:col-span-5 bg-white border border-slate-200 rounded-2xl p-5">
                    <h2 className="text-base font-semibold text-slate-900">
                      Thêm tiết thời khóa biểu
                    </h2>
                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        runAction(async () => {
                          await saveTimetableEntry(uid, selectedStudent.id, {
                            dayOfWeek: ttDay,
                            startTime: ttStart,
                            endTime: ttEnd,
                            subject: ttSubject,
                            note: ttNote,
                          });
                          setTtSubject('');
                          setTtNote('');
                        }, 'Đã thêm tiết vào thời khóa biểu.');
                      }}
                      className="mt-4 space-y-3"
                    >
                      <select
                        value={ttDay}
                        onChange={(e) => setTtDay(Number(e.target.value))}
                        className="w-full min-h-[42px] rounded-lg border border-slate-300 bg-white px-3 text-sm focus:border-teal-700 focus:outline-none"
                      >
                        {[1, 2, 3, 4, 5, 6, 0].map((d) => (
                          <option key={d} value={d}>
                            {WEEKDAYS_FULL[d]}
                          </option>
                        ))}
                      </select>
                      <div className="grid grid-cols-2 gap-3">
                        <input
                          type="time"
                          required
                          value={ttStart}
                          onChange={(e) => setTtStart(e.target.value)}
                          className="w-full min-h-[42px] rounded-lg border border-slate-300 px-3 text-sm font-mono tabular-nums"
                        />
                        <input
                          type="time"
                          required
                          value={ttEnd}
                          onChange={(e) => setTtEnd(e.target.value)}
                          className="w-full min-h-[42px] rounded-lg border border-slate-300 px-3 text-sm font-mono tabular-nums"
                        />
                      </div>
                      <input
                        type="text"
                        required
                        maxLength={LIMITS.subject}
                        value={ttSubject}
                        onChange={(e) => setTtSubject(e.target.value)}
                        placeholder="Tên môn học (VD: Toán học)"
                        className="w-full min-h-[42px] rounded-lg border border-slate-300 px-3 text-sm focus:border-teal-700 focus:outline-none"
                      />
                      <input
                        type="text"
                        maxLength={LIMITS.timetableNote}
                        value={ttNote}
                        onChange={(e) => setTtNote(e.target.value)}
                        placeholder="Nội dung / dặn dò (không bắt buộc)"
                        className="w-full min-h-[42px] rounded-lg border border-slate-300 px-3 text-sm focus:border-teal-700 focus:outline-none"
                      />
                      <button
                        type="submit"
                        disabled={busy}
                        className="w-full min-h-[44px] rounded-lg bg-slate-900 text-white text-sm font-medium hover:bg-slate-800 disabled:opacity-60"
                      >
                        Lưu vào thời khóa biểu
                      </button>
                    </form>
                  </section>

                  <section className="lg:col-span-7 bg-white border border-slate-200 rounded-2xl p-5">
                    <h2 className="text-base font-semibold text-slate-900">
                      Thời khóa biểu tuần ({timetable.length} tiết)
                    </h2>
                    {timetable.length === 0 ? (
                      <p className="py-8 text-sm text-slate-500 text-center">
                        Chưa có tiết học nào.
                      </p>
                    ) : (
                      <ul className="divide-y divide-slate-100 mt-3 max-h-[380px] overflow-y-auto">
                        {[...timetable]
                          .sort((a, b) => a.dayOfWeek - b.dayOfWeek || a.startTime.localeCompare(b.startTime))
                          .map((entry) => (
                            <li
                              key={entry.id}
                              className="py-3 flex items-center justify-between gap-3"
                            >
                              <div className="min-w-0">
                                <p className="text-sm font-semibold text-slate-900">
                                  {entry.subject}
                                </p>
                                <p className="text-xs text-slate-500 mt-0.5">
                                  {WEEKDAYS_FULL[entry.dayOfWeek]} ·{' '}
                                  <span className="font-mono tabular-nums">
                                    {entry.startTime}–{entry.endTime}
                                  </span>
                                  {entry.note ? ` · ${entry.note}` : ''}
                                </p>
                              </div>
                              <button
                                type="button"
                                aria-label="Xóa tiết"
                                onClick={() =>
                                  runAction(
                                    () => deleteTimetableEntry(uid, selectedStudent.id, entry.id),
                                    'Đã xóa tiết học.',
                                  )
                                }
                                className="min-w-[36px] min-h-[36px] flex items-center justify-center rounded-lg text-slate-400 hover:text-red-700 hover:bg-red-50 shrink-0"
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            </li>
                          ))}
                      </ul>
                    )}
                  </section>
                </div>
              </div>
            ))}

          {/* LESSONS & FILE TRANSFER TAB */}
          {tab === 'lessons' &&
            (!selectedStudent ? (
              noStudentGuard
            ) : (
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
                <section className="lg:col-span-5 bg-white border border-slate-200 rounded-2xl p-5">
                  <h2 className="text-base font-semibold text-slate-900">
                    Gửi bài học & file vào máy {selectedStudent.name}
                  </h2>
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      runAction(async () => {
                        await sendLessonWithOptionalFile(uid, selectedStudent.id, {
                          title: lesTitle,
                          subject: lesSubject,
                          content: lesContent,
                          externalUrl: lesUrl,
                          file: lesFile,
                        });
                        setLesTitle('');
                        setLesSubject('');
                        setLesContent('');
                        setLesUrl('');
                        setLesFile(null);
                      }, 'Đã gửi bài học tới máy học sinh.');
                    }}
                    className="mt-4 space-y-3.5"
                  >
                    <input
                      type="text"
                      required
                      maxLength={LIMITS.lessonTitle}
                      value={lesTitle}
                      onChange={(e) => setLesTitle(e.target.value)}
                      placeholder="Tiêu đề bài học"
                      className="w-full min-h-[42px] rounded-lg border border-slate-300 px-3 text-sm focus:border-teal-700 focus:outline-none"
                    />
                    <input
                      type="text"
                      maxLength={LIMITS.taskSubject}
                      value={lesSubject}
                      onChange={(e) => setLesSubject(e.target.value)}
                      placeholder="Môn học (VD: Ngữ văn, Toán)"
                      className="w-full min-h-[42px] rounded-lg border border-slate-300 px-3 text-sm focus:border-teal-700 focus:outline-none"
                    />
                    <textarea
                      rows={4}
                      maxLength={LIMITS.lessonContent}
                      value={lesContent}
                      onChange={(e) => setLesContent(e.target.value)}
                      placeholder="Nội dung hướng dẫn, câu hỏi hoặc ghi chú bài học..."
                      className="w-full rounded-lg border border-slate-300 p-3 text-sm focus:border-teal-700 focus:outline-none"
                    />
                    <input
                      type="text"
                      maxLength={LIMITS.url}
                      value={lesUrl}
                      onChange={(e) => setLesUrl(e.target.value)}
                      placeholder="Link tài liệu lớn / Google Drive (không bắt buộc)"
                      className="w-full min-h-[42px] rounded-lg border border-slate-300 px-3 text-sm font-mono focus:border-teal-700 focus:outline-none"
                    />

                    <label className="block rounded-xl border border-dashed border-slate-300 bg-slate-50 p-4 text-center cursor-pointer hover:border-teal-700 hover:bg-teal-50/30 transition-colors">
                      <input
                        type="file"
                        className="sr-only"
                        accept="image/*,.pdf,.txt,.md,.csv,.doc,.docx"
                        onChange={(e) => {
                          const f = e.target.files?.[0] || null;
                          if (f && f.size > LIMITS.maxFileBytes) {
                            notify(
                              'err',
                              'Tệp đính kèm trực tiếp tối đa 500 KB. Với video/PDF lớn, hãy dán link Google Drive ở trên.',
                            );
                            e.target.value = '';
                            return;
                          }
                          setLesFile(f);
                        }}
                      />
                      <Upload className="w-5 h-5 text-teal-700 mx-auto" />
                      <p className="mt-1.5 text-xs font-medium text-slate-800">
                        {lesFile ? `${lesFile.name} (${formatFileSize(lesFile.size)})` : 'Chọn tệp ảnh, PDF, TXT (tối đa 500 KB)'}
                      </p>
                      <p className="mt-0.5 text-[11px] text-slate-500">
                        Đồng bộ thẳng vào tab Bài học trên máy học sinh
                      </p>
                    </label>

                    <button
                      type="submit"
                      disabled={busy}
                      className="w-full min-h-[44px] rounded-lg bg-teal-700 text-white text-sm font-medium inline-flex items-center justify-center gap-2 hover:bg-teal-800 disabled:opacity-60"
                    >
                      {busy && <Loader2 className="w-4 h-4 animate-spin" />}
                      Gửi bài học ngay
                    </button>
                  </form>
                </section>

                <section className="lg:col-span-7 bg-white border border-slate-200 rounded-2xl p-5">
                  <h2 className="text-base font-semibold text-slate-900">
                    Bài học đã gửi ({lessons.length})
                  </h2>
                  {lessons.length === 0 ? (
                    <p className="py-10 text-sm text-slate-500 text-center">
                      Chưa gửi bài học nào cho {selectedStudent.name}.
                    </p>
                  ) : (
                    <ul className="divide-y divide-slate-100 mt-3">
                      {lessons.map((les) => (
                        <li key={les.id} className="py-4 space-y-2">
                          <div className="flex items-start justify-between gap-3">
                            <div className="min-w-0">
                              <p className="text-sm font-semibold text-slate-900">{les.title}</p>
                              <p className="text-xs text-slate-500 mt-0.5">
                                {les.subject || 'Bài học'} · {formatTimestamp(les.createdAt)}
                              </p>
                            </div>
                            <button
                              type="button"
                              aria-label="Xóa bài học"
                              onClick={() =>
                                runAction(
                                  () => deleteLesson(uid, selectedStudent.id, les.id),
                                  'Đã xóa bài học.',
                                )
                              }
                              className="min-w-[36px] min-h-[36px] flex items-center justify-center rounded-lg text-slate-400 hover:text-red-700 hover:bg-red-50 shrink-0"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </div>
                          {les.content && (
                            <p className="text-xs text-slate-600 line-clamp-3 leading-relaxed">
                              {les.content}
                            </p>
                          )}
                          <div className="flex flex-wrap gap-2">
                            {les.hasFile && (
                              <button
                                type="button"
                                onClick={async () => {
                                  try {
                                    const blob = await fetchLessonFileBlob(
                                      uid,
                                      selectedStudent.id,
                                      les.id,
                                      les.fileMime,
                                    );
                                    const url = URL.createObjectURL(blob);
                                    setViewer({
                                      kind: 'blob',
                                      title: les.title,
                                      subtitle: `${les.fileName} · ${formatFileSize(les.fileSize)}`,
                                      url,
                                      mime: les.fileMime,
                                      fileName: les.fileName,
                                      onDownload: () => {
                                        const a = document.createElement('a');
                                        a.href = url;
                                        a.download = les.fileName;
                                        a.click();
                                      },
                                    });
                                  } catch (e) {
                                    notify(
                                      'err',
                                      e instanceof Error ? e.message : 'Không mở được tệp.',
                                    );
                                  }
                                }}
                                className="px-3 py-1.5 rounded-lg bg-slate-100 text-xs font-medium text-slate-800 hover:bg-slate-200 inline-flex items-center gap-1.5"
                              >
                                <Paperclip className="w-3.5 h-3.5 text-teal-700" />
                                {les.fileName}
                              </button>
                            )}
                            {les.externalUrl && (
                              <button
                                type="button"
                                onClick={() =>
                                  setViewer({
                                    kind: 'url',
                                    title: les.title,
                                    url: les.externalUrl,
                                  })
                                }
                                className="px-3 py-1.5 rounded-lg bg-teal-50 text-xs font-medium text-teal-800 hover:bg-teal-100"
                              >
                                Xem liên kết
                              </button>
                            )}
                          </div>
                        </li>
                      ))}
                    </ul>
                  )}
                </section>
              </div>
            ))}

          {/* STUDY & ENTERTAINMENT LINKS TAB */}
          {tab === 'links' &&
            (!selectedStudent ? (
              noStudentGuard
            ) : (
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
                <section className="lg:col-span-5 bg-white border border-slate-200 rounded-2xl p-5">
                  <h2 className="text-base font-semibold text-slate-900">
                    Thêm trang web được phép mở
                  </h2>
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      runAction(async () => {
                        await saveWebLink(uid, selectedStudent.id, {
                          title: lnkTitle,
                          url: lnkUrl,
                          category: lnkCategory,
                          description: lnkDesc,
                        });
                        setLnkTitle('');
                        setLnkUrl('');
                        setLnkDesc('');
                      }, 'Đã thêm liên kết.');
                    }}
                    className="mt-4 space-y-3.5"
                  >
                    <div className="grid grid-cols-2 gap-1.5 bg-slate-100 p-1 rounded-lg">
                      <button
                        type="button"
                        onClick={() => setLnkCategory('study')}
                        className={`min-h-[38px] rounded-md text-xs font-medium inline-flex items-center justify-center gap-1.5 ${
                          lnkCategory === 'study'
                            ? 'bg-white text-slate-900 shadow-xs'
                            : 'text-slate-600'
                        }`}
                      >
                        <Globe className="w-3.5 h-3.5" />
                        Học tập
                      </button>
                      <button
                        type="button"
                        onClick={() => setLnkCategory('entertainment')}
                        className={`min-h-[38px] rounded-md text-xs font-medium inline-flex items-center justify-center gap-1.5 ${
                          lnkCategory === 'entertainment'
                            ? 'bg-white text-slate-900 shadow-xs'
                            : 'text-slate-600'
                        }`}
                      >
                        <Film className="w-3.5 h-3.5" />
                        Giải trí
                      </button>
                    </div>
                    <input
                      type="text"
                      required
                      maxLength={LIMITS.linkTitle}
                      value={lnkTitle}
                      onChange={(e) => setLnkTitle(e.target.value)}
                      placeholder={lnkCategory === 'study' ? 'VD: Khan Academy' : 'VD: YouTube Khoa học'}
                      className="w-full min-h-[42px] rounded-lg border border-slate-300 px-3 text-sm focus:border-teal-700 focus:outline-none"
                    />
                    <input
                      type="text"
                      required
                      maxLength={LIMITS.url}
                      value={lnkUrl}
                      onChange={(e) => setLnkUrl(e.target.value)}
                      placeholder="https://..."
                      className="w-full min-h-[42px] rounded-lg border border-slate-300 px-3 text-sm font-mono focus:border-teal-700 focus:outline-none"
                    />
                    <input
                      type="text"
                      maxLength={LIMITS.linkDescription}
                      value={lnkDesc}
                      onChange={(e) => setLnkDesc(e.target.value)}
                      placeholder="Mô tả ngắn (không bắt buộc)"
                      className="w-full min-h-[42px] rounded-lg border border-slate-300 px-3 text-sm focus:border-teal-700 focus:outline-none"
                    />
                    <button
                      type="submit"
                      disabled={busy}
                      className="w-full min-h-[44px] rounded-lg bg-teal-700 text-white text-sm font-medium hover:bg-teal-800 disabled:opacity-60"
                    >
                      Lưu liên kết
                    </button>
                  </form>
                </section>

                <section className="lg:col-span-7 space-y-4">
                  {(['study', 'entertainment'] as LinkCategory[]).map((cat) => {
                    const filtered = links.filter((l) => l.category === cat);
                    return (
                      <div
                        key={cat}
                        className="bg-white border border-slate-200 rounded-2xl p-5"
                      >
                        <h3 className="text-base font-semibold text-slate-900">
                          {cat === 'study' ? 'Trang web học tập' : 'Thư mục giải trí (chỉ mở giờ giải trí)'}{' '}
                          <span className="text-xs font-normal text-slate-500">
                            ({filtered.length})
                          </span>
                        </h3>
                        {filtered.length === 0 ? (
                          <p className="py-5 text-sm text-slate-500">Chưa có liên kết nào.</p>
                        ) : (
                          <ul className="divide-y divide-slate-100 mt-2">
                            {filtered.map((lnk) => (
                              <li
                                key={lnk.id}
                                className="py-3 flex items-center justify-between gap-3"
                              >
                                <button
                                  type="button"
                                  onClick={() =>
                                    setViewer({
                                      kind: 'url',
                                      title: lnk.title,
                                      subtitle: lnk.url,
                                      url: lnk.url,
                                    })
                                  }
                                  className="min-w-0 text-left flex-1 hover:opacity-80"
                                >
                                  <p className="text-sm font-semibold text-slate-900 truncate">
                                    {lnk.title}
                                  </p>
                                  <p className="text-xs font-mono text-teal-700 truncate">
                                    {lnk.url}
                                  </p>
                                </button>
                                <button
                                  type="button"
                                  aria-label="Xóa liên kết"
                                  onClick={() =>
                                    runAction(
                                      () => deleteWebLink(uid, selectedStudent.id, lnk.id),
                                      'Đã xóa liên kết.',
                                    )
                                  }
                                  className="min-w-[36px] min-h-[36px] flex items-center justify-center rounded-lg text-slate-400 hover:text-red-700 hover:bg-red-50 shrink-0"
                                >
                                  <Trash2 className="w-4 h-4" />
                                </button>
                              </li>
                            ))}
                          </ul>
                        )}
                      </div>
                    );
                  })}
                </section>
              </div>
            ))}

          {/* TASKS TAB */}
          {tab === 'tasks' &&
            (!selectedStudent ? (
              noStudentGuard
            ) : (
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
                <section className="lg:col-span-5 bg-white border border-slate-200 rounded-2xl p-5">
                  <h2 className="text-base font-semibold text-slate-900">Giao việc cần làm</h2>
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      runAction(async () => {
                        await saveTask(uid, selectedStudent.id, {
                          title: taskTitle,
                          subject: taskSubject,
                          dueTime: taskDue,
                        });
                        setTaskTitle('');
                        setTaskSubject('');
                        setTaskDue('');
                      }, 'Đã giao việc mới.');
                    }}
                    className="mt-4 space-y-3"
                  >
                    <input
                      type="text"
                      required
                      maxLength={LIMITS.taskTitle}
                      value={taskTitle}
                      onChange={(e) => setTaskTitle(e.target.value)}
                      placeholder="Nội dung việc cần làm"
                      className="w-full min-h-[42px] rounded-lg border border-slate-300 px-3 text-sm focus:border-teal-700 focus:outline-none"
                    />
                    <input
                      type="text"
                      maxLength={LIMITS.taskSubject}
                      value={taskSubject}
                      onChange={(e) => setTaskSubject(e.target.value)}
                      placeholder="Môn học (VD: Toán)"
                      className="w-full min-h-[42px] rounded-lg border border-slate-300 px-3 text-sm focus:border-teal-700 focus:outline-none"
                    />
                    <input
                      type="text"
                      maxLength={LIMITS.dueTime}
                      value={taskDue}
                      onChange={(e) => setTaskDue(e.target.value)}
                      placeholder="Hạn hoàn thành (VD: 20:00 hôm nay)"
                      className="w-full min-h-[42px] rounded-lg border border-slate-300 px-3 text-sm focus:border-teal-700 focus:outline-none"
                    />
                    <button
                      type="submit"
                      disabled={busy}
                      className="w-full min-h-[44px] rounded-lg bg-teal-700 text-white text-sm font-medium hover:bg-teal-800 disabled:opacity-60"
                    >
                      Thêm vào danh sách
                    </button>
                  </form>
                </section>

                <section className="lg:col-span-7 bg-white border border-slate-200 rounded-2xl p-5">
                  <h2 className="text-base font-semibold text-slate-900">
                    Tiến độ của {selectedStudent.name} ({completedTasks}/{tasks.length})
                  </h2>
                  {tasks.length === 0 ? (
                    <p className="py-10 text-sm text-slate-500 text-center">
                      Chưa giao việc cần làm nào.
                    </p>
                  ) : (
                    <ul className="divide-y divide-slate-100 mt-3">
                      {tasks.map((task) => (
                        <li
                          key={task.id}
                          className="py-3.5 flex items-center justify-between gap-3"
                        >
                          <button
                            type="button"
                            onClick={() =>
                              toggleTaskCompleted(uid, selectedStudent.id, task.id, !task.completed)
                            }
                            className="flex items-start gap-3 text-left min-w-0 flex-1"
                          >
                            {task.completed ? (
                              <CheckCircle2 className="w-5 h-5 text-teal-700 shrink-0 mt-0.5" />
                            ) : (
                              <Circle className="w-5 h-5 text-slate-300 shrink-0 mt-0.5" />
                            )}
                            <div className="min-w-0">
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
                          <button
                            type="button"
                            aria-label="Xóa việc"
                            onClick={() =>
                              runAction(
                                () => deleteTask(uid, selectedStudent.id, task.id),
                                'Đã xóa công việc.',
                              )
                            }
                            className="min-w-[36px] min-h-[36px] flex items-center justify-center rounded-lg text-slate-400 hover:text-red-700 hover:bg-red-50 shrink-0"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}
                </section>
              </div>
            ))}

          {/* CHAT TAB */}
          {tab === 'chat' &&
            (!selectedStudent ? (
              noStudentGuard
            ) : (
              <ChatPanel
                messages={messages}
                role="parent"
                senderName="Phụ huynh"
                peerLabel={selectedStudent.name}
                quickReplies={[
                  'Đã đến giờ học rồi, con ngồi vào bàn nhé!',
                  'Làm xong bài nhớ chụp ảnh gửi cho bố/mẹ.',
                  'Giỏi lắm! Bố/mẹ mở giờ giải trí cho con rồi nhé.',
                ]}
                onSend={(text) =>
                  sendChatMessage(uid, selectedStudent.id, 'parent', 'Phụ huynh', text)
                }
              />
            ))}

          {/* SETTINGS & REAL OS KIOSK GUIDE TAB */}
          {tab === 'settings' && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
              <section className="lg:col-span-6 bg-white border border-slate-200 rounded-2xl p-5">
                <h2 className="text-base font-semibold text-slate-900">
                  Cài đặt tài khoản & khóa tập trung
                </h2>
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    runAction(
                      () =>
                        createOrUpdateFamily(
                          uid,
                          {
                            familyName: setFamilyName,
                            parentPin: setParentPin,
                            kioskStrictMode: setKioskStrict,
                            lockMessage: setLockMsg,
                          },
                          false,
                        ),
                      'Đã lưu cài đặt gia đình.',
                    );
                  }}
                  className="mt-4 space-y-4"
                >
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Tên gia đình
                    </label>
                    <input
                      type="text"
                      required
                      maxLength={LIMITS.familyName}
                      value={setFamilyName}
                      onChange={(e) => setSetFamilyName(e.target.value)}
                      className="w-full min-h-[42px] rounded-lg border border-slate-300 px-3 text-sm focus:border-teal-700 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Mã PIN phụ huynh (4–8 chữ số)
                    </label>
                    <input
                      type="text"
                      required
                      inputMode="numeric"
                      maxLength={8}
                      value={setParentPin}
                      onChange={(e) =>
                        setSetParentPin(e.target.value.replace(/[^0-9]/g, ''))
                      }
                      className="w-full min-h-[42px] rounded-lg border border-slate-300 px-3 text-sm font-mono tabular-nums focus:border-teal-700 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Lời nhắn hiển thị khi hết giờ mở máy
                    </label>
                    <textarea
                      rows={3}
                      maxLength={LIMITS.lockMessage}
                      value={setLockMsg}
                      onChange={(e) => setSetLockMsg(e.target.value)}
                      className="w-full rounded-lg border border-slate-300 p-3 text-sm focus:border-teal-700 focus:outline-none"
                    />
                  </div>
                  <label className="flex items-start gap-3 p-3.5 rounded-xl bg-slate-50 border border-slate-200 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={setKioskStrict}
                      onChange={(e) => setSetKioskStrict(e.target.checked)}
                      className="mt-0.5 w-4 h-4 accent-teal-700"
                    />
                    <span className="text-xs text-slate-700 leading-relaxed">
                      <strong className="text-slate-900">Bật khóa tập trung nghiêm ngặt</strong>
                      <br />
                      Tự động nhắc toàn màn hình, cảnh báo khi học sinh rời ứng dụng/tab và gửi thông báo trực tiếp về máy phụ huynh.
                    </span>
                  </label>
                  <button
                    type="submit"
                    disabled={busy}
                    className="w-full min-h-[44px] rounded-lg bg-teal-700 text-white text-sm font-medium hover:bg-teal-800 disabled:opacity-60"
                  >
                    Lưu cài đặt
                  </button>
                </form>

                <div className="mt-5 pt-5 border-t border-slate-200 flex items-center justify-between gap-3">
                  <span className="text-xs text-slate-600">Cài ứng dụng lên màn hình chính</span>
                  <PWAInstallButton compact />
                </div>
              </section>

              <section className="lg:col-span-6 space-y-6">
                {/* Notification settings */}
                <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-3">
                  <div className="flex items-center gap-2 text-base font-semibold text-slate-900">
                    <BellRing className="w-4 h-4 text-teal-700" />
                    Thông báo tin nhắn & rời ứng dụng
                  </div>
                  <p className="text-xs text-slate-600 leading-relaxed">
                    Nhận chuông báo và thông báo nổi ngay lập tức khi học sinh gửi tin nhắn, hạ tab, chuyển ứng dụng khác hoặc thoát toàn màn hình.
                  </p>
                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    {notifPerm === 'granted' ? (
                      <span className="text-xs font-medium text-teal-800">
                        Đang bật thông báo trên thiết bị này
                      </span>
                    ) : notifPerm === 'denied' ? (
                      <span className="text-xs font-medium text-red-700">
                        Trình duyệt đang chặn thông báo — mở biểu tượng ổ khóa trên thanh địa chỉ để cho phép.
                      </span>
                    ) : notifPerm === 'unsupported' ? (
                      <span className="text-xs text-slate-500">
                        Trình duyệt này chỉ hỗ trợ thông báo nổi bên trong ứng dụng.
                      </span>
                    ) : (
                      <button
                        type="button"
                        onClick={async () => {
                          const res = await requestNotificationPermission();
                          setNotifPerm(res);
                        }}
                        className="min-h-[40px] px-4 rounded-lg bg-teal-700 text-white text-xs font-medium hover:bg-teal-800"
                      >
                        Cho phép thông báo hệ thống
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        playGentleChime('alert');
                        pushToast({
                          kind: 'alert',
                          title: 'Thông báo thử nghiệm',
                          body: 'Chuông báo và thông báo nổi trên máy phụ huynh đang hoạt động tốt.',
                        });
                        showSystemNotification({
                          title: 'HọcCùngCon · Thông báo thử',
                          body: 'Bạn sẽ nhận cảnh báo như thế này khi học sinh nhắn tin hoặc rời ứng dụng.',
                          tag: 'test-notif',
                        });
                      }}
                      className="min-h-[40px] px-3.5 rounded-lg border border-slate-300 bg-white text-xs font-medium text-slate-700 hover:bg-slate-50"
                    >
                      Gửi thông báo thử
                    </button>
                  </div>
                </div>

                {/* Android APK Packaging & Distribution */}
                <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-4">
                  <div className="flex items-center gap-2 text-base font-semibold text-slate-900">
                    <Package className="w-4 h-4 text-teal-700" />
                    Triển khai file APK cài lên Android
                  </div>
                  <p className="text-xs text-slate-600 leading-relaxed">
                    Ứng dụng đã đặt chế độ <strong>ẩn thanh địa chỉ (fullscreen / standalone)</strong>. Cách nhanh nhất không cần xuất APK: mở link bằng Chrome/Safari rồi nhấn nút <strong>Cài màn hình</strong> — ứng dụng sẽ mở toàn màn hình sạch đẹp ngay lập tức. Nếu muốn xuất file nhị phân <code className="font-mono">.apk</code> riêng để gửi qua máy khác, bạn có thể đóng gói bằng 1 trong 2 cách sau (sau khi tạo APK, điền mã vân tay <strong>SHA-256</strong> của khóa ký vào <code className="font-mono text-[11px]">.well-known/assetlinks.json</code> để Android ẩn luôn thanh URL Chrome bên trong APK):
                  </p>

                  <div className="rounded-xl bg-teal-50/60 border border-teal-200 p-4 space-y-2.5">
                    <p className="text-xs font-semibold text-teal-950">
                      Cách 1 (Không cần lập trình — khuyên dùng): PWABuilder.com
                    </p>
                    <ol className="text-xs text-teal-950/90 space-y-1.5 list-decimal list-inside leading-relaxed">
                      <li>Sao chép địa chỉ ứng dụng bên dưới và mở <strong>pwabuilder.com</strong>.</li>
                      <li>Dán đường dẫn → nhấn <strong>Start</strong> → chọn <strong>Package for stores</strong> → <strong>Android</strong>.</li>
                      <li>Chọn tạo khóa ký mới (Signing key) → nhấn <strong>Download</strong> để nhận file <strong>.apk</strong> (cài trực tiếp) và <strong>.aab</strong>.</li>
                      <li>Chép file <strong>.apk</strong> sang điện thoại Android và mở để cài đặt.</li>
                    </ol>
                    <div className="flex flex-wrap gap-2 pt-1">
                      <button
                        type="button"
                        onClick={async () => {
                          try {
                            await navigator.clipboard.writeText(window.location.origin);
                            notify('ok', 'Đã sao chép địa chỉ ứng dụng.');
                          } catch {
                            notify('err', 'Không sao chép được.');
                          }
                        }}
                        className="min-h-[36px] px-3 rounded-lg bg-teal-700 text-white text-xs font-medium inline-flex items-center gap-1.5 hover:bg-teal-800"
                      >
                        <Copy className="w-3.5 h-3.5" />
                        Chép link app
                      </button>
                      <a
                        href="/twa-manifest.json"
                        download="twa-manifest.json"
                        className="min-h-[36px] px-3 rounded-lg border border-teal-300 bg-white text-teal-900 text-xs font-medium inline-flex items-center gap-1.5 hover:bg-teal-50"
                      >
                        <Download className="w-3.5 h-3.5" />
                        Tải twa-manifest.json
                      </a>
                    </div>
                  </div>

                  <div className="rounded-xl bg-slate-50 border border-slate-200 p-4 space-y-2">
                    <p className="text-xs font-semibold text-slate-900">
                      Cách 2 (Dùng dòng lệnh Bubblewrap trên máy tính)
                    </p>
                    <pre className="p-2.5 rounded-lg bg-slate-900 text-slate-100 font-mono text-[11px] overflow-x-auto">
{`npm i -g @bubblewrap/cli
bubblewrap init --manifest ${window.location.origin}/manifest.webmanifest
bubblewrap build`}
                    </pre>
                    <button
                      type="button"
                      onClick={async () => {
                        try {
                          await navigator.clipboard.writeText(
                            `npm i -g @bubblewrap/cli\nbubblewrap init --manifest ${window.location.origin}/manifest.webmanifest\nbubblewrap build`,
                          );
                          notify('ok', 'Đã sao chép lệnh tạo APK.');
                        } catch {
                          notify('err', 'Không sao chép được.');
                        }
                      }}
                      className="text-xs font-medium text-teal-700 hover:underline inline-flex items-center gap-1"
                    >
                      <Copy className="w-3 h-3" />
                      Chép lệnh Bubblewrap
                    </button>
                  </div>
                </div>

                {/* Real OS Kiosk Guide */}
                <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-4">
                  <h2 className="text-base font-semibold text-slate-900">
                    Hướng dẫn khóa ứng dụng khác & tự mở khi khởi động
                  </h2>

                  <div className="rounded-xl bg-slate-50 border border-slate-200 p-4 space-y-2">
                    <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
                      <Smartphone className="w-4 h-4 text-teal-700" />
                      Trên điện thoại / máy tính bảng Android
                    </div>
                    <ol className="text-xs text-slate-700 space-y-1.5 list-decimal list-inside leading-relaxed">
                      <li>Mở app bằng Chrome và nhấn <strong>Cài app lên máy</strong> hoặc cài từ file <strong>.apk</strong> đã đóng gói ở trên.</li>
                      <li>Bật <strong>Cài đặt → Bảo mật → Ghim ứng dụng (App pinning)</strong> và yêu cầu mã PIN khi bỏ ghim.</li>
                      <li>Để tự mở lại khi khởi động và khóa app khác, dùng kèm <strong>Google Family Link</strong> hoặc <strong>Fully Kiosk Browser</strong>.</li>
                    </ol>
                  </div>

                  <div className="rounded-xl bg-slate-50 border border-slate-200 p-4 space-y-2">
                    <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
                      <Monitor className="w-4 h-4 text-teal-700" />
                      Trên máy tính Windows PC
                    </div>
                    <pre className="p-2.5 rounded-lg bg-slate-900 text-slate-100 font-mono text-[11px] overflow-x-auto">
                      {`msedge.exe --kiosk "${window.location.origin}" --edge-kiosk-type=fullscreen`}
                    </pre>
                    <p className="text-[11px] text-slate-500">
                      Đặt shortcut này vào <code className="font-mono">shell:startup</code> trên tài khoản Windows của con để tự mở khi bật máy.
                    </p>
                  </div>
                </div>
              </section>
            </div>
          )}
        </main>
      </div>

      {/* Mobile Bottom Nav */}
      <nav className="lg:hidden fixed bottom-0 left-0 right-0 z-30 h-16 bg-white/95 backdrop-blur-md border-t border-slate-200 grid grid-cols-5 items-center">
        {[
          { id: 'overview' as ParentTab, label: 'Tổng quan', icon: LayoutDashboard },
          { id: 'schedule' as ParentTab, label: 'Giờ học', icon: Calendar },
          { id: 'lessons' as ParentTab, label: 'Bài học', icon: BookOpen },
          { id: 'tasks' as ParentTab, label: 'Việc', icon: CheckSquare },
          { id: 'chat' as ParentTab, label: 'Nhắn tin', icon: MessageSquare },
        ].map((item) => {
          const Icon = item.icon;
          const active = tab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => selectTab(item.id)}
              className={`h-full flex flex-col items-center justify-center gap-0.5 text-[10px] font-medium ${
                active ? 'text-teal-700' : 'text-slate-500'
              }`}
            >
              <span className="relative">
                <Icon className="w-5 h-5" />
                {item.id === 'chat' && unreadMessages > 0 && (
                  <span className="absolute -top-1.5 -right-2 min-w-[16px] h-4 px-1 rounded-full bg-teal-700 text-white text-[10px] font-semibold flex items-center justify-center tabular-nums">
                    {unreadMessages > 9 ? '9+' : unreadMessages}
                  </span>
                )}
                {item.id === 'overview' && unreadAlerts > 0 && (
                  <span className="absolute -top-1.5 -right-2 min-w-[16px] h-4 px-1 rounded-full bg-red-700 text-white text-[10px] font-semibold flex items-center justify-center tabular-nums">
                    {unreadAlerts > 9 ? '9+' : unreadAlerts}
                  </span>
                )}
              </span>
              <span>{item.label}</span>
            </button>
          );
        })}
      </nav>

      <InAppViewer
        target={viewer}
        onClose={() => {
          if (viewer?.kind === 'blob' && viewer.url.startsWith('blob:')) {
            URL.revokeObjectURL(viewer.url);
          }
          setViewer(null);
        }}
        allowExternalOpen={true}
      />
      <LiveToastStack
        items={toasts}
        onDismiss={(id) => setToasts((prev) => prev.filter((t) => t.id !== id))}
      />
    </div>
  );
}
