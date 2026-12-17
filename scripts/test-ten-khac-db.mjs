// Test cột ten_khac (Tên khác) trong supabase/schema.sql trên Postgres cục bộ
// (PGlite) — KHÔNG đụng Supabase thật:
//   - thành viên đọc được cột ten_khac;
//   - save_members ghi được tên khác, ghi nhật ký sửa;
//   - app bản cũ (không gửi ten_khac) lưu người thì KHÔNG xóa tên khác;
//   - database cũ chưa có cột: chạy lại schema.sql thì có cột, dữ liệu giữ nguyên.
// Chạy: node scripts/test-ten-khac-db.mjs
import { createDb, readSchema } from './pg-harness.mjs';

const { db, sys, as, one, who, ok, finish } = await createDb();

const ADM_ID = '00000000-0000-0000-0000-0000000000b1';
const MEM_ID = '00000000-0000-0000-0000-0000000000b2';
await db.exec(`
insert into public.members (id, ho_ten, vai_tro, gioi_tinh, doi, id_bo) values
 ('T', 'CỤ TỔ', 'xuat_dinh', 'Nam', 1, ''),
 ('A', 'GỐC A', 'xuat_dinh', 'Nam', 2, 'T');
insert into auth.users (id, email, raw_user_meta_data) values
 ('${ADM_ID}', 'admin@ho.vn', '{"full_name":"Trưởng họ"}'),
 ('${MEM_ID}', 'mem@ho.vn',   '{"full_name":"Cháu A"}');
select public.bootstrap_admin('admin@ho.vn');`);
const ADM = who(ADM_ID);
const MEM = who(MEM_ID);
await as(ADM, `select public.approve_account($1, 'A')`, [MEM_ID]);

const rowOf = async (id, patch = {}, drop = []) => {
  const { version, ...rest } = (await sys(
    `select to_jsonb(m) as j from public.members m where m.id = $1`, [id])).rows[0].j;
  const row = { ...rest, expected_version: version, ...patch };
  for (const k of drop) delete row[k];
  return row;
};
const save = async (claims, ...rows) =>
  one(claims, `select public.save_members($1::jsonb)`, [JSON.stringify(await Promise.all(rows))]);
const altOf = async (id) => (await sys(`select ten_khac from public.members where id = $1`, [id])).rows[0]?.ten_khac;

// 1. Cột có sẵn, mặc định rỗng, thành viên đọc được.
ok((await altOf('T')) === '', 'cột ten_khac có sẵn, mặc định rỗng');
let x = await as(MEM, `select id, ten_khac from public.members order by id`);
ok(!x.e && x.rows.length === 2, `thành viên đọc được cột ten_khac${x.e ? ' — ' + x.e : ''}`);

// 2. Admin ghi tên khác; nhật ký sửa có dòng ten_khac.
x = await save(ADM, rowOf('T', { ten_khac: 'húy Tý; tự Bình' }));
ok(!x.e && (await altOf('T')) === 'húy Tý; tự Bình', `Admin ghi được tên khác${x.e ? ' — ' + x.e : ''}`);
const log = (await sys(
  `select old_value, new_value from public.member_changes where member_id = 'T' and field = 'ten_khac'`)).rows;
ok(log.length === 1 && log[0].old_value === '' && log[0].new_value === 'húy Tý; tự Bình', 'nhật ký sửa ghi dòng Tên khác');

// 3. App bản cũ không gửi ten_khac: tên khác giữ nguyên, ô khác vẫn lưu.
x = await save(ADM, rowOf('T', { nghe_nghiep: 'Thầy đồ' }, ['ten_khac']));
ok(!x.e && (await altOf('T')) === 'húy Tý; tự Bình', 'lưu từ app bản cũ (không có ô Tên khác) không xóa tên khác');
ok((await sys(`select nghe_nghiep from public.members where id = 'T'`)).rows[0].nghe_nghiep === 'Thầy đồ', 'ô khác vẫn lưu bình thường');

// 4. Gửi ten_khac rỗng = xóa tên khác (người dùng xóa ô).
x = await save(ADM, rowOf('T', { ten_khac: '' }));
ok(!x.e && (await altOf('T')) === '', 'gửi ô Tên khác rỗng thì xóa được');

// 5. Thêm người mới kèm tên khác.
x = await save(ADM, Promise.resolve({
  id: 'A1', ho_ten: 'CON A', vai_tro: 'xuat_dinh', gioi_tinh: 'Nam', doi: 3, id_bo: 'A',
  ten_khac: 'thường gọi Cả',
}));
ok(!x.e && (await altOf('A1')) === 'thường gọi Cả', `thêm người mới kèm tên khác${x.e ? ' — ' + x.e : ''}`);

// 6. Database cũ chưa có cột: chạy lại schema.sql thì có cột, dữ liệu giữ nguyên.
await sys(`update public.members set ten_khac = 'tự X' where id = 'A'`);
await db.exec(`alter table public.members drop column ten_khac`);
await db.exec(readSchema());
ok((await altOf('A')) === '', 'chạy lại schema.sql trên database chưa có cột: cột được thêm');
ok((await sys(`select count(*)::int as n from public.members`)).rows[0].n === 3, 'chạy lại schema.sql: không mất người nào');
x = await as(MEM, `select ten_khac from public.members limit 1`);
ok(!x.e, `sau khi nâng cấp, thành viên vẫn đọc được cột ten_khac${x.e ? ' — ' + x.e : ''}`);
x = await save(ADM, rowOf('A', { ten_khac: 'tự Y' }));
ok(!x.e && (await altOf('A')) === 'tự Y', 'sau khi nâng cấp vẫn ghi được tên khác');

finish();
