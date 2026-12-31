// Test sổ thắp hương (bảng gift_lists + 3 hàm) trên Postgres cục bộ (PGlite),
// KHÔNG đụng Supabase thật: ai đọc, chỉ Admin ghi, kiểm dữ liệu, chặn sửa đè,
// giữ thứ tự, chạy lại schema.sql không mất. Tên trong test là tên bịa.
// Chạy: node scripts/test-danh-sach-huong-db.mjs
import { createDb, readSchema } from './pg-harness.mjs';

const { db, as, one, who, ok, finish } = await createDb();
const ID = (n) => `00000000-0000-0000-0000-0000000000e${n}`;
await db.exec(`
insert into public.members (id, ho_ten, vai_tro, gioi_tinh, doi, id_bo, trang_thai) values
 ('T', 'CỤ TỔ', 'xuat_dinh', 'Nam', 1, '', 'da_mat'),
 ('A', 'GỐC A', 'xuat_dinh', 'Nam', 2, 'T', 'con_song'),
 ('B', 'GỐC B', 'xuat_dinh', 'Nam', 2, 'T', 'con_song');
insert into auth.users (id, email, raw_user_meta_data) values
 ('${ID(1)}', 'admin@ho.vn', '{"full_name":"Trưởng họ"}'),
 ('${ID(2)}', 'tc@ho.vn', '{"full_name":"Trưởng chi"}'),
 ('${ID(3)}', 'mem@ho.vn', '{"full_name":"Thành viên"}'),
 ('${ID(4)}', 'moi@ho.vn', '{"full_name":"Chưa duyệt"}');
select public.bootstrap_admin('admin@ho.vn');`);
const [ADM, TC, MEM, NEW] = [1, 2, 3, 4].map((n) => who(ID(n)));
await as(ADM, `select public.approve_account($1, 'A')`, [ID(2)]);
await as(ADM, `select public.set_account_role($1, 'truong_chi', '{A}')`, [ID(2)]);
await as(ADM, `select public.approve_account($1, 'B')`, [ID(3)]);

const luu = (ai, dong, { id = null, pb = 0, ten = 'Khánh thành' } = {}) =>
  one(ai, `select public.save_gift_list($1, $2, $3, '2026-12-20', '', $4::jsonb)`, [id, pb, ten, JSON.stringify(dong)]);
const doc = (ai) => one(ai, `select public.gift_lists()`);
const DONG = [{ ten: ' Nguyễn Văn Thử ', so_tien: 500000 }, { ten: 'Anh Mẫu', hien_vat: '1 lẵng hoa', la: 'bỏ' }];

let x = await doc(MEM);
ok(!x.e && Array.isArray(x.v) && x.v.length === 0, 'chưa có danh sách: trả mảng rỗng');
for (const [ten, ai] of [['trưởng chi', TC], ['thành viên', MEM], ['chưa duyệt', NEW], ['chưa đăng nhập', null]]) {
  ok(Boolean((await luu(ai, DONG)).e), `${ten} không lưu được`);
}
x = await luu(ADM, DONG);
const g = x.v?.[0];
ok(!x.e && g?.dong.length === 2 && g.luu_boi === 'Trưởng họ', `Admin lưu được ${x.e ?? ''}`);
ok(g.dong[0].ten === 'Nguyễn Văn Thử' && g.dong[0].so_tien === 500000 && g.dong[1].ten === 'Anh Mẫu', 'giữ thứ tự, cắt khoảng trắng');
ok(g.dong[1].so_tien === 0 && !('la' in g.dong[1]), 'thiếu tiền thành 0, bỏ khóa lạ');
ok(g.ngay === '2026-12-20', 'ngày giữ dạng YYYY-MM-DD');

for (const ai of [TC, MEM]) ok((await doc(ai)).v?.length === 1, 'người đã duyệt đọc được');
x = await doc(NEW);
ok(!x.e && x.v === null, 'chưa duyệt không đọc được');
x = await doc(null);
ok(Boolean(x.e) || x.v === null, 'chưa đăng nhập không đọc được');
ok(Boolean((await as(ADM, `select * from public.gift_lists`)).e), 'không đọc thẳng bảng');
ok(Boolean((await as(ADM, `insert into public.gift_lists (tieu_de) values ('x')`)).e), 'không ghi thẳng bảng');

for (const [ten, dong] of [
  ['thiếu tên', [{ ten: ' ' }]],
  ['tiền âm', [{ ten: 'A', so_tien: -1 }]],
  ['tiền lẻ', [{ ten: 'A', so_tien: 1.5 }]],
  ['tên quá dài', [{ ten: 'a'.repeat(201) }]],
  ['không phải đối tượng', ['A']],
  ['không phải mảng', { ten: 'A' }],
  ['quá 2000 dòng', Array.from({ length: 2001 }, () => ({ ten: 'A' }))],
]) ok(Boolean((await luu(ADM, dong)).e), `từ chối: ${ten}`);
ok(Boolean((await luu(ADM, DONG, { ten: ' ' })).e), 'từ chối: thiếu tên danh sách');

x = await luu(ADM, [{ ten: 'Mới' }], { id: g.id, pb: g.phien_ban });
ok(!x.e && x.v.length === 1 && x.v[0].phien_ban === 2 && x.v[0].dong.length === 1, 'sửa danh sách, tăng phiên bản');
x = await luu(ADM, DONG, { id: g.id, pb: g.phien_ban });
ok(/nguoi khac sua/.test(x.e ?? ''), 'sửa từ bản cũ bị từ chối');
ok((await doc(MEM)).v[0].dong[0].ten === 'Mới', 'bản đang có không bị đè');

await db.exec(readSchema());
ok((await doc(MEM)).v?.[0]?.phien_ban === 2, 'chạy lại schema.sql: danh sách còn nguyên');

ok(Boolean((await one(MEM, `select public.delete_gift_list($1)`, [g.id])).e), 'thành viên không xóa được');
x = await one(ADM, `select public.delete_gift_list($1)`, [g.id]);
ok(!x.e && x.v.length === 0, 'Admin xóa được');

await finish();
