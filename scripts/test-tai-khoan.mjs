// Test tài khoản cá nhân, trưởng chi và phạm vi chi (supabase/schema.sql)
// trên Postgres cục bộ bằng PGlite — KHÔNG đụng Supabase thật: đóng vai
// từng loại người dùng để kiểm quyền.
// Chạy: node scripts/test-tai-khoan.mjs
import { createDb, readSchema } from './pg-harness.mjs';

const { db, sys, as, one, who, ok, finish } = await createDb();

const U = {
  ADM: '00000000-0000-0000-0000-00000000000a',
  TCA: '00000000-0000-0000-0000-00000000000b',
  MEM: '00000000-0000-0000-0000-00000000000c',
  PEND: '00000000-0000-0000-0000-00000000000d',
  OTH: '00000000-0000-0000-0000-00000000000e',
  NEW2: '00000000-0000-0000-0000-00000000000f',
};
// ---- 1. Chạy lại schema.sql nhiều lần không lỗi ----
try {
  await db.exec(readSchema());
  await db.exec(readSchema());
  ok(true, 'schema.sql chay lai nhieu lan khong loi');
} catch (e) {
  ok(false, `chay lai schema.sql loi: ${e.message}`);
  finish();
}
const src = (await sys(`select prosrc from pg_proc where oid = 'public.save_members(jsonb)'::regprocedure`)).rows[0].prosrc;
ok(src.includes("my_role() not in ('admin', 'truong_chi')") && !src.includes("current_role_name() <> 'admin'"),
  'save_members cho ca truong chi');

// ---- 2. Cây mẫu + người đăng nhập lần đầu ----
await sys(`
insert into public.members (id, ho_ten, vai_tro, gioi_tinh, doi, id_bo, id_chong, id_me) values
 ('T',    'CỤ TỔ',  'xuat_dinh', 'Nam', 1, '',   '',   ''),
 ('A',    'GỐC A',  'xuat_dinh', 'Nam', 2, 'T',  '',   ''),
 ('A_V',  'VỢ A',   'vo_dau',    'Nu',  2, '',   'A',  ''),
 ('A1',   'A1',     'xuat_dinh', 'Nam', 3, 'A',  '',   'A_V'),
 ('A1_V', 'VỢ A1',  'vo_dau',    'Nu',  3, '',   'A1', ''),
 ('A11',  'A11',    'xuat_dinh', 'Nam', 4, 'A1', '',   'A1_V'),
 ('A2',   'A2',     'con_gai',   'Nu',  3, 'A',  '',   'A_V'),
 ('B',    'GỐC B',  'xuat_dinh', 'Nam', 2, 'T',  '',   ''),
 ('B1',   'B1',     'xuat_dinh', 'Nam', 3, 'B',  '',   '')`);
await sys(`
insert into auth.users (id, email, raw_user_meta_data) values
 ('${U.ADM}',  'admin@ho.vn', '{"full_name":"Trưởng họ"}'),
 ('${U.TCA}',  'tca@ho.vn',   '{"full_name":"Trưởng chi A"}'),
 ('${U.MEM}',  'mem@ho.vn',   '{"name":"Cháu A11"}'),
 ('${U.PEND}', 'pend@ho.vn',  '{}'),
 ('${U.OTH}',  'oth@ho.vn',   '{"full_name":"Người chi B"}'),
 ('${U.NEW2}', 'new2@ho.vn',  '{"full_name":"Người mới 2"}')`);
const accs = (await sys(`select email, ho_ten, status, role from public.accounts order by email`)).rows;
ok(accs.length === 6 && accs.every((a) => a.status === 'cho_duyet' && a.role === 'member'),
  'dang nhap lan dau tao 6 tai khoan cho duyet');
ok(accs.find((a) => a.email === 'mem@ho.vn').ho_ten === 'Cháu A11', 'lay ten tu metadata Google');

// ---- 3. Người chờ duyệt không thấy gì ----
const PEND = who(U.PEND);
ok((await one(PEND, `select public.current_role_name()`)).v === '', 'cho duyet: vai tro rong');
let x = await as(PEND, `select count(*)::int as n from public.members`);
ok(!x.e && x.rows[0].n === 0, 'cho duyet: khong doc duoc members');
x = await one(PEND, `select public.my_account()`);
ok(x.v && x.v.status === 'cho_duyet' && x.v.effective_role === '', 'cho duyet: my_account tra trang thai');
x = await as(PEND, `select public.update_my_intro('Nguyễn Văn D', 'Con ông B1, đời 4', '0900000000')`);
ok(!x.e, 'cho duyet: tu dien loi gioi thieu ' + (x.e || ''));
x = await as(PEND, `select public.update_my_intro('   ', '', '')`);
ok(x.e && /Thieu ho ten/.test(x.e), 'loi gioi thieu thieu ten bi chan');
x = await as(PEND, `insert into public.pending_requests (req_id, ts, target_id) values ('RX', 1, 'A11')`);
ok(!!x.e, 'cho duyet: khong gui duoc de xuat');
x = await as(PEND, `select public.save_members('[]'::jsonb)`);
ok(x.e && /Chi Admin/.test(x.e), 'cho duyet: khong goi duoc save_members');
x = await as(PEND, `select count(*)::int as n from public.accounts`);
ok(!x.e && x.rows[0].n === 1, 'cho duyet: chi thay tai khoan cua minh');
x = await as(PEND, `select public.branch_member_ids('{A}')`);
ok(!x.e && x.rows.length === 0, 'cho duyet: khong do duoc cay qua branch_member_ids');

// ---- 4. Tạo Admin đầu tiên ----
x = await as(PEND, `select public.bootstrap_admin('pend@ho.vn')`);
ok(!!x.e, 'nguoi dung khong tu phong Admin duoc');
await sys(`select public.bootstrap_admin('admin@ho.vn')`);
const ADM = who(U.ADM);
ok((await one(ADM, `select public.my_role()`)).v === 'admin', 'bootstrap_admin tu SQL Editor');
x = await as(null, `select count(*) from public.accounts`);
ok(!!x.e, 'anon khong doc duoc accounts');

// ---- 5. Admin duyệt và phân trưởng chi ----
x = await as(ADM, `select public.approve_account($1, 'A')`, [U.TCA]);
ok(!x.e, 'admin duyet TCA gan voi A ' + (x.e || ''));
x = await as(ADM, `select public.set_account_role($1, 'truong_chi', '{}')`, [U.TCA]);
ok(x.e && /it nhat mot nguoi goc/.test(x.e), 'truong chi khong goc bi chan');
x = await as(ADM, `select public.set_account_role($1, 'truong_chi', '{ZZZ}')`, [U.TCA]);
ok(x.e && /Khong co nguoi ZZZ/.test(x.e), 'goc chi khong ton tai bi chan');
x = await as(ADM, `select public.set_account_role($1, 'truong_chi', '{A}')`, [U.TCA]);
ok(!x.e, 'admin dat TCA la truong chi A');
x = await as(ADM, `select public.approve_account($1, 'B1')`, [U.OTH]);
ok(!x.e, 'admin duyet OTH gan voi B1');
await sys(`insert into auth.users (id, email) values ('00000000-0000-0000-0000-000000000010', 'noname@ho.vn')`);
x = await as(ADM, `select public.approve_account('00000000-0000-0000-0000-000000000010', '')`);
ok(x.e && /chua co ho ten/.test(x.e), 'khong duyet tai khoan chua co ho ten (tranh lo email trong nhat ky)');

// Admin điền hộ họ tên rồi duyệt.
const NONAME = '00000000-0000-0000-0000-000000000010';
const noname = async () =>
  (await sys(`select ho_ten, status, member_id from public.accounts where user_id = '${NONAME}'`)).rows[0];
const withName = (actor, ten, mid, uid = NONAME) =>
  as(actor, `select public.approve_account_with_name($1, $2, $3)`, [uid, ten, mid]);
x = await withName(who(U.TCA), 'Ten Ho', 'A2');
ok(x.e && /Chi Admin dien ho ten/.test(x.e), 'truong chi khong dien ho ho ten');
x = await withName(who(NONAME), 'Tu Duyet', '');
ok(x.e && /Chi Admin dien ho ten/.test(x.e), 'nguoi cho duyet khong tu duyet qua duong dien ho');
x = await withName(null, 'An Danh', '');
ok(!!x.e, 'anon khong goi duoc approve_account_with_name');
x = await withName(ADM, '   ', '');
ok(x.e && /Thieu ho ten/.test(x.e), 'dien ho ten trong bi chan');
x = await withName(ADM, 'x'.repeat(121), '');
ok(x.e && /qua dai/.test(x.e), 'dien ho ten qua dai bi chan');
x = await withName(ADM, 'Nguyễn Văn E', 'ZZZ');
let nn = await noname();
ok(x.e && /Khong co nguoi ZZZ/.test(x.e) && nn.ho_ten === '' && nn.status === 'cho_duyet',
  'duyet loi thi khong luu ho ten');
x = await withName(ADM, 'Ten Khac', '', U.PEND);
ok(x.e && /da co ho ten/.test(x.e), 'khong ghi de ho ten nguoi do tu dien');
x = await withName(ADM, '  Nguyễn Văn E ', '');
nn = await noname();
ok(!x.e && nn.ho_ten === 'Nguyễn Văn E' && nn.status === 'hoat_dong' && nn.member_id === '',
  'admin dien ho ho ten va duyet ' + (x.e || ''));
x = await withName(ADM, 'Doi Ten', '');
ok(x.e && /da duoc xu ly/.test(x.e), 'da duyet roi thi khong doi ten qua duong nay');

// ---- 6. Trưởng chi A ----
const TCA = who(U.TCA);
ok((await one(TCA, `select public.my_role()`)).v === 'truong_chi', 'TCA: my_role = truong_chi');
ok((await one(TCA, `select public.current_role_name()`)).v === 'member', 'TCA: current_role_name = member (giu policy cu)');
x = await as(TCA, `select b as id from public.branch_member_ids('{A}') b order by 1`);
ok(JSON.stringify(x.rows.map((r) => r.id)) === JSON.stringify(['A', 'A1', 'A11', 'A1_V', 'A2', 'A_V']),
  'chi A = goc + con chau + vo: ' + JSON.stringify(x.rows && x.rows.map((r) => r.id)));
ok((await one(TCA, `select public.in_my_branch('B1')`)).v === false, 'B1 ngoai chi A');
x = await as(TCA, `select public.approve_account($1, 'A11')`, [U.MEM]);
ok(!x.e, 'TCA duyet MEM gan voi A11 ' + (x.e || ''));
x = await as(TCA, `select public.approve_account($1, 'B1')`, [U.PEND]);
ok(x.e && /Ngoai pham vi/.test(x.e), 'TCA duyet nguoi vao chi B bi chan');
x = await as(TCA, `select public.approve_account($1, 'A11')`, [U.NEW2]);
ok(x.e && /da gan voi tai khoan khac/.test(x.e), 'mot nguoi tren cay chi gan mot tai khoan');
x = await as(TCA, `select public.approve_account($1, 'A2')`, [U.OTH]);
ok(x.e && /Ngoai pham vi/.test(x.e), 'TCA khong keo tai khoan chi B sang chi A');
x = await as(TCA, `select public.set_account_role($1, 'admin', '{}')`, [U.MEM]);
ok(x.e && /Chi Admin/.test(x.e), 'TCA khong dat vai tro duoc');
x = await as(TCA, `select email from public.accounts order by email`);
const seen = x.rows.map((r) => r.email);
ok(seen.includes('tca@ho.vn') && seen.includes('mem@ho.vn') && seen.includes('pend@ho.vn')
  && !seen.includes('admin@ho.vn') && !seen.includes('oth@ho.vn'),
  'TCA thay: minh, nguoi trong chi, nguoi cho duyet; khong thay chi khac: ' + JSON.stringify(seen));

// save_members của trưởng chi: dòng đầy đủ lấy từ bảng + chỉnh vài trường.
// (Đọc dòng bằng quyền hệ thống: người dùng app không đọc thẳng được cột
// so_dien_thoai / dia_chi.)
const rowOf = async (id, patch) => {
  const { version, ...rest } = (await sys(
    `select to_jsonb(m) as j from public.members m where m.id = $1`, [id])).rows[0].j;
  return { ...rest, expected_version: version, ...patch };
};
const save = async (claims, ...rows) => one(
  claims, `select public.save_members($1::jsonb)`, [JSON.stringify(await Promise.all(rows))]);

x = await save(TCA, rowOf('A1', { ho_ten: 'A1 ĐÃ SỬA', last_changed_by: 'Tên tự gõ giả' }));
ok(x.v && x.v[0] && x.v[0].ok === true, 'TCA sua A1 trong chi ' + (x.e || JSON.stringify(x.v)));
let m = (await sys(`select ho_ten, last_changed_by from public.members where id = 'A1'`)).rows[0];
ok(m.ho_ten === 'A1 ĐÃ SỬA' && m.last_changed_by === 'Trưởng chi A', 'ten nguoi sua lay tu tai khoan: ' + m.last_changed_by);
const log = (await sys(`select changed_by, actor_user_id from public.member_changes where member_id = 'A1' and field = 'ho_ten'`)).rows;
ok(log.length === 1 && log[0].actor_user_id === U.TCA && log[0].changed_by === 'Trưởng chi A',
  'nhat ky ghi tai khoan that: ' + JSON.stringify(log));
x = await save(TCA, rowOf('B1', { ho_ten: 'B1 SỬA' }));
ok(x.e && /Ngoai pham vi/.test(x.e), 'TCA sua B1 ngoai chi bi chan');
x = await save(TCA, rowOf('A', { ghi_chu: 'Gốc chi A' }));
ok(x.v && x.v[0].ok === true, 'TCA sua thong tin nguoi goc A (id_bo tro ra ngoai, khong doi)');
x = await save(TCA, rowOf('A11', { id_bo: 'B1' }));
ok(x.e && /Ngoai pham vi/.test(x.e), 'TCA chuyen A11 sang lam con B1 bi chan');
// Đời 1 không cần id_bo nên quy tắc dữ liệu không chặn; cổng phạm vi phải chặn.
x = await save(TCA, rowOf('A', { id_bo: '', doi: 1 }));
ok(x.e && /tach nguoi khoi cay/.test(x.e), 'TCA tach goc A khoi cu To bi chan: ' + (x.e || JSON.stringify(x.v)));
x = await save(TCA, rowOf('A11', { id_me: '' }));
ok(x.v && x.v[0].ok === true, 'TCA bo trong me (chua ro) trong chi van duoc');
x = await one(TCA, `select public.save_members('[{"id":"A12","ho_ten":"A12","vai_tro":"xuat_dinh","gioi_tinh":"Nam","doi":4,"id_bo":"A1","id_me":"A1_V","xac_nhan":"chua"}]'::jsonb)`);
ok(x.v && x.v[0].ok === true, 'TCA them con cho A1 ' + (x.e || JSON.stringify(x.v)));
x = await one(TCA, `select public.save_members('[{"id":"B2","ho_ten":"B2","vai_tro":"xuat_dinh","gioi_tinh":"Nam","doi":3,"id_bo":"B","xac_nhan":"chua"}]'::jsonb)`);
ok(x.e && /Ngoai pham vi/.test(x.e), 'TCA them con cho B bi chan');
x = await as(TCA, `delete from public.members where id = 'A12'`);
ok((await sys(`select count(*)::int n from public.members where id = 'A12'`)).rows[0].n === 1, 'TCA khong xoa duoc nguoi');
x = await as(TCA, `update public.members set ho_ten = 'X' where id = 'A11' returning id`);
ok(x.e || x.rows.length === 0, 'TCA khong ghi thang bang members');

// ---- 7. Thành viên thường ----
const MEM = who(U.MEM);
ok((await one(MEM, `select public.current_role_name()`)).v === 'member', 'MEM: vai tro member');
x = await as(MEM, `select count(*)::int as n from public.members`);
ok(!x.e && x.rows[0].n > 0, 'MEM doc duoc ca cay');
x = await save(MEM, rowOf('A11', { nghe_nghiep: 'Kỹ sư' }));
ok(x.e && /Chi Admin/.test(x.e), 'MEM khong goi duoc save_members');
let ver = (await sys(`select version from public.members where id = 'A11'`)).rows[0].version;
x = await as(MEM, `select * from public.confirm_member('A11', 'da_xac_nhan', 'Thành viên xác nhận – Cháu', ${ver}, 'Tên tự gõ', '')`);
ok(!x.e, 'MEM bam "thong tin dung" van ap dung ngay ' + (x.e || ''));
m = (await sys(`select xac_nhan, xac_nhan_boi, last_changed_by from public.members where id = 'A11'`)).rows[0];
ok(m.xac_nhan === 'da_xac_nhan' && m.last_changed_by === 'Cháu A11'
  && m.xac_nhan_boi === 'Thành viên xác nhận – Cháu A11',
  'xac nhan ghi ten theo tai khoan, khong theo ten tu go: ' + m.xac_nhan_boi);
const verB1 = (await sys(`select version from public.members where id = 'B1'`)).rows[0].version;
x = await as(TCA, `select * from public.confirm_member('B1', 'da_xac_nhan', 'Thành viên xác nhận – TCA', ${verB1}, '', '')`);
ok(!x.e, 'truong chi xac nhan "thong tin dung" ca nguoi ngoai chi nhu Thanh vien ' + (x.e || ''));
x = await as(MEM, `select public.update_my_intro('Trưởng họ', 'Đã đổi giới thiệu', '0911')`);
const meAcc = (await sys(`select ho_ten, gioi_thieu from public.accounts where user_id = $1`, [U.MEM])).rows[0];
ok(!x.e && meAcc.ho_ten === 'Cháu A11' && meAcc.gioi_thieu === 'Đã đổi giới thiệu',
  'da duyet thi khong tu doi ho ten (chong mao danh): ' + JSON.stringify(meAcc));
ver = (await sys(`select version from public.members where id = 'A11'`)).rows[0].version;
x = await as(MEM, `select * from public.set_child_mother('A1_V', '[{"id":"A11","assign":true,"version":${ver}}]'::jsonb, 'Cháu', 'Thành viên xác nhận thông tin — test', 'b1')`);
ok(x.e && /chi gui de xuat/.test(x.e), 'MEM gan me cho con phai qua de xuat: ' + x.e);

// Đề xuất: người gửi lấy theo tài khoản, không giả mạo được.
x = await as(MEM, `insert into public.pending_requests (req_id, ts, target_id, base_version, type, note, by, changes, status, requested_by)
  values ('R1', 1, 'A11', 2, 'CAP_NHAT_MOI', 'n', 'Giả mạo', '{"nghe_nghiep":{"old":"","new":"Kỹ sư"}}', 'APPROVED', $1)`, [U.OTH]);
ok(!x.e, 'MEM gui de xuat R1 ' + (x.e || ''));
let r1 = (await sys(`select by, requested_by, status from public.pending_requests where req_id = 'R1'`)).rows[0];
ok(r1.by === 'Cháu A11' && r1.requested_by === U.MEM && r1.status === 'PENDING',
  'ep nguoi gui + trang thai cho: ' + JSON.stringify(r1));
const OTH = who(U.OTH);
x = await as(OTH, `insert into public.pending_requests (req_id, ts, target_id, type, note, by, changes)
  values ('R2', 2, 'B1', 'CAP_NHAT_MOI', 'n', 'x', '{"nghe_nghiep":{"old":"","new":"GV"}}')`);
ok(!x.e, 'OTH gui de xuat R2 cho B1');
x = await as(OTH, `insert into public.pending_requests (req_id, ts, target_id, type, note, by, changes)
  values ('R3', 3, 'A111', 'THEM_NGUOI', 'n', 'x', '{"_action":{"old":"","new":"CREATE_MEMBER"},"id_bo":{"old":"","new":"A11"},"doi":{"old":"","new":5}}')`);
ok(!x.e, 'OTH de xuat them con cho A11 (R3)');
x = await as(MEM, `select req_id from public.pending_requests order by req_id`);
ok(JSON.stringify(x.rows.map((r) => r.req_id)) === '["R1"]', 'MEM chi thay de xuat cua minh');

// ---- 8. Trưởng chi duyệt trong chi ----
x = await as(TCA, `select req_id from public.pending_requests order by req_id`);
ok(JSON.stringify(x.rows.map((r) => r.req_id)) === '["R1","R3"]',
  'TCA thay de xuat trong chi (ca nguoi moi): ' + JSON.stringify(x.rows && x.rows.map((r) => r.req_id)));
x = await as(TCA, `update public.pending_requests set status = 'APPROVED' where req_id = 'R1' returning req_id`);
ok(!x.e && x.rows.length === 1, 'TCA duyet R1');
r1 = (await sys(`select status, decided_by, decided_at from public.pending_requests where req_id = 'R1'`)).rows[0];
ok(r1.status === 'APPROVED' && r1.decided_by === U.TCA && r1.decided_at, 'ghi nguoi duyet va luc duyet');
x = await as(TCA, `update public.pending_requests set status = 'APPROVED' where req_id = 'R2' returning req_id`);
ok(!x.e && x.rows.length === 0, 'TCA khong duyet duoc de xuat chi B');
x = await as(TCA, `update public.pending_requests set changes = '{}'::jsonb, status = 'APPROVED' where req_id = 'R3'`);
ok(x.e && /chi doi trang thai/.test(x.e), 'TCA khong sua noi dung de xuat');
x = await as(TCA, `update public.pending_requests set status = 'REJECTED' where req_id = 'R1'`);
ok(x.e && /dang cho/.test(x.e), 'de xuat da duyet khong doi lai duoc');
x = await as(MEM, `update public.pending_requests set status = 'APPROVED' where req_id = 'R1' returning req_id`);
ok(x.e || x.rows.length === 0, 'MEM khong tu duyet duoc');

// ---- 9. Khóa tài khoản, giữ ít nhất một Admin ----
x = await as(TCA, `select public.set_account_status($1, 'khoa')`, [U.MEM]);
ok(!x.e, 'TCA khoa MEM trong chi');
ok((await one(MEM, `select public.current_role_name()`)).v === '', 'MEM bi khoa mat quyen');
x = await as(MEM, `select public.update_my_intro('Cháu', '', '')`);
ok(x.e && /khoa/.test(x.e), 'tai khoan khoa khong sua loi gioi thieu');
x = await as(TCA, `select public.set_account_status($1, 'hoat_dong')`, [U.MEM]);
ok(x.e && /Chi Admin mo khoa/.test(x.e), 'TCA khong mo khoa duoc (viec cua Admin)');
x = await as(TCA, `select public.approve_account($1, 'A11')`, [U.MEM]);
ok(x.e && /chi Admin mo lai/.test(x.e), 'TCA khong mo khoa bang cach duyet lai');
x = await as(ADM, `select public.set_account_status($1, 'hoat_dong')`, [U.MEM]);
ok(!x.e && (await one(MEM, `select public.my_role()`)).v === 'member', 'Admin mo khoa MEM');
x = await as(TCA, `select public.set_account_status($1, 'khoa')`, [U.OTH]);
ok(x.e && /Ngoai pham vi/.test(x.e), 'TCA khong khoa nguoi chi khac');
x = await as(ADM, `select public.set_account_role($1, 'member', '{}')`, [U.ADM]);
ok(x.e && /it nhat mot Admin/.test(x.e), 'khong ha vai tro Admin cuoi cung');
x = await as(ADM, `select public.set_account_status($1, 'khoa')`, [U.ADM]);
ok(x.e && /it nhat mot Admin/.test(x.e), 'khong khoa Admin cuoi cung');

// ---- 10. Admin và tài khoản cũ ----
x = await save(ADM, rowOf('B1', { nghe_nghiep: 'Nông dân' }));
ok(x.v && x.v[0].ok === true, 'Admin sua duoc moi chi');
x = await as(ADM, `delete from public.members where id = 'A12' returning id`);
ok(!x.e && x.rows.length === 1, 'Admin xoa duoc nguoi');
x = await as(ADM, `select req_id from public.pending_requests order by req_id`);
ok(x.rows.length === 3, 'Admin thay moi de xuat');
const legacy = { role: 'authenticated', app_metadata: { role: 'member' } };
ok((await one(legacy, `select public.current_role_name()`)).v === 'member', 'tai khoan dung chung kieu cu van chay');
x = await save(legacy, rowOf('A11', { nghe_nghiep: 'X' }));
ok(x.e && /Chi Admin/.test(x.e), 'tai khoan dung chung Thanh vien van khong luu duoc');

finish();
