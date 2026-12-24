// Admin cấp sẵn tài khoản cho người phụ trách gia phả (trưởng chi, Admin,
// hoặc thành viên). CHỈ ADMIN gọi được. Tài khoản được duyệt ngay, không qua
// "Chờ duyệt". Hai cách đăng nhập, Admin chọn một:
//   ten_dang_nhap  tên đăng nhập + mật khẩu do Admin đặt, không cần email.
//                  Quên mật khẩu thì Admin đặt lại (action set-password).
//   email          người đó đăng nhập bằng email (nhận mã số) hoặc Google với
//                  đúng email này, không có mật khẩu. Nếu email này đã tự
//                  đăng nhập và đang chờ duyệt thì duyệt luôn tài khoản đó.
//
// Vì sao cần hàm máy chủ: tạo người dùng đăng nhập và đặt mật khẩu cho người
// khác cần khóa bí mật SUPABASE_SERVICE_ROLE_KEY, khóa này không bao giờ
// được nằm trong mã chạy trên trình duyệt.
//
// POST /api/provision-account
//   Tiêu đề:  Authorization: Bearer <access token của Admin>
//   Cấp mới:
//     { "action": "create", "kind": "ten_dang_nhap" | "email",
//       "username": "chi2.vanbay", "password": "…",   (kind ten_dang_nhap)
//       "email": "ten@gmail.com",                        (kind email)
//       "hoTen": "Nguyễn Văn Bảy", "memberId": "D5_012" hoặc "",
//       "role": "member" | "truong_chi" | "admin", "branchRoots": ["D3_001"] }
//   Đặt lại mật khẩu (chỉ tài khoản tên đăng nhập):
//     { "action": "set-password", "userId": "<uuid>", "password": "…" }
//   Trả về: { ok: true, userId, created } hoặc
//           { ok: false, error: "<mã>", message?: "<câu lỗi của database>" }.
//
// Tài khoản tên đăng nhập mang email kỹ thuật tk.<tên>@<tên miền>, vì
// Supabase Auth bắt buộc có email. Không thư nào gửi tới địa chỉ này
// (email_confirm: true, đăng nhập bằng mật khẩu); hàm login_name_email của
// database trả lại email này cho màn đăng nhập.
//
// Không ghi mật khẩu ra log, không trả mật khẩu về.
//
// Biến môi trường (Production):
//   SUPABASE_URL (hoặc VITE_SUPABASE_URL) + SUPABASE_SERVICE_ROLE_KEY  bắt buộc.
//   LOGIN_NAME_EMAIL_DOMAIN  (tùy chọn) tên miền cho email kỹ thuật. Không
//       đặt thì dùng tên miền của trang (SITE_URL, rồi tên miền Vercel).

import { json } from './_cron.js';
import {
  passwordTooLong,
  MIN_PASSWORD,
  authErrorCode,
  bearerToken,
  checkAdmin,
  fail,
  readJson,
  serviceEnv,
  serviceHeaders,
  siteHost,
  type ServiceEnv,
} from './_serviceAuth.js';

/** Giống valid_login_name() trong supabase/schema.sql và LOGIN_NAME_RE trong src/lib/account.ts. */
export const LOGIN_NAME_RE = /^[a-z0-9][a-z0-9._-]{2,29}$/;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ROLES = ['member', 'truong_chi', 'admin'];

const str = (v: unknown): string => (typeof v === 'string' ? v : '');

/** Email kỹ thuật của tài khoản tên đăng nhập (xem chú thích đầu file). */
export function loginNameEmail(name: string, requestUrl: string): string {
  const explicit = (process.env.LOGIN_NAME_EMAIL_DOMAIN || '').trim().toLowerCase().replace(/^@/, '');
  const domain = /^[a-z0-9-]+(\.[a-z0-9-]+)*\.[a-z]{2,}$/.test(explicit) ? explicit : siteHost(requestUrl);
  return `tk.${name}@${domain}`;
}

function passwordError(password: string): Response | null {
  if (password.length < MIN_PASSWORD) return fail('mat-khau-ngan', 400);
  if (passwordTooLong(password)) return fail('mat-khau-dai', 400);
  return null;
}

/** Database bản cũ (chưa có cột ten_dang_nhap / hàm provision_account). */
function isOutdated(res: Response, body: any): boolean {
  return (
    res.status === 404 ||
    ['PGRST202', 'PGRST204', '42883', '42703'].includes(String(body?.code ?? '')) ||
    /ten_dang_nhap|provision_account/.test(String(body?.message ?? ''))
  );
}

async function deleteUser(env: ServiceEnv, userId: string): Promise<void> {
  await fetch(`${env.url}/auth/v1/admin/users/${userId}`, {
    method: 'DELETE',
    headers: serviceHeaders(env),
  }).catch(() => undefined);
}

/**
 * Email của người dùng đăng nhập này đã được chính chủ xác nhận chưa.
 * null = không hỏi được Supabase (không đoán).
 */
async function emailConfirmed(env: ServiceEnv, userId: string): Promise<boolean | null> {
  const r = await fetch(`${env.url}/auth/v1/admin/users/${userId}`, { headers: serviceHeaders(env) }).catch(
    () => null,
  );
  if (!r) return null;
  const body = await readJson(r);
  if (!r.ok || typeof body?.id !== 'string') {
    console.error('provision-account: không đọc được người dùng', r.status);
    return null;
  }
  return Boolean(body.email_confirmed_at || body.confirmed_at);
}

async function create(env: ServiceEnv, token: string, body: any, requestUrl: string): Promise<Response> {
  const kind = body?.kind === 'email' || body?.kind === 'ten_dang_nhap' ? (body.kind as string) : '';
  if (!kind) return fail('yeu-cau-sai', 400);
  const hoTen = str(body.hoTen).trim();
  if (!hoTen) return fail('thieu-ho-ten', 400);
  if (hoTen.length > 120) return fail('ho-ten-dai', 400);
  const role = str(body.role);
  if (!ROLES.includes(role)) return fail('yeu-cau-sai', 400);
  const roots = Array.isArray(body.branchRoots)
    ? [...new Set((body.branchRoots as unknown[]).map(str).map((s) => s.trim()).filter(Boolean))]
    : [];
  if (role === 'truong_chi' && roots.length === 0) return fail('thieu-goc-chi', 400);
  const memberId = str(body.memberId).trim();

  let username = '';
  let password = '';
  let email = '';
  if (kind === 'ten_dang_nhap') {
    username = str(body.username).trim().toLowerCase();
    if (!LOGIN_NAME_RE.test(username)) return fail('ten-sai', 400);
    password = str(body.password).trim();
    const pwErr = passwordError(password);
    if (pwErr) return pwErr;
    email = loginNameEmail(username, requestUrl);
  } else {
    email = str(body.email).trim().toLowerCase();
    if (!EMAIL_RE.test(email) || email.length > 254) return fail('email-sai', 400);
  }

  const caller = await checkAdmin(env, token);
  if (!caller.ok) return fail(caller.error, caller.status);

  // 1) Tên đăng nhập đã có người dùng chưa.
  if (username) {
    const byName = await fetch(
      `${env.url}/rest/v1/accounts?ten_dang_nhap=eq.${encodeURIComponent(username)}&select=user_id`,
      { headers: serviceHeaders(env) },
    );
    const rows = await readJson(byName);
    if (!byName.ok) {
      console.error('provision-account: không đọc được bảng accounts', byName.status);
      return isOutdated(byName, rows) || byName.status === 400
        ? fail('chua-cap-nhat-csdl', 501)
        : fail('supabase-loi', 502);
    }
    if (Array.isArray(rows) && rows.length > 0) return fail('ten-da-dung', 409);
  }

  // 2) Email đã có tài khoản chưa (người tự đăng nhập trước, đang chờ duyệt).
  const byEmail = await fetch(
    `${env.url}/rest/v1/accounts?email=eq.${encodeURIComponent(email)}&select=user_id,status,dung_chung`,
    { headers: serviceHeaders(env) },
  );
  const found = await readJson(byEmail);
  if (!byEmail.ok) {
    console.error('provision-account: không đọc được bảng accounts', byEmail.status);
    return fail('supabase-loi', 502);
  }
  let existing = Array.isArray(found) && found.length > 0 ? found[0] : null;
  let userId = '';
  let created = false;
  if (existing) {
    if (username) return fail('ten-da-dung', 409);
    if (existing.dung_chung) return fail('email-da-dung', 409);
    if (existing.status !== 'cho_duyet') return fail('da-co-tai-khoan', 409);
    // Hàng chờ duyệt này có thể do NGƯỜI KHÁC để lại: ai cũng gọi được địa chỉ
    // đăng ký của Supabase với email của người ta và mật khẩu của mình. Email
    // chưa được chính chủ xác nhận thì không cấp quyền cho người dùng đó: xóa
    // đi rồi tạo người dùng mới (không mật khẩu) như email chưa có ai dùng.
    const confirmed = await emailConfirmed(env, String(existing.user_id));
    if (confirmed === null) return fail('supabase-loi', 502);
    if (confirmed) {
      userId = String(existing.user_id);
    } else {
      const del = await fetch(`${env.url}/auth/v1/admin/users/${existing.user_id}`, {
        method: 'DELETE',
        headers: serviceHeaders(env),
      }).catch(() => null);
      if (!del || !del.ok) {
        console.error('provision-account: không xóa được người dùng chưa xác nhận email', del?.status);
        return fail('supabase-loi', 502);
      }
      existing = null;
    }
  }
  if (!existing) {
    // 3) Tạo người dùng đăng nhập. email_confirm: true nên Supabase không gửi
    // thư xác nhận nào; trigger của database tạo hàng accounts chờ duyệt.
    const crt = await fetch(`${env.url}/auth/v1/admin/users`, {
      method: 'POST',
      headers: serviceHeaders(env),
      body: JSON.stringify({
        email,
        ...(password ? { password } : {}),
        email_confirm: true,
        user_metadata: { full_name: hoTen },
      }),
    });
    const crtBody = await readJson(crt);
    if (!crt.ok || typeof crtBody?.id !== 'string') {
      const code = authErrorCode(crtBody);
      console.error('provision-account: không tạo được người dùng', crt.status, code);
      if (code === 'email-da-dung') {
        // Có người dùng đăng nhập nhưng không có hàng accounts (tài khoản kiểu cũ).
        return fail(username ? 'ten-da-dung' : 'da-co-tai-khoan', 409);
      }
      return fail(code, code === 'supabase-loi' ? 502 : 400);
    }
    userId = crtBody.id;
    created = true;
  }

  // 4) Duyệt ngay với họ tên, người trên cây, vai trò, tên đăng nhập.
  const prov = await fetch(`${env.url}/rest/v1/rpc/provision_account`, {
    method: 'POST',
    headers: serviceHeaders(env),
    body: JSON.stringify({
      p_by: caller.userId,
      p_user_id: userId,
      p_ho_ten: hoTen,
      p_member_id: memberId,
      p_role: role,
      p_branch_roots: role === 'truong_chi' ? roots : [],
      p_ten_dang_nhap: username,
    }),
  });
  if (!prov.ok) {
    const provBody = await readJson(prov);
    console.error('provision-account: provision_account lỗi', prov.status, provBody?.code);
    // Không để lại người dùng vừa tạo mà chưa được duyệt.
    if (created) await deleteUser(env, userId);
    if (isOutdated(prov, provBody)) return fail('chua-cap-nhat-csdl', 501);
    return fail('csdl-tu-choi', 400, { message: str(provBody?.message) });
  }
  return json({ ok: true, userId, created });
}

async function setPassword(env: ServiceEnv, token: string, body: any): Promise<Response> {
  const userId = str(body?.userId);
  if (!UUID_RE.test(userId)) return fail('yeu-cau-sai', 400);
  const password = str(body?.password).trim();
  const pwErr = passwordError(password);
  if (pwErr) return pwErr;

  const caller = await checkAdmin(env, token);
  if (!caller.ok) return fail(caller.error, caller.status);

  const accRes = await fetch(
    `${env.url}/rest/v1/accounts?user_id=eq.${userId}&select=ten_dang_nhap,dung_chung`,
    { headers: serviceHeaders(env) },
  );
  const rows = await readJson(accRes);
  if (!accRes.ok) {
    return isOutdated(accRes, rows) || accRes.status === 400
      ? fail('chua-cap-nhat-csdl', 501)
      : fail('supabase-loi', 502);
  }
  const acc = Array.isArray(rows) && rows.length > 0 ? rows[0] : null;
  if (!acc) return fail('khong-tim-thay', 404);
  // Tài khoản email / Google không có mật khẩu; tài khoản dùng chung đổi ở thẻ riêng.
  if (!str(acc.ten_dang_nhap) || acc.dung_chung) return fail('khong-phai-tai-khoan-ten', 400);

  const upd = await fetch(`${env.url}/auth/v1/admin/users/${userId}`, {
    method: 'PUT',
    headers: serviceHeaders(env),
    body: JSON.stringify({ password }),
  });
  if (!upd.ok) {
    const code = authErrorCode(await readJson(upd));
    console.error('provision-account: không đặt được mật khẩu', upd.status, code);
    return fail(code, code === 'supabase-loi' ? 502 : 400);
  }
  return json({ ok: true, userId, created: false });
}

export async function POST(request: Request): Promise<Response> {
  const env = serviceEnv();
  if (!env) {
    console.error('provision-account: thiếu SUPABASE_URL hoặc SUPABASE_SERVICE_ROLE_KEY');
    return fail('thieu-bien-moi-truong', 500);
  }
  const token = bearerToken(request);
  if (!token) return fail('chua-dang-nhap', 401);
  const body = await readJson(request);
  try {
    if (body?.action === 'create') return await create(env, token, body, request.url);
    if (body?.action === 'set-password') return await setPassword(env, token, body);
    return fail('yeu-cau-sai', 400);
  } catch (err) {
    console.error('provision-account: lỗi không mong đợi', err instanceof Error ? err.message : String(err));
    return fail('supabase-loi', 502);
  }
}
