// Test bài "Lịch sử dòng họ" (bảng family_history + 3 hàm) trên Postgres
// cục bộ (PGlite), KHÔNG đụng Supabase thật:
//   - mọi người đã duyệt đọc được, chưa đăng nhập / chưa duyệt thì không;
//   - chỉ Admin lưu được, tối đa 30.000 ký tự, lưu trùng không thêm bản;
//   - giữ 30 bản gần nhất, chỉ Admin xem các bản đã lưu;
//   - không ai đọc thẳng bảng; chạy lại schema.sql không mất bài.
// Chạy: node scripts/test-lich-su-db.mjs
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createDb, readSchema } from './pg-harness.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const mig101 = readFileSync(join(root, 'supabase/migrations/101_quy_ho.sql'), 'utf8');

const { db, sys, as, one, who, ok, finish } = await createDb();
await db.exec(mig101);

const ADM_ID = '00000000-0000-0000-0000-0000000000d1';
const TC_ID = '00000000-0000-0000-0000-0000000000d2';
const MEM_ID = '00000000-0000-0000-0000-0000000000d3';
const NEW_ID = '00000000-0000-0000-0000-0000000000d4';
await db.exec(`
insert into public.members (id, ho_ten, vai_tro, gioi_tinh, doi, id_bo, trang_thai) values
 ('T', 'CỤ TỔ', 'xuat_dinh', 'Nam', 1, '', 'da_mat'),
 ('A', 'GỐC A', 'xuat_dinh', 'Nam', 2, 'T', 'da_mat'),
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
ok((await one(TC, `select public.my_role()`)).v === 'truong_chi', 'dựng tài khoản trưởng chi');
ok((await one(MEM, `select public.my_role()`)).v === 'member', 'dựng tài khoản thành viên');

const save = (claims, text) => as(claims, `select public.save_family_history($1) as h`, [text]);
const current = async (claims) => (await one(claims, `select public.family_history()`));
const countRows = async () => Number((await sys(`select count(*)::int as n from public.family_history`)).rows[0].n);

// 1. Chưa có bài
let x = await current(MEM);
ok(!x.e && x.v?.noi_dung === '' && x.v?.id === null, `chưa có bài: trả nội dung rỗng (${JSON.stringify(x.v ?? x.e)})`);
x = await save(ADM, '   \n  ');
ok(!x.e && (await countRows()) === 0, 'lưu bài rỗng khi chưa có bài: không thêm dòng');

// 2. Ai được lưu
x = await save(MEM, 'Thành viên viết');
ok(Boolean(x.e) && (await countRows()) === 0, 'thành viên không lưu được');
x = await save(TC, 'Trưởng chi viết');
ok(Boolean(x.e) && (await countRows()) === 0, 'trưởng chi không lưu được');
x = await save(NEW, 'Người chưa duyệt viết');
ok(Boolean(x.e), 'tài khoản chưa duyệt không lưu được');
x = await save(null, 'Người lạ viết');
ok(Boolean(x.e), 'chưa đăng nhập không lưu được');

const BAI = '# Nguồn gốc\r\nCụ tổ từ làng Đông về khai cơ lập nghiệp.\r\n\r\n- Nhà thờ họ ở xóm Giữa   \n\n\n';
x = await save(ADM, BAI);
ok(!x.e && x.rows[0].h?.luu_boi === 'Trưởng họ', `Admin lưu được, ghi tên người lưu${x.e ? ' — ' + x.e : ''}`);
const saved = x.rows?.[0]?.h?.noi_dung ?? '';
ok(!saved.includes('\r'), 'đổi xuống dòng kiểu Windows (\\r\\n) thành \\n');
ok(saved.endsWith('xóm Giữa'), `bỏ khoảng trắng, dòng trống ở cuối bài (${JSON.stringify(saved.slice(-12))})`);

// 3. Ai được đọc
for (const [ten, claims] of [['Admin', ADM], ['trưởng chi', TC], ['thành viên', MEM]]) {
  x = await current(claims);
  ok(x.v?.noi_dung === saved, `${ten} đọc được bài đang dùng`);
}
x = await current(NEW);
ok(!x.e && x.v === null, 'tài khoản chưa duyệt không đọc được (trả null)');
x = await current(null);
ok(Boolean(x.e) || x.v === null, 'chưa đăng nhập không đọc được');
x = await as(MEM, `select * from public.family_history`);
ok(Boolean(x.e), 'thành viên không đọc thẳng được bảng family_history');
x = await as(ADM, `select * from public.family_history`);
ok(Boolean(x.e), 'Admin cũng không đọc thẳng bảng (chỉ qua hàm)');
x = await as(ADM, `insert into public.family_history (noi_dung) values ('chen ngang')`);
ok(Boolean(x.e), 'không ai ghi thẳng vào bảng');

// 4. Lưu trùng, giới hạn độ dài
const before = await countRows();
x = await save(ADM, saved + '\n\n');
ok(!x.e && (await countRows()) === before, 'lưu lại y nguyên (chỉ khác khoảng trắng cuối): không thêm bản');
x = await save(ADM, 'a'.repeat(30001));
ok(Boolean(x.e) && /30000/.test(x.e), `bài dài quá 30.000 ký tự bị từ chối (${x.e})`);
x = await save(ADM, 'ạ'.repeat(30000));
ok(!x.e, 'bài đúng 30.000 ký tự có dấu vẫn lưu được (đếm ký tự, không đếm byte)');

// 5. Các bản đã lưu
x = await as(MEM, `select public.family_history_versions()`);
ok(Boolean(x.e), 'thành viên không xem được các bản đã lưu');
x = await as(TC, `select public.family_history_versions()`);
ok(Boolean(x.e), 'trưởng chi không xem được các bản đã lưu');
for (let i = 1; i <= 35; i += 1) await save(ADM, `Bản thứ ${i}`);
ok((await countRows()) === 30, `chỉ giữ 30 bản gần nhất (${await countRows()})`);
x = await one(ADM, `select public.family_history_versions()`);
const versions = x.v ?? [];
ok(Array.isArray(versions) && versions.length === 30, 'Admin xem được 30 bản đã lưu');
ok(versions[0]?.noi_dung === 'Bản thứ 35' && versions[29]?.noi_dung === 'Bản thứ 6', 'bản mới nhất đứng đầu, bản cũ hơn 30 lần lưu đã bỏ');
ok((await current(MEM)).v?.noi_dung === 'Bản thứ 35', 'bài đang dùng là bản mới nhất');

// Lấy lại bản cũ = lưu nội dung bản cũ thành bản mới.
x = await save(ADM, versions[5].noi_dung);
ok(!x.e && (await current(MEM)).v?.noi_dung === 'Bản thứ 30', 'lấy lại bản cũ bằng cách lưu nội dung của nó');
x = await save(ADM, '');
ok(!x.e && (await current(MEM)).v?.noi_dung === '', 'Admin xóa trắng được bài (vẫn còn bản cũ để lấy lại)');
ok((await one(ADM, `select public.family_history_versions()`)).v?.[1]?.noi_dung === 'Bản thứ 30', 'bản trước khi xóa trắng vẫn nằm trong các bản đã lưu');

// 6. Chạy lại schema.sql (rồi 101) không mất bài
await save(ADM, 'Bài cuối cùng');
await db.exec(readSchema());
await db.exec(mig101);
ok((await current(MEM)).v?.noi_dung === 'Bài cuối cùng', 'chạy lại schema.sql + 101: bài vẫn còn');
x = await save(MEM, 'Sau khi chạy lại');
ok(Boolean(x.e), 'chạy lại schema.sql: thành viên vẫn không lưu được');

await finish();
