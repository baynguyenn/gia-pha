// Test "Thắp hương tưởng niệm" (bảng memorial_incense, hàm memorial_incense,
// light_incense, clear_incense_message) trên Postgres cục bộ (PGlite) —
// KHÔNG đụng Supabase thật:
//   - mọi người đã duyệt xem số nén hương và lời tưởng nhớ; người chưa duyệt
//     không xem, không thắp; tài khoản dùng chung chỉ xem;
//   - chỉ thắp cho người đã mất; mỗi người một nén mỗi ngày (thắp lại thì sửa
//     lời), lời tối đa 200 ký tự, tối đa 100 nén mỗi ngày;
//   - xóa lời: người viết, Admin, trưởng chi của chi đó; trưởng chi chi khác
//     không xóa được; nén hương vẫn tính;
//   - không đọc thẳng bảng; chạy lại schema.sql không mất dữ liệu.
// Chạy: node scripts/run-tests.mjs thap-huong-db
import { createDb, readSchema } from './pg-harness.mjs';

const { db, sys, as, one, who, ok, finish } = await createDb();

const U = {
  ADM: '00000000-0000-0000-0000-0000000000e1',
  TCA: '00000000-0000-0000-0000-0000000000e2',
  TCB: '00000000-0000-0000-0000-0000000000e3',
  MEMA: '00000000-0000-0000-0000-0000000000e4',
  MEMB: '00000000-0000-0000-0000-0000000000e5',
  SH: '00000000-0000-0000-0000-0000000000e6',
  NEW: '00000000-0000-0000-0000-0000000000e7',
};
// T là Cụ Tổ; chi A, chi B. BX: ông trong chi B đã mất. B1 còn sống.
await db.exec(`
insert into public.members (id, ho_ten, vai_tro, gioi_tinh, doi, id_bo, trang_thai) values
 ('T',  'CỤ TỔ',  'xuat_dinh', 'Nam', 1, '',  'da_mat'),
 ('A',  'GỐC A',  'xuat_dinh', 'Nam', 2, 'T', 'da_mat'),
 ('A1', 'CHÁU A', 'xuat_dinh', 'Nam', 3, 'A', 'con_song'),
 ('B',  'GỐC B',  'xuat_dinh', 'Nam', 2, 'T', 'da_mat'),
 ('BX', 'ÔNG BX', 'xuat_dinh', 'Nam', 3, 'B', 'da_mat'),
 ('B1', 'CHÁU B', 'xuat_dinh', 'Nam', 3, 'B', 'con_song');
insert into auth.users (id, email, raw_user_meta_data) values
 ('${U.ADM}',  'admin@ho.vn', '{"full_name":"Trưởng họ"}'),
 ('${U.TCA}',  'tca@ho.vn',   '{"full_name":"Trưởng chi A"}'),
 ('${U.TCB}',  'tcb@ho.vn',   '{"full_name":"Trưởng chi B"}'),
 ('${U.MEMA}', 'mema@ho.vn',  '{"full_name":"Cháu chi A"}'),
 ('${U.MEMB}', 'memb@ho.vn',  '{"full_name":"Cháu chi B"}'),
 ('${U.SH}',   'chung@ho.vn', '{}'),
 ('${U.NEW}',  'moi@ho.vn',   '{"full_name":"Người mới"}');
select public.bootstrap_admin('admin@ho.vn');`);
const ADM = who(U.ADM);
const TCA = who(U.TCA);
const TCB = who(U.TCB);
const MEMA = who(U.MEMA);
const MEMB = who(U.MEMB);
const SH = who(U.SH);
const NEW = who(U.NEW);
await as(ADM, `select public.approve_account($1, 'A')`, [U.TCA]);
await as(ADM, `select public.set_account_role($1, 'truong_chi', '{A}')`, [U.TCA]);
await as(ADM, `select public.approve_account($1, 'B')`, [U.TCB]);
await as(ADM, `select public.set_account_role($1, 'truong_chi', '{B}')`, [U.TCB]);
await as(ADM, `select public.approve_account($1, 'A1')`, [U.MEMA]);
await as(ADM, `select public.approve_account($1, 'B1')`, [U.MEMB]);
await as(ADM, `select public.set_account_shared($1, true)`, [U.SH]);

const xem = (claims, id) => one(claims, `select public.memorial_incense($1)`, [id]);
const thap = (claims, id, loi = '') => one(claims, `select public.light_incense($1, $2)`, [id, loi]);
const xoaLoi = (claims, id) => one(claims, `select public.clear_incense_message($1::uuid)`, [id]);
const dem = async (where = 'true') =>
  (await sys(`select count(*)::int as n from public.memorial_incense where ${where}`)).rows[0].n;

// 1. Xem khi chưa ai thắp.
let x = await xem(MEMA, 'BX');
ok(!x.e && x.v.tong === 0 && x.v.hom_nay === 0 && x.v.da_thap === false && x.v.loi.length === 0,
  `Thành viên xem được, chưa có nén nào${x.e ? ' — ' + x.e : ''}`);
x = await xem(NEW, 'BX');
ok(!x.e && x.v === null, 'người chưa duyệt không xem được');

// 2. Thắp hương, thắp lại trong ngày.
x = await thap(MEMA, 'BX', '  Con cháu   nhớ ơn ông  ');
ok(!x.e && x.v.tong === 1 && x.v.hom_nay === 1 && x.v.da_thap === true && x.v.loi_cua_toi === 'Con cháu nhớ ơn ông',
  `Thành viên thắp một nén, lời được gọn khoảng trắng${x.e ? ' — ' + x.e : ''}`);
ok(x.v?.loi.length === 1 && x.v.loi[0].boi === 'Cháu chi A' && x.v.loi[0].xoa_duoc === true,
  'lời tưởng nhớ ghi tên người thắp, người viết xóa được');
x = await thap(MEMA, 'BX', 'Sửa lời');
ok(!x.e && x.v.tong === 1 && x.v.loi_cua_toi === 'Sửa lời', 'thắp lại trong ngày: không thêm nén, sửa lời');
x = await thap(MEMA, 'BX', '');
ok(!x.e && x.v.tong === 1 && x.v.loi_cua_toi === 'Sửa lời', 'thắp lại không lời: giữ lời cũ');
x = await thap(ADM, 'BX');
ok(!x.e && x.v.tong === 2 && x.v.hom_nay === 2 && x.v.loi.length === 1, 'Admin thắp không lời: thêm nén, không thêm lời');
x = await xem(MEMB, 'BX');
ok(!x.e && x.v.tong === 2 && x.v.da_thap === false && x.v.loi[0].xoa_duoc === false,
  'người khác thấy số nén và lời, không xóa được lời người khác');

// 3. Ngày hôm qua tính vào tổng, không vào hôm nay; hôm nay thắp tiếp được.
await sys(`insert into public.memorial_incense (member_id, ngay, loi, boi, boi_uid, luc)
           values ('BX', public.incense_today() - 1, 'Hôm qua', 'Cháu chi B', '${U.MEMB}', now() - interval '1 day')`);
x = await thap(MEMB, 'BX', 'Hôm nay');
ok(!x.e && x.v.tong === 4 && x.v.hom_nay === 3 && x.v.loi.some((l) => l.loi === 'Hôm nay'),
  `nén hôm qua tính vào tổng; hôm nay thắp tiếp được${x.e ? ' — ' + x.e : ''}`);

// 4. Chặn.
x = await thap(MEMA, 'B1');
ok(Boolean(x.e) && /da khuat/.test(x.e), 'không thắp cho người còn sống');
x = await thap(MEMA, 'KHONG');
ok(Boolean(x.e), 'không thắp cho người không có trên cây');
x = await thap(MEMA, 'T', 'a'.repeat(201));
ok(Boolean(x.e) && /200/.test(x.e), 'lời dài quá 200 ký tự bị chặn');
x = await thap(MEMA, 'T', 'a'.repeat(200));
ok(!x.e && x.v.tong === 1, 'lời đúng 200 ký tự được');
x = await thap(SH, 'T');
ok(Boolean(x.e) && /dung chung/.test(x.e), 'tài khoản dùng chung không thắp hương');
x = await xem(SH, 'T');
ok(!x.e && x.v.tong === 1 && x.v.loi.every((l) => !l.xoa_duoc), 'tài khoản dùng chung vẫn xem được');
x = await thap(NEW, 'T');
ok(Boolean(x.e), 'người chưa duyệt không thắp hương');
x = await as(MEMA, `select * from public.memorial_incense`);
ok(Boolean(x.e), 'không đọc thẳng bảng (chỉ qua hàm)');
x = await as(ADM, `insert into public.memorial_incense (member_id, ngay, boi_uid) values ('T', current_date, '${U.ADM}')`);
ok(Boolean(x.e), 'không ghi thẳng bảng');

// 5. Xóa lời.
const idLoi = async (boi) =>
  (await sys(`select id from public.memorial_incense where member_id = 'BX' and boi_uid = $1`, [boi])).rows
    .map((r) => r.id);
const [loiA] = await idLoi(U.MEMA);
x = await xoaLoi(TCA, loiA);
ok(Boolean(x.e), 'trưởng chi A không xóa lời ở người chi B');
x = await xem(TCB, 'BX');
ok(!x.e && x.v.loi.every((l) => l.xoa_duoc), 'trưởng chi B thấy nút xóa mọi lời ở người trong chi');
x = await xoaLoi(TCB, loiA);
ok(!x.e && x.v.tong === 4 && !x.v.loi.some((l) => l.id === loiA), 'trưởng chi B xóa được lời; nén hương vẫn tính');
const [loiB] = (await idLoi(U.MEMB));
x = await xoaLoi(MEMA, loiB);
ok(Boolean(x.e), 'Thành viên không xóa lời người khác');
x = await xoaLoi(SH, loiB);
ok(Boolean(x.e), 'tài khoản dùng chung không xóa lời');
const loiMemb = (await sys(`select id from public.memorial_incense where boi_uid = $1 and ngay = public.incense_today()`, [U.MEMB])).rows[0].id;
x = await xoaLoi(MEMB, loiMemb);
ok(!x.e && x.v.loi.every((l) => l.id !== loiMemb), 'người viết tự xóa lời của mình');
const [loiT] = await (async () => (await sys(`select id from public.memorial_incense where member_id = 'T'`)).rows.map((r) => r.id))();
x = await xoaLoi(ADM, loiT);
ok(!x.e && x.v.loi.length === 0 && x.v.tong === 1, 'Admin xóa được lời');

// 6. Tối đa 100 nén mỗi ngày mỗi người.
await sys(`insert into public.memorial_incense (member_id, ngay, boi_uid)
           select 'Z' || g, public.incense_today(), '${U.MEMA}' from generate_series(1, 99) g`);
x = await thap(MEMA, 'A');
ok(Boolean(x.e) && /100/.test(x.e), 'nén thứ 101 trong ngày bị chặn');
x = await thap(MEMA, 'BX', 'Lời mới');
ok(!x.e && x.v.loi_cua_toi === 'Lời mới', 'đã đủ 100 nén vẫn sửa lời nén đã thắp');

// 7. Chạy lại schema.sql: giữ dữ liệu.
const truoc = await dem();
await db.exec(readSchema());
ok((await dem()) === truoc, 'chạy lại schema.sql không mất nén hương nào');
x = await xem(MEMB, 'BX');
ok(!x.e && x.v.tong === 4, 'sau khi chạy lại vẫn xem được');

finish();
