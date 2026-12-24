// Test Admin cấp sẵn tài khoản (supabase/schema.sql: provision_account,
// login_name_email, login_names_enabled, cột accounts.ten_dang_nhap) trên
// Postgres cục bộ bằng PGlite — KHÔNG đụng Supabase thật.
// Chạy: node scripts/run-tests.mjs cap-tai-khoan
import { createDb } from './pg-harness.mjs';

const { sys, as, one, who, ok, finish } = await createDb();

const U = {
  ADM: '00000000-0000-0000-0000-0000000000a1',
  MEM: '00000000-0000-0000-0000-0000000000a2',
  TEN: '00000000-0000-0000-0000-0000000000a3',
  MAIL: '00000000-0000-0000-0000-0000000000a4',
  TEN2: '00000000-0000-0000-0000-0000000000a5',
  SHARED: '00000000-0000-0000-0000-0000000000a6',
  LEGACY: '00000000-0000-0000-0000-0000000000a7',
};
const ADM = who(U.ADM);
const MEM = who(U.MEM);

await sys(`
insert into public.members (id, ho_ten, vai_tro, gioi_tinh, doi, id_bo, id_chong, id_me) values
 ('T',  'CỤ TỔ', 'xuat_dinh', 'Nam', 1, '',  '', ''),
 ('A',  'GỐC A', 'xuat_dinh', 'Nam', 2, 'T', '', ''),
 ('A1', 'A1',    'xuat_dinh', 'Nam', 3, 'A', '', ''),
 ('B',  'GỐC B', 'xuat_dinh', 'Nam', 2, 'T', '', '')`);
await sys(`
insert into auth.users (id, email, raw_user_meta_data) values
 ('${U.ADM}',  'admin@ho.vn', '{"full_name":"Trưởng họ"}'),
 ('${U.MEM}',  'mem@ho.vn',   '{"full_name":"Thành viên"}'),
 ('${U.TEN}',  'tk.chi2.vanbay@ho.vn', '{"full_name":"Nguyễn Văn Bảy"}'),
 ('${U.MAIL}', 'bay@gmail.com', '{}'),
 ('${U.TEN2}', 'tk.chi3.an@ho.vn', '{"full_name":"An"}'),
 ('${U.SHARED}', 'dung-chung@ho.vn', '{}')`);
await sys(`update public.accounts set role = 'admin', status = 'hoat_dong' where user_id = $1`, [U.ADM]);
await sys(`update public.accounts set status = 'hoat_dong', member_id = 'A1' where user_id = $1`, [U.MEM]);
await sys(`select public.set_account_shared($1, true)`, [U.SHARED]);

const acc = async (id) => (await sys(`select * from public.accounts where user_id = $1`, [id])).rows[0];
const provision = (claims, args) =>
  claims === 'sys'
    ? sys(`select public.provision_account($1, $2, $3, $4, $5, $6, $7)`, args).then(
        () => ({}),
        (e) => ({ e: e.message }),
      )
    : as(claims, `select public.provision_account($1, $2, $3, $4, $5, $6, $7)`, args);

// ---- 1. Cột mới, quyền gọi ----
ok((await acc(U.TEN)).ten_dang_nhap === '', 'cot ten_dang_nhap mac dinh rong');
let x = await provision(ADM, [U.ADM, U.TEN, 'Bảy', '', 'member', [], 'chi2.vanbay']);
ok(x.e && /permission denied|Chi may chu/.test(x.e), 'Admin dang nhap app khong goi thang provision_account duoc');
x = await provision(null, [U.ADM, U.TEN, 'Bảy', '', 'member', [], 'chi2.vanbay']);
ok(!!x.e, 'nguoi chua dang nhap khong goi duoc provision_account');
ok((await acc(U.TEN)).status === 'cho_duyet', 'goi sai quyen khong doi gi');

// ---- 2. Kiểm dữ liệu đầu vào ----
x = await provision('sys', [U.MEM, U.TEN, 'Bảy', '', 'member', [], 'chi2.vanbay']);
ok(x.e && /Khong co quyen/.test(x.e), 'p_by khong phai Admin -> tu choi');
x = await provision('sys', [U.ADM, U.TEN, '   ', '', 'member', [], 'chi2.vanbay']);
ok(x.e && /Thieu ho ten/.test(x.e), 'thieu ho ten -> tu choi');
x = await provision('sys', [U.ADM, U.TEN, 'Bảy', '', 'truong_chi', [], 'chi2.vanbay']);
ok(x.e && /it nhat mot nguoi goc/.test(x.e), 'truong chi khong co goc chi -> tu choi');
x = await provision('sys', [U.ADM, U.TEN, 'Bảy', '', 'truong_chi', ['ZZ'], 'chi2.vanbay']);
ok(x.e && /Khong co nguoi ZZ/.test(x.e), 'goc chi khong co tren cay -> tu choi');
x = await provision('sys', [U.ADM, U.TEN, 'Bảy', 'A1', 'member', [], 'chi2.vanbay']);
ok(x.e && /Nguoi A1 da gan voi tai khoan khac/.test(x.e), 'nguoi tren cay da gan tai khoan khac -> tu choi');
x = await provision('sys', [U.ADM, U.TEN, 'Bảy', '', 'sep', [], 'chi2.vanbay']);
ok(x.e && /Vai tro khong hop le/.test(x.e), 'vai tro la -> tu choi');
for (const bad of ['ab', 'Bảy', 'chi 2', '.chi2', 'a'.repeat(31), 'x@y']) {
  x = await provision('sys', [U.ADM, U.TEN, 'Bảy', '', 'member', [], bad]);
  ok(Boolean(x.e && /Ten dang nhap khong hop le/.test(x.e)), `ten dang nhap sai dang "${bad}" -> tu choi`);
}
x = await provision('sys', [U.ADM, U.SHARED, 'X', '', 'member', [], '']);
ok(x.e && /dung chung/.test(x.e), 'khong cap tren tai khoan dung chung');

// ---- 3. Cấp tài khoản tên đăng nhập: trưởng chi ----
x = await provision('sys', [U.ADM, U.TEN, ' Nguyễn Văn Bảy ', 'A', 'truong_chi', ['A'], ' Chi2.VanBay ']);
let a = await acc(U.TEN);
ok(!x.e, `cap tai khoan ten dang nhap (truong chi) ${x.e ?? ''}`);
ok(a.status === 'hoat_dong' && a.role === 'truong_chi' && a.branch_roots.join() === 'A'
  && a.member_id === 'A' && a.ho_ten === 'Nguyễn Văn Bảy' && a.ten_dang_nhap === 'chi2.vanbay'
  && a.approved_by === U.ADM && a.approved_at,
  'tai khoan duoc duyet ngay voi dung vai tro, goc chi, ten (chu thuong)');
const TEN = who(U.TEN);
ok((await one(TEN, `select public.my_role()`)).v === 'truong_chi', 'tai khoan vua cap co quyen truong chi');
ok((await one(TEN, `select public.my_account() ->> 'ten_dang_nhap'`)).v === 'chi2.vanbay', 'my_account tra ve ten dang nhap');
x = await provision('sys', [U.ADM, U.TEN, 'Bảy', '', 'member', [], 'chi2.vanbay']);
ok(x.e && /da duoc duyet truoc do/.test(x.e), 'khong cap lai de len tai khoan dang hoat dong');

// Trùng tên đăng nhập
x = await provision('sys', [U.ADM, U.TEN2, 'An', '', 'member', [], 'CHI2.vanbay']);
ok(x.e && /Ten dang nhap da dung/.test(x.e), 'trung ten dang nhap -> tu choi');
x = await sys(`update public.accounts set ten_dang_nhap = 'chi2.vanbay' where user_id = $1`, [U.TEN2]).then(
  () => ({}), (e) => ({ e: e.message }));
ok(!!x.e, 'chi muc unique chan trung ten dang nhap');

// ---- 4. Cấp tài khoản email (người đã tự đăng nhập, đang chờ duyệt) ----
x = await provision('sys', [U.ADM, U.MAIL, 'Bảy Gmail', 'B', 'member', [], '']);
a = await acc(U.MAIL);
ok(!x.e && a.status === 'hoat_dong' && a.role === 'member' && a.member_id === 'B'
  && a.ten_dang_nhap === '' && a.branch_roots.length === 0 && a.ho_ten === 'Bảy Gmail',
  'cap tai khoan email: duyet ngay, khong co ten dang nhap');
x = await provision('sys', [U.ADM, U.TEN2, 'An', '', 'admin', ['A'], 'chi3.an']);
a = await acc(U.TEN2);
ok(!x.e && a.role === 'admin' && a.branch_roots.length === 0, 'cap Admin: bo goc chi');

// ---- 5. Màn đăng nhập (người chưa đăng nhập) ----
x = await one(null, `select public.login_names_enabled()`);
ok(x.v === true, 'login_names_enabled: co tai khoan ten dang nhap -> true');
x = await one(null, `select public.login_name_email('  Chi2.VanBay ')`);
ok(x.v === 'tk.chi2.vanbay@ho.vn', `login_name_email tra email ky thuat (${x.v ?? x.e})`);
x = await one(null, `select public.login_name_email('khong.co.ai')`);
ok(x.v === 'tk.khong.co.ai@ho.vn', 'ten chua co: tra email cung dang, khong lo ten nao dang co');
x = await one(null, `select public.login_name_email('a b')`);
ok(x.v === '', 'ten sai dang: tra rong');
x = await one(null, `select public.login_name_email('dung-chung')`);
ok(x.v === 'tk.dung-chung@ho.vn', 'khong tra email tai khoan dung chung qua ten');
x = await as(null, `select ten_dang_nhap from public.accounts`);
ok(!!x.e, 'nguoi chua dang nhap van khong doc duoc bang accounts');
x = await as(MEM, `select ten_dang_nhap from public.accounts where user_id = $1`, [U.TEN]);
ok(!x.e && x.rows.length === 0, 'Thanh vien khong doc duoc tai khoan nguoi khac');
x = await as(ADM, `select ten_dang_nhap from public.accounts where user_id = $1`, [U.TEN]);
ok(!x.e && x.rows[0]?.ten_dang_nhap === 'chi2.vanbay', 'Admin doc duoc ten dang nhap');

// Khóa hết tài khoản tên đăng nhập -> màn đăng nhập ẩn ô tên
await sys(`update public.accounts set status = 'khoa' where ten_dang_nhap <> ''`);
ok((await one(null, `select public.login_names_enabled()`)).v === false, 'khong con tai khoan ten dang hoat dong -> false');
x = await one(null, `select public.login_name_email('chi2.vanbay')`);
ok(x.v === 'tk.chi2.vanbay@ho.vn', 'tai khoan bi khoa van tra email (dang nhap xong thay man Da khoa)');

// ---- 5b. Email chưa xác nhận: không duyệt, không cấp; duyệt thì bỏ mật khẩu cũ ----
// (rà soát 12/2026) Người lạ gọi thẳng địa chỉ đăng ký của Supabase với email
// của người khác + mật khẩu của mình: sinh ra hàng chờ duyệt mang email đó.
const PRE = '00000000-0000-0000-0000-0000000000b1';
const S_PW = '00000000-0000-0000-0000-0000000000c1';
const S_OTP = '00000000-0000-0000-0000-0000000000c2';
const authUser = async (id) => (await sys(`select * from auth.users where id = $1`, [id])).rows[0];
await sys(`insert into auth.users (id, email, raw_user_meta_data, email_confirmed_at, encrypted_password)
           values ($1, 'chu-email@gmail.com', '{"full_name":"Tên do người lạ đặt"}', null, 'bam-cua-ke-dang-ky-truoc')`, [PRE]);
ok((await acc(PRE)).status === 'cho_duyet', 'dang ky truoc bang email nguoi khac: co hang cho duyet');
x = await as(ADM, `select public.approve_account($1, 'A')`, [PRE]);
ok(!!x.e && /chua duoc xac nhan/.test(x.e), 'email chua xac nhan: Admin khong duyet duoc');
x = await as(ADM, `select public.set_account_status($1, 'hoat_dong')`, [PRE]);
ok(!!x.e && /chua duoc xac nhan/.test(x.e), 'email chua xac nhan: khong dua thang sang hoat dong duoc');
x = await provision('sys', [U.ADM, PRE, 'Chính chủ', '', 'truong_chi', ['A'], '']);
ok(!!x.e && /chua duoc xac nhan/.test(x.e), 'email chua xac nhan: may chu khong cap quyen cho hang do');
await sys(`update public.accounts set role = 'member', status = 'cho_duyet' where user_id = $1`, [PRE]);
x = await sys(`select public.bootstrap_admin('chu-email@gmail.com')`).then(() => ({}), (e) => ({ e: e.message }));
ok(!!x.e && /chua duoc xac nhan/.test(x.e), 'email chua xac nhan: bootstrap_admin tu choi');
ok((await acc(PRE)).status === 'cho_duyet' && (await acc(PRE)).role === 'member', 'hang do van cho duyet, van la Thanh vien');
// Chủ email đăng nhập bằng mã email: email được xác nhận, mật khẩu kẻ đăng ký
// trước vẫn còn; kẻ đó đăng nhập bằng mật khẩu (phiên 'password'), chính chủ
// có phiên 'otp'.
await sys(`update auth.users set email_confirmed_at = now() where id = $1`, [PRE]);
await sys(`insert into auth.sessions (id, user_id) values ($1, $3), ($2, $3)`, [S_PW, S_OTP, PRE]);
await sys(`insert into auth.mfa_amr_claims (session_id, authentication_method) values ($1, 'password'), ($2, 'otp')`, [S_PW, S_OTP]);
x = await as(ADM, `select public.approve_account($1, '')`, [PRE]);
ok(!x.e && (await acc(PRE)).status === 'hoat_dong', `email da xac nhan: duyet duoc${x.e ? ' — ' + x.e : ''}`);
ok((await authUser(PRE)).encrypted_password === null, 'duyet tai khoan tu dang ky: mat khau cu bi bo');
x = await sys(`select id from auth.sessions where user_id = $1`, [PRE]);
ok(x.rows.length === 1 && x.rows[0].id === S_OTP, 'duyet: phien dang nhap bang mat khau bi xoa, phien ma email cua chinh chu con');
// Tài khoản tên đăng nhập do Admin cấp: mật khẩu là của Admin đặt, giữ nguyên.
const TEN3 = '00000000-0000-0000-0000-0000000000b2';
await sys(`insert into auth.users (id, email, raw_user_meta_data, encrypted_password) values ($1, 'tk.chi4.binh@ho.vn', '{"full_name":"Bình"}', 'bam-admin-dat')`, [TEN3]);
x = await provision('sys', [U.ADM, TEN3, 'Bình', '', 'member', [], 'chi4.binh']);
ok(!x.e && (await authUser(TEN3)).encrypted_password === 'bam-admin-dat', `cap tai khoan ten dang nhap: giu mat khau${x.e ? ' — ' + x.e : ''}`);
// Cấp theo email cho hàng chờ đã xác nhận: bỏ mật khẩu cũ (nếu có).
const MAIL2 = '00000000-0000-0000-0000-0000000000b3';
await sys(`insert into auth.users (id, email, raw_user_meta_data, encrypted_password) values ($1, 'chin@gmail.com', '{}', 'bam-la')`, [MAIL2]);
x = await provision('sys', [U.ADM, MAIL2, 'Chín', '', 'member', [], '']);
ok(!x.e && (await authUser(MAIL2)).encrypted_password === null, `cap theo email: bo mat khau cu${x.e ? ' — ' + x.e : ''}`);
// Tài khoản đã hoạt động được gắn lại người khác: không đụng mật khẩu.
await sys(`update auth.users set encrypted_password = 'bam-moi' where id = $1`, [MAIL2]);
x = await as(ADM, `select public.approve_account($1, '')`, [MAIL2]);
ok(!x.e && (await authUser(MAIL2)).encrypted_password === 'bam-moi', `gan lai nguoi cho tai khoan dang hoat dong: khong dung mat khau${x.e ? ' — ' + x.e : ''}`);
// Bảng của Supabase Auth khác đi (thiếu bảng phiên): việc duyệt vẫn chạy.
const MAIL3 = '00000000-0000-0000-0000-0000000000b4';
await sys(`insert into auth.users (id, email, raw_user_meta_data) values ($1, 'muoi@gmail.com', '{"full_name":"Mười"}')`, [MAIL3]);
await sys(`alter table auth.mfa_amr_claims rename to mfa_amr_claims_cu`);
x = await as(ADM, `select public.approve_account($1, '')`, [MAIL3]);
ok(!x.e && (await acc(MAIL3)).status === 'hoat_dong', `thieu bang phien cua Supabase Auth: van duyet duoc${x.e ? ' — ' + x.e : ''}`);
await sys(`alter table auth.mfa_amr_claims_cu rename to mfa_amr_claims`);
await sys(`delete from auth.users where id in ($1, $2, $3, $4)`, [PRE, TEN3, MAIL2, MAIL3]);

// ---- 6. Database mới tinh: chưa có tài khoản tên nào ----
await sys(`update public.accounts set ten_dang_nhap = ''`);
x = await one(null, `select public.login_name_email('ai.do')`);
ok(x.v === 'tk.ai.do@khong-co-tai-khoan.invalid', 'chua co tai khoan ten nao: ten mien gia');

finish();
