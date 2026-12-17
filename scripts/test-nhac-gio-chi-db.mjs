// Test phần database của "trưởng chi nhận email nhắc giỗ của chi mình" trên
// Postgres cục bộ (PGlite), KHÔNG đụng Supabase thật:
//   - set_my_gio_reminder(): chỉ trưởng chi đang hoạt động, có email thật,
//     đã được giao chi mới bật được; Thành viên, tài khoản khóa, tài khoản
//     đăng nhập bằng tên bị từ chối;
//   - my_account() trả nhan_nhac_gio của chính mình;
//   - gio_reminder_log_chi: anon và authenticated không đọc / ghi được;
//   - chạy lại schema.sql vẫn giữ giá trị nhan_nhac_gio và nhật ký.
// Chạy: node scripts/test-nhac-gio-chi-db.mjs
import { createDb, readSchema } from './pg-harness.mjs';

const { db, sys, as, one, who, ok, finish } = await createDb();

const ADM_ID = '00000000-0000-0000-0000-0000000000d1';
const TC_ID = '00000000-0000-0000-0000-0000000000d2';
const MEM_ID = '00000000-0000-0000-0000-0000000000d3';
const LOCK_ID = '00000000-0000-0000-0000-0000000000d4';
const NAME_ID = '00000000-0000-0000-0000-0000000000d5';
const NOROOT_ID = '00000000-0000-0000-0000-0000000000d6';
const NOMAIL_ID = '00000000-0000-0000-0000-0000000000d7';
const TC2_ID = '00000000-0000-0000-0000-0000000000d8';
await db.exec(`
insert into public.members (id, ho_ten, vai_tro, gioi_tinh, doi, id_bo, trang_thai) values
 ('T', 'CỤ TỔ', 'xuat_dinh', 'Nam', 1, '', 'da_mat'),
 ('A', 'GỐC A', 'xuat_dinh', 'Nam', 2, 'T', 'da_mat'),
 ('B', 'GỐC B', 'xuat_dinh', 'Nam', 2, 'T', 'da_mat'),
 ('A1', 'CON A1', 'xuat_dinh', 'Nam', 3, 'A', 'da_mat'),
 ('A2', 'CON A2', 'xuat_dinh', 'Nam', 3, 'A', 'da_mat'),
 ('A3', 'CON A3', 'xuat_dinh', 'Nam', 3, 'A', 'da_mat'),
 ('A4', 'CON A4', 'xuat_dinh', 'Nam', 3, 'A', 'da_mat'),
 ('B1', 'CON B1', 'xuat_dinh', 'Nam', 3, 'B', 'da_mat');
insert into auth.users (id, email, raw_user_meta_data) values
 ('${ADM_ID}',    'admin@ho.vn',  '{"full_name":"Trưởng họ"}'),
 ('${TC_ID}',     'tc@ho.vn',     '{"full_name":"Trưởng chi A"}'),
 ('${MEM_ID}',    'mem@ho.vn',    '{"full_name":"Cháu B"}'),
 ('${LOCK_ID}',   'khoa@ho.vn',   '{"full_name":"Trưởng chi bị khóa"}'),
 ('${NAME_ID}',   'tk.ten@ho.vn', '{"full_name":"Trưởng chi tên đăng nhập"}'),
 ('${NOROOT_ID}', 'goc@ho.vn',    '{"full_name":"Chưa có chi"}'),
 ('${NOMAIL_ID}', 'x@ho.vn',      '{"full_name":"Trống email"}'),
 ('${TC2_ID}',    'tc2@ho.vn',    '{"full_name":"Trưởng chi B"}');
select public.bootstrap_admin('admin@ho.vn');`);
const ADM = who(ADM_ID);
const TC = who(TC_ID);
const MEM = who(MEM_ID);
const LOCK = who(LOCK_ID);
const NAME = who(NAME_ID);
const NOROOT = who(NOROOT_ID);
const NOMAIL = who(NOMAIL_ID);
const TC2 = who(TC2_ID);
for (const [uid, node, root] of [[TC_ID, 'A', 'A'], [LOCK_ID, 'A1', 'A'], [NAME_ID, 'A2', 'A'], [NOROOT_ID, 'A3', 'A'], [NOMAIL_ID, 'A4', 'A'], [TC2_ID, 'B1', 'B']]) {
  const ap = await as(ADM, `select public.approve_account($1, $2)`, [uid, node]);
  if (ap.e) console.log('approve lỗi:', ap.e);
  const r = await as(ADM, `select public.set_account_role($1, 'truong_chi', $2::text[])`, [uid, `{${root}}`]);
  if (r.e) console.log('set_account_role lỗi:', r.e);
}
await as(ADM, `select public.approve_account($1, 'B')`, [MEM_ID]);
// Tình huống riêng, dựng bằng quyền SQL Editor.
await sys(`update public.accounts set ten_dang_nhap = 'ten' where user_id = $1`, [NAME_ID]);
await sys(`update public.accounts set branch_roots = '{}' where user_id = $1`, [NOROOT_ID]);
await sys(`update public.accounts set email = '' where user_id = $1`, [NOMAIL_ID]);
await sys(`update public.accounts set status = 'khoa' where user_id = $1`, [LOCK_ID]);

const flag = async (uid) =>
  (await sys(`select nhan_nhac_gio from public.accounts where user_id = $1`, [uid])).rows[0].nhan_nhac_gio;

ok((await one(TC, `select public.my_role()`)).v === 'truong_chi', 'dựng tài khoản trưởng chi A');
ok((await flag(TC_ID)) === false, 'mặc định nhan_nhac_gio = false');

// ---------------------------------------------------------------------
// 1. Ai bật được, ai không
// ---------------------------------------------------------------------
let x = await one(TC, `select public.set_my_gio_reminder(true)`);
ok(x.v === true && (await flag(TC_ID)) === true, `trưởng chi bật được (${x.e ?? x.v})`);
const upd1 = (await sys(`select updated_at from public.accounts where user_id = $1`, [TC_ID])).rows[0].updated_at;
ok(Boolean(upd1), 'ghi updated_at');
x = await one(TC, `select public.my_account() ->> 'nhan_nhac_gio'`);
ok(x.v === 'true', `my_account() trả nhan_nhac_gio của chính mình (${x.e ?? x.v})`);
x = await one(TC, `select nhan_nhac_gio from public.accounts where user_id = '${TC_ID}'`);
ok(x.v === true, 'trưởng chi đọc được nhan_nhac_gio của mình qua bảng accounts (policy đọc của chính mình)');
x = await one(TC, `select public.set_my_gio_reminder(false)`);
ok(x.v === false && (await flag(TC_ID)) === false, `trưởng chi tắt được (${x.e ?? x.v})`);
x = await one(TC, `select public.set_my_gio_reminder(true)`);
ok(x.v === true, 'bật lại được');

x = await one(MEM, `select public.set_my_gio_reminder(true)`);
ok(Boolean(x.e) && /truong chi/i.test(x.e) && (await flag(MEM_ID)) === false, `Thành viên bị từ chối (${x.e})`);
x = await one(ADM, `select public.set_my_gio_reminder(true)`);
ok(Boolean(x.e) && (await flag(ADM_ID)) === false, `Admin không phải trưởng chi, bị từ chối (${x.e})`);
x = await one(LOCK, `select public.set_my_gio_reminder(true)`);
ok(Boolean(x.e) && (await flag(LOCK_ID)) === false, `tài khoản bị khóa bị từ chối (${x.e})`);
x = await one(NAME, `select public.set_my_gio_reminder(true)`);
ok(Boolean(x.e) && /ten/i.test(x.e) && (await flag(NAME_ID)) === false, `tài khoản đăng nhập bằng tên bị từ chối (${x.e})`);
x = await one(NOMAIL, `select public.set_my_gio_reminder(true)`);
ok(Boolean(x.e) && /email/i.test(x.e) && (await flag(NOMAIL_ID)) === false, `tài khoản trống email bị từ chối (${x.e})`);
x = await one(NOROOT, `select public.set_my_gio_reminder(true)`);
ok(Boolean(x.e) && /chi nao/i.test(x.e) && (await flag(NOROOT_ID)) === false, `bật mà chưa được giao chi bị từ chối (${x.e})`);
x = await one(NOROOT, `select public.set_my_gio_reminder(false)`);
ok(x.v === false, 'chưa được giao chi vẫn tắt được (không giữ người ở trạng thái bật)');
x = await one(null, `select public.set_my_gio_reminder(true)`);
ok(Boolean(x.e), `chưa đăng nhập không gọi được (${x.e})`);
x = await one(TC, `select public.set_my_gio_reminder(null)`);
ok(x.v === false, 'tham số null coi như tắt');
await as(TC, `select public.set_my_gio_reminder(true)`);

// Không tự bật được bằng cách ghi thẳng bảng accounts.
x = await as(TC, `update public.accounts set nhan_nhac_gio = true where user_id = '${TC2_ID}'`);
ok(Boolean(x.e) || (await flag(TC2_ID)) === false, 'không ghi thẳng bảng accounts để bật hộ người khác');
x = await as(MEM, `update public.accounts set nhan_nhac_gio = true where user_id = '${MEM_ID}'`);
ok(Boolean(x.e) || (await flag(MEM_ID)) === false, 'Thành viên không ghi thẳng bảng accounts để tự bật');

// ---------------------------------------------------------------------
// 2. Bảng nhật ký: người dùng app không đụng tới
// ---------------------------------------------------------------------
await sys(`insert into public.gio_reminder_log_chi (user_id, member_id, gio_date, moc) values ($1, 'A', '2026-08-24', 3)`, [TC_ID]);
for (const [label, who_] of [['anon', null], ['trưởng chi', TC], ['Admin', ADM], ['Thành viên', MEM]]) {
  x = await as(who_, `select * from public.gio_reminder_log_chi`);
  ok(Boolean(x.e), `${label} không đọc được gio_reminder_log_chi (${x.e ?? 'đọc được!'})`);
  x = await as(who_, `insert into public.gio_reminder_log_chi (user_id, member_id, gio_date, moc) values ('${TC_ID}', 'A', '2026-08-25', 1)`);
  ok(Boolean(x.e), `${label} không ghi được gio_reminder_log_chi`);
}
x = await sys(`select relrowsecurity from pg_class where oid = 'public.gio_reminder_log_chi'::regclass`);
ok(x.rows[0].relrowsecurity === true, 'gio_reminder_log_chi bật RLS');
x = await sys(`select count(*)::int n from pg_policies where tablename = 'gio_reminder_log_chi'`);
ok(x.rows[0].n === 0, 'gio_reminder_log_chi không có policy nào');
x = await sys(
  `insert into public.gio_reminder_log_chi (user_id, member_id, gio_date, moc) values ($1, 'A', '2026-08-24', 3)`,
  [TC_ID],
).then(() => null, (e) => e.message);
ok(Boolean(x), 'khóa chính (user_id, member_id, gio_date, moc) chặn dòng trùng');
x = await sys(
  `insert into public.gio_reminder_log_chi (user_id, member_id, gio_date, moc) values ($1, 'A', '2026-08-24', 0)`,
  [TC_ID],
).then(() => null, (e) => e.message);
ok(x === null, 'mốc khác của cùng lần giỗ ghi được');

// ---------------------------------------------------------------------
// 3. Chạy lại schema.sql: giữ giá trị và nhật ký
// ---------------------------------------------------------------------
await db.exec(readSchema());
ok((await flag(TC_ID)) === true, 'chạy lại schema.sql vẫn giữ nhan_nhac_gio = true');
ok((await flag(MEM_ID)) === false, '... và các tài khoản khác vẫn false');
x = await sys(`select count(*)::int n from public.gio_reminder_log_chi`);
ok(x.rows[0].n === 2, 'chạy lại schema.sql không mất nhật ký trưởng chi');
x = await one(TC, `select public.set_my_gio_reminder(false)`);
ok(x.v === false, 'sau khi chạy lại schema.sql hàm vẫn gọi được');
x = await as(null, `select * from public.gio_reminder_log_chi`);
ok(Boolean(x.e), 'sau khi chạy lại schema.sql anon vẫn không đọc được nhật ký');
x = await as(TC, `select * from public.gio_reminder_log_chi`);
ok(Boolean(x.e), 'sau khi chạy lại schema.sql trưởng chi vẫn không đọc được nhật ký');

// Xóa tài khoản: nhật ký đi theo (on delete cascade).
await sys(`delete from auth.users where id = $1`, [TC_ID]);
x = await sys(`select count(*)::int n from public.gio_reminder_log_chi where user_id = $1`, [TC_ID]);
ok(x.rows[0].n === 0, 'xóa người dùng thì nhật ký của họ đi theo');

finish();
