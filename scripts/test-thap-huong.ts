// Test tiện ích "Thắp hương tưởng niệm" (src/utils/thapHuong.ts):
//   - chuẩn hóa kết quả máy chủ, lời gọn khoảng trắng, ngày giờ Việt Nam;
//   - câu số nén, câu báo lỗi tiếng Việt;
//   - bản chạy thử lưu trên máy: mỗi người một nén mỗi ngày, thắp lại thì
//     sửa lời, xóa lời vẫn tính nén, dữ liệu hỏng coi như trống.
// Chạy: node scripts/run-tests.mjs test-thap-huong.ts
import {
  LOI_TOI_DA,
  cauSoNen,
  chuanLoi,
  docCuc,
  ngayVN,
  thapCuc,
  thapHuongErrorMessage,
  toThapHuong,
  tomTatCuc,
  xoaLoiCuc,
} from '../src/utils/thapHuong';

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

// --- Chuẩn hóa ---
check('máy chủ trả null: trống', toThapHuong(null), { tong: 0, hom_nay: 0, da_thap: false, loi_cua_toi: '', loi: [] });
check(
  'kết quả máy chủ',
  toThapHuong({
    tong: '3',
    hom_nay: 1,
    da_thap: true,
    loi_cua_toi: 'Nhớ ông',
    loi: [
      { id: 'a', loi: 'Nhớ ông', boi: 'Cháu', luc: '2026-12-20T01:00:00Z', xoa_duoc: true },
      { id: 'b', loi: '', boi: 'X', luc: '' },
      null,
    ],
  }),
  {
    tong: 3,
    hom_nay: 1,
    da_thap: true,
    loi_cua_toi: 'Nhớ ông',
    loi: [{ id: 'a', loi: 'Nhớ ông', boi: 'Cháu', luc: '2026-12-20T01:00:00Z', xoa_duoc: true }],
  },
);
check('lời gọn khoảng trắng, xuống dòng', chuanLoi('  Con   cháu\n nhớ ơn  '), 'Con cháu nhớ ơn');
check('ngày Việt Nam: 17:30 UTC là sáng hôm sau', ngayVN(new Date('2026-12-19T17:30:00Z')), '2026-12-20');
check('ngày Việt Nam: 16:59 UTC vẫn hôm đó', ngayVN(new Date('2026-12-19T16:59:00Z')), '2026-12-19');
check('chưa ai thắp', cauSoNen({ tong: 0, hom_nay: 0, da_thap: false, loi_cua_toi: '', loi: [] }), 'Chưa có ai thắp hương');
check('số nén', cauSoNen({ tong: 1200, hom_nay: 3, da_thap: false, loi_cua_toi: '', loi: [] }), 'Đã có 1.200 nén hương · hôm nay 3');
check('số nén, hôm nay chưa ai', cauSoNen({ tong: 5, hom_nay: 0, da_thap: false, loi_cua_toi: '', loi: [] }), 'Đã có 5 nén hương');

// --- Câu báo lỗi ---
check('lỗi tài khoản dùng chung', thapHuongErrorMessage('Tai khoan dung chung khong thap huong duoc').startsWith('Tài khoản dùng chung'), true);
check('lỗi người còn sống', thapHuongErrorMessage('Chi thap huong cho nguoi da khuat tren cay'), 'Chỉ thắp hương cho người đã khuất có trên gia phả.');
check('lỗi lời dài', thapHuongErrorMessage('Loi tuong nho dai qua 200 ky tu').includes('200'), true);
check('lỗi quá 100 nén', thapHuongErrorMessage('Hom nay ban da thap 100 nen huong, mai thap tiep').includes('100 nén'), true);
check('máy chủ chưa có hàm', thapHuongErrorMessage('Could not find the function public.light_incense').includes('schema.sql'), true);
check('mất mạng', thapHuongErrorMessage('TypeError: Failed to fetch').startsWith('Mất mạng'), true);

// --- Bản chạy thử ---
const sang = new Date('2026-12-20T01:00:00Z');
const chieu = new Date('2026-12-20T09:00:00Z');
const mai = new Date('2026-12-21T01:00:00Z');
let rows = thapCuc([], 'T', '  Nhớ   cụ ', sang);
check('thắp nén đầu', tomTatCuc(rows, 'T', sang).tong, 1);
check('lời được gọn', rows[0].loi, 'Nhớ cụ');
rows = thapCuc(rows, 'T', 'Sửa lời', chieu);
check('thắp lại trong ngày: không thêm nén, sửa lời', [rows.length, rows[0].loi], [1, 'Sửa lời']);
rows = thapCuc(rows, 'T', '   ', chieu);
check('thắp lại không lời: giữ lời', rows[0].loi, 'Sửa lời');
rows = thapCuc(rows, 'T', '', mai);
let t = tomTatCuc(rows, 'T', mai);
check('hôm sau thắp tiếp', [t.tong, t.hom_nay, t.da_thap, t.loi_cua_toi], [2, 1, true, '']);
check('lời hiện mới trước, chỉ lời không trống', t.loi.map((l) => l.loi), ['Sửa lời']);
check('người khác trên cây không lẫn', tomTatCuc(rows, 'A', mai).tong, 0);
rows = xoaLoiCuc(rows, rows[0].id);
t = tomTatCuc(rows, 'T', mai);
check('xóa lời: nén vẫn tính', [t.tong, t.loi.length], [2, 0]);
let loiDai = '';
try {
  thapCuc([], 'T', 'a'.repeat(LOI_TOI_DA + 1), sang);
} catch (e) {
  loiDai = thapHuongErrorMessage((e as Error).message);
}
check('lời dài quá bị chặn', loiDai.includes('200'), true);
check('lời đúng 200 chữ được', thapCuc([], 'T', 'a'.repeat(LOI_TOI_DA), sang).length, 1);
check('dữ liệu hỏng: trống', [docCuc('{hỏng'), docCuc('{"a":1}'), docCuc(null)], [[], [], []]);
check('đọc lại dữ liệu đã lưu', docCuc(JSON.stringify(rows)).length, 2);

console.log(`test-thap-huong: ${pass} đạt, ${fail} lỗi`);
if (fail) process.exit(1);
