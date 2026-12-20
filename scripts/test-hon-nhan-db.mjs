// Test "Lệ họ" (app_settings.le_ho_doi) trên Postgres cục bộ (PGlite),
// KHÔNG đụng Supabase thật:
//   - Admin đặt lệ họ; mọi người đã duyệt (kể cả trưởng chi) đọc qua
//     family_info(); người chưa duyệt không đọc được;
//   - chỉ nhận 0 (chưa đặt), 4–20 đời, 99 (cả họ);
//   - Thành viên, trưởng chi không sửa được;
//   - chạy lại schema.sql không mất lệ họ đã đặt.
// Thông tin người ngoài cây ở "Kiểm tra trước khi cưới" không lưu vào đâu cả.
// Chạy: node scripts/run-tests.mjs hon-nhan-db
import { createDb, readSchema } from './pg-harness.mjs';

const { db, sys, as, one, who, ok, finish } = await createDb();

const U = {
  ADM: '00000000-0000-0000-0000-0000000000b1',
  TC: '00000000-0000-0000-0000-0000000000b2',
  MEM: '00000000-0000-0000-0000-0000000000b3',
  NEW: '00000000-0000-0000-0000-0000000000b4',
};
await db.exec(`
insert into public.members (id, ho_ten, vai_tro, gioi_tinh, doi, id_bo, trang_thai) values
 ('T',  'CỤ TỔ',  'xuat_dinh', 'Nam', 1, '',  'da_mat'),
 ('A',  'GỐC A',  'xuat_dinh', 'Nam', 2, 'T', 'da_mat'),
 ('A1', 'CHÁU A', 'xuat_dinh', 'Nam', 3, 'A', 'con_song');
insert into auth.users (id, email, raw_user_meta_data) values
 ('${U.ADM}', 'admin@ho.vn', '{"full_name":"Trưởng họ"}'),
 ('${U.TC}',  'tc@ho.vn',    '{"full_name":"Trưởng chi"}'),
 ('${U.MEM}', 'mem@ho.vn',   '{"full_name":"Cháu"}'),
 ('${U.NEW}', 'moi@ho.vn',   '{"full_name":"Người mới"}');
select public.bootstrap_admin('admin@ho.vn');`);
const ADM = who(U.ADM);
const TC = who(U.TC);
const MEM = who(U.MEM);
const NEW = who(U.NEW);
await as(ADM, `select public.approve_account($1, 'A')`, [U.TC]);
await as(ADM, `select public.set_account_role($1, 'truong_chi', '{A}')`, [U.TC]);
await as(ADM, `select public.approve_account($1, 'A1')`, [U.MEM]);

const leHo = async (claims) => {
  const x = await one(claims, `select public.family_info() ->> 'le_ho_doi'`);
  return x.e ? x : { v: x.v === null || x.v === undefined ? null : Number(x.v) };
};
const upsert = (claims, n) =>
  as(claims, `insert into public.app_settings (id, le_ho_doi) values ('default', $1)
              on conflict (id) do update set le_ho_doi = excluded.le_ho_doi`, [n]);

let x = await sys(`select column_name, column_default from information_schema.columns
                    where table_schema = 'public' and table_name = 'app_settings' and column_name = 'le_ho_doi'`);
ok(x.rows.length === 1 && String(x.rows[0].column_default) === '0', 'có cột app_settings.le_ho_doi, mặc định 0');

x = await upsert(ADM, 0);
ok(!x.e, `Admin lưu cài đặt (chưa đặt lệ)${x.e ? ' — ' + x.e : ''}`);
ok((await leHo(MEM)).v === 0, 'chưa đặt: family_info trả 0');

x = await upsert(ADM, 5);
ok(!x.e, 'Admin đặt lệ 5 đời');
ok((await leHo(MEM)).v === 5, 'Thành viên đọc được lệ 5 đời qua family_info');
ok((await leHo(TC)).v === 5, 'trưởng chi đọc được lệ họ');
ok((await leHo(ADM)).v === 5, 'Admin đọc được lệ họ');
ok((await one(NEW, `select public.family_info()`)).v === null, 'người chưa duyệt không đọc được');
const anon = await one(null, `select public.family_info()`);
ok(anon.e !== undefined || anon.v === null, 'chưa đăng nhập không đọc được');

for (const bad of [1, 3, 21, 98, -1]) {
  x = await upsert(ADM, bad);
  ok(Boolean(x.e), `không nhận lệ ${bad} đời`);
}
ok((await leHo(MEM)).v === 5, 'giá trị sai không ghi đè');
for (const good of [4, 20, 99]) {
  x = await upsert(ADM, good);
  ok(!x.e, `nhận lệ ${good}`);
}
ok((await leHo(MEM)).v === 99, 'lệ cả họ (99)');

x = await as(MEM, `update public.app_settings set le_ho_doi = 4 where id = 'default'`);
const afterMem = await leHo(ADM);
ok(afterMem.v === 99, 'Thành viên không sửa được lệ họ');
x = await as(TC, `update public.app_settings set le_ho_doi = 4 where id = 'default'`);
ok((await leHo(ADM)).v === 99, 'trưởng chi không sửa được lệ họ');
x = await upsert(MEM, 4);
ok(Boolean(x.e) || (await leHo(ADM)).v === 99, 'Thành viên không thêm được dòng cài đặt');

await upsert(ADM, 7);
await db.exec(readSchema());
ok((await leHo(MEM)).v === 7, 'chạy lại schema.sql: lệ họ còn nguyên');
x = await one(ADM, `select public.schema_version()`);
ok(x.v >= 20261223, 'phiên bản database từ 20261223');

await finish();
