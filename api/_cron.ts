// Phần dùng chung của các hàm Cron (api/remind-gio.ts, api/keep-alive.ts):
// trả JSON và kiểm tra "Authorization: Bearer <CRON_SECRET>" — đúng dạng Cron
// của Vercel tự gửi kèm khi biến CRON_SECRET đã đặt.
// Tên file bắt đầu bằng "_" nên Vercel không biến file này thành endpoint.

import { createHash, timingSafeEqual } from 'node:crypto';

export function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'content-type': 'application/json; charset=utf-8',
      'cache-control': 'no-store',
    },
  });
}

/** Giá trị CRON_SECRET (đã bỏ khoảng trắng hai đầu); chuỗi rỗng nếu chưa đặt. */
export function cronSecret(): string {
  return (process.env.CRON_SECRET || '').trim();
}

/**
 * So sánh hai chuỗi trong thời gian không đổi: băm SHA-256 cả hai (cùng độ
 * dài) rồi timingSafeEqual, nên thời gian trả lời không lộ chuỗi sai từ ký
 * tự thứ mấy hay dài bao nhiêu.
 */
export function safeEqual(a: string, b: string): boolean {
  const ha = createHash('sha256').update(a, 'utf8').digest();
  const hb = createHash('sha256').update(b, 'utf8').digest();
  return timingSafeEqual(ha, hb);
}

/** true khi request mang đúng "Authorization: Bearer <secret>" (secret rỗng → luôn false). */
export function hasCronBearer(request: Request, secret: string): boolean {
  if (!secret) return false;
  const header = (request.headers.get('authorization') || '').trim();
  return safeEqual(header, `Bearer ${secret}`);
}

/** Trả lời 401 chung cho request thiếu hoặc sai CRON_SECRET. */
export function unauthorized(): Response {
  return json(
    {
      error: 'unauthorized',
      message: 'Thiếu hoặc sai tiêu đề Authorization: Bearer <CRON_SECRET>.',
    },
    401,
  );
}
