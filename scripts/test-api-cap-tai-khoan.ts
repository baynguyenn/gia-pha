/**
 * Test hàm máy chủ api/provision-account.ts (Admin cấp sẵn tài khoản bằng
 * tên đăng nhập hoặc email, đặt lại mật khẩu). Không gọi mạng thật: fetch
 * được thay bằng Supabase Auth + REST giả lập trong bộ nhớ.
 *
 * Chạy: node scripts/run-tests.mjs api-cap-tai-khoan
 */
import { LOGIN_NAME_RE, POST, loginNameEmail } from '../api/provision-account';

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
const PENDING = '33333333-3333-4333-8333-333333333333';
const SHARED = '44444444-4444-4444-8444-444444444444';
const NAMED = '55555555-5555-4555-8555-555555555555';

interface AuthUser { id: string; email: string; password?: string; full_name?: string; unconfirmed?: boolean }
interface Account {
  user_id: string; email: string; role: string; status: string; dung_chung: boolean;
  ten_dang_nhap: string; ho_ten: string; member_id: string; branch_roots: string[]; approved_by?: string;
}
interface State {
  users: AuthUser[];
  accounts: Account[];
  tokens: Record<string, string>;
  hasColumn: boolean;
  hasRpc: boolean;
  rpcError: string;
  weakPasswords: string[];
  calls: { method: string; url: string; body: string }[];
  nextId: number;
  userReadFails?: boolean;
}
let st: State;
const acc = (user_id: string, email: string, extra: Partial<Account> = {}): Account => ({
  user_id, email, role: 'member', status: 'hoat_dong', dung_chung: false, ten_dang_nhap: '',
  ho_ten: '', member_id: '', branch_roots: [], ...extra,
});
function reset(): void {
  st = {
    users: [
      { id: ADMIN, email: 'truong-ho@test.vn' },
      { id: MEMBER, email: 'thanh-vien@test.vn' },
      { id: PENDING, email: 'cho-duyet@gmail.com' },
      { id: SHARED, email: 'dung-chung@giapha.test' },
      { id: NAMED, email: 'tk.chi1.an@giapha.test', password: 'cu-12345678' },
    ],
    accounts: [
      acc(ADMIN, 'truong-ho@test.vn', { role: 'admin' }),
      acc(MEMBER, 'thanh-vien@test.vn'),
      acc(PENDING, 'cho-duyet@gmail.com', { status: 'cho_duyet' }),
      acc(SHARED, 'dung-chung@giapha.test', { dung_chung: true }),
      acc(NAMED, 'tk.chi1.an@giapha.test', { ten_dang_nhap: 'chi1.an' }),
    ],
    tokens: { 'tok-admin': ADMIN, 'tok-member': MEMBER },
    hasColumn: true,
    hasRpc: true,
    rpcError: '',
    weakPasswords: [],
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
    return user ? res({ id: user.id, email: user.email, app_metadata: {} }) : res({ msg: 'bad jwt' }, 401);
  }
  if (!isService) return res({ message: 'no service key' }, 401);

  if (u.pathname === '/rest/v1/accounts' && method === 'GET') {
    const select = u.searchParams.get('select') || '';
    if (!st.hasColumn && (select.includes('ten_dang_nhap') || u.searchParams.has('ten_dang_nhap'))) {
      return res({ code: '42703', message: 'column accounts.ten_dang_nhap does not exist' }, 400);
    }
    const [k, v] = [...u.searchParams.entries()].find(([key]) => key !== 'select') ?? ['', ''];
    const want = v.replace(/^eq\./, '');
    return res(st.accounts.filter((a) => String((a as any)[k]) === want));
  }
  if (u.pathname === '/auth/v1/admin/users' && method === 'POST') {
    const b = JSON.parse(body);
    if (b.password && st.weakPasswords.includes(b.password)) return res({ error_code: 'weak_password', msg: 'Password is too weak' }, 422);
    if (st.users.some((x) => x.email === b.email)) return res({ error_code: 'email_exists', msg: 'A user with this email address has already been registered' }, 422);
    if (b.email_confirm !== true) return res({ msg: 'se gui email xac nhan' }, 500);
    const id = `9999999${st.nextId++}-9999-4999-8999-999999999999`;
    st.users.push({ id, email: b.email, password: b.password, full_name: b.user_metadata?.full_name });
    st.accounts.push(acc(id, b.email, { status: 'cho_duyet', ho_ten: b.user_metadata?.full_name ?? '' }));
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
  if (one && method === 'GET') {
    const user = st.users.find((x) => x.id === one[1]);
    if (!user || st.userReadFails) return res({ msg: 'not found' }, user ? 500 : 404);
    return res({ id: user.id, email: user.email, email_confirmed_at: user.unconfirmed ? null : '2026-01-01T00:00:00Z' });
  }
  if (one && method === 'DELETE') {
    st.users = st.users.filter((x) => x.id !== one[1]);
    st.accounts = st.accounts.filter((a) => a.user_id !== one[1]);
    return res({});
  }
  if (u.pathname === '/rest/v1/rpc/provision_account') {
    if (!st.hasRpc) return res({ code: 'PGRST202', message: 'Could not find the function public.provision_account' }, 404);
    if (st.rpcError) return res({ code: 'P0001', message: st.rpcError }, 400);
    const b = JSON.parse(body);
    const a = st.accounts.find((x) => x.user_id === b.p_user_id);
    if (!a) return res({ code: 'P0001', message: 'Khong tim thay tai khoan' }, 400);
    Object.assign(a, {
      ho_ten: b.p_ho_ten, member_id: b.p_member_id, role: b.p_role, branch_roots: b.p_branch_roots,
      ten_dang_nhap: b.p_ten_dang_nhap, status: 'hoat_dong', approved_by: b.p_by,
    });
    return new Response(null, { status: 204 });
  }
  return res({ message: `chua gia lap ${method} ${u.pathname}` }, 500);
}) as typeof fetch;

async function call(token: string | null, body: unknown): Promise<{ status: number; body: any }> {
  const headers: Record<string, string> = { 'content-type': 'application/json' };
  if (token) headers.authorization = `Bearer ${token}`;
  const r = await POST(new Request('https://www.giapha.test/api/provision-account', {
    method: 'POST',
    headers,
    body: typeof body === 'string' ? body : JSON.stringify(body),
  }));
  return { status: r.status, body: await r.json() };
}
const tenReq = (extra: Record<string, unknown> = {}) => ({
  action: 'create', kind: 'ten_dang_nhap', username: 'Chi2.VanBay', password: '  matkhau-123  ',
  hoTen: ' Nguyễn Văn Bảy ', memberId: 'D3_001', role: 'truong_chi', branchRoots: ['D3_001', 'D3_001', ''], ...extra,
});
const emailReq = (extra: Record<string, unknown> = {}) => ({
  action: 'create', kind: 'email', email: ' Bay.Nguyen@Gmail.com ', hoTen: 'Bảy', memberId: '', role: 'member', ...extra,
});
const accountOf = (pred: (a: Account) => boolean) => st.accounts.find(pred);

process.env.SUPABASE_URL = URL_BASE;
process.env.SUPABASE_SERVICE_ROLE_KEY = SERVICE_KEY;
delete process.env.SITE_URL;
delete process.env.VERCEL_PROJECT_PRODUCTION_URL;
delete process.env.LOGIN_NAME_EMAIL_DOMAIN;

// ---- Tên đăng nhập, email kỹ thuật ----
check('ten hop le', ['chi2.vanbay', 'an_12', 'ba-ba', '007'].every((n) => LOGIN_NAME_RE.test(n)));
check('ten sai dang', ['ab', '.an', 'an b', 'bảy', 'An', 'x@y', 'a'.repeat(31)].every((n) => !LOGIN_NAME_RE.test(n)));
check('email ky thuat theo ten mien trang', loginNameEmail('an', 'https://www.giapha.test/api/x') === 'tk.an@giapha.test');
process.env.LOGIN_NAME_EMAIL_DOMAIN = ' @TK.Ho-Nguyen.vn ';
check('email ky thuat theo LOGIN_NAME_EMAIL_DOMAIN', loginNameEmail('an', 'https://x.test/') === 'tk.an@tk.ho-nguyen.vn');
process.env.LOGIN_NAME_EMAIL_DOMAIN = 'khong hop le';
check('LOGIN_NAME_EMAIL_DOMAIN sai -> dung ten mien trang', loginNameEmail('an', 'https://giapha.test/') === 'tk.an@giapha.test');
delete process.env.LOGIN_NAME_EMAIL_DOMAIN;

// ---- Quyền gọi, dữ liệu vào ----
reset();
let r = await call(null, tenReq());
check('thieu phien -> 401', r.status === 401 && r.body.error === 'chua-dang-nhap');
r = await call('tok-member', tenReq());
check('Thanh vien goi -> 403, khong tao gi', r.status === 403 && r.body.error === 'khong-phai-admin' && st.users.length === 5);
r = await call('tok-admin', { action: 'xoa-het' });
check('action la -> 400', r.status === 400 && r.body.error === 'yeu-cau-sai');
r = await call('tok-admin', 'khong phai json');
check('noi dung hong -> 400', r.status === 400 && r.body.error === 'yeu-cau-sai');
r = await call('tok-admin', tenReq({ kind: 'sms' }));
check('cach dang nhap la -> 400', r.status === 400 && r.body.error === 'yeu-cau-sai');
st.calls = [];
r = await call('tok-admin', tenReq({ hoTen: '  ' }));
check('thieu ho ten -> 400', r.body.error === 'thieu-ho-ten' && st.calls.length === 0);
r = await call('tok-admin', tenReq({ role: 'sep' }));
check('vai tro la -> 400', r.body.error === 'yeu-cau-sai');
r = await call('tok-admin', tenReq({ branchRoots: [] }));
check('truong chi khong co goc chi -> 400', r.body.error === 'thieu-goc-chi');
r = await call('tok-admin', tenReq({ username: 'bảy' }));
check('ten dang nhap co dau -> 400', r.body.error === 'ten-sai');
r = await call('tok-admin', tenReq({ password: 'ngan' }));
check('mat khau ngan -> 400', r.body.error === 'mat-khau-ngan');
r = await call('tok-admin', tenReq({ password: 'x'.repeat(73) }));
check('mat khau dai -> 400', r.body.error === 'mat-khau-dai');
st.calls = [];
r = await call('tok-admin', emailReq({ email: 'khong-phai-email' }));
check('email sai -> 400', r.body.error === 'email-sai' && st.calls.length === 0);

// ---- Cấp tài khoản tên đăng nhập ----
reset();
r = await call('tok-admin', tenReq());
let a = accountOf((x) => x.ten_dang_nhap === 'chi2.vanbay');
let user = st.users.find((x) => x.id === a?.user_id);
check('cap tai khoan ten dang nhap', r.status === 200 && r.body.ok === true && r.body.created === true, JSON.stringify(r.body));
check('email ky thuat, mat khau da bo khoang trang', user?.email === 'tk.chi2.vanbay@giapha.test' && user?.password === 'matkhau-123');
check('duyet ngay: truong chi, goc chi khong trung, nguoi tren cay, Admin duyet',
  !!a && a.status === 'hoat_dong' && a.role === 'truong_chi' && a.branch_roots.join() === 'D3_001'
  && a.member_id === 'D3_001' && a.ho_ten === 'Nguyễn Văn Bảy' && a.approved_by === ADMIN);
check('phan hoi khong chua mat khau', !JSON.stringify(r.body).includes('matkhau'));
r = await call('tok-admin', tenReq({ username: 'chi2.vanbay' }));
check('trung ten dang nhap -> 409, khong tao them', r.status === 409 && r.body.error === 'ten-da-dung' && st.users.length === 6);
st.accounts = st.accounts.filter((x) => x.ten_dang_nhap !== 'chi2.vanbay');
r = await call('tok-admin', tenReq({ username: 'chi2.vanbay' }));
check('email ky thuat da co nguoi dung (khong co hang accounts) -> 409', r.status === 409 && r.body.error === 'ten-da-dung');
reset();
r = await call('tok-admin', tenReq({ role: 'member', branchRoots: ['D3_001'] }));
a = accountOf((x) => x.ten_dang_nhap === 'chi2.vanbay');
check('vai tro Thanh vien: khong gui goc chi', r.body.ok === true && a?.branch_roots.length === 0);

// ---- Cấp tài khoản email ----
reset();
r = await call('tok-admin', emailReq());
a = accountOf((x) => x.email === 'bay.nguyen@gmail.com');
user = st.users.find((x) => x.id === a?.user_id);
check('cap tai khoan email (chua tung dang nhap)', r.body.ok === true && r.body.created === true
  && a?.status === 'hoat_dong' && a?.ten_dang_nhap === '' && user?.password === undefined, JSON.stringify(r.body));
r = await call('tok-admin', emailReq({ email: 'cho-duyet@gmail.com', hoTen: 'Người chờ' }));
a = accountOf((x) => x.user_id === PENDING);
check('email dang cho duyet: duyet luon tai khoan do, khong tao moi', r.body.ok === true && r.body.created === false
  && r.body.userId === PENDING && a?.status === 'hoat_dong' && a?.ho_ten === 'Người chờ' && st.users.length === 6);
r = await call('tok-admin', emailReq({ email: 'thanh-vien@test.vn' }));
check('email da co tai khoan dang hoat dong -> 409', r.status === 409 && r.body.error === 'da-co-tai-khoan');
r = await call('tok-admin', emailReq({ email: 'dung-chung@giapha.test' }));
check('email cua tai khoan dung chung -> 409', r.status === 409 && r.body.error === 'email-da-dung');
st.users.push({ id: '66666666-6666-4666-8666-666666666666', email: 'cu@gmail.com' });
r = await call('tok-admin', emailReq({ email: 'cu@gmail.com' }));
check('nguoi dung kieu cu khong co hang accounts -> 409', r.status === 409 && r.body.error === 'da-co-tai-khoan');

// ---- Database từ chối / bản cũ: dọn người dùng vừa tạo ----
reset();
st.rpcError = 'Nguoi D3_001 da gan voi tai khoan khac';
r = await call('tok-admin', tenReq());
check('database tu choi -> tra cau loi, xoa nguoi dung vua tao',
  r.status === 400 && r.body.error === 'csdl-tu-choi' && /da gan voi tai khoan khac/.test(r.body.message)
  && st.users.length === 5 && !accountOf((x) => x.email === 'tk.chi2.vanbay@giapha.test'));
r = await call('tok-admin', emailReq({ email: 'cho-duyet@gmail.com' }));
check('database tu choi tai khoan co san -> giu nguyen tai khoan do',
  r.body.error === 'csdl-tu-choi' && !!st.users.find((x) => x.id === PENDING));
reset();
st.hasRpc = false;
r = await call('tok-admin', emailReq());
check('chua co ham provision_account -> 501, khong de lai nguoi dung', r.status === 501
  && r.body.error === 'chua-cap-nhat-csdl' && st.users.length === 5);
reset();
st.hasColumn = false;
r = await call('tok-admin', tenReq());
check('chua co cot ten_dang_nhap -> 501, khong tao gi', r.status === 501 && r.body.error === 'chua-cap-nhat-csdl' && st.users.length === 5);
reset();
st.weakPasswords = ['matkhau-123'];
r = await call('tok-admin', tenReq());
check('mat khau yeu -> 400', r.status === 400 && r.body.error === 'mat-khau-yeu' && st.users.length === 5);

// ---- Đặt lại mật khẩu ----
reset();
r = await call('tok-admin', { action: 'set-password', userId: NAMED, password: ' moi-87654321 ' });
check('Admin dat lai mat khau tai khoan ten', r.body.ok === true && st.users.find((x) => x.id === NAMED)?.password === 'moi-87654321');
r = await call('tok-member', { action: 'set-password', userId: NAMED, password: 'moi-11111111' });
check('Thanh vien khong dat lai duoc', r.status === 403 && st.users.find((x) => x.id === NAMED)?.password === 'moi-87654321');
r = await call('tok-admin', { action: 'set-password', userId: MEMBER, password: 'moi-11111111' });
check('tai khoan email khong co mat khau de dat', r.status === 400 && r.body.error === 'khong-phai-tai-khoan-ten');
r = await call('tok-admin', { action: 'set-password', userId: SHARED, password: 'moi-11111111' });
check('tai khoan dung chung doi o the rieng', r.body.error === 'khong-phai-tai-khoan-ten');
r = await call('tok-admin', { action: 'set-password', userId: '77777777-7777-4777-8777-777777777777', password: 'moi-11111111' });
check('tai khoan khong ton tai -> 404', r.status === 404 && r.body.error === 'khong-tim-thay');
r = await call('tok-admin', { action: 'set-password', userId: 'abc', password: 'moi-11111111' });
check('userId sai dang -> 400', r.body.error === 'yeu-cau-sai');
r = await call('tok-admin', { action: 'set-password', userId: NAMED, password: '123' });
check('mat khau moi ngan -> 400', r.body.error === 'mat-khau-ngan');

// ---- Hàng chờ duyệt do người khác đăng ký trước bằng email này (chưa xác nhận) ----
// (rà soát 12/2026) Trước đây API cấp quyền thẳng cho người dùng đó: người
// đăng ký trước giữ mật khẩu, chủ email xác nhận xong là họ vào được.
reset();
st.users.find((x) => x.id === PENDING)!.unconfirmed = true;
st.users.find((x) => x.id === PENDING)!.password = 'mat-khau-cua-ke-dang-ky-truoc';
st.calls = [];
r = await call('tok-admin', emailReq({ email: 'cho-duyet@gmail.com', hoTen: 'Chính chủ', role: 'truong_chi', branchRoots: ['D3_001'] }));
a = accountOf((x) => x.email === 'cho-duyet@gmail.com');
check('email chua xac nhan: khong cap quyen cho nguoi dung cu',
  r.status === 200 && r.body.created === true && r.body.userId !== PENDING
  && !st.users.some((x) => x.id === PENDING) && !st.accounts.some((x) => x.user_id === PENDING));
check('email chua xac nhan: tao nguoi dung moi khong mat khau, da duyet',
  a?.status === 'hoat_dong' && a?.role === 'truong_chi' && a?.ho_ten === 'Chính chủ'
  && st.users.find((x) => x.id === a?.user_id)?.password === undefined);
check('email chua xac nhan: xoa nguoi dung cu TRUOC khi tao moi',
  st.calls.findIndex((c) => c.method === 'DELETE' && c.url.endsWith(PENDING))
  < st.calls.findIndex((c) => c.method === 'POST' && c.url.endsWith('/auth/v1/admin/users')));
// Không hỏi được Supabase thì không đoán: dừng, không cấp, không xóa.
reset();
st.userReadFails = true;
r = await call('tok-admin', emailReq({ email: 'cho-duyet@gmail.com' }));
check('khong doc duoc nguoi dung -> 502, khong cap, khong xoa',
  r.status === 502 && r.body.error === 'supabase-loi'
  && accountOf((x) => x.user_id === PENDING)?.status === 'cho_duyet' && st.users.length === 5);

// ---- Thiếu biến môi trường ----
delete process.env.SUPABASE_SERVICE_ROLE_KEY;
reset();
r = await call('tok-admin', tenReq());
check('thieu khoa service -> 500, khong goi Supabase', r.status === 500 && r.body.error === 'thieu-bien-moi-truong' && st.calls.length === 0);

console.log(`\n${passed} dat, ${failed} truot`);
if (failed > 0) process.exit(1);
