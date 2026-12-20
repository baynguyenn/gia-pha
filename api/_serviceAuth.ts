// Phần dùng chung của các hàm máy chủ làm việc với tài khoản bằng khóa bí
// mật SUPABASE_SERVICE_ROLE_KEY (api/shared-account.ts,
// api/provision-account.ts): đọc biến môi trường, kiểm người gọi là Admin,
// đọc lỗi của Supabase Auth.
// Tên file bắt đầu bằng "_" nên Vercel không biến file này thành endpoint.

import { json } from './_cron.js';

export const MIN_PASSWORD = 8;
/** Supabase Auth nhận tối đa 72 byte (không phải 72 ký tự): chữ có dấu chiếm 2–3 byte. */
export const MAX_PASSWORD = 72;

/** Mật khẩu dài quá giới hạn của Supabase Auth (đếm byte UTF-8). */
export function passwordTooLong(password: string): boolean {
  return new TextEncoder().encode(password).length > MAX_PASSWORD;
}

export interface ServiceEnv {
  url: string;
  key: string;
}

/** SUPABASE_URL (hoặc VITE_SUPABASE_URL) + SUPABASE_SERVICE_ROLE_KEY; thiếu thì null. */
export function serviceEnv(): ServiceEnv | null {
  const url = (process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || '').trim().replace(/\/+$/, '');
  const key = (process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim();
  return url && key ? { url, key } : null;
}

export function fail(error: string, status: number, extra: Record<string, unknown> = {}): Response {
  return json({ ok: false, error, ...extra }, status);
}

export function serviceHeaders(env: ServiceEnv, extra: Record<string, string> = {}): Record<string, string> {
  return {
    apikey: env.key,
    Authorization: `Bearer ${env.key}`,
    'Content-Type': 'application/json',
    ...extra,
  };
}

/** Đọc JSON từ yêu cầu gửi tới hoặc từ câu trả lời của Supabase; hỏng thì trả null. */
export async function readJson(src: Request | Response): Promise<any> {
  try {
    return await src.json();
  } catch {
    return null;
  }
}

/** Access token trong "Authorization: Bearer <token>" ('' nếu không có). */
export function bearerToken(request: Request): string {
  const header = (request.headers.get('authorization') || '').trim();
  return /^Bearer\s+\S+$/i.test(header) ? header.replace(/^Bearer\s+/i, '') : '';
}

export type AdminCheck =
  | { ok: true; userId: string }
  | { ok: false; error: 'chua-dang-nhap' | 'khong-phai-admin'; status: 401 | 403 };

/** Người gọi có phải Admin đang hoạt động không (theo bảng accounts). */
export async function checkAdmin(env: ServiceEnv, token: string): Promise<AdminCheck> {
  const notLoggedIn: AdminCheck = { ok: false, error: 'chua-dang-nhap', status: 401 };
  const notAdmin: AdminCheck = { ok: false, error: 'khong-phai-admin', status: 403 };
  const userRes = await fetch(`${env.url}/auth/v1/user`, {
    headers: { apikey: env.key, Authorization: `Bearer ${token}` },
  });
  if (!userRes.ok) return notLoggedIn;
  const user = await readJson(userRes);
  const userId = typeof user?.id === 'string' ? user.id : '';
  if (!/^[0-9a-f-]{36}$/i.test(userId)) return notLoggedIn;

  const accRes = await fetch(
    `${env.url}/rest/v1/accounts?user_id=eq.${userId}&select=role,status`,
    { headers: serviceHeaders(env) },
  );
  // Không đọc được bảng accounts thì từ chối, không đoán theo app_metadata:
  // Admin đã bị khóa vẫn còn app_metadata cũ.
  if (!accRes.ok) return notAdmin;
  const rows = await readJson(accRes);
  if (!Array.isArray(rows)) return notAdmin;
  if (rows.length > 0) {
    return rows[0]?.role === 'admin' && rows[0]?.status === 'hoat_dong' ? { ok: true, userId } : notAdmin;
  }
  // Tài khoản Admin kiểu cũ (chưa có hàng accounts): vai trò ở app_metadata,
  // đúng như cách database tính quyền cho các tài khoản này.
  return user?.app_metadata?.role === 'admin' ? { ok: true, userId } : notAdmin;
}

/** Mã lỗi gọn từ câu trả lời lỗi của Supabase Auth (tạo / sửa người dùng). */
export function authErrorCode(body: any): 'mat-khau-yeu' | 'email-da-dung' | 'email-sai' | 'supabase-loi' {
  const code = String(body?.error_code ?? body?.code ?? '');
  const msg = String(body?.msg ?? body?.message ?? body?.error_description ?? '');
  if (code === 'email_exists' || /already (been )?registered|already exists/i.test(msg)) return 'email-da-dung';
  if (code === 'email_address_invalid' || /validate email|email address .*invalid|invalid .*email/i.test(msg)) {
    return 'email-sai';
  }
  if (code === 'weak_password' || /password/i.test(msg)) return 'mat-khau-yeu';
  return 'supabase-loi';
}

/**
 * Tên miền của trang, dùng làm phần sau @ của các email kỹ thuật (tài khoản
 * dùng chung, tài khoản tên đăng nhập): SITE_URL, rồi tên miền chính của
 * dự án Vercel, rồi địa chỉ của yêu cầu. Bỏ "www.". Chạy trên máy
 * (localhost, địa chỉ IP) thì dùng một tên miền mẫu.
 */
export function siteHost(requestUrl: string): string {
  const hostOf = (value: string): string => {
    const text = value.trim();
    if (!text) return '';
    try {
      return new URL(text.includes('://') ? text : `https://${text}`).hostname.toLowerCase();
    } catch {
      return '';
    }
  };
  let host =
    hostOf(process.env.SITE_URL || '') ||
    hostOf(process.env.VERCEL_PROJECT_PRODUCTION_URL || '') ||
    hostOf(requestUrl);
  host = host.replace(/^www\./, '');
  if (!host || !host.includes('.') || /^[\d.]+$/.test(host)) host = 'gia-pha.example.org';
  return host;
}
