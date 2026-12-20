// Test phần database thêm ngày 17/12/2026 trên Postgres cục bộ (PGlite),
// KHÔNG đụng Supabase thật:
//   - schema_version() / quy_schema_version(): ai cũng gọi được, khớp số
//     trong src/schemaVersion.ts; chạy lại riêng schema.sql không làm các
//     hàm quy_* của 101 mất quyền gọi;
//   - mộ phần (member_graves + save_member_grave): quyền theo vai trò và
//     chi, kiểm vị trí, ghi nhật ký sửa, xóa khi để trống;
//   - lỗi trên máy người dùng (client_errors + log_client_error): chỉ người
//     đã đăng nhập ghi, bỏ ?…#… khỏi địa chỉ, giới hạn 30 dòng/ngày, chỉ
//     Admin đọc và xóa.
// Chạy: node scripts/test-mo-phan-va-phien-ban-db.mjs
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createDb, readSchema } from './pg-harness.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const read = (p) => readFileSync(join(root, p), 'utf8');
const mig101 = read('supabase/migrations/101_quy_ho.sql');
const versionSrc = read('src/schemaVersion.ts');
const constOf = (name) => Number(versionSrc.match(new RegExp(`export const ${name} = (\\d+);`))?.[1]);

const { db, sys, as, one, who, ok, finish } = await createDb();
await db.exec(mig101);

const ADM_ID = '00000000-0000-0000-0000-0000000000c1';
const TC_ID = '00000000-0000-0000-0000-0000000000c2';
const MEM_ID = '00000000-0000-0000-0000-0000000000c3';
const NEW_ID = '00000000-0000-0000-0000-0000000000c4';
await db.exec(`
insert into public.members (id, ho_ten, vai_tro, gioi_tinh, doi, id_bo, trang_thai) values
 ('T', 'CỤ TỔ', 'xuat_dinh', 'Nam', 1, '', 'da_mat'),
 ('A', 'GỐC A', 'xuat_dinh', 'Nam', 2, 'T', 'da_mat'),
 ('A1', 'CON A', 'xuat_dinh', 'Nam', 3, 'A', 'da_mat'),
 ('B', 'GỐC B', 'xuat_dinh', 'Nam', 2, 'T', 'da_mat');
insert into auth.users (id, email, raw_user_meta_data) values
 ('${ADM_ID}', 'admin@ho.vn', '{"full_name":"Trưởng họ"}'),
 ('${TC_ID}',  'tc@ho.vn',    '{"full_name":"Trưởng chi A"}'),
 ('${MEM_ID}', 'mem@ho.vn',   '{"full_name":"Cháu B"}'),
 ('${NEW_ID}', 'moi@ho.vn',   '{"full_name":"Người mới"}');
select public.bootstrap_admin('admin@ho.vn');`);
const ADM = who(ADM_ID);
const TC = who(TC_ID);
const MEM = who(MEM_ID);
const NEW = who(NEW_ID);
await as(ADM, `select public.approve_account($1, 'A')`, [TC_ID]);
await as(ADM, `select public.set_account_role($1, 'truong_chi', '{A}')`, [TC_ID]);
await as(ADM, `select public.approve_account($1, 'B')`, [MEM_ID]);
// Đọc lại vai trò từ database: có bước nào trên trượt thì test sau vô nghĩa.
ok((await one(TC, `select public.my_role()`)).v === 'truong_chi', 'dựng tài khoản trưởng chi A');
ok((await one(MEM, `select public.my_role()`)).v === 'member', 'dựng tài khoản thành viên');

// ---------------------------------------------------------------------
// 1. Phiên bản database
// ---------------------------------------------------------------------
const SV = constOf('SCHEMA_VERSION');
const QSV = constOf('QUY_SCHEMA_VERSION');
ok(SV > 20260000 && QSV > 20260000, 'đọc được hai hằng số trong src/schemaVersion.ts');
let x = await one(null, `select public.schema_version()`);
ok(x.v === SV, `chưa đăng nhập vẫn gọi được schema_version(), khớp SCHEMA_VERSION (${x.e ?? x.v} / ${SV})`);
x = await one(null, `select public.quy_schema_version()`);
ok(x.v === QSV, `quy_schema_version() khớp QUY_SCHEMA_VERSION (${x.e ?? x.v} / ${QSV})`);
x = await one(MEM, `select public.schema_version()`);
ok(x.v === SV, 'thành viên gọi được schema_version()');

// Chạy lại schema.sql mà chưa chạy lại 101: hàm Quỹ họ vẫn gọi được (trước
// đây schema.sql thu quyền gọi mọi hàm, kể cả quy_*, cho tới khi chạy lại 101).
const quyCallable = async () => (await db.query(`select count(*)::int as n
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public' and p.proname like 'quy\\_%'
     and has_function_privilege('authenticated', p.oid, 'EXECUTE')`)).rows[0].n;
const quyTruoc = await quyCallable();
await db.exec(readSchema());
x = await one(ADM, `select public.quy_schema_version()`);
ok(x.v === QSV, 'chạy lại riêng schema.sql: quy_schema_version() vẫn gọi được ' + (x.e || ''));
x = await one(ADM, `select public.quy_ds_dot()`);
ok(!x.e && quyTruoc > 20 && (await quyCallable()) === quyTruoc,
  `chạy lại riêng schema.sql: các hàm quy_* giữ quyền gọi (${quyTruoc}) ` + (x.e || ''));
x = await one(MEM, `select public.quy_la_thu_quy()`);
ok(Boolean(x.e), 'hàm nội bộ của Quỹ họ vẫn không gọi thẳng được');
x = await one(ADM, `select public.schema_version()`);
ok(x.v === SV, 'schema_version() vẫn gọi được sau khi chạy lại schema.sql');
await db.exec(mig101);
x = await one(ADM, `select public.quy_schema_version()`);
ok(x.v === QSV, 'chạy tiếp 101 thì quy_schema_version() vẫn gọi được');

// ---------------------------------------------------------------------
// 2. Mộ phần
// ---------------------------------------------------------------------
const saveGrave = (claims, id, noi, viTri, ghiChu) =>
  as(claims, `select public.save_member_grave($1, $2, $3, $4) as g`, [id, noi, viTri, ghiChu]);
const graveOf = async (id) =>
  (await sys(`select * from public.member_graves where member_id = $1`, [id])).rows[0];

x = await saveGrave(ADM, 'T', 'Nghĩa trang thôn Đông', ' 21.0285 ,105.8542 ', 'Hàng thứ 3, quay hướng nam');
ok(!x.e && x.rows[0].g?.noi_an_tang === 'Nghĩa trang thôn Đông', `Admin lưu mộ phần${x.e ? ' — ' + x.e : ''}`);
let g = await graveOf('T');
ok(g?.vi_tri === '21.0285, 105.8542', `tọa độ được chuẩn hóa dạng "vĩ độ, kinh độ" (${g?.vi_tri})`);
ok(g?.updated_by === 'Trưởng họ', 'ghi tên người sửa theo tài khoản');
let log = (await sys(
  `select field, old_value, new_value, source from public.member_changes
    where member_id = 'T' and field like 'mo\\_%' order by field`)).rows;
ok(log.length === 3 && log.every((r) => r.old_value === '' && r.source === 'mo_phan-admin'),
  'nhật ký sửa ghi ba dòng mộ phần, nguồn mo_phan-admin');

x = await as(MEM, `select member_id, noi_an_tang, vi_tri from public.member_graves`);
ok(!x.e && x.rows.length === 1, `thành viên đọc được mộ phần${x.e ? ' — ' + x.e : ''}`);
x = await as(NEW, `select member_id from public.member_graves`);
ok(!x.e && x.rows.length === 0, 'tài khoản chờ duyệt không thấy mộ phần');
x = await as(null, `select member_id from public.member_graves`);
ok(Boolean(x.e), 'người chưa đăng nhập không đọc được bảng mộ phần');
x = await as(MEM, `insert into public.member_graves(member_id, noi_an_tang) values ('B', 'x')`);
ok(Boolean(x.e), 'không ai ghi thẳng bảng mộ phần (phải qua hàm)');

x = await saveGrave(MEM, 'B', 'Nghĩa trang', '', '');
ok(Boolean(x.e), 'thành viên không sửa được mộ phần');
x = await saveGrave(TC, 'A1', 'Đồi Thông', 'https://maps.app.goo.gl/AbC123xyz', '');
ok(!x.e && (await graveOf('A1'))?.vi_tri === 'https://maps.app.goo.gl/AbC123xyz',
  `trưởng chi sửa được mộ phần người trong chi, nhận đường dẫn Google Maps${x.e ? ' — ' + x.e : ''}`);
ok((await sys(`select source from public.member_changes where member_id = 'A1' and field = 'mo_vi_tri'`)).rows[0]?.source
  === 'mo_phan-truong_chi', 'nhật ký ghi nguồn mo_phan-truong_chi');
x = await saveGrave(TC, 'B', 'Nghĩa trang', '', '');
ok(Boolean(x.e), 'trưởng chi không sửa được mộ phần người ngoài chi');
x = await saveGrave(ADM, 'KHONG-CO', 'x', '', '');
ok(Boolean(x.e), 'không lưu mộ phần cho người không có trên cây');

for (const [bad, why] of [
  ['https://evil.example.com/maps', 'trang lạ'],
  ['http://maps.app.goo.gl/abc', 'http không mã hóa'],
  ['https://maps.app.goo.gl/abc def', 'có khoảng trắng'],
  ['javascript:alert(1)', 'javascript:'],
  ['95, 105', 'vĩ độ quá 90'],
  ['21, 190', 'kinh độ quá 180'],
  ['thôn Đông', 'chữ thường'],
]) {
  x = await saveGrave(ADM, 'B', 'Nghĩa trang', bad, '');
  ok(Boolean(x.e), `từ chối vị trí ${why}`);
}
for (const good of [
  'https://www.google.com/maps/place/@21.02,105.85,17z',
  'https://maps.google.com/?q=21.02,105.85',
  'https://www.google.com.vn/maps/search/?api=1&query=21.02,105.85',
  '-33.8568, 151.2153',
]) {
  x = await saveGrave(ADM, 'B', 'Nghĩa trang', good, '');
  ok(!x.e, `nhận vị trí ${good}${x.e ? ' — ' + x.e : ''}`);
}

// Sửa một ô: chỉ ô đó vào nhật ký.
const before = Number((await sys(`select count(*) from public.member_changes where member_id = 'T'`)).rows[0].count);
x = await saveGrave(ADM, 'T', 'Nghĩa trang thôn Đông', '21.0285, 105.8542', 'Hàng thứ 4');
const after = Number((await sys(`select count(*) from public.member_changes where member_id = 'T'`)).rows[0].count);
ok(!x.e && after - before === 1, 'sửa một ô thì nhật ký chỉ thêm một dòng');

// Để trống cả ba ô: xóa dòng, nhật ký ghi giá trị cũ.
x = await saveGrave(ADM, 'T', '', '', '');
ok(!x.e && x.rows[0].g === null && !(await graveOf('T')), 'để trống cả ba ô thì xóa mộ phần');
log = (await sys(
  `select old_value, new_value from public.member_changes
    where member_id = 'T' and field = 'mo_noi_an_tang' order by created_at desc, id limit 1`)).rows;
ok(log[0]?.old_value === 'Nghĩa trang thôn Đông' && log[0]?.new_value === '', 'xóa mộ phần có ghi nhật ký');

// Chạy lại schema.sql: dữ liệu mộ phần giữ nguyên.
await db.exec(readSchema());
await db.exec(mig101);
ok((await graveOf('A1'))?.noi_an_tang === 'Đồi Thông', 'chạy lại schema.sql không mất dữ liệu mộ phần');

// ---------------------------------------------------------------------
// 3. Lỗi trên máy người dùng
// ---------------------------------------------------------------------
const logErr = (claims, msg, url = 'https://nguyenvandaitoc.com/') =>
  as(claims, `select public.log_client_error($1, $2, $3, $4)`, [msg, 'at App (index.js:1:1)', url, 'Mozilla/5.0']);
const errCount = async () => Number((await sys(`select count(*) from public.client_errors`)).rows[0].count);

x = await logErr(null, 'Lỗi khi chưa đăng nhập');
ok(Boolean(x.e) && (await errCount()) === 0, 'người chưa đăng nhập không ghi được lỗi');
x = await logErr(NEW, 'TypeError: x is undefined',
  'https://nguyenvandaitoc.com/xac-nhan/A?token=bimat#access_token=abc');
ok(!x.e && (await errCount()) === 1, `tài khoản chờ duyệt ghi được lỗi${x.e ? ' — ' + x.e : ''}`);
const row = (await sys(`select * from public.client_errors`)).rows[0];
ok(row.trang === 'https://nguyenvandaitoc.com/xac-nhan/A', `bỏ phần ?… và #… khỏi địa chỉ trang (${row.trang})`);
ok(row.ten === 'Người mới' && row.user_id === NEW_ID, 'ghi tên và tài khoản theo phiên đăng nhập');
x = await logErr(MEM, '   ');
ok(!x.e && (await errCount()) === 1, 'thông báo rỗng thì bỏ qua');
x = await logErr(MEM, 'x'.repeat(2000));
ok((await sys(`select max(length(thong_bao)) as n from public.client_errors`)).rows[0].n === 500,
  'thông báo dài bị cắt còn 500 ký tự');

for (let i = 0; i < 40; i++) await logErr(MEM, `Lỗi số ${i}`);
const memRows = Number((await sys(
  `select count(*) from public.client_errors where user_id = $1`, [MEM_ID])).rows[0].count);
ok(memRows === 30, `mỗi tài khoản tối đa 30 dòng mỗi ngày (${memRows})`);

x = await as(MEM, `select id from public.client_errors`);
ok(!x.e && x.rows.length === 0, 'thành viên không đọc được bảng lỗi');
x = await as(TC, `select id from public.client_errors`);
ok(!x.e && x.rows.length === 0, 'trưởng chi không đọc được bảng lỗi');
x = await as(MEM, `insert into public.client_errors(thong_bao) values ('giả')`);
ok(Boolean(x.e), 'không ai ghi thẳng bảng lỗi');
x = await as(ADM, `select id from public.client_errors`);
ok(!x.e && x.rows.length === 31, `Admin đọc được mọi dòng lỗi${x.e ? ' — ' + x.e : ''}`);
x = await as(MEM, `delete from public.client_errors`);
ok((await errCount()) === 31, 'thành viên không xóa được dòng lỗi');
x = await as(ADM, `delete from public.client_errors`);
ok(!x.e && (await errCount()) === 0, 'Admin xóa được dòng lỗi');

// Dòng cũ hơn 90 ngày tự xóa khi có lỗi mới.
await sys(`insert into public.client_errors(user_id, thong_bao, created_at)
           values ($1, 'cũ', now() - interval '91 days')`, [MEM_ID]);
await logErr(ADM, 'Lỗi mới');
ok((await sys(`select count(*) from public.client_errors where thong_bao = 'cũ'`)).rows[0].count == 0,
  'dòng lỗi cũ hơn 90 ngày tự xóa');

finish();
