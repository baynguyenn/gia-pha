// Test phía trình duyệt của các phần thêm ngày 17/12/2026:
//   - src/utils/moPhan.ts: kiểm ô Vị trí (cùng quy tắc với database), đường
//     dẫn bản đồ, gom danh sách đi tảo mộ, văn bản chép gửi Zalo;
//   - src/utils/errorFilter.ts: lỗi nào gửi về máy chủ, lỗi nào bỏ;
//   - src/lib/schemaCheck.ts: so phiên bản database với code, lời nhắc Admin.
// Chạy: node scripts/run-tests.mjs mo-phan
import type { Member } from '../src/types/genealogy';
import {
  directionsUrl,
  formatCoords,
  graveErrorMessage,
  gravesToText,
  groupGravesByPlace,
  mapUrl,
  missingGraves,
  parseCoords,
  viTriError,
  type MemberGrave,
} from '../src/utils/moPhan';
import { shouldReport } from '../src/utils/errorFilter';
import { compareVersion, schemaWarning } from '../src/lib/schemaCheck';

let pass = 0;
let fail = 0;
function check(name: string, cond: boolean, detail = '') {
  if (cond) {
    pass++;
    console.log(`OK   ${name}`);
  } else {
    fail++;
    console.log(`FAIL ${name}${detail ? ' — ' + detail : ''}`);
  }
}

// ---------------------------------------------------------------------
// 1. Ô Vị trí
// ---------------------------------------------------------------------
check('ô trống là hợp lệ', viTriError('') === '' && viTriError('   ') === '');
check('tọa độ hợp lệ', viTriError('21.0285, 105.8542') === '' && viTriError('-33.8568,151.2153') === '');
check('đọc được tọa độ', JSON.stringify(parseCoords(' 21.0285 , 105.8542 ')) === '{"lat":21.0285,"lng":105.8542}');
check('vĩ độ quá 90 bị từ chối', viTriError('95, 105') !== '' && parseCoords('95, 105') === null);
check('kinh độ quá 180 bị từ chối', viTriError('21, 190') !== '');
for (const good of [
  'https://maps.app.goo.gl/AbC123xyz',
  'https://goo.gl/maps/xyz',
  'https://www.google.com/maps/place/@21.02,105.85,17z',
  'https://google.com/maps?q=21,105',
  'https://maps.google.com/?q=21.02,105.85',
  'https://www.google.com.vn/maps/search/?api=1&query=21.02,105.85',
]) {
  check(`nhận đường dẫn ${good}`, viTriError(good) === '');
}
for (const [bad, why] of [
  ['https://evil.example.com/maps', 'trang lạ'],
  ['https://google.com.evil.vn/maps', 'tên miền giả'],
  ['http://maps.app.goo.gl/abc', 'http'],
  ['https://maps.app.goo.gl/abc def', 'có khoảng trắng'],
  ['javascript:alert(1)', 'javascript:'],
  ['thôn Đông', 'chữ thường'],
] as const) {
  check(`từ chối ${why}`, viTriError(bad) !== '');
}

// ---------------------------------------------------------------------
// 2. Đường dẫn bản đồ
// ---------------------------------------------------------------------
check(
  'tọa độ mở Google Maps tìm đúng điểm',
  mapUrl('21.0285, 105.8542') === 'https://www.google.com/maps/search/?api=1&query=21.0285,105.8542',
);
check('đường dẫn Google Maps giữ nguyên', mapUrl('https://maps.app.goo.gl/AbC') === 'https://maps.app.goo.gl/AbC');
check('vị trí sai thì không có đường dẫn', mapUrl('https://evil.example.com') === '' && mapUrl('') === '');
check(
  'chỉ đường khi có tọa độ',
  directionsUrl('21.0285, 105.8542') === 'https://www.google.com/maps/dir/?api=1&destination=21.0285,105.8542',
);
check('không chỉ đường khi chỉ có đường dẫn', directionsUrl('https://maps.app.goo.gl/AbC') === '');
check('tọa độ từ GPS làm tròn 6 chữ số', formatCoords(21.02851234, 105.85429999) === '21.028512, 105.854300');

// ---------------------------------------------------------------------
// 3. Câu lỗi tiếng Việt từ database
// ---------------------------------------------------------------------
check('lỗi quyền', graveErrorMessage('Chi Admin hoac truong chi duoc sua mo phan') === 'Chỉ Admin hoặc trưởng chi được sửa mộ phần.');
check('lỗi ngoài chi', graveErrorMessage('Nguoi nay khong thuoc chi cua ban') === 'Người này không thuộc chi của bạn.');
check(
  'database chưa có hàm',
  graveErrorMessage('Could not find the function public.save_member_grave in the schema cache').includes('schema.sql'),
);

// ---------------------------------------------------------------------
// 4. Danh sách đi tảo mộ
// ---------------------------------------------------------------------
const mk = (id: string, ho_ten: string, doi: number, trang_thai: Member['trang_thai'], thu_tu = 1): Member =>
  ({ id, ho_ten, doi, trang_thai, thu_tu, ten_khac: '' }) as unknown as Member;
const members = [
  mk('T', 'CỤ TỔ', 1, 'da_mat'),
  mk('A', 'NGUYỄN VĂN A', 2, 'da_mat', 1),
  mk('B', 'NGUYỄN VĂN B', 2, 'da_mat', 2),
  mk('C', 'NGUYỄN VĂN C', 3, 'da_mat'),
  mk('S', 'NGUYỄN VĂN SỐNG', 3, 'con_song'),
];
const g = (member_id: string, noi_an_tang: string, vi_tri = '', ghi_chu = ''): MemberGrave => ({
  member_id,
  noi_an_tang,
  vi_tri,
  ghi_chu,
  anh: [],
  updated_by: 'Admin',
  updated_at: '2026-12-17T00:00:00Z',
});
const graves = new Map<string, MemberGrave>([
  ['T', g('T', 'Nghĩa trang thôn Đông', '21.0285, 105.8542', 'Hàng 1')],
  ['B', g('B', 'nghĩa trang thôn đông')],
  ['A', g('A', 'Nghĩa trang thôn Đông')],
  ['C', g('C', 'Đồi Thông')],
]);
const groups = groupGravesByPlace(members, graves);
check('gom theo nơi an táng, không phân biệt hoa thường', groups.length === 2 && groups[0].rows.length === 3);
check('nơi nhiều mộ lên trước', groups[0].place.toLowerCase() === 'nghĩa trang thôn đông' && groups[1].place === 'Đồi Thông');
check(
  'trong nhóm sắp theo đời rồi thứ tự',
  groups[0].rows.map((r) => r.member.id).join(',') === 'T,A,B',
);
check('tìm theo nơi an táng', groupGravesByPlace(members, graves, 'doi thong').map((x) => x.place).join() === 'Đồi Thông');
check('tìm theo tên không dấu', groupGravesByPlace(members, graves, 'van c')[0]?.rows[0]?.member.id === 'C');

const missing = missingGraves(members, new Map([['T', graves.get('T')!]]));
check('người đã mất chưa có mộ, bỏ người còn sống', missing.map((m) => m.id).join(',') === 'A,B,C');

const text = gravesToText(groups);
check('văn bản chép có tiêu đề và số mộ', text.startsWith('DANH SÁCH MỘ PHẦN') && text.includes('(3 mộ)'));
check(
  'văn bản chép có ghi chú và đường dẫn bản đồ',
  text.includes('- CỤ TỔ (đời 1) — Hàng 1 — https://www.google.com/maps/search/?api=1&query=21.0285,105.8542'),
);

// ---------------------------------------------------------------------
// 5. Lọc lỗi gửi về máy chủ
// ---------------------------------------------------------------------
check('lỗi thật của app được gửi', shouldReport("TypeError: Cannot read properties of undefined (reading 'id')"));
check('bỏ thông báo rỗng', !shouldReport('  '));
check('bỏ ResizeObserver', !shouldReport('ResizeObserver loop completed with undelivered notifications.'));
check('bỏ Script error', !shouldReport('Script error.'));
check(
  'bỏ lỗi cầu nối của Zalo (iPhone và Android)',
  !shouldReport("Can't find variable: zaloJSV2") && !shouldReport('zaloJSV2 is not defined'),
);
check('vẫn gửi lỗi thiếu biến khác', shouldReport("Can't find variable: giaPha"));
check('bỏ mất mạng', !shouldReport('Failed to fetch') && !shouldReport('Load failed'));
check('bỏ lỗi từ tiện ích trình duyệt', !shouldReport('x is not defined', 'at chrome-extension://abc/content.js:1:1'));
check(
  'vẫn gửi lỗi tải trang sau khi cập nhật',
  shouldReport('Failed to fetch dynamically imported module: https://nguyenvandaitoc.com/assets/x.js'),
);

// ---------------------------------------------------------------------
// 6. So phiên bản database
// ---------------------------------------------------------------------
check('khớp', compareVersion(20261217, 20261217) === 'khop');
check('database cũ', compareVersion(20261101, 20261217) === 'db_cu');
check('chưa có hàm thì coi là database cũ', compareVersion(null, 20261217) === 'db_cu');
check('code cũ hơn database', compareVersion(20270101, 20261217) === 'code_cu');
check('mọi thứ khớp thì không nhắc', schemaWarning({ main: 'khop', quy: 'khop' }) === '');
check(
  'database cũ: nhắc chạy schema.sql rồi 101',
  schemaWarning({ main: 'db_cu', quy: 'db_cu' }).includes('schema.sql') &&
    schemaWarning({ main: 'db_cu', quy: 'khop' }).includes('101_quy_ho.sql'),
);
check(
  'quên chạy 101: chỉ nhắc 101',
  schemaWarning({ main: 'khop', quy: 'db_cu' }).includes('101_quy_ho.sql') &&
    !schemaWarning({ main: 'khop', quy: 'db_cu' }).includes('schema.sql rồi'),
);
check('code cũ: nhắc đưa code mới lên', schemaWarning({ main: 'code_cu', quy: 'khop' }).includes('trien-khai'));

console.log(`\n${pass} đạt, ${fail} trượt`);
if (fail > 0) process.exit(1);
