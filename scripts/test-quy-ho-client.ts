// Test src/utils/quyHo.ts: chuẩn hóa dữ liệu sổ quỹ, trạng thái từng dòng,
// tiền / ngày, lọc, nhóm theo chi, tin nhắn Zalo, trang in A4.
import {
  chiLabel,
  chuaRoNamSinh,
  escapeHtml,
  formatNgay,
  formatVnd,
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

console.log(`\n${pass} dat, ${fail} truot`);
process.exit(fail ? 1 : 0);
