import React from 'react';
import { reportClientError } from '../lib/errorReport';

interface ErrorBoundaryProps {
  children: React.ReactNode;
  /** Values that reset the boundary when any of them changes (compared by value). */
  resetKeys?: unknown[];
  onReset?: () => void;
}

interface ErrorBoundaryState {
  error: Error | null;
}

/**
 * Catches a render/effect error inside one tab so it never blanks the whole
 * app (the edit tab once crashed and left only the cream background, with no
 * message). Shows the error in plain language with the technical detail below,
 * and a button back to the main tree.
 */
export class ErrorBoundary extends React.Component<
  ErrorBoundaryProps,
  ErrorBoundaryState
> {
  state: ErrorBoundaryState = { error: null };

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return { error };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo) {
    console.error('[gia-pha] Lỗi giao diện:', error, info.componentStack);
    // Gửi về máy chủ để Admin thấy (người dùng thường không báo lỗi).
    reportClientError(error, info.componentStack ? `Thành phần:${info.componentStack}` : '');
  }

  componentDidUpdate(prevProps: ErrorBoundaryProps) {
    if (!this.state.error) return;
    const prev = prevProps.resetKeys ?? [];
    const next = this.props.resetKeys ?? [];
    if (
      prev.length !== next.length ||
      prev.some((v, i) => v !== next[i])
    ) {
      this.setState({ error: null });
    }
  }

  render() {
    if (this.state.error) {
      const err = this.state.error;
      return (
        <div className="flex-1 flex items-center justify-center p-6 bg-[#fdf8ef]">
          <div className="w-full max-w-lg bg-white rounded-2xl shadow-xl border-2 border-red-900/20 p-6 space-y-3">
            <h2 className="text-base font-extrabold text-red-900">
              Đã có lỗi khi hiển thị phần này
            </h2>
            <p className="text-sm text-stone-700">
              Ứng dụng vẫn chạy, chỉ phần này gặp lỗi. Bấm nút dưới để quay lại sơ đồ
              chính.
            </p>
            <pre className="text-xs bg-stone-100 border border-stone-200 rounded-lg p-3 overflow-x-auto whitespace-pre-wrap break-words text-red-800">
              {err.name}: {err.message}
              {err.stack ? `\n${err.stack}` : ''}
            </pre>
            <button
              type="button"
              onClick={() => {
                this.setState({ error: null });
                this.props.onReset?.();
              }}
              className="w-full py-2.5 rounded-xl bg-red-800 hover:bg-red-900 text-white text-sm font-bold cursor-pointer"
            >
              Quay lại Sơ đồ Gia phả chính
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
