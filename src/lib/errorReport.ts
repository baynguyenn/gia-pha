/**
 * Gửi lỗi giao diện về máy chủ (bảng client_errors) để Admin thấy, vì
 * người lớn tuổi gặp lỗi thường không báo. Chỉ gửi khi đã đăng nhập (máy
 * chủ tự bỏ qua người chưa đăng nhập), mỗi lần mở trang tối đa 10 lỗi khác
 * nhau, bỏ các lỗi không phải của app (tiện ích trình duyệt, mất mạng).
 */
import { supabase } from './supabase';
import { shouldReport } from '../utils/errorFilter';

const MAX_PER_PAGE_LOAD = 10;
const sent = new Set<string>();

/** Tên tệp mã đang chạy (vd. index-abc123.js): biết lỗi thuộc bản nào. */
function buildTag(): string {
  if (typeof document === 'undefined') return '';
  const src = document.querySelector<HTMLScriptElement>('script[type="module"][src]')?.src ?? '';
  return src.split('/').pop() ?? '';
}

export function reportClientError(error: unknown, extra = ''): void {
  if (!supabase || !import.meta.env.PROD) return;
  const err = error instanceof Error ? error : new Error(String(error ?? 'Lỗi không rõ'));
  const message = `${err.name}: ${err.message}`.slice(0, 500);
  const stack = err.stack ?? '';
  if (!shouldReport(err.message, stack)) return;
  if (sent.has(message) || sent.size >= MAX_PER_PAGE_LOAD) return;
  sent.add(message);
  const detail = [stack, extra, buildTag() ? `Bản: ${buildTag()}` : ''].filter(Boolean).join('\n\n');
  void supabase
    .rpc('log_client_error', {
      p_thong_bao: message,
      p_chi_tiet: detail.slice(0, 4000),
      p_trang: window.location.href,
      p_trinh_duyet: navigator.userAgent,
    })
    .then(
      () => undefined,
      () => undefined,
    );
}

/** Bắt lỗi chưa ai xử lý trên cả trang (gọi một lần ở main.tsx). */
export function installGlobalErrorReporting(): void {
  window.addEventListener('error', (e) => {
    reportClientError(e.error ?? e.message, e.filename ? `Tệp: ${e.filename}:${e.lineno}:${e.colno}` : '');
  });
  window.addEventListener('unhandledrejection', (e) => {
    reportClientError(e.reason, 'Promise không được xử lý');
  });
}
