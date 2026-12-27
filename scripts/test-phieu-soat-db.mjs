// Test Phiếu soát (clan_questions, clan_answers) trên Postgres cục bộ (PGlite),
// KHÔNG đụng Supabase thật: quyền đặt câu hỏi, góp ý, chốt, xóa; tên người góp
// ý; nhập lại tệp không trùng câu, không mất góp ý; chạy lại schema không mất.
// Chạy: node scripts/run-tests.mjs phieu-soat
import { createDb, readSchema } from './pg-harness.mjs';

const { db, sys, as, one, who, ok, finish } = await createDb();
const id = (n) => `00000000-0000-0000-0000-0000000000b${n}`;
await db.exec(`
insert into public.members (id, ho_ten, vai_tro, gioi_tinh, doi, id_bo, trang_thai) values
 ('T', 'CỤ TỔ', 'xuat_dinh', 'Nam', 1, '', 'da_mat'),
 ('A', 'GỐC A', 'xuat_dinh', 'Nam', 2, 'T', 'da_mat'),
 ('B', 'GỐC B', 'xuat_dinh', 'Nam', 2, 'T', 'da_mat');
insert into auth.users (id, email, raw_user_meta_data) values
 ('${id(1)}', 'admin@ho.vn', '{"full_name":"Trưởng họ"}'),
 ('${id(2)}', 'a@ho.vn', '{"full_name":"Cháu A"}'),
 ('${id(3)}', 'b@ho.vn', '{"full_name":"Cháu B"}'),
 ('${id(4)}', 'chung@ho.vn', '{}'),
 ('${id(5)}', 'moi@ho.vn', '{"full_name":"Chưa duyệt"}');
select public.bootstrap_admin('admin@ho.vn');`);
const [ADM, MA, MB, SH, NEW] = [1, 2, 3, 4, 5].map((n) => who(id(n)));
await as(ADM, `select public.approve_account($1, 'A')`, [id(2)]);
await as(ADM, `select public.approve_account($1, 'B')`, [id(3)]);
await as(ADM, `select public.set_account_shared($1, true)`, [id(4)]);

const luu = (c, rows) => one(c, `select public.save_clan_questions($1::jsonb)`, [JSON.stringify(rows)]);
const gui = (c, q, nd, ten = '', nguon = '') => one(c, `select public.add_clan_answer($1, $2, $3, $4)`, [q, nd, nguon, ten]);
const doc = async (c, bang) => {
  const x = await as(c, `select * from public.${bang}`);
  return x.e ? null : x.rows;
};

// 1. Đặt câu hỏi
const Q1 = { ma: 'q1', nhom: 'Cả họ', cau_hoi: 'Giỗ cụ A ngày nào?', goi_y: ['2/5', ' ', '19/5'], member_ids: ['A', 'A'], thu_tu: 1 };
const Q2 = { ma: 'q2', cau_hoi: 'Tên vợ cụ B?', thu_tu: 2 };
let x = await luu(ADM, [Q1, Q2]);
ok(x.v === 2, `Admin lưu 2 câu${x.e ? ` — ${x.e}` : ''}`);
for (const [c, ten] of [[MA, 'Thành viên'], [SH, 'tài khoản dùng chung'], [NEW, 'người chưa duyệt']]) {
  ok(!!(await luu(c, [Q1])).e, `${ten} không đặt câu hỏi được`);
}
ok(!!(await luu(ADM, [{ ma: 'x', cau_hoi: '' }])).e, 'câu hỏi trống bị chặn');
ok(!!(await luu(ADM, [{ ma: 'x', cau_hoi: 'Ai?', member_ids: ['KHONG'] }])).e, 'người không có trên cây bị chặn');
ok(!!(await luu(ADM, { ma: 'x' })).e, 'không phải mảng thì bị chặn');
let qs = await doc(MA, 'clan_questions');
const q1 = qs.find((q) => q.ma === 'q1');
const q2 = qs.find((q) => q.ma === 'q2');
ok(q1.goi_y.length === 2 && q1.member_ids.length === 1, 'bỏ gợi ý trống, bỏ mã người lặp');
ok((await doc(SH, 'clan_questions')).length === 2, 'tài khoản dùng chung đọc được câu hỏi');
ok((await doc(NEW, 'clan_questions')).length === 0, 'người chưa duyệt không đọc được');
ok((await doc({ role: 'anon' }, 'clan_questions') ?? []).length === 0, 'chưa đăng nhập không đọc được');

// 2. Góp ý
x = await gui(MA, q1.id, '  Theo tôi là 19/5 ', 'Tên giả', 'bia mộ');
const gA = x.v;
ok(gA?.ten === 'Cháu A' && gA?.noi_dung === 'Theo tôi là 19/5' && gA?.nguon === 'bia mộ', 'tài khoản riêng: ghi tên theo tài khoản, bỏ tên gõ tay');
ok(!!(await gui(SH, q1.id, '2/5')).e, 'tài khoản dùng chung phải gõ tên');
x = await gui(SH, q1.id, '2/5', ' Bác   Bảy ');
const gS = x.v;
ok(gS?.ten === 'Bác Bảy' && gS?.dung_chung === true, 'tài khoản dùng chung góp ý kèm tên');
ok(!!(await gui(MA, q1.id, '   ')).e, 'góp ý trống bị chặn');
ok(!!(await gui(NEW, q1.id, 'abc', 'Ai đó')).e, 'người chưa duyệt không góp ý được');
ok(!!(await gui(MA, id(9), 'abc')).e, 'câu hỏi không có thật bị chặn');
ok((await doc(MB, 'clan_answers')).length === 2, 'mọi người đọc được góp ý của nhau');
ok(!!(await as(MA, `insert into public.clan_answers (question_id, noi_dung, ten, boi_uid) values ($1, 'x', 'Giả', $2)`, [q1.id, id(3)])).e,
  'không ghi thẳng vào bảng để giả tên người khác');

// 3. Xóa góp ý
const xoa = (c, g) => as(c, `select public.delete_clan_answer($1)`, [g]);
ok(!!(await xoa(MB, gA.id)).e, 'không xóa góp ý của người khác');
ok(!!(await xoa(SH, gS.id)).e, 'tài khoản dùng chung không xóa góp ý');
x = await gui(MB, q2.id, 'Không rõ');
ok(!(await xoa(MB, x.v.id)).e, 'người gửi xóa góp ý của mình');

// 4. Nhập lại tệp: cập nhật câu, giữ góp ý và kết luận
const chot = (c, q, v, kl) => as(c, `select public.close_clan_question($1, $2, $3)`, [q, v, kl]);
ok(!!(await chot(MA, q1.id, true, 'x')).e, 'Thành viên không chốt được');
ok(!!(await chot(ADM, q1.id, true, ' ')).e, 'chốt phải có kết luận');
ok(!(await chot(ADM, q1.id, true, 'Giỗ 19/5')).e, 'Admin chốt kèm kết luận');
ok(!!(await gui(MA, q1.id, 'thêm')).e, 'câu đã chốt không nhận góp ý');
await luu(ADM, [{ ...Q1, cau_hoi: 'Giỗ cụ A là ngày nào?' }]);
qs = await doc(MA, 'clan_questions');
let q = qs.find((r) => r.ma === 'q1');
ok(qs.length === 2 && q.id === q1.id && q.cau_hoi === 'Giỗ cụ A là ngày nào?' && q.ket_luan === 'Giỗ 19/5' && q.trang_thai === 'da_chot',
  'nhập lại: sửa đúng câu cũ, giữ kết luận');
ok((await doc(MA, 'clan_answers')).length === 2, 'nhập lại không mất góp ý');
await chot(ADM, q1.id, false, '');
ok(!(await gui(MA, q1.id, 'hỏi lại')).e, 'mở lại thì góp ý tiếp được');

// 5. Xóa người, xóa câu hỏi, chạy lại schema
await sys(`delete from public.members where id = 'A'`);
q = (await doc(ADM, 'clan_questions')).find((r) => r.ma === 'q1');
ok(q.member_ids.length === 0, 'xóa người khỏi cây thì bỏ gắn ở câu hỏi');
await db.exec(readSchema());
ok((await doc(MA, 'clan_questions')).length === 2 && (await doc(MA, 'clan_answers')).length === 3, 'chạy lại schema.sql không mất dữ liệu');
const xoaCau = (c) => as(c, `select public.delete_clan_question($1)`, [q1.id]);
ok(!!(await xoaCau(MA)).e, 'Thành viên không xóa câu hỏi');
ok(!(await xoaCau(ADM)).e && (await doc(ADM, 'clan_answers')).length === 0, 'Admin xóa câu hỏi kèm góp ý');

finish();
