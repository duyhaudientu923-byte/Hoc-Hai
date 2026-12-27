import { useEffect, useMemo, useRef, useState } from 'react';
import { BookOpen, Film, Lock, Pause, Play, RotateCcw } from 'lucide-react';
import type { ScheduleMode } from '../types/app';
import {
  formatCountdown,
  formatDayOffsetLabel,
  formatDurationShort,
  playGentleChime,
  type NextWindowInfo,
} from '../lib/schedule';

interface PersistedQuickTimer {
  durationSec: number;
  remainingSec: number;
  targetEndMs: number | null;
  running: boolean;
  finished: boolean;
}

const STUDY_PRESETS_MIN = [15, 25, 45, 60];
const BREAK_PRESETS_MIN = [10, 15, 20, 30];

interface CountdownClockProps {
  mode: ScheduleMode;
  eyebrow: string;
  title: string;
  nextChangeLabel: string;
  secondsRemaining: number | null;
  totalSeconds: number | null;
  windowStart?: string | null;
  windowEnd?: string | null;
  nextStudy?: NextWindowInfo | null;
  nextBreak?: NextWindowInfo | null;
  allowQuickTimer?: boolean;
  storageKey?: string;
  compact?: boolean;
  /** Optional custom heading override for compact displays (e.g. locked entertainment countdown) */
  compactHeading?: string;
  compactSubtext?: string;
  /** Optional target override when showing countdown to a specific upcoming window (e.g. break while locked) */
  overrideTargetSeconds?: number | null;
  overrideTotalSeconds?: number | null;
  overrideModeColor?: ScheduleMode;
}

function loadTimer(storageKey: string | undefined, defaultMin: number): PersistedQuickTimer {
  const defaultState: PersistedQuickTimer = {
    durationSec: defaultMin * 60,
    remainingSec: defaultMin * 60,
    targetEndMs: null,
    running: false,
    finished: false,
  };
  if (!storageKey) return defaultState;
  try {
    const raw = localStorage.getItem(storageKey);
    if (!raw) return defaultState;
    const parsed = JSON.parse(raw) as Partial<PersistedQuickTimer>;
    const durationSec =
      typeof parsed.durationSec === 'number' && parsed.durationSec > 0
        ? parsed.durationSec
        : defaultState.durationSec;
    if (parsed.running && typeof parsed.targetEndMs === 'number') {
      const rem = Math.max(0, Math.ceil((parsed.targetEndMs - Date.now()) / 1000));
      return {
        durationSec,
        remainingSec: rem,
        targetEndMs: rem > 0 ? parsed.targetEndMs : null,
        running: rem > 0,
        finished: rem === 0,
      };
    }
    const rem =
      typeof parsed.remainingSec === 'number' && parsed.remainingSec >= 0
        ? Math.min(parsed.remainingSec, durationSec)
        : durationSec;
    return {
      durationSec,
      remainingSec: rem,
      targetEndMs: null,
      running: false,
      finished: Boolean(parsed.finished) && rem === 0,
    };
  } catch {
    return defaultState;
  }
}

export function CountdownClock({
  mode,
  eyebrow,
  title,
  nextChangeLabel,
  secondsRemaining,
  totalSeconds,
  windowStart,
  windowEnd,
  nextStudy,
  nextBreak,
  allowQuickTimer = false,
  storageKey,
  compact = false,
  compactHeading,
  compactSubtext,
  overrideTargetSeconds,
  overrideTotalSeconds,
  overrideModeColor,
}: CountdownClockProps) {
  const visualMode: ScheduleMode = overrideModeColor ?? mode;
  const presets = mode === 'break' ? BREAK_PRESETS_MIN : STUDY_PRESETS_MIN;
  const defaultMin = mode === 'break' ? 15 : 25;

  const canShowQuickTimer =
    allowQuickTimer &&
    secondsRemaining === null &&
    (mode === 'study' || mode === 'break');

  const [timer, setTimer] = useState<PersistedQuickTimer>(() =>
    loadTimer(storageKey, defaultMin),
  );
  const lastStorageKeyRef = useRef(storageKey);

  // Reload persisted state when storageKey changes (e.g. switching between study/break override)
  useEffect(() => {
    if (lastStorageKeyRef.current !== storageKey) {
      lastStorageKeyRef.current = storageKey;
      setTimer(loadTimer(storageKey, defaultMin));
    }
  }, [storageKey, defaultMin]);

  // Persist quick timer state
  useEffect(() => {
    if (!storageKey || !canShowQuickTimer) return;
    try {
      localStorage.setItem(storageKey, JSON.stringify(timer));
    } catch {
      // Ignore quota or private-browsing errors
    }
  }, [storageKey, canShowQuickTimer, timer]);

  // Tick local quick timer
  useEffect(() => {
    if (!canShowQuickTimer || !timer.running || !timer.targetEndMs) return;
    const id = window.setInterval(() => {
      setTimer((prev) => {
        if (!prev.running || !prev.targetEndMs) return prev;
        const rem = Math.max(0, Math.ceil((prev.targetEndMs - Date.now()) / 1000));
        if (rem === 0) {
          playGentleChime(mode === 'break' ? 'break' : 'study');
          return {
            ...prev,
            remainingSec: 0,
            targetEndMs: null,
            running: false,
            finished: true,
          };
        }
        return { ...prev, remainingSec: rem };
      });
    }, 500);
    return () => window.clearInterval(id);
  }, [canShowQuickTimer, timer.running, timer.targetEndMs, mode]);

  const handleSelectPreset = (minutes: number) => {
    const sec = minutes * 60;
    setTimer({
      durationSec: sec,
      remainingSec: sec,
      targetEndMs: null,
      running: false,
      finished: false,
    });
  };

  const handleToggleRun = () => {
    setTimer((prev) => {
      if (prev.running) {
        const rem = prev.targetEndMs
          ? Math.max(0, Math.ceil((prev.targetEndMs - Date.now()) / 1000))
          : prev.remainingSec;
        return { ...prev, remainingSec: rem, targetEndMs: null, running: false };
      }
      const startFrom = prev.remainingSec > 0 ? prev.remainingSec : prev.durationSec;
      return {
        ...prev,
        remainingSec: startFrom,
        targetEndMs: Date.now() + startFrom * 1000,
        running: true,
        finished: false,
      };
    });
  };

  const handleReset = () => {
    setTimer((prev) => ({
      ...prev,
      remainingSec: prev.durationSec,
      targetEndMs: null,
      running: false,
      finished: false,
    }));
  };

  // Resolve displayed seconds & ring progress
  const activeSeconds =
    overrideTargetSeconds !== undefined
      ? overrideTargetSeconds
      : secondsRemaining !== null
        ? secondsRemaining
        : canShowQuickTimer
          ? timer.remainingSec
          : null;

  const activeTotal =
    overrideTotalSeconds !== undefined
      ? overrideTotalSeconds
      : totalSeconds !== null
        ? totalSeconds
        : canShowQuickTimer
          ? timer.durationSec
          : null;

  const progressFraction = useMemo(() => {
    if (activeSeconds === null || activeTotal === null || activeTotal <= 0) return 0;
    const elapsed = Math.max(0, Math.min(activeTotal, activeTotal - activeSeconds));
    return elapsed / activeTotal;
  }, [activeSeconds, activeTotal]);

  const elapsedPercent = Math.round(progressFraction * 100);
  const remainingFraction = activeTotal && activeSeconds !== null ? 1 - progressFraction : 0;

  // Color tokens tuned to the app's calm palette
  const palette =
    visualMode === 'break'
      ? {
          surface: 'bg-amber-50 border-amber-200',
          eyebrow: 'text-amber-800',
          time: 'text-amber-900',
          stroke: '#B45309',
          track: '#FDE68A',
          buttonPrimary: 'bg-amber-700 text-white hover:bg-amber-800',
          buttonOutline: 'border-amber-300 text-amber-900 hover:bg-amber-100',
          presetActive: 'bg-amber-700 text-white border-amber-700',
          presetIdle: 'bg-white text-amber-900 border-amber-200 hover:border-amber-400',
          subCard: 'bg-white/75 border-amber-200',
        }
      : visualMode === 'study'
        ? {
            surface: 'bg-white border-slate-200',
            eyebrow: 'text-teal-700',
            time: 'text-teal-900',
            stroke: '#0F766E',
            track: '#CCFBF1',
            buttonPrimary: 'bg-teal-700 text-white hover:bg-teal-800',
            buttonOutline: 'border-slate-300 text-slate-700 hover:bg-slate-50',
            presetActive: 'bg-teal-700 text-white border-teal-700',
            presetIdle: 'bg-white text-slate-700 border-slate-200 hover:border-teal-400',
            subCard: 'bg-slate-50 border-slate-200',
          }
        : {
            surface: 'bg-slate-50 border-slate-200',
            eyebrow: 'text-slate-600',
            time: 'text-slate-900',
            stroke: '#475569',
            track: '#E2E8F0',
            buttonPrimary: 'bg-slate-900 text-white hover:bg-slate-800',
            buttonOutline: 'border-slate-300 text-slate-700 hover:bg-slate-100',
            presetActive: 'bg-slate-900 text-white border-slate-900',
            presetIdle: 'bg-white text-slate-700 border-slate-200 hover:border-slate-400',
            subCard: 'bg-white border-slate-200',
          };

  // Ring geometry
  const ringSize = compact ? 76 : 132;
  const strokeWidth = compact ? 6 : 8;
  const radius = (ringSize - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;
  const dashOffset =
    activeTotal && activeSeconds !== null
      ? circumference * (1 - remainingFraction)
      : circumference * 0.25;

  const isUrgent =
    activeSeconds !== null && activeSeconds > 0 && activeSeconds <= 300 && mode !== 'locked';

  if (compact) {
    return (
      <div
        className={`rounded-2xl border px-4 py-3.5 flex items-center justify-between gap-4 ${palette.surface}`}
      >
        <div className="min-w-0 flex-1">
          <p className={`text-xs font-medium ${palette.eyebrow}`}>{compactHeading || eyebrow}</p>
          <p className="mt-0.5 text-sm font-semibold text-slate-900 truncate">
            {compactSubtext || title}
          </p>
          {activeSeconds !== null ? (
            <p
              className={`mt-1 font-mono text-2xl font-semibold tabular-nums leading-none ${
                isUrgent ? 'text-red-700' : palette.time
              }`}
            >
              {formatCountdown(activeSeconds)}
            </p>
          ) : (
            <p className="mt-1 text-xs text-slate-600">{nextChangeLabel}</p>
          )}
          {canShowQuickTimer && (
            <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
              {presets.map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => handleSelectPreset(m)}
                  className={`min-h-[28px] px-2 rounded-md border text-[11px] font-medium transition-colors ${
                    timer.durationSec === m * 60 && !timer.running
                      ? palette.presetActive
                      : palette.presetIdle
                  }`}
                >
                  {m}p
                </button>
              ))}
              <button
                type="button"
                onClick={handleToggleRun}
                className={`min-h-[28px] px-2.5 rounded-md text-[11px] font-medium inline-flex items-center gap-1 transition-colors ${palette.buttonPrimary}`}
              >
                {timer.running ? <Pause className="w-3 h-3" /> : <Play className="w-3 h-3" />}
                {timer.running ? 'Dừng' : 'Đếm'}
              </button>
              <button
                type="button"
                onClick={handleReset}
                aria-label="Đặt lại đồng hồ"
                className={`min-h-[28px] px-2 rounded-md border text-[11px] inline-flex items-center transition-colors ${palette.buttonOutline}`}
              >
                <RotateCcw className="w-3 h-3" />
              </button>
            </div>
          )}
        </div>

        <div className="relative shrink-0" style={{ width: ringSize, height: ringSize }}>
          <svg
            width={ringSize}
            height={ringSize}
            viewBox={`0 0 ${ringSize} ${ringSize}`}
            className="-rotate-90"
            aria-hidden="true"
          >
            <circle
              cx={ringSize / 2}
              cy={ringSize / 2}
              r={radius}
              fill="none"
              stroke={palette.track}
              strokeWidth={strokeWidth}
            />
            <circle
              cx={ringSize / 2}
              cy={ringSize / 2}
              r={radius}
              fill="none"
              stroke={isUrgent ? '#B91C1C' : palette.stroke}
              strokeWidth={strokeWidth}
              strokeLinecap="round"
              strokeDasharray={circumference}
              strokeDashoffset={activeTotal && activeSeconds !== null ? dashOffset : circumference}
              className="transition-[stroke-dashoffset] duration-700 ease-linear"
            />
          </svg>
          <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
            {visualMode === 'break' ? (
              <Film className={`w-4 h-4 ${palette.eyebrow}`} />
            ) : visualMode === 'study' ? (
              <BookOpen className={`w-4 h-4 ${palette.eyebrow}`} />
            ) : (
              <Lock className="w-4 h-4 text-slate-500" />
            )}
            {activeTotal && activeSeconds !== null && (
              <span className="mt-0.5 font-mono text-[11px] font-semibold text-slate-700 tabular-nums">
                {elapsedPercent}%
              </span>
            )}
          </div>
        </div>
      </div>
    );
  }

  return (
    <section className={`rounded-2xl border p-5 sm:p-6 ${palette.surface}`}>
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-6">
        <div className="min-w-0 flex-1 space-y-4">
          <div>
            <p className={`text-xs font-medium ${palette.eyebrow}`}>{eyebrow}</p>
            <h2 className="mt-1 text-2xl font-semibold text-slate-900 tracking-tight">{title}</h2>
            <p className="mt-1 text-sm text-slate-600">
              {nextChangeLabel}
              {windowStart && windowEnd && totalSeconds
                ? ` · Khung ${windowStart} – ${windowEnd} (${formatDurationShort(totalSeconds)})`
                : ''}
            </p>
          </div>

          {canShowQuickTimer && (
            <div className="space-y-2.5 pt-1">
              <p className="text-xs font-medium text-slate-600">
                {mode === 'break'
                  ? 'Hẹn giờ giải trí tự chọn (chưa có giờ kết thúc tự động)'
                  : 'Hẹn giờ học tập trung (Pomodoro / tự chọn)'}
              </p>
              <div className="flex flex-wrap items-center gap-2">
                {presets.map((m) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => handleSelectPreset(m)}
                    className={`min-h-[34px] px-3 rounded-lg border text-xs font-medium transition-colors whitespace-nowrap ${
                      timer.durationSec === m * 60
                        ? palette.presetActive
                        : palette.presetIdle
                    }`}
                  >
                    {m} phút
                  </button>
                ))}
                <button
                  type="button"
                  onClick={handleToggleRun}
                  className={`min-h-[34px] px-3.5 rounded-lg text-xs font-medium inline-flex items-center gap-1.5 transition-colors whitespace-nowrap ${palette.buttonPrimary}`}
                >
                  {timer.running ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
                  {timer.running ? 'Tạm dừng' : timer.finished ? 'Bắt đầu lại' : 'Bắt đầu đếm'}
                </button>
                <button
                  type="button"
                  onClick={handleReset}
                  className={`min-h-[34px] px-3 rounded-lg border text-xs font-medium inline-flex items-center gap-1.5 transition-colors whitespace-nowrap ${palette.buttonOutline}`}
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  Đặt lại
                </button>
              </div>
              {timer.finished && (
                <p className="text-xs font-medium text-amber-800">
                  Đã hết thời gian hẹn giờ {mode === 'break' ? 'giải trí' : 'học'}. Bạn có thể đặt lại hoặc nghỉ ngắn.
                </p>
              )}
            </div>
          )}

          {(nextStudy || nextBreak) && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1">
              {nextStudy && (
                <div className={`rounded-xl border px-3.5 py-2.5 flex items-center justify-between gap-3 ${palette.subCard}`}>
                  <div className="min-w-0">
                    <p className="text-[11px] font-medium text-teal-700 inline-flex items-center gap-1">
                      <BookOpen className="w-3 h-3 shrink-0" />
                      Giờ học tiếp theo
                    </p>
                    <p className="text-xs text-slate-600 truncate mt-0.5">
                      {formatDayOffsetLabel(nextStudy.dayOffset)} lúc {nextStudy.window.startTime}
                    </p>
                  </div>
                  <span className="font-mono text-sm font-semibold text-teal-900 tabular-nums shrink-0">
                    {formatCountdown(nextStudy.seconds)}
                  </span>
                </div>
              )}
              {nextBreak && (
                <div className={`rounded-xl border px-3.5 py-2.5 flex items-center justify-between gap-3 ${palette.subCard}`}>
                  <div className="min-w-0">
                    <p className="text-[11px] font-medium text-amber-800 inline-flex items-center gap-1">
                      <Film className="w-3 h-3 shrink-0" />
                      Giờ giải trí tiếp theo
                    </p>
                    <p className="text-xs text-slate-600 truncate mt-0.5">
                      {formatDayOffsetLabel(nextBreak.dayOffset)} lúc {nextBreak.window.startTime}
                    </p>
                  </div>
                  <span className="font-mono text-sm font-semibold text-amber-900 tabular-nums shrink-0">
                    {formatCountdown(nextBreak.seconds)}
                  </span>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Circular countdown ring */}
        <div className="flex flex-col items-center justify-center shrink-0">
          <div className="relative" style={{ width: ringSize, height: ringSize }}>
            <svg
              width={ringSize}
              height={ringSize}
              viewBox={`0 0 ${ringSize} ${ringSize}`}
              className="-rotate-90"
              aria-hidden="true"
            >
              <circle
                cx={ringSize / 2}
                cy={ringSize / 2}
                r={radius}
                fill="none"
                stroke={palette.track}
                strokeWidth={strokeWidth}
              />
              <circle
                cx={ringSize / 2}
                cy={ringSize / 2}
                r={radius}
                fill="none"
                stroke={isUrgent ? '#B91C1C' : palette.stroke}
                strokeWidth={strokeWidth}
                strokeLinecap="round"
                strokeDasharray={circumference}
                strokeDashoffset={
                  activeTotal && activeSeconds !== null ? dashOffset : circumference
                }
                className="transition-[stroke-dashoffset] duration-700 ease-linear"
              />
            </svg>
            <div className="absolute inset-0 flex flex-col items-center justify-center text-center px-2">
              <span className="text-[10px] font-medium text-slate-500 leading-tight">
                {canShowQuickTimer
                  ? timer.running
                    ? 'Đang đếm'
                    : timer.finished
                      ? 'Hoàn thành'
                      : 'Hẹn giờ'
                  : mode === 'locked'
                    ? 'Mở sau'
                    : mode === 'break'
                      ? 'Giải trí còn'
                      : 'Giờ học còn'}
              </span>
              <span
                className={`mt-0.5 font-mono text-[22px] font-semibold tabular-nums tracking-tight leading-none ${
                  isUrgent ? 'text-red-700' : palette.time
                }`}
              >
                {formatCountdown(activeSeconds)}
              </span>
              {activeTotal !== null && activeSeconds !== null && (
                <span className="mt-1 font-mono text-[10px] text-slate-500 tabular-nums">
                  {elapsedPercent}% đã qua
                </span>
              )}
            </div>
          </div>
          {isUrgent && (
            <p className="mt-2 text-[11px] font-medium text-red-700 text-center">
              Sắp hết giờ ({mode === 'break' ? 'giải trí' : 'học'})
            </p>
          )}
        </div>
      </div>
    </section>
  );
}
