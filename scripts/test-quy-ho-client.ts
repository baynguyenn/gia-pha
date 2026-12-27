// Test src/utils/quyHo.ts: chuẩn hóa dữ liệu sổ quỹ, trạng thái từng dòng,
// tiền / ngày, lọc, nhóm theo chi, tin nhắn Zalo, trang in A4; báo cáo thu
// chi, bảng vàng, nội dung chuyển khoản (giai đoạn 2–4).
import { crc16Ccitt } from '../src/utils/vietQr';
import {
  chiLabel,
  chuoiVietQr,
  chuaRoNamSinh,
  htmlBangVang,
  htmlBaoCao,
  noiDungCkDong,
  normalizeCaiDat,
  normalizeKetQuaSaoKe,
  taiKhoanQuy,
  tenBangVang,
  tinNhanBaoCao,
  escapeHtml,
  formatNgay,
  formatVnd,
  ghiChuTonDauLech,
  formatVndInput,
  groupDigits,
  htmlInDanhSach,
  locDong,
  nhomTheoChi,
  normalizeXemDot,
  parseVnd,
  tachTienThu,
  tinNhanZalo,
  todayIso,
  tongDong,
  trangThaiDong,
  type QuyDong,
} from '../src/utils/quyHo';

let pass = 0;
let fail = 0;
const ok = (cond: boolean, msg: string) => {
  if (cond) {
    pass++;
    console.log('OK  ', msg);
  } else {
    fail++;
    console.log('FAIL', msg);
  }
};

// ---- tiền, ngày ----
ok(groupDigits(0) === '0' && groupDigits(1234567) === '1.234.567' && groupDigits(-5000) === '-5.000', 'ngan nghin bang dau cham');
ok(formatVnd(200000) === '200.000 đ', 'dinh dang tien');
ok(parseVnd('200.000 đ') === 200000 && parseVnd('') === 0 && parseVnd('1,5') === 15, 'doc so tien chi lay chu so');
ok(formatVndInput('2000000') === '2.000.000' && formatVndInput('abc') === '', 'o nhap tien tu them dau cham');
ok(formatNgay('2027-04-01') === '01/04/2027' && formatNgay('') === '', 'ngay dd/mm/yyyy');
ok(todayIso(new Date(2026, 11, 7)) === '2026-12-07', 'hom nay theo gio may');
ok(chuaRoNamSinh('') && chuaRoNamSinh('khoảng 80') && !chuaRoNamSinh('12/5/1980') && !chuaRoNamSinh('1980'), 'nhan ra nam sinh chua ro');

// ---- tách tiền: phần dư thành công đức ----
let t = tachTienThu(250000, 200000);
ok(t.dinh === 200000 && t.congDuc === 50000, 'thu du: phan du la cong duc');
t = tachTienThu(100000, 200000);
ok(t.dinh === 100000 && t.congDuc === 0, 'thu thieu: tat ca la tien suat');
t = tachTienThu(300000, 0);
ok(t.dinh === 0 && t.congDuc === 300000, 'da du roi: tat ca la cong duc');

// ---- chuẩn hóa dữ liệu RPC ----
const raw = {
  dot: { id: 'd1', ten: 'Giỗ tổ 2027', nam: 2027, ngay_le: '10/3 âm lịch', muc_moi_suat: 200000, cach_tinh: 'dinh', tuoi_tu: 18, tuoi_mien: 80, han_thu: '2027-04-01', trang_thai: 'mo' },
  vai_tro: 'truong_chi',
  pham_vi: 'chi',
  co_the_ghi: true,
  chi_cua_toi: ['A'],
  nha_cua_toi: ['A1'],
  tong: { so_dong: 4, phai_thu: 600000, da_thu: 300000 },
  theo_chi: [
    { root_id: 'A', ho_ten: 'GỐC A', doi: 2, truong_chi: 'Trưởng chi A', so_dong: 2, so_can_thu: 1 },
    { root_id: '', ho_ten: '', doi: null, so_dong: 2 },
  ],
  dong: [
    { member_id: 'A', ho_ten: 'GỐC A', doi: 2, nam_sinh: '1940', so_tien: 200000, mien: true, ly_do_mien: 'Từ 80 tuổi', chi: 'A', phai_thu: 0, da_dong: 0 },
    { member_id: 'A1', ho_ten: 'NGUYỄN VĂN AN', doi: 3, nam_sinh: '1965', so_tien: 200000, chi: 'A', phai_thu: 200000, da_dong: 200000, cong_duc: 50000 },
    { member_id: 'X1', ho_ten: 'Trần Thị Bé', doi: 3, nam_sinh: '', so_tien: 200000, chi: '', phai_thu: 200000, da_dong: 100000, nguon: 'them_tay' },
    { member_id: 'X2', ho_ten: 'Lê <script>', doi: 4, nam_sinh: '2000', so_tien: 200000, chi: '', phai_thu: 200000, da_dong: 0 },
  ],
  phieu: [{ id: 'p1', so_phieu: 7, member_id: 'A1', ho_ten: 'NGUYỄN VĂN AN', loai: 'cong_duc', so_tien: 50000, hinh_thuc: 'chuyen_khoan', huy: false }],
};
const v = normalizeXemDot(raw);
ok(v.dot.cach_tinh === 'dinh' && v.dot.muc_moi_suat === 200000 && v.pham_vi === 'chi' && v.co_the_ghi, 'chuan hoa dot');
ok(v.tong.so_mien === 0 && v.tong.da_thu === 300000, 'tong thieu truong thi ve 0');
ok(v.theo_chi[1].doi === null && v.theo_chi[0].so_can_thu === 1, 'chuan hoa theo chi');
ok(v.dong[2].nguon === 'them_tay' && v.dong[0].nguon === 'tu_dong' && v.dong[0].mien, 'chuan hoa dong');
ok(v.phieu[0].loai === 'cong_duc' && v.phieu[0].hinh_thuc === 'chuyen_khoan', 'chuan hoa phieu');
const bad = normalizeXemDot(null);
ok(bad.dong.length === 0 && bad.pham_vi === 'nha' && !bad.co_the_ghi, 'du lieu hong khong lam vo man hinh');

// ---- trạng thái ----
ok(trangThaiDong(v.dong[0]) === 'mien', 'mien');
ok(trangThaiDong(v.dong[1]) === 'du', 'da du');
ok(trangThaiDong(v.dong[2]) === 'mot_phan', 'con thieu');
ok(trangThaiDong(v.dong[3]) === 'chua', 'chua dong');
ok(trangThaiDong({ mien: false, phai_thu: 0, da_dong: 0 }) === 'khong_thu', 'phai thu 0 la khong thu');

// ---- lọc, nhóm ----
const all = { chi: null, trangThai: 'tat_ca' as const, query: '' };
ok(locDong(v.dong, { ...all, query: 'nguyen an' }).map((d) => d.member_id).join() === 'A1', 'tim khong dau');
ok(locDong(v.dong, { ...all, query: 'x2' }).length === 1, 'tim theo ma');
ok(locDong(v.dong, { ...all, chi: '' }).length === 2, 'loc chi chua co truong chi');
ok(locDong(v.dong, { ...all, trangThai: 'chua' }).map((d) => d.member_id).join() === 'X2', 'loc chua dong');
const groups = nhomTheoChi(v.dong, v.theo_chi);
ok(groups.map((g) => g.chi).join('|') === 'A|', 'nhom theo thu tu chi cua may chu');
const tg = tongDong(v.dong);
ok(tg.phaiThu === 600000 && tg.daDong === 300000 && tg.conThieu === 300000 && tg.soDu === 1 && tg.soCanThu === 3,
  'tong mot nhom ' + JSON.stringify(tg));
ok(chiLabel(v.theo_chi[0]) === 'Chi GỐC A (đời 2)' && chiLabel(v.theo_chi[1]) === 'Chưa có trưởng chi', 'nhan chi');

// ---- tin nhắn Zalo ----
const rowsA: QuyDong[] = v.dong;
let msg = tinNhanZalo(v.dot, 'Chi GỐC A (đời 2)', rowsA, { kemTen: false, nguoiThu: 'Trưởng chi A' });
ok(msg.startsWith('GIỖ TỔ 2027 (10/3 ÂM LỊCH)') && msg.includes('Mức đóng: 200.000 đ/suất. Hạn: 01/04/2027.'), 'tin nhan: tieu de, muc, han');
ok(msg.includes('Đã đủ 1/3 suất; đã thu 300.000 đ, còn thiếu 300.000 đ.'), 'tin nhan: tong');
ok(!msg.includes('Trần Thị Bé') && msg.includes('liên hệ Trưởng chi A'), 'mac dinh khong kem ten tung nguoi');
msg = tinNhanZalo(v.dot, 'Chi', rowsA, { kemTen: true });
ok(msg.includes('Cảm ơn các gia đình đã đóng (1):\n1. NGUYỄN VĂN AN'), 'kem ten: danh sach da dong');
ok(msg.includes('1. Trần Thị Bé — còn 100.000 đ') && msg.includes('2. Lê <script> — 200.000 đ'), 'kem ten: chua dong / con thieu');
ok(!msg.includes('GỐC A —'), 'nguoi mien khong nam trong danh sach chua dong');

// ---- trang in ----
const html = htmlInDanhSach({ ...v.dot, trang_thai: 'mo' }, 'Chi <A>', rowsA, { tenHo: 'Nguyễn', truongChi: 'Trưởng chi A', inLuc: new Date(2026, 11, 17, 9, 5) });
ok(html.startsWith('<!DOCTYPE html>') && html.includes('<meta charset="utf-8">'), 'trang in day du');
ok(!html.includes('<script>') && html.includes('Lê &lt;script&gt;') && html.includes('Chi &lt;A&gt;'), 'trang in thoat ky tu HTML');
ok(html.includes('<td colspan="4">Cộng (4 người)</td>') && html.includes('<td class="r">600.000</td>'), 'trang in co dong cong');
ok(html.includes('Miễn: Từ 80 tuổi') && html.includes('In lúc 09:05 17/12/2026'), 'trang in ghi mien, thoi diem in');
ok(escapeHtml(`a&b"c'`) === 'a&amp;b&quot;c&#39;', 'escapeHtml');

// ---- giai đoạn 2–4: chuẩn hóa ----
const raw2 = {
  ...raw,
  quan_ly: true,
  la_thu_quy: true,
  xem_bao_cao: true,
  dot: { ...raw.dot, ma_ck: 'GH27', cong_bo: true, cong_bo_luc: '2027-04-20T10:00:00Z' },
  dong: raw.dong.map((d, i) => ({ ...d, ma: i + 1 })),
  quy: {
    ton_dau: 1000000, thu_dinh: 300000, thu_cong_duc: 550000, tong_thu: 850000, thu_tien_mat: 300000,
    thu_chuyen_khoan: 550000, tong_chi: 400000, chi_tien_mat: 400000, chi_chuyen_khoan: 0, so_nguoi_cong_duc: 2,
    theo_hang_muc: [{ hang_muc: 'le_vat', so_tien: 400000, so_phieu: 1 }, { hang_muc: 'xang_xe', so_tien: 0, so_phieu: 0 }],
    ton_cuoi: 1450000,
  },
  bao_cao_chi: [{ root_id: 'A', ho_ten: 'GỐC A', doi: 2, so_can_thu: 1, so_du: 1, phai_thu: 200000, da_thu: 200000, con_thieu: 0 }],
  phieu_chi: [
    { id: 'c1', so_phieu: 1, hang_muc: 'le_vat', noi_dung: 'Hương <hoa>', so_tien: 400000, hinh_thuc: 'tien_mat', ngay_chi: '2027-04-10', nguoi_nhan: 'Chợ', huy: false },
    { id: 'c2', so_phieu: 2, hang_muc: 'an_uong', noi_dung: 'Ghi nhầm', so_tien: 999000, hinh_thuc: 'tien_mat', ngay_chi: '2027-04-10', huy: true },
  ],
  bang_vang: [
    { member_id: '', ten: 'Người hảo tâm', so_tien: 500000, so_lan: 1, an_danh: true, ten_that: 'BÍ MẬT' },
    { member_id: 'A1', ten: 'NGUYỄN VĂN AN', so_tien: 50000, so_lan: 1, an_danh: false, ten_that: 'không dùng' },
  ],
  bao: [{ id: 'b1', member_id: 'A1', ho_ten: 'NGUYỄN VĂN AN', so_tien: 200000, hinh_thuc: 'chuyen_khoan', trang_thai: 'la', phieu_ids: ['p1'] }],
};
const v2 = normalizeXemDot(raw2);
ok(v2.dot.ma_ck === 'GH27' && v2.dot.cong_bo && v2.quan_ly && v2.la_thu_quy && v2.xem_bao_cao, 'chuan hoa dot moi, quyen quan ly');
ok(v2.dong[1].ma === 2 && v.dong[0].ma === null, 'chuan hoa ma tung dong (thieu = null)');
ok(v2.quy !== null && v2.quy.theo_hang_muc[1].hang_muc === 'khac' && v2.quy.ton_cuoi === 1450000, 'chuan hoa bao cao, hang muc la thanh khac');
ok(v2.bang_vang[1].ten_that === '' && v2.bang_vang[0].ten_that === 'BÍ MẬT', 'ten that chi giu cho nguoi an danh');
ok(v2.bao[0].trang_thai === 'cho' && v2.bao[0].phieu_ids[0] === 'p1', 'chuan hoa lan bao');
ok(v.quy === null && !v.xem_bao_cao && v.bang_vang.length === 0 && v.bao.length === 0, 'khong co bao cao thi khong xem');
ok(!normalizeXemDot({ ...raw2, quy: null }).xem_bao_cao, 'xem_bao_cao ma thieu so lieu thi coi nhu khong');
ok(tenBangVang(v2.bang_vang[0]) === 'Người hảo tâm' && tenBangVang(v2.bang_vang[0], true) === 'Người hảo tâm (BÍ MẬT)'
  && tenBangVang(v2.bang_vang[1], true) === 'NGUYỄN VĂN AN', 'ten tren bang vang');
const kq = normalizeKetQuaSaoKe({ ghi: 2, loi: [{ i: 3, loi: 'x' }] });
ok(kq.ghi === 2 && kq.loi[0].i === 3 && normalizeKetQuaSaoKe(null).loi.length === 0, 'chuan hoa ket qua sao ke');

// ---- chuyển khoản ----
const cd = normalizeCaiDat({ ngan_hang_bin: '970436', ngan_hang_ten: '', so_tai_khoan: '0123456789', chu_tai_khoan: 'NGUYEN VAN HOA', thu_quy: ['Hòa', ''] });
const tk = taiKhoanQuy(cd);
ok(tk !== null && tk.nganHang === 'Vietcombank' && cd.thu_quy.length === 1, 'tai khoan quy: ten ngan hang theo BIN');
ok(taiKhoanQuy(normalizeCaiDat({})) === null && taiKhoanQuy(null) === null, 'chua dat tai khoan thi null');
ok(noiDungCkDong(v2.dot, v2.dong[1]) === 'GH27 0002' && noiDungCkDong(v.dot, v.dong[1]) === '', 'noi dung chuyen khoan tung nguoi');
const qr = chuoiVietQr(tk, 200000, 'GH27 0002');
ok(qr.includes('0010A000000727') && qr.includes('5406200000') && qr.includes('0809GH27 0002')
  && qr.endsWith(crc16Ccitt(qr.slice(0, -4))), 'chuoi VietQR co ngan hang, so tien, noi dung, CRC');
ok(chuoiVietQr(null, 1, 'x') === '' && chuoiVietQr({ ...tk!, bin: '12' }, 1, 'x') === '', 'tai khoan sai thi khong ve QR');

// ---- tin nhắn, trang in có mã chuyển khoản ----
msg = tinNhanZalo(v2.dot, 'Chi', v2.dong, { kemTen: true, taiKhoan: tk });
ok(msg.includes('1. Trần Thị Bé — còn 100.000 đ — ND: GH27 0003'), 'tin nhan: ma chuyen khoan canh ten ' + msg);
ok(msg.includes('Chuyển khoản: Vietcombank — STK 0123456789 — NGUYEN VAN HOA.'), 'tin nhan: tai khoan quy');
msg = tinNhanZalo(v2.dot, 'Chi', v2.dong, { kemTen: false, taiKhoan: tk });
ok(msg.includes('GH27 + mã 4 số') && !msg.includes('ND: '), 'tin nhan khong kem ten: huong dan ma');
ok(!tinNhanZalo(v2.dot, 'Chi', v2.dong, { kemTen: true }).includes('ND:'), 'chua co tai khoan thi khong ghi ma');
const html2 = htmlInDanhSach(v2.dot, 'Chi A', v2.dong, { tenHo: 'Nguyễn', taiKhoan: tk });
ok(html2.includes('<th>Mã CK</th>') && html2.includes('<td class="c ma">GH27 0004</td>') && html2.includes('<td colspan="5">'),
  'trang in: cot ma chuyen khoan');
ok(html2.includes('Vietcombank — STK 0123456789'), 'trang in: tai khoan quy');

// ---- báo cáo thu chi, bảng vàng ----
const bc = htmlBaoCao(v2.dot, { quy: v2.quy!, bao_cao_chi: v2.bao_cao_chi, phieu_chi: v2.phieu_chi, bang_vang: v2.bang_vang },
  { tenHo: 'Nguyễn', thuQuy: 'Hòa', inLuc: new Date(2027, 3, 20, 8, 0) });
ok(bc.startsWith('<!DOCTYPE html>') && bc.includes('Tồn quỹ cuối kỳ</td><td class="r">1.450.000</td>'), 'bao cao: ton cuoi');
ok(bc.includes('Hương &lt;hoa&gt;') && !bc.includes('Ghi nhầm'), 'bao cao: thoat HTML, bo phieu chi da huy');
ok(bc.includes('Người hảo tâm') && !bc.includes('BÍ MẬT'), 'bao cao khong lo ten nguoi an danh');
ok(bc.includes('Chi GỐC A (đời 2)') && bc.includes('Thu công đức (2 người)'), 'bao cao: theo chi, so nguoi cong duc');
ok(!htmlBaoCao(v2.dot, { quy: v2.quy!, bao_cao_chi: [], phieu_chi: [], bang_vang: v2.bang_vang }, { tenHo: 'N', kemBangVang: false })
  .includes('Bảng vàng'), 'bao cao co the bo bang vang');
const bv = htmlBangVang(v2.dot, v2.bang_vang, { tenHo: 'Nguyễn' });
ok(bv.includes('Bảng vàng công đức') && bv.includes('550.000 đ') && !bv.includes('BÍ MẬT'), 'trang bang vang');
const tbc = tinNhanBaoCao(v2.dot, v2.quy!, v2.bang_vang, { kemBangVang: true, ngay: new Date(2027, 3, 20) });
ok(tbc.includes('Tồn quỹ đầu: 1.000.000 đ') && tbc.includes('- Lễ vật, hương hoa: 400.000 đ')
  && tbc.includes('1. Người hảo tâm — 500.000 đ') && tbc.includes('Số liệu đến ngày 20/04/2027.') && !tbc.includes('BÍ MẬT'),
  'tin nhan bao cao ' + tbc);

// ---- (rà soát 12/2026) còn thiếu cộng theo TỪNG người, như database ----
// Chi A: A1 chưa đóng 200.000 đ, A2 phải thu 200.000 đ mà đã đóng 300.000 đ
// (dữ liệu cũ, trước khi máy chủ giữ nguyên dòng đã đóng). Trừ trên tổng ra
// "còn thiếu 0 đ" trong khi A1 chưa đóng.
const dongLech = [
  { ...v.dong[0], member_id: 'L1', mien: false, phai_thu: 200000, da_dong: 0 },
  { ...v.dong[0], member_id: 'L2', mien: false, phai_thu: 200000, da_dong: 300000 },
  { ...v.dong[0], member_id: 'L3', mien: true, phai_thu: 0, da_dong: 300000 },
] as QuyDong[];
const tl = tongDong(dongLech);
ok(tl.phaiThu === 400000 && tl.daDong === 600000 && tl.conThieu === 200000,
  'con thieu = tong phan thieu tung nguoi, nguoi dong du khong bu cho nguoi chua dong ' + JSON.stringify(tl));
ok(tinNhanZalo(v.dot, 'Chi A', dongLech, { kemTen: false }).includes('còn thiếu 200.000 đ'), 'tin Zalo ghi dung so con thieu');

// ---- (rà soát 12/2026) tồn đầu đã chốt lệch sổ hiện tại ----
ok(v2.quy!.ton_dau_lech === 0 && ghiChuTonDauLech(v2.quy!) === '', 'khong lech: khong co ghi chu (du lieu ban cu thieu truong nay = 0)');
const qLech = { ...v2.quy!, ton_dau_lech: -3000000 };
const gc = ghiChuTonDauLech(qLech);
ok(gc.includes('1.000.000 đ') && gc.includes('−3.000.000 đ') && /số đã chốt/.test(gc), 'ghi chu lech ton dau: ' + gc);
ok(htmlBaoCao(v2.dot, { quy: qLech, bao_cao_chi: [], phieu_chi: [], bang_vang: [] }, { tenHo: 'N', kemBangVang: false }).includes('số đã chốt'),
  'bao cao in co ghi chu lech ton dau');
ok(tinNhanBaoCao(v2.dot, qLech, [], { kemBangVang: false }).includes('số đã chốt'), 'tin nhan bao cao co ghi chu lech ton dau');
ok(!tbc.includes('số đã chốt'), 'khong lech thi tin nhan khong co ghi chu');

console.log(`\n${pass} dat, ${fail} truot`);
process.exit(fail ? 1 : 0);
