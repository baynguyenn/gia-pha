/**
 * Test hàm máy chủ api/shared-account.ts (tạo / đổi mật khẩu tài khoản dùng
 * chung). Không gọi mạng thật: fetch được thay bằng Supabase Auth + REST
 * giả lập trong bộ nhớ.
 *
 * Chạy: node scripts/run-tests.mjs api-tai-khoan
 */
import { POST, sharedAccountEmail } from '../api/shared-account';

let passed = 0;
let failed = 0;
function check(name: string, cond: boolean, detail = ''): void {
  if (cond) {
    passed += 1;
    console.log(`OK   ${name}`);
  } else {
    failed += 1;
    console.log(`FAIL ${name}${detail ? ` — ${detail}` : ''}`);
  }
}

const URL_BASE = 'https://db.test';
const SERVICE_KEY = 'service-key-gia';
const ADMIN = '11111111-1111-4111-8111-111111111111';
const MEMBER = '22222222-2222-4222-8222-222222222222';
const LEGACY = '33333333-3333-4333-8333-333333333333';

interface AuthUser { id: string; email: string; password: string; app_metadata?: Record<string, unknown> }
interface Account { user_id: string; email: string; role: string; status: string; dung_chung: boolean }
interface State {
  users: AuthUser[];
  accounts: Account[];
  tokens: Record<string, string>;
  hasSharedColumn: boolean;
  hasRpc: boolean;
  weakPasswords: string[];
  /** Bảng accounts tạm không đọc được (máy chủ lỗi). */
  accountsDown: boolean;
  calls: { method: string; url: string; body: string }[];
  nextId: number;
}
let st: State;
function reset(): void {
  st = {
    users: [
      { id: ADMIN, email: 'truong-ho@test.vn', password: 'x' },
      { id: MEMBER, email: 'thanh-vien@test.vn', password: 'x' },
      { id: LEGACY, email: 'admin-cu@test.vn', password: 'x', app_metadata: { role: 'admin' } },
    ],
    accounts: [
      { user_id: ADMIN, email: 'truong-ho@test.vn', role: 'admin', status: 'hoat_dong', dung_chung: false },
      { user_id: MEMBER, email: 'thanh-vien@test.vn', role: 'member', status: 'hoat_dong', dung_chung: false },
    ],
    tokens: { 'tok-admin': ADMIN, 'tok-member': MEMBER, 'tok-legacy': LEGACY },
    hasSharedColumn: true,
    hasRpc: true,
    weakPasswords: [],
    accountsDown: false,
    calls: [],
    nextId: 1,
  };
}
const res = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
  const url = String(input);
  const method = (init?.method || 'GET').toUpperCase();
  const headers = new Headers(init?.headers);
  const body = typeof init?.body === 'string' ? init.body : '';
  st.calls.push({ method, url, body });
  const bearer = (headers.get('authorization') || '').replace(/^Bearer\s+/i, '');
  const u = new URL(url);
  const isService = bearer === SERVICE_KEY && headers.get('apikey') === SERVICE_KEY;

  if (u.pathname === '/auth/v1/user') {
    const id = st.tokens[bearer];
    const user = st.users.find((x) => x.id === id);
    return user ? res({ id: user.id, email: user.email, app_metadata: user.app_metadata ?? {} }) : res({ msg: 'bad jwt' }, 401);
  }
  if (!isService) return res({ message: 'no service key' }, 401);

  if (u.pathname === '/rest/v1/accounts') {
    if (st.accountsDown) return res({ message: 'service unavailable' }, 503);
    const byUser = u.searchParams.get('user_id');
    if (byUser) return res(st.accounts.filter((a) => `eq.${a.user_id}` === byUser));
    const or = u.searchParams.get('or') || '';
    if (!st.hasSharedColumn) return res({ code: '42703', message: 'column accounts.dung_chung does not exist' }, 400);
    const m = /email\.eq\."([^"]+)"/.exec(or);
    const rows = st.accounts
      .filter((a) => a.dung_chung || (m && a.email === m[1]))
      .sort((x, y) => Number(y.dung_chung) - Number(x.dung_chung));
    return res(rows);
  }
  if (u.pathname === '/auth/v1/admin/users' && method === 'POST') {
    const b = JSON.parse(body);
    if (st.weakPasswords.includes(b.password)) return res({ error_code: 'weak_password', msg: 'Password is too weak' }, 422);
    if (st.users.some((x) => x.email === b.email)) return res({ error_code: 'email_exists', msg: 'A user with this email address has already been registered' }, 422);
    if (b.email_confirm !== true) return res({ msg: 'se gui email xac nhan' }, 500);
    const id = `9999999${st.nextId++}-9999-4999-8999-999999999999`;
    st.users.push({ id, email: b.email, password: b.password });
    // Trigger của database: tạo hàng accounts chờ duyệt.
    st.accounts.push({ user_id: id, email: b.email, role: 'member', status: 'cho_duyet', dung_chung: false });
    return res({ id, email: b.email });
  }
  const one = /^\/auth\/v1\/admin\/users\/([0-9a-f-]{36})$/.exec(u.pathname);
  if (one && method === 'PUT') {
    const b = JSON.parse(body);
    const user = st.users.find((x) => x.id === one[1]);
    if (!user) return res({ msg: 'not found' }, 404);
    if (st.weakPasswords.includes(b.password)) return res({ error_code: 'weak_password', msg: 'weak' }, 422);
    user.password = b.password;
    return res({ id: user.id });
  }
  if (one && method === 'DELETE') {
    const before = st.users.length;
    st.users = st.users.filter((x) => x.id !== one[1]);
    st.accounts = st.accounts.filter((a) => a.user_id !== one[1]); // on delete cascade
    return before === st.users.length ? res({ msg: 'not found' }, 404) : res({});
  }
  if (u.pathname === '/rest/v1/rpc/set_account_shared') {
    if (!st.hasRpc) return res({ code: 'PGRST202', message: 'Could not find the function' }, 404);
    const b = JSON.parse(body);
    const acc = st.accounts.find((a) => a.user_id === b.p_user_id);
    if (!acc) return res({ code: 'P0001', message: 'Khong tim thay tai khoan' }, 400);
    if (b.p_shared) Object.assign(acc, { dung_chung: true, role: 'member', status: 'hoat_dong' });
    else Object.assign(acc, { dung_chung: false, status: 'khoa' });
    return new Response(null, { status: 204 });
  }
  return res({ message: `chua gia lap ${method} ${u.pathname}` }, 500);
}) as typeof fetch;

async function call(token: string | null, body: unknown): Promise<{ status: number; body: any }> {
  const headers: Record<string, string> = { 'content-type': 'application/json' };
  if (token) headers.authorization = `Bearer ${token}`;
  const r = await POST(new Request('https://giapha.test/api/shared-account', {
    method: 'POST',
    headers,
    body: typeof body === 'string' ? body : JSON.stringify(body),
  }));
  return { status: r.status, body: await r.json() };
}
const shared = () => st.accounts.find((a) => a.dung_chung);
const userOf = (id?: string) => st.users.find((x) => x.id === id);

process.env.SUPABASE_URL = URL_BASE;
process.env.SUPABASE_SERVICE_ROLE_KEY = SERVICE_KEY;
delete process.env.SHARED_ACCOUNT_EMAIL;
delete process.env.SITE_URL;
delete process.env.VERCEL_PROJECT_PRODUCTION_URL;

// ---- Email đăng nhập ----
check('email mac dinh theo ten mien cua trang', sharedAccountEmail('https://www.giapha.test/api/x') === 'dung-chung@giapha.test');
process.env.SITE_URL = 'https://hovan.example.vn/';
check('email theo SITE_URL', sharedAccountEmail('https://abc.vercel.app/api/x') === 'dung-chung@hovan.example.vn');
process.env.SHARED_ACCOUNT_EMAIL = ' Con-Chau@Ho.vn ';
check('email theo SHARED_ACCOUNT_EMAIL (chu thuong)', sharedAccountEmail('https://x.test/') === 'con-chau@ho.vn');
delete process.env.SHARED_ACCOUNT_EMAIL;
delete process.env.SITE_URL;
check('localhost khong lam ten mien', sharedAccountEmail('http://localhost:3000/api/x').endsWith('@gia-pha.example.org'));

// ---- Quyền gọi ----
reset();
let r = await call(null, { password: 'matkhau-moi-1' });
check('thieu phien dang nhap -> 401', r.status === 401 && r.body.error === 'chua-dang-nhap');
r = await call('tok-sai', { password: 'matkhau-moi-1' });
check('phien sai -> 401', r.status === 401 && r.body.error === 'chua-dang-nhap');
r = await call('tok-member', { password: 'matkhau-moi-1' });
check('Thanh vien goi -> 403, khong tao gi', r.status === 403 && r.body.error === 'khong-phai-admin' && st.users.length === 3);
st.accounts[0].status = 'khoa';
r = await call('tok-admin', { password: 'matkhau-moi-1' });
check('Admin da bi khoa -> 403', r.status === 403 && r.body.error === 'khong-phai-admin');
reset();
r = await call('tok-admin', { password: 'ngan' });
check('mat khau duoi 8 ky tu -> 400', r.status === 400 && r.body.error === 'mat-khau-ngan' && st.calls.length === 0);
r = await call('tok-admin', { password: 'x'.repeat(73) });
check('mat khau qua 72 ky tu -> 400', r.status === 400 && r.body.error === 'mat-khau-dai');
r = await call('tok-admin', 'khong phai json');
check('noi dung hong -> 400', r.status === 400 && r.body.error === 'mat-khau-ngan');

// ---- Tạo lần đầu ----
reset();
r = await call('tok-admin', { password: '  matkhau-moi-1  ' });
let acc = shared();
check('Admin tao lan dau', r.status === 200 && r.body.ok === true && r.body.created === true, JSON.stringify(r.body));
check('tai khoan moi: dung chung, Thanh vien, dang hoat dong',
  !!acc && acc.role === 'member' && acc.status === 'hoat_dong' && acc.email === 'dung-chung@giapha.test');
check('mat khau da bo khoang trang hai dau', userOf(acc?.user_id)?.password === 'matkhau-moi-1');
check('phan hoi khong chua mat khau', !JSON.stringify(r.body).includes('matkhau'));

// ---- Đổi mật khẩu (giữ người dùng) ----
const firstId = acc!.user_id;
r = await call('tok-admin', { password: 'matkhau-moi-2' });
check('doi mat khau: giu nguyen nguoi dung', r.body.ok === true && r.body.created === false
  && shared()?.user_id === firstId && userOf(firstId)?.password === 'matkhau-moi-2');

// ---- Đổi mật khẩu + cắt mọi máy (xóa rồi tạo lại) ----
r = await call('tok-admin', { password: 'matkhau-moi-3', signOutAll: true });
acc = shared();
check('cat moi may: nguoi dung cu bi xoa, tao nguoi dung moi', r.body.ok === true && r.body.created === false
  && !userOf(firstId) && !!acc && acc.user_id !== firstId && userOf(acc.user_id)?.password === 'matkhau-moi-3'
  && st.accounts.filter((a) => a.dung_chung).length === 1);

// ---- Đã tắt (khóa) rồi bật lại bằng cách đặt mật khẩu mới ----
const offId = acc!.user_id;
Object.assign(acc!, { dung_chung: false, status: 'khoa' });
r = await call('tok-admin', { password: 'matkhau-moi-4' });
check('bat lai tai khoan da tat: dung lai nguoi dung cu theo email', r.body.ok === true && r.body.created === false
  && shared()?.user_id === offId && shared()?.status === 'hoat_dong' && st.users.length === 4);

// ---- Admin kiểu cũ (chưa có hàng accounts) ----
reset();
r = await call('tok-legacy', { password: 'matkhau-moi-5' });
check('Admin kieu cu (app_metadata) goi duoc', r.body.ok === true && !!shared());
reset();
st.accounts.push({ user_id: LEGACY, email: 'admin-cu@test.vn', role: 'admin', status: 'khoa', dung_chung: false });
st.accountsDown = true;
r = await call('tok-legacy', { password: 'matkhau-moi-5' });
check('khong doc duoc bang accounts -> tu choi, khong doan theo app_metadata (Admin da bi khoa)',
  r.status === 403 && r.body.error === 'khong-phai-admin' && !shared());

// ---- Mật khẩu: Supabase Auth đếm 72 byte, chữ có dấu chiếm 2–3 byte ----
reset();
r = await call('tok-admin', { password: 'mật khẩu dài có dấu'.repeat(3) });
check('mat khau co dau qua 72 byte (duoi 72 ky tu) -> mat-khau-dai, khong tao', r.status === 400 && r.body.error === 'mat-khau-dai' && !shared());

// ---- Lỗi từ Supabase ----
reset();
st.weakPasswords = ['12345678'];
r = await call('tok-admin', { password: '12345678' });
check('mat khau yeu -> bao ro, khong tao', r.status === 400 && r.body.error === 'mat-khau-yeu' && !shared());
reset();
st.accounts.push({ user_id: LEGACY, email: 'dung-chung@giapha.test', role: 'admin', status: 'hoat_dong', dung_chung: false });
r = await call('tok-admin', { password: 'matkhau-moi-6' });
check('email danh rieng dang la cua mot Admin -> khong dung den', r.status === 409 && r.body.error === 'email-da-dung'
  && st.accounts.find((a) => a.user_id === LEGACY)?.role === 'admin');
reset();
st.users.push({ id: '44444444-4444-4444-8444-444444444444', email: 'dung-chung@giapha.test', password: 'x' });
r = await call('tok-admin', { password: 'matkhau-moi-6' });
check('email da co nguoi dung khac (khong co hang accounts) -> 409', r.status === 409 && r.body.error === 'email-da-dung');
reset();
st.hasSharedColumn = false;
r = await call('tok-admin', { password: 'matkhau-moi-7' });
check('database chua cap nhat (thieu cot) -> 501, khong tao gi', r.status === 501 && r.body.error === 'chua-cap-nhat-csdl' && st.users.length === 3);
reset();
st.hasRpc = false;
r = await call('tok-admin', { password: 'matkhau-moi-8' });
check('database chua co ham set_account_shared -> 501 va don nguoi dung vua tao',
  r.status === 501 && r.body.error === 'chua-cap-nhat-csdl' && st.users.length === 3);

// ---- Thiếu biến môi trường ----
delete process.env.SUPABASE_SERVICE_ROLE_KEY;
reset();
r = await call('tok-admin', { password: 'matkhau-moi-9' });
check('thieu khoa service -> 500, khong goi Supabase', r.status === 500 && r.body.error === 'thieu-bien-moi-truong' && st.calls.length === 0);

console.log(`\n${passed} dat, ${failed} truot`);
if (failed > 0) process.exit(1);
