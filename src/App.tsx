import { useEffect, useState } from 'react';
import { onAuthStateChanged, signInWithPopup, signOut, type User } from 'firebase/auth';
import {
  collection,
  doc,
  limit,
  onSnapshot,
  query,
  where,
} from 'firebase/firestore';
import { Loader2 } from 'lucide-react';
import {
  type AppRole,
  type ChatMessage,
  type Family,
  type FocusAlert,
  type Lesson,
  type ScheduleWindow,
  type Student,
  type StudyTask,
  type TimetableEntry,
  type WebLink,
} from './types/app';
import { auth, db, googleProvider, handleFirestoreError, OperationType, testConnection } from './lib/firebase';
import { ErrorBoundary } from './components/ErrorBoundary';
import { AuthRoleGate } from './components/AuthRoleGate';
import { StudentWorkspace } from './components/StudentWorkspace';
import { ParentDashboard } from './components/ParentDashboard';
import { OfflineBanner } from './components/PWAInstallButton';

const SESSION_ROLE_KEY = 'hcc_active_role';
const SESSION_STUDENT_KEY = 'hcc_active_student_id';

function AppShell() {
  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [familyLoaded, setFamilyLoaded] = useState(false);
  const [family, setFamily] = useState<Family | null>(null);
  const [students, setStudents] = useState<Student[]>([]);

  const [activeRole, setActiveRole] = useState<AppRole | null>(() => {
    try {
      const saved = localStorage.getItem(SESSION_ROLE_KEY);
      return saved === 'student' || saved === 'parent' ? saved : null;
    } catch {
      return null;
    }
  });
  const [selectedStudentId, setSelectedStudentId] = useState<string | null>(() => {
    try {
      return localStorage.getItem(SESSION_STUDENT_KEY);
    } catch {
      return null;
    }
  });

  // Live subcollection data for selected student
  const [schedules, setSchedules] = useState<ScheduleWindow[]>([]);
  const [timetable, setTimetable] = useState<TimetableEntry[]>([]);
  const [tasks, setTasks] = useState<StudyTask[]>([]);
  const [lessons, setLessons] = useState<Lesson[]>([]);
  const [links, setLinks] = useState<WebLink[]>([]);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [alerts, setAlerts] = useState<FocusAlert[]>([]);

  useEffect(() => {
    testConnection();
    const unsub = onAuthStateChanged(auth, (currentUser) => {
      setUser(currentUser);
      setAuthReady(true);
      if (!currentUser) {
        setFamily(null);
        setFamilyLoaded(false);
        setStudents([]);
      }
    });
    return unsub;
  }, []);

  const uid = user?.uid ?? null;

  // Subscribe to Family root doc and Students list
  useEffect(() => {
    if (!authReady || !uid) return;
    setFamilyLoaded(false);

    const familyRef = doc(db, 'families', uid);
    const unsubFamily = onSnapshot(
      familyRef,
      (snap) => {
        if (snap.exists()) {
          setFamily({ id: snap.id, ...(snap.data() as Omit<Family, 'id'>) });
        } else {
          setFamily(null);
        }
        setFamilyLoaded(true);
      },
      (err) => {
        setFamilyLoaded(true);
        handleFirestoreError(err, OperationType.GET, `families/${uid}`);
      },
    );

    const studentsPath = `families/${uid}/students`;
    const studentsQ = query(
      collection(db, 'families', uid, 'students'),
      where('ownerId', '==', uid),
      limit(20),
    );
    const unsubStudents = onSnapshot(
      studentsQ,
      (snap) => {
        const rows: Student[] = snap.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<Student, 'id'>),
        }));
        setStudents(rows);
        setSelectedStudentId((prev) => {
          if (prev && rows.some((r) => r.id === prev)) return prev;
          return rows[0]?.id ?? null;
        });
      },
      (err) => handleFirestoreError(err, OperationType.LIST, studentsPath),
    );

    return () => {
      unsubFamily();
      unsubStudents();
    };
  }, [authReady, uid]);

  // Subscribe to selected student's subcollections (only when family & student exist)
  const activeStudentId = selectedStudentId && students.some((s) => s.id === selectedStudentId)
    ? selectedStudentId
    : null;

  useEffect(() => {
    if (!authReady || !uid || !family || !activeStudentId) {
      setSchedules([]);
      setTimetable([]);
      setTasks([]);
      setLessons([]);
      setLinks([]);
      setMessages([]);
      setAlerts([]);
      return;
    }

    const base = `families/${uid}/students/${activeStudentId}`;

    const unsubSchedules = onSnapshot(
      query(
        collection(db, base, 'schedules'),
        where('ownerId', '==', uid),
        limit(40),
      ),
      (snap) => {
        setSchedules(
          snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<ScheduleWindow, 'id'>) })),
        );
      },
      (err) => handleFirestoreError(err, OperationType.LIST, `${base}/schedules`),
    );

    const unsubTimetable = onSnapshot(
      query(
        collection(db, base, 'timetable'),
        where('ownerId', '==', uid),
        limit(80),
      ),
      (snap) => {
        setTimetable(
          snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<TimetableEntry, 'id'>) })),
        );
      },
      (err) => handleFirestoreError(err, OperationType.LIST, `${base}/timetable`),
    );

    const unsubTasks = onSnapshot(
      query(
        collection(db, base, 'tasks'),
        where('ownerId', '==', uid),
        limit(80),
      ),
      (snap) => {
        const list = snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<StudyTask, 'id'>) }));
        list.sort((a, b) => Number(a.completed) - Number(b.completed));
        setTasks(list);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, `${base}/tasks`),
    );

    const unsubLessons = onSnapshot(
      query(
        collection(db, base, 'lessons'),
        where('ownerId', '==', uid),
        limit(50),
      ),
      (snap) => {
        const list = snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Lesson, 'id'>) }));
        list.sort((a, b) => (b.createdAt?.toMillis?.() ?? Date.now()) - (a.createdAt?.toMillis?.() ?? Date.now()));
        setLessons(list);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, `${base}/lessons`),
    );

    const unsubLinks = onSnapshot(
      query(
        collection(db, base, 'links'),
        where('ownerId', '==', uid),
        limit(60),
      ),
      (snap) => {
        setLinks(
          snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<WebLink, 'id'>) })),
        );
      },
      (err) => handleFirestoreError(err, OperationType.LIST, `${base}/links`),
    );

    const unsubMessages = onSnapshot(
      query(
        collection(db, base, 'messages'),
        where('ownerId', '==', uid),
        limit(120),
      ),
      (snap) => {
        const list = snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<ChatMessage, 'id'>) }));
        list.sort((a, b) => (a.createdAt?.toMillis?.() ?? Date.now()) - (b.createdAt?.toMillis?.() ?? Date.now()));
        setMessages(list);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, `${base}/messages`),
    );

    const unsubAlerts = onSnapshot(
      query(
        collection(db, base, 'alerts'),
        where('ownerId', '==', uid),
        limit(50),
      ),
      (snap) => {
        const list = snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<FocusAlert, 'id'>) }));
        list.sort((a, b) => (b.createdAt?.toMillis?.() ?? Date.now()) - (a.createdAt?.toMillis?.() ?? Date.now()));
        setAlerts(list);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, `${base}/alerts`),
    );

    return () => {
      unsubSchedules();
      unsubTimetable();
      unsubTasks();
      unsubLessons();
      unsubLinks();
      unsubMessages();
      unsubAlerts();
    };
  }, [authReady, uid, family, activeStudentId]);

  const persistRole = (role: AppRole | null, studentId?: string | null) => {
    setActiveRole(role);
    try {
      if (role) localStorage.setItem(SESSION_ROLE_KEY, role);
      else localStorage.removeItem(SESSION_ROLE_KEY);
      if (studentId !== undefined) {
        if (studentId) localStorage.setItem(SESSION_STUDENT_KEY, studentId);
        else localStorage.removeItem(SESSION_STUDENT_KEY);
      }
    } catch {
      // ignore storage errors
    }
  };

  const handleSignIn = async () => {
    await signInWithPopup(auth, googleProvider);
  };

  const handleSignOut = async () => {
    persistRole(null, null);
    await signOut(auth);
  };

  if (!authReady || (user && !familyLoaded)) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center bg-slate-50 p-6">
        <Loader2 className="w-7 h-7 animate-spin text-teal-700" />
        <p className="mt-3 text-sm text-slate-600">Đang kết nối dữ liệu gia đình...</p>
      </div>
    );
  }

  // If persisted as student mode on reload/reboot, auto-resume directly into StudentWorkspace!
  const activeStudent = activeStudentId
    ? students.find((s) => s.id === activeStudentId) || null
    : null;

  if (user && family && activeRole === 'student' && activeStudent) {
    return (
      <>
        <StudentWorkspace
          uid={user.uid}
          family={family}
          student={activeStudent}
          schedules={schedules}
          timetable={timetable}
          tasks={tasks}
          lessons={lessons}
          links={links}
          messages={messages}
          onParentUnlock={() => persistRole(null)}
        />
        <OfflineBanner />
      </>
    );
  }

  if (user && family && activeRole === 'parent') {
    return (
      <>
        <ParentDashboard
          uid={user.uid}
          userEmail={user.email || ''}
          family={family}
          students={students}
          selectedStudentId={activeStudentId}
          onSelectStudent={(id) => {
            setSelectedStudentId(id);
            try {
              localStorage.setItem(SESSION_STUDENT_KEY, id);
            } catch {
              // ignore
            }
          }}
          schedules={schedules}
          timetable={timetable}
          tasks={tasks}
          lessons={lessons}
          links={links}
          messages={messages}
          alerts={alerts}
          onSwitchRole={() => persistRole(null)}
          onSignOut={handleSignOut}
        />
        <OfflineBanner />
      </>
    );
  }

  return (
    <>
      <AuthRoleGate
        user={user}
        family={family}
        students={students}
        onSignIn={handleSignIn}
        onSignOut={handleSignOut}
        onEnterParent={() => persistRole('parent')}
        onEnterStudent={(student) => {
          setSelectedStudentId(student.id);
          persistRole('student', student.id);
        }}
      />
      <OfflineBanner />
    </>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <AppShell />
    </ErrorBoundary>
  );
}
