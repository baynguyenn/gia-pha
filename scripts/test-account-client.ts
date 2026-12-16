// Test src/lib/account.ts: chuẩn hóa my_account(), đổi vai trò, lỗi đăng nhập.
// Chạy qua `npm test` (run-tests.mjs đóng gói .ts bằng esbuild).
import {
  authErrorFromUrl,
  authRedirectUrl,
  friendlyAuthError,
  isMissingAccountRpc,
  isValidEmail,
  normalizeAccount,
  uiRoleFromEffective,
  uiRoleFromLegacy,
} from '../src/lib/account';

let pass = 0;
let fail = 0;
const ok = (cond: boolean, msg: string) => {
  if (cond) {
    pass++;
    console.log('OK  ', msg);
  } else {
    fail++;
    console.log('FAIL', msg);
  }
};

// normalizeAccount
const a = normalizeAccount({
  user_id: 'u1',
  email: 'a@b.vn',
  ho_ten: 'Nguyễn Văn A',
  gioi_thieu: 'con ông B',
  so_dien_thoai: '',
  member_id: 'D3_001',
  role: 'truong_chi',
  branch_roots: ['D2_001', 5, null],
  status: 'hoat_dong',
  effective_role: 'truong_chi',
  created_at: '2026-12-16',
});
ok(a.role === 'truong_chi' && a.status === 'hoat_dong' && a.effective_role === 'truong_chi', 'giu vai tro va trang thai hop le');
ok(JSON.stringify(a.branch_roots) === '["D2_001"]', 'loc goc chi khong phai chuoi');
const pending = normalizeAccount({ user_id: 'u2', status: 'cho_duyet', effective_role: '' });
ok(pending.status === 'cho_duyet' && pending.effective_role === '' && pending.ho_ten === '', 'tai khoan cho duyet');
const legacy = normalizeAccount({ user_id: 'u3', status: 'khong_co_tai_khoan', effective_role: 'member' });
ok(legacy.status === 'khong_co_tai_khoan' && legacy.effective_role === 'member', 'tai khoan dung chung kieu cu');
const junk = normalizeAccount({ status: 'hack', role: 'superadmin', effective_role: 'root' });
ok(junk.status === 'khong_co_tai_khoan' && junk.role === 'member' && junk.effective_role === '', 'gia tri la thi ve mac dinh an toan');
ok(normalizeAccount(null).user_id === '', 'null khong lam vo');

// Vai trò giao diện
ok(uiRoleFromEffective('admin') === 'admin', 'admin -> admin');
ok(uiRoleFromEffective('truong_chi') === 'member', 'truong chi tam dung giao dien thanh vien');
ok(uiRoleFromEffective('member') === 'member', 'member -> member');
ok(uiRoleFromEffective('') === 'guest', 'chua duyet / khoa -> guest');
ok(uiRoleFromLegacy('admin') === 'admin' && uiRoleFromLegacy('x') === 'guest' && uiRoleFromLegacy(undefined) === 'guest', 'app_metadata.role kieu cu');

// RPC chưa có
ok(isMissingAccountRpc({ code: 'PGRST202', message: 'Could not find the function public.my_account' }), 'nhan ra chua chay migration (PGRST202)');
ok(!isMissingAccountRpc({ code: '42501', message: 'permission denied' }), 'loi khac khong coi la thieu migration');
ok(!isMissingAccountRpc(null), 'khong loi');

// Email + lỗi
ok(isValidEmail(' ten@gmail.com ') && !isValidEmail('ten@') && !isValidEmail('ten gmail.com'), 'kiem email');
ok(/đợi 42 giây/.test(friendlyAuthError('For security purposes, you can only request this after 42 seconds.')), 'loi doi gui lai');
ok(/quá nhiều email/.test(friendlyAuthError('Email rate limit exceeded')), 'loi gioi han email');
ok(/hết hạn/.test(friendlyAuthError('Token has expired or is invalid')), 'ma het han');
ok(/chưa mở đăng ký/.test(friendlyAuthError('Signups not allowed for this instance')), 'chua mo dang ky');
ok(friendlyAuthError('Loi la') === 'Loi la', 'loi khong biet giu nguyen');
ok(/Không kết nối được/.test(friendlyAuthError('Failed to fetch')), 'mat mang -> cau tieng Viet');

// URL sau chuyển hướng
ok(authErrorFromUrl('https://x.vn/#error=access_denied&error_description=Email+link+is+invalid+or+has+expired') === 'Email link is invalid or has expired', 'doc loi tren hash');
ok(authErrorFromUrl('https://x.vn/?error_description=bad') === 'bad', 'doc loi tren query');
ok(authErrorFromUrl('https://x.vn/xac-nhan/D2_001') === null, 'khong co loi');
ok(authRedirectUrl('https://x.vn/xac-nhan/D2_001?a=1&error=x#access_token=abc') === 'https://x.vn/xac-nhan/D2_001?a=1', 'dia chi quay ve bo hash va loi');

console.log(`\n${pass} dat, ${fail} truot`);
process.exit(fail ? 1 : 0);
