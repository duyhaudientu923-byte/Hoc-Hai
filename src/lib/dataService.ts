import {
  collection,
  deleteDoc,
  doc,
  getDocs,
  increment,
  limit,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import {
  AVATAR_COLORS,
  LIMITS,
  makeDocId,
  REGEX,
  type AlertType,
  type LinkCategory,
  type OverrideMode,
  type ScheduleMode,
  type SenderRole,
} from '../types/app';
import { db, handleFirestoreError, OperationType } from './firebase';
import { normalizeUrl } from './schedule';

function clampStr(val: string, max: number): string {
  return val.trim().slice(0, max);
}

function fileToBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      const commaIdx = result.indexOf(',');
      resolve(commaIdx >= 0 ? result.slice(commaIdx + 1) : result);
    };
    reader.onerror = () => reject(new Error('Không thể đọc tệp đính kèm.'));
    reader.readAsDataURL(file);
  });
}

export function base64ToBlob(base64: string, mime: string): Blob {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new Blob([bytes], { type: mime || 'application/octet-stream' });
}

export async function createOrUpdateFamily(
  uid: string,
  payload: {
    familyName: string;
    parentPin: string;
    kioskStrictMode: boolean;
    lockMessage: string;
  },
  isNew: boolean,
): Promise<void> {
  const path = `families/${uid}`;
  const cleanName = clampStr(payload.familyName, LIMITS.familyName) || 'Gia đình của tôi';
  const cleanPin = payload.parentPin.trim();
  if (!REGEX.pin.test(cleanPin)) {
    throw new Error('Mã PIN phụ huynh cần từ 4 đến 8 chữ số.');
  }
  const cleanMsg =
    clampStr(payload.lockMessage, LIMITS.lockMessage) ||
    'Đã hết khung giờ sử dụng. Bạn hãy nghỉ ngơi và hẹn gặp lại vào buổi học tiếp theo nhé.';

  try {
    if (isNew) {
      await setDoc(doc(db, 'families', uid), {
        ownerId: uid,
        familyName: cleanName,
        parentPin: cleanPin,
        kioskStrictMode: payload.kioskStrictMode,
        lockMessage: cleanMsg,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(doc(db, 'families', uid), {
        familyName: cleanName,
        parentPin: cleanPin,
        kioskStrictMode: payload.kioskStrictMode,
        lockMessage: cleanMsg,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (err) {
    handleFirestoreError(err, isNew ? OperationType.CREATE : OperationType.UPDATE, path);
  }
}

export async function createStudent(
  uid: string,
  payload: { name: string; grade: string; accessCode: string; avatarColor?: string },
): Promise<string> {
  const studentId = makeDocId('hs');
  const cleanName = clampStr(payload.name, LIMITS.studentName);
  const cleanCode = payload.accessCode.trim();
  if (!cleanName) throw new Error('Vui lòng nhập tên học sinh.');
  if (!REGEX.accessCode.test(cleanCode)) {
    throw new Error('Mã học sinh gồm 4–12 ký tự chữ hoặc số, không dấu.');
  }
  const color =
    payload.avatarColor && REGEX.hexColor.test(payload.avatarColor)
      ? payload.avatarColor
      : AVATAR_COLORS[Math.floor(Math.random() * AVATAR_COLORS.length)];
  const path = `families/${uid}/students/${studentId}`;
  try {
    await setDoc(doc(db, 'families', uid, 'students', studentId), {
      ownerId: uid,
      name: cleanName,
      grade: clampStr(payload.grade, LIMITS.grade),
      accessCode: cleanCode,
      overrideMode: 'auto' as OverrideMode,
      avatarColor: color,
      lastAckMode: 'none',
      lastAckLabel: '',
      lastAckAt: serverTimestamp(),
      focusAlertCount: 0,
      lastSeenAt: serverTimestamp(),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return studentId;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function updateStudent(
  uid: string,
  studentId: string,
  payload: {
    name?: string;
    grade?: string;
    accessCode?: string;
    overrideMode?: OverrideMode;
    avatarColor?: string;
    focusAlertCount?: number;
  },
): Promise<void> {
  const path = `families/${uid}/students/${studentId}`;
  const updateData: Record<string, unknown> = { updatedAt: serverTimestamp() };
  if (payload.name !== undefined) {
    const clean = clampStr(payload.name, LIMITS.studentName);
    if (!clean) throw new Error('Tên học sinh không được để trống.');
    updateData.name = clean;
  }
  if (payload.grade !== undefined) updateData.grade = clampStr(payload.grade, LIMITS.grade);
  if (payload.accessCode !== undefined) {
    const clean = payload.accessCode.trim();
    if (!REGEX.accessCode.test(clean)) {
      throw new Error('Mã học sinh gồm 4–12 ký tự chữ hoặc số.');
    }
    updateData.accessCode = clean;
  }
  if (payload.overrideMode !== undefined) updateData.overrideMode = payload.overrideMode;
  if (payload.avatarColor !== undefined && REGEX.hexColor.test(payload.avatarColor)) {
    updateData.avatarColor = payload.avatarColor;
  }
  if (payload.focusAlertCount !== undefined) updateData.focusAlertCount = payload.focusAlertCount;

  try {
    await updateDoc(doc(db, 'families', uid, 'students', studentId), updateData);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function deleteStudent(uid: string, studentId: string): Promise<void> {
  const path = `families/${uid}/students/${studentId}`;
  try {
    await deleteDoc(doc(db, 'families', uid, 'students', studentId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export async function recordStudentAck(
  uid: string,
  studentId: string,
  mode: 'study' | 'break',
  label: string,
): Promise<void> {
  const studentPath = `families/${uid}/students/${studentId}`;
  const alertId = makeDocId('alt');
  const cleanLabel = clampStr(label, 80) || (mode === 'study' ? 'Giờ học' : 'Giờ giải trí');
  try {
    const batch = writeBatch(db);
    batch.update(doc(db, 'families', uid, 'students', studentId), {
      lastAckMode: mode,
      lastAckLabel: cleanLabel,
      lastAckAt: serverTimestamp(),
      lastSeenAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    batch.set(doc(db, 'families', uid, 'students', studentId, 'alerts', alertId), {
      ownerId: uid,
      type: 'mode_ack' as AlertType,
      detail: clampStr(`Học sinh đã ấn đồng ý bắt đầu: ${cleanLabel}`, LIMITS.alertDetail),
      createdAt: serverTimestamp(),
    });
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, studentPath);
  }
}

export async function recordFocusAlert(
  uid: string,
  studentId: string,
  type: Exclude<AlertType, 'mode_ack'>,
  detail: string,
): Promise<void> {
  const path = `families/${uid}/students/${studentId}/alerts`;
  const alertId = makeDocId('alt');
  try {
    const batch = writeBatch(db);
    batch.update(doc(db, 'families', uid, 'students', studentId), {
      focusAlertCount: increment(1),
      lastSeenAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    batch.set(doc(db, 'families', uid, 'students', studentId, 'alerts', alertId), {
      ownerId: uid,
      type,
      detail: clampStr(detail, LIMITS.alertDetail),
      createdAt: serverTimestamp(),
    });
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function saveScheduleWindow(
  uid: string,
  studentId: string,
  payload: {
    id?: string;
    title: string;
    mode: ScheduleMode;
    startTime: string;
    endTime: string;
    days: number[];
    note: string;
  },
): Promise<void> {
  const cleanTitle = clampStr(payload.title, LIMITS.scheduleTitle);
  if (!cleanTitle) throw new Error('Vui lòng nhập tên khung giờ.');
  if (!REGEX.time.test(payload.startTime) || !REGEX.time.test(payload.endTime)) {
    throw new Error('Giờ bắt đầu và kết thúc cần đúng định dạng HH:mm.');
  }
  const cleanDays = Array.from(new Set(payload.days.filter((d) => d >= 0 && d <= 6))).sort(
    (a, b) => a - b,
  );
  if (cleanDays.length === 0) throw new Error('Vui lòng chọn ít nhất một ngày trong tuần.');

  const id = payload.id || makeDocId('sch');
  const path = `families/${uid}/students/${studentId}/schedules/${id}`;
  try {
    if (payload.id) {
      await updateDoc(doc(db, 'families', uid, 'students', studentId, 'schedules', id), {
        title: cleanTitle,
        mode: payload.mode,
        startTime: payload.startTime,
        endTime: payload.endTime,
        days: cleanDays,
        note: clampStr(payload.note, LIMITS.scheduleNote),
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(doc(db, 'families', uid, 'students', studentId, 'schedules', id), {
        ownerId: uid,
        title: cleanTitle,
        mode: payload.mode,
        startTime: payload.startTime,
        endTime: payload.endTime,
        days: cleanDays,
        note: clampStr(payload.note, LIMITS.scheduleNote),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (err) {
    handleFirestoreError(err, payload.id ? OperationType.UPDATE : OperationType.CREATE, path);
  }
}

export async function deleteScheduleWindow(
  uid: string,
  studentId: string,
  scheduleId: string,
): Promise<void> {
  const path = `families/${uid}/students/${studentId}/schedules/${scheduleId}`;
  try {
    await deleteDoc(doc(db, 'families', uid, 'students', studentId, 'schedules', scheduleId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export async function saveTimetableEntry(
  uid: string,
  studentId: string,
  payload: {
    id?: string;
    dayOfWeek: number;
    startTime: string;
    endTime: string;
    subject: string;
    note: string;
  },
): Promise<void> {
  const cleanSubject = clampStr(payload.subject, LIMITS.subject);
  if (!cleanSubject) throw new Error('Vui lòng nhập tên môn học.');
  if (!REGEX.time.test(payload.startTime) || !REGEX.time.test(payload.endTime)) {
    throw new Error('Định dạng giờ chưa đúng (HH:mm).');
  }
  const id = payload.id || makeDocId('tt');
  const path = `families/${uid}/students/${studentId}/timetable/${id}`;
  try {
    if (payload.id) {
      await updateDoc(doc(db, 'families', uid, 'students', studentId, 'timetable', id), {
        dayOfWeek: payload.dayOfWeek,
        startTime: payload.startTime,
        endTime: payload.endTime,
        subject: cleanSubject,
        note: clampStr(payload.note, LIMITS.timetableNote),
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(doc(db, 'families', uid, 'students', studentId, 'timetable', id), {
        ownerId: uid,
        dayOfWeek: payload.dayOfWeek,
        startTime: payload.startTime,
        endTime: payload.endTime,
        subject: cleanSubject,
        note: clampStr(payload.note, LIMITS.timetableNote),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (err) {
    handleFirestoreError(err, payload.id ? OperationType.UPDATE : OperationType.CREATE, path);
  }
}

export async function deleteTimetableEntry(
  uid: string,
  studentId: string,
  entryId: string,
): Promise<void> {
  const path = `families/${uid}/students/${studentId}/timetable/${entryId}`;
  try {
    await deleteDoc(doc(db, 'families', uid, 'students', studentId, 'timetable', entryId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export async function saveTask(
  uid: string,
  studentId: string,
  payload: { id?: string; title: string; subject: string; dueTime: string; completed?: boolean },
): Promise<void> {
  const cleanTitle = clampStr(payload.title, LIMITS.taskTitle);
  if (!cleanTitle) throw new Error('Vui lòng nhập nội dung việc cần làm.');
  const id = payload.id || makeDocId('tsk');
  const path = `families/${uid}/students/${studentId}/tasks/${id}`;
  try {
    if (payload.id) {
      await updateDoc(doc(db, 'families', uid, 'students', studentId, 'tasks', id), {
        title: cleanTitle,
        subject: clampStr(payload.subject, LIMITS.taskSubject),
        dueTime: clampStr(payload.dueTime, LIMITS.dueTime),
        completed: Boolean(payload.completed),
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(doc(db, 'families', uid, 'students', studentId, 'tasks', id), {
        ownerId: uid,
        title: cleanTitle,
        subject: clampStr(payload.subject, LIMITS.taskSubject),
        dueTime: clampStr(payload.dueTime, LIMITS.dueTime),
        completed: false,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (err) {
    handleFirestoreError(err, payload.id ? OperationType.UPDATE : OperationType.CREATE, path);
  }
}

export async function toggleTaskCompleted(
  uid: string,
  studentId: string,
  taskId: string,
  completed: boolean,
): Promise<void> {
  const path = `families/${uid}/students/${studentId}/tasks/${taskId}`;
  try {
    await updateDoc(doc(db, 'families', uid, 'students', studentId, 'tasks', taskId), {
      completed,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function deleteTask(uid: string, studentId: string, taskId: string): Promise<void> {
  const path = `families/${uid}/students/${studentId}/tasks/${taskId}`;
  try {
    await deleteDoc(doc(db, 'families', uid, 'students', studentId, 'tasks', taskId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export async function sendLessonWithOptionalFile(
  uid: string,
  studentId: string,
  payload: {
    title: string;
    subject: string;
    content: string;
    externalUrl: string;
    file?: File | null;
  },
): Promise<void> {
  const cleanTitle = clampStr(payload.title, LIMITS.lessonTitle);
  if (!cleanTitle) throw new Error('Vui lòng nhập tiêu đề bài học.');
  const rawUrl = payload.externalUrl.trim();
  const normalizedUrl = rawUrl ? normalizeUrl(rawUrl) : '';
  if (normalizedUrl && !REGEX.httpUrl.test(normalizedUrl)) {
    throw new Error('Link bài học cần bắt đầu bằng http:// hoặc https://');
  }

  let base64Chunks: string[] = [];
  let fileName = '';
  let fileMime = '';
  let fileSize = 0;

  if (payload.file) {
    if (payload.file.size > LIMITS.maxFileBytes) {
      throw new Error(
        'File đính kèm tối đa 500 KB để đồng bộ nhanh. Với file lớn hơn, hãy dán link Google Drive/PDF.',
      );
    }
    const b64 = await fileToBase64(payload.file);
    for (let i = 0; i < b64.length; i += LIMITS.chunkBase64Length) {
      base64Chunks.push(b64.slice(i, i + LIMITS.chunkBase64Length));
    }
    if (base64Chunks.length > LIMITS.maxChunks) {
      throw new Error('File quá lớn sau khi mã hóa. Vui lòng dùng file nhỏ hơn 500 KB.');
    }
    fileName = clampStr(payload.file.name, LIMITS.fileName);
    fileMime = clampStr(payload.file.type || 'application/octet-stream', 120);
    fileSize = payload.file.size;
  }

  const lessonId = makeDocId('les');
  const path = `families/${uid}/students/${studentId}/lessons/${lessonId}`;
  try {
    const batch = writeBatch(db);
    batch.set(doc(db, 'families', uid, 'students', studentId, 'lessons', lessonId), {
      ownerId: uid,
      title: cleanTitle,
      subject: clampStr(payload.subject, LIMITS.taskSubject),
      content: clampStr(payload.content, LIMITS.lessonContent),
      externalUrl: clampStr(normalizedUrl, LIMITS.url),
      hasFile: base64Chunks.length > 0,
      fileName,
      fileMime,
      fileSize,
      chunkCount: base64Chunks.length,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    base64Chunks.forEach((chunkData, idx) => {
      const chunkId = `c_${idx}`;
      batch.set(
        doc(db, 'families', uid, 'students', studentId, 'lessons', lessonId, 'chunks', chunkId),
        {
          ownerId: uid,
          chunkIndex: idx,
          data: chunkData,
          createdAt: serverTimestamp(),
        },
      );
    });
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function fetchLessonFileBlob(
  uid: string,
  studentId: string,
  lessonId: string,
  fileMime: string,
): Promise<Blob> {
  const path = `families/${uid}/students/${studentId}/lessons/${lessonId}/chunks`;
  try {
    const q = query(
      collection(db, 'families', uid, 'students', studentId, 'lessons', lessonId, 'chunks'),
      where('ownerId', '==', uid),
      limit(LIMITS.maxChunks),
    );
    const snap = await getDocs(q);
    if (snap.empty) {
      throw new Error('Không tìm thấy dữ liệu tệp đính kèm.');
    }
    const sorted = [...snap.docs].sort(
      (a, b) => Number(a.data().chunkIndex ?? 0) - Number(b.data().chunkIndex ?? 0),
    );
    const base64 = sorted.map((d) => String(d.data().data || '')).join('');
    return base64ToBlob(base64, fileMime);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function deleteLesson(
  uid: string,
  studentId: string,
  lessonId: string,
): Promise<void> {
  const path = `families/${uid}/students/${studentId}/lessons/${lessonId}`;
  try {
    // Delete chunks first if any
    const chunkQ = query(
      collection(db, 'families', uid, 'students', studentId, 'lessons', lessonId, 'chunks'),
      where('ownerId', '==', uid),
      limit(LIMITS.maxChunks),
    );
    const chunkSnap = await getDocs(chunkQ);
    const batch = writeBatch(db);
    chunkSnap.docs.forEach((d) => batch.delete(d.ref));
    batch.delete(doc(db, 'families', uid, 'students', studentId, 'lessons', lessonId));
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export async function saveWebLink(
  uid: string,
  studentId: string,
  payload: {
    id?: string;
    title: string;
    url: string;
    category: LinkCategory;
    description: string;
  },
): Promise<void> {
  const cleanTitle = clampStr(payload.title, LIMITS.linkTitle);
  const normalizedUrl = normalizeUrl(payload.url);
  if (!cleanTitle) throw new Error('Vui lòng nhập tên trang web.');
  if (!REGEX.httpUrl.test(normalizedUrl)) {
    throw new Error('Đường dẫn cần bắt đầu bằng http:// hoặc https://');
  }
  const id = payload.id || makeDocId('lnk');
  const path = `families/${uid}/students/${studentId}/links/${id}`;
  try {
    if (payload.id) {
      await updateDoc(doc(db, 'families', uid, 'students', studentId, 'links', id), {
        title: cleanTitle,
        url: clampStr(normalizedUrl, LIMITS.url),
        category: payload.category,
        description: clampStr(payload.description, LIMITS.linkDescription),
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(doc(db, 'families', uid, 'students', studentId, 'links', id), {
        ownerId: uid,
        title: cleanTitle,
        url: clampStr(normalizedUrl, LIMITS.url),
        category: payload.category,
        description: clampStr(payload.description, LIMITS.linkDescription),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (err) {
    handleFirestoreError(err, payload.id ? OperationType.UPDATE : OperationType.CREATE, path);
  }
}

export async function deleteWebLink(
  uid: string,
  studentId: string,
  linkId: string,
): Promise<void> {
  const path = `families/${uid}/students/${studentId}/links/${linkId}`;
  try {
    await deleteDoc(doc(db, 'families', uid, 'students', studentId, 'links', linkId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export async function sendChatMessage(
  uid: string,
  studentId: string,
  senderRole: SenderRole,
  senderName: string,
  text: string,
): Promise<void> {
  const cleanText = clampStr(text, LIMITS.messageText);
  if (!cleanText) return;
  const msgId = makeDocId('msg');
  const path = `families/${uid}/students/${studentId}/messages/${msgId}`;
  try {
    await setDoc(doc(db, 'families', uid, 'students', studentId, 'messages', msgId), {
      ownerId: uid,
      senderRole,
      senderName: clampStr(senderName, LIMITS.studentName) || (senderRole === 'parent' ? 'Phụ huynh' : 'Học sinh'),
      text: cleanText,
      createdAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function clearStudentAlerts(
  uid: string,
  studentId: string,
  alertIds: string[],
): Promise<void> {
  const path = `families/${uid}/students/${studentId}`;
  try {
    const batch = writeBatch(db);
    batch.update(doc(db, 'families', uid, 'students', studentId), {
      focusAlertCount: 0,
      updatedAt: serverTimestamp(),
    });
    alertIds.slice(0, 40).forEach((aid) => {
      batch.delete(doc(db, 'families', uid, 'students', studentId, 'alerts', aid));
    });
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

/**
 * Explicitly triggered by parent button to populate starter sample data for a student (<= 10 docs).
 */
export async function seedStarterDataForStudent(uid: string, studentId: string): Promise<void> {
  const path = `families/${uid}/students/${studentId}`;
  try {
    const batch = writeBatch(db);
    const allDays = [1, 2, 3, 4, 5, 6, 0];

    batch.set(doc(db, 'families', uid, 'students', studentId, 'schedules', makeDocId('sch')), {
      ownerId: uid,
      title: 'Giờ học buổi tối',
      mode: 'study',
      startTime: '19:00',
      endTime: '20:45',
      days: allDays,
      note: 'Tập trung hoàn thành bài tập Toán và Tiếng Anh.',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    batch.set(doc(db, 'families', uid, 'students', studentId, 'schedules', makeDocId('sch')), {
      ownerId: uid,
      title: 'Giải trí cuối buổi',
      mode: 'break',
      startTime: '20:45',
      endTime: '21:15',
      days: allDays,
      note: 'Xem video khoa học hoặc nghe nhạc thư giãn.',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    batch.set(doc(db, 'families', uid, 'students', studentId, 'schedules', makeDocId('sch')), {
      ownerId: uid,
      title: 'Giờ nghỉ ngơi & ngủ',
      mode: 'locked',
      startTime: '21:15',
      endTime: '06:30',
      days: allDays,
      note: 'Đóng thiết bị để ngủ đủ giấc.',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    batch.set(doc(db, 'families', uid, 'students', studentId, 'timetable', makeDocId('tt')), {
      ownerId: uid,
      dayOfWeek: new Date().getDay(),
      startTime: '19:00',
      endTime: '19:45',
      subject: 'Toán học',
      note: 'Ôn tập bài phân số & làm bài 1–4 SGK.',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    batch.set(doc(db, 'families', uid, 'students', studentId, 'timetable', makeDocId('tt')), {
      ownerId: uid,
      dayOfWeek: new Date().getDay(),
      startTime: '19:50',
      endTime: '20:35',
      subject: 'Tiếng Anh',
      note: 'Học 10 từ vựng mới và luyện nghe.',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    batch.set(doc(db, 'families', uid, 'students', studentId, 'tasks', makeDocId('tsk')), {
      ownerId: uid,
      title: 'Hoàn thành 4 bài tập Toán trang 42',
      subject: 'Toán học',
      dueTime: '19:45 hôm nay',
      completed: false,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    batch.set(doc(db, 'families', uid, 'students', studentId, 'tasks', makeDocId('tsk')), {
      ownerId: uid,
      title: 'Đọc lại bài khóa Tiếng Anh Unit 5',
      subject: 'Tiếng Anh',
      dueTime: '20:30 hôm nay',
      completed: false,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    batch.set(doc(db, 'families', uid, 'students', studentId, 'links', makeDocId('lnk')), {
      ownerId: uid,
      title: 'Khan Academy — Học Toán & Khoa học',
      url: 'https://vi.khanacademy.org',
      category: 'study',
      description: 'Bài giảng miễn phí trực quan theo từng chủ đề.',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    batch.set(doc(db, 'families', uid, 'students', studentId, 'links', makeDocId('lnk')), {
      ownerId: uid,
      title: 'YouTube — Kênh giải trí chọn lọc',
      url: 'https://www.youtube.com/watch?v=aqz-KE-bpKQ',
      category: 'entertainment',
      description: 'Video thư giãn trong giờ giải trí.',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    batch.set(doc(db, 'families', uid, 'students', studentId, 'lessons', makeDocId('les')), {
      ownerId: uid,
      title: 'Hướng dẫn ôn tập tối nay',
      subject: 'Thông báo chung',
      content:
        'Con nhớ chuẩn bị vở ghi và làm bài Toán trước, sau đó nghỉ mắt 5 phút rồi học Tiếng Anh nhé. Cần hỏi gì nhắn tin trực tiếp cho bố/mẹ ở mục Nhắn tin.',
      externalUrl: '',
      hasFile: false,
      fileName: '',
      fileMime: '',
      fileSize: 0,
      chunkCount: 0,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}
