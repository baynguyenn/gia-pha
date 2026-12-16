/**
 * Test đồng bộ ghi chú vợ/chồng khi đổi tên/khôi phục (14/12/2026).
 * Chạy: npx esbuild scripts/test-ghi-chu-vo.ts --bundle --platform=node
 *  --format=esm --outfile=/tmp/test-ghi-chu-vo.mjs && node /tmp/test-ghi-chu-vo.mjs
 */
// @ts-ignore dataRules.mjs không có type đầy đủ cho test này
import { checkDataRules } from '../src/utils/dataRules.mjs';
import { canonicalWifeOfNote, canonicalSpouseLabelNote, syncSpouseNoteName } from '../src/utils/genealogyRules';

let passed = 0, failed = 0;
const check = (name: string, got: unknown, want: unknown) => {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${ok ? '' : ` — got ${JSON.stringify(got)} want ${JSON.stringify(want)}`}`);
  ok ? passed++ : failed++;
};

// Ca D3_003_V1: ghi chú còn tên trung gian sai, chồng đã khôi phục.
check('canonical sửa tên trung gian sai',
  canonicalWifeOfNote('Tên hiệu; vợ của Hiệu Diệu Thập (Trương Thị Sáu)', 'TỰ TRỰC BÌNH'),
  'Tên hiệu; vợ của TỰ TRỰC BÌNH');
check('canonical giữ đuôi năm sinh chồng',
  canonicalWifeOfNote('Vợ của Nguyễn Văn Thanh 1999', 'NGUYỄN VĂN THANH'),
  'Vợ của NGUYỄN VĂN THANH 1999');
check('canonical đúng rồi thì giữ nguyên',
  canonicalWifeOfNote('Hiệu Diệu Thập; vợ của TỰ TRỰC BÌNH', 'TỰ TRỰC BÌNH'),
  'Hiệu Diệu Thập; vợ của TỰ TRỰC BÌNH');
check('đổi tên chồng: ghi chú vợ đi theo',
  canonicalWifeOfNote('Vợ của TỰ TRỰC BÌNH', 'NGUYỄN VĂN BÌNH'),
  'Vợ của NGUYỄN VĂN BÌNH');
check('Chồng: chuẩn hoá',
  canonicalSpouseLabelNote('Chồng: Tên Sai; ghi chú khác', 'Chồng', 'TỰ TRỰC BÌNH'),
  'Chồng: TỰ TRỰC BÌNH; ghi chú khác');
check('Vợ: chuẩn hoá khi đổi tên vợ',
  canonicalSpouseLabelNote('Vợ: HIỆU DIỆU THẬP', 'Vợ', 'TRƯƠNG THỊ SÁU'),
  'Vợ: TRƯƠNG THỊ SÁU');
check('sync tên cũ->mới trong ghi chú phối ngẫu vẫn chạy',
  syncSpouseNoteName('Vợ của TỰ TRỰC BÌNH', 'TỰ TRỰC BÌNH', 'NGUYỄN VĂN BÌNH'),
  'Vợ của NGUYỄN VĂN BÌNH');

// R9: lệch báo, khớp (kể cả đuôi năm) không báo.
const base = { doi: 3, thu_tu: 1, trang_thai: 'da_mat', nam_sinh: '1900', ngay_mat: '1950', id_bo: '', id_me: '' };
const husband = { ...base, id: 'D3_003', ho_ten: 'TỰ TRỰC BÌNH', vai_tro: 'xuat_dinh', id_chong: '', ghi_chu: '' };
const wifeBad = { ...base, id: 'D3_003_V1', ho_ten: 'TRƯƠNG THỊ SÁU', vai_tro: 'vo_dau', id_chong: 'D3_003', ghi_chu: 'Tên hiệu; vợ của Hiệu Diệu Thập (Trương Thị Sáu)' };
const wifeGood = { ...wifeBad, ghi_chu: 'Hiệu Diệu Thập; vợ của TỰ TRỰC BÌNH' };
const wifeYear = { ...wifeBad, ghi_chu: 'Vợ của Tự Trực Bình 1868' };
check('R9 báo ghi chú lệch', checkDataRules([husband, wifeBad]).counts.R9, 1);
check('R9 không báo ghi chú đúng', checkDataRules([husband, wifeGood]).counts.R9, 0);
check('R9 không báo đuôi năm', checkDataRules([husband, wifeYear]).counts.R9, 0);

console.log(`\n${passed} PASS, ${failed} FAIL`);
if (failed) process.exit(1);
