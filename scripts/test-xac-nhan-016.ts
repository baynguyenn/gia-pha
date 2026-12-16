/**
 * Test lệnh 016 phần 2: nút "Xác nhận thông tin đúng".
 * Chạy: npx esbuild scripts/test-xac-nhan-016.ts --bundle --platform=node
 *  --format=esm --outfile=/tmp/test-xac-nhan-016.mjs && node /tmp/test-xac-nhan-016.mjs
 */
import type { Member } from '../src/types/genealogy';
import {
  BOI_SUA_SAU_XAC_NHAN,
  changedDataFields,
  confirmBoi,
  confirmerLabel,
  revokeBoi,
  untickIfEditedAfterConfirm,
  untickNote,
} from '../src/utils/confirmation';

let passed = 0;
let failed = 0;
function check(name: string, cond: boolean, detail = '') {
  if (cond) passed += 1;
  else {
    failed += 1;
    console.log(`✗ ${name} ${detail}`);
  }
}

const base: Member = {
  id: 'D5_001', ho_ten: 'MẪU VĂN A', vai_tro: 'xuat_dinh', gioi_tinh: 'nam', doi: 5,
  id_bo: 'D4_001', id_chong: '', thu_tu: 1, trang_thai: 'con_song', nam_sinh: '1960',
  ngay_mat: '', ngay_gio_am: '', thong_tin_chong: '', nghe_nghiep: '', noi_cong_tac: '',
  hoc_vi: '', hoc_ham: '', giai_thuong: '', so_dien_thoai: '', dia_chi: '', ghi_chu: '',
  chua_xac_minh: false, id_me: '', xac_nhan: 'da_xac_nhan',
  xac_nhan_boi: 'Thành viên xác nhận – Mẫu Văn B', xac_nhan_luc: '2026-12-14T07:00:00.000Z', version: 3,
} as Member;

// Chuỗi lưu
check('boi thành viên', confirmBoi('member', '  Mẫu  Văn B ') === 'Thành viên xác nhận – Mẫu Văn B');
check('boi admin', confirmBoi('admin', 'Trưởng họ Mẫu') === 'Admin xác nhận – Trưởng họ Mẫu');
check('boi gỡ', revokeBoi('Trưởng họ Mẫu') === 'Admin gỡ xác nhận – Trưởng họ Mẫu');

// Hiển thị, kể cả dữ liệu cũ (Admin duyệt, boi chỉ có tên)
check('label mới giữ nguyên', confirmerLabel(base) === 'Thành viên xác nhận – Mẫu Văn B');
check('label cũ', confirmerLabel({ xac_nhan: 'da_xac_nhan', xac_nhan_boi: 'Trưởng họ Mẫu' }) === 'Admin xác nhận – Trưởng họ Mẫu');
check('label cũ trống', confirmerLabel({ xac_nhan: 'da_xac_nhan', xac_nhan_boi: '' }) === 'Admin xác nhận');
check('label chưa xác nhận', confirmerLabel({ xac_nhan: 'cho_duyet', xac_nhan_boi: 'x' }) === '');
check('untick note gỡ', untickNote({ xac_nhan: 'chua', xac_nhan_boi: 'Admin gỡ xác nhận – Trưởng họ Mẫu' }) === 'Admin gỡ xác nhận – Trưởng họ Mẫu');
check('untick note không lộ chuỗi lạ', untickNote({ xac_nhan: 'chua', xac_nhan_boi: 'abc' }) === '');

// Sửa sau xác nhận
const now = '2026-12-14T08:00:00.000Z';
const edited = { ...base, nam_sinh: '1961' };
const u = untickIfEditedAfterConfirm(base, edited, now);
check('sửa năm sinh -> bỏ tích', !!u && u.xac_nhan === 'chua' && u.xac_nhan_boi === BOI_SUA_SAU_XAC_NHAN && u.xac_nhan_luc === now);
check('giữ dữ liệu sửa', u?.nam_sinh === '1961');
check('chỉ đổi thu_tu -> giữ tích', untickIfEditedAfterConfirm(base, { ...base, thu_tu: 2 }, now) === null);
check('chỉ đổi version -> giữ tích', untickIfEditedAfterConfirm(base, { ...base, version: 9 }, now) === null);
check('khoảng trắng thừa không tính', untickIfEditedAfterConfirm(base, { ...base, ho_ten: 'MẪU VĂN A ' }, now) === null);
check('chưa xác nhận -> không đổi', untickIfEditedAfterConfirm({ ...base, xac_nhan: 'chua' }, edited, now) === null);
check('người mới -> không đổi', untickIfEditedAfterConfirm(undefined, edited, now) === null);
check('changedDataFields', changedDataFields(base, { ...edited, ghi_chu: 'x' }).join(',') === 'nam_sinh,ghi_chu');

console.log(`test-xac-nhan-016: ${passed} đạt, ${failed} lỗi`);
if (failed > 0) process.exit(1);
