// Test các sửa ở supabase/schema.sql sau đợt rà soát 12/2026, trên Postgres cục
// bộ (PGlite) — KHÔNG đụng Supabase thật:
//   - save_members: TẤT CẢ HOẶC KHÔNG (một dòng hỏng thì không dòng nào được ghi);
//   - approve_request thêm người: kèm được anh chị em bị đổi thứ tự, không kèm người khác;
//   - vi phạm quy tắc CÓ SẴN không khóa việc sửa ô khác của người đó;
//   - đề xuất: giới hạn độ dài type / target_id / req_id;
//   - xóa người: che SĐT, địa chỉ trong nhật ký sửa và đề xuất của người đó.
// Chạy: node scripts/run-tests.mjs ra-soat
import { createDb } from './pg-harness.mjs';

const { db, sys, as, one, who, ok, finish } = await createDb();

const U = {
  ADM: '00000000-0000-0000-0000-0000000000a1',
  TCA: '00000000-0000-0000-0000-0000000000a2',
  MEM: '00000000-0000-0000-0000-0000000000a3',
  SH: '00000000-0000-0000-0000-0000000000a5',
  TCB: '00000000-0000-0000-0000-0000000000a6',
};
await db.exec(`
insert into public.members (id, ho_ten, vai_tro, gioi_tinh, doi, id_bo, id_chong, id_me, thu_tu, nam_sinh, so_dien_thoai, dia_chi) values
 ('T',   'CỤ TỔ', 'xuat_dinh', 'Nam', 1, '',  '',  '', 1, '',     '',     ''),
 ('A',   'GỐC A', 'xuat_dinh', 'Nam', 2, 'T', '',  '', 1, '',     '',     ''),
 ('A1',  'A1',    'xuat_dinh', 'Nam', 3, 'A', '',  '', 1, '1970', '0901', ''),
 ('A2',  'A2',    'xuat_dinh', 'Nam', 3, 'A', '',  '', 2, '1980', '',     ''),
 ('B',   'GỐC B', 'xuat_dinh', 'Nam', 2, 'T', '',  '', 2, '',     '',     ''),
 ('B1',  'B1',    'xuat_dinh', 'Nam', 3, 'B', '',  '', 1, '',     '0902', 'Hà Nội');
insert into auth.users (id, email, raw_user_meta_data) values
 ('${U.ADM}', 'admin@ho.vn', '{"full_name":"Trưởng họ"}'),
 ('${U.TCA}', 'tca@ho.vn',   '{"full_name":"Trưởng chi A"}'),
 ('${U.MEM}', 'mem@ho.vn',   '{"full_name":"Cháu A1"}'),
 ('${U.SH}',  'chung@ho.vn', '{}'),
 ('${U.TCB}', 'tcb@ho.vn',   '{"full_name":"Trưởng chi B"}');
select public.bootstrap_admin('admin@ho.vn');`);
const ADM = who(U.ADM);
const TCA = who(U.TCA);
const MEM = who(U.MEM);
const SH = who(U.SH);
const TCB = who(U.TCB);
await as(ADM, `select public.approve_account($1, 'A')`, [U.TCA]);
await as(ADM, `select public.approve_account($1, 'A1')`, [U.MEM]);
await as(ADM, `select public.approve_account($1, 'B')`, [U.TCB]);
await as(ADM, `select public.set_account_role($1, 'truong_chi', '{A}')`, [U.TCA]);
await as(ADM, `select public.set_account_role($1, 'truong_chi', '{B}')`, [U.TCB]);
await sys(`select public.set_account_shared($1, true)`, [U.SH]);

const member = async (id) => (await sys(`select * from public.members where id = $1`, [id])).rows[0];
const rowOf = async (id, patch = {}) => {
  const { version, ...rest } = (await sys(`select to_jsonb(m) as j from public.members m where m.id = $1`, [id])).rows[0].j;
  return { ...rest, expected_version: version, ...patch };
};
const moi = (id, patch = {}) => ({
  id, ho_ten: id, vai_tro: 'xuat_dinh', gioi_tinh: 'Nam', doi: 3, id_bo: 'A', id_chong: '', id_me: '',
  thu_tu: 9, expected_version: null, ...patch,
});
const save = async (claims, ...rows) => one(
  claims, `select public.save_members($1::jsonb)`, [JSON.stringify(await Promise.all(rows))]);
const logCount = async () => Number((await sys(`select count(*)::int as n from public.member_changes`)).rows[0].n);
let x;

// ===== 1. save_members: tất cả hoặc không =====
let truoc = await logCount();
x = await save(ADM,
  rowOf('A1', { nghe_nghiep: 'Bác sĩ' }),
  rowOf('A2', { doi: 7 }),                       // R3: lệch đời bố
  moi('A3'),
  rowOf('B1', { ghi_chu: 'ghi chú mới' }));
ok(!x.e && Array.isArray(x.v) && x.v.length === 4, 'một dòng hỏng: vẫn trả đủ kết quả từng dòng ' + (x.e || ''));
const kq = Object.fromEntries((x.v || []).map((r) => [r.id, r]));
ok(kq.A2?.ok === false && kq.A2.reason === 'data_rule' && kq.A2.rule === 'R3', 'dòng hỏng nêu đúng quy tắc: ' + JSON.stringify(kq.A2));
ok(kq.A1?.ok === true && kq.A1.rolled_back === true && kq.B1?.rolled_back === true && kq.A3?.rolled_back === true,
  'các dòng lẽ ra ghi được mang rolled_back = true');
ok((await member('A1')).nghe_nghiep === '' && (await member('A1')).version === 1, 'dòng tốt đứng TRƯỚC dòng hỏng: không được ghi');
ok((await member('B1')).ghi_chu === '' && !(await member('A3')), 'dòng tốt đứng SAU dòng hỏng: không được ghi, người mới không được thêm');
ok((await logCount()) === truoc, 'nhật ký sửa không có dòng nào của lần lưu hỏng');
// Xung đột phiên bản ở một dòng cũng hoàn lại cả lần gọi.
x = await save(ADM, rowOf('A1', { nghe_nghiep: 'Kỹ sư' }), rowOf('B1', { ghi_chu: 'x', expected_version: 99 }));
ok(x.v?.[1]?.reason === 'version_conflict' && x.v?.[0]?.rolled_back === true && (await member('A1')).nghe_nghiep === '',
  'xung đột phiên bản ở một dòng: dòng kia cũng không ghi');
// Cả lô hợp lệ thì ghi hết, không có cờ rolled_back.
x = await save(ADM, rowOf('A1', { nghe_nghiep: 'Bác sĩ' }), moi('A3', { nam_sinh: '1990', thu_tu: 3 }), rowOf('B1', { ghi_chu: 'ghi chú mới' }));
ok(x.v?.every((r) => r.ok === true && r.rolled_back === undefined), 'cả lô hợp lệ: mọi dòng ok, không có rolled_back');
ok((await member('A1')).nghe_nghiep === 'Bác sĩ' && (await member('A3'))?.thu_tu === 3 && (await member('B1')).ghi_chu === 'ghi chú mới',
  'cả lô hợp lệ: ghi đủ ba người');
// Lỗi quyền (trigger) vẫn ném ra như trước, không bị nuốt thành kết quả từng dòng.
x = await save(TCA, rowOf('A1', { hoc_vi: 'Thạc sĩ' }), rowOf('B1', { hoc_vi: 'Tiến sĩ' }));
ok(Boolean(x.e) && /Ngoai pham vi chi/.test(x.e) && (await member('A1')).hoc_vi === '',
  'trưởng chi ghi người ngoài chi: vẫn báo lỗi quyền, không ghi gì: ' + (x.e || JSON.stringify(x.v)));

// ===== 2. Duyệt đề xuất thêm người kèm anh chị em bị đổi thứ tự =====
const approve = async (claims, reqId, rows) => one(
  claims, `select public.approve_request($1, $2::jsonb)`, [reqId, JSON.stringify(await Promise.all(rows))]);
const guiThem = (claims, reqId, id, bo) => as(claims,
  `insert into public.pending_requests (req_id, ts, target_id, type, note, by, changes) values
   ($1, 1, $2, 'THEM_NGUOI', '', '', $3::jsonb)`,
  [reqId, id, JSON.stringify({ _action: { old: '', new: 'CREATE_MEMBER' }, id: { old: '', new: id }, id_bo: { old: '', new: bo } })]);
x = await guiThem(MEM, 'R1', 'A0', 'A');
ok(!x.e, 'thành viên gửi đề xuất thêm con của A ' + (x.e || ''));
// Kèm người KHÔNG phải anh chị em: từ chối, không ghi gì.
x = await approve(ADM, 'R1', [moi('A0', { nam_sinh: '1960', thu_tu: 1 }), rowOf('B1', { thu_tu: 5 })]);
ok(Boolean(x.e) && /anh chi em/.test(x.e) && !(await member('A0')) && (await member('B1')).thu_tu === 1,
  'duyệt thêm người kèm dòng của người ngoài nhóm anh chị em: từ chối');
// Kèm anh chị em nhưng dòng gửi lên chuyển người đó sang bố khác: từ chối.
x = await approve(ADM, 'R1', [moi('A0', { nam_sinh: '1960', thu_tu: 1 }), rowOf('A1', { id_bo: 'B', thu_tu: 2 })]);
ok(Boolean(x.e) && /anh chi em/.test(x.e) && (await member('A1')).id_bo === 'A', 'dòng kèm theo đổi bố của anh chị em: từ chối');
// Đúng cách: người mới sinh 1960 chen lên đầu, ba anh em còn lại lùi một bậc.
x = await approve(TCA, 'R1', [
  moi('A0', { nam_sinh: '1960', thu_tu: 1 }),
  rowOf('A1', { thu_tu: 2 }), rowOf('A2', { thu_tu: 3 }), rowOf('A3', { thu_tu: 4 })]);
ok(x.v?.ok === true, 'duyệt thêm người kèm anh chị em đổi thứ tự: được ' + (x.e || JSON.stringify(x.v)));
const thuTu = (await sys(`select id, thu_tu from public.members where id_bo = 'A' order by thu_tu`)).rows.map((r) => `${r.id}:${r.thu_tu}`).join(' ');
ok(thuTu === 'A0:1 A1:2 A2:3 A3:4', `máy chủ giữ đúng thứ tự mới, không ai trùng số: ${thuTu}`);
ok((await sys(`select status from public.pending_requests where req_id = 'R1'`)).rows[0].status === 'APPROVED', 'đề xuất chuyển sang đã duyệt');
// Anh chị em đã bị người khác sửa (lệch phiên bản): không ghi gì, đề xuất vẫn chờ.
await guiThem(MEM, 'R2', 'A9', 'A');
x = await approve(ADM, 'R2', [moi('A9', { thu_tu: 5 }), rowOf('A1', { thu_tu: 3, expected_version: 1 })]);
ok(x.v?.ok === false && x.v.reason === 'rows_failed' && !(await member('A9'))
  && (await sys(`select status from public.pending_requests where req_id = 'R2'`)).rows[0].status === 'PENDING',
  'anh chị em lệch phiên bản: không thêm người, đề xuất vẫn chờ ' + (x.e || JSON.stringify(x.v?.reason)));

// ===== 3. Vi phạm quy tắc có sẵn không khóa việc sửa ô khác =====
// Dữ liệu cũ nhập bằng SQL: người đời 5 chưa có bố, vợ chưa có chồng, con lệch đời bố.
await sys(`insert into public.members (id, ho_ten, vai_tro, gioi_tinh, doi, id_bo, id_chong, id_me) values
  ('M1', 'MỒ CÔI',   'xuat_dinh', 'Nam', 5, '',  '', ''),
  ('M2', 'VỢ LẺ',    'vo_dau',    'Nữ',  3, '',  '', ''),
  ('M3', 'LỆCH ĐỜI', 'xuat_dinh', 'Nam', 6, 'A', '', ''),
  ('M4', 'BỐ MẤT',   'xuat_dinh', 'Nam', 4, 'KHONG_CON', '', '')`);
for (const [id, mo_ta] of [['M1', 'đời 5 chưa có bố'], ['M2', 'vợ chưa gắn chồng'], ['M3', 'lệch đời bố'], ['M4', 'bố trỏ tới người không còn']]) {
  x = await save(ADM, rowOf(id, { ngay_gio_am: '10/3', ghi_chu: 'bổ sung ngày giỗ' }));
  ok(x.v?.[0]?.ok === true && (await member(id)).ngay_gio_am === '10/3',
    `${mo_ta}: Admin vẫn sửa được ngày giỗ, ghi chú ` + (x.e || JSON.stringify(x.v?.[0])));
}
x = await save(TCA, rowOf('M3', { nghe_nghiep: 'Thợ mộc' }));
ok(x.v?.[0]?.ok === true, 'lệch đời có sẵn: trưởng chi của chi đó cũng sửa được ô khác ' + (x.e || JSON.stringify(x.v?.[0])));
// Lần ghi tự gây ra hoặc đổi vi phạm thì vẫn chặn.
x = await save(ADM, rowOf('M3', { doi: 8 }));
ok(x.v?.[0]?.ok === false && x.v[0].rule === 'R3', 'đổi đời sang một giá trị lệch khác: vẫn chặn');
x = await save(ADM, rowOf('A2', { id_bo: '' }));
ok(x.v?.[0]?.ok === false && x.v[0].rule === 'R2', 'gỡ bố của người đang có bố: vẫn chặn');
x = await save(ADM, moi('M5', { doi: 5, id_bo: '' }));
ok(x.v?.[0]?.ok === false && x.v[0].rule === 'R2', 'người MỚI thiếu bố: vẫn chặn');
x = await save(ADM, rowOf('A2', { id_bo: '', last_change_note: '[Bỏ qua R2 A2: phả giấy không ghi bố]' }));
ok(x.v?.[0]?.ok === true, 'Admin bỏ qua có lý do: vẫn được như trước');
await sys(`update public.members set id_bo = 'A' where id = 'A2'`);
// Con không đổi gì nhưng bố bị đổi đời ngay trong đợt ghi: lỗi do đợt ghi gây ra, chặn.
x = await save(ADM, rowOf('A', { doi: 4 }), rowOf('A1', { ghi_chu: 'đi kèm' }));
ok(x.v?.some((r) => r.id === 'A1' && r.ok === false && r.rule === 'R3') && (await member('A')).doi === 2,
  'bố đổi đời trong cùng đợt ghi: dòng con bị chặn, cả đợt không ghi');
// Sửa cho đúng thì ghi được và hết vi phạm.
x = await save(ADM, rowOf('M3', { doi: 3 }));
ok(x.v?.[0]?.ok === true && (await member('M3')).doi === 3, 'sửa đời về đúng: ghi được');

// ===== 4. Đề xuất: giới hạn độ dài mọi cột chữ =====
const gui = (claims, cols) => as(claims,
  `insert into public.pending_requests (req_id, ts, target_id, type, note, by, changes) values ($1, 1, $2, $3, '', 'Nguyễn Văn Khách', '{"nghe_nghiep":{"old":"","new":"x"}}')`,
  [cols.req_id ?? `Q${Math.random()}`, cols.target_id ?? 'A1', cols.type ?? 'CAP_NHAT_MOI']);
x = await gui(SH, { type: 'x'.repeat(100000) });
ok(Boolean(x.e) && /qua dai/.test(x.e), 'tài khoản dùng chung gửi type 100.000 ký tự: từ chối');
x = await gui(MEM, { req_id: 'R'.repeat(201) });
ok(Boolean(x.e) && /qua dai/.test(x.e), 'req_id 201 ký tự: từ chối');
x = await gui(MEM, { target_id: 'A'.repeat(201) });
ok(Boolean(x.e), 'target_id 201 ký tự: từ chối');
x = await gui(MEM, { req_id: 'REQ_1766500000000_ABCDE' });
ok(!x.e, 'đề xuất bình thường (mã REQ_<giờ>_<5 ký tự>) vẫn gửi được ' + (x.e || ''));
ok(Number((await sys(`select coalesce(max(length(type) + length(target_id) + length(req_id)), 0)::int as n from public.pending_requests`)).rows[0].n) < 500,
  'không dòng đề xuất nào mang cột dài bất thường');

// ===== 5. Xóa người: che SĐT, địa chỉ trong nhật ký và đề xuất =====
await save(ADM, rowOf('B1', { so_dien_thoai: '0977 111 222', dia_chi: '12 Lê Lợi, Huế' }));
await as(TCB, `insert into public.pending_requests (req_id, ts, target_id, type, note, by, changes) values
  ('RB1', 1, 'B1', 'CAP_NHAT_MOI', '', '', '{"so_dien_thoai":{"old":"0977 111 222","new":"0988"},"nghe_nghiep":{"old":"","new":"Giáo viên"}}')`);
await as(TCB, `insert into public.pending_requests (req_id, ts, target_id, type, note, by, changes) values
  ('RB2', 1, 'B1', 'CAP_NHAT_MOI', '', '', '{"dia_chi":{"old":"12 Lê Lợi, Huế","new":"Đà Nẵng"}}')`);
await sys(`update public.pending_requests set status = 'APPROVED' where req_id = 'RB2'`);
const nhatKyLienHe = async (claims) => (await as(claims,
  `select field, old_value, new_value from public.member_changes where member_id = 'B1' and field in ('so_dien_thoai', 'dia_chi') order by field`)).rows ?? [];
ok((await nhatKyLienHe(TCA)).length === 0, 'trước khi xóa: trưởng chi A không đọc được nhật ký liên hệ của B1');
ok((await nhatKyLienHe(TCB)).some((r) => r.new_value === '0977 111 222'), 'trưởng chi B (chi của B1) đọc được');
x = await as(ADM, `delete from public.members where id = 'B1'`);
ok(!x.e, 'Admin xóa B1 ' + (x.e || ''));
// Mã B1 được cấp lại cho một người mới ở chi A.
x = await save(ADM, moi('B1', { ho_ten: 'NGƯỜI MỚI MANG MÃ CŨ', id_bo: 'A', thu_tu: 6 }));
ok(x.v?.[0]?.ok === true, 'mã B1 được dùng lại cho người mới ở chi A');
const sau = await nhatKyLienHe(TCA);
ok(sau.length >= 2 && sau.every((r) => !/0977|0902|Lê Lợi|Hà Nội/.test(`${r.old_value} ${r.new_value}`)),
  'sau khi xóa và cấp lại mã: trưởng chi A không thấy SĐT, địa chỉ của người cũ: ' + JSON.stringify(sau));
ok(sau.some((r) => /đã ẩn/.test(`${r.old_value} ${r.new_value}`)), 'dòng nhật ký còn đó (ai, lúc nào), giá trị đã che');
const dx = (await sys(`select req_id, status, changes from public.pending_requests where target_id = 'B1' order by req_id`)).rows;
ok(dx.length === 2 && dx.every((r) => !('so_dien_thoai' in r.changes) && !('dia_chi' in r.changes)),
  'đề xuất của người đã xóa không còn mang SĐT, địa chỉ: ' + JSON.stringify(dx.map((r) => r.changes)));
ok(dx.find((r) => r.req_id === 'RB1').status === 'REJECTED' && dx.find((r) => r.req_id === 'RB1').changes.nghe_nghiep?.new === 'Giáo viên',
  'đề xuất đang chờ của người đã xóa: tự chuyển sang từ chối, ô khác giữ nguyên');
ok(dx.find((r) => r.req_id === 'RB2').status === 'APPROVED', 'đề xuất đã duyệt giữ trạng thái');
x = await as(TCA, `select changes from public.pending_requests where target_id = 'B1'`);
ok(!x.e && x.rows.every((r) => !/0977|Lê Lợi/.test(JSON.stringify(r.changes))), 'trưởng chi A đọc đề xuất cũ của mã B1: không thấy liên hệ cũ');
// Nhật ký liên hệ của người KHÁC không bị đụng.
x = await sys(`select count(*)::int as n from public.member_changes where member_id = 'A1' and new_value = '(đã ẩn khi xóa người)'`);
ok(x.rows[0].n === 0, 'nhật ký của người khác không bị che');

finish();
