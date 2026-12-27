// Test migration 101_quy_ho.sql (sổ quỹ họ, giai đoạn 1–4) trên Postgres cục
// bộ bằng PGlite — KHÔNG đụng Supabase thật. Dựng môi trường giống Supabase
// tối thiểu (scripts/pg-harness.mjs), chạy schema.sql + 101, rồi đóng
// vai Admin / trưởng chi / thành viên để kiểm quyền và cách tính.
// Chạy: node scripts/test-quy-ho.mjs
import { readFileSync } from 'node:fs';
import { execSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { PGlite } from '@electric-sql/pglite';
import { SUPABASE_STUB } from './pg-harness.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const read = (p) => readFileSync(join(here, '..', p), 'utf8');
const schema = read('supabase/schema.sql');
const mig101 = read('supabase/migrations/101_quy_ho.sql');

// Môi trường giống Supabase tối thiểu: dùng chung với các test SQL khác.
const SUPA_SETUP = SUPABASE_STUB;
const db = new PGlite();
await db.exec(SUPA_SETUP);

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

// ---- 1. Chạy schema + 101, chạy lại không lỗi ----
let step = 'schema';
try {
  await db.exec(schema);
  step = '101 lan 1';
  await db.exec(mig101);
  step = '101 lan 2';
  await db.exec(mig101);
  ok(true, 'schema + 101 chay lai nhieu lan khong loi');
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
ok(x.e && /Chỉ Admin, thủ quỹ hoặc trưởng chi/.test(x.e), 'thanh vien khong ghi thu duoc');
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

// Công đức ẩn danh: chỉ Admin, thủ quỹ, người ghi và nhà người đó thấy là của ai.
// TC2 (gốc A1, bố của A11) ghi; TCA (gốc A, ông của A11 — không cùng nhà) xem.
x = await ghi(TC2, 'A11', '', 0, 70000, { anDanh: true, ghiChu: 'Ông A11 gửi' });
ok(!x.e, 'TC2 ghi cong duc an danh cho A11 ' + (x.e || ''));
const anA11 = x.v && x.v.phieu[0].id;
v = await view(TCA);
let pa = v.phieu.find((p) => p.id === anA11);
ok(pa && pa.an_danh && pa.ho_ten === 'Người hảo tâm' && pa.member_id === '' && pa.ghi_chu === '',
  'truong chi khac (khong phai nguoi ghi, khong cung nha) khong thay ten, ma, ghi chu cua phieu an danh ' + JSON.stringify(pa));
ok(rowOf(v, 'A11').cong_duc === 0, 'truong chi khac: cong duc an danh khong cong vao dong A11');
v = await view(TC2);
pa = v.phieu.find((p) => p.id === anA11);
ok(pa && pa.ho_ten === 'A11' && pa.member_id === 'A11', 'nguoi ghi van thay ten that');
v = await view(ADM);
pa = v.phieu.find((p) => p.id === anA11);
ok(pa && pa.ho_ten === 'A11' && pa.ghi_chu === 'Ông A11 gửi' && rowOf(v, 'A11').cong_duc === 70000,
  'Admin thay ten that va cong duc trong dong');
const soAn = pa && pa.so_phieu;
v = await view(MEM);
pa = v.phieu.find((p) => p.id === anA11);
ok(pa && pa.ho_ten === 'A11', 'chinh nguoi do thay phieu cua minh');
x = await one(ADM, `select public.quy_huy_phieu($1, $2)`, [anA11, 'Thử ẩn danh']);
ok(!x.e, 'huy phieu an danh thu ' + (x.e || ''));
x = await one(TCA, `select public.quy_nhat_ky_dot($1)`, [D1]);
const lg = (x.v || []).filter((n) => n.chi_tiet.so_phieu === soAn
  || (Array.isArray(n.chi_tiet.phieu) && n.chi_tiet.phieu.some((p) => p.so_phieu === soAn)));
ok(!x.e && lg.length === 2 && lg.every((n) => n.member_id === '')
  && lg.some((n) => n.hanh_dong === 'ghi_thu' && n.chi_tiet.ho_ten === 'Người hảo tâm'),
  'nhat ky: truong chi khac khong biet phieu an danh cua ai ' + JSON.stringify(lg));
x = await one(TC2, `select public.quy_nhat_ky_dot($1)`, [D1]);
ok(x.v.some((n) => n.hanh_dong === 'ghi_thu' && n.member_id === 'A11' && n.chi_tiet.an_danh === true),
  'nhat ky: nguoi ghi thay ten, nhat ky ghi co an danh');
x = await one(TCB, `select public.quy_nhat_ky_dot($1)`, [D1]);
ok(!x.e && !JSON.stringify(x.v).includes('Cháu ngoại Lê Văn X'),
  'nhat ky: truong chi B khong thay phieu nguoi ngoai cay ghi vao chi A');
x = await one(TCA, `select public.quy_nhat_ky_dot($1)`, [D1]);
ok(JSON.stringify(x.v).includes('Cháu ngoại Lê Văn X'), 'nhat ky: truong chi A thay phieu nguoi ngoai cay ghi vao chi minh');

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

// ---- 15. Mã chuyển khoản (giai đoạn 3) ----
v = await view(ADM);
ok(v.dot.ma_ck === 'GH27', 'dot nam 2027 tu nhan ma chuyen khoan GH27: ' + v.dot.ma_ck);
const mas = v.dong.map((r) => r.ma);
ok(mas.every((m) => Number.isInteger(m) && m > 0) && new Set(mas).size === mas.length,
  'moi dong co ma rieng, khong trung: ' + mas.join(','));
ok(rowOf(v, 'A14').ma === Math.max(...mas), 'nguoi them sau (A14) nhan ma tiep theo');
x = await one(ADM, `select public.quy_luu_dot($1::jsonb)`,
  [JSON.stringify({ ten: 'Tu bổ nhà thờ', nam: 2027, muc_moi_suat: 100000, cach_tinh: 'dinh', tuoi_tu: 18, tuoi_mien: 0 })]);
ok(!x.e, 'tao dot thu hai cung nam ' + (x.e || ''));
const D3 = x.v;
v = await view(ADM, D3);
ok(v.dot.ma_ck === 'GH27B', 'dot thu hai cung nam: GH27B ' + v.dot.ma_ck);
x = await one(ADM, `select public.quy_luu_dot($1::jsonb)`,
  [JSON.stringify({ ten: 'Tu bổ nhà thờ', nam: 2027, muc_moi_suat: 100000, cach_tinh: 'dinh', tuoi_tu: 18, tuoi_mien: 0, id: D3, ma_ck: 'gh27' })]);
ok(x.e && /đã dùng cho đợt khác/.test(x.e), 'ma chuyen khoan trung bi chan');
x = await one(ADM, `select public.quy_luu_dot($1::jsonb)`,
  [JSON.stringify({ ten: 'Tu bổ nhà thờ', nam: 2027, muc_moi_suat: 100000, cach_tinh: 'dinh', tuoi_tu: 18, tuoi_mien: 0, id: D3, ma_ck: 'Đ1' })]);
ok(x.e && /Mã chuyển khoản phải/.test(x.e), 'ma chuyen khoan sai dang bi chan');
x = await one(ADM, `select public.quy_luu_dot($1::jsonb)`,
  [JSON.stringify({ ten: 'Tu bổ nhà thờ', nam: 2027, muc_moi_suat: 100000, cach_tinh: 'dinh', tuoi_tu: 18, tuoi_mien: 0, id: D3, ma_ck: 'tbnt27' })]);
ok(!x.e && (await view(ADM, D3)).dot.ma_ck === 'TBNT27', 'admin dat ma rieng (viet hoa) ' + (x.e || ''));

// ---- 16. Thủ quỹ ----
const TQ_ID = '00000000-0000-0000-0000-0000000000a7';
await sys(`insert into auth.users (id, email, raw_user_meta_data) values ('${TQ_ID}', 'tq@ho.vn', '{"full_name":"Thủ quỹ Hòa"}')`);
const TQ = who(TQ_ID);
x = await as(ADM, `select public.approve_account($1, '')`, [TQ_ID]);
ok(!x.e, 'admin duyet tai khoan thu quy (chua gan nguoi) ' + (x.e || ''));
const ghiChi = (claims, opts = {}) => one(claims,
  `select public.quy_ghi_chi($1, $2, $3, $4, $5, $6::date, $7, $8)`,
  [opts.dot || D1, opts.hangMuc || 'le_vat', opts.noiDung ?? 'Mua hương hoa, lễ vật', opts.soTien ?? 400000,
    opts.hinh || 'tien_mat', opts.ngay || '2026-12-05', opts.nguoiNhan || 'Chợ làng', opts.ghiChu || '']);
x = await ghiChi(TQ);
ok(x.e && /Chỉ Admin hoặc thủ quỹ/.test(x.e), 'chua la thu quy thi khong ghi phieu chi');
x = await one(TCA, `select public.quy_dat_thu_quy($1, true)`, [TQ_ID]);
ok(x.e && /Chỉ Admin/.test(x.e), 'truong chi khong chon thu quy');
x = await one(ADM, `select public.quy_ds_tai_khoan()`);
ok(!x.e && x.v.some((a) => a.user_id === TQ_ID && a.la_thu_quy === false), 'admin xem danh sach tai khoan de chon thu quy');
x = await one(TCA, `select public.quy_ds_tai_khoan()`);
ok(!!x.e, 'truong chi khong xem danh sach tai khoan');
x = await one(ADM, `select public.quy_dat_thu_quy($1, true)`, [TQ_ID]);
ok(!x.e, 'admin chon thu quy ' + (x.e || ''));
x = await one(ADM, `select public.quy_dat_thu_quy($1, true)`, [U.PEND]);
ok(x.e && /chưa hoạt động/.test(x.e), 'tai khoan cho duyet khong lam thu quy');
v = await view(TQ);
ok(v.quan_ly === true && v.la_thu_quy === true && v.pham_vi === 'tat_ca' && v.dong.length === v.tong.so_dong,
  'thu quy thay ca ho nhu admin');
x = await ghi(TQ, 'B11', '', 50000, 0);
ok(!x.e, 'thu quy ghi thu cho chi B ' + (x.e || ''));
x = await one(TQ, `select public.quy_nhat_ky_dot($1)`, [D1]);
ok(!x.e && x.v.length > 0, 'thu quy xem nhat ky');
// Tài khoản dùng chung (một mật khẩu cho nhiều người) không làm thủ quỹ.
const DC_ID = '00000000-0000-0000-0000-0000000000a8';
await sys(`insert into auth.users (id, email) values ('${DC_ID}', 'chung@ho.vn')`);
await sys(`update public.accounts set ho_ten = 'Con cháu dùng chung', role = 'member', status = 'hoat_dong',
           dung_chung = true where user_id = '${DC_ID}'`);
x = await one(ADM, `select public.quy_ds_tai_khoan()`);
ok(!x.e && !x.v.some((a) => a.user_id === DC_ID) && x.v.some((a) => a.user_id === TQ_ID),
  'danh sach chon thu quy khong co tai khoan dung chung');
x = await one(ADM, `select public.quy_dat_thu_quy($1, true)`, [DC_ID]);
ok(x.e && /dùng chung/.test(x.e), 'khong chon tai khoan dung chung lam thu quy');
await sys(`insert into public.quy_thu_quy (user_id) values ('${DC_ID}')`);
v = await view(who(DC_ID));
ok(v.quan_ly === false && v.la_thu_quy === false && v.pham_vi === 'nha' && v.dong.length === 0,
  'tai khoan dung chung lot vao bang thu quy van khong co quyen, khong thay nha nao');
await sys(`delete from public.quy_thu_quy where user_id = '${DC_ID}'`);

// ---- 17. Phiếu chi ----
x = await ghiChi(TCA);
ok(x.e && /Chỉ Admin hoặc thủ quỹ/.test(x.e), 'truong chi khong ghi phieu chi');
x = await ghiChi(TQ, { hangMuc: 'xang_xe' });
ok(x.e && /Hạng mục/.test(x.e), 'hang muc la bi chan');
x = await ghiChi(TQ, { noiDung: '  ' });
ok(x.e && /nội dung chi/.test(x.e), 'phieu chi phai co noi dung');
x = await ghiChi(TQ, { ngay: '2099-01-01' });
ok(x.e && /Ngày chi/.test(x.e), 'ngay chi o tuong lai bi chan');
x = await ghiChi(TQ);
ok(!x.e && x.v.so_phieu > 0, 'thu quy ghi phieu chi le vat 400.000 ' + (x.e || ''));
const chi1 = x.v && x.v.id;
x = await ghiChi(ADM, { hangMuc: 'an_uong', noiDung: 'Cỗ 10 mâm', soTien: 3000000, hinh: 'chuyen_khoan' });
ok(!x.e, 'admin ghi phieu chi an uong ' + (x.e || ''));
x = await ghiChi(ADM, { hangMuc: 'an_uong', noiDung: 'Ghi nhầm', soTien: 999000 });
const chiNham = x.v && x.v.id;
x = await asOwner(ADM, `update public.quy_phieu_chi set so_tien = 1 where id = $1`, [chi1]);
ok(x.e && /Phiếu chi không sửa được/.test(x.e), 'trigger chan sua phieu chi');
x = await asOwner(ADM, `delete from public.quy_phieu_chi where id = $1`, [chi1]);
ok(x.e && /Không xóa được phiếu chi/.test(x.e), 'trigger chan xoa phieu chi');
x = await one(TCA, `select public.quy_huy_chi($1, 'x')`, [chiNham]);
ok(x.e && /Chỉ Admin hoặc thủ quỹ/.test(x.e), 'truong chi khong huy phieu chi');
x = await one(TQ, `select public.quy_huy_chi($1, '')`, [chiNham]);
ok(x.e && /lý do hủy/.test(x.e), 'huy phieu chi phai co ly do');
x = await one(TQ, `select public.quy_huy_chi($1, 'Ghi trùng')`, [chiNham]);
ok(!x.e, 'thu quy huy phieu chi ' + (x.e || ''));

// ---- 18. Cài đặt quỹ, tồn quỹ, báo cáo, bảng vàng, công bố ----
const caiDat = { ngan_hang_bin: '970436', ngan_hang_ten: 'Vietcombank', so_tai_khoan: '0123 456 789',
  chu_tai_khoan: 'NGUYEN VAN HOA', so_du_dau: 1000000, ngay_so_du_dau: '2026-01-01', ghi_chu_so_du: 'Sổ giấy chuyển sang' };
x = await one(TCA, `select public.quy_luu_cai_dat($1::jsonb)`, [JSON.stringify(caiDat)]);
ok(x.e && /Chỉ Admin/.test(x.e), 'truong chi khong sua cai dat quy');
x = await one(ADM, `select public.quy_luu_cai_dat($1::jsonb)`, [JSON.stringify({ ...caiDat, ngan_hang_bin: '97043' })]);
ok(x.e && /6 chữ số/.test(x.e), 'BIN phai 6 chu so');
x = await one(ADM, `select public.quy_luu_cai_dat($1::jsonb)`, [JSON.stringify({ ...caiDat, so_tai_khoan: '' })]);
ok(x.e && /Cần cả ngân hàng và số tài khoản/.test(x.e), 'thieu so tai khoan bi chan');
x = await one(ADM, `select public.quy_luu_cai_dat($1::jsonb)`, [JSON.stringify(caiDat)]);
ok(!x.e, 'admin luu cai dat quy ' + (x.e || ''));
x = await one(MEM, `select public.quy_lay_cai_dat()`);
ok(!x.e && x.v.so_tai_khoan === '0123456789' && x.v.ngan_hang_bin === '970436' && x.v.quan_ly === false
  && x.v.thu_quy.includes('Thủ quỹ Hòa') && !('updated_by' in x.v),
  'thanh vien xem tai khoan nhan tien (bo khoang trang), ten thu quy ' + JSON.stringify(x.v || x.e));
x = await one(PEND, `select public.quy_lay_cai_dat()`);
ok(!!x.e, 'nguoi cho duyet khong xem cai dat quy');

v = await view(ADM);
const thuD1 = v.phieu.filter((p) => !p.huy).reduce((s, p) => s + p.so_tien, 0);
ok(v.quy && v.quy.ton_dau === 1000000, 'ton dau dot dau tien = so du dau ' + JSON.stringify(v.quy && v.quy.ton_dau));
ok(v.quy.tong_thu === thuD1 && v.quy.tong_chi === 3400000 && v.quy.ton_cuoi === 1000000 + thuD1 - 3400000,
  'thu chi ton cuoi dung (phieu chi huy khong tinh) ' + JSON.stringify(v.quy));
ok(v.quy.theo_hang_muc.length === 2 && v.quy.theo_hang_muc[0].hang_muc === 'an_uong'
  && v.quy.theo_hang_muc[0].so_tien === 3000000, 'chi theo hang muc');
ok(v.quy.chi_chuyen_khoan === 3000000 && v.quy.chi_tien_mat === 400000, 'chi tach tien mat / chuyen khoan');
ok(v.phieu_chi.length === 3 && v.phieu_chi.some((c) => c.huy), 'admin thay ca phieu chi da huy');
const bvAdm = v.bang_vang;
ok(bvAdm.some((b) => b.an_danh && b.ten === 'Người hảo tâm' && b.ten_that === 'GỐC A' && b.so_tien === 500000),
  'bang vang: nguoi an danh hien Nguoi hao tam, admin thay ten that');
ok(bvAdm.some((b) => b.ten === 'Cháu ngoại Lê Văn X' && b.member_id === ''), 'bang vang co nguoi ngoai cay');
ok(bvAdm[0].so_tien >= bvAdm[bvAdm.length - 1].so_tien, 'bang vang xep tu cao xuong thap');
ok(v.bao_cao_chi.length >= 2 && v.xem_bao_cao === true, 'bao cao theo chi cua ca ho');

v = await view(MEM);
ok(v.xem_bao_cao === false && v.quy === null && v.phieu_chi === null && v.bang_vang === null && v.bao_cao_chi === null,
  'chua cong bo: thanh vien khong thay bao cao');
x = await one(MEM, `select public.quy_ds_dot()`);
ok(x.v.find((d) => d.id === D1).tong_chi === null, 'chua cong bo: thanh vien khong thay tong chi');
v = await view(TCB);
ok(v.xem_bao_cao === true && v.quy && v.quy.tong_chi === 3400000, 'truong chi xem bao cao truoc khi cong bo');
x = await one(TCA, `select public.quy_cong_bo($1, true)`, [D1]);
ok(x.e && /Chỉ Admin/.test(x.e), 'truong chi khong cong bo');
x = await one(ADM, `select public.quy_cong_bo($1, true)`, [D1]);
ok(!x.e, 'admin cong bo bao cao ' + (x.e || ''));
v = await view(MEM);
ok(v.xem_bao_cao && v.dot.cong_bo && v.quy.tong_chi === 3400000, 'cong bo: thanh vien thay bao cao');
ok(v.phieu_chi.length === 2 && v.phieu_chi.every((c) => !c.huy), 'thanh vien khong thay phieu chi da huy');
ok(v.bang_vang.some((b) => b.an_danh && b.ten_that === '') && !JSON.stringify(v.bang_vang).includes('GỐC A'),
  'thanh vien khong biet ten nguoi an danh');
ok(v.bao_cao_chi.length >= 2 && v.bao_cao_chi.every((c) => !('dong' in c)), 'thanh vien thay so tong theo chi');
ok(v.dong.every((r) => ['A1', 'A11'].includes(r.member_id)), 'cong bo van chi thay dong nha minh');
v = await view(MEM, D3);
ok(v.quy === null, 'dot khac chua cong bo: van an');
v = await view(ADM, D3);
ok(v.quy.ton_dau === 1000000 + thuD1 - 3400000, 'ton dau dot sau = ton cuoi dot truoc ' + v.quy.ton_dau);

// ---- 19. Ghi từ sao kê ----
v = await view(ADM);
const maA14 = rowOf(v, 'A14').ma;
const skLine = (o) => ({ member_id: 'A14', dinh: 300000, cong_duc: 0, ngay: '2026-12-10',
  noi_dung: `NGUYEN A14 CK GH27 ${String(maA14).padStart(4, '0')}`, khoa: 'k-a14', ...o });
x = await one(TCA, `select public.quy_ghi_sao_ke($1, $2::jsonb)`, [D1, JSON.stringify([skLine({})])]);
ok(x.e && /Chỉ Admin hoặc thủ quỹ/.test(x.e), 'truong chi khong ghi tu sao ke');
x = await one(TQ, `select public.quy_ghi_sao_ke($1, $2::jsonb)`, [D1, JSON.stringify([
  skLine({}),
  skLine({}),
  skLine({ member_id: 'B11', dinh: 999999, khoa: 'k-b11' }),
  skLine({ khoa: '' }),
  skLine({ member_id: 'A13', dinh: 0, cong_duc: 120000, khoa: 'k-a13' }),
])]);
ok(!x.e && x.v.ghi === 2 && x.v.loi.length === 3, 'ghi sao ke: dong loi khong lam hong dong khac ' + JSON.stringify(x.v || x.e));
ok(x.v && /đã ghi rồi/.test(x.v.loi.find((l) => l.i === 2).loi), 'dan lai cung dong sao ke bi chan');
ok(x.v && /Vượt số phải thu/.test(x.v.loi.find((l) => l.i === 3).loi), 'sao ke vuot so phai thu bao loi');
ok(x.v && /Thiếu khóa/.test(x.v.loi.find((l) => l.i === 4).loi), 'dong sao ke thieu khoa bao loi');
v = await view(ADM);
const pSk = v.phieu.find((p) => p.member_id === 'A14' && !p.huy);
ok(pSk && pSk.tu_sao_ke && pSk.sao_ke_key === 'k-a14' && pSk.hinh_thuc === 'chuyen_khoan'
  && pSk.ghi_chu.startsWith('Sao kê: '), 'phieu tu sao ke: chuyen khoan, co khoa, ghi chu noi dung');
ok(rowOf(v, 'A14').da_dong === 300000, 'A14 da dong du tu sao ke');
v = await view(TCA);
ok(v.phieu.find((p) => p.member_id === 'A14').sao_ke_key === '' && v.phieu.find((p) => p.member_id === 'A14').tu_sao_ke,
  'truong chi khong thay khoa sao ke, chi biet la tu sao ke');
x = await one(TQ, `select public.quy_huy_phieu($1, 'Ghép nhầm người')`, [pSk.id]);
ok(!x.e, 'thu quy huy phieu nguoi khac ghi ' + (x.e || ''));
x = await one(TQ, `select public.quy_ghi_sao_ke($1, $2::jsonb)`, [D1, JSON.stringify([skLine({})])]);
ok(!x.e && x.v.ghi === 1, 'huy phieu sao ke thi ghi lai duoc dong do ' + JSON.stringify(x.v || x.e));

// ---- 20. Thành viên tự báo đã đóng ----
const baoDong = (claims, member, soTien, opts = {}) => one(claims,
  `select public.quy_bao_dong($1, $2, $3, $4, $5::date, $6)`,
  [opts.dot || D1, member, soTien, opts.hinh || 'chuyen_khoan', opts.ngay || '2026-12-12', opts.ghiChu || '']);
x = await baoDong(MEM, 'B1', 300000);
ok(x.e && /gia đình mình/.test(x.e), 'khong bao cho nguoi ngoai nha minh');
x = await baoDong(MEM, 'A11', 0);
ok(x.e && /Số tiền/.test(x.e), 'bao so tien 0 bi chan');
x = await baoDong(PEND, 'A11', 100000);
ok(!!x.e, 'nguoi cho duyet khong bao duoc');
x = await baoDong(MEM, 'A11', 150000, { ghiChu: 'CK lúc 9h' });
ok(!x.e && x.v, 'thanh vien bao da chuyen cho minh ' + (x.e || ''));
const bao1 = x.v;
x = await baoDong(MEM, 'A1', 300000, { hinh: 'tien_mat' });
ok(!x.e, 'thanh vien bao cho bo ' + (x.e || ''));
const bao2 = x.v;
x = await baoDong(MEM, 'A11', 50000);
const bao3 = x.v;
v = await view(MEM);
ok(v.bao.length === 3 && v.bao.every((b) => b.cua_toi && b.trang_thai === 'cho'), 'thanh vien thay cac lan bao cua minh');
x = await one(MEM, `select public.quy_rut_bao($1)`, [bao3]);
ok(!x.e, 'thanh vien rut lan bao ' + (x.e || ''));
x = await one(TCA, `select public.quy_rut_bao($1)`, [bao1]);
ok(x.e && /của bạn/.test(x.e), 'nguoi khac khong rut duoc lan bao');
v = await view(TCA);
ok(v.bao.length === 2 && !v.bao.some((b) => b.id === bao3), 'truong chi thay lan bao trong chi, khong thay lan da rut');
v = await view(TCB);
ok(v.bao.length === 0, 'truong chi khac khong thay lan bao chi A');
const xuLy = (claims, id, hd, opts = {}) => one(claims,
  `select public.quy_xu_ly_bao($1, $2, $3, $4, $5::date, $6, $7)`,
  [id, hd, opts.dinh ?? 0, opts.cd ?? 0, opts.ngay ?? null, opts.phieu ?? null, opts.lyDo ?? '']);
x = await xuLy(MEM, bao1, 'ghi', { dinh: 100000 });
ok(x.e && /Chỉ Admin, thủ quỹ hoặc trưởng chi/.test(x.e), 'thanh vien khong tu xac nhan');
x = await xuLy(TCB, bao1, 'ghi', { dinh: 100000 });
ok(x.e && /Ngoài phạm vi chi/.test(x.e), 'truong chi khac khong xac nhan');
x = await xuLy(TCA, bao1, 'tu_choi');
ok(x.e && /lý do từ chối/.test(x.e), 'tu choi phai co ly do');
x = await xuLy(TCA, bao1, 'ghi', { dinh: 100000, cd: 50000 });
ok(!x.e && x.v.phieu.length === 2, 'truong chi xac nhan: ghi 2 phieu (dinh + cong duc) ' + (x.e || ''));
x = await xuLy(TCA, bao1, 'ghi', { dinh: 100000 });
ok(x.e && /đã được xử lý/.test(x.e), 'khong xu ly hai lan');
v = await view(MEM);
let b1 = v.bao.find((b) => b.id === bao1);
ok(b1.trang_thai === 'da_ghi' && b1.phieu_ids.length === 2 && b1.xu_ly_boi_ten === 'Trưởng chi A',
  'thanh vien thay lan bao da duoc ghi, ai xac nhan');
const pBao = v.phieu.filter((p) => b1.phieu_ids.includes(p.id));
ok(pBao.length === 2 && pBao.every((p) => p.hinh_thuc === 'chuyen_khoan' && p.ghi_chu === 'Tự báo: CK lúc 9h'),
  'phieu tu lan bao: hinh thuc theo lan bao, ghi chu Tu bao');
for (const p of pBao) await one(TCA, `select public.quy_huy_phieu($1, 'Sai số tiền')`, [p.id]);
v = await view(MEM);
b1 = v.bao.find((b) => b.id === bao1);
ok(b1.trang_thai === 'cho' && b1.phieu_ids.length === 0, 'huy het phieu cua lan bao: lan bao quay lai cho xac nhan');
x = await xuLy(TCA, bao2, 'da_co', { phieu: pSk.id });
ok(x.e && /chính người này/.test(x.e), 'da co phieu: phai la phieu cua dung nguoi');
v = await view(ADM);
const pA1 = v.phieu.find((p) => p.member_id === 'A1' && p.loai === 'dinh' && !p.huy);
x = await xuLy(TCA, bao2, 'da_co', { phieu: pA1.id });
ok(!x.e, 'gan lan bao voi phieu da co ' + (x.e || ''));
x = await xuLy(TQ, bao1, 'tu_choi', { lyDo: 'Không thấy tiền về tài khoản' });
ok(!x.e, 'thu quy tu choi lan bao ' + (x.e || ''));
v = await view(MEM);
ok(v.bao.find((b) => b.id === bao1).trang_thai === 'tu_choi' && v.bao.find((b) => b.id === bao1).ly_do === 'Không thấy tiền về tài khoản',
  'thanh vien thay ly do tu choi');

// ---- 21. Đợt đã chốt ----
x = await one(ADM, `select public.quy_chot_dot($1, true)`, [D1]);
x = await ghiChi(TQ);
ok(x.e && /đã chốt/.test(x.e), 'dot da chot khong ghi phieu chi');
x = await baoDong(MEM, 'A11', 100000);
ok(x.e && /đã chốt/.test(x.e), 'dot da chot khong bao dong');
x = await one(ADM, `select public.quy_cong_bo($1, false)`, [D1]);
ok(!x.e && (await view(MEM)).quy === null, 'thoi cong bo duoc ca khi dot da chot');
x = await one(ADM, `select public.quy_cong_bo($1, true)`, [D1]);
x = await one(ADM, `select public.quy_xoa_dot($1)`, [D3]);
ok(!x.e, 'xoa dot chua co phieu ' + (x.e || ''));
x = await one(ADM, `select public.quy_nhat_ky_dot($1)`, [D1]);
const acts2 = new Set(x.v.map((n) => n.hanh_dong));
ok(['ghi_chi', 'huy_chi', 'cong_bo', 'thoi_cong_bo', 'ghi_sao_ke', 'bao_dong', 'rut_bao', 'xac_nhan_bao', 'tu_choi_bao']
  .every((a) => acts2.has(a)), 'nhat ky ghi cac thao tac moi: ' + [...acts2].join(','));
x = await one(ADM, `select public.quy_dat_thu_quy($1, false)`, [TQ_ID]);
ok(!x.e && (await view(TQ)).pham_vi === 'nha', 'bo thu quy thi het quyen');
await one(ADM, `select public.quy_dat_thu_quy($1, true)`, [TQ_ID]);

// ---- 14. Chạy lại migration không mất dữ liệu ----
const truoc = (await one(ADM, `select public.quy_ds_dot()`)).v;
const truocView = await view(ADM);
await db.exec(schema);
await db.exec(mig101);
x = await one(ADM, `select public.quy_ds_dot()`);
ok(!x.e && JSON.stringify(x.v) === JSON.stringify(truoc), 'chay lai schema + 101 khong mat so quy ' + (x.e || ''));
v = await view(ADM);
ok(v.dot.ma_ck === 'GH27' && JSON.stringify(v.dong.map((r) => r.ma)) === JSON.stringify(truocView.dong.map((r) => r.ma))
  && v.quy.tong_chi === truocView.quy.tong_chi && v.bao.length === truocView.bao.length,
  'chay lai giu ma chuyen khoan, phieu chi, lan bao');
x = await one(TQ, `select public.quy_lay_cai_dat()`);
ok(!x.e && x.v.la_thu_quy === true && x.v.so_du_dau === 1000000, 'chay lai giu thu quy, cai dat');

// ---- 22. Nâng database đã chạy bản 101 giai đoạn 1 (commit 1ac945a) ----
let old101 = null;
try {
  old101 = execSync('git show 1ac945a:supabase/migrations/101_quy_ho.sql',
    { cwd: join(here, '..'), encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
} catch {
  old101 = null;
}
if (!old101) {
  console.log('(bo qua phan nang cap: khong doc duoc ban 101 cu tu git)');
} else {
  const db2 = new PGlite();
  await db2.exec(SUPA_SETUP);
  await db2.exec(schema);
  await db2.exec(old101);
  await db2.exec(`
    insert into public.members (id, ho_ten, vai_tro, gioi_tinh, doi, id_bo, trang_thai, nam_sinh) values
      ('X', 'X', 'xuat_dinh', 'Nam', 1, '', 'con_song', '1970'),
      ('Y', 'Y', 'xuat_dinh', 'Nam', 2, 'X', 'con_song', '1995');
    insert into public.quy_dot (id, ten, nam, muc_moi_suat) values
      ('11111111-1111-1111-1111-111111111111', 'Cũ 2026', 2026, 100000),
      ('22222222-2222-2222-2222-222222222222', 'Cũ 2026 b', 2026, 100000);
    insert into public.quy_phai_thu (dot_id, member_id, ho_ten, doi, so_tien) values
      ('11111111-1111-1111-1111-111111111111', 'Y', 'Y', 2, 100000),
      ('11111111-1111-1111-1111-111111111111', 'X', 'X', 1, 100000);`);
  let loiNang = '';
  try {
    await db2.exec(mig101);
    await db2.exec(mig101);
  } catch (e) {
    loiNang = e.message;
  }
  ok(!loiNang, 'nang tu ban 101 cu len ban moi (chay 2 lan) khong loi ' + loiNang);
  const dots = (await db2.query(`select ma_ck from public.quy_dot order by created_at, id`)).rows.map((r) => r.ma_ck);
  ok(dots.join(',') === 'GH26,GH26B', 'dot cu duoc cap ma chuyen khoan: ' + dots.join(','));
  const mas2 = (await db2.query(`select member_id, ma from public.quy_phai_thu order by ma`)).rows;
  ok(mas2.map((r) => `${r.member_id}${r.ma}`).join(',') === 'X1,Y2', 'dong cu duoc cap ma theo doi: ' + JSON.stringify(mas2));
}

console.log(`\n${pass} dat, ${fail} truot`);
process.exit(fail ? 1 : 0);
