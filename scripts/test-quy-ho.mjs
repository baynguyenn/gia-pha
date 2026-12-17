// Test migration 101_quy_ho.sql (sổ quỹ họ, giai đoạn 1) trên Postgres cục
// bộ bằng PGlite — KHÔNG đụng Supabase thật. Dựng môi trường giống Supabase
// tối thiểu (như test-tai-khoan.mjs), chạy schema.sql + 100 + 101, rồi đóng
// vai Admin / trưởng chi / thành viên để kiểm quyền và cách tính.
// Chạy: node scripts/test-quy-ho.mjs
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { PGlite } from '@electric-sql/pglite';

const here = dirname(fileURLToPath(import.meta.url));
const read = (p) => readFileSync(join(here, '..', p), 'utf8');
const schema = read('supabase/schema.sql');
const mig100 = read('supabase/migrations/100_tai_khoan_ca_nhan.sql');
const mig101 = read('supabase/migrations/101_quy_ho.sql');

const db = new PGlite();
await db.exec(`
create role anon; create role authenticated; create schema auth;
create function auth.jwt() returns jsonb language sql stable as $$
  select coalesce(nullif(current_setting('request.jwt.claims', true), ''), '{}')::jsonb $$;
create function auth.uid() returns uuid language sql stable as $$
  select nullif(auth.jwt() ->> 'sub', '')::uuid $$;
create table auth.users (
  id uuid primary key, email text, raw_user_meta_data jsonb not null default '{}');
grant usage on schema auth to anon, authenticated;
grant execute on all functions in schema auth to anon, authenticated;
create publication supabase_realtime; create schema storage;
create table storage.buckets(id text primary key, name text, public boolean);
create table storage.objects(id serial, bucket_id text, name text, owner uuid);
create function storage.foldername(name text) returns text[] language sql as $$ select string_to_array(name,'/') $$;
alter table storage.objects enable row level security;
grant usage on schema public to anon, authenticated;
alter default privileges in schema public grant all on functions to anon, authenticated;
alter default privileges in schema public grant all on tables to anon, authenticated;
alter default privileges in schema public grant all on sequences to anon, authenticated;
grant usage on schema storage to anon, authenticated;`);

let pass = 0;
let fail = 0;
const ok = (cond, msg) => {
  if (cond) { pass++; console.log('OK  ', msg); } else { fail++; console.log('FAIL', msg); }
};

async function sys(sql, params) {
  await db.exec(`reset role; select set_config('request.jwt.claims', '', false);`);
  return db.query(sql, params);
}
async function as(claims, sql, params) {
  await db.exec(`reset role; select set_config('request.jwt.claims', '${claims ? JSON.stringify(claims) : ''}', false); set role ${claims ? 'authenticated' : 'anon'};`);
  try {
    const r = await db.query(sql, params);
    return { r, rows: r.rows };
  } catch (e) {
    return { e: e.message };
  } finally {
    await db.exec('reset role');
  }
}
// Có JWT nhưng chạy bằng quyền chủ bảng: giả lập một hàm security definer
// viết sai, để kiểm trigger chặn sửa / xóa phiếu thu.
async function asOwner(claims, sql, params) {
  await db.exec(`reset role; select set_config('request.jwt.claims', '${JSON.stringify(claims)}', false);`);
  try {
    const r = await db.query(sql, params);
    return { r, rows: r.rows };
  } catch (e) {
    return { e: e.message };
  } finally {
    await db.exec(`select set_config('request.jwt.claims', '', false)`);
  }
}
const one = async (claims, sql, params) => {
  const x = await as(claims, sql, params);
  return x.e ? { e: x.e } : { v: x.rows[0] ? Object.values(x.rows[0])[0] : undefined };
};

const U = {
  ADM: '00000000-0000-0000-0000-0000000000a1',
  TCA: '00000000-0000-0000-0000-0000000000a2', // trưởng chi gốc A
  TC2: '00000000-0000-0000-0000-0000000000a3', // trưởng chi gốc A1 (chi con trong chi A)
  TCB: '00000000-0000-0000-0000-0000000000a4', // trưởng chi gốc B
  MEM: '00000000-0000-0000-0000-0000000000a5', // thành viên, gắn với A11
  PEND: '00000000-0000-0000-0000-0000000000a6',
};
const who = (uid) => ({ sub: uid, role: 'authenticated' });
const ADM = who(U.ADM);
const TCA = who(U.TCA);
const TC2 = who(U.TC2);
const TCB = who(U.TCB);
const MEM = who(U.MEM);
const PEND = who(U.PEND);

// ---- 1. Chạy schema + 100 + 101, chạy lại không lỗi ----
let step = 'schema';
try {
  await db.exec(schema);
  step = '100';
  await db.exec(mig100);
  step = '101 lan 1';
  await db.exec(mig101);
  step = '101 lan 2';
  await db.exec(mig101);
  ok(true, 'schema + 100 + 101 chay lai nhieu lan khong loi');
} catch (e) {
  ok(false, `loi o buoc ${step}: ${e.message}`);
  console.log(`\n${pass} dat, ${fail} truot`);
  process.exit(1);
}

// ---- 2. Cây mẫu (năm 2027 để tính tuổi) + tài khoản ----
await sys(`
insert into public.members (id, ho_ten, vai_tro, gioi_tinh, doi, id_bo, id_chong, id_me, trang_thai, nam_sinh) values
 ('T',    'CỤ TỔ',   'xuat_dinh', 'Nam', 1, '',   '',   '',     'da_mat',   '1850'),
 ('A',    'GỐC A',   'xuat_dinh', 'Nam', 2, 'T',  '',   '',     'con_song', '1940'),
 ('A_V',  'VỢ A',    'vo_dau',    'Nu',  2, '',   'A',  '',     'con_song', '1945'),
 ('A1',   'A1',      'xuat_dinh', 'Nam', 3, 'A',  '',   'A_V',  'con_song', '1965'),
 ('A1_V', 'VỢ A1',   'vo_dau',    'Nu',  3, '',   'A1', '',     'con_song', '1968'),
 ('A11',  'A11',     'xuat_dinh', 'Nam', 4, 'A1', '',   'A1_V', 'con_song', '1995'),
 ('A12',  'A12',     'xuat_dinh', 'Nam', 4, 'A1', '',   'A1_V', 'con_song', '2015'),
 ('A13',  'A13',     'xuat_dinh', 'Nam', 4, 'A1', '',   'A1_V', 'con_song', ''),
 ('A2',   'A2',      'con_gai',   'Nu',  3, 'A',  '',   'A_V',  'con_song', '1968'),
 ('A3',   'A3',      'xuat_dinh', 'Nam', 3, 'A',  '',   'A_V',  'da_mat',   '1970'),
 ('B',    'GỐC B',   'xuat_dinh', 'Nam', 2, 'T',  '',   '',     'da_mat',   '1938'),
 ('B1',   'B1',      'xuat_dinh', 'Nam', 3, 'B',  '',   '',     'con_song', '12/5/1980'),
 ('B11',  'B11',     'xuat_dinh', 'Nam', 4, 'B1', '',   '',     'con_song', '2005')`);
await sys(`
insert into auth.users (id, email, raw_user_meta_data) values
 ('${U.ADM}',  'adm@ho.vn',  '{"full_name":"Trưởng họ"}'),
 ('${U.TCA}',  'tca@ho.vn',  '{"full_name":"Trưởng chi A"}'),
 ('${U.TC2}',  'tc2@ho.vn',  '{"full_name":"Trưởng chi A1"}'),
 ('${U.TCB}',  'tcb@ho.vn',  '{"full_name":"Trưởng chi B"}'),
 ('${U.MEM}',  'mem@ho.vn',  '{"full_name":"Cháu A11"}'),
 ('${U.PEND}', 'pend@ho.vn', '{"full_name":"Người chờ"}')`);
await sys(`select public.bootstrap_admin('adm@ho.vn')`);
for (const [uid, mid, roots] of [[U.TCA, 'A', '{A}'], [U.TC2, 'A1', '{A1}'], [U.TCB, 'B1', '{B}']]) {
  let r = await as(ADM, `select public.approve_account($1, $2)`, [uid, mid]);
  ok(!r.e, `admin duyet ${mid} ` + (r.e || ''));
  r = await as(ADM, `select public.set_account_role($1, 'truong_chi', $2)`, [uid, roots]);
  ok(!r.e, `admin dat truong chi ${roots} ` + (r.e || ''));
}
let x = await as(ADM, `select public.approve_account($1, 'A11')`, [U.MEM]);
ok(!x.e, 'admin duyet MEM gan A11 ' + (x.e || ''));

// ---- 3. Không ai đọc / ghi thẳng bảng ----
x = await as(ADM, `select count(*) from public.quy_dot`);
ok(!!x.e, 'admin khong doc thang bang quy_dot (chi qua RPC)');
x = await as(TCA, `insert into public.quy_phieu_thu (dot_id, ho_ten, loai, so_tien, ngay_thu) values (gen_random_uuid(), 'x', 'dinh', 1, current_date)`);
ok(!!x.e, 'khong ghi thang bang phieu thu');
x = await as(null, `select public.quy_ds_dot()`);
ok(!!x.e, 'anon khong goi duoc quy_ds_dot');
x = await as(PEND, `select public.quy_ds_dot()`);
ok(x.e && /chưa được duyệt/.test(x.e), 'nguoi cho duyet khong xem duoc so quy');
x = await as(ADM, `select public.quy_ung_vien(gen_random_uuid())`);
ok(!!x.e, 'ham noi bo quy_ung_vien khong goi duoc tu API');

// ---- 4. Admin tạo đợt theo đinh ----
const dotDinh = { ten: 'Giỗ tổ 2027', nam: 2027, ngay_le: '10/3 âm lịch', muc_moi_suat: 200000,
  cach_tinh: 'dinh', tuoi_tu: 18, tuoi_mien: 80, han_thu: '2027-04-01', ghi_chu: '' };
x = await as(TCA, `select public.quy_luu_dot($1::jsonb)`, [JSON.stringify(dotDinh)]);
ok(x.e && /Chỉ Admin/.test(x.e), 'truong chi khong tao duoc dot thu');
x = await one(ADM, `select public.quy_luu_dot($1::jsonb)`, [JSON.stringify({ ...dotDinh, tuoi_mien: 10 })]);
ok(x.e && /Tuổi không hợp lệ/.test(x.e), 'tuoi mien phai lon hon tuoi bat dau dong');
x = await one(ADM, `select public.quy_luu_dot($1::jsonb)`, [JSON.stringify(dotDinh)]);
ok(!x.e && x.v, 'admin tao dot theo dinh ' + (x.e || ''));
const D1 = x.v;

const view = async (claims, id = D1) => {
  const r = await one(claims, `select public.quy_xem_dot($1)`, [id]);
  return r.e ? { e: r.e } : r.v;
};
const ids = (rows) => rows.map((r) => r.member_id).sort().join(',');
const rowOf = (v, id) => v.dong.find((r) => r.member_id === id);

let v = await view(ADM);
ok(ids(v.dong) === 'A,A1,A11,A13,B1,B11',
  'danh sach theo dinh: dinh con song, du 18, chua ro nam sinh van dua vao: ' + ids(v.dong));
ok(rowOf(v, 'A').mien && rowOf(v, 'A').ly_do_mien === 'Từ 80 tuổi', 'A 87 tuoi duoc mien');
ok(rowOf(v, 'B1') && rowOf(v, 'B1').phai_thu === 200000, 'nam sinh dang ngay 12/5/1980 doc duoc nam');
ok(v.tong.phai_thu === 1000000 && v.tong.so_dong === 6 && v.tong.so_mien === 1,
  'tong phai thu 5 suat x 200.000 ' + JSON.stringify(v.tong));
ok(rowOf(v, 'A11').chi === 'A1' && rowOf(v, 'A').chi === 'A' && rowOf(v, 'B11').chi === 'B',
  'chi = goc gan nhat (A11 thuoc chi con A1, khong thuoc A)');
ok(v.theo_chi.length === 3 && v.theo_chi.find((c) => c.root_id === 'A1').so_dong === 3,
  'tong theo chi: 3 chi ' + JSON.stringify(v.theo_chi.map((c) => [c.root_id, c.so_dong])));
ok(v.theo_chi.find((c) => c.root_id === 'B').truong_chi === 'Trưởng chi B', 'ten truong chi tren tong theo chi');

// ---- 5. Ai thấy gì ----
v = await view(TCA);
ok(ids(v.dong) === 'A,A1,A11,A13' && v.pham_vi === 'chi', 'TCA thay dong trong chi A (gom chi con A1)');
ok(v.tong.so_dong === 6, 'TCA van thay tong ca ho');
v = await view(TCB);
ok(ids(v.dong) === 'B1,B11', 'TCB chi thay chi B');
v = await view(MEM);
ok(ids(v.dong) === 'A1,A11' && v.pham_vi === 'nha' && v.theo_chi.length === 0,
  'thanh vien chi thay nha minh (minh + bo), khong thay tong theo chi: ' + ids(v.dong));
ok(v.co_the_ghi === false, 'thanh vien khong ghi thu');
x = await one(MEM, `select public.quy_ds_dot()`);
ok(!x.e && x.v.length === 1 && x.v[0].phai_thu === 1000000, 'thanh vien xem danh sach dot + tong');

// ---- 6. Ghi thu ----
const ghi = (claims, member, ten, dinh, cd, opts = {}) => one(claims,
  `select public.quy_ghi_thu($1, $2, $3, $4, $5, $6, $7::date, $8, $9)`,
  [opts.dot || D1, member, ten, dinh, cd, opts.hinh || 'tien_mat', opts.ngay || '2026-12-01',
    opts.ghiChu || '', opts.anDanh || false]);

x = await ghi(MEM, 'A11', '', 200000, 0);
ok(x.e && /Chỉ Admin hoặc trưởng chi/.test(x.e), 'thanh vien khong ghi thu duoc');
x = await ghi(TCA, 'B1', '', 200000, 0);
ok(x.e && /Ngoài phạm vi chi/.test(x.e), 'TCA khong ghi thu cho chi B');
x = await ghi(TCA, 'A11', '', 200000, 0);
ok(!x.e && x.v.phieu.length === 1 && x.v.phieu[0].loai === 'dinh', 'TCA ghi thu A11 ' + (x.e || ''));
const phieuA11 = x.v && x.v.phieu[0].id;
x = await ghi(TCA, 'A11', '', 1, 0);
ok(x.e && /Vượt số phải thu \(còn thiếu 0\)/.test(x.e), 'khong thu qua so phai thu');
x = await ghi(TCA, 'A1', '', 250000, 0);
ok(x.e && /Vượt số phải thu/.test(x.e), 'thu du thi bao phan du ghi cong duc');
x = await ghi(TCA, 'A1', '', 200000, 50000, { hinh: 'chuyen_khoan' });
ok(!x.e && x.v.phieu.length === 2, 'mot lan thu tach 2 phieu: dinh + cong duc ' + (x.e || ''));
x = await ghi(TCA, 'A', '', 200000, 0);
ok(x.e && /được miễn/.test(x.e), 'nguoi duoc mien khong ghi tien dinh');
x = await ghi(TCA, 'A', '', 0, 500000, { anDanh: true });
ok(!x.e, 'nguoi duoc mien van ghi cong duc ' + (x.e || ''));
x = await ghi(TCA, 'A2', '', 100000, 0);
ok(x.e && /chưa có trong danh sách/.test(x.e), 'tien dinh cua nguoi ngoai danh sach bi chan');
x = await ghi(TCA, '', 'Cháu ngoại Lê Văn X', 0, 300000);
ok(!x.e, 'cong duc cua nguoi ngoai cay ' + (x.e || ''));
x = await ghi(TCA, '', 'Ai đó', 100000, 0);
ok(x.e && /người trong danh sách/.test(x.e), 'tien dinh phai gan voi nguoi');
x = await ghi(TCA, 'A13', '', 0, 0);
ok(x.e && /lớn hơn 0/.test(x.e), 'so tien 0 bi chan');
x = await ghi(TCA, 'A13', '', 100000, 0, { ngay: '2099-01-01' });
ok(x.e && /Ngày thu không hợp lệ/.test(x.e), 'ngay thu o tuong lai bi chan');
x = await ghi(TCA, 'A13', '', 100000, 0, { hinh: 'the' });
ok(x.e && /Hình thức/.test(x.e), 'hinh thuc la bi chan');

v = await view(ADM);
ok(v.tong.da_thu === 400000 && v.tong.cong_duc === 850000 && v.tong.so_du === 2 && v.tong.so_chua === 3,
  'tong sau khi thu ' + JSON.stringify(v.tong));
ok(v.tong.chuyen_khoan === 250000 && v.tong.tien_mat === 1000000, 'tach tien mat / chuyen khoan');
ok(rowOf(v, 'A1').da_dong === 200000 && rowOf(v, 'A1').cong_duc === 50000, 'dong A1: da dong + cong duc');
const cn = v.phieu.find((p) => p.ho_ten === 'Cháu ngoại Lê Văn X');
ok(cn && cn.chi === 'A' && cn.nguoi_ghi_ten === 'Trưởng chi A', 'phieu nguoi ngoai cay tinh vao chi cua nguoi ghi');
ok(v.phieu.every((p) => !('nguoi_ghi' in p)), 'khong lo ma tai khoan nguoi ghi');

v = await view(TCB);
ok(v.phieu.length === 0, 'TCB khong thay phieu chi A');
v = await view(TC2);
ok(v.phieu.some((p) => p.member_id === 'A11') && !v.phieu.some((p) => p.ho_ten === 'Cháu ngoại Lê Văn X'),
  'TC2 thay phieu nguoi trong chi A1, khong thay phieu ghi vao chi A');
v = await view(MEM);
ok(v.phieu.length === 3 && v.phieu.every((p) => ['A1', 'A11'].includes(p.member_id)),
  'thanh vien chi thay phieu nha minh: ' + v.phieu.length);

// ---- 7. Phiếu không sửa, không xóa ----
x = await as(ADM, `update public.quy_phieu_thu set so_tien = 1`);
ok(!!x.e, 'admin khong sua thang phieu (khong co quyen bang)');
x = await asOwner(ADM, `update public.quy_phieu_thu set so_tien = 1 where id = $1`, [phieuA11]);
ok(x.e && /không sửa được/.test(x.e), 'trigger chan sua so tien phieu');
x = await asOwner(ADM, `delete from public.quy_phieu_thu where id = $1`, [phieuA11]);
ok(x.e && /Không xóa được phiếu/.test(x.e), 'trigger chan xoa phieu');

// ---- 8. Hủy phiếu ----
x = await one(TC2, `select public.quy_huy_phieu($1, 'Ghi nhầm')`, [phieuA11]);
ok(x.e && /chỉ hủy phiếu do mình ghi/.test(x.e), 'truong chi khong huy phieu nguoi khac ghi');
x = await one(TCA, `select public.quy_huy_phieu($1, '  ')`, [phieuA11]);
ok(x.e && /lý do hủy/.test(x.e), 'huy phai co ly do');
x = await one(TCA, `select public.quy_huy_phieu($1, 'Ghi nhầm người')`, [phieuA11]);
ok(!x.e, 'TCA huy phieu do minh ghi ' + (x.e || ''));
x = await one(TCA, `select public.quy_huy_phieu($1, 'Lần nữa')`, [phieuA11]);
ok(x.e && /Phiếu đã hủy/.test(x.e), 'khong huy 2 lan');
x = await asOwner(ADM, `update public.quy_phieu_thu set huy = false where id = $1`, [phieuA11]);
ok(x.e && /Phiếu đã hủy/.test(x.e), 'khong bo huy phieu');
v = await view(ADM);
ok(rowOf(v, 'A11').da_dong === 0 && v.tong.da_thu === 200000, 'phieu huy khong tinh vao tong');
const huy = v.phieu.find((p) => p.id === phieuA11);
ok(huy.huy && huy.huy_ly_do === 'Ghi nhầm người' && huy.huy_boi_ten === 'Trưởng chi A', 'phieu huy giu lai ly do, nguoi huy');
x = await ghi(TCA, 'A11', '', 200000, 0);
ok(!x.e, 'ghi lai sau khi huy ' + (x.e || ''));

// ---- 9. Miễn, sửa số tiền, thêm / bỏ người ----
const sua = (claims, member, soTien, mien, lyDo, ghiChu = '') => one(claims,
  `select public.quy_sua_dong($1, $2, $3, $4, $5, $6)`, [D1, member, soTien, mien, lyDo, ghiChu]);
x = await sua(TCA, 'A13', 200000, true, '');
ok(x.e && /lý do miễn/.test(x.e), 'mien phai co ly do');
x = await sua(TCA, 'A13', 200000, true, 'Còn đi học');
ok(!x.e, 'TCA mien A13 ' + (x.e || ''));
x = await sua(TCA, 'B11', 100000, false, '');
ok(x.e && /Ngoài phạm vi chi/.test(x.e), 'TCA khong sua dong chi B');
x = await sua(TCA, 'A1', 100000, false, '');
ok(x.e && /nhỏ hơn số đã đóng/.test(x.e), 'khong ha so phai thu duoi so da dong');
x = await sua(TCA, 'A1', 200000, true, 'Khó khăn');
ok(x.e && /đã đóng tiền/.test(x.e), 'khong mien nguoi da dong');
x = await sua(TCB, 'B11', 100000, false, '', 'Sinh viên, đóng nửa suất');
ok(!x.e, 'TCB giam so tien B11 ' + (x.e || ''));

x = await one(TCA, `select public.quy_them_nguoi($1, 'A2', 100000, 'Tự nguyện')`, [D1]);
ok(!x.e, 'TCA them con gai tu nguyen ' + (x.e || ''));
x = await one(TCA, `select public.quy_them_nguoi($1, 'A2', 100000, '')`, [D1]);
ok(x.e && /đã có trong danh sách/.test(x.e), 'khong them trung');
x = await one(TCA, `select public.quy_them_nguoi($1, 'B', 100000, '')`, [D1]);
ok(x.e && /Ngoài phạm vi chi/.test(x.e), 'TCA khong them nguoi chi B');
x = await one(TCA, `select public.quy_bo_dong($1, 'A11')`, [D1]);
ok(x.e && /Chỉ bỏ được người thêm tay/.test(x.e), 'khong bo dong tu dong');
x = await one(TCA, `select public.quy_bo_dong($1, 'A2')`, [D1]);
ok(!x.e, 'bo nguoi them nham ' + (x.e || ''));

// ---- 10. Lập lại danh sách khi cây đổi / mức đổi ----
await sys(`insert into public.members (id, ho_ten, vai_tro, gioi_tinh, doi, id_bo, id_me, trang_thai, nam_sinh)
  values ('A14', 'A14', 'xuat_dinh', 'Nam', 4, 'A1', 'A1_V', 'con_song', '2000')`);
await sys(`update public.members set trang_thai = 'da_mat' where id = 'B1'`);
await sys(`update public.members set ho_ten = 'A1 ĐỔI TÊN' where id = 'A1'`);
x = await one(TCA, `select public.quy_lap_danh_sach($1)`, [D1]);
ok(x.e && /Chỉ Admin/.test(x.e), 'truong chi khong lap danh sach');
x = await one(ADM, `select public.quy_luu_dot($1::jsonb)`, [JSON.stringify({ ...dotDinh, id: D1, muc_moi_suat: 300000 })]);
ok(!x.e, 'admin doi muc 300.000 ' + (x.e || ''));
v = await view(ADM);
ok(ids(v.dong) === 'A,A1,A11,A13,A14,B11', 'them A14 moi, bo B1 da mat chua dong: ' + ids(v.dong));
ok(rowOf(v, 'A11').phai_thu === 300000 && rowOf(v, 'A14').phai_thu === 300000, 'dong tu dong tinh lai theo muc moi');
ok(rowOf(v, 'A13').mien && rowOf(v, 'B11').so_tien === 100000, 'dong da sua tay giu nguyen');
ok(rowOf(v, 'A1').ho_ten === 'A1 ĐỔI TÊN', 'ten cap nhat theo cay');

// ---- 11. Theo hộ ----
x = await one(ADM, `select public.quy_luu_dot($1::jsonb)`,
  [JSON.stringify({ ten: 'Thu theo hộ', nam: 2027, muc_moi_suat: 500000, cach_tinh: 'ho', tuoi_tu: 18, tuoi_mien: 0 })]);
ok(!x.e, 'tao dot theo ho ' + (x.e || ''));
const D2 = x.v;
v = await view(ADM, D2);
ok(ids(v.dong) === 'A,A1,B11',
  'theo ho: chu ho co vo (A, A1) hoac bo da mat (B11, vi B1 dang ghi da mat); A11 chua vo, bo song thi khong: ' + ids(v.dong));
await sys(`update public.members set trang_thai = 'con_song' where id = 'B1'`);
x = await one(ADM, `select public.quy_lap_danh_sach($1)`, [D2]);
v = await view(ADM, D2);
ok(ids(v.dong) === 'A,A1,B1', 'B1 song lai: B1 thanh chu ho, B11 (bo song, chua vo, chua dong) bi bo: ' + ids(v.dong));

// ---- 12. Chốt đợt ----
x = await one(TCA, `select public.quy_chot_dot($1, true)`, [D1]);
ok(x.e && /Chỉ Admin/.test(x.e), 'truong chi khong chot dot');
x = await one(ADM, `select public.quy_chot_dot($1, true)`, [D1]);
ok(!x.e, 'admin chot dot ' + (x.e || ''));
x = await ghi(TCA, 'A14', '', 300000, 0);
ok(x.e && /đã chốt/.test(x.e), 'dot da chot khong ghi thu');
x = await sua(TCA, 'A14', 0, true, 'x');
ok(x.e && /đã chốt/.test(x.e), 'dot da chot khong sua dong');
v = await view(TCA);
ok(v.co_the_ghi === false, 'dot da chot: co_the_ghi = false');
// Bỏ trưởng chi A1: đợt đã chốt vẫn giữ chi cũ.
await as(ADM, `select public.set_account_role($1, 'member', '{}')`, [U.TC2]);
v = await view(ADM);
ok(rowOf(v, 'A11').chi === 'A1', 'dot da chot giu chi luc chot');
x = await one(ADM, `select public.quy_chot_dot($1, false)`, [D1]);
ok(!x.e, 'admin mo lai dot');
v = await view(ADM);
ok(rowOf(v, 'A11').chi === 'A', 'mo lai thi chi tinh theo truong chi hien tai');

// ---- 13. Xóa đợt, nhật ký ----
x = await one(ADM, `select public.quy_xoa_dot($1)`, [D1]);
ok(x.e && /đã có phiếu thu/.test(x.e), 'khong xoa dot da co phieu');
x = await one(ADM, `select public.quy_xoa_dot($1)`, [D2]);
ok(!x.e, 'xoa dot chua co phieu ' + (x.e || ''));
x = await one(ADM, `select public.quy_ds_dot()`);
ok(x.v.length === 1, 'con 1 dot');
x = await one(ADM, `select public.quy_nhat_ky_dot($1)`, [D1]);
const acts = new Set(x.v.map((n) => n.hanh_dong));
ok(['tao_dot', 'sua_dot', 'lap_danh_sach', 'ghi_thu', 'huy_phieu', 'sua_dong', 'them_nguoi', 'bo_nguoi', 'chot_dot', 'mo_lai_dot']
  .every((a) => acts.has(a)), 'nhat ky ghi du cac thao tac: ' + [...acts].join(','));
ok(x.v.some((n) => n.hanh_dong === 'huy_phieu' && n.actor_ten === 'Trưởng chi A'), 'nhat ky ghi ten nguoi lam');
x = await one(TCB, `select public.quy_nhat_ky_dot($1)`, [D1]);
ok(!x.e && !x.v.some((n) => ['A1', 'A11', 'A13'].includes(n.member_id)), 'TCB khong thay nhat ky chi A');
x = await one(MEM, `select public.quy_nhat_ky_dot($1)`, [D1]);
ok(!!x.e, 'thanh vien khong xem nhat ky');

// ---- 14. Chạy lại migration không mất dữ liệu ----
await db.exec(schema);
await db.exec(mig100);
await db.exec(mig101);
x = await one(ADM, `select public.quy_ds_dot()`);
ok(!x.e && x.v.length === 1 && x.v[0].da_thu === 400000, 'chay lai schema + 100 + 101 khong mat so quy ' + (x.e || JSON.stringify(x.v)));

console.log(`\n${pass} dat, ${fail} truot`);
process.exit(fail ? 1 : 0);
