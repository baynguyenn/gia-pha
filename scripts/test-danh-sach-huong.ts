// Test src/utils/danhSachHuong.ts: đọc số tiền, đọc bảng dán vào, tìm, tổng,
// tin Zalo, trang in. Tên trong test là tên bịa.
// Chạy: node scripts/run-tests.mjs danh-sach-huong
import {
  bangCsv,
  docBang,
  docSoTien,
  htmlDanhSach,
  locDongHuong,
  loiDanhSach,
  loiMayChu,
  tinNhanDanhSach,
  toDanhSachHuong,
  tongTien,
  type DanhSachHuong,
} from '../src/utils/danhSachHuong';

let pass = 0;
let fail = 0;
function check(ten: string, dung: boolean, them: unknown = '') {
  if (dung) pass += 1;
  else {
    fail += 1;
    console.error(`TRƯỢT: ${ten}`, them);
  }
}

for (const [s, n] of [
  ['', 0], ['500000', 500000], ['500.000', 500000], ['500,000 đ', 500000], ['1.500.000đ', 1500000],
  ['500k', 500000], ['500 nghìn', 500000], ['2 triệu', 2000000], ['1,5tr', 1500000],
  ['50.00', null], ['năm trăm', null], ['500?', null], ['-5', null], ['9999999999999', null],
] as [string, number | null][]) check(`đọc tiền "${s}"`, docSoTien(s) === n, docSoTien(s));

let kq = docBang('Nguyễn Văn Thử\tHà Nội\t500.000\t\t\nTrần Thị Mẫu\t\t\t1 lẵng hoa\tcháu ngoại\n');
check('dán từ Excel, không tiêu đề', kq.loi.length === 0 && kq.dong.length === 2 && kq.dong[0].so_tien === 500000 && kq.dong[1].hien_vat === '1 lẵng hoa', kq);
kq = docBang('STT;Số tiền;Họ và tên\n1;200k;Lê Văn Ví Dụ\n');
check('có tiêu đề thì theo tên cột, bỏ STT', kq.loi.length === 0 && kq.dong[0].ten === 'Lê Văn Ví Dụ' && kq.dong[0].so_tien === 200000, kq);
kq = docBang('A;;500?\n;HN;100\n');
check('báo lỗi tiền khó đọc và thiếu tên kèm số dòng', kq.loi.length === 2 && kq.loi[0].startsWith('Dòng 1') && kq.loi[1].startsWith('Dòng 2'), kq.loi);
check('500,000 bị dấu phẩy cắt đôi thì báo', docBang('A,HN,500,000').loi.length === 1);
check('cột lạ thì báo', docBang('Họ tên;Tuổi\nA;5').loi.length === 1);
check('thừa cột thì báo', docBang('Họ tên;Số tiền\nA;5;x').loi.length === 1);
check('một cột chỉ có tên vẫn đọc được', docBang('Nguyễn A\nTrần B').dong.length === 2);

const ds: DanhSachHuong = {
  id: '1', tieu_de: 'Khánh thành <b>', ngay: '2026-12-20', ghi_chu: '', phien_ban: 1, luu_boi: '', luu_luc: '',
  dong: [
    { ten: 'Nguyễn Văn Thử', dia_chi: 'Hà Nội', so_tien: 500000, hien_vat: '', ghi_chu: '' },
    { ten: 'Trần, "Mẫu"', dia_chi: '', so_tien: 0, hien_vat: '1 lẵng hoa', ghi_chu: '=x' },
  ],
};
const lai = docBang(bangCsv(ds.dong));
check('tải CSV rồi nhập lại không đổi', JSON.stringify(lai.dong) === JSON.stringify(ds.dong) && lai.loi.length === 0, lai);
check('tổng tiền', tongTien(ds.dong) === 500000);
const loc = locDongHuong(ds.dong, 'tran mau');
check('tìm không dấu, giữ số thứ tự gốc', loc.length === 1 && loc[0].stt === 2, loc);
check('tìm theo hiện vật', locDongHuong(ds.dong, 'lang hoa')[0]?.stt === 2);
const tin = tinNhanDanhSach(ds);
check('tin Zalo', tin.includes('1. Nguyễn Văn Thử (Hà Nội): 500.000 đ') && tin.includes('Ngày 20/12/2026') && tin.includes('Tổng: 2 dòng, 500.000 đ'), tin);
const html = htmlDanhSach(ds, 'Nguyễn');
check('trang in thoát ký tự HTML', html.includes('&lt;b&gt;') && !html.includes('thành <b>'));
check('trang in có tổng', html.includes('500.000'));
check('lưu được danh sách đúng', loiDanhSach(ds) === '');
check('thiếu tên danh sách', loiDanhSach({ ...ds, tieu_de: ' ' }) !== '');
check('dòng thiếu tên', loiDanhSach({ ...ds, dong: [{ ...ds.dong[0], ten: '' }] }).includes('Dòng 1'));
check('dữ liệu máy chủ null thành danh sách rỗng', toDanhSachHuong(null).length === 0);
check('dịch lỗi máy chủ', loiMayChu('Could not find the function public.gift_lists').includes('schema.sql') && loiMayChu('Danh sach vua duoc nguoi khac sua').includes('máy khác'));

console.log(`\n${pass} đạt, ${fail} trượt`);
if (fail > 0) process.exit(1);
