import { useState } from 'react';
import type { User } from 'firebase/auth';
import {
  ArrowLeft,
  BookOpen,
  GraduationCap,
  KeyRound,
  LogOut,
  ShieldCheck,
  UserCheck,
} from 'lucide-react';
import {
  APP_ICON_IMAGE,
  HERO_DESK_IMAGE,
  LIMITS,
  REGEX,
  type Family,
  type Student,
} from '../types/app';
import { createOrUpdateFamily, createStudent } from '../lib/dataService';
import { PinModal } from './PinModal';
import { PWAInstallButton } from './PWAInstallButton';

interface AuthRoleGateProps {
  user: User | null;
  family: Family | null;
  students: Student[];
  onSignIn: () => Promise<void>;
  onSignOut: () => Promise<void>;
  onEnterParent: () => void;
  onEnterStudent: (student: Student) => void;
}

export function AuthRoleGate({
  user,
  family,
  students,
  onSignIn,
  onSignOut,
  onEnterParent,
  onEnterStudent,
}: AuthRoleGateProps) {
  const [signingIn, setSigningIn] = useState(false);
  const [authError, setAuthError] = useState('');

  // First-time family setup state
  const [familyName, setFamilyName] = useState('Gia đình của tôi');
  const [parentPin, setParentPin] = useState('');
  const [confirmPin, setConfirmPin] = useState('');
  const [firstStudentName, setFirstStudentName] = useState('');
  const [firstStudentGrade, setFirstStudentGrade] = useState('');
  const [firstStudentCode, setFirstStudentCode] = useState('');
  const [setupBusy, setSetupBusy] = useState(false);
  const [setupError, setSetupError] = useState('');

  // Role choice state
  const [pinModalOpen, setPinModalOpen] = useState(false);
  const [studentModeOpen, setStudentModeOpen] = useState(false);
  const [studentNameInput, setStudentNameInput] = useState('');
  const [studentCodeInput, setStudentCodeInput] = useState('');
  const [studentLoginError, setStudentLoginError] = useState('');

  const handleGoogleSignIn = async () => {
    setSigningIn(true);
    setAuthError('');
    try {
      await onSignIn();
    } catch (e) {
      setAuthError(
        e instanceof Error
          ? e.message
          : 'Không thể đăng nhập bằng Google. Vui lòng thử lại.',
      );
    } finally {
      setSigningIn(false);
    }
  };

  const handleCreateFamily = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    setSetupError('');
    if (!REGEX.pin.test(parentPin.trim())) {
      setSetupError('Mã PIN phụ huynh cần từ 4 đến 8 chữ số.');
      return;
    }
    if (parentPin.trim() !== confirmPin.trim()) {
      setSetupError('Mã PIN xác nhận chưa khớp.');
      return;
    }
    if (firstStudentName.trim() && !REGEX.accessCode.test(firstStudentCode.trim())) {
      setSetupError('Mã học sinh gồm 4–12 ký tự chữ hoặc số, không dấu.');
      return;
    }

    setSetupBusy(true);
    try {
      await createOrUpdateFamily(
        user.uid,
        {
          familyName: familyName.trim() || 'Gia đình của tôi',
          parentPin: parentPin.trim(),
          kioskStrictMode: true,
          lockMessage:
            'Đã hết khung giờ mở máy. Con hãy nghỉ ngơi, uống nước và hẹn gặp lại vào giờ học tiếp theo nhé.',
        },
        true,
      );
      if (firstStudentName.trim() && firstStudentCode.trim()) {
        await createStudent(user.uid, {
          name: firstStudentName.trim(),
          grade: firstStudentGrade.trim(),
          accessCode: firstStudentCode.trim(),
        });
      }
    } catch (err) {
      setSetupError(err instanceof Error ? err.message : 'Không thể khởi tạo dữ liệu gia đình.');
    } finally {
      setSetupBusy(false);
    }
  };

  const handleStudentVerify = (e: React.FormEvent) => {
    e.preventDefault();
    setStudentLoginError('');
    const targetName = studentNameInput.trim().toLowerCase();
    const targetCode = studentCodeInput.trim();
    if (!targetName || !targetCode) {
      setStudentLoginError('Vui lòng nhập đầy đủ tên học sinh và mã học sinh.');
      return;
    }
    const matched = students.find(
      (s) =>
        s.name.trim().toLowerCase() === targetName && s.accessCode.trim() === targetCode,
    );
    if (!matched) {
      setStudentLoginError(
        'Tên học sinh hoặc mã truy cập chưa đúng. Hãy kiểm tra lại với phụ huynh.',
      );
      return;
    }
    onEnterStudent(matched);
  };

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col lg:grid lg:grid-cols-12">
      {/* Visual Hero Split Panel */}
      <div className="relative lg:col-span-6 xl:col-span-7 min-h-[260px] lg:min-h-screen overflow-hidden bg-teal-950 flex flex-col justify-between p-6 sm:p-10 lg:p-14">
        <img
          src={HERO_DESK_IMAGE}
          alt="Bàn học gọn gàng bên ánh nắng tự nhiên"
          referrerPolicy="no-referrer"
          className="absolute inset-0 w-full h-full object-cover opacity-85"
        />
        <div className="absolute inset-0 bg-gradient-to-t from-slate-950/90 via-slate-900/50 to-slate-900/35" />

        <div className="relative z-10 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <img
              src={APP_ICON_IMAGE}
              alt="Biểu tượng HọcCùngCon"
              className="w-10 h-10 rounded-xl object-cover shrink-0 border border-white/20"
            />
            <span className="text-lg font-semibold tracking-tight text-white whitespace-nowrap">
              HọcCùngCon
            </span>
          </div>
          <div className="hidden sm:block">
            <PWAInstallButton compact />
          </div>
        </div>

        <div className="relative z-10 max-w-xl mt-10 lg:mt-0">
          <h1 className="text-2xl sm:text-4xl lg:text-5xl font-semibold text-white tracking-tight leading-[1.15] [text-wrap:balance]">
            Đồng hành cùng lịch học mỗi ngày trên cả PC và điện thoại
          </h1>
          <p className="mt-4 text-sm sm:text-base text-slate-200 leading-relaxed max-w-lg">
            Dùng chung một tài khoản gia đình, phân quyền rõ ràng giữa phụ huynh và từng học sinh bằng tên và mã riêng. Tự động nhắc giờ học, giờ giải trí, gửi file bài học và nhắn tin trực tiếp.
          </p>
        </div>
      </div>

      {/* Action Panel */}
      <div className="lg:col-span-6 xl:col-span-5 flex items-center justify-center p-6 sm:p-10 lg:p-12 bg-white">
        <div className="w-full max-w-md">
          {!user ? (
            <div>
              <h2 className="text-2xl font-semibold text-slate-900 tracking-tight">
                Đăng nhập tài khoản gia đình
              </h2>
              <p className="mt-2 text-sm text-slate-600 leading-relaxed">
                Sử dụng cùng một tài khoản Google trên máy phụ huynh và máy học sinh để đồng bộ thời khóa biểu, bài học và tin nhắn theo thời gian thực.
              </p>

              <button
                type="button"
                onClick={handleGoogleSignIn}
                disabled={signingIn}
                className="mt-7 w-full min-h-[48px] px-5 py-3 rounded-xl bg-teal-700 text-white text-sm font-semibold hover:bg-teal-800 disabled:opacity-60 transition-colors flex items-center justify-center gap-2.5"
              >
                <UserCheck className="w-4 h-4" />
                {signingIn ? 'Đang mở đăng nhập Google...' : 'Tiếp tục với Google'}
              </button>

              {authError && (
                <p className="mt-3 text-xs font-medium text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
                  {authError}
                </p>
              )}

              <div className="mt-8 pt-6 border-t border-slate-200 space-y-3 text-sm text-slate-600">
                <p className="font-medium text-slate-900">Thiết kế cho cả hai vai trò</p>
                <div className="flex items-start gap-3">
                  <ShieldCheck className="w-4 h-4 text-teal-700 shrink-0 mt-0.5" />
                  <span>Phụ huynh kiểm soát khung giờ học, giờ giải trí, giờ khóa máy, file bài học và link web được phép mở.</span>
                </div>
                <div className="flex items-start gap-3">
                  <GraduationCap className="w-4 h-4 text-teal-700 shrink-0 mt-0.5" />
                  <span>Học sinh mở không gian khóa tập trung không nút tắt, chỉ rời khỏi khi có mã PIN phụ huynh.</span>
                </div>
              </div>

              <div className="mt-6 sm:hidden">
                <PWAInstallButton />
              </div>
            </div>
          ) : !family ? (
            <form onSubmit={handleCreateFamily} className="space-y-4">
              <div>
                <h2 className="text-2xl font-semibold text-slate-900 tracking-tight">
                  Thiết lập không gian gia đình
                </h2>
                <p className="mt-1.5 text-sm text-slate-600">
                  Tài khoản: <span className="font-medium text-slate-800">{user.email}</span>
                </p>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1.5">
                  Tên gia đình
                </label>
                <input
                  type="text"
                  required
                  maxLength={LIMITS.familyName}
                  value={familyName}
                  onChange={(e) => setFamilyName(e.target.value)}
                  placeholder="Ví dụ: Gia đình Minh Anh"
                  className="w-full min-h-[44px] rounded-xl border border-slate-300 px-3.5 text-sm focus:border-teal-700 focus:outline-none"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1.5">
                    Mã PIN phụ huynh (4–8 số)
                  </label>
                  <input
                    type="password"
                    required
                    inputMode="numeric"
                    maxLength={8}
                    value={parentPin}
                    onChange={(e) => setParentPin(e.target.value.replace(/[^0-9]/g, ''))}
                    placeholder="Ví dụ: 1234"
                    className="w-full min-h-[44px] rounded-xl border border-slate-300 px-3.5 text-sm font-mono tabular-nums focus:border-teal-700 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1.5">
                    Nhập lại mã PIN
                  </label>
                  <input
                    type="password"
                    required
                    inputMode="numeric"
                    maxLength={8}
                    value={confirmPin}
                    onChange={(e) => setConfirmPin(e.target.value.replace(/[^0-9]/g, ''))}
                    placeholder="Xác nhận PIN"
                    className="w-full min-h-[44px] rounded-xl border border-slate-300 px-3.5 text-sm font-mono tabular-nums focus:border-teal-700 focus:outline-none"
                  />
                </div>
              </div>

              <div className="pt-3 border-t border-slate-200 space-y-3">
                <p className="text-xs font-medium text-slate-700">
                  Thêm học sinh đầu tiên (có thể thêm sau)
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <input
                    type="text"
                    maxLength={LIMITS.studentName}
                    value={firstStudentName}
                    onChange={(e) => setFirstStudentName(e.target.value)}
                    placeholder="Tên học sinh (VD: Minh Anh)"
                    className="w-full min-h-[44px] rounded-xl border border-slate-300 px-3.5 text-sm focus:border-teal-700 focus:outline-none"
                  />
                  <input
                    type="text"
                    maxLength={LIMITS.grade}
                    value={firstStudentGrade}
                    onChange={(e) => setFirstStudentGrade(e.target.value)}
                    placeholder="Lớp (VD: Lớp 6A)"
                    className="w-full min-h-[44px] rounded-xl border border-slate-300 px-3.5 text-sm focus:border-teal-700 focus:outline-none"
                  />
                </div>
                <input
                  type="text"
                  maxLength={12}
                  value={firstStudentCode}
                  onChange={(e) => setFirstStudentCode(e.target.value.replace(/[^a-zA-Z0-9]/g, ''))}
                  placeholder="Mã học sinh (4–12 chữ/số, VD: 2026)"
                  className="w-full min-h-[44px] rounded-xl border border-slate-300 px-3.5 text-sm font-mono focus:border-teal-700 focus:outline-none"
                />
              </div>

              {setupError && (
                <p className="text-xs font-medium text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
                  {setupError}
                </p>
              )}

              <button
                type="submit"
                disabled={setupBusy}
                className="w-full min-h-[48px] rounded-xl bg-teal-700 text-white text-sm font-semibold hover:bg-teal-800 disabled:opacity-60 transition-colors"
              >
                {setupBusy ? 'Đang khởi tạo...' : 'Hoàn tất thiết lập'}
              </button>

              <button
                type="button"
                onClick={onSignOut}
                className="w-full py-2 text-xs text-slate-500 hover:text-slate-800 transition-colors"
              >
                Đổi tài khoản Google khác
              </button>
            </form>
          ) : !studentModeOpen ? (
            <div>
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs font-medium text-slate-500">{family.familyName}</p>
                <button
                  type="button"
                  onClick={onSignOut}
                  className="inline-flex items-center gap-1.5 text-xs text-slate-500 hover:text-slate-900 transition-colors"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  Đổi tài khoản
                </button>
              </div>
              <h2 className="mt-1.5 text-2xl font-semibold text-slate-900 tracking-tight">
                Chọn vai trò sử dụng
              </h2>
              <p className="mt-1.5 text-sm text-slate-600">
                Chọn chế độ phù hợp với thiết bị hiện tại. Sau khi vào chế độ Học sinh, thiết bị sẽ không có nút tắt cho đến khi phụ huynh mở khóa bằng PIN.
              </p>

              <div className="mt-6 space-y-3">
                <button
                  type="button"
                  onClick={() => setPinModalOpen(true)}
                  className="w-full text-left p-5 rounded-2xl border border-slate-200 bg-white hover:border-teal-700 hover:bg-teal-50/40 transition-colors flex items-start gap-4"
                >
                  <div className="w-12 h-12 rounded-xl bg-teal-700 text-white flex items-center justify-center shrink-0">
                    <ShieldCheck className="w-6 h-6" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-base font-semibold text-slate-900">Phụ huynh</span>
                      <KeyRound className="w-4 h-4 text-slate-400 shrink-0" />
                    </div>
                    <p className="mt-1 text-xs text-slate-600 leading-relaxed">
                      Đặt khung giờ học, giải trí, gửi file bài học, thêm link web, giao việc và nhắn tin. Yêu cầu mã PIN phụ huynh.
                    </p>
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setStudentLoginError('');
                    setStudentModeOpen(true);
                  }}
                  className="w-full text-left p-5 rounded-2xl border border-slate-200 bg-white hover:border-slate-900 hover:bg-slate-50 transition-colors flex items-start gap-4"
                >
                  <div className="w-12 h-12 rounded-xl bg-slate-900 text-white flex items-center justify-center shrink-0">
                    <BookOpen className="w-6 h-6" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-base font-semibold text-slate-900">Học sinh</span>
                      <span className="text-xs text-slate-500 shrink-0 tabular-nums">
                        {students.length} hồ sơ
                      </span>
                    </div>
                    <p className="mt-1 text-xs text-slate-600 leading-relaxed">
                      Đăng nhập bằng tên học sinh và mã riêng để vào không gian học tập, xem bài học và mở mục giải trí đúng giờ.
                    </p>
                  </div>
                </button>
              </div>

              <div className="mt-6 sm:hidden">
                <PWAInstallButton />
              </div>
            </div>
          ) : (
            <div>
              <button
                type="button"
                onClick={() => setStudentModeOpen(false)}
                className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-600 hover:text-slate-900 transition-colors"
              >
                <ArrowLeft className="w-4 h-4" />
                Chọn lại vai trò
              </button>

              <h2 className="mt-4 text-2xl font-semibold text-slate-900 tracking-tight">
                Vào chế độ Học sinh
              </h2>
              <p className="mt-1.5 text-sm text-slate-600">
                Nhập tên học sinh và mã riêng do phụ huynh cấp để mở góc học tập của bạn.
              </p>

              {students.length === 0 ? (
                <div className="mt-6 rounded-xl border border-slate-200 bg-slate-50 p-5 text-sm text-slate-600">
                  Chưa có hồ sơ học sinh nào. Phụ huynh hãy vào mục Phụ huynh để tạo tên và mã học sinh trước.
                </div>
              ) : (
                <form onSubmit={handleStudentVerify} className="mt-5 space-y-4">
                  <div>
                    <p className="text-xs font-medium text-slate-600 mb-2">Chọn nhanh tên học sinh</p>
                    <div className="flex flex-wrap gap-2">
                      {students.map((s) => {
                        const selected =
                          studentNameInput.trim().toLowerCase() === s.name.trim().toLowerCase();
                        return (
                          <button
                            key={s.id}
                            type="button"
                            onClick={() => {
                              setStudentNameInput(s.name);
                              setStudentLoginError('');
                            }}
                            className={`px-3.5 py-2 rounded-lg text-sm font-medium border transition-colors ${
                              selected
                                ? 'bg-slate-900 text-white border-slate-900'
                                : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                            }`}
                          >
                            {s.name}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1.5">
                      Tên học sinh
                    </label>
                    <input
                      type="text"
                      required
                      maxLength={LIMITS.studentName}
                      value={studentNameInput}
                      onChange={(e) => {
                        setStudentNameInput(e.target.value);
                        setStudentLoginError('');
                      }}
                      placeholder="Nhập chính xác tên học sinh"
                      className="w-full min-h-[44px] rounded-xl border border-slate-300 px-3.5 text-sm focus:border-teal-700 focus:outline-none"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1.5">
                      Mã học sinh
                    </label>
                    <input
                      type="password"
                      required
                      maxLength={12}
                      value={studentCodeInput}
                      onChange={(e) => {
                        setStudentCodeInput(e.target.value);
                        setStudentLoginError('');
                      }}
                      placeholder="Nhập mã truy cập"
                      className="w-full min-h-[44px] rounded-xl border border-slate-300 px-3.5 text-sm font-mono focus:border-teal-700 focus:outline-none"
                    />
                  </div>

                  {studentLoginError && (
                    <p className="text-xs font-medium text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
                      {studentLoginError}
                    </p>
                  )}

                  <button
                    type="submit"
                    className="w-full min-h-[48px] rounded-xl bg-slate-900 text-white text-sm font-semibold hover:bg-slate-800 transition-colors"
                  >
                    Bắt đầu vào học
                  </button>
                </form>
              )}
            </div>
          )}
        </div>
      </div>

      {family && (
        <PinModal
          open={pinModalOpen}
          title="Xác nhận quyền Phụ huynh"
          subtitle="Nhập mã PIN để vào bảng quản lý gia đình"
          expectedPin={family.parentPin}
          confirmLabel="Mở bảng Phụ huynh"
          onClose={() => setPinModalOpen(false)}
          onSuccess={() => {
            setPinModalOpen(false);
            onEnterParent();
          }}
        />
      )}
    </div>
  );
}
