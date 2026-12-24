// Test src/utils/vietQr.ts, qrSvg.ts, saoKe.ts: mã VietQR, SVG, đọc và ghép sao kê.
import {
  NGAN_HANG,
  chuanHoaNoiDungCk,
  crc16Ccitt,
  docMaTuNoiDung,
  kiemTaiKhoan,
  noiDungCk,
  taoVietQr,
  timNganHang,
} from '../src/utils/vietQr';
import { qrSvg, qrSvgMarkup } from '../src/utils/qrSvg';
import {
  cungDongSaoKe,
  docSaoKe,
  docSaoKeChiTiet,
  ghepSaoKe,
  tachTheoConThieu,
  type DongCanThu,
  type PhieuDaCo,
} from '../src/utils/saoKe';

let pass = 0;
let fail = 0;
const ok = (cond: boolean, msg: string) => {
  if (cond) {
    pass++;
    console.log('OK  ', msg);
  } else {
    fail++;
    console.log('TRUOT', msg);
  }
};
const throws = (f: () => unknown) => {
  try {
    f();
    return false;
  } catch {
    return true;
  }
};

// --- vietQr ---
ok(crc16Ccitt('123456789') === '29B1', 'crc16 chuẩn 29B1');
ok(crc16Ccitt('') === 'FFFF', 'crc16 chuỗi rỗng = FFFF');
ok(NGAN_HANG.length === 45 && NGAN_HANG[0].ma === 'VCB', 'danh sách ngân hàng đủ 45');
ok(timNganHang('970422')?.ma === 'MB' && timNganHang('000000') === undefined, 'timNganHang');
ok(chuanHoaNoiDungCk('Giỗ họ Đinh 0042') === 'GIO HO DINH 0042', 'chuẩn hóa nội dung CK');
ok(chuanHoaNoiDungCk('a'.repeat(40)).length === 25, 'cắt 25 ký tự');
ok(chuanHoaNoiDungCk('  Xin  chào!!  ') === 'XIN CHAO', 'gộp khoảng trắng, bỏ dấu câu');
ok(kiemTaiKhoan('970422', '0123456789') === '', 'tài khoản hợp lệ');
ok(kiemTaiKhoan('97042', '123') !== '', 'BIN sai');
ok(kiemTaiKhoan('970422', '') !== '', 'số TK rỗng');
ok(kiemTaiKhoan('970422', '1'.repeat(20)) !== '', 'số TK quá dài');
ok(kiemTaiKhoan('970422', '12 34') !== '', 'số TK có khoảng trắng');
ok(noiDungCk('GH27', 42) === 'GH27 0042', 'noiDungCk pad 4');
ok(noiDungCk('GH27', 12345) === 'GH27 12345', 'noiDungCk 5 chữ số');
ok(noiDungCk('GH27', null) === 'GH27', 'noiDungCk null');

const q = taoVietQr({ bin: '970422', soTaiKhoan: '0123456789', soTien: 300000, noiDung: 'GH27 0042' });
ok(q.startsWith('000201010212'), 'QR có tiền bắt đầu 12');
ok(taoVietQr({ bin: '970422', soTaiKhoan: '0123456789' }).startsWith('000201010211'), 'QR không tiền bắt đầu 11');
ok(q.includes('0010A000000727') && q.includes('0208QRIBFTTA'), 'QR có GUID và dịch vụ');
ok(q.includes('5303704') && q.includes('5802VN'), 'QR có tiền tệ và quốc gia');
ok(q.includes('5406300000'), 'trường 54 đúng');
ok(q.includes('62130809GH27 0042'), 'trường 62/08 đúng');
ok(q.slice(-4) === crc16Ccitt(q.slice(0, -4)), 'CRC cuối khớp phần trước');
ok(q.slice(0, -4).endsWith('6304'), 'kết thúc bằng 6304 + crc');
const q19 = taoVietQr({ bin: '970422', soTaiKhoan: '1'.repeat(19) });
ok(q19.includes('01' + '33' + '0006970422' + '0119' + '1'.repeat(19)), 'tlv số TK dài 19');
ok(q19.includes('3863' + '0010A000000727'), 'trường 38 dài 63');
ok(!q19.includes('6213'), 'không có nội dung thì không có trường 62');
ok(!taoVietQr({ bin: '970422', soTaiKhoan: '1', noiDung: '!!!' }).includes('0802'), 'nội dung rỗng sau chuẩn hóa bỏ trường 62');
ok(throws(() => taoVietQr({ bin: '12', soTaiKhoan: '1' })), 'ném lỗi BIN sai');
ok(throws(() => taoVietQr({ bin: '970422', soTaiKhoan: '1', soTien: -5 })), 'ném lỗi tiền âm');
ok(throws(() => taoVietQr({ bin: '970422', soTaiKhoan: '1', soTien: 1.5 })), 'ném lỗi tiền lẻ');
ok(throws(() => taoVietQr({ bin: '970422', soTaiKhoan: '1', soTien: 1e12 })), 'ném lỗi tiền quá lớn');

ok(docMaTuNoiDung('GH27 0042', 'GH27') === 42, 'đọc mã: GH27 0042');
ok(docMaTuNoiDung('gh27-0042', 'GH27') === 42, 'đọc mã: gh27-0042');
ok(docMaTuNoiDung('GH270042', 'GH27') === 42, 'đọc mã: GH270042');
ok(docMaTuNoiDung('NGUYEN VAN A CHUYEN TIEN GH27 0042 FT2412345', 'GH27') === 42, 'đọc mã giữa câu');
ok(docMaTuNoiDung('XGH27 0042', 'GH27') === null, 'XGH27 → null');
ok(docMaTuNoiDung('GH27 00421', 'GH27') === 421, 'GH27 00421 → 421');
ok(docMaTuNoiDung('GH28 0042', 'GH27') === null, 'sai mã chi → null');
ok(docMaTuNoiDung('GH27 0042', '') === null, 'maCk rỗng → null');
ok(docMaTuNoiDung('Giỗ GH27 0007', 'gh27') === 7, 'maCk viết thường');
ok(docMaTuNoiDung('GH27 004212', 'GH27') === null, '6 chữ số → null');

// --- qrSvg ---
const s = qrSvg('hello', { margin: 4 });
ok(s.path.startsWith('M') && s.size > 8 && (s.size - 8) % 4 === 1, 'qrSvg size = module + 2*margin (phiên bản 1 = 21)');
ok(s.size === 29, 'chữ ngắn dùng QR 21 ô → size 29');
ok(qrSvg('hello', { margin: 0 }).size === 21, 'margin 0');
const mk = qrSvgMarkup('hello', { px: 100, title: 'A "B" <c>' });
ok(mk.startsWith('<svg') && mk.includes('viewBox="0 0 29 29"') && mk.includes('width="100"'), 'markup svg');
ok(mk.includes('&quot;B&quot; &lt;c&gt;') && mk.endsWith('</svg>'), 'markup escape title');

// --- docSaoKe ---
const excel = '15/03/2027\tFT2407412345\tNGUYEN VAN A GH27 0042\t\t300,000\t12,500,000';
const d1 = docSaoKe(excel);
ok(d1.length === 1 && d1[0].soTien === 300000, 'Excel: số tiền đầu');
ok(JSON.stringify(d1[0].cacSoTien) === '[300000,12500000]', 'Excel: các số tiền');
ok(d1[0].ngay === '2027-03-15', 'Excel: ngày');
const csv = '16/03/2027,FT99,TRAN THI B GH27 0043,,500000,9000000';
const d2 = docSaoKe(csv);
ok(d2.length === 1 && d2[0].soTien === 500000 && d2[0].ngay === '2027-03-16', 'CSV: ô số không định dạng');
const web = '2027-03-16 10:22:05 +500.000 VND ND: GH27 0043 TRAN THI B';
const d3 = docSaoKe(web);
ok(d3.length === 1 && d3[0].soTien === 500000 && d3[0].ngay === '2027-03-16', 'Web: ngày giờ + tiền có dấu +');
ok(docSaoKe('15/03/2027\tFT1\tCHI PHI\t-200,000\t5,000').length === 1 && docSaoKe('15/03/2027\tFT1\tCHI PHI\t-200,000\t5,000')[0].soTien === 5000, 'ghi nợ không lấy');
ok(docSaoKe('15/03/2027 CHI -200,000').length === 0, 'dòng chỉ có ghi nợ bị bỏ');
ok(docSaoKe('Ngày\tSố GD\tNội dung\tCó\tSố dư').length === 0, 'dòng tiêu đề bị bỏ');
ok(docSaoKe('\n\n').length === 0, 'dòng trống bị bỏ');
ok(docSaoKe('31/02/2027 GH27 0042 300,000')[0].ngay === '', 'ngày không hợp lệ bỏ qua');
ok(docSaoKe('15/03/27 GH27 0042 1,000,000.00 VND')[0].ngay === '2027-03-15', 'dd/mm/yy → 20yy');
ok(docSaoKe('15/03/27 GH27 0042 1,000,000.00 VND')[0].soTien === 1000000, 'bỏ phần lẻ .00');
ok(docSaoKe('15-03-2027 300.000 đ GH27 0042')[0].soTien === 300000, 'dd-mm-yyyy, "300.000 đ"');
ok(docSaoKe('15.03.2027 300,000VND GH27 0042')[0].soTien === 300000, 'dd.mm.yyyy, "300,000VND"');
ok(docSaoKe('15/03/2027 GH27 0042 FT2407')[0] === undefined, 'mã GH27 0042 không phải số tiền');
const dl = docSaoKe(excel + '\n' + web);
ok(dl[0].khoa === docSaoKe(excel)[0].khoa && dl[1].stt === 2, 'khóa ổn định khi dán lại, stt đúng');
ok(d1[0].khoa.startsWith('2027-03-15|300000|') && /^[A-Z0-9]+$/.test(d1[0].khoa.split('|')[2]), 'khóa đúng dạng');
ok(docSaoKe('x\n\n15/03/2027 300,000')[0].stt === 3, 'stt tính cả dòng trống');

// --- ghepSaoKe ---
const dong: DongCanThu[] = [
  { member_id: 'm1', ho_ten: 'Nguyễn A', ma: 42, phai_thu: 300000, da_dong: 0, mien: false },
  { member_id: 'm2', ho_ten: 'Trần B', ma: 43, phai_thu: 300000, da_dong: 100000, mien: false },
  { member_id: 'm3', ho_ten: 'Lê C', ma: 44, phai_thu: 300000, da_dong: 0, mien: true },
];
const L = (nd: string, tienS: string, ngay = '15/03/2027') => `${ngay}\tFT1\t${nd}\t${tienS}`;
const ctx = (phieu: PhieuDaCo[] = []) => ({ maCk: 'GH27', dong, phieu });

const g1 = ghepSaoKe(docSaoKe(L('GH27 0042', '300,000')), ctx())[0];
ok(g1.memberId === 'm1' && g1.dinh === 300000 && g1.congDuc === 0 && g1.chonSan && g1.canhBao.length === 0, 'ghép đủ tiền');
const g2 = ghepSaoKe(docSaoKe(L('GH27 0043', '500,000')), ctx())[0];
ok(g2.dinh === 200000 && g2.congDuc === 300000 && g2.chonSan, 'dư thành công đức');
ok(g2.canhBao.some((c) => c.includes('Dư 300.000 đ')), 'cảnh báo dư đúng định dạng tiền');
const g3 = ghepSaoKe(docSaoKe(L('GH27 0042', '300,000') + '\n' + L('GH27 0042', '300,000', '16/03/2027')), ctx());
ok(g3[0].dinh === 300000 && g3[1].dinh === 0 && g3[1].congDuc === 300000, 'lần chuyển 2 của cùng người thành công đức');
const g4 = ghepSaoKe(docSaoKe(L('GH27 0044', '300,000')), ctx())[0];
ok(g4.dinh === 0 && g4.congDuc === 300000 && g4.chonSan && g4.canhBao[0].includes('miễn'), 'người miễn → công đức');
const g5 = ghepSaoKe(docSaoKe(L('GH27 0099', '300,000')), ctx())[0];
ok(g5.memberId === '' && !g5.chonSan && g5.canhBao[0] === 'Mã 0099 không có trong danh sách', 'mã lạ');
const g6 = ghepSaoKe(docSaoKe(L('CHUYEN TIEN', '300,000')), ctx())[0];
ok(g6.ma === null && !g6.chonSan && g6.canhBao[0] === 'Không thấy mã người trong nội dung', 'không có mã');
const dk = docSaoKe(L('GH27 0042', '300,000'))[0];
const phieuKe: PhieuDaCo = { so_phieu: 7, member_id: 'm1', so_tien: 300000, hinh_thuc: 'chuyen_khoan', ngay_thu: '2027-03-15', huy: false, sao_ke_key: dk.khoa };
const g7 = ghepSaoKe([dk], ctx([phieuKe]))[0];
ok(g7.daGhi && !g7.chonSan && g7.canhBao.some((c) => c === 'Đã ghi rồi (phiếu #7)'), 'daGhi theo sao_ke_key');
ok(g7.memberId === 'm1' && g7.dinh === 0 && g7.congDuc === 0 && !g7.canhBao.some((c) => c.startsWith('Dư ')),
  'dòng đã ghi: vẫn biết người, không tách tiền, không cảnh báo dư');
const g8 = ghepSaoKe([dk], ctx([{ ...phieuKe, huy: true }]))[0];
ok(!g8.daGhi && g8.chonSan, 'phiếu đã hủy không tính là đã ghi');
const tay: PhieuDaCo = { so_phieu: 9, member_id: 'm1', so_tien: 300000, hinh_thuc: 'chuyen_khoan', ngay_thu: '2027-03-14', huy: false, sao_ke_key: '' };
const g9 = ghepSaoKe([dk], ctx([tay]))[0];
ok(!g9.chonSan && g9.canhBao.some((c) => c === 'Có thể đã ghi tay: phiếu #9, 300.000 đ ngày 14/03/2027'), 'nghi ghi tay trùng');
const g10 = ghepSaoKe([dk], ctx([{ ...tay, hinh_thuc: 'tien_mat' }]))[0];
ok(g10.chonSan, 'phiếu tiền mặt không bị nghi trùng');
const g11 = ghepSaoKe(docSaoKe('GH27 0042 300,000'), ctx())[0];
ok(!g11.chonSan && g11.canhBao.includes('Không đọc được ngày'), 'thiếu ngày → không chọn sẵn');

// --- Số giao dịch, số tài khoản, đơn vị tiền, ghi nợ (rà soát 12/2026) ---
const soGd = docSaoKe('5153\t20/12/2026\tNGUYEN VAN A GH27 0042\t300,000\t12,200,000')[0];
ok(soGd.soTien === 300000 && soGd.chacSoTien, 'số giao dịch đứng trước cột tiền không bị lấy làm tiền');
ok(JSON.stringify(soGd.cacSoTien) === '[5153,300000,12200000]', 'vẫn liệt kê đủ các số để chọn lại');
ok(docSaoKe('20/12/2026\t123156789\tGH27 0042\t300,000\t12,200,000')[0].soTien === 300000, 'số tài khoản đối ứng không bị lấy làm tiền');
ok(docSaoKe('20/12/2026\tGH27 0042\t300000 VND\t12,200,000')[0].soTien === 300000, 'ô "300000 VND" đọc được, không lấy số dư');
ok(docSaoKe('20/12/2026 GH27 0042 300000đ')[0].soTien === 300000, '"300000đ" trong dòng cách nhau bằng dấu cách');
ok(docSaoKe('20/12/2026\tGH27 0042\t300000.00')[0].soTien === 300000, 'ô "300000.00"');
ok(docSaoKe('20/12/2026\tPhi quan ly\t(200,000)\t12,000,000')[0].soTien === 12000000, 'ghi nợ trong ngoặc không lấy');
ok(docSaoKe('20/12/2026\tPhi quan ly\t200,000-\t12,000,000')[0].soTien === 12000000, 'ghi nợ dấu trừ đứng sau không lấy');
ok(docSaoKe('20/12/2026\tPhi quan ly\t- 200,000\t12,000,000')[0].soTien === 12000000, 'ghi nợ "- 200,000" trong ô không lấy');
ok(docSaoKe('20/12/2026 GH27 0042 - 300,000 VND')[0].soTien === 300000, 'gạch nối trong câu chữ không bị coi là ghi nợ');
const ct1 = docSaoKeChiTiet('20/12/2026\tGH27 0042\tba tram nghin\nNgày\tNội dung\n20/12/2026\tGH27 0043\t300,000');
ok(ct1.dong.length === 1 && ct1.boQua === 1, 'đếm dòng có ngày mà không đọc được số tiền; dòng tiêu đề không tính');
const tran3 = docSaoKe('5153,20/12/2026,GH27 0043,200000,9000000')[0];
ok(tran3.soTien === 5153 && !tran3.chacSoTien, 'ba số trần: chưa chắc số nào là tiền');
const gTran = ghepSaoKe([tran3], ctx())[0];
ok(gTran.dong.soTien === 200000 && gTran.dinh === 200000 && gTran.chonSan, 'số trần khớp số còn thiếu (200.000) thì lấy số đó');
ok(gTran.dong.khoa === tran3.khoa, 'đổi số tiền gợi ý không đổi khóa dòng');
const tran3b = docSaoKe('5153,20/12/2026,GH27 0042,450000,9000000')[0];
const gTranB = ghepSaoKe([tran3b], ctx())[0];
ok(!gTranB.chonSan && gTranB.canhBao.some((c) => c.startsWith('Dòng có nhiều số')), 'số trần không khớp: không chọn sẵn, có cảnh báo');
ok(cungDongSaoKe('2027-03-15|5153|ABC', '2027-03-15|300000|ABC'), 'cùng dòng, khác số tiền đã chọn');
ok(!cungDongSaoKe('2027-03-15|300000|ABC', '2027-03-16|300000|ABC') && !cungDongSaoKe('x', 'y') && cungDongSaoKe('x', 'x'), 'khác ngày / khóa lạ');
const gCu = ghepSaoKe([soGd], { maCk: 'GH27', dong, phieu: [{ ...phieuKe, ngay_thu: '2026-12-20', sao_ke_key: soGd.khoa.replace('|300000|', '|5153|') }] })[0];
ok(gCu.daGhi && !gCu.chonSan, 'dòng đã ghi bằng bản app cũ (khóa mang số tiền khác) vẫn nhận là đã ghi');
// Cùng giao dịch chép từ trang web rồi từ Excel: chữ khác nhau, khóa khác nhau
const keWeb: PhieuDaCo = { so_phieu: 11, member_id: 'm1', so_tien: 300000, hinh_thuc: 'chuyen_khoan', ngay_thu: '2027-03-15', huy: false, sao_ke_key: '2027-03-15|300000|BANWEB' };
const g12 = ghepSaoKe([dk], ctx([keWeb]))[0];
ok(!g12.daGhi && !g12.chonSan && g12.canhBao.some((c) => c.startsWith('Có thể đã ghi từ một bản sao kê khác: phiếu #11')), 'nghi trùng với phiếu từ bản sao kê khác');
const g13 = ghepSaoKe([dk], ctx([{ ...keWeb, ngay_thu: '2027-03-10' }]))[0];
ok(g13.chonSan, 'phiếu sao kê ngày khác không bị nghi trùng');
// Một khoản 300.000 đ ghi tay thành 200.000 suất + 100.000 công đức
const tay2: PhieuDaCo[] = [
  { so_phieu: 21, member_id: 'm2', so_tien: 200000, hinh_thuc: 'chuyen_khoan', ngay_thu: '2027-03-15', huy: false, sao_ke_key: '' },
  { so_phieu: 22, member_id: 'm2', so_tien: 100000, hinh_thuc: 'chuyen_khoan', ngay_thu: '2027-03-15', huy: false, sao_ke_key: '' },
];
const dong2 = dong.map((d) => (d.member_id === 'm2' ? { ...d, da_dong: 300000 } : d));
const g14 = ghepSaoKe(docSaoKe(L('GH27 0043', '300,000')), { maCk: 'GH27', dong: dong2, phieu: tay2 })[0];
ok(!g14.chonSan && g14.canhBao.some((c) => c === 'Có thể đã ghi tay: phiếu #21, 300.000 đ ngày 15/03/2027'), 'nghi trùng khi các phiếu ghi tay cùng ngày cộng lại đúng số tiền');

ok(JSON.stringify(tachTheoConThieu(500000, 200000, false)) === '{"dinh":200000,"congDuc":300000}', 'tachTheoConThieu');
ok(JSON.stringify(tachTheoConThieu(100000, 200000, false)) === '{"dinh":100000,"congDuc":0}', 'tachTheoConThieu thiếu');
ok(JSON.stringify(tachTheoConThieu(100000, -5, false)) === '{"dinh":0,"congDuc":100000}', 'tachTheoConThieu âm');
ok(JSON.stringify(tachTheoConThieu(100000, 200000, true)) === '{"dinh":0,"congDuc":100000}', 'tachTheoConThieu miễn');

console.log(`\n${pass} dat, ${fail} truot`);
if (fail > 0) process.exit(1);
