// Test hai cột loai_con (con nuôi, thừa tự, con riêng) và id_bo_de (bố đẻ)
// trong supabase/schema.sql trên Postgres cục bộ (PGlite) — KHÔNG đụng
// Supabase thật:
//   - thành viên đọc được hai cột; save_members ghi được, có nhật ký sửa;
//   - kiểm R10 / R2 phía máy chủ (loại sai, bố đẻ không có, trùng bố nuôi…);
//   - app bản cũ (không gửi hai khóa) lưu người thì KHÔNG xóa loại con;
//   - không xóa được bố đẻ khi còn con trỏ tới;
//   - trưởng chi ghi được bố đẻ ở chi khác (chỉ là ghi chú quan hệ);
//   - database cũ chưa có cột: chạy lại schema.sql thì có cột, dữ liệu giữ nguyên.
// Chạy: node scripts/test-loai-con-db.mjs
import { createDb, readSchema } from './pg-harness.mjs';

const { db, sys, as, one, who, ok, finish } = await createDb();

const U = {
  ADM: '00000000-0000-0000-0000-0000000000c1',
  MEM: '00000000-0000-0000-0000-0000000000c2',
  TCB: '00000000-0000-0000-0000-0000000000c3',
};
// T có hai con trai A, B (hai chi). A có con A1; B có vợ BV, chưa có con trai.
await db.exec(`
insert into public.members (id, ho_ten, vai_tro, gioi_tinh, doi, id_bo, id_chong) values
 ('T',  'CỤ TỔ',      'xuat_dinh', 'Nam', 1, '',  ''),
 ('A',  'GỐC A',      'xuat_dinh', 'Nam', 2, 'T', ''),
 ('B',  'GỐC B',      'xuat_dinh', 'Nam', 2, 'T', ''),
 ('BV', 'VỢ B',       'vo_dau',    'Nu',  2, '',  'B'),
 ('A1', 'CON A',      'xuat_dinh', 'Nam', 3, 'A', '');
insert into auth.users (id, email, raw_user_meta_data) values
 ('${U.ADM}', 'admin@ho.vn', '{"full_name":"Trưởng họ"}'),
 ('${U.MEM}', 'mem@ho.vn',   '{"full_name":"Cháu A"}'),
 ('${U.TCB}', 'tcb@ho.vn',   '{"full_name":"Trưởng chi B"}');
select public.bootstrap_admin('admin@ho.vn');`);
const ADM = who(U.ADM);
const MEM = who(U.MEM);
const TCB = who(U.TCB);
await as(ADM, `select public.approve_account($1, 'A1')`, [U.MEM]);
await as(ADM, `select public.approve_account($1, 'B')`, [U.TCB]);
await as(ADM, `select public.set_account_role($1, 'truong_chi', '{B}')`, [U.TCB]);

const rowOf = async (id, patch = {}, drop = []) => {
  const { version, ...rest } = (await sys(
    `select to_jsonb(m) as j from public.members m where m.id = $1`, [id])).rows[0].j;
  const row = { ...rest, expected_version: version, ...patch };
  for (const k of drop) delete row[k];
  return row;
};
const save = async (claims, ...rows) =>
  one(claims, `select public.save_members($1::jsonb)`, [JSON.stringify(await Promise.all(rows))]);
const get = async (id) =>
  (await sys(`select loai_con, id_bo_de, id_bo from public.members where id = $1`, [id])).rows[0];
const moi = (id, more = {}) => Promise.resolve({
  id, ho_ten: `NGƯỜI ${id}`, vai_tro: 'xuat_dinh', gioi_tinh: 'Nam', doi: 3, id_bo: 'B', ...more,
});
const ruleOf = (x) => (x.v && x.v[0] && !x.v[0].ok ? `${x.v[0].rule}: ${x.v[0].message}` : '');

// 1. Cột có sẵn, mặc định rỗng, thành viên đọc được.
let g = await get('A1');
ok(g.loai_con === '' && g.id_bo_de === '', 'hai cột có sẵn, mặc định rỗng (con đẻ)');
let x = await as(MEM, `select id, loai_con, id_bo_de from public.members order by id`);
ok(!x.e && x.rows.length === 5, `thành viên đọc được loai_con, id_bo_de${x.e ? ' — ' + x.e : ''}`);

// 2. Thêm con thừa tự: con đẻ của A, nối dõi B.
x = await save(ADM, moi('X', { loai_con: 'thua_tu', id_bo_de: 'A', id_me: 'BV' }));
g = await get('X');
ok(!x.e && x.v[0].ok && g.loai_con === 'thua_tu' && g.id_bo_de === 'A' && g.id_bo === 'B',
  `Admin thêm con thừa tự (bố nuôi B, bố đẻ A)${x.e ? ' — ' + x.e : ruleOf(x)}`);

// 3. Đổi sang con nuôi: nhật ký sửa có dòng loai_con.
x = await save(ADM, rowOf('X', { loai_con: 'nuoi' }));
const log = (await sys(
  `select field, old_value, new_value from public.member_changes
    where member_id = 'X' and field in ('loai_con', 'id_bo_de') order by id`)).rows;
ok(!x.e && log.length === 1 && log[0].old_value === 'thua_tu' && log[0].new_value === 'nuoi',
  `nhật ký sửa ghi dòng Loại con${x.e ? ' — ' + x.e : ''}`);

// 4. App bản cũ không gửi hai khóa: giữ nguyên, ô khác vẫn lưu.
x = await save(ADM, rowOf('X', { nghe_nghiep: 'Thợ mộc' }, ['loai_con', 'id_bo_de']));
g = await get('X');
ok(!x.e && x.v[0].ok && g.loai_con === 'nuoi' && g.id_bo_de === 'A',
  'lưu từ app bản cũ (không có hai ô mới) không xóa loại con, bố đẻ');

// 5. Kiểm phía máy chủ.
const cases = [
  ['loại con lạ', { loai_con: 'xyz' }, 'R10'],
  ['bố đẻ khi là con đẻ', { id_bo_de: 'A' }, 'R10'],
  ['bố đẻ trùng bố nuôi', { loai_con: 'nuoi', id_bo_de: 'B' }, 'R10'],
  ['bố đẻ không có trên cây', { loai_con: 'nuoi', id_bo_de: 'KHONG_CO' }, 'R2'],
  ['bố đẻ là con dâu', { loai_con: 'nuoi', id_bo_de: 'BV' }, 'R2'],
  ['bố đẻ là chính mình', { loai_con: 'nuoi', id_bo_de: 'Y' }, 'R2'],
  ['con riêng ghi bố đẻ', { loai_con: 'rieng', id_bo_de: 'A' }, 'R10'],
];
for (const [ten, patch, rule] of cases) {
  x = await save(ADM, moi('Y', patch));
  ok(!x.e && x.v[0].ok === false && x.v[0].reason === 'data_rule' && x.v[0].rule === rule,
    `chặn ${ten} (${rule})${x.e ? ' — ' + x.e : ' — ' + (ruleOf(x) || 'không chặn')}`);
}
x = await save(ADM, Promise.resolve({ id: 'V2', ho_ten: 'VỢ HAI B', vai_tro: 'vo_dau', gioi_tinh: 'Nu', doi: 2, id_chong: 'B', loai_con: 'nuoi' }));
ok(!x.e && x.v[0].rule === 'R10', 'chặn vợ / con dâu ghi loại con');
x = await save(ADM, Promise.resolve({ id: 'Z', ho_ten: 'KHÔNG BỐ', vai_tro: 'xuat_dinh', gioi_tinh: 'Nam', doi: 1, loai_con: 'nuoi' }));
ok(!x.e && x.v[0].rule === 'R10', 'chặn con nuôi không nối bố nuôi');
x = await sys(`select count(*)::int as n from public.members where id in ('Y', 'V2', 'Z')`);
ok(x.rows[0].n === 0, 'dòng bị chặn không được ghi');

// Bố đẻ là người mới trong cùng đợt ghi (nhập CSV) vẫn được.
x = await save(ADM,
  Promise.resolve({ id: 'A2', ho_ten: 'CON A HAI', vai_tro: 'xuat_dinh', gioi_tinh: 'Nam', doi: 3, id_bo: 'A' }),
  moi('X2', { doi: 4, id_bo: 'A1', loai_con: 'thua_tu', id_bo_de: 'A2' }));
ok(!x.e && x.v.every((r) => r.ok), `bố đẻ có trong cùng đợt ghi${x.e ? ' — ' + x.e : ''}`);

// Ghi thẳng bảng (bỏ qua save_members) với loại lạ: ràng buộc chặn.
x = await as(ADM, `update public.members set loai_con = 'abc' where id = 'X'`);
ok(Boolean(x.e), 'ràng buộc bảng chặn loại con lạ khi ghi thẳng');

// 6. Không xóa được bố đẻ khi còn con trỏ tới.
x = await as(ADM, `delete from public.members where id = 'A2'`);
ok(Boolean(x.e) && /tro toi/i.test(x.e), `không xóa bố đẻ còn con trỏ tới${x.e ? '' : ' — xóa được!'}`);

// 7. Trưởng chi B ghi con nuôi trong chi mình, bố đẻ ở chi A.
x = await save(TCB, moi('X3', { loai_con: 'nuoi', id_bo_de: 'A1', doi: 3 }));
ok(!x.e && x.v[0].ok, `trưởng chi ghi con nuôi có bố đẻ ở chi khác${x.e ? ' — ' + x.e : ruleOf(x)}`);
// Nhưng không thêm được người vào chi A.
x = await save(TCB, moi('X4', { id_bo: 'A', loai_con: 'nuoi', id_bo_de: 'B' }));
ok(Boolean(x.e) && /pham vi chi/i.test(x.e), 'trưởng chi B vẫn không thêm người vào chi A');

// 8. Database cũ chưa có cột: chạy lại schema.sql thì có cột, dữ liệu giữ nguyên.
await db.exec(`drop index if exists public.members_id_bo_de_idx;
alter table public.members drop column loai_con; alter table public.members drop column id_bo_de;`);
await db.exec(readSchema());
g = await get('X');
ok(g && g.loai_con === '' && g.id_bo_de === '', 'chạy lại schema.sql trên database chưa có cột: cột được thêm');
ok((await sys(`select count(*)::int as n from public.members`)).rows[0].n === 9, 'chạy lại schema.sql: không mất người nào');
x = await save(ADM, rowOf('X', { loai_con: 'thua_tu', id_bo_de: 'A' }));
g = await get('X');
ok(!x.e && g.loai_con === 'thua_tu' && g.id_bo_de === 'A', 'sau khi nâng cấp vẫn ghi được loại con');

finish();
