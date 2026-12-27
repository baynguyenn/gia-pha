/** Lọc lỗi trước khi gửi về máy chủ (hàm thuần, có test scripts/test-mo-phan.ts). */
const IGNORED: RegExp[] = [
  /ResizeObserver loop/i,
  /^Script error\.?$/i,
  /Failed to fetch$/i,
  /NetworkError when attempting to fetch/i,
  /^Load failed$/i,
  /The (user aborted|operation was aborted)/i,
  /AbortError/i,
  // Trình duyệt trong Zalo tự gọi cầu nối zaloJSV2 của nó khi chưa có; app không dùng biến này.
  /\bzaloJSV2\b/,
];

/** Lỗi này có nên gửi không: bỏ lỗi không phải của app. */
export function shouldReport(message: string, stack = ''): boolean {
  const msg = message.trim();
  if (!msg) return false;
  if (IGNORED.some((re) => re.test(msg))) return false;
  // Lỗi do tiện ích cài trong trình duyệt, không phải do app.
  if (/(chrome|moz|safari(-web)?)-extension:\/\//i.test(stack) || /(chrome|moz|safari(-web)?)-extension:\/\//i.test(msg)) {
    return false;
  }
  return true;
}
