import type { Timestamp } from 'firebase/firestore';

export type ScheduleMode = 'study' | 'break' | 'locked';
export type OverrideMode = 'auto' | ScheduleMode;
export type LinkCategory = 'study' | 'entertainment';
export type SenderRole = 'parent' | 'student';
export type AlertType = 'visibility' | 'fullscreen' | 'blocked_link' | 'mode_ack';
export type AppRole = 'parent' | 'student';

export interface Family {
  id: string;
  ownerId: string;
  familyName: string;
  parentPin: string;
  kioskStrictMode: boolean;
  lockMessage: string;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export interface Student {
  id: string;
  ownerId: string;
  name: string;
  grade: string;
  accessCode: string;
  overrideMode: OverrideMode;
  avatarColor: string;
  lastAckMode: 'none' | 'study' | 'break';
  lastAckLabel: string;
  lastAckAt?: Timestamp | null;
  focusAlertCount: number;
  lastSeenAt?: Timestamp | null;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export interface ScheduleWindow {
  id: string;
  ownerId: string;
  title: string;
  mode: ScheduleMode;
  startTime: string;
  endTime: string;
  days: number[];
  note: string;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export interface TimetableEntry {
  id: string;
  ownerId: string;
  dayOfWeek: number;
  startTime: string;
  endTime: string;
  subject: string;
  note: string;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export interface StudyTask {
  id: string;
  ownerId: string;
  title: string;
  subject: string;
  dueTime: string;
  completed: boolean;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export interface Lesson {
  id: string;
  ownerId: string;
  title: string;
  subject: string;
  content: string;
  externalUrl: string;
  hasFile: boolean;
  fileName: string;
  fileMime: string;
  fileSize: number;
  chunkCount: number;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export interface WebLink {
  id: string;
  ownerId: string;
  title: string;
  url: string;
  category: LinkCategory;
  description: string;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export interface ChatMessage {
  id: string;
  ownerId: string;
  senderRole: SenderRole;
  senderName: string;
  text: string;
  createdAt?: Timestamp | null;
}

export interface FocusAlert {
  id: string;
  ownerId: string;
  type: AlertType;
  detail: string;
  createdAt?: Timestamp | null;
}

export const LIMITS = {
  familyName: 80,
  lockMessage: 240,
  studentName: 60,
  grade: 30,
  scheduleTitle: 80,
  scheduleNote: 200,
  subject: 60,
  timetableNote: 160,
  taskTitle: 120,
  taskSubject: 50,
  dueTime: 40,
  lessonTitle: 120,
  lessonContent: 4000,
  url: 500,
  linkTitle: 80,
  linkDescription: 160,
  messageText: 1000,
  alertDetail: 200,
  fileName: 120,
  maxFileBytes: 500000,
  chunkBase64Length: 120000,
  maxChunks: 6,
} as const;

export const REGEX = {
  pin: /^[0-9]{4,8}$/,
  accessCode: /^[a-zA-Z0-9]{4,12}$/,
  time: /^[0-2][0-9]:[0-5][0-9]$/,
  httpUrl: /^https?:\/\/.+$/,
  hexColor: /^#[0-9a-fA-F]{6}$/,
} as const;

export const WEEKDAYS_SHORT = ['CN', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7'] as const;
export const WEEKDAYS_FULL = [
  'Chủ nhật',
  'Thứ hai',
  'Thứ ba',
  'Thứ tư',
  'Thứ năm',
  'Thứ sáu',
  'Thứ bảy',
] as const;

export const AVATAR_COLORS = [
  '#0F766E',
  '#0369A1',
  '#B45309',
  '#4F46E5',
  '#BE123C',
  '#334155',
] as const;

export const HERO_DESK_IMAGE = '/src/assets/images/study_hero_desk_1798304123420.jpg';
export const REST_CALM_IMAGE = '/src/assets/images/rest_time_calm_1798304122146.jpg';
export const APP_ICON_IMAGE = '/src/assets/images/app_icon_mark_1798304122302.jpg';

export function makeDocId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 10);
  return `${prefix}_${Date.now().toString(36)}_${rand}`.replace(/[^a-zA-Z0-9_-]/g, '');
}
