/**
 * Test logic So sánh + cờ Lùi phiên bản (mục 2 cải tiến 12/12/2026).
 * Chạy: npx tsx scripts/test-diff-compare.ts
 */
import { applySelectedDiff, buildMemberDiff } from '../src/utils/diffCompare';
import type { Member, MemberChange } from '../src/types/genealogy';

function member(partial: Partial<Member> & { id: string }): Member {
  return {
    ho_ten: '',
    vai_tro: 'xuat_dinh',
    gioi_tinh: 'Nam',
    doi: 3,
    id_bo: '',
    id_chong: '',
    thu_tu: 1,
    trang_thai: 'con_song',
    nam_sinh: '',
    ngay_mat: '',
    ngay_gio_am: '',
    thong_tin_chong: '',
    nghe_nghiep: '',
    noi_cong_tac: '',
    hoc_vi: '',
    hoc_ham: '',
    giai_thuong: '',
    so_dien_thoai: '',
    dia_chi: '',
    ghi_chu: '',
    chua_xac_minh: false,
    id_me: '',
    xac_nhan: 'chua',
    xac_nhan_boi: '',
    xac_nhan_luc: null,
    version: 5,
    ...partial,
  };
}

let passed = 0;
let failed = 0;
function check(name: string, cond: boolean, detail = '') {
  if (cond) {
    passed++;
    console.log(`PASS ${name}`);
  } else {
    failed++;
    console.log(`FAIL ${name} ${detail}`);
  }
}

// Dữ liệu hiện tại: MỠ (đã sửa từ MỖ), MỞ (đã sửa từ MỔ) như ví dụ CL nêu.
const current: Member[] = [
  member({ id: 'D2_002', ho_ten: 'MẪU VĂN MỠ', doi: 2, version: 7 }),
  member({ id: 'D3_009', ho_ten: 'MẪU VĂN MỞ', doi: 3, version: 4 }),
  member({ id: 'D3_003', ho_ten: 'MẪU VĂN CHÍNH 03', doi: 3, version: 2 }),
];
const history: MemberChange[] = [
  {
    id: 'c1',
    member_id: 'D2_002',
    field: 'ho_ten',
    old_value: 'MẪU VĂN MỖ',
    new_value: 'MẪU VĂN MỠ',
    changed_by: 'Admin Mẫu',
    source: 'admin_direct',
    request_id: null,
    confirmed_by: 'bác chi 2 xác nhận 11/12',
    batch_id: 'b1',
    created_at: '2026-12-11T02:28:00.000Z',
  },
  {
    id: 'c2',
    member_id: 'D3_009',
    field: 'ho_ten',
    old_value: 'MẪU VĂN MỔ',
    new_value: 'MẪU VĂN MỞ',
    changed_by: 'Admin Mẫu',
    source: 'admin_direct',
    request_id: null,
    confirmed_by: 'bác chi 2 xác nhận 11/12',
    batch_id: 'b1',
    created_at: '2026-12-11T02:28:00.000Z',
  },
];

// 1) Nhập file cũ 10:13 trả lại tên cũ -> 2 ô đổi, cả 2 cờ Lùi phiên bản.
const oldFile: Member[] = [
  member({ id: 'D2_002', ho_ten: 'MẪU VĂN MỖ', doi: 2, version: 1 }),
  member({ id: 'D3_009', ho_ten: 'MẪU VĂN MỔ', doi: 3, version: 1 }),
  member({ id: 'D3_003', ho_ten: 'MẪU VĂN CHÍNH 03', doi: 3, version: 1 }),
];
const diffOld = buildMemberDiff(current, oldFile, { mode: 'partial', history });
check('file cũ: 2 ô đổi', diffOld.changedCells === 2, `got ${diffOld.changedCells}`);
check('file cũ: 2 người đổi', diffOld.changedPeople === 2);
check('file cũ: 2 cờ Lùi phiên bản', diffOld.regressionCells === 2, `got ${diffOld.regressionCells}`);
check(
  'cờ lùi ghi đúng người xác nhận',
  diffOld.cells.every((c) => c.regression?.confirmedBy.includes('chi 2')),
);
check('file cũ partial: không xóa ai', diffOld.deletedPeople === 0);

// 2) Nhập lại đúng file hiện tại -> 0 thay đổi.
const sameFile = current.map((m) => ({ ...m, version: 1 }));
const diffSame = buildMemberDiff(current, sameFile, { mode: 'partial', history });
check('file giống hệt: 0 thay đổi', diffSame.totalChanges === 0, `got ${diffSame.totalChanges}`);

// 3) Đổi tên sang giá trị hoàn toàn mới -> đổi nhưng không cờ lùi.
const newName = [member({ id: 'D2_002', ho_ten: 'MẪU VĂN MỠ CẢ', doi: 2 })];
const diffNew = buildMemberDiff(current, newName, { mode: 'partial', history });
check('tên mới hẳn: 1 ô đổi, 0 cờ lùi', diffNew.changedCells === 1 && diffNew.regressionCells === 0);

// 4) Bỏ chọn 1 dòng lùi phiên bản -> kế hoạch ghi chỉ còn dòng còn lại,
//    expected version = version đã đọc của dữ liệu hiện tại.
const selected = new Set(diffOld.cells.map((c) => c.key));
selected.delete('D2_002|ho_ten');
const plan = applySelectedDiff(current, oldFile, diffOld, selected);
check('bỏ 1 dòng: ghi 1 hàng', plan.rowsToWrite.length === 1 && plan.rowsToWrite[0].id === 'D3_009');
check('expected version đúng bản đã đọc (4)', plan.expectedVersions.get('D3_009') === 4);
check('hàng ghi mang giá trị mới', plan.rowsToWrite[0].ho_ten === 'MẪU VĂN MỔ');

// 5) Thay toàn bộ thiếu 1 người + thêm 1 người -> xóa/thêm đúng, chọn mới ghi.
const replaceFile: Member[] = [
  member({ id: 'D2_002', ho_ten: 'MẪU VĂN MỠ', doi: 2 }),
  member({ id: 'D3_009', ho_ten: 'MẪU VĂN MỞ', doi: 3 }),
  member({ id: 'D9_001', ho_ten: 'MẪU THỊ PHỤ 09', doi: 9, vai_tro: 'con_gai', gioi_tinh: 'Nu' }),
];
const diffReplace = buildMemberDiff(current, replaceFile, { mode: 'replaceAll', history });
check('thay toàn bộ: thêm 1', diffReplace.addedPeople === 1);
check('thay toàn bộ: xóa 1 (D3_003)', diffReplace.deletedPeople === 1 &&
  diffReplace.cells.some((c) => c.kind === 'delete' && c.memberId === 'D3_003'));
const planReplace = applySelectedDiff(
  current,
  replaceFile,
  diffReplace,
  new Set(diffReplace.cells.map((c) => c.key)),
);
check('kế hoạch thay toàn bộ: xóa D3_003', planReplace.deleteIds.join() === 'D3_003');
check('người mới expected version null', planReplace.expectedVersions.get('D9_001') === null);

// 6) Hoàn tác: proposed = snapshot cũ (replaceAll) -> diff ngược đúng.
const snapshot = oldFile;
const diffUndo = buildMemberDiff(current, snapshot, { mode: 'replaceAll', history });
check('hoàn tác: 2 ô đổi có cờ lùi', diffUndo.changedCells === 2 && diffUndo.regressionCells === 2);

console.log(`\n${passed} PASS, ${failed} FAIL`);
process.exit(failed > 0 ? 1 : 0);
