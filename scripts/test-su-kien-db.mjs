// Test "Sự kiện & Album" (bảng family_events, event_photos, các hàm ở mục
// 5.11 và policy kho ảnh thư mục su-kien/) trên Postgres cục bộ (PGlite),
// KHÔNG đụng Supabase thật:
//   - ai tạo, sửa, xóa sự kiện; kiểm tên, năm, loại;
//   - ai tải tệp vào su-kien/<mã sự kiện>/, ai xóa tệp;
//   - Admin, trưởng chi đăng ảnh hiện ngay; Thành viên gửi chờ duyệt;
//   - ai thấy ảnh chờ duyệt, ai duyệt (trưởng chi chỉ trong chi);
//   - tài khoản dùng chung chỉ xem; không ai ghi thẳng bảng;
//   - chạy lại schema.sql không mất dữ liệu.
// Chạy: node scripts/test-su-kien-db.mjs
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createDb, readSchema } from './pg-harness.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const mig101 = readFileSync(join(root, 'supabase/migrations/101_quy_ho.sql'), 'utf8');

const { db, sys, as, one, who, ok, finish } = await createDb();
await db.exec(mig101);

const U = {
  ADM: '00000000-0000-0000-0000-0000000000e1',
  TCA: '00000000-0000-0000-0000-0000000000e2',
  TCB: '00000000-0000-0000-0000-0000000000e3',
  MEMA: '00000000-0000-0000-0000-0000000000e4',
  MEMB: '00000000-0000-0000-0000-0000000000e5',
  SH: '00000000-0000-0000-0000-0000000000e6',
  NEW: '00000000-0000-0000-0000-0000000000e7',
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
ok((await one(MEMA, `select public.my_member_id()`)).v === 'A1', 'dựng thành viên chi A gắn với A1');
ok((await one(SH, `select public.is_shared_account()`)).v === true, 'dựng tài khoản dùng chung');

const saveEvent = (claims, p) =>
  as(claims, `select public.save_family_event($1, $2, $3, $4, $5, $6, $7) as e`, [
    p.id ?? null, p.loai ?? 'gio_to', p.ten ?? 'Giỗ Tổ', p.ngay ?? null, p.nam ?? null,
    p.dia_diem ?? '', p.mo_ta ?? '',
  ]);
const eventOf = (x) => x.rows?.[0]?.e;

// ---- 1. Tạo, sửa sự kiện ----
let x;
for (const [ten, claims] of [['thành viên', MEMA], ['tài khoản dùng chung', SH], ['người chưa duyệt', NEW], ['người lạ', null]]) {
  x = await saveEvent(claims, { nam: 2025 });
  ok(Boolean(x.e), `${ten} không tạo được sự kiện`);
}
x = await saveEvent(ADM, { ten: '  Giỗ Tổ năm Ất Tỵ  ', ngay: '2025-03-10', nam: 1990, dia_diem: 'Nhà thờ họ', mo_ta: 'Cả họ về đông đủ\r\n\r\n' });
const E1 = eventOf(x);
ok(!x.e && E1?.ten === 'Giỗ Tổ năm Ất Tỵ' && E1?.nam === 2025 && E1?.tao_boi === 'Trưởng họ',
  `Admin tạo sự kiện; năm lấy theo ngày, bỏ khoảng trắng tên${x.e ? ' — ' + x.e : ''}`);
ok(E1?.mo_ta === 'Cả họ về đông đủ', 'mô tả: đổi \\r\\n, bỏ dòng trống cuối');

const bad = [
  [{ loai: 'tiec_tung', nam: 2025 }, /Loai su kien/, 'loại lạ'],
  [{ ten: '   ', nam: 2025 }, /Phai dat ten/, 'tên trống'],
  [{ ten: 'a'.repeat(201), nam: 2025 }, /200/, 'tên dài quá 200 ký tự'],
  [{ nam: 999 }, /Nam su kien/, 'năm 999'],
  [{ nam: new Date().getFullYear() + 2 }, /Nam su kien/, 'năm quá xa trong tương lai'],
  [{ loai: 'hop_ho' }, /Phai ghi nam/, 'sự kiện không có năm'],
  [{ nam: 2025, mo_ta: 'a'.repeat(5001) }, /5000/, 'mô tả dài quá 5000 ký tự'],
  [{ nam: 2025, dia_diem: 'a'.repeat(301) }, /300/, 'địa điểm dài quá 300 ký tự'],
];
for (const [p, re, ten] of bad) {
  x = await saveEvent(ADM, p);
  ok(Boolean(x.e) && re.test(x.e), `từ chối ${ten} (${x.e ?? 'không lỗi'})`);
}
x = await saveEvent(ADM, { loai: 'tu_lieu', ten: 'Gia phả gốc chữ Hán' });
const TL = eventOf(x);
ok(!x.e && TL?.nam === null, 'tư liệu dòng họ không cần năm');
x = await saveEvent(ADM, { ten: 'ạ'.repeat(200), nam: new Date().getFullYear() + 1 });
ok(!x.e, 'tên đúng 200 ký tự có dấu, năm sau (sự kiện sắp tới) vẫn lưu được');

x = await saveEvent(TCA, { loai: 'hop_ho', ten: 'Họp chi A', nam: 2024 });
const EA = eventOf(x);
ok(!x.e && EA?.tao_boi === 'Trưởng chi A', 'trưởng chi tạo được sự kiện');
x = await saveEvent(TCB, { id: EA?.id, loai: 'hop_ho', ten: 'Chi B sửa', nam: 2024 });
ok(Boolean(x.e) && /nguoi tao/.test(x.e), 'trưởng chi khác không sửa được sự kiện của trưởng chi A');
x = await saveEvent(TCA, { id: E1?.id, ten: 'Trưởng chi sửa', nam: 2025 });
ok(Boolean(x.e), 'trưởng chi không sửa được sự kiện Admin tạo');
x = await saveEvent(TCA, { id: EA?.id, loai: 'hop_ho', ten: 'Họp chi A mùa xuân', nam: 2024 });
ok(!x.e && eventOf(x)?.ten === 'Họp chi A mùa xuân', 'trưởng chi sửa được sự kiện mình tạo');
x = await saveEvent(ADM, { id: EA?.id, loai: 'hop_ho', ten: 'Họp chi A (Admin sửa)', nam: 2024 });
ok(!x.e && eventOf(x)?.sua_boi === 'Trưởng họ' && eventOf(x)?.tao_boi === 'Trưởng chi A',
  'Admin sửa được mọi sự kiện, giữ tên người tạo');
x = await saveEvent(ADM, { id: '00000000-0000-0000-0000-000000000999', nam: 2025 });
ok(Boolean(x.e) && /Khong co su kien/.test(x.e), 'sửa sự kiện không có: báo lỗi');

const countEvents = async (claims) => {
  const r = await as(claims, `select count(*)::int as n from public.family_events`);
  return r.e ? -1 : r.rows[0].n;
};
const total = Number((await sys(`select count(*)::int as n from public.family_events`)).rows[0].n);
for (const [ten, claims] of [['thành viên', MEMA], ['tài khoản dùng chung', SH], ['trưởng chi', TCB]]) {
  ok((await countEvents(claims)) === total, `${ten} xem được mọi sự kiện`);
}
ok((await countEvents(NEW)) <= 0, 'người chưa duyệt không xem được sự kiện');
ok((await countEvents(null)) <= 0, 'người lạ không xem được sự kiện');
x = await as(ADM, `insert into public.family_events (ten, nam) values ('chen ngang', 2020)`);
ok(Boolean(x.e), 'không ai ghi thẳng vào bảng family_events');

// ---- 2. Tải tệp vào kho ----
const upload = (claims, name, size = 1000) =>
  as(claims, `insert into storage.objects (bucket_id, name, owner_id, metadata) values ('gia-pha-media', $1, $2, $3) returning name`,
    [name, claims?.sub ?? null, JSON.stringify({ size })]);
const dir = (ev) => `su-kien/${ev.id}`;
x = await upload(MEMA, `${dir(E1)}/mema-1.jpg`);
ok(!x.e, `thành viên tải được tệp vào thư mục sự kiện${x.e ? ' — ' + x.e : ''}`);
x = await upload(MEMA, 'su-kien/00000000-0000-0000-0000-000000000999/x.jpg');
ok(Boolean(x.e), 'không tải được vào thư mục của sự kiện không có');
x = await upload(MEMA, `${dir(E1)}/con/x.jpg`);
ok(Boolean(x.e), 'không tải được vào thư mục con');
x = await upload(MEMA, 'su-kien/x.jpg');
ok(Boolean(x.e), 'không tải được thẳng vào su-kien/');
x = await upload(SH, `${dir(E1)}/sh.jpg`);
ok(Boolean(x.e), 'tài khoản dùng chung không tải được tệp');
x = await upload(NEW, `${dir(E1)}/new.jpg`);
ok(Boolean(x.e), 'người chưa duyệt không tải được tệp');
x = await upload(MEMA, 'A1/photo.jpg');
ok(Boolean(x.e), 'thành viên vẫn không tải được vào kho tư liệu của từng người');
for (const f of ['adm-1.jpg', 'adm-1-nho.jpg', 'adm-2.jpg']) await upload(ADM, `${dir(E1)}/${f}`, 200000);
await upload(TCA, `${dir(E1)}/tca-1.jpg`);
await upload(TCA, `${dir(EA)}/tca-a.jpg`);
await upload(MEMA, `${dir(E1)}/mema-1-nho.jpg`);
await upload(MEMA, `${dir(E1)}/mema-2.jpg`);
await upload(MEMA, `${dir(E1)}/mema-mo-coi.jpg`);
await upload(MEMB, `${dir(E1)}/memb-1.jpg`);

// ---- 3. Đăng ảnh ----
const addPhoto = (claims, ev, url, nho = '', chu = '', nguoi = []) =>
  as(claims, `select public.add_event_photo($1, $2, $3, $4, $5) as p`, [ev.id, url, nho, chu, nguoi]);
const photoOf = (r) => r.rows?.[0]?.p;
x = await addPhoto(ADM, E1, `${dir(E1)}/adm-1.jpg`, `${dir(E1)}/adm-1-nho.jpg`, ' Dâng hương ', ['A1', 'A1', 'KHONG_CO', 'T']);
const P_ADM = photoOf(x);
ok(!x.e && P_ADM?.trang_thai === 'da_duyet' && P_ADM?.duyet_boi === 'Trưởng họ',
  `Admin đăng ảnh: hiện ngay${x.e ? ' — ' + x.e : ''}`);
ok(JSON.stringify(P_ADM?.nguoi_trong_anh) === '["A1","T"]', `gắn tên: bỏ trùng, bỏ mã không có trên cây (${JSON.stringify(P_ADM?.nguoi_trong_anh)})`);
ok(P_ADM?.chu_thich === 'Dâng hương', 'chú thích bỏ khoảng trắng đầu cuối');
x = await addPhoto(ADM, E1, `${dir(E1)}/adm-1.jpg`);
ok(Boolean(x.e) && /da co/.test(x.e), 'đăng lại cùng một tệp: báo trùng');
x = await addPhoto(ADM, E1, `${dir(E1)}/chua-tai.jpg`);
ok(Boolean(x.e) && /da tai len/.test(x.e), 'tệp chưa có trong kho: từ chối');
x = await addPhoto(ADM, E1, 'https://anh-la.example/x.jpg');
ok(Boolean(x.e), 'đường dẫn ngoài: từ chối');
x = await addPhoto(ADM, EA, `${dir(E1)}/adm-2.jpg`);
ok(Boolean(x.e), 'tệp nằm ở thư mục sự kiện khác: từ chối');
x = await addPhoto(ADM, E1, `${dir(E1)}/adm-2.jpg`, `${dir(E1)}/khong-co-nho.jpg`);
ok(Boolean(x.e), 'bản nhỏ chưa có trong kho: từ chối');
x = await addPhoto(ADM, E1, `${dir(E1)}/adm-2.jpg`, '', 'a'.repeat(501));
ok(Boolean(x.e) && /500/.test(x.e), 'chú thích dài quá 500 ký tự: từ chối');
x = await addPhoto(ADM, E1, `${dir(E1)}/adm-2.jpg`);
const P_ADM2 = photoOf(x);
ok(!x.e, 'Admin đăng ảnh không có bản nhỏ vẫn được');

x = await addPhoto(TCA, E1, `${dir(E1)}/tca-1.jpg`);
const P_TCA = photoOf(x);
ok(!x.e && P_TCA?.trang_thai === 'da_duyet', 'trưởng chi đăng ảnh: hiện ngay');
x = await addPhoto(TCA, EA, `${dir(EA)}/tca-a.jpg`);
const P_TCA_A = photoOf(x);
x = await addPhoto(MEMA, E1, `${dir(E1)}/mema-1.jpg`, `${dir(E1)}/mema-1-nho.jpg`, 'Cháu gửi', ['A1']);
const P_MEMA = photoOf(x);
ok(!x.e && P_MEMA?.trang_thai === 'cho_duyet' && P_MEMA?.tai_boi_member === 'A1' && P_MEMA?.duyet_boi === '',
  `thành viên gửi ảnh: chờ duyệt, ghi người gửi${x.e ? ' — ' + x.e : ''}`);
x = await addPhoto(MEMA, E1, `${dir(E1)}/mema-2.jpg`);
const P_MEMA2 = photoOf(x);
x = await addPhoto(MEMB, E1, `${dir(E1)}/memb-1.jpg`);
const P_MEMB = photoOf(x);
ok(!x.e && P_MEMB?.trang_thai === 'cho_duyet', 'thành viên chi B gửi ảnh: chờ duyệt');
x = await addPhoto(SH, E1, `${dir(E1)}/adm-2.jpg`);
ok(Boolean(x.e) && /dung chung/.test(x.e), 'tài khoản dùng chung không đăng được ảnh');
x = await addPhoto(NEW, E1, `${dir(E1)}/adm-2.jpg`);
ok(Boolean(x.e), 'người chưa duyệt không đăng được ảnh');
x = await as(ADM, `insert into public.event_photos (event_id, url) values ($1, 'su-kien/x/y.jpg')`, [E1.id]);
ok(Boolean(x.e), 'không ai ghi thẳng vào bảng event_photos');
x = await as(ADM, `update public.event_photos set chu_thich = 'sua thang'`);
ok(Boolean(x.e), 'không ai sửa thẳng bảng event_photos');

// ---- 4. Ai thấy ảnh nào ----
const seen = async (claims) => {
  const r = await as(claims, `select id from public.event_photos`);
  return r.e ? null : new Set(r.rows.map((row) => row.id));
};
const sAdm = await seen(ADM);
ok(sAdm?.has(P_MEMA.id) && sAdm?.has(P_MEMB.id), 'Admin thấy mọi ảnh chờ duyệt');
const sTca = await seen(TCA);
ok(sTca?.has(P_MEMA.id) && !sTca?.has(P_MEMB.id) && sTca?.has(P_ADM.id), 'trưởng chi A thấy ảnh chờ của chi A, không thấy của chi B');
const sTcb = await seen(TCB);
ok(!sTcb?.has(P_MEMA.id) && sTcb?.has(P_MEMB.id), 'trưởng chi B thấy ảnh chờ của chi B, không thấy của chi A');
const sMema = await seen(MEMA);
ok(sMema?.has(P_MEMA.id) && !sMema?.has(P_MEMB.id) && sMema?.has(P_TCA.id), 'thành viên thấy ảnh chờ của mình và ảnh đã duyệt');
const sSh = await seen(SH);
ok(sSh?.has(P_ADM.id) && !sSh?.has(P_MEMA.id) && !sSh?.has(P_MEMB.id), 'tài khoản dùng chung chỉ thấy ảnh đã duyệt');
const sNew = await seen(NEW);
ok(sNew === null || sNew.size === 0, 'người chưa duyệt không thấy ảnh nào');

// ---- 5. Sửa ảnh ----
const updPhoto = (claims, id, chu, nguoi = []) =>
  as(claims, `select public.update_event_photo($1, $2, $3) as p`, [id, chu, nguoi]);
x = await updPhoto(MEMA, P_MEMA.id, 'Cháu sửa', ['A1', 'B1']);
ok(!x.e && photoOf(x)?.chu_thich === 'Cháu sửa', 'thành viên sửa được ảnh của mình khi còn chờ duyệt');
x = await updPhoto(MEMB, P_MEMA.id, 'Người khác sửa');
ok(Boolean(x.e), 'thành viên khác không sửa được');
x = await updPhoto(TCB, P_MEMA.id, 'Trưởng chi B sửa');
ok(Boolean(x.e), 'trưởng chi ngoài chi không sửa được ảnh chờ');
x = await updPhoto(TCA, P_MEMA.id, 'Trưởng chi A sửa trước khi duyệt', ['A1']);
ok(!x.e, 'trưởng chi trong chi sửa được ảnh chờ trước khi duyệt');
x = await updPhoto(TCA, P_ADM.id, 'Trưởng chi sửa ảnh Admin');
ok(Boolean(x.e), 'trưởng chi không sửa được ảnh Admin đăng');
x = await updPhoto(TCA, P_TCA.id, 'Ảnh trưởng chi A', ['A']);
ok(!x.e && photoOf(x)?.nguoi_trong_anh?.[0] === 'A', 'trưởng chi sửa được ảnh mình đăng');
x = await updPhoto(SH, P_ADM.id, 'Dùng chung sửa');
ok(Boolean(x.e), 'tài khoản dùng chung không sửa được');
x = await updPhoto(ADM, P_TCA.id, 'Admin sửa', Array.from({ length: 101 }, () => 'A1'));
ok(!x.e, 'gắn trùng 101 lần một người: gộp còn 1, không bị chặn');

// ---- 6. Duyệt ảnh ----
const approve = (claims, id) => as(claims, `select public.approve_event_photo($1) as p`, [id]);
x = await approve(MEMB, P_MEMA.id);
ok(Boolean(x.e), 'thành viên không duyệt được');
x = await approve(MEMA, P_MEMA.id);
ok(Boolean(x.e), 'người gửi không tự duyệt được');
x = await approve(TCB, P_MEMA.id);
ok(Boolean(x.e), 'trưởng chi B không duyệt được ảnh do người chi A gửi');
x = await approve(TCA, P_MEMA.id);
ok(!x.e && photoOf(x)?.trang_thai === 'da_duyet' && photoOf(x)?.duyet_boi === 'Trưởng chi A',
  `trưởng chi A duyệt được ảnh do người chi A gửi${x.e ? ' — ' + x.e : ''}`);
x = await approve(TCA, P_MEMA.id);
ok(Boolean(x.e) && /da duoc duyet/.test(x.e), 'duyệt lại ảnh đã duyệt: báo lỗi');
x = await approve(TCA, P_MEMB.id);
ok(Boolean(x.e), 'trưởng chi A không duyệt được ảnh chi B');
x = await approve(SH, P_MEMB.id);
ok(Boolean(x.e), 'tài khoản dùng chung không duyệt được');
ok((await seen(SH))?.has(P_MEMA.id), 'ảnh đã duyệt: tài khoản dùng chung thấy');
x = await updPhoto(MEMA, P_MEMA.id, 'Sửa sau khi duyệt');
ok(Boolean(x.e), 'ảnh đã duyệt: người gửi (thành viên) không sửa được nữa');

// ---- 7. Xóa tệp và ảnh ----
const removeFile = async (claims, name) => {
  const r = await as(claims, `delete from storage.objects where bucket_id = 'gia-pha-media' and name = $1 returning name`, [name]);
  return r.e ? 0 : r.rows.length;
};
// Bản nhỏ không được mượn tệp của ảnh khác: xóa ảnh chờ sẽ xóa luôn tệp của
// ảnh đã duyệt.
await upload(MEMA, `${dir(E1)}/mema-muon.jpg`);
x = await addPhoto(MEMA, E1, `${dir(E1)}/mema-muon.jpg`, P_ADM.url_nho);
ok(Boolean(x.e) && /nho nay da co/.test(x.e), 'bản nhỏ trùng bản nhỏ của ảnh khác: từ chối');
x = await addPhoto(MEMA, E1, `${dir(E1)}/mema-muon.jpg`, P_ADM.url);
ok(Boolean(x.e) && /nho nay da co/.test(x.e), 'bản nhỏ trùng ảnh lớn của ảnh khác: từ chối');
x = await addPhoto(MEMA, E1, `${dir(E1)}/mema-muon.jpg`, `${dir(E1)}/mema-muon.jpg`);
ok(Boolean(x.e) && /nho nay da co/.test(x.e), 'bản nhỏ trùng chính ảnh lớn: từ chối');
// Dữ liệu cũ đã lỡ dùng chung tệp: phải được sửa MỌI ảnh dùng tệp mới xóa được.
await sys(`insert into public.event_photos (event_id, url, url_nho, trang_thai, tai_boi_uid, tai_boi_member)
           values ($1, $2, $3, 'cho_duyet', $4, 'A1')`, [E1.id, `${dir(E1)}/mema-muon.jpg`, P_ADM.url_nho, U.MEMA]);
ok((await one(MEMA, `select public.can_delete_event_file($1)`, [P_ADM.url_nho])).v === false,
  'tệp dùng chung với ảnh đã duyệt: người gửi ảnh chờ không xóa được');
ok((await removeFile(TCA, P_ADM.url_nho)) === 0, 'tệp dùng chung với ảnh Admin: trưởng chi duyệt ảnh chờ cũng không xóa được');
ok((await one(MEMA, `select public.can_delete_event_file($1)`, [`${dir(E1)}/mema-muon.jpg`])).v === true,
  'tệp riêng của ảnh chờ: người gửi vẫn xóa được');
await sys(`delete from public.event_photos where url = $1`, [`${dir(E1)}/mema-muon.jpg`]);
ok((await removeFile(MEMB, P_MEMA2.url)) === 0, 'thành viên khác không xóa được tệp ảnh chờ của người ta');
ok((await removeFile(SH, P_ADM.url)) === 0, 'tài khoản dùng chung không xóa được tệp');
ok((await removeFile(TCB, P_TCA.url)) === 0, 'trưởng chi không xóa được tệp ảnh của trưởng chi khác');
ok((await removeFile(MEMA, P_MEMA.url)) === 0, 'thành viên không xóa được tệp của ảnh đã duyệt');
ok((await removeFile(MEMB, `${dir(E1)}/mema-mo-coi.jpg`)) === 0, 'tệp chưa gắn ảnh: người khác không xóa được');
ok((await removeFile(MEMA, `${dir(E1)}/mema-mo-coi.jpg`)) === 1, 'tệp chưa gắn ảnh: người tải xóa được (dọn khi lưu hỏng)');
ok((await removeFile(TCA, P_MEMA2.url)) === 1, 'trưởng chi trong chi xóa được tệp ảnh chờ (từ chối ảnh)');
const delPhoto = (claims, id) => as(claims, `select public.delete_event_photo($1) as p`, [id]);
x = await delPhoto(MEMB, P_MEMA2.id);
ok(Boolean(x.e), 'thành viên khác không xóa được ảnh chờ');
x = await delPhoto(TCA, P_MEMA2.id);
ok(!x.e && photoOf(x)?.url === P_MEMA2.url, 'trưởng chi trong chi xóa (từ chối) được ảnh chờ');
x = await delPhoto(MEMA, P_MEMA.id);
ok(Boolean(x.e), 'thành viên không xóa được ảnh đã duyệt của mình');
await upload(MEMB, `${dir(E1)}/memb-2.jpg`);
const P_MEMB2 = photoOf(await addPhoto(MEMB, E1, `${dir(E1)}/memb-2.jpg`));
ok((await removeFile(MEMB, P_MEMB2.url)) === 1, 'người gửi xóa được tệp ảnh của mình khi còn chờ (rút ảnh)');
x = await delPhoto(MEMB, P_MEMB2.id);
ok(!x.e, 'người gửi rút được ảnh còn chờ duyệt');
ok((await removeFile(ADM, P_ADM2.url)) === 1, 'Admin xóa được mọi tệp');
x = await delPhoto(ADM, P_ADM2.id);
ok(!x.e, 'Admin xóa được mọi ảnh');

// ---- 8. Xóa sự kiện ----
const delEvent = (claims, id) => as(claims, `select public.delete_family_event($1) as f`, [id]);
x = await delEvent(MEMA, EA.id);
ok(Boolean(x.e), 'thành viên không xóa được sự kiện');
x = await delEvent(TCA, E1.id);
ok(Boolean(x.e), 'trưởng chi không xóa được sự kiện Admin tạo');
x = await delEvent(TCB, EA.id);
ok(Boolean(x.e), 'trưởng chi không xóa được sự kiện người khác tạo');
x = await delEvent(TCA, EA.id);
ok(Boolean(x.e) && /xoa het anh/.test(x.e), 'trưởng chi chưa xóa được sự kiện mình tạo khi còn ảnh');
ok((await removeFile(TCA, P_TCA_A.url)) === 1, 'trưởng chi xóa được tệp ảnh mình đăng');
x = await delPhoto(TCA, P_TCA_A.id);
x = await delEvent(TCA, EA.id);
ok(!x.e, `trưởng chi xóa được sự kiện mình tạo khi đã hết ảnh${x.e ? ' — ' + x.e : ''}`);
x = await delEvent(ADM, E1.id);
const files = x.rows?.[0]?.f ?? [];
ok(!x.e && files.includes(P_ADM.url) && files.includes(P_ADM.url_nho) && files.includes(P_MEMB.url),
  `Admin xóa sự kiện còn ảnh: trả về các tệp để dọn (${files.length} tệp)`);
const left = Number((await sys(`select count(*)::int as n from public.event_photos where event_id = $1`, [E1.id])).rows[0].n);
ok(left === 0, 'xóa sự kiện: ảnh của sự kiện cũng mất');

// ---- 9. Dung lượng kho ----
x = await one(ADM, `select public.media_storage_usage()`);
const usage = x.v;
const expected = Number((await sys(`select coalesce(sum((metadata->>'size')::bigint), 0)::bigint as n, count(*)::int as c from storage.objects where bucket_id = 'gia-pha-media'`)).rows[0].n);
ok(!x.e && Number(usage?.dung_luong) === expected && usage?.so_tep > 0, `Admin xem dung lượng kho (${usage?.dung_luong} byte, ${usage?.so_tep} tệp)`);
x = await one(TCA, `select public.media_storage_usage()`);
ok(Boolean(x.e), 'trưởng chi không xem dung lượng kho');

// ---- 10. Chạy lại schema.sql không mất dữ liệu ----
await upload(ADM, `${dir(TL)}/sac-phong.jpg`);
await addPhoto(ADM, TL, `${dir(TL)}/sac-phong.jpg`, '', 'Sắc phong');
await db.exec(readSchema());
await db.exec(mig101);
x = await as(MEMA, `select e.ten, count(p.id)::int as n from public.family_events e left join public.event_photos p on p.event_id = e.id where e.id = $1 group by e.ten`, [TL.id]);
ok(!x.e && x.rows[0]?.n === 1 && x.rows[0]?.ten === 'Gia phả gốc chữ Hán', 'chạy lại schema.sql + 101: sự kiện và ảnh vẫn còn');
x = await saveEvent(MEMA, { nam: 2025 });
ok(Boolean(x.e), 'chạy lại schema.sql: thành viên vẫn không tạo được sự kiện');
x = await upload(SH, `${dir(TL)}/sh-2.jpg`);
ok(Boolean(x.e), 'chạy lại schema.sql: tài khoản dùng chung vẫn không tải được tệp');

// ---- 11. Tệp của ảnh chờ duyệt: ai đọc được, và không tráo được sau duyệt ----
// (rà soát 12/2026) Trước đây mọi tài khoản đã duyệt liệt kê / lấy link ký
// được tệp của ảnh đang chờ; người gửi xóa tệp lớn lúc còn chờ rồi tải tệp
// khác vào đúng đường dẫn cũ sau khi ảnh được duyệt.
const readable = async (claims, name) => {
  const r = await as(claims, `select name from storage.objects where bucket_id = 'gia-pha-media' and name = $1`, [name]);
  return r.e ? false : r.rows.length === 1;
};
const F_LON = `${dir(TL)}/trao-lon.jpg`;
const F_NHO = `${dir(TL)}/trao-nho.jpg`;
x = await upload(MEMA, F_LON);
ok(!x.e, `người gửi tải tệp lớn (insert … returning qua policy đọc)${x.e ? ' — ' + x.e : ''}`);
await upload(MEMA, F_NHO);
ok(await readable(MEMA, F_LON), 'tệp chưa gắn ảnh: người tải đọc được');
ok(!(await readable(MEMB, F_LON)) && !(await readable(TCA, F_LON)) && !(await readable(SH, F_LON)),
  'tệp chưa gắn ảnh: người khác (thành viên, trưởng chi, tài khoản dùng chung) không đọc được');
const P_TRAO = photoOf(await addPhoto(MEMA, TL, F_LON, F_NHO, 'Ảnh sẽ bị tráo'));
ok(P_TRAO?.trang_thai === 'cho_duyet', 'thành viên gửi ảnh: chờ duyệt');
ok((await readable(MEMA, F_LON)) && (await readable(MEMA, F_NHO)), 'ảnh chờ: người gửi đọc được cả hai tệp');
ok((await readable(TCA, F_LON)) && (await readable(ADM, F_NHO)), 'ảnh chờ: trưởng chi của người gửi và Admin đọc được tệp');
ok(!(await readable(MEMB, F_LON)) && !(await readable(MEMB, F_NHO)), 'ảnh chờ: thành viên chi khác KHÔNG đọc được tệp');
ok(!(await readable(TCB, F_LON)), 'ảnh chờ: trưởng chi khác KHÔNG đọc được tệp');
ok(!(await readable(SH, F_LON)) && !(await readable(SH, F_NHO)), 'ảnh chờ: tài khoản dùng chung KHÔNG đọc được tệp');
ok(!(await readable(NEW, P_ADM.url)) && !(await readable(null, P_ADM.url)), 'người chưa duyệt, người lạ không đọc được kho');
const liet = await as(SH, `select count(*)::int as n from storage.objects where name like 'su-kien/%' and name like '%trao-%'`);
ok(!liet.e && liet.rows[0].n === 0, 'liệt kê thư mục sự kiện: không lộ tên tệp ảnh đang chờ');
// Tải đè lên tên tệp đang được một ảnh dùng: từ chối (kể cả khi tệp còn đó).
ok((await removeFile(MEMA, F_LON)) === 1, 'người gửi xóa được tệp lớn của ảnh mình đang chờ');
x = await upload(MEMA, F_LON);
ok(Boolean(x.e), 'tải tệp khác vào đường dẫn của ảnh đang chờ: từ chối');
x = await upload(MEMB, F_LON);
ok(Boolean(x.e), 'người khác cũng không chiếm được đường dẫn đó');
// Duyệt khi thiếu tệp lớn: từ chối, ảnh vẫn chờ.
x = await approve(TCA, P_TRAO.id);
ok(Boolean(x.e) && /khong con trong kho/.test(x.e), 'duyệt ảnh đã mất tệp lớn: từ chối');
x = await sys(`select trang_thai from public.event_photos where id = $1`, [P_TRAO.id]);
ok(x.rows[0].trang_thai === 'cho_duyet', 'ảnh mất tệp vẫn ở trạng thái chờ');
// Admin đặt lại tệp (Admin toàn quyền kho) rồi duyệt được.
x = await upload(ADM, F_LON);
ok(!x.e, `Admin tải lại được tệp vào đường dẫn cũ${x.e ? ' — ' + x.e : ''}`);
ok((await removeFile(MEMA, F_NHO)) === 1, 'người gửi xóa tệp nhỏ lúc ảnh còn chờ');
x = await approve(TCA, P_TRAO.id);
ok(Boolean(x.e) && /khong con trong kho/.test(x.e), 'duyệt ảnh đã mất tệp nhỏ: từ chối');
await upload(ADM, F_NHO);
x = await approve(TCA, P_TRAO.id);
ok(!x.e && photoOf(x)?.trang_thai === 'da_duyet', `đủ tệp thì duyệt được${x.e ? ' — ' + x.e : ''}`);
ok((await readable(SH, F_LON)) && (await readable(MEMB, F_NHO)), 'ảnh đã duyệt: mọi tài khoản đã duyệt đọc được tệp');
ok((await removeFile(MEMA, F_LON)) === 0, 'ảnh đã duyệt: người gửi không xóa được tệp nữa');
x = await upload(MEMA, F_LON);
ok(Boolean(x.e), 'ảnh đã duyệt: người gửi không tải đè được tệp');
// ---- 12. Hạn mức tải lên mỗi ngày của một tài khoản ----
const nhoi = (uid, n, size, luc = 'now()') => sys(
  `insert into storage.objects (bucket_id, name, owner_id, metadata, created_at)
   select 'gia-pha-media', 'su-kien/${TL.id}/nhoi-' || $1 || '-' || g || '.jpg', $1, $2::jsonb, ${luc}
     from generate_series(1, $3) g`, [uid, JSON.stringify({ size }), n]);
await nhoi(U.MEMB, 598, 1000);
x = await upload(MEMB, `${dir(TL)}/memb-599.jpg`);
ok(!x.e, `dưới 600 tệp trong 24 giờ: còn tải được${x.e ? ' — ' + x.e : ''}`);
await upload(MEMB, `${dir(TL)}/memb-600.jpg`);
x = await upload(MEMB, `${dir(TL)}/memb-601.jpg`);
ok(Boolean(x.e), 'đủ 600 tệp trong 24 giờ: không tải thêm được vào su-kien/');
x = await as(MEMB, `insert into storage.objects (bucket_id, name, owner_id) values ('gia-pha-media', 'avatars/A1/q.jpg', $1)`, [U.MEMB]);
ok(Boolean(x.e), 'đủ hạn mức: cũng không tải thêm được vào avatars/');
x = await upload(MEMA, `${dir(TL)}/mema-con-han-muc.jpg`);
ok(!x.e, `hạn mức tính riêng từng tài khoản${x.e ? ' — ' + x.e : ''}`);
await sys(`update storage.objects set created_at = now() - interval '25 hours' where owner_id = $1`, [U.MEMB]);
x = await upload(MEMB, `${dir(TL)}/memb-hom-sau.jpg`);
ok(!x.e, `tệp tải quá 24 giờ trước không tính vào hạn mức${x.e ? ' — ' + x.e : ''}`);
await sys(`delete from storage.objects where owner_id = $1`, [U.MEMB]);
await nhoi(U.MEMB, 3, 110 * 1024 * 1024);
x = await upload(MEMB, `${dir(TL)}/memb-qua-dung-luong.jpg`);
ok(Boolean(x.e), 'quá 300 MB trong 24 giờ: không tải thêm được');
await nhoi(U.ADM, 700, 1000);
x = await upload(ADM, `${dir(TL)}/adm-701.jpg`);
ok(!x.e, `Admin không bị hạn mức${x.e ? ' — ' + x.e : ''}`);
await sys(`delete from storage.objects where name like '%/nhoi-%'`);

// Ảnh đại diện và tệp ngoài su-kien/ không đổi cách đọc.
await sys(`insert into storage.objects (bucket_id, name) values ('gia-pha-media', 'avatars/A1/x.jpg')`);
ok((await readable(SH, 'avatars/A1/x.jpg')) && (await readable(MEMB, 'avatars/A1/x.jpg')), 'tệp ngoài su-kien/: mọi tài khoản đã duyệt vẫn đọc được');

await finish();
