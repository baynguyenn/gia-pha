// Kiểm phần thuần của mã QR từng chi: tên tệp không dấu và bố cục ảnh PNG.
import { QR_PNG, layoutQrPng, qrFileName, wrapLines } from '../src/utils/qrImage.ts';
import { qrSvg } from '../src/utils/qrSvg.ts';

let pass = 0;
const ok = (c: boolean, m: string) => {
  if (!c) throw new Error(`TRƯỢT: ${m}`);
  pass++;
};

ok(qrFileName('ma-qr-xac-nhan', 'M0012') === 'ma-qr-xac-nhan-m0012.png', 'tên tệp cơ bản');
ok(qrFileName('ma-qr-xac-nhan', 'Đặng Văn/Ân 7') === 'ma-qr-xac-nhan-dang-van-an-7.png', 'bỏ dấu, ký tự lạ thành gạch ngang');
ok(/^[a-z0-9.-]+$/.test(qrFileName('Mã QR', 'Ư?*:ớ')), 'chỉ ký tự an toàn');
ok(qrFileName('x', '') === 'x.png', 'id rỗng không để gạch thừa');

const m = (s: string) => s.length * 10;
ok(wrapLines('một hai ba bốn', 70, m).join('|') === 'một hai|ba bốn', 'ngắt theo từ');
ok(wrapLines('aaaaaaaaaaaaaaaa', 50, m).every((l) => m(l) <= 50), 'từ dài bị cắt theo ký tự');
ok(wrapLines('   ', 50, m).length === 0, 'chuỗi trống không có dòng');

const url = 'https://gia-pha.example.com/xac-nhan/M0012';
const L = layoutQrPng(
  { url, title: 'Xác nhận thông tin chi cụ NGUYỄN VĂN A', subtitle: 'Quét mã để xem.' },
  (t, px) => t.length * px * 0.55,
);
const mods = qrSvg(url).size;
ok(L.qrSize === L.unit * mods && L.qrSize <= QR_PNG.qrPx && L.qrSize > QR_PNG.qrPx - mods, 'mã ~1000 px, ô nguyên px');
ok(L.width === L.qrSize + 2 * QR_PNG.border && L.qrX === QR_PNG.border, 'viền trắng đủ rộng hai bên');
ok(L.title.length >= 1 && L.title[0].y > L.qrY + L.qrSize, 'tiêu đề nằm dưới mã');
ok(L.url[0].y > L.title[L.title.length - 1].y, 'đường dẫn nằm dưới tiêu đề');
ok(L.height >= L.url[L.url.length - 1].y + QR_PNG.border - 1, 'có viền trắng phía dưới');
ok(L.subtitle.length === 1, 'có phụ đề');
const L2 = layoutQrPng({ url, title: 'Tên' }, (t, px) => t.length * px * 0.55);
ok(L2.subtitle.length === 0, 'không phụ đề thì bỏ');
const joined = L.url.map((l) => l.text).join('');
ok(joined.replace(/\s/g, '') === url, 'đường dẫn dài vẫn đủ, không mất ký tự');

console.log(`test-qr-chi: ${pass}/${pass} PASS`);
