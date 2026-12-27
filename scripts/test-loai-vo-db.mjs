// Test cột loai_vo (vợ kế, vợ lẽ) trong supabase/schema.sql trên Postgres
// cục bộ (PGlite) — KHÔNG đụng Supabase thật:
//   - thành viên đọc được cột; save_members ghi được, có nhật ký sửa;
//   - R10 phía máy chủ: loại lạ, ghi cho người không phải vợ / con dâu;
//   - app bản cũ (không gửi khóa loai_vo) lưu bà vợ thì KHÔNG xóa loại vợ;
//   - trưởng chi ghi được cho vợ trong chi mình;
//   - database cũ chưa có cột: chạy lại schema.sql thì có cột, dữ liệu giữ nguyên.
// Chạy: node scripts/test-loai-vo-db.mjs
import { createDb, readSchema } from './pg-harness.mjs';

const { db, sys, as, one, who, ok, finish } = await createDb();

const U = {
  ADM: '00000000-0000-0000-0000-0000000000d1',
  MEM: '00000000-0000-0000-0000-0000000000d2',
  TCB: '00000000-0000-0000-0000-0000000000d3',
};
// B có ba bà: BV1 (vợ cả), BV2, BV3.
await db.exec(`
insert into public.members (id, ho_ten, vai_tro, gioi_tinh, doi, id_bo, id_chong, thu_tu) values
 ('T',   'CỤ TỔ',    'xuat_dinh', 'Nam', 1, '',  '',  1),
 ('B',   'GỐC B',    'xuat_dinh', 'Nam', 2, 'T', '',  1),
 ('BV1', 'BÀ CẢ',    'vo_dau',    'Nu',  2, '',  'B', 1),
 ('BV2', 'BÀ HAI',   'vo_dau',    'Nu',  2, '',  'B', 2),
 ('BV3', 'BÀ BA',    'vo_dau',    'Nu',  2, '',  'B', 3);
insert into auth.users (id, email, raw_user_meta_data) values
 ('${U.ADM}', 'admin@ho.vn', '{"full_name":"Trưởng họ"}'),
 ('${U.MEM}', 'mem@ho.vn',   '{"full_name":"Cháu"}'),
 ('${U.TCB}', 'tcb@ho.vn',   '{"full_name":"Trưởng chi B"}');
select public.bootstrap_admin('admin@ho.vn');`);
const ADM = who(U.ADM);
const MEM = who(U.MEM);
const TCB = who(U.TCB);
await as(ADM, `select public.approve_account($1, 'BV1')`, [U.MEM]);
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
const loaiVo = async (id) =>
  (await sys(`select loai_vo from public.members where id = $1`, [id])).rows[0]?.loai_vo;
const ruleOf = (x) => (x.v && x.v[0] && !x.v[0].ok ? `${x.v[0].rule}: ${x.v[0].message}` : '');

// 1. Cột có sẵn, mặc định rỗng, thành viên đọc được.
ok((await loaiVo('BV2')) === '', 'cột loai_vo có sẵn, mặc định rỗng');
let x = await as(MEM, `select id, loai_vo from public.members order by id`);
ok(!x.e && x.rows.length === 5, `thành viên đọc được loai_vo${x.e ? ' — ' + x.e : ''}`);

// 2. Admin ghi bà hai là vợ lẽ, bà ba là vợ kế; nhật ký có dòng loai_vo.
x = await save(ADM, rowOf('BV2', { loai_vo: 'le' }), rowOf('BV3', { loai_vo: 'ke' }));
ok(!x.e && x.v.every((r) => r.ok) && (await loaiVo('BV2')) === 'le' && (await loaiVo('BV3')) === 'ke',
  `Admin ghi vợ lẽ, vợ kế${x.e ? ' — ' + x.e : ruleOf(x)}`);
const log = (await sys(
  `select old_value, new_value from public.member_changes where member_id = 'BV2' and field = 'loai_vo'`)).rows;
ok(log.length === 1 && log[0].old_value === '' && log[0].new_value === 'le', 'nhật ký sửa ghi dòng loại vợ');

// 3. App bản cũ không gửi khóa loai_vo: giữ nguyên.
x = await save(ADM, rowOf('BV2', { nam_sinh: '1840' }, ['loai_vo']));
ok(!x.e && x.v[0].ok && (await loaiVo('BV2')) === 'le', 'lưu từ app bản cũ không xóa loại vợ');

// 4. R10 phía máy chủ.
x = await save(ADM, rowOf('BV1', { loai_vo: 'xyz' }));
ok(!x.e && x.v[0].ok === false && x.v[0].rule === 'R10', `chặn loại vợ lạ${ruleOf(x) ? '' : ' — không chặn'}`);
x = await save(ADM, rowOf('B', { loai_vo: 'ke' }));
ok(!x.e && x.v[0].ok === false && x.v[0].rule === 'R10', 'chặn ghi vợ kế cho suất đinh');
ok((await loaiVo('B')) === '', 'dòng bị chặn không được ghi');
x = await as(ADM, `update public.members set loai_vo = 'abc' where id = 'BV1'`);
ok(Boolean(x.e), 'ràng buộc bảng chặn loại vợ lạ khi ghi thẳng');

// 5. Trưởng chi B ghi cho bà vợ trong chi mình.
x = await save(TCB, rowOf('BV3', { loai_vo: '' }));
ok(!x.e && x.v[0].ok && (await loaiVo('BV3')) === '', `trưởng chi sửa loại vợ trong chi${x.e ? ' — ' + x.e : ruleOf(x)}`);

// 6. Database cũ chưa có cột: chạy lại schema.sql thì có cột, dữ liệu giữ nguyên.
await db.exec(`alter table public.members drop column loai_vo;`);
await db.exec(readSchema());
ok((await loaiVo('BV2')) === '', 'chạy lại schema.sql trên database chưa có cột: cột được thêm');
ok((await sys(`select count(*)::int as n from public.members`)).rows[0].n === 5, 'chạy lại schema.sql: không mất người nào');
x = await save(ADM, rowOf('BV2', { loai_vo: 'le' }));
ok(!x.e && (await loaiVo('BV2')) === 'le', 'sau khi nâng cấp vẫn ghi được loại vợ');

finish();
