// Test các sửa ở supabase/migrations/101_quy_ho.sql sau đợt rà soát 12/2026
// (PGlite, KHÔNG đụng Supabase thật):
//   - hạ mức đóng / đặt tuổi miễn sau khi đã thu: dòng đã đóng nhiều hơn mức
//     mới được GIỮ NGUYÊN (không sinh ra "miễn mà đã đóng", "đóng vượt phải thu");
//   - chốt đợt đóng băng tồn quỹ đầu kỳ: sửa đợt trước, sửa số dư đầu sau đó
//     không làm đổi báo cáo đã chốt; app nhận được phần chênh để ghi chú.
// Chạy: node scripts/run-tests.mjs quy-ra-soat
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { createDb } from './pg-harness.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const mig101 = readFileSync(join(here, '../supabase/migrations/101_quy_ho.sql'), 'utf8');
const { db, sys, as, one, who, ok, finish } = await createDb();
await db.exec(mig101);

const U = { ADM: '00000000-0000-0000-0000-0000000000a1' };
const ADM = who(U.ADM);
await sys(`
insert into public.members (id, ho_ten, vai_tro, gioi_tinh, doi, id_bo, trang_thai, nam_sinh) values
 ('T',  'CỤ TỔ', 'xuat_dinh', 'Nam', 1, '',  'da_mat',   '1850'),
 ('A',  'GỐC A', 'xuat_dinh', 'Nam', 2, 'T', 'con_song', '1945'),
 ('A1', 'A1',    'xuat_dinh', 'Nam', 3, 'A', 'con_song', '1970'),
 ('A2', 'A2',    'xuat_dinh', 'Nam', 3, 'A', 'con_song', '1975'),
 ('B',  'GỐC B', 'xuat_dinh', 'Nam', 2, 'T', 'con_song', '1950'),
 ('B1', 'B1',    'xuat_dinh', 'Nam', 3, 'B', 'con_song', '1980')`);
await sys(`insert into auth.users (id, email, raw_user_meta_data) values ('${U.ADM}', 'adm@ho.vn', '{"full_name":"Trưởng họ"}')`);
await sys(`select public.bootstrap_admin('adm@ho.vn')`);

const luuDot = (dot) => one(ADM, `select public.quy_luu_dot($1::jsonb)`, [JSON.stringify(dot)]);
const view = async (id) => (await one(ADM, `select public.quy_xem_dot($1)`, [id])).v;
const dong = (v, id) => v.dong.find((r) => r.member_id === id);
const ghi = (dot, member, dinh, cd = 0) => one(ADM,
  `select public.quy_ghi_thu($1, $2, '', $3, $4, 'tien_mat', '2026-12-01'::date, '', false)`, [dot, member, dinh, cd]);
const ghiChi = (dot, soTien) => one(ADM,
  `select public.quy_ghi_chi($1, 'le_vat', 'Lễ vật', $2, 'tien_mat', '2026-12-05'::date, 'Chợ', '')`, [dot, soTien]);
const base = { ten: 'Giỗ tổ 2027', nam: 2027, ngay_le: '', muc_moi_suat: 300000, cach_tinh: 'dinh',
  tuoi_tu: 18, tuoi_mien: 0, han_thu: '', ghi_chu: '' };
let x;

// ===== 1. Hạ mức đóng, đặt tuổi miễn sau khi đã thu =====
x = await luuDot(base);
ok(!x.e && x.v, 'tạo đợt 2027, mức 300.000 đ ' + (x.e || ''));
const D = x.v;
let v = await view(D);
ok(v.dong.length === 5 && v.dong.every((r) => r.phai_thu === 300000), 'năm người, mỗi người phải thu 300.000 đ');
x = await ghi(D, 'A', 300000);       // A (82 tuổi năm 2027) đã đóng đủ
ok(!x.e, 'A đóng 300.000 đ ' + (x.e || ''));
await ghi(D, 'B1', 300000);          // B1 đã đóng đủ theo mức cũ
await ghi(D, 'A2', 100000);          // A2 đóng một phần, ít hơn mức mới
// Admin hạ mức xuống 200.000 đ và miễn từ 80 tuổi.
x = await luuDot({ ...base, id: D, muc_moi_suat: 200000, tuoi_mien: 80 });
ok(!x.e, 'sửa đợt: hạ mức 200.000 đ, miễn từ 80 tuổi ' + (x.e || ''));
v = await view(D);
ok(dong(v, 'A').mien === false && dong(v, 'A').phai_thu === 300000 && dong(v, 'A').da_dong === 300000,
  'A đã đóng: KHÔNG tự thành miễn, giữ phải thu 300.000 đ ' + JSON.stringify(dong(v, 'A')));
ok(dong(v, 'B1').phai_thu === 300000 && dong(v, 'B1').da_dong === 300000,
  'B1 đã đóng 300.000 đ: giữ phải thu 300.000 đ (không thành đóng vượt)');
ok(dong(v, 'A2').phai_thu === 200000 && dong(v, 'A2').da_dong === 100000,
  'A2 mới đóng 100.000 đ (ít hơn mức mới): tính lại 200.000 đ');
ok(dong(v, 'A1').phai_thu === 200000 && dong(v, 'B').phai_thu === 200000, 'người chưa đóng: tính lại theo mức mới');
ok(v.dong.every((r) => r.da_dong <= r.phai_thu || r.phai_thu === 0 && r.da_dong === 0),
  'không dòng nào đã đóng vượt số phải thu');
ok(v.dong.every((r) => !(r.mien && r.da_dong > 0)), 'không dòng nào vừa miễn vừa đã đóng tiền');
x = await one(ADM, `select public.quy_lap_danh_sach($1)`, [D]);
ok(x.v?.giu === 2 && x.v?.cap_nhat === 0, 'lập lại danh sách: báo giữ nguyên 2 người, không tính lại ai ' + JSON.stringify(x.v || x.e));
const nk = (await one(ADM, `select public.quy_nhat_ky_dot($1)`, [D])).v || [];
ok(nk.some((n) => n.hanh_dong === 'lap_danh_sach' && n.chi_tiet?.giu === 2), 'nhật ký ghi số người được giữ nguyên');
// Tổng của database: còn thiếu = tổng phần thiếu từng người.
const tong = (await one(ADM, `select public.quy_ds_dot()`)).v.find((d) => d.id === D);
const thieuTungNguoi = v.dong.reduce((s, r) => s + Math.max(r.phai_thu - r.da_dong, 0), 0);
ok(thieuTungNguoi === 500000, 'còn thiếu cộng theo từng người = 500.000 đ (A1 200, A2 100, B 200)');
ok(Number(tong.con_thieu ?? thieuTungNguoi) === thieuTungNguoi, 'danh sách đợt của database cho cùng số còn thiếu');
// Hủy phiếu của A rồi lập lại: lúc này A mới thành miễn.
const phieuA = v.phieu.find((p) => p.member_id === 'A' && !p.huy);
x = await one(ADM, `select public.quy_huy_phieu($1, 'ghi nhầm')`, [phieuA.id]);
ok(!x.e, 'hủy phiếu của A ' + (x.e || ''));
x = await one(ADM, `select public.quy_lap_danh_sach($1)`, [D]);
v = await view(D);
ok(x.v?.giu === 1 && dong(v, 'A').mien === true && dong(v, 'A').phai_thu === 0,
  'hủy phiếu xong lập lại: A thành miễn theo tuổi, còn giữ 1 người (B1) ' + JSON.stringify(x.v || x.e));

// ===== 2. Chốt đợt đóng băng tồn quỹ đầu kỳ =====
x = await one(ADM, `select public.quy_luu_cai_dat($1::jsonb)`, [JSON.stringify({
  ngan_hang_bin: '', ngan_hang_ten: '', so_tai_khoan: '', chu_tai_khoan: '', so_du_dau: 10000000,
  ngay_so_du_dau: '2026-01-01', ghi_chu_so_du: '' })]);
ok(!x.e, 'đặt số dư đầu 10.000.000 đ ' + (x.e || ''));
x = await luuDot({ ...base, ten: 'Giỗ tổ 2026', nam: 2026, muc_moi_suat: 100000 });
const D0 = x.v;                       // đợt 2026 xếp TRƯỚC đợt 2027, còn mở
await ghi(D0, 'A1', 100000);
v = await view(D);
const thu27 = v.quy.tong_thu;
ok(v.quy.ton_dau === 10100000 && v.quy.ton_dau_lech === 0, 'đợt 2027 đang mở: tồn đầu = số dư đầu + thu chi đợt 2026 = 10.100.000 đ');
x = await one(ADM, `select public.quy_chot_dot($1, true)`, [D]);
ok(!x.e, 'chốt đợt 2027 trong khi đợt 2026 còn mở ' + (x.e || ''));
v = await view(D);
ok(v.quy.ton_dau === 10100000 && v.quy.ton_cuoi === 10100000 + thu27 && v.quy.ton_dau_lech === 0, 'vừa chốt: tồn đầu, tồn cuối như lúc mở');
// Thủ quỹ ghi chi 3.000.000 đ vào đợt 2026 còn mở.
x = await ghiChi(D0, 3000000);
ok(!x.e, 'ghi chi 3.000.000 đ vào đợt 2026 ' + (x.e || ''));
v = await view(D);
ok(v.quy.ton_dau === 10100000 && v.quy.ton_cuoi === 10100000 + thu27,
  'đợt 2027 ĐÃ CHỐT: tồn đầu, tồn cuối không đổi khi đợt trước có thêm phiếu chi ' + JSON.stringify([v.quy.ton_dau, v.quy.ton_cuoi]));
ok(v.quy.ton_dau_lech === -3000000, 'app nhận phần chênh −3.000.000 đ để ghi chú');
// Admin sửa số dư đầu.
await one(ADM, `select public.quy_luu_cai_dat($1::jsonb)`, [JSON.stringify({
  ngan_hang_bin: '', ngan_hang_ten: '', so_tai_khoan: '', chu_tai_khoan: '', so_du_dau: 4000000,
  ngay_so_du_dau: '2026-01-01', ghi_chu_so_du: '' })]);
v = await view(D);
ok(v.quy.ton_dau === 10100000 && v.quy.ton_dau_lech === -9000000, 'sửa số dư đầu: báo cáo đã chốt vẫn giữ số, chênh −9.000.000 đ');
ok((await view(D0)).quy.ton_dau === 4000000, 'đợt đang mở thì tính theo sổ hiện tại (số dư đầu mới)');
const nk2 = (await one(ADM, `select public.quy_nhat_ky_dot($1)`, [D])).v || [];
ok(nk2.some((n) => n.hanh_dong === 'chot_dot' && n.chi_tiet?.ton_dau === 10100000), 'nhật ký chốt đợt ghi tồn đầu lúc chốt');
// Mở lại rồi chốt lại: lấy số theo sổ hiện tại.
await one(ADM, `select public.quy_chot_dot($1, false)`, [D]);
v = await view(D);
ok(v.quy.ton_dau === 1100000 && v.quy.ton_dau_lech === 0, 'mở lại đợt: tồn đầu tính theo sổ hiện tại (4.000.000 + 100.000 − 3.000.000)');
await one(ADM, `select public.quy_chot_dot($1, true)`, [D]);
v = await view(D);
ok(v.quy.ton_dau === 1100000 && v.quy.ton_dau_lech === 0, 'chốt lại: đóng băng số mới');
// Đợt đã chốt từ bản cũ (chưa có số đóng băng): chạy lại tệp 101 thì điền số đang hiện, chạy lần nữa không đổi.
await sys(`update public.quy_dot set ton_dau_chot = null where id = $1`, [D]);
await db.exec(mig101);
x = await sys(`select ton_dau_chot from public.quy_dot where id = $1`, [D]);
ok(Number(x.rows[0].ton_dau_chot) === 1100000, 'chạy lại 101: đợt đã chốt từ bản cũ được điền tồn đầu đang hiện');
await ghiChi(D0, 50000);
await db.exec(mig101);
x = await sys(`select ton_dau_chot from public.quy_dot where id = $1`, [D]);
ok(Number(x.rows[0].ton_dau_chot) === 1100000, 'chạy lại 101 lần nữa: số đã đóng băng không bị tính lại');
x = await as(ADM, `select public.quy_ton_dau_tinh($1)`, [D]);
ok(Boolean(x.e), 'hàm nội bộ quy_ton_dau_tinh không gọi được từ API');

finish();
