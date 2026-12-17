// Tài khoản dùng chung: tạo lần đầu hoặc đổi mật khẩu. CHỈ ADMIN gọi được.
//
// Vì sao cần hàm máy chủ: tạo người dùng đăng nhập (và đặt mật khẩu cho
// người khác) cần khóa bí mật SUPABASE_SERVICE_ROLE_KEY, khóa này không bao
// giờ được nằm trong mã chạy trên trình duyệt. Trình duyệt của Admin gửi mật
// khẩu mới kèm phiên đăng nhập của chính Admin; hàm này kiểm phiên đó đúng là
// Admin đang hoạt động rồi mới làm.
//
// POST /api/shared-account
//   Tiêu đề:  Authorization: Bearer <access token của Admin>
//   Nội dung: { "password": "…", "signOutAll": false }
//     password    mật khẩu dùng chung mới, 8 đến 72 ký tự.
//     signOutAll  true = cắt mọi máy đang đăng nhập bằng tài khoản dùng chung
//                 (xóa người dùng cũ rồi tạo lại với mật khẩu mới).
//   Trả về:   { ok: true, created: boolean } hoặc { ok: false, error: "<mã>" }.
//
// Không ghi mật khẩu ra log, không trả mật khẩu về.
//
// Biến môi trường (Production):
//   SUPABASE_URL (hoặc VITE_SUPABASE_URL) + SUPABASE_SERVICE_ROLE_KEY  bắt buộc.
//   SHARED_ACCOUNT_EMAIL  (tùy chọn) email đăng nhập của tài khoản dùng chung.
//       Không đặt thì dùng dung-chung@<tên miền của trang>. Đây chỉ là tên
//       đăng nhập: không ai cần đọc hộp thư này, người dùng chỉ gõ mật khẩu.
//   SITE_URL  (tùy chọn) địa chỉ trang, dùng để suy ra tên miền ở trên.

import { json } from './_cron.js';

const MIN_PASSWORD = 8;
const MAX_PASSWORD = 72;
const SHARED_NAME = 'Tài khoản dùng chung';

interface Env {
  url: string;
  key: string;
}

function fail(error: string, status: number): Response {
  return json({ ok: false, error }, status);
}

function serviceHeaders(env: Env, extra: Record<string, string> = {}): Record<string, string> {
  return {
    apikey: env.key,
    Authorization: `Bearer ${env.key}`,
    'Content-Type': 'application/json',
    ...extra,
  };
}

/** Đọc JSON từ yêu cầu gửi tới hoặc từ câu trả lời của Supabase; hỏng thì trả null. */
async function readJson(src: Request | Response): Promise<any> {
  try {
    return await src.json();
  } catch {
    return null;
  }
}

/** Email đăng nhập của tài khoản dùng chung (xem chú thích đầu file). */
export function sharedAccountEmail(requestUrl: string): string {
  const explicit = (process.env.SHARED_ACCOUNT_EMAIL || '').trim().toLowerCase();
  if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(explicit)) return explicit;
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
  return `dung-chung@${host}`;
}

/** Người gọi có phải Admin đang hoạt động không (theo bảng accounts). */
async function callerIsAdmin(env: Env, token: string): Promise<'ok' | 'chua-dang-nhap' | 'khong-phai-admin'> {
  const userRes = await fetch(`${env.url}/auth/v1/user`, {
    headers: { apikey: env.key, Authorization: `Bearer ${token}` },
  });
  if (!userRes.ok) return 'chua-dang-nhap';
  const user = await readJson(userRes);
  const userId = typeof user?.id === 'string' ? user.id : '';
  if (!/^[0-9a-f-]{36}$/i.test(userId)) return 'chua-dang-nhap';

  const accRes = await fetch(
    `${env.url}/rest/v1/accounts?user_id=eq.${userId}&select=role,status`,
    { headers: serviceHeaders(env) },
  );
  if (accRes.ok) {
    const rows = await readJson(accRes);
    if (Array.isArray(rows) && rows.length > 0) {
      return rows[0]?.role === 'admin' && rows[0]?.status === 'hoat_dong' ? 'ok' : 'khong-phai-admin';
    }
  }
  // Tài khoản Admin kiểu cũ (chưa có hàng accounts): vai trò ở app_metadata,
  // đúng như cách database tính quyền cho các tài khoản này.
  return user?.app_metadata?.role === 'admin' ? 'ok' : 'khong-phai-admin';
}

function authErrorCode(body: any): string {
  const code = String(body?.error_code ?? body?.code ?? '');
  const msg = String(body?.msg ?? body?.message ?? body?.error_description ?? '');
  if (code === 'weak_password' || /password/i.test(msg)) return 'mat-khau-yeu';
  if (code === 'email_exists' || /already (been )?registered|already exists/i.test(msg)) return 'email-da-dung';
  return 'supabase-loi';
}

export async function POST(request: Request): Promise<Response> {
  const env: Env = {
    url: (process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || '').trim().replace(/\/+$/, ''),
    key: (process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim(),
  };
  if (!env.url || !env.key) {
    console.error('shared-account: thiếu SUPABASE_URL hoặc SUPABASE_SERVICE_ROLE_KEY');
    return fail('thieu-bien-moi-truong', 500);
  }

  const header = (request.headers.get('authorization') || '').trim();
  const token = /^Bearer\s+\S+$/i.test(header) ? header.replace(/^Bearer\s+/i, '') : '';
  if (!token) return fail('chua-dang-nhap', 401);

  const body = await readJson(request);
  const password = typeof body?.password === 'string' ? body.password.trim() : '';
  const signOutAll = body?.signOutAll === true;
  if (password.length < MIN_PASSWORD) return fail('mat-khau-ngan', 400);
  if (password.length > MAX_PASSWORD) return fail('mat-khau-dai', 400);

  try {
    const caller = await callerIsAdmin(env, token);
    if (caller !== 'ok') return fail(caller, caller === 'chua-dang-nhap' ? 401 : 403);

    // 1) Tài khoản dùng chung đang có (đang bật, hoặc đã tắt nhưng còn email cũ).
    const email = sharedAccountEmail(request.url);
    const findRes = await fetch(
      `${env.url}/rest/v1/accounts?or=${encodeURIComponent(`(dung_chung.is.true,email.eq."${email}")`)}` +
        '&select=user_id,email,role,status,dung_chung&order=dung_chung.desc',
      { headers: serviceHeaders(env) },
    );
    if (!findRes.ok) {
      // Database bản cũ chưa có cột dung_chung.
      console.error('shared-account: không đọc được bảng accounts', findRes.status);
      const outdated = findRes.status === 400 || findRes.status === 404;
      return fail(outdated ? 'chua-cap-nhat-csdl' : 'supabase-loi', outdated ? 501 : 502);
    }
    const found = await readJson(findRes);
    const existing = Array.isArray(found) && found.length > 0 ? found[0] : null;
    if (existing && !existing.dung_chung && existing.role === 'admin') {
      // Email dành cho tài khoản dùng chung đang là của một Admin: không đụng.
      return fail('email-da-dung', 409);
    }

    let userId = existing ? String(existing.user_id) : '';
    let created = false;

    // 2) Cắt mọi máy đang dùng: xóa người dùng cũ (mất mọi phiên) rồi tạo lại.
    if (userId && signOutAll) {
      const del = await fetch(`${env.url}/auth/v1/admin/users/${userId}`, {
        method: 'DELETE',
        headers: serviceHeaders(env),
      });
      if (!del.ok && del.status !== 404) {
        console.error('shared-account: không xóa được người dùng cũ', del.status);
        return fail('supabase-loi', 502);
      }
      userId = '';
    }

    if (userId) {
      // 3a) Đổi mật khẩu của tài khoản đang có.
      const upd = await fetch(`${env.url}/auth/v1/admin/users/${userId}`, {
        method: 'PUT',
        headers: serviceHeaders(env),
        body: JSON.stringify({ password, email_confirm: true }),
      });
      if (!upd.ok) {
        const code = authErrorCode(await readJson(upd));
        console.error('shared-account: không đổi được mật khẩu', upd.status, code);
        return fail(code, code === 'supabase-loi' ? 502 : 400);
      }
    } else {
      // 3b) Tạo mới. email_confirm: true nên Supabase không gửi thư nào.
      const crt = await fetch(`${env.url}/auth/v1/admin/users`, {
        method: 'POST',
        headers: serviceHeaders(env),
        body: JSON.stringify({
          email,
          password,
          email_confirm: true,
          user_metadata: { full_name: SHARED_NAME },
        }),
      });
      const crtBody = await readJson(crt);
      if (!crt.ok || typeof crtBody?.id !== 'string') {
        const code = authErrorCode(crtBody);
        console.error('shared-account: không tạo được người dùng', crt.status, code);
        return fail(code, code === 'supabase-loi' ? 502 : code === 'email-da-dung' ? 409 : 400);
      }
      userId = crtBody.id;
      created = !existing;
    }

    // 4) Đánh dấu là tài khoản dùng chung (vai trò Thành viên, chỉ gửi đề xuất).
    const mark = await fetch(`${env.url}/rest/v1/rpc/set_account_shared`, {
      method: 'POST',
      headers: serviceHeaders(env),
      body: JSON.stringify({ p_user_id: userId, p_shared: true }),
    });
    if (!mark.ok) {
      const markBody = await readJson(mark);
      console.error('shared-account: set_account_shared lỗi', mark.status, markBody?.code, markBody?.message);
      const missing = mark.status === 404 || markBody?.code === 'PGRST202' || markBody?.code === '42883';
      if (!existing || signOutAll) {
        // Không để lại một người dùng mới chưa được đánh dấu.
        await fetch(`${env.url}/auth/v1/admin/users/${userId}`, {
          method: 'DELETE',
          headers: serviceHeaders(env),
        }).catch(() => undefined);
      }
      return fail(missing ? 'chua-cap-nhat-csdl' : 'supabase-loi', missing ? 501 : 502);
    }

    return json({ ok: true, created });
  } catch (err) {
    console.error('shared-account: lỗi không mong đợi', err instanceof Error ? err.message : String(err));
    return fail('supabase-loi', 502);
  }
}
