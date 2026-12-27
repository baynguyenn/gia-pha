// Test các phần "Tin hiếu hỷ", "Chuẩn bị giỗ Tổ", "Ảnh mộ phần", "Tộc ước"
// trên Postgres cục bộ (PGlite), KHÔNG đụng Supabase thật:
//   - tin họ: Admin, trưởng chi (trong chi) đăng là hiện ngay; Thành viên gửi
//     thì chờ duyệt, chỉ người gửi, Admin, trưởng chi của chi đó thấy;
//   - báo số người về dự: tự báo (mỗi tài khoản một dòng), trưởng chi ghi
//     hộ nhà trong chi; phân công việc; số người một mâm;
//   - ảnh mộ: trưởng chi tải ảnh <mã người trong chi>/mo-*, gắn vào mộ;
//   - tộc ước: Admin sửa, mọi người đã duyệt đọc, giữ các bản cũ;
//   - chạy lại schema.sql không mất dữ liệu.
// Chạy: node scripts/run-tests.mjs tin-ho-db
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createDb, readSchema } from './pg-harness.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const mig101 = readFileSync(join(root, 'supabase/migrations/101_quy_ho.sql'), 'utf8');

const { db, sys, as, one, who, ok, finish } = await createDb();
await db.exec(mig101);

const U = {
  ADM: '00000000-0000-0000-0000-0000000000a1',
  TCA: '00000000-0000-0000-0000-0000000000a2',
  TCB: '00000000-0000-0000-0000-0000000000a3',
  MEMA: '00000000-0000-0000-0000-0000000000a4',
  MEMB: '00000000-0000-0000-0000-0000000000a5',
  SH: '00000000-0000-0000-0000-0000000000a6',
  NEW: '00000000-0000-0000-0000-0000000000a7',
};
await db.exec(`
insert into public.members (id, ho_ten, vai_tro, gioi_tinh, doi, id_bo, trang_thai) values
 ('T',  'CỤ TỔ',  'xuat_dinh', 'Nam', 1, '',  'da_mat'),
 ('A',  'GỐC A',  'xuat_dinh', 'Nam', 2, 'T', 'da_mat'),
 ('A1', 'CHÁU A', 'xuat_dinh', 'Nam', 3, 'A', 'con_song'),
 ('B',  'GỐC B',  'xuat_dinh', 'Nam', 2, 'T', 'da_mat'),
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
ok((await one(TCA, `select public.my_role()`)).v === 'truong_chi', 'dựng trưởng chi A');

// =================== 1. Tin hiếu hỷ ===================
const NEWS = `select public.save_family_news($1, $2, $3, $4, $5, $6, $7, $8)`;
const post = (claims, p) =>
  one(claims, NEWS, [p.id ?? null, p.loai ?? 'hieu', p.tieu_de ?? 'Tin buồn', p.noi_dung ?? '', p.member_id ?? '',
    p.ngay ?? null, p.thoi_gian ?? '', p.dia_diem ?? '']);
const seen = async (claims) => {
  const x = await as(claims, `select id from public.family_news`);
  return x.e ? null : new Set(x.rows.map((r) => r.id));
};

let x = await post(ADM, { tieu_de: 'Cụ Gốc A đã mất', member_id: 'A', ngay: '2026-12-01', thoi_gian: 'Lễ viếng 8 giờ ngày 3/12', dia_diem: 'Nhà thờ họ' });
const N_ADM = x.v;
ok(!x.e && N_ADM?.trang_thai === 'da_duyet' && N_ADM?.dang_boi === 'Trưởng họ', `Admin đăng tin, hiện ngay${x.e ? ' — ' + x.e : ''}`);
x = await post(TCA, { loai: 'sinh', tieu_de: 'Cháu A1 sinh con trai', member_id: 'A1' });
const N_TCA = x.v;
ok(!x.e && N_TCA?.trang_thai === 'da_duyet', 'trưởng chi đăng tin về người trong chi: hiện ngay');
x = await post(TCA, { loai: 'cuoi', tieu_de: 'Cháu B1 cưới vợ', member_id: 'B1' });
const N_TCA_B = x.v;
ok(!x.e && N_TCA_B?.trang_thai === 'cho_duyet', 'trưởng chi đăng tin về người chi khác: chờ duyệt');
x = await post(MEMA, { loai: 'do_dat', tieu_de: 'Cháu đỗ đại học', member_id: 'A1' });
const N_MEM = x.v;
ok(!x.e && N_MEM?.trang_thai === 'cho_duyet' && N_MEM?.dang_boi_member === 'A1', 'thành viên gửi tin: chờ duyệt, ghi người gửi trên cây');
x = await post(MEMB, { loai: 'khac', tieu_de: 'Tin chung không gắn ai' });
const N_MEMB = x.v;
ok(!x.e && N_MEMB?.trang_thai === 'cho_duyet', 'thành viên chi B gửi tin không gắn người: chờ duyệt');
x = await post(SH, { tieu_de: 'Thử' });
ok(Boolean(x.e), 'tài khoản dùng chung không đăng tin');
x = await post(NEW, { tieu_de: 'Thử' });
ok(Boolean(x.e), 'người chưa duyệt không đăng tin');
x = await post(null, { tieu_de: 'Thử' });
ok(Boolean(x.e), 'người lạ không đăng tin');
x = await post(ADM, { loai: 'vui', tieu_de: 'Thử' });
ok(Boolean(x.e), 'loại tin lạ bị từ chối');
x = await post(ADM, { tieu_de: '   ' });
ok(Boolean(x.e), 'tin không có tiêu đề bị từ chối');
x = await post(ADM, { tieu_de: 'Thử', member_id: 'KHONG_CO' });
ok(Boolean(x.e), 'tin gắn người không có trên cây bị từ chối');
x = await post(ADM, { tieu_de: 'Thử', ngay: '1800-01-01' });
ok(Boolean(x.e), 'ngày quá xa bị từ chối');

let s = await seen(MEMB);
ok(s && s.has(N_ADM.id) && s.has(N_TCA.id) && !s.has(N_MEM.id) && !s.has(N_TCA_B.id) && s.has(N_MEMB.id),
  'thành viên khác thấy tin đã duyệt và tin mình gửi, không thấy tin chờ duyệt của người khác');
s = await seen(MEMA);
ok(s && s.has(N_MEM.id) && !s.has(N_MEMB.id), 'người gửi thấy tin chờ duyệt của mình');
s = await seen(TCA);
ok(s && s.has(N_MEM.id) && s.has(N_TCA_B.id) && !s.has(N_MEMB.id), 'trưởng chi A thấy tin chờ duyệt của chi mình và tin mình gửi');
s = await seen(TCB);
ok(s && s.has(N_TCA_B.id) && s.has(N_MEMB.id) && !s.has(N_MEM.id), 'trưởng chi B thấy tin chờ duyệt về người, người gửi trong chi B');
s = await seen(SH);
ok(s && s.has(N_ADM.id) && !s.has(N_MEM.id) && !s.has(N_MEMB.id), 'tài khoản dùng chung chỉ thấy tin đã duyệt');
s = await seen(NEW);
ok(s && s.size === 0, 'người chưa duyệt không thấy tin nào');

x = await post(MEMA, { id: N_MEM.id, loai: 'do_dat', tieu_de: 'Cháu A1 đỗ đại học Y', member_id: 'A1' });
ok(!x.e && x.v?.tieu_de === 'Cháu A1 đỗ đại học Y', 'người gửi sửa tin còn chờ duyệt');
x = await post(MEMB, { id: N_MEM.id, loai: 'do_dat', tieu_de: 'Phá', member_id: 'A1' });
ok(Boolean(x.e), 'thành viên khác không sửa tin');
x = await one(TCB, `select public.approve_family_news($1)`, [N_MEM.id]);
ok(Boolean(x.e), 'trưởng chi khác chi không duyệt tin');
x = await one(MEMB, `select public.approve_family_news($1)`, [N_MEMB.id]);
ok(Boolean(x.e), 'thành viên không tự duyệt tin');
x = await one(TCA, `select public.approve_family_news($1)`, [N_MEM.id]);
ok(!x.e && x.v?.trang_thai === 'da_duyet' && x.v?.duyet_boi === 'Trưởng chi A', 'trưởng chi duyệt tin của người trong chi');
x = await one(TCA, `select public.approve_family_news($1)`, [N_MEM.id]);
ok(Boolean(x.e), 'tin đã duyệt không duyệt lại');
x = await post(MEMA, { id: N_MEM.id, loai: 'do_dat', tieu_de: 'Sửa sau khi duyệt', member_id: 'A1' });
ok(Boolean(x.e), 'thành viên không sửa tin đã duyệt');
x = await post(TCA, { id: N_MEM.id, loai: 'do_dat', tieu_de: 'Trưởng chi sửa', member_id: 'A1' });
ok(!x.e, 'trưởng chi sửa tin đã duyệt trong chi');
x = await post(TCA, { id: N_MEM.id, loai: 'do_dat', tieu_de: 'Chuyển chi', member_id: 'B1' });
ok(Boolean(x.e), 'trưởng chi không chuyển tin đã hiện sang người chi khác');
x = await one(TCA, `select public.approve_family_news($1)`, [N_TCA_B.id]);
ok(x.e && /Khong tu duyet/.test(x.e), 'trưởng chi không tự duyệt tin mình gửi về người chi khác: ' + (x.e || x.v?.trang_thai));
x = await one(TCB, `select public.approve_family_news($1)`, [N_TCA_B.id]);
ok(!x.e && x.v?.trang_thai === 'da_duyet', 'trưởng chi B duyệt tin về người chi B do trưởng chi A gửi');
x = await post(TCA, { id: N_TCA_B.id, loai: 'cuoi', tieu_de: 'Cháu B1 cưới vợ (sửa giờ đón dâu)', member_id: 'B1' });
ok(!x.e && x.v?.tieu_de.includes('sửa giờ'), `trưởng chi sửa tin mình đăng về người chi khác, giữ nguyên người${x.e ? ' — ' + x.e : ''}`);
x = await post(TCA, { id: N_TCA_B.id, loai: 'cuoi', tieu_de: 'Chuyển người', member_id: 'B' });
ok(Boolean(x.e) && /khong thuoc chi/.test(x.e), 'nhưng không đổi sang người khác ngoài chi');
x = await as(MEMA, `select public.delete_family_news($1)`, [N_MEM.id]);
ok(Boolean(x.e), 'thành viên không xóa tin đã duyệt');
x = await as(TCB, `select public.delete_family_news($1)`, [N_ADM.id]);
ok(Boolean(x.e), 'trưởng chi không xóa tin ngoài chi');
x = await as(MEMB, `select public.delete_family_news($1)`, [N_MEMB.id]);
ok(!x.e, 'người gửi xóa (rút) tin còn chờ duyệt');
x = await as(ADM, `select public.delete_family_news($1)`, [N_TCA.id]);
ok(!x.e && !(await seen(ADM)).has(N_TCA.id), 'Admin xóa mọi tin');
x = await as(MEMA, `insert into public.family_news (loai, tieu_de) values ('khac', 'ghi thẳng')`);
ok(Boolean(x.e), 'không ghi thẳng bảng family_news');
for (let i = 0; i < 20; i++) await post(MEMB, { loai: 'khac', tieu_de: `Tin ${i}` });
x = await post(MEMB, { loai: 'khac', tieu_de: 'Tin thứ 21' });
ok(Boolean(x.e), 'thành viên tối đa 20 tin đang chờ duyệt');

// =================== 2. Chuẩn bị giỗ Tổ ===================
const ev = (await one(ADM, `select public.save_family_event(null, 'gio_to', 'Giỗ Tổ 2027', '2027-03-10', null, 'Nhà thờ họ', '')`)).v;
const tl = (await one(ADM, `select public.save_family_event(null, 'tu_lieu', 'Sắc phong', null, null, '', '')`)).v;
ok(ev?.id && ev?.nguoi_moi_mam === 6, 'sự kiện mới có mặc định 6 người một mâm');
const RSVP = `select public.rsvp_family_event($1, $2, $3, $4, $5)`;
x = await one(MEMA, RSVP, [ev.id, '', 4, 2, 'Về từ sáng']);
const R_MEMA = x.v;
ok(!x.e && R_MEMA?.ten === 'Cháu chi A' && R_MEMA?.member_id === 'A1' && R_MEMA?.nguoi_lon === 4, `thành viên tự báo số người${x.e ? ' — ' + x.e : ''}`);
x = await one(MEMA, RSVP, [ev.id, 'Nhà cháu A1', 5, 1, '']);
ok(!x.e && x.v?.id === R_MEMA.id && x.v?.nguoi_lon === 5 && x.v?.ten === 'Nhà cháu A1', 'báo lại thì sửa dòng cũ, không thêm dòng');
x = await one(SH, RSVP, [ev.id, 'Chung', 2, 0, '']);
ok(Boolean(x.e), 'tài khoản dùng chung không tự báo');
x = await one(MEMB, RSVP, [tl.id, '', 2, 0, '']);
ok(Boolean(x.e), 'album tư liệu không nhận báo số người');
x = await one(MEMB, RSVP, [ev.id, '', -1, 0, '']);
ok(Boolean(x.e), 'số người âm bị từ chối');
await one(MEMB, RSVP, [ev.id, '', 3, 0, '']);
x = await one(MEMB, RSVP, [ev.id, '', 0, 0, '']);
const nB = (await as(ADM, `select count(*)::int as n from public.event_rsvp where user_id = $1`, [U.MEMB])).rows[0].n;
ok(!x.e && nB === 0, 'báo 0 người là không về: xóa dòng');

const SAVE_RSVP = `select public.save_event_rsvp($1, $2, $3, $4, $5, $6, $7)`;
x = await one(TCA, SAVE_RSVP, [null, ev.id, 'Nhà cụ Gốc A', 'A', 6, 3, 'Gọi điện báo']);
const R_TCA = x.v;
ok(!x.e && R_TCA?.user_id === null && R_TCA?.ghi_boi === 'Trưởng chi A', 'trưởng chi ghi hộ nhà trong chi');
x = await one(TCA, SAVE_RSVP, [null, ev.id, 'Nhà chi B', 'B1', 2, 0, '']);
ok(Boolean(x.e), 'trưởng chi không ghi hộ nhà chi khác');
x = await one(TCA, SAVE_RSVP, [null, ev.id, '', 'A', 2, 0, '']);
ok(Boolean(x.e), 'ghi hộ phải có tên nhà');
x = await one(MEMA, SAVE_RSVP, [null, ev.id, 'Nhà khác', '', 2, 0, '']);
ok(Boolean(x.e), 'thành viên không ghi hộ');
x = await one(TCA, SAVE_RSVP, [R_TCA.id, ev.id, 'Nhà cụ Gốc A', 'A', 7, 3, '']);
ok(!x.e && x.v?.nguoi_lon === 7, 'trưởng chi sửa dòng mình ghi');
x = await one(TCB, SAVE_RSVP, [R_TCA.id, ev.id, 'Phá', 'A', 1, 0, '']);
ok(Boolean(x.e), 'trưởng chi khác không sửa dòng chi A');
x = await one(TCA, SAVE_RSVP, [R_MEMA.id, ev.id, 'Nhà cháu A1', 'A1', 5, 2, 'Trưởng chi sửa']);
ok(!x.e && x.v?.tre_em === 2 && x.v?.user_id === U.MEMA, 'trưởng chi sửa dòng tự báo của nhà trong chi (giữ tài khoản)');
x = await as(MEMB, `select public.delete_event_rsvp($1)`, [R_MEMA.id]);
ok(Boolean(x.e), 'thành viên không xóa dòng của nhà khác');
x = await as(MEMB, `select count(*)::int as n, sum(nguoi_lon)::int as lon from public.event_rsvp where event_id = $1`, [ev.id]);
ok(!x.e && x.rows[0].n === 2 && x.rows[0].lon === 12, 'mọi người đã duyệt xem được danh sách báo về');
x = await as(MEMA, `insert into public.event_rsvp (event_id, ten, nguoi_lon) values ($1, 'x', 1)`, [ev.id]);
ok(Boolean(x.e), 'không ghi thẳng bảng event_rsvp');

const TASK = `select public.save_event_task($1, $2, $3, $4, $5, $6)`;
x = await one(TCA, TASK, [null, ev.id, 'Đọc văn tế', 'Ông trưởng họ', '', false]);
const T1 = x.v;
ok(!x.e && T1?.thu_tu === 1, `trưởng chi thêm việc${x.e ? ' — ' + x.e : ''}`);
x = await one(ADM, TASK, [null, ev.id, 'Lo cỗ', 'Chi A', '10 mâm', false]);
ok(!x.e && x.v?.thu_tu === 2, 'việc sau xếp sau');
x = await one(MEMA, TASK, [null, ev.id, 'Thử', '', '', false]);
ok(Boolean(x.e), 'thành viên không phân công việc');
x = await one(SH, TASK, [null, ev.id, 'Thử', '', '', false]);
ok(Boolean(x.e), 'tài khoản dùng chung không phân công việc');
x = await one(TCB, TASK, [T1.id, ev.id, 'Đọc văn tế', 'Ông trưởng họ', '', true]);
ok(!x.e && x.v?.xong === true, 'trưởng chi đánh dấu việc xong');
x = await one(TCA, TASK, [null, tl.id, 'Thử', '', '', false]);
ok(Boolean(x.e), 'album tư liệu không nhận phân công');
x = await as(MEMA, `select public.delete_event_task($1)`, [T1.id]);
ok(Boolean(x.e), 'thành viên không xóa việc');
x = await as(TCA, `select public.delete_event_task($1)`, [T1.id]);
ok(!x.e, 'trưởng chi xóa việc');
x = await one(TCA, `select public.set_event_meal_size($1, 8)`, [ev.id]);
ok(!x.e && x.v?.nguoi_moi_mam === 8, 'trưởng chi đặt 8 người một mâm');
x = await one(ADM, `select public.set_event_meal_size($1, 30)`, [ev.id]);
ok(Boolean(x.e), 'số người một mâm quá lớn bị từ chối');
x = await one(MEMA, `select public.set_event_meal_size($1, 6)`, [ev.id]);
ok(Boolean(x.e), 'thành viên không đổi số người một mâm');
x = await as(MEMA, `select count(*)::int as n from public.event_tasks`);
ok(!x.e && x.rows[0].n === 1, 'mọi người đã duyệt xem được phân công');
await as(ADM, `select public.delete_family_event($1)`, [ev.id]);
x = await sys(`select (select count(*) from public.event_rsvp)::int as r, (select count(*) from public.event_tasks)::int as t`);
ok(x.rows[0].r === 0 && x.rows[0].t === 0, 'xóa sự kiện thì xóa luôn báo số người và phân công');

// =================== 3. Ảnh mộ phần ===================
const upload = (claims, name) =>
  as(claims, `insert into storage.objects (bucket_id, name, owner_id, metadata) values ('gia-pha-media', $1, $2, '{"size":100}') returning name`,
    [name, claims?.sub ?? null]);
const remove = (claims, name) =>
  as(claims, `delete from storage.objects where bucket_id = 'gia-pha-media' and name = $1 returning name`, [name]);
x = await upload(TCA, 'A1/mo-1.jpg');
ok(!x.e, `trưởng chi tải ảnh mộ của người trong chi${x.e ? ' — ' + x.e : ''}`);
x = await upload(TCA, 'B1/mo-1.jpg');
ok(Boolean(x.e), 'trưởng chi không tải ảnh mộ người ngoài chi');
x = await upload(TCA, 'A1/mo.jpg');
ok(Boolean(x.e), 'tên tệp phải bắt đầu "mo-"');
x = await upload(MEMA, 'A1/mo-2.jpg');
ok(Boolean(x.e), 'thành viên không tải ảnh mộ');
x = await upload(TCA, 'A1/audio-1.webm');
ok(!x.e, 'trưởng chi vẫn tải được ghi âm');
await upload(TCA, 'A1/mo-2.jpg');
await upload(ADM, 'B1/mo-1.jpg');

const PHOTOS = `select public.set_grave_photos($1, $2)`;
x = await one(TCA, PHOTOS, ['A1', ['A1/mo-1.jpg', 'A1/mo-2.jpg', 'A1/mo-1.jpg']]);
ok(!x.e && JSON.stringify(x.v?.anh) === '["A1/mo-1.jpg","A1/mo-2.jpg"]' && x.v?.noi_an_tang === '',
  `trưởng chi gắn ảnh mộ (bỏ trùng), tạo dòng mộ phần mới${x.e ? ' — ' + x.e : ''}`);
let log = (await sys(`select old_value, new_value from public.member_changes where member_id = 'A1' and field = 'mo_anh'`)).rows;
ok(log.length === 1 && log[0].old_value === '0 ảnh' && log[0].new_value === '2 ảnh', 'đổi ảnh mộ ghi nhật ký sửa');
x = await one(TCA, PHOTOS, ['A1', ['A1/mo-1.jpg', 'A1/mo-9.jpg']]);
ok(Boolean(x.e), 'ảnh chưa có trong kho bị từ chối');
x = await one(TCA, PHOTOS, ['A1', ['B1/mo-1.jpg']]);
ok(Boolean(x.e), 'không gắn ảnh trong thư mục người khác');
x = await one(TCA, PHOTOS, ['A1', ['A1/audio-1.webm']]);
ok(Boolean(x.e), 'không gắn tệp không phải ảnh mộ');
x = await one(TCA, PHOTOS, ['B1', ['B1/mo-1.jpg']]);
ok(Boolean(x.e), 'trưởng chi không sửa ảnh mộ người ngoài chi');
x = await one(MEMA, PHOTOS, ['A1', []]);
ok(Boolean(x.e), 'thành viên không sửa ảnh mộ');
x = await one(ADM, PHOTOS, ['B1', Array.from({ length: 7 }, (_, i) => `B1/mo-${i}.jpg`)]);
ok(Boolean(x.e), 'mỗi mộ tối đa 6 ảnh');
x = await one(TCA, `select public.save_member_grave('A1', '', '', '')`);
let g = (await sys(`select anh from public.member_graves where member_id = 'A1'`)).rows[0];
ok(!x.e && g && g.anh.length === 2, 'xóa hết chữ mộ phần nhưng còn ảnh thì vẫn giữ dòng');
await one(TCA, `select public.save_member_grave('A1', 'Nghĩa trang thôn Đông', '', '')`);
x = await one(TCA, PHOTOS, ['A1', ['A1/mo-2.jpg']]);
ok(!x.e && x.v?.noi_an_tang === 'Nghĩa trang thôn Đông' && x.v?.anh.length === 1, 'bỏ một ảnh, giữ chữ mộ phần');
x = await remove(TCA, 'A1/mo-1.jpg');
ok(!x.e && x.rows.length === 1, 'trưởng chi xóa tệp ảnh mộ trong chi');
x = await remove(TCA, 'B1/mo-1.jpg');
ok(!x.e && x.rows.length === 0, 'trưởng chi không xóa tệp ảnh mộ ngoài chi');
x = await one(TCA, PHOTOS, ['A1', ['A1/mo-2.jpg']]);
ok(!x.e, 'gửi lại ảnh đang có thì không cần kiểm lại kho');
await one(TCA, `select public.save_member_grave('A1', '', '', '')`);
x = await one(TCA, PHOTOS, ['A1', []]);
g = (await sys(`select count(*)::int as n from public.member_graves where member_id = 'A1'`)).rows[0];
ok(!x.e && x.v === null && g.n === 0, 'hết chữ và hết ảnh thì xóa dòng mộ phần');
x = await as(MEMA, `select member_id, anh from public.member_graves`);
ok(!x.e, 'mọi người đã duyệt đọc được cột ảnh mộ');

// =================== 4. Tộc ước ===================
x = await one(MEMA, `select public.clan_rules()`);
ok(!x.e && x.v?.noi_dung === '' && x.v?.id === null, 'chưa có tộc ước: trả bản trống');
x = await one(ADM, `select public.save_clan_rules($1, $2)`, ['Điều 1. Con cháu giữ gìn gia phả.', 'Họp họ ngày 10/3/2027 thông qua']);
ok(!x.e && x.v?.thong_qua === 'Họp họ ngày 10/3/2027 thông qua' && x.v?.luu_boi === 'Trưởng họ', `Admin lưu tộc ước${x.e ? ' — ' + x.e : ''}`);
for (const [ten, claims] of [['trưởng chi', TCA], ['thành viên', MEMA], ['tài khoản dùng chung', SH]]) {
  x = await one(claims, `select public.save_clan_rules('Phá', '')`);
  ok(Boolean(x.e), `${ten} không sửa tộc ước`);
}
x = await one(SH, `select public.clan_rules()`);
ok(!x.e && x.v?.noi_dung.startsWith('Điều 1'), 'tài khoản dùng chung đọc được tộc ước');
x = await one(NEW, `select public.clan_rules()`);
ok(!x.e && x.v === null, 'người chưa duyệt không đọc tộc ước');
await one(ADM, `select public.save_clan_rules($1, $2)`, ['Điều 1. Con cháu giữ gìn gia phả.', 'Họp họ ngày 10/3/2027 thông qua']);
await one(ADM, `select public.save_clan_rules($1, $2)`, ['Điều 1. Con cháu giữ gìn gia phả.\nĐiều 2. Giỗ Tổ ngày 10 tháng Hai.', 'Họp họ ngày 10/3/2027 thông qua']);
x = await one(ADM, `select jsonb_array_length(public.clan_rules_versions())`);
ok(!x.e && x.v === 2, 'lưu nội dung giống hệt thì không thêm bản; sửa thì thêm bản');
x = await one(TCA, `select public.clan_rules_versions()`);
ok(Boolean(x.e), 'chỉ Admin xem các bản cũ của tộc ước');
x = await one(ADM, `select public.save_clan_rules($1, '')`, ['x'.repeat(20001)]);
ok(Boolean(x.e), 'tộc ước quá 20.000 ký tự bị từ chối');
for (let i = 0; i < 35; i++) await one(ADM, `select public.save_clan_rules($1, '')`, [`Bản ${i}`]);
x = await sys(`select count(*)::int as n from public.clan_rules`);
ok(x.rows[0].n === 30, 'giữ 30 bản tộc ước gần nhất');
x = await as(ADM, `select * from public.clan_rules`);
ok(Boolean(x.e) || x.rows.length === 0, 'không đọc thẳng bảng clan_rules');

// =================== 5. Chạy lại schema.sql ===================
await db.exec(readSchema());
await db.exec(mig101);
x = await one(MEMA, `select public.clan_rules() ->> 'noi_dung'`);
ok(x.v === 'Bản 34', 'chạy lại schema.sql: tộc ước còn nguyên');
s = await seen(ADM);
ok(s && s.has(N_ADM.id), 'chạy lại schema.sql: tin họ còn nguyên');
x = await post(MEMB, { loai: 'khac', tieu_de: 'Sau khi chạy lại' });
ok(Boolean(x.e), 'chạy lại schema.sql: giới hạn 20 tin chờ vẫn giữ');
x = await one(ADM, `select public.schema_version()`);
ok(x.v >= 20261222, 'phiên bản database từ 20261222');

await finish();
