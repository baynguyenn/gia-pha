// Test các lớp bảo vệ trong supabase/schema.sql trên Postgres cục bộ
// (PGlite) — KHÔNG đụng Supabase thật:
//   - SĐT / địa chỉ chỉ đọc qua member_contacts() theo vai trò;
//   - tài khoản dùng chung: chỉ xem cây và gửi đề xuất;
//   - approve_request: duyệt đề xuất trong một giao dịch;
//   - không xóa người còn người khác trỏ tới; bỏ qua quy tắc chỉ Admin;
//   - ảnh đại diện chỉ nhận file đã tải lên kho; tên họ cho mọi vai trò.
// Chạy: node scripts/test-quyen-rieng-tu.mjs
import { createDb, readSchema } from './pg-harness.mjs';

const { db, sys, as, one, who, ok, finish } = await createDb();

const U = {
  ADM: '00000000-0000-0000-0000-0000000000a1',
  TCA: '00000000-0000-0000-0000-0000000000a2',
  MEM: '00000000-0000-0000-0000-0000000000a3',
  OTH: '00000000-0000-0000-0000-0000000000a4',
  SH: '00000000-0000-0000-0000-0000000000a5',
  PEND: '00000000-0000-0000-0000-0000000000a6',
  FREE: '00000000-0000-0000-0000-0000000000a7',
};
await db.exec(`
insert into public.members (id, ho_ten, vai_tro, gioi_tinh, doi, id_bo, id_chong, id_me, so_dien_thoai, dia_chi) values
 ('T',   'CỤ TỔ', 'xuat_dinh', 'Nam', 1, '',  '',  '',    '',     ''),
 ('A',   'GỐC A', 'xuat_dinh', 'Nam', 2, 'T', '',  '',    '',     ''),
 ('A_V', 'VỢ A',  'vo_dau',    'Nữ',  2, '',  'A', '',    '',     ''),
 ('A1',  'A1',    'xuat_dinh', 'Nam', 3, 'A', '',  'A_V', '0901', ''),
 ('B',   'GỐC B', 'xuat_dinh', 'Nam', 2, 'T', '',  '',    '',     ''),
 ('B1',  'B1',    'xuat_dinh', 'Nam', 3, 'B', '',  '',    '0902', 'Hà Nội');
insert into auth.users (id, email, raw_user_meta_data) values
 ('${U.ADM}',  'admin@ho.vn', '{"full_name":"Trưởng họ"}'),
 ('${U.TCA}',  'tca@ho.vn',   '{"full_name":"Trưởng chi A"}'),
 ('${U.MEM}',  'mem@ho.vn',   '{"full_name":"Cháu A1"}'),
 ('${U.OTH}',  'oth@ho.vn',   '{"full_name":"Cháu B1"}'),
 ('${U.SH}',   'chung@ho.vn', '{}'),
 ('${U.PEND}', 'pend@ho.vn',  '{"full_name":"Người chờ"}'),
 ('${U.FREE}', 'free@ho.vn',  '{"full_name":"Người chưa gắn"}');
select public.bootstrap_admin('admin@ho.vn');`);
const ADM = who(U.ADM);
const TCA = who(U.TCA);
const MEM = who(U.MEM);
const OTH = who(U.OTH);
const SH = who(U.SH);
const PEND = who(U.PEND);
for (const [uid, mid] of [[U.TCA, 'A'], [U.MEM, 'A1'], [U.OTH, 'B1'], [U.FREE, '']]) {
  await as(ADM, `select public.approve_account($1, $2)`, [uid, mid]);
}
await as(ADM, `select public.set_account_role($1, 'truong_chi', '{A}')`, [U.TCA]);

// Dòng đầy đủ của một người (đọc bằng quyền hệ thống) + chỉnh vài ô.
const rowOf = async (id, patch = {}, drop = []) => {
  const { version, ...rest } = (await sys(
    `select to_jsonb(m) as j from public.members m where m.id = $1`, [id])).rows[0].j;
  const row = { ...rest, expected_version: version, ...patch };
  for (const k of drop) delete row[k];
  return row;
};
const save = async (claims, ...rows) => one(
  claims, `select public.save_members($1::jsonb)`, [JSON.stringify(await Promise.all(rows))]);
const member = async (id) => (await sys(`select * from public.members where id = $1`, [id])).rows[0];
let x;

// ---- 1. SĐT / địa chỉ ----
x = await as(MEM, `select so_dien_thoai from public.members`);
ok(x.e && /permission denied/.test(x.e), 'Thanh vien khong doc thang duoc cot so_dien_thoai');
x = await as(MEM, `select * from public.members`);
ok(x.e && /permission denied/.test(x.e), 'select * bi chan (app phai liet ke cot)');
x = await as(MEM, `select id, ho_ten, ghi_chu, version from public.members order by id`);
ok(!x.e && x.rows.length === 6, 'Thanh vien doc duoc cac cot cong khai cua ca cay');
x = await as(ADM, `select dia_chi from public.members`);
ok(x.e && /permission denied/.test(x.e), 'ca Admin cung doc qua member_contacts (mot duong duy nhat)');
const contacts = async (claims, ids) => (await one(
  claims, ids ? `select public.member_contacts($1)` : `select public.member_contacts()`, ids ? [ids] : undefined));
x = await contacts(ADM);
ok(x.v && x.v.A1?.[0] === '0901' && x.v.B1?.[1] === 'Hà Nội' && Object.keys(x.v).length === 2,
  'Admin thay SDT/dia chi moi nguoi: ' + JSON.stringify(x.v || x.e));
x = await contacts(TCA);
ok(x.v && x.v.A1 && !x.v.B1, 'truong chi chi thay trong chi: ' + JSON.stringify(x.v || x.e));
x = await contacts(TCA, ['B1']);
ok(x.v && Object.keys(x.v).length === 0, 'truong chi hoi dich danh nguoi ngoai chi van khong thay');
x = await contacts(MEM);
ok(x.v && x.v.A1 && Object.keys(x.v).length === 1, 'Thanh vien chi thay cua chinh minh');
x = await contacts(OTH);
ok(x.v && x.v.B1 && !x.v.A1, 'Thanh vien khac thay cua minh, khong thay nguoi khac');
x = await contacts(PEND);
ok(x.v && Object.keys(x.v).length === 0, 'nguoi cho duyet khong thay gi');
x = await as(null, `select public.member_contacts()`);
ok(!!x.e, 'nguoi chua dang nhap khong goi duoc member_contacts');
ok((await one(MEM, `select public.can_see_contact('B1')`)).v === false
  && (await one(MEM, `select public.can_see_contact('A1')`)).v === true, 'can_see_contact khop');

// Cập nhật không gửi SĐT/địa chỉ thì giữ nguyên; gửi '' thì xóa.
x = await save(TCA, rowOf('A1', { nghe_nghiep: 'Kỹ sư' }, ['so_dien_thoai', 'dia_chi']));
ok(x.v?.[0]?.ok === true && (await member('A1')).so_dien_thoai === '0901',
  'sua khong gui SDT -> SDT giu nguyen ' + (x.e || ''));
x = await save(ADM, rowOf('B1', { so_dien_thoai: '0999' }));
ok(x.v?.[0]?.ok === true && (await member('B1')).so_dien_thoai === '0999', 'Admin doi SDT B1');
x = await save(TCA, { id: 'A1b', ho_ten: 'A1B', vai_tro: 'con_gai', gioi_tinh: 'Nữ', doi: 4, id_bo: 'A1' });
ok(x.v?.[0]?.ok === true && (await member('A1b')).xac_nhan === 'chua',
  'them nguoi khong gui xac_nhan van duoc (mac dinh chua): ' + (x.e || JSON.stringify(x.v)));

// Nhật ký sửa SĐT chỉ người được xem liên hệ mới đọc được.
const logOf = async (claims) => (await as(claims,
  `select count(*)::int as n from public.member_changes where member_id = 'B1' and field = 'so_dien_thoai'`)).rows[0].n;
ok((await logOf(ADM)) === 1 && (await logOf(OTH)) === 1, 'Admin va chinh chu doc duoc nhat ky SDT');
ok((await logOf(MEM)) === 0 && (await logOf(TCA)) === 0, 'nguoi khac khong doc duoc nhat ky SDT');
x = await as(MEM, `select count(*)::int as n from public.member_changes where member_id = 'A1' and field = 'nghe_nghiep'`);
ok(x.rows[0].n === 1, 'nhat ky cac o khac van doc duoc');

// ---- 2. Tài khoản dùng chung ----
ok((await one(null, `select public.shared_login_email()`)).v === '', 'chua co tai khoan dung chung -> email rong');
x = await as(TCA, `select public.set_account_shared($1, true)`, [U.SH]);
ok(x.e && /Chi Admin/.test(x.e), 'truong chi khong dat duoc tai khoan dung chung');
x = await as(ADM, `select public.set_account_shared($1, true)`, [U.ADM]);
ok(x.e && /chinh tai khoan cua minh/.test(x.e), 'Admin khong tu bien minh thanh tai khoan dung chung');
x = await as(ADM, `select public.set_account_shared($1, true)`, [U.SH]);
ok(!x.e, 'Admin bat tai khoan dung chung ' + (x.e || ''));
let acc = (await sys(`select * from public.accounts where user_id = $1`, [U.SH])).rows[0];
ok(acc.dung_chung && acc.status === 'hoat_dong' && acc.role === 'member' && acc.member_id === ''
  && acc.ho_ten === 'Tài khoản dùng chung', 'tai khoan dung chung: Thanh vien, khong gan ai, hoat dong');
ok((await one(null, `select public.shared_login_email()`)).v === 'chung@ho.vn',
  'man dang nhap (chua dang nhap) lay duoc email dung chung');
x = await as(ADM, `select public.set_account_shared($1, true)`, [U.FREE]);
ok(x.e && /Da co tai khoan dung chung khac/.test(x.e), 'chi mot tai khoan dung chung');
x = await as(ADM, `select public.approve_account($1, 'A1b')`, [U.SH]);
ok(x.e && /dung chung/.test(x.e), 'khong gan tai khoan dung chung voi nguoi tren cay');
x = await as(ADM, `select public.set_account_role($1, 'truong_chi', '{A}')`, [U.SH]);
ok(x.e && /dung chung/.test(x.e), 'tai khoan dung chung khong len truong chi');
x = await as(TCA, `select count(*)::int as n from public.accounts where dung_chung`);
ok(x.rows[0].n === 0, 'truong chi khong thay tai khoan dung chung');

ok((await one(SH, `select public.current_role_name()`)).v === 'member', 'dung chung: vai tro Thanh vien');
x = await as(SH, `select count(*)::int as n from public.members`);
ok(!x.e && x.rows[0].n === 7, 'dung chung: xem duoc ca cay');
x = await contacts(SH);
ok(x.v && Object.keys(x.v).length === 0, 'dung chung: khong xem duoc SDT/dia chi cua ai');
x = await as(SH, `insert into public.pending_requests (req_id, ts, target_id, type, note, by, changes)
  values ('S1', 100, 'A1', 'CAP_NHAT_MOI', 'Bổ sung nghề', '  Nguyễn   Văn Tèo ', '{"nghe_nghiep":{"old":"Kỹ sư","new":"Bác sĩ"}}')`);
ok(!x.e, 'dung chung: gui duoc de xuat ' + (x.e || ''));
let req = (await sys(`select by, requested_by, status from public.pending_requests where req_id = 'S1'`)).rows[0];
ok(req.by === 'Nguyễn Văn Tèo (tài khoản dùng chung)' && req.requested_by === U.SH && req.status === 'PENDING',
  'de xuat giu ten nguoi gui tu khai + danh dau nguon: ' + JSON.stringify(req));
x = await as(SH, `insert into public.pending_requests (req_id, ts, target_id, type, note, by, changes)
  values ('S2', 101, 'A1', 'CAP_NHAT_MOI', '', '   ', '{}')`);
ok(x.e && /Thieu ho ten/.test(x.e), 'dung chung: khong khai ho ten thi khong gui duoc');
x = await as(SH, `select count(*)::int as n from public.pending_requests`);
ok(!x.e && x.rows[0].n === 0, 'dung chung: khong doc lai duoc de xuat (ke ca cua nguoi khac gui chung tai khoan)');
x = await as(SH, `update public.pending_requests set status = 'APPROVED' where req_id = 'S1' returning req_id`);
ok(x.e || x.rows.length === 0, 'dung chung: khong tu duyet duoc');
const verA1 = (await member('A1')).version;
x = await as(SH, `select * from public.confirm_member('A1', 'da_xac_nhan', 'Thành viên xác nhận – X', ${verA1}, 'X', '')`);
ok(x.e && /dung chung/.test(x.e), 'dung chung: khong bam xac nhan duoc');
x = await as(SH, `insert into public.member_confirmations (member_id, by_name, verdict) values ('A1', 'X', 'dung')`);
ok(!!x.e, 'dung chung: khong ghi luot xac nhan');
// Lượt xác nhận: máy chủ đặt người ghi, giờ ghi; giới hạn độ dài, người phải có trên cây.
x = await as(MEM, `insert into public.member_confirmations (member_id, by_name, relation, verdict, note, created_at)
  values ('A1', '  Bác   Hai ', 'Chú', 'dung', '', '2000-01-01') returning by_name, created_by, created_at`);
ok(!x.e && x.rows[0].by_name === 'Bác Hai' && x.rows[0].created_by === U.MEM
  && new Date(x.rows[0].created_at).getFullYear() > 2020, 'luot xac nhan: may chu dat nguoi ghi, gio ghi ' + (x.e || JSON.stringify(x.rows)));
x = await as(MEM, `insert into public.member_confirmations (member_id, by_name, verdict) values ('KHONG_CO', 'X', 'dung')`);
ok(x.e && /Khong co nguoi nay/.test(x.e), 'luot xac nhan: nguoi khong co tren cay bi chan');
x = await as(MEM, `insert into public.member_confirmations (member_id, by_name, verdict, note) values ('A1', 'X', 'dung', repeat('x', 1001))`);
ok(x.e && /qua dai/.test(x.e), 'luot xac nhan: ghi chu qua dai bi chan');
x = await as(MEM, `insert into public.member_confirmations (member_id, by_name, verdict) values ('A1', '   ', 'dung')`);
ok(x.e && /Thieu ten/.test(x.e), 'luot xac nhan: thieu ten bi chan');
x = await as(MEM, `insert into public.member_confirmations (member_id, by_name, verdict)
  select 'A1', 'Người ' || g, 'dung' from generate_series(1, 200) g`);
ok(x.e && /qua nhieu luot/.test(x.e), 'luot xac nhan: moi tai khoan toi da 200 luot / ngay ' + (x.e || 'lot'));
await sys(`delete from public.member_confirmations`);
x = await save(SH, rowOf('A1', { ho_ten: 'PHÁ' }));
ok(x.e && /Chi Admin/.test(x.e), 'dung chung: khong goi duoc save_members');
x = await as(SH, `update public.members set ho_ten = 'PHÁ' where id = 'A1' returning id`);
ok(x.e || x.rows.length === 0, 'dung chung: khong ghi thang bang members');
x = await as(SH, `select * from public.set_child_mother('A_V', '[{"id":"A1","assign":false,"version":${verA1}}]'::jsonb, 'X', 'n', 'b')`);
ok(x.e && /dung chung/.test(x.e), 'dung chung: khong gan/go me duoc');
x = await as(SH, `select public.update_my_intro('Tên khác', '', '')`);
ok(x.e && /dung chung/.test(x.e), 'dung chung: khong sua thong tin tai khoan');
x = await as(SH, `insert into storage.objects (bucket_id, name) values ('gia-pha-media', 'avatars/A1/a.jpg')`);
ok(!!x.e, 'dung chung: khong tai anh len kho');
x = await as(SH, `select public.set_member_avatar('A1', 'avatars/A1/a.jpg', 'X')`);
ok(x.e && /dung chung/.test(x.e), 'dung chung: khong doi anh dai dien');
x = await as(TCA, `select public.set_account_status($1, 'khoa')`, [U.SH]);
ok(x.e && /Ngoai pham vi/.test(x.e), 'truong chi khong khoa duoc tai khoan dung chung');

// Chặn nhồi hàng chờ: tối đa 300 đề xuất đang chờ từ tài khoản dùng chung.
x = await as(SH, `insert into public.pending_requests (req_id, ts, target_id, type, note, by, changes)
  select 'SX' || g, 200 + g, 'B1', 'CAP_NHAT_MOI', '', 'Người thử', '{}'::jsonb from generate_series(1, 299) g`);
ok(!x.e, 'dung chung: gui du 300 de xuat cho ' + (x.e || ''));
x = await as(SH, `insert into public.pending_requests (req_id, ts, target_id, type, note, by, changes)
  values ('SFULL', 999, 'B1', 'CAP_NHAT_MOI', '', 'Người thử', '{}')`);
ok(x.e && /da day/.test(x.e), 'dung chung: de xuat thu 301 bi chan');
await sys(`delete from public.pending_requests where req_id like 'SX%'`);
x = await as(MEM, `insert into public.pending_requests (req_id, ts, target_id, type, note, by, changes)
  values ('BIG', 1, 'A1', 'CAP_NHAT_MOI', repeat('x', 2001), '', '{}')`);
ok(x.e && /qua dai/.test(x.e), 'de xuat qua dai bi chan');

// Thành viên thường cũng tối đa 300 đề xuất đang chờ; ts do máy gửi đặt bị thay.
x = await as(OTH, `insert into public.pending_requests (req_id, ts, target_id, type, changes)
  select 'NHOI' || g, -g, 'A1', 'CAP_NHAT_MOI', '{}'::jsonb from generate_series(1, 301) g`);
ok(x.e && /Hang cho de xuat da day/.test(x.e), 'thanh vien thuong: toi da 300 de xuat dang cho ' + (x.e || 'lot'));
x = await as(OTH, `insert into public.pending_requests (req_id, ts, target_id, type, changes) values ('AM', -1, 'A_V', 'CAP_NHAT_MOI', '{}')`);
ok(!x.e && (await sys(`select ts from public.pending_requests where req_id = 'AM'`)).rows[0].ts > 1e12,
  'ts am do may gui dat bi thay bang gio may chu ' + (x.e || ''));
await sys(`delete from public.pending_requests where req_id = 'AM'`);

// Tắt: khóa hẳn, mất quyền ngay; bật lại thì dùng tiếp.
x = await as(ADM, `select public.set_account_shared($1, false)`, [U.TCA]);
acc = (await sys(`select status from public.accounts where user_id = $1`, [U.TCA])).rows[0];
ok(x.e && /khong phai tai khoan dung chung/.test(x.e) && acc.status === 'hoat_dong',
  'tat dung chung voi tai khoan thuong: bao loi, khong khoa nham ' + (x.e || acc.status));
x = await as(ADM, `select public.set_account_shared($1, false)`, [U.SH]);
acc = (await sys(`select dung_chung, status from public.accounts where user_id = $1`, [U.SH])).rows[0];
ok(!x.e && !acc.dung_chung && acc.status === 'khoa', 'tat tai khoan dung chung -> khoa');
ok((await one(SH, `select public.current_role_name()`)).v === ''
  && (await one(null, `select public.shared_login_email()`)).v === '', 'tat xong: mat quyen, man dang nhap an nut');
await sys(`select public.set_account_shared($1, true)`, [U.SH]);
ok((await one(SH, `select public.is_shared_account()`)).v === true,
  'bat lai tu khoa service (ham /api/shared-account) duoc');

// ---- 3. approve_request ----
const approve = async (claims, reqId, rows) => one(
  claims, `select public.approve_request($1, $2::jsonb)`, [reqId, JSON.stringify(await Promise.all(rows))]);
x = await approve(MEM, 'S1', [rowOf('A1', { nghe_nghiep: 'Bác sĩ' })]);
ok(x.e && /Khong co quyen/.test(x.e), 'Thanh vien khong duyet duoc');
x = await approve(ADM, 'S1', [rowOf('A1', { nghe_nghiep: 'Bác sĩ', last_request_id: 'S1', last_change_source: 'member_request' })]);
req = (await sys(`select status, decided_by from public.pending_requests where req_id = 'S1'`)).rows[0];
ok(x.v?.ok === true && req.status === 'APPROVED' && req.decided_by === U.ADM
  && (await member('A1')).nghe_nghiep === 'Bác sĩ', 'Admin duyet: ghi du lieu + doi trang thai cung luc ' + (x.e || JSON.stringify(x.v)));
x = await approve(ADM, 'S1', [rowOf('A1', { nghe_nghiep: 'Lần hai' })]);
ok(x.v?.ok === false && x.v.reason === 'already_decided' && (await member('A1')).nghe_nghiep === 'Bác sĩ',
  'duyet lan hai (may khac da duyet) khong ghi de: ' + JSON.stringify(x.v || x.e));

await as(MEM, `insert into public.pending_requests (req_id, ts, target_id, type, note, by, changes) values
  ('R11', 11, 'A1', 'CAP_NHAT_MOI', '', '', '{"hoc_vi":{"old":"","new":"Thạc sĩ"}}'),
  ('R12', 12, 'A1', 'CAP_NHAT_MOI', '', '', '{"hoc_ham":{"old":"","new":"PGS"}}')`);
await as(OTH, `insert into public.pending_requests (req_id, ts, target_id, type, note, by, changes) values
  ('R13', 13, 'B1', 'CAP_NHAT_MOI', '', '', '{"hoc_vi":{"old":"","new":"Cử nhân"}}')`);
// ts do máy chủ đặt (máy gửi ghi 11, 12): vẫn tăng theo thứ tự gửi, kể cả gửi một lệnh.
x = await sys(`select req_id, ts from public.pending_requests where req_id in ('R11', 'R12') order by req_id`);
ok(x.rows[0].ts > 1e12 && x.rows[1].ts > x.rows[0].ts, 'ts de xuat theo gio may chu, tang dan: ' + JSON.stringify(x.rows));
x = await approve(ADM, 'R12', [rowOf('A1', { hoc_ham: 'PGS' })]);
ok(x.v?.ok === false && x.v.reason === 'earlier_pending', 'con de xuat gui truoc cho cung nguoi -> chua duyet cai sau');
// Một dòng lệch version: không dòng nào được ghi, đề xuất vẫn chờ.
x = await approve(ADM, 'R11', [rowOf('A1', { hoc_vi: 'Thạc sĩ' }), rowOf('B1', { hoc_vi: 'X', expected_version: 99 })]);
req = (await sys(`select status from public.pending_requests where req_id = 'R11'`)).rows[0];
ok(x.v?.ok === false && x.v.reason === 'rows_failed' && x.v.results?.[1]?.reason === 'version_conflict'
  && (await member('A1')).hoc_vi === '' && req.status === 'PENDING',
  'mot dong hong -> khong ghi dong nao, de xuat van cho: ' + JSON.stringify(x.v || x.e));
x = await approve(TCA, 'R11', [rowOf('A1', { hoc_vi: 'Thạc sĩ' })]);
ok(x.v?.ok === true && (await member('A1')).hoc_vi === 'Thạc sĩ', 'truong chi duyet de xuat trong chi');
x = await approve(TCA, 'R13', [rowOf('B1', { hoc_vi: 'Cử nhân' })]);
ok(x.e && /Ngoai pham vi/.test(x.e), 'truong chi khong duyet de xuat chi khac');
x = await approve(TCA, 'R12', [rowOf('A1', { hoc_ham: 'PGS' }), rowOf('B1', { hoc_vi: 'Chen ngang' })]);
req = (await sys(`select status from public.pending_requests where req_id = 'R12'`)).rows[0];
ok(x.e && /Ngoai pham vi/.test(x.e) && req.status === 'PENDING' && (await member('B1')).hoc_vi === '',
  'truong chi muon de xuat trong chi de ghi nguoi ngoai chi -> bi chan, khong ghi gi');
// Đề xuất thêm người: mã dự kiến đã bị người khác dùng thì app cấp mã mới khi duyệt.
await as(MEM, `insert into public.pending_requests (req_id, ts, target_id, type, note, by, changes) values
  ('R14', 14, 'A1b', 'THEM_NGUOI', '', '', '{"_action":{"old":"","new":"CREATE_MEMBER"},"id_bo":{"old":"","new":"A1"}}')`);
x = await approve(ADM, 'R14', [{ id: 'A1b', ho_ten: 'TRÙNG MÃ', vai_tro: 'xuat_dinh', gioi_tinh: 'Nam', doi: 4, id_bo: 'A1', expected_version: null }]);
ok(x.v?.ok === false && x.v.results?.[0]?.reason === 'exists' && (await member('A1b')).ho_ten === 'A1B',
  'them nguoi trung ma khong ghi de nguoi dang co');
x = await approve(ADM, 'R14', [{ id: 'A1c', ho_ten: 'NGƯỜI MỚI', vai_tro: 'xuat_dinh', gioi_tinh: 'Nam', doi: 4, id_bo: 'A1', expected_version: null }]);
ok(x.v?.ok === true && (await member('A1c')).ho_ten === 'NGƯỜI MỚI', 'them nguoi voi ma moi khi duyet');
// Đề xuất thêm người chỉ mang mã tạm: không khóa thứ tự lẫn nhau và không
// khóa đề xuất sửa của người đang có trùng mã đó.
await as(MEM, `insert into public.pending_requests (req_id, ts, target_id, type, note, by, changes) values
  ('R15', 15, 'A1', 'THEM_NGUOI', '', '', '{"_action":{"old":"","new":"CREATE_MEMBER"},"id_bo":{"old":"","new":"A1"}}'),
  ('R16', 16, 'A1', 'THEM_NGUOI', '', '', '{"_action":{"old":"","new":"CREATE_MEMBER"},"id_bo":{"old":"","new":"A1"}}'),
  ('R17', 17, 'A1', 'CAP_NHAT_MOI', '', '', '{"noi_cong_tac":{"old":"","new":"Hà Nội"}}')`);
x = await approve(ADM, 'R16', [{ id: 'A1e', ho_ten: 'THÊM SAU DUYỆT TRƯỚC', vai_tro: 'xuat_dinh', gioi_tinh: 'Nam', doi: 4, id_bo: 'A1', expected_version: null }]);
ok(x.v?.ok === true && (await member('A1e')), 'de xuat them nguoi gui sau duyet truoc duoc (trung ma tam): ' + JSON.stringify(x.v || x.e));
x = await approve(ADM, 'R17', [rowOf('A1', { noi_cong_tac: 'Hà Nội' })]);
ok(x.v?.ok === false && x.v.reason === 'earlier_pending', 'de xuat sua van phai cho de xuat sua gui truoc (R12)');
x = await approve(ADM, 'R12', [rowOf('A1', { hoc_ham: 'PGS' })]);
ok(x.v?.ok === true, 'duyet de xuat sua gui truoc: ' + JSON.stringify(x.v || x.e));
x = await approve(ADM, 'R17', [rowOf('A1', { noi_cong_tac: 'Hà Nội' })]);
ok(x.v?.ok === true && (await member('A1')).noi_cong_tac === 'Hà Nội',
  'de xuat them nguoi dang cho (R15) khong khoa de xuat sua cua nguoi trung ma: ' + JSON.stringify(x.v || x.e));
await sys(`delete from public.members where id = 'A1e'`);
await sys(`delete from public.pending_requests where req_id in ('R15', 'R16', 'R17')`);
// CROSS-01: đề xuất soạn tay nhắm người khác target_id bị chặn ngay khi gửi;
// dòng ghi phải khớp đề xuất, thêm người không bao giờ thành ghi đè.
x = await as(MEM, `insert into public.pending_requests (req_id, ts, target_id, type, note, by, changes) values
  ('X1', 30, 'D9_999', 'THEM_NGUOI', '', '', '{"_action":{"old":"","new":"CREATE_MEMBER"},"id":{"old":"","new":"T"},"ho_ten":{"old":"","new":"NGƯỜI KHÁC"}}')`);
ok(x.e && /khong khop/.test(x.e), 'de xuat co changes.id khac target_id bi chan khi gui: ' + (x.e || ''));
x = await as(MEM, `insert into public.pending_requests (req_id, ts, target_id, type, note, by, changes) values
  ('X2', 31, 'A1', 'CAP_NHAT_MOI', '', '', '{"_action":{"old":"","new":"XOA"}}')`);
ok(x.e && /khong hop le/.test(x.e), 'loai de xuat la bi chan: ' + (x.e || ''));
x = await as(MEM, `insert into public.pending_requests (req_id, ts, target_id, type, note, by, changes) values
  ('X3', 32, 'A1x', 'THEM_NGUOI', '', '', '{"_action":{"old":"","new":"CREATE_MEMBER"},"id":{"old":"","new":"A1x"},"id_bo":{"old":"","new":"A1"}}')`);
ok(!x.e, 'de xuat them nguoi binh thuong (changes.id = target_id) van gui duoc ' + (x.e || ''));
const verT = (await member('T')).version;
x = await approve(ADM, 'X3', [rowOf('T', { ho_ten: 'NGƯỜI KHÁC' })]);
ok(x.e && /dung mot nguoi moi/.test(x.e) && (await member('T')).ho_ten === 'CỤ TỔ' && (await member('T')).version === verT,
  'duyet de xuat them nguoi khong duoc UPDATE nguoi dang co: ' + (x.e || JSON.stringify(x.v)));
x = await approve(ADM, 'X3', [
  { id: 'A1x', ho_ten: 'CON MỚI', vai_tro: 'xuat_dinh', gioi_tinh: 'Nam', doi: 4, id_bo: 'A1', expected_version: null },
  { id: 'A1y', ho_ten: 'KÈM THEO', vai_tro: 'xuat_dinh', gioi_tinh: 'Nam', doi: 4, id_bo: 'A1', expected_version: null }]);
ok(x.e && /dung mot nguoi moi/.test(x.e), 'duyet de xuat them nguoi chi duoc mot dong');
x = await approve(ADM, 'X3', [{ id: 'A1x', ho_ten: 'CON MỚI', vai_tro: 'xuat_dinh', gioi_tinh: 'Nam', doi: 4, id_bo: 'A1', expected_version: null }]);
ok(x.v?.ok === true && (await member('A1x')).ho_ten === 'CON MỚI', 'duyet them nguoi dung cach van duoc ' + (x.e || JSON.stringify(x.v)));
await as(MEM, `insert into public.pending_requests (req_id, ts, target_id, type, note, by, changes) values
  ('X4', 33, 'A1', 'CAP_NHAT_MOI', '', '', '{"nghe_nghiep":{"old":"Bác sĩ","new":"Kỹ sư"}}')`);
x = await approve(ADM, 'X4', [rowOf('T', { nghe_nghiep: 'Kỹ sư' })]);
ok(x.e && /khong khop nguoi duoc de xuat/.test(x.e) && (await member('T')).nghe_nghiep === '',
  'duyet de xuat sua ma khong co dong cua nguoi duoc de xuat -> chan: ' + (x.e || JSON.stringify(x.v)));
await sys(`delete from public.pending_requests where req_id = 'X4'`);
await sys(`delete from public.members where id = 'A1x'`);
// EDIT-APPROVAL-02: chữ "[Bỏ qua R…" người gửi tự gõ bị vô hiệu khi nhận đề xuất.
await as(MEM, `insert into public.pending_requests (req_id, ts, target_id, type, note, by, changes) values
  ('X5', 34, 'A1', 'CAP_NHAT_MOI', '[Bỏ qua R3 A1: ok] them', '', '{"doi":{"old":"3","new":"9"}}')`);
req = (await sys(`select note from public.pending_requests where req_id = 'X5'`)).rows[0];
ok(req?.note === '(Bỏ qua R3 A1: ok] them', 'ghi chu nguoi gui khong mang lenh bo qua: ' + JSON.stringify(req));
x = await approve(ADM, 'X5', [rowOf('A1', { doi: 9, last_change_note: `Cháu A1 — ${req.note}` })]);
ok(x.v?.ok === false && x.v.results?.[0]?.rule === 'R3' && (await member('A1')).doi === 3,
  'duyet voi ghi chu nguoi gui -> van kiem R3: ' + (x.e || JSON.stringify(x.v)));
await sys(`delete from public.pending_requests where req_id = 'X5'`);
x = await approve(ADM, 'KHONG_CO', []);
ok(x.e && /Khong tim thay de xuat/.test(x.e), 'de xuat khong ton tai bao loi');

// ---- 4. Bỏ qua quy tắc dữ liệu: chỉ Admin ----
const saiDoi = { id: 'A1d', ho_ten: 'SAI ĐỜI', vai_tro: 'xuat_dinh', gioi_tinh: 'Nam', doi: 9, id_bo: 'A1',
  last_change_note: '[Bỏ qua R3 A1d: thử] ghi chú' };
x = await save(TCA, saiDoi);
ok(x.v?.[0]?.ok === false && x.v[0].rule === 'R3', 'truong chi khong tu bo qua quy tac du lieu');
x = await save(ADM, saiDoi);
ok(x.v?.[0]?.ok === true, 'Admin bo qua duoc khi co ly do');
await sys(`delete from public.members where id = 'A1d'`);

// ---- 5. Liên kết mồ côi và xóa người ----
await sys(`insert into public.members (id, ho_ten, doi, id_bo) values ('MOCOI', 'MỒ CÔI', 5, 'MA_CU')`);
x = await save(TCA, { id: 'MA_CU', ho_ten: 'CHIẾM NHÁNH', vai_tro: 'xuat_dinh', gioi_tinh: 'Nam', doi: 4, id_bo: 'A1' });
ok(x.e && /dang duoc nguoi khac tro toi/.test(x.e), 'truong chi khong tao lai ma dang bi tro toi de chiem nhanh');
await sys(`delete from public.members where id = 'MOCOI'`);
x = await as(ADM, `delete from public.members where id = 'A' returning id`);
ok(x.e && /Con nguoi tro toi A/.test(x.e) && (await member('A')), 'khong xoa nguoi con con/vo tro toi');
await as(ADM, `select public.set_account_role($1, 'truong_chi', '{A,B}')`, [U.TCA]);
await db.exec(`reset role; select set_config('request.jwt.claims', '', false);
  insert into public.member_media (member_id, kind, url) values ('B1', 'avatar', 'avatars/B1/a.jpg');
  insert into public.member_stories (member_id, title) values ('B1', 'Chuyện cũ');
  insert into public.member_graves (member_id, noi_an_tang) values ('B1', 'Nghĩa trang làng');
  insert into public.member_confirmations (member_id, by_name, verdict) values ('B1', 'Bác Hai', 'dung');
  insert into public.family_news (loai, tieu_de, member_id, trang_thai) values ('khac', 'Tin về B1', 'B1', 'da_duyet')`);
x = await as(ADM, `delete from public.members where id in ('B', 'B1') returning id`);
ok(!x.e && x.rows.length === 2, 'xoa ca nhanh trong mot lenh van duoc ' + (x.e || ''));
x = await sys(`select (select count(*) from public.member_media where member_id = 'B1')
     + (select count(*) from public.member_stories where member_id = 'B1')
     + (select count(*) from public.member_graves where member_id = 'B1')
     + (select count(*) from public.member_confirmations where member_id = 'B1') as n,
  (select member_id from public.family_news where tieu_de = 'Tin về B1') as tin`);
ok(Number(x.rows[0].n) === 0 && x.rows[0].tin === '',
  'xoa nguoi -> don anh, bai ke, mo phan, luot xac nhan; tin bo gan nguoi (ma cap lai khong thua huong) ' + JSON.stringify(x.rows[0]));
await sys(`delete from public.family_news where tieu_de = 'Tin về B1'`);
acc = (await sys(`select member_id from public.accounts where user_id = $1`, [U.OTH])).rows[0];
const roots = (await sys(`select branch_roots from public.accounts where user_id = $1`, [U.TCA])).rows[0].branch_roots;
ok(acc.member_id === '' && JSON.stringify(roots) === '["A"]',
  'xoa nguoi -> go lien ket tai khoan va goc chi: ' + JSON.stringify([acc, roots]));

// ---- 6. Ảnh đại diện ----
x = await as(MEM, `select public.set_member_avatar('A1', 'https://evil.example/x.png', '')`);
ok(x.e && /da tai len kho/.test(x.e), 'khong nhan link ngoai lam anh dai dien');
x = await as(MEM, `insert into storage.objects (bucket_id, name) values ('gia-pha-media', 'A1/photo.jpg')`);
ok(!!x.e, 'Thanh vien chi tai vao thu muc avatars/');
x = await as(MEM, `insert into storage.objects (bucket_id, name) values ('gia-pha-media', 'avatars/A1/avatar-1.jpg')`);
ok(!x.e, 'Thanh vien tai anh vao avatars/ ' + (x.e || ''));
x = await as(MEM, `insert into storage.objects (bucket_id, name) values ('gia-pha-media', 'avatars/rac/1/x.mp4')`);
ok(!!x.e, 'avatars/: khong tai vao thu muc long nhau');
x = await as(MEM, `insert into storage.objects (bucket_id, name) values ('gia-pha-media', 'avatars/KHONG_CO/x.jpg')`);
ok(!!x.e, 'avatars/: chi tai vao thu muc cua nguoi co tren cay');
x = await as(MEM, `select public.set_member_avatar('A_V', 'avatars/A1/avatar-1.jpg', '')`);
ok(x.e && /cua nguoi nay/.test(x.e), 'khong dung anh trong thu muc nguoi khac');
x = await as(MEM, `select public.set_member_avatar('A1', 'avatars/A1/chua-tai.jpg', '')`);
ok(x.e && /da tai len kho/.test(x.e), 'file chua tai len thi khong nhan');
x = await as(MEM, `select public.set_member_avatar('A1', 'avatars/A1/avatar-1.jpg', 'Tên giả')`);
const av = (await sys(`select changed_by, new_value from public.member_changes where member_id = 'A1' and field = 'avatar_url'`)).rows[0];
ok(!x.e && av?.changed_by === 'Cháu A1' && av.new_value === 'avatars/A1/avatar-1.jpg',
  'doi anh dai dien: ghi ten theo tai khoan ' + (x.e || JSON.stringify(av)));

// ---- 7. Xác nhận: tài khoản kiểu cũ vẫn theo tiền tố ----
const legacy = { role: 'authenticated', app_metadata: { role: 'member' } };
let ver = (await member('A_V')).version;
x = await as(legacy, `select * from public.confirm_member('A_V', 'da_xac_nhan', 'Admin xác nhận – Giả', ${ver}, 'x', '')`);
ok(x.e && /khong dung vai tro/.test(x.e), 'tai khoan cu: Thanh vien khong gia danh Admin');
x = await as(legacy, `select * from public.confirm_member('A_V', 'da_xac_nhan', 'Thành viên xác nhận – Bác Hai', ${ver}, 'Bác Hai', '')`);
ok(!x.e && (await member('A_V')).xac_nhan_boi === 'Thành viên xác nhận – Bác Hai', 'tai khoan cu: giu ten tu go');
ver = (await member('A_V')).version;
x = await as(MEM, `select * from public.confirm_member('A_V', 'chua', 'Admin gỡ xác nhận – Giả', ${ver}, 'x', '')`);
ok(x.e && /Chi Admin/.test(x.e), 'Thanh vien khong go xac nhan');
x = await as(ADM, `select * from public.confirm_member('A_V', 'chua', 'gì cũng được', ${ver}, 'x', '')`);
ok(!x.e && (await member('A_V')).xac_nhan_boi === 'Admin gỡ xác nhận – Trưởng họ', 'Admin go xac nhan: ten theo tai khoan');

// ---- 8. Tên họ cho mọi vai trò, cài đặt chỉ Admin ----
await sys(`insert into public.app_settings (id, reminder_email, ten_ho, cau_doi_trai) values ('default', 'kin@ho.vn', 'NGUYỄN', 'Vế trái')`);
x = await one(MEM, `select public.family_info()`);
ok(x.v?.ten_ho === 'NGUYỄN' && x.v.cau_doi_trai === 'Vế trái' && !('reminder_email' in x.v),
  'Thanh vien lay duoc ten ho + cau doi, khong lo email nhac gio');
x = await as(MEM, `select count(*)::int as n from public.app_settings`);
ok(x.rows[0].n === 0, 'Thanh vien khong doc bang app_settings');
ok((await one(PEND, `select public.family_info()`)).v === null, 'nguoi cho duyet khong lay duoc ten ho');
x = await as(MEM, `select count(*) from public.gio_reminder_log`);
ok(x.e && /permission denied/.test(x.e), 'nguoi dung app khong doc so nhac gio');
x = await as(null, `select count(*) from public.members`);
ok(!!x.e, 'nguoi chua dang nhap khong doc duoc gi');

// ---- 9. Trưởng chi và tài khoản ----
x = await as(TCA, `select public.approve_account($1, 'A1c')`, [U.FREE]);
ok(x.e && /chi Admin gan nguoi/.test(x.e), 'truong chi khong tu gan tai khoan Admin da duyet ve chi minh');
x = await as(TCA, `select public.approve_account($1, 'A1c')`, [U.PEND]);
ok(!x.e, 'truong chi duyet nguoi dang cho vao chi minh ' + (x.e || ''));

// ---- 10. Nhập một đợt lớn (bố và con cùng đợt) ----
const big = [];
for (let i = 0; i < 1200; i++) {
  big.push({ id: `N${i}`, ho_ten: `NGƯỜI ${i}`, vai_tro: 'xuat_dinh', gioi_tinh: 'Nam',
    doi: i === 0 ? 2 : 3 + Math.floor((i - 1) / 400), id_bo: i === 0 ? 'T' : i <= 400 ? 'N0' : `N${i - 400}` });
}
const t0 = Date.now();
x = await one(ADM, `select public.save_members($1::jsonb)`, [JSON.stringify(big)]);
const okRows = Array.isArray(x.v) ? x.v.filter((r) => r.ok).length : 0;
ok(okRows === 1200, `luu 1.200 nguoi mot dot (${Date.now() - t0} ms): ${okRows} dong ` + (x.e || ''));
x = await one(ADM, `select public.save_members($1::jsonb)`,
  [JSON.stringify([{ id: 'Z1', ho_ten: 'A', doi: 2, id_bo: 'T' }, { id: 'Z1', ho_ten: 'B', doi: 2, id_bo: 'T' }])]);
ok(x.v?.every((r) => r.rule === 'R1'), 'trung ma trong cung dot ghi bi chan ca hai dong');

// ---- 10b. Lối tắt "chỉ đổi cột xác nhận" chỉ mở qua confirm_member ----
// Trước đây trưởng chi gọi save_members cho người ngoài chi, gửi kèm SĐT /
// địa chỉ đoán thử: đoán trúng thì "chỉ đổi cột xác nhận" nên lọt qua, đoán
// sai thì báo ngoài chi — dò được dữ liệu cá nhân, ghi được "Admin xác nhận" giả.
// B, B1 đã xóa ở mục 5: dựng một chi khác (C) ngoài phạm vi trưởng chi A.
await sys(`insert into public.members (id, ho_ten, vai_tro, gioi_tinh, doi, id_bo, so_dien_thoai, dia_chi) values
  ('C', 'GỐC C', 'xuat_dinh', 'Nam', 2, 'T', '', ''), ('C1', 'C1', 'xuat_dinh', 'Nam', 3, 'C', '0903', 'Huế')`);
{
  const c1 = await member('C1');
  const gia = { xac_nhan: 'da_xac_nhan', xac_nhan_boi: 'Admin xác nhận – Giả' };
  const trung = await save(TCA, rowOf('C1', gia));
  const sai = await save(TCA, rowOf('C1', { ...gia, so_dien_thoai: c1.so_dien_thoai + '9' }));
  ok(trung.e && /Ngoai pham vi chi/.test(trung.e) && sai.e && /Ngoai pham vi chi/.test(sai.e),
    'truong chi: doan trung hay sai SDT nguoi ngoai chi deu bi chan nhu nhau: ' + (trung.e || JSON.stringify(trung.v)));
  ok((await member('C1')).xac_nhan_boi === c1.xac_nhan_boi, 'truong chi khong ghi duoc xac nhan gia cho nguoi ngoai chi');
  x = await save(TCA, rowOf('A1', gia));
  ok(x.e && /qua nut Thong tin dung/.test(x.e), 'truong chi khong tu ghi "Admin xac nhan" trong chi: ' + (x.e || ''));
  x = await save(TCA, { id: 'A1x', ho_ten: 'A1X', vai_tro: 'xuat_dinh', gioi_tinh: 'Nam', doi: 4, id_bo: 'A1', ...gia });
  ok(x.v?.[0]?.ok === true && (await member('A1x')).xac_nhan === 'chua' && (await member('A1x')).xac_nhan_boi === '',
    'truong chi them nguoi moi: luon bat dau chua xac nhan ' + (x.e || JSON.stringify(x.v)));
  await sys(`delete from public.members where id = 'A1x'`);
  x = await save(TCA, rowOf('A1', { xac_nhan_boi: 'Admin xác nhận – Giả' }));
  ok(!x.e && (await member('A1')).xac_nhan_boi !== 'Admin xác nhận – Giả',
    'truong chi sua trong chi: chu "ai xac nhan" giu nguyen ' + (x.e || ''));
  let v = (await member('C1')).version;
  x = await as(TCA, `select * from public.confirm_member('C1', 'da_xac_nhan', '', ${v}, '', '')`);
  ok(!x.e && x.rows.length === 1 && (await member('C1')).xac_nhan_boi === 'Thành viên xác nhận – Trưởng chi A',
    'truong chi van bam "Thong tin dung" cho nguoi ngoai chi ' + (x.e || JSON.stringify((await member('C1')).xac_nhan_boi)));
  v = (await member('A_V')).version;
  x = await as(MEM, `select * from public.confirm_member('A_V', 'da_xac_nhan', '', ${v}, '', '')`);
  ok(!x.e && x.rows.length === 1, 'Thanh vien van bam "Thong tin dung" ' + (x.e || ''));
  // Cờ của confirm_member không dùng lại được, kể cả trong cùng giao dịch.
  v = (await member('C1')).version;
  const row = JSON.stringify([await rowOf('C1', { expected_version: v + 1, xac_nhan_boi: 'Admin xác nhận – Giả' })]);
  x = await as(TCA, `do $$ begin
    perform * from public.confirm_member('C1', 'da_xac_nhan', '', ${v}, '', '');
    perform public.save_members('${row.replace(/'/g, "''")}'::jsonb);
  end $$`);
  ok(x.e && /Ngoai pham vi chi/.test(x.e) && (await member('C1')).xac_nhan_boi !== 'Admin xác nhận – Giả',
    'co xac nhan khong dung lai duoc sau confirm_member: ' + (x.e || 'lot'));
}

// ---- 11. Chạy lại schema.sql trên database đang có dữ liệu ----
await sys(`update public.members set id_me = '' where id = 'A1'`);
const truoc = (await sys(`select count(*)::int as n from public.members`)).rows[0].n;
await db.exec(`reset role; select set_config('request.jwt.claims', '', false);`);
await db.exec(readSchema());
ok((await member('A1')).id_me === '' && (await sys(`select count(*)::int as n from public.members`)).rows[0].n === truoc,
  'chay lai schema.sql: khong mat du lieu, khong tu dien lai me da de trong');
ok((await one(SH, `select public.is_shared_account()`)).v === true
  && (await one(ADM, `select public.my_role()`)).v === 'admin', 'chay lai schema.sql: tai khoan va vai tro giu nguyen');

finish();
