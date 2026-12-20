// Trang đầu đơn giản: ngày âm hiện ở đầu trang và khi nào tự mở trang.
import { coTrangDau, moTrangDauKhiVao, ngayAmText, ngayDuongText } from '../src/utils/trangDau.ts';

let pass = 0;
let fail = 0;
function check(name: string, got: unknown, want: unknown) {
  if (JSON.stringify(got) === JSON.stringify(want)) {
    pass++;
  } else {
    fail++;
    console.error(`✗ ${name}\n   được: ${JSON.stringify(got)}\n   cần:  ${JSON.stringify(want)}`);
  }
}

// Ngày dương: thứ trong tuần.
check('dương 20/12/2026', ngayDuongText(new Date(2026, 11, 20)), 'Chủ nhật, 20/12/2026');
check('dương 1/1/2026', ngayDuongText(new Date(2026, 0, 1)), 'Thứ Năm, 1/1/2026');

// Ngày âm: Tết Bính Ngọ 17/2/2026 là mùng 1 tháng Giêng.
check('Tết Bính Ngọ', ngayAmText(new Date(2026, 1, 17)), 'Mùng 1 tháng Giêng năm Bính Ngọ');
// Rằm tháng Giêng 2026: 3/3/2026.
check('Rằm tháng Giêng', ngayAmText(new Date(2026, 2, 3)), 'Ngày 15 tháng Giêng năm Bính Ngọ');
// Mùng 10 vẫn đọc "Mùng", 11 trở đi đọc "Ngày".
check('mùng 10', ngayAmText(new Date(2026, 1, 26)).startsWith('Mùng 10 '), true);
check('ngày 11', ngayAmText(new Date(2026, 1, 27)).startsWith('Ngày 11 '), true);
// Tháng nhuận: năm 2025 nhuận tháng 6; 25/7/2025 là mùng 1 tháng 6 nhuận.
check('tháng nhuận', ngayAmText(new Date(2025, 6, 25)), 'Mùng 1 tháng Sáu nhuận năm Ất Tỵ');

// Khi nào tự mở trang đầu.
check('chưa chọn, Thành viên', moTrangDauKhiVao(null, 'member'), true);
check('chưa chọn, Admin', moTrangDauKhiVao(null, 'admin'), false);
check('chưa chọn, trưởng chi', moTrangDauKhiVao(null, 'truong_chi'), false);
check('đã bật, Admin', moTrangDauKhiVao('1', 'admin'), true);
check('đã tắt, Thành viên', moTrangDauKhiVao('0', 'member'), false);
check('giá trị lạ coi như chưa chọn', moTrangDauKhiVao('x', 'member'), true);

// Có nút Trang đầu không: gia phả trống (máy chủ chưa nhập dữ liệu) vẫn có.
check('có người', coTrangDau(false, 44), true);
check('gia phả trống, tải xong', coTrangDau(false, 0), true);
check('đang tải lần đầu, chưa có ai', coTrangDau(true, 0), false);
check('đang tải lại, đã có người', coTrangDau(true, 44), true);

console.log(`test-trang-dau: ${pass} đạt, ${fail} lỗi`);
if (fail) process.exit(1);
