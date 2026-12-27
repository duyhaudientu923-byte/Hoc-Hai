import React from 'react';
import { RefreshCw } from 'lucide-react';

interface State {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<{ children: React.ReactNode }, State> {
  state: State = { hasError: false, message: '' };

  static getDerivedStateFromError(error: Error): State {
    return {
      hasError: true,
      message: error?.message || 'Đã xảy ra lỗi không mong muốn.',
    };
  }

  componentDidCatch(error: Error) {
    console.error('App ErrorBoundary:', error);
  }

  render() {
    if (this.state.hasError) {
      let friendly = 'Ứng dụng gặp sự cố tạm thời. Vui lòng tải lại trang.';
      if (this.state.message.includes('Quota exceeded')) {
        friendly = 'Đã đạt giới hạn sử dụng dữ liệu trong ngày. Hệ thống sẽ đặt lại vào ngày mai.';
      } else if (this.state.message.includes('Missing or insufficient permissions')) {
        friendly = 'Tài khoản hiện tại không có quyền truy cập dữ liệu này. Vui lòng đăng nhập lại bằng tài khoản Google gia đình đã xác minh.';
      }

      return (
        <div className="min-h-screen flex items-center justify-center bg-slate-50 p-6">
          <div className="max-w-md w-full bg-white border border-slate-200 rounded-2xl p-6 text-center">
            <h1 className="text-lg font-semibold text-slate-900">Không thể hiển thị nội dung</h1>
            <p className="mt-2 text-sm text-slate-600 leading-relaxed">{friendly}</p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="mt-5 inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-teal-700 text-white text-sm font-medium hover:bg-teal-800 transition-colors"
            >
              <RefreshCw className="w-4 h-4" />
              Tải lại ứng dụng
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
