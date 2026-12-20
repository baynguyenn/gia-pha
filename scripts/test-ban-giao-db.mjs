// Test phần "Bàn giao và tình trạng hệ thống" + "trưởng chi ghi lời các cụ"
// trên Postgres cục bộ (PGlite), KHÔNG đụng Supabase thật:
//   - record_backup(): chỉ máy sao lưu (SQL Editor / khóa service) ghi được,
//     giữ 100 dòng gần nhất mỗi loại; người dùng app không đọc thẳng backup_log;
//   - system_status(): chỉ Admin xem; đếm Admin, tài khoản, sao lưu gần nhất;
//   - trưởng chi ghi, sửa, xóa bài kể của người trong chi (không ngoài chi),
//     tải, xóa ghi âm <mã người trong chi>/audio-*;
//   - chạy lại schema.sql không mất nhật ký sao lưu.
// Chạy: node scripts/test-ban-giao-db.mjs
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createDb, readSchema } from './pg-harness.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const mig101 = readFileSync(join(root, 'supabase/migrations/101_quy_ho.sql'), 'utf8');

const { db, sys, as, one, who, ok, finish } = await createDb({ schema: false });
// Vai trò service_role như trên Supabase (khóa service của máy sao lưu ảnh):
// tạo trước rồi mới chạy schema.sql để khối "grant ... to service_role" chạy.
await db.exec(`create role service_role;
grant usage on schema public, auth, storage to service_role;
grant execute on all functions in schema auth to service_role;`);
await db.exec(readSchema());
await db.exec(mig101);
const asService = async (sql, params) => {
  await db.exec(`reset role; select set_config('request.jwt.claims', '{"role":"service_role"}', false); set role service_role;`);
  try {
    return { rows: (await db.query(sql, params)).rows };
  } catch (e) {
    return { e: e.message };
  } finally {
    await db.exec('reset role');
  }
};

const U = {
  ADM: '00000000-0000-0000-0000-0000000000f1',
  ADM2: '00000000-0000-0000-0000-0000000000f2',
  TCA: '00000000-0000-0000-0000-0000000000f3',
  MEMA: '00000000-0000-0000-0000-0000000000f4',
  SH: '00000000-0000-0000-0000-0000000000f5',
  NEW: '00000000-0000-0000-0000-0000000000f6',
};
await db.exec(`
insert into public.members (id, ho_ten, vai_tro, gioi_tinh, doi, id_bo, trang_thai, nam_sinh) values
 ('T',  'CỤ TỔ',  'xuat_dinh', 'Nam', 1, '',  'da_mat', ''),
 ('A',  'GỐC A',  'xuat_dinh', 'Nam', 2, 'T', 'con_song', '1935'),
 ('A1', 'CHÁU A', 'xuat_dinh', 'Nam', 3, 'A', 'con_song', '1960'),
 ('B',  'GỐC B',  'xuat_dinh', 'Nam', 2, 'T', 'con_song', '1938'),
 ('B1', 'CHÁU B', 'xuat_dinh', 'Nam', 3, 'B', 'con_song', '1962');
insert into auth.users (id, email, raw_user_meta_data) values
 ('${U.ADM}',  'admin@ho.vn',  '{"full_name":"Trưởng họ"}'),
 ('${U.ADM2}', 'admin2@ho.vn', '{"full_name":"Phó họ"}'),
 ('${U.TCA}',  'tca@ho.vn',    '{"full_name":"Trưởng chi A"}'),
 ('${U.MEMA}', 'mema@ho.vn',   '{"full_name":"Cháu chi A"}'),
 ('${U.SH}',   'chung@ho.vn',  '{}'),
 ('${U.NEW}',  'moi@ho.vn',    '{"full_name":"Người mới"}');
select public.bootstrap_admin('admin@ho.vn');`);
const ADM = who(U.ADM);
const ADM2 = who(U.ADM2);
const TCA = who(U.TCA);
const MEMA = who(U.MEMA);
const SH = who(U.SH);
const NEW = who(U.NEW);
await as(ADM, `select public.approve_account($1, 'A')`, [U.TCA]);
await as(ADM, `select public.set_account_role($1, 'truong_chi', '{A}')`, [U.TCA]);
await as(ADM, `select public.approve_account($1, 'A1')`, [U.MEMA]);
await as(ADM, `select public.set_account_shared($1, true)`, [U.SH]);
ok((await one(TCA, `select public.my_role()`)).v === 'truong_chi', 'dựng trưởng chi A');
ok((await one(SH, `select public.is_shared_account()`)).v === true, 'dựng tài khoản dùng chung');

// ---- 1. Nhật ký sao lưu ----
const RECORD = `select public.record_backup($1, $2, $3, $4)`;
const record = (claims, loai, kq, byte = 0, note = '') =>
  claims === 'sys'
    ? sys(RECORD, [loai, kq, byte, note]).then(() => ({}), (e) => ({ e: e.message }))
    : claims === 'service'
      ? asService(RECORD, [loai, kq, byte, note])
      : as(claims, RECORD, [loai, kq, byte, note]);

let x = await record('sys', 'database', 'ok', 123456, 'lần 1');
ok(!x.e, `SQL Editor / psql của máy sao lưu ghi được nhật ký${x.e ? ' — ' + x.e : ''}`);
x = await record('service', 'anh', 'ok', 999, 'ảnh lần 1');
ok(!x.e, `khóa service ghi được nhật ký sao lưu ảnh${x.e ? ' — ' + x.e : ''}`);
for (const [ten, claims] of [['Admin', ADM], ['trưởng chi', TCA], ['thành viên', MEMA], ['người lạ', null]]) {
  x = await record(claims, 'database', 'ok', 1);
  ok(Boolean(x.e), `${ten} không ghi được nhật ký sao lưu`);
}
x = await record('sys', 'video', 'ok');
ok(Boolean(x.e), 'loại sao lưu lạ bị từ chối');
x = await record('sys', 'database', 'tot');
ok(Boolean(x.e), 'kết quả sao lưu lạ bị từ chối');
x = await record('sys', 'database', 'ok', -50, 'x'.repeat(900));
const neg = (await sys(`select dung_luong, length(ghi_chu) as l from public.backup_log order by id desc limit 1`)).rows[0];
ok(!x.e && Number(neg.dung_luong) === 0 && neg.l === 500, 'dung lượng âm thành 0, ghi chú cắt còn 500 ký tự');
x = await as(ADM, `select * from public.backup_log`);
ok(Boolean(x.e), 'Admin không đọc thẳng bảng backup_log (xem qua system_status)');
for (let i = 0; i < 210; i++) await record('sys', 'database', 'ok', i);
const kept = (await sys(`select loai, count(*)::int as n from public.backup_log group by loai order by loai`)).rows;
ok(kept.length === 2 && kept[0].n === 1 && kept[1].n === 100,
  `mỗi loại giữ 100 dòng gần nhất, không đẩy mất loại kia (${JSON.stringify(kept)})`);
await record('sys', 'database', 'loi', 0, 'pg_dump lỗi');

// ---- 2. Tình trạng hệ thống ----
x = await one(ADM, `select public.system_status()`);
let st = x.v;
ok(!x.e && st?.phien_ban === (await one(ADM, `select public.schema_version()`)).v, `Admin xem tình trạng hệ thống${x.e ? ' — ' + x.e : ''}`);
ok(Array.isArray(st?.admins) && st.admins.length === 1 && st.admins[0].la_toi === true && st.admins[0].email === 'admin@ho.vn',
  'đếm đúng 1 Admin, đánh dấu chính mình');
ok(st?.tai_khoan?.truong_chi === 1 && st?.tai_khoan?.thanh_vien === 1 && st?.tai_khoan?.dung_chung === 1 && st?.tai_khoan?.cho_duyet === 2,
  `đếm tài khoản theo vai trò (${JSON.stringify(st?.tai_khoan)})`);
ok(st?.sao_luu?.database?.gan_nhat?.ket_qua === 'loi' && st?.sao_luu?.database?.gan_nhat?.ghi_chu === 'pg_dump lỗi',
  'lần sao lưu database gần nhất là lần lỗi');
ok(Number(st?.sao_luu?.database?.lan_duoc?.dung_luong) === 209, 'lần sao lưu database được gần nhất vẫn tìm ra');
ok(st?.sao_luu?.anh?.gan_nhat?.ket_qua === 'ok' && Number(st?.sao_luu?.anh?.lan_duoc?.dung_luong) === 999, 'sao lưu ảnh gần nhất');
ok(st?.so_nguoi === 5 && typeof st?.kho?.so_tep === 'number', 'có số người trên cây và dung lượng kho');
for (const [ten, claims] of [['trưởng chi', TCA], ['thành viên', MEMA], ['tài khoản dùng chung', SH], ['người chưa duyệt', NEW], ['người lạ', null]]) {
  x = await one(claims, `select public.system_status()`);
  ok(Boolean(x.e), `${ten} không xem được tình trạng hệ thống`);
}
await as(ADM, `select public.approve_account($1, '')`, [U.ADM2]);
await as(ADM, `select public.set_account_role($1, 'admin', '{}')`, [U.ADM2]);
st = (await one(ADM2, `select public.system_status()`)).v;
ok(st?.admins?.length === 2 && st.admins.filter((a) => a.la_toi).length === 1, 'thêm Admin thứ hai: đếm 2 Admin');
await sys(`delete from public.backup_log`);
st = (await one(ADM, `select public.system_status()`)).v;
ok(st?.sao_luu?.database?.gan_nhat === null && st?.sao_luu?.anh?.lan_duoc === null, 'chưa sao lưu lần nào: trả null');

// ---- 3. Trưởng chi ghi lời các cụ trong chi ----
const addStory = (claims, memberId, audio = '') =>
  as(claims, `insert into public.member_stories (member_id, title, content, audio_url) values ($1, 'Chuyện xưa', 'Cụ kể...', $2) returning id`, [memberId, audio]);
x = await addStory(TCA, 'A');
const SA = x.rows?.[0]?.id;
ok(!x.e && SA, `trưởng chi thêm bài kể cho cụ trong chi${x.e ? ' — ' + x.e : ''}`);
x = await addStory(TCA, 'A', 'A/audio-1.webm');
ok(!x.e, 'trưởng chi thêm bài kể kèm ghi âm trong thư mục của cụ');
x = await addStory(TCA, 'A', 'B/audio-1.webm');
ok(Boolean(x.e), 'trưởng chi không gắn ghi âm của người khác');
x = await addStory(TCA, 'A', 'avatars/A/a.jpg');
ok(Boolean(x.e), 'trưởng chi không gắn tệp không phải ghi âm');
x = await addStory(TCA, 'B');
ok(Boolean(x.e), 'trưởng chi không thêm bài kể cho người ngoài chi');
for (const [ten, claims] of [['thành viên', MEMA], ['tài khoản dùng chung', SH], ['người chưa duyệt', NEW]]) {
  x = await addStory(claims, 'A1');
  ok(Boolean(x.e), `${ten} không thêm được bài kể`);
}
x = await addStory(ADM, 'B');
const SB = x.rows?.[0]?.id;
ok(!x.e && SB, 'Admin vẫn thêm bài kể cho mọi người');
x = await as(TCA, `update public.member_stories set content = 'Sửa lại' where id = $1 returning id`, [SA]);
ok(!x.e && x.rows.length === 1, 'trưởng chi sửa bài kể trong chi');
x = await as(TCA, `update public.member_stories set member_id = 'B' where id = $1 returning id`, [SA]);
ok(Boolean(x.e), 'trưởng chi không chuyển bài kể sang người ngoài chi');
x = await as(TCA, `update public.member_stories set content = 'Phá' where id = $1 returning id`, [SB]);
ok(!x.e && x.rows.length === 0, 'trưởng chi không sửa được bài kể ngoài chi');
x = await as(TCA, `delete from public.member_stories where id = $1 returning id`, [SB]);
ok(!x.e && x.rows.length === 0, 'trưởng chi không xóa được bài kể ngoài chi');
x = await as(MEMA, `delete from public.member_stories where id = $1 returning id`, [SA]);
ok(!x.e && x.rows.length === 0, 'thành viên không xóa được bài kể');
x = await as(MEMA, `select count(*)::int as n from public.member_stories`);
ok(!x.e && x.rows[0].n === 3, 'thành viên vẫn đọc được mọi bài kể');
x = await as(TCA, `delete from public.member_stories where id = $1 returning id`, [SA]);
ok(!x.e && x.rows.length === 1, 'trưởng chi xóa bài kể trong chi');

// ---- 4. Kho ghi âm của trưởng chi ----
const upload = (claims, name) =>
  as(claims, `insert into storage.objects (bucket_id, name, owner_id, metadata) values ('gia-pha-media', $1, $2, '{"size":100}') returning name`,
    [name, claims?.sub ?? null]);
const remove = (claims, name) =>
  as(claims, `delete from storage.objects where bucket_id = 'gia-pha-media' and name = $1 returning name`, [name]);
x = await upload(TCA, 'A1/audio-2.webm');
ok(!x.e, `trưởng chi tải ghi âm cho người trong chi${x.e ? ' — ' + x.e : ''}`);
x = await upload(TCA, 'B1/audio-2.webm');
ok(Boolean(x.e), 'trưởng chi không tải ghi âm vào thư mục người ngoài chi');
x = await upload(TCA, 'A1/photo-2.jpg');
ok(Boolean(x.e), 'trưởng chi không tải ảnh tư liệu (chỉ Admin)');
x = await upload(TCA, 'A1/x/audio-2.webm');
ok(Boolean(x.e), 'trưởng chi không tải vào thư mục con lạ');
x = await upload(MEMA, 'A1/audio-3.webm');
ok(Boolean(x.e), 'thành viên không tải ghi âm bài kể');
await upload(ADM, 'B1/audio-9.webm');
x = await remove(TCA, 'B1/audio-9.webm');
ok(!x.e && x.rows.length === 0, 'trưởng chi không xóa ghi âm ngoài chi');
x = await remove(MEMA, 'A1/audio-2.webm');
ok(!x.e && x.rows.length === 0, 'thành viên không xóa ghi âm');
x = await remove(TCA, 'A1/audio-2.webm');
ok(!x.e && x.rows.length === 1, 'trưởng chi xóa ghi âm trong chi');

// ---- 5. Chạy lại schema.sql không mất dữ liệu ----
await record('sys', 'anh', 'ok', 777, 'trước khi chạy lại');
await db.exec(readSchema());
await db.exec(mig101);
st = (await one(ADM, `select public.system_status()`)).v;
ok(Number(st?.sao_luu?.anh?.lan_duoc?.dung_luong) === 777, 'chạy lại schema.sql + 101: nhật ký sao lưu vẫn còn');
x = await addStory(TCA, 'B');
ok(Boolean(x.e), 'chạy lại schema.sql: trưởng chi vẫn không ghi bài kể ngoài chi');
x = await addStory(TCA, 'A1');
ok(!x.e, 'chạy lại schema.sql: trưởng chi vẫn ghi bài kể trong chi');

await finish();
