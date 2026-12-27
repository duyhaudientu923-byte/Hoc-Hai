import type { OverrideMode, ScheduleMode, ScheduleWindow } from '../types/app';
import type { Timestamp } from 'firebase/firestore';

export interface ActiveScheduleState {
  mode: ScheduleMode;
  source: 'override' | 'schedule' | 'default';
  window: ScheduleWindow | null;
  windowKey: string;
  label: string;
  nextChangeLabel: string;
  secondsRemaining: number | null;
  totalSeconds: number | null;
}

export interface NextWindowInfo {
  window: ScheduleWindow;
  seconds: number;
  dayOffset: number;
}

export function parseTimeToMinutes(hhmm: string): number {
  const [h, m] = hhmm.split(':').map((part) => Number.parseInt(part, 10));
  if (Number.isNaN(h) || Number.isNaN(m)) return 0;
  return h * 60 + m;
}

export function getWindowTotalSeconds(startTime: string, endTime: string): number {
  const start = parseTimeToMinutes(startTime);
  const end = parseTimeToMinutes(endTime);
  if (start === end) return 0;
  const diffMinutes = end > start ? end - start : 24 * 60 - start + end;
  return diffMinutes * 60;
}

export function isWindowActiveAt(win: ScheduleWindow, now: Date): boolean {
  const day = now.getDay();
  const prevDay = (day + 6) % 7;
  const nowMinutes = now.getHours() * 60 + now.getMinutes();
  const start = parseTimeToMinutes(win.startTime);
  const end = parseTimeToMinutes(win.endTime);

  if (start === end) return false;
  if (start < end) {
    return win.days.includes(day) && nowMinutes >= start && nowMinutes < end;
  }
  // Overnight window (e.g. 21:30 -> 06:30)
  return (
    (win.days.includes(day) && nowMinutes >= start) ||
    (win.days.includes(prevDay) && nowMinutes < end)
  );
}

export function secondsUntilTime(targetHHMM: string, now: Date): number {
  const [h, m] = targetHHMM.split(':').map((part) => Number.parseInt(part, 10));
  if (Number.isNaN(h) || Number.isNaN(m)) return 0;
  const target = new Date(now);
  target.setHours(h, m, 0, 0);
  if (target.getTime() <= now.getTime()) {
    target.setDate(target.getDate() + 1);
  }
  return Math.max(0, Math.floor((target.getTime() - now.getTime()) / 1000));
}

export function findNextScheduleStart(
  schedules: ScheduleWindow[],
  now: Date,
): NextWindowInfo | null {
  let best: NextWindowInfo | null = null;
  for (let offset = 0; offset <= 7; offset++) {
    const candidateDay = (now.getDay() + offset) % 7;
    for (const win of schedules) {
      if (!win.days.includes(candidateDay)) continue;
      const [h, m] = win.startTime.split(':').map((p) => Number.parseInt(p, 10));
      if (Number.isNaN(h) || Number.isNaN(m)) continue;
      const startDt = new Date(now);
      startDt.setDate(startDt.getDate() + offset);
      startDt.setHours(h, m, 0, 0);
      const diffSec = Math.floor((startDt.getTime() - now.getTime()) / 1000);
      if (diffSec > 0 && (!best || diffSec < best.seconds)) {
        best = { window: win, seconds: diffSec, dayOffset: offset };
      }
    }
    if (best) return best;
  }
  return best;
}

export function findNextWindowByMode(
  schedules: ScheduleWindow[],
  mode: ScheduleMode,
  now: Date,
): NextWindowInfo | null {
  const matching = schedules.filter((w) => w.mode === mode);
  if (matching.length === 0) return null;
  return findNextScheduleStart(matching, now);
}

export function formatDayOffsetLabel(dayOffset: number): string {
  if (dayOffset === 0) return 'hôm nay';
  if (dayOffset === 1) return 'ngày mai';
  return `sau ${dayOffset} ngày`;
}

export function formatDurationShort(totalSeconds: number): string {
  const clamped = Math.max(0, totalSeconds);
  const h = Math.floor(clamped / 3600);
  const m = Math.floor((clamped % 3600) / 60);
  if (h > 0 && m > 0) return `${h} giờ ${m} phút`;
  if (h > 0) return `${h} giờ`;
  if (m > 0) return `${m} phút`;
  return `${clamped} giây`;
}

export type TodayScheduleStatus = 'active' | 'upcoming' | 'done';

export interface TodayScheduleItem {
  window: ScheduleWindow;
  status: TodayScheduleStatus;
  /** Seconds until endTime when active, or seconds until startTime when upcoming */
  countdownSeconds: number | null;
  totalSeconds: number;
}

export function getTodayScheduleTimeline(
  schedules: ScheduleWindow[],
  now: Date,
): TodayScheduleItem[] {
  const day = now.getDay();
  const prevDay = (day + 6) % 7;
  const nowMinutes = now.getHours() * 60 + now.getMinutes();
  const items: TodayScheduleItem[] = [];

  for (const win of schedules) {
    const start = parseTimeToMinutes(win.startTime);
    const end = parseTimeToMinutes(win.endTime);
    if (start === end) continue;

    const isOvernight = start > end;
    const appliesToday = win.days.includes(day);
    const appliesFromPrevDay = isOvernight && win.days.includes(prevDay) && nowMinutes < end;

    if (!appliesToday && !appliesFromPrevDay) continue;

    const totalSeconds = getWindowTotalSeconds(win.startTime, win.endTime);

    if (isWindowActiveAt(win, now)) {
      items.push({
        window: win,
        status: 'active',
        countdownSeconds: secondsUntilTime(win.endTime, now),
        totalSeconds,
      });
      continue;
    }

    if (appliesToday && nowMinutes < start) {
      const startDt = new Date(now);
      const [h, m] = win.startTime.split(':').map((p) => Number.parseInt(p, 10));
      startDt.setHours(Number.isNaN(h) ? 0 : h, Number.isNaN(m) ? 0 : m, 0, 0);
      const diffSec = Math.max(0, Math.floor((startDt.getTime() - now.getTime()) / 1000));
      items.push({
        window: win,
        status: 'upcoming',
        countdownSeconds: diffSec,
        totalSeconds,
      });
      continue;
    }

    if (appliesToday) {
      items.push({
        window: win,
        status: 'done',
        countdownSeconds: null,
        totalSeconds,
      });
    }
  }

  return items.sort((a, b) => a.window.startTime.localeCompare(b.window.startTime));
}

export function evaluateSchedule(
  schedules: ScheduleWindow[],
  overrideMode: OverrideMode,
  now: Date,
): ActiveScheduleState {
  if (overrideMode !== 'auto') {
    const labelMap: Record<ScheduleMode, string> = {
      study: 'Giờ học (Phụ huynh mở ngay)',
      break: 'Giờ giải trí (Phụ huynh mở ngay)',
      locked: 'Hết giờ / Khóa máy (Phụ huynh)',
    };
    return {
      mode: overrideMode,
      source: 'override',
      window: null,
      windowKey: `override:${overrideMode}`,
      label: labelMap[overrideMode],
      nextChangeLabel: 'Theo điều khiển trực tiếp của phụ huynh',
      secondsRemaining: null,
      totalSeconds: null,
    };
  }

  const active = schedules.filter((w) => isWindowActiveAt(w, now));
  // Priority if overlapping: locked > study > break
  const priorityOrder: ScheduleMode[] = ['locked', 'study', 'break'];
  const chosen = priorityOrder
    .map((m) => active.find((w) => w.mode === m))
    .find((w): w is ScheduleWindow => Boolean(w));

  if (chosen) {
    const sec = secondsUntilTime(chosen.endTime, now);
    const total = getWindowTotalSeconds(chosen.startTime, chosen.endTime);
    return {
      mode: chosen.mode,
      source: 'schedule',
      window: chosen,
      windowKey: `${chosen.id}:${chosen.mode}:${chosen.startTime}:${now.toISOString().slice(0, 10)}`,
      label: chosen.title,
      nextChangeLabel: `Kết thúc lúc ${chosen.endTime}`,
      secondsRemaining: sec,
      totalSeconds: total > 0 ? total : null,
    };
  }

  const next = findNextScheduleStart(schedules, now);
  return {
    mode: 'locked',
    source: 'default',
    window: null,
    windowKey: `default:locked:${now.toISOString().slice(0, 10)}`,
    label: 'Ngoài khung giờ mở',
    nextChangeLabel: next
      ? `Mở tiếp: ${next.window.title} (${formatDayOffsetLabel(next.dayOffset)} lúc ${next.window.startTime})`
      : 'Chưa có khung giờ tiếp theo',
    secondsRemaining: next ? next.seconds : null,
    totalSeconds: null,
  };
}

export function formatCountdown(totalSeconds: number | null): string {
  if (totalSeconds === null) return '--:--:--';
  const clamped = Math.max(0, totalSeconds);
  const h = Math.floor(clamped / 3600);
  const m = Math.floor((clamped % 3600) / 60);
  const s = clamped % 60;
  return [h, m, s].map((v) => String(v).padStart(2, '0')).join(':');
}

export function formatClock(now: Date): string {
  return [now.getHours(), now.getMinutes(), now.getSeconds()]
    .map((v) => String(v).padStart(2, '0'))
    .join(':');
}

export function formatTimestamp(ts?: Timestamp | null): string {
  if (!ts) return 'Vừa xong';
  try {
    const d = ts.toDate();
    return d.toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' }) +
      ' · ' +
      d.toLocaleDateString('vi-VN', { day: '2-digit', month: '2-digit' });
  } catch {
    return 'Vừa xong';
  }
}

export function formatTimeOnly(ts?: Timestamp | null): string {
  if (!ts) return '';
  try {
    return ts.toDate().toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' });
  } catch {
    return '';
  }
}

export function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function modeLabel(mode: ScheduleMode): string {
  if (mode === 'study') return 'Giờ học';
  if (mode === 'break') return 'Giờ giải trí';
  return 'Hết giờ';
}

export function normalizeUrl(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return '';
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  return `https://${trimmed}`;
}

export function getEmbeddableUrl(rawUrl: string): { embedUrl: string; isYouTube: boolean } {
  const url = normalizeUrl(rawUrl);
  try {
    const parsed = new URL(url);
    const host = parsed.hostname.replace(/^www\./, '').toLowerCase();
    if (host === 'youtube.com' || host === 'm.youtube.com') {
      const vid = parsed.searchParams.get('v');
      if (vid && /^[a-zA-Z0-9_-]{6,15}$/.test(vid)) {
        return { embedUrl: `https://www.youtube-nocookie.com/embed/${vid}?rel=0`, isYouTube: true };
      }
      const list = parsed.searchParams.get('list');
      if (list && /^[a-zA-Z0-9_-]+$/.test(list)) {
        return {
          embedUrl: `https://www.youtube-nocookie.com/embed/videoseries?list=${list}`,
          isYouTube: true,
        };
      }
      if (parsed.pathname.startsWith('/shorts/')) {
        const sid = parsed.pathname.split('/')[2];
        if (sid && /^[a-zA-Z0-9_-]{6,15}$/.test(sid)) {
          return { embedUrl: `https://www.youtube-nocookie.com/embed/${sid}?rel=0`, isYouTube: true };
        }
      }
    }
    if (host === 'youtu.be') {
      const vid = parsed.pathname.replace('/', '').trim();
      if (vid && /^[a-zA-Z0-9_-]{6,15}$/.test(vid)) {
        return { embedUrl: `https://www.youtube-nocookie.com/embed/${vid}?rel=0`, isYouTube: true };
      }
    }
  } catch {
    // Fallback to raw url
  }
  return { embedUrl: url, isYouTube: false };
}

export function playGentleChime(kind: 'study' | 'break' | 'alert' = 'study'): void {
  try {
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const freqs =
      kind === 'study' ? [523.25, 659.25] : kind === 'break' ? [587.33, 783.99, 880] : [330, 261.63];
    freqs.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.value = freq;
      const start = ctx.currentTime + idx * 0.14;
      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.exponentialRampToValueAtTime(0.12, start + 0.04);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.38);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(start);
      osc.stop(start + 0.4);
    });
  } catch {
    // Audio playback may be blocked until first user gesture
  }
}
