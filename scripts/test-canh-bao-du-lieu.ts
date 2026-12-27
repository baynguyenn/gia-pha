/**
 * Test câu chữ và logic của cảnh báo dữ liệu:
 *  - detectDataWarnings (genealogyRules.ts): mỗi lỗi nối bố / mẹ / chồng có
 *    câu riêng, nói rõ là ai và sai gì;
 *  - checkDataRules (dataRules.mjs): thông báo bằng lời thường, không lộ tên
 *    cột / tên bảng thô;
 *  - isMartyr: nhận cả "liệt sỹ" lẫn "liệt sĩ", ở ô Giải thưởng hoặc Ghi chú;
 *  - ghi chú cần xem lại ("mờ", "chưa chắc", "kiểm tra"): hết cảnh báo khi
 *    ghi chú có "đã kiểm tra / đã xem lại…" hoặc người đó đã có tích xanh.
 *
 * Chạy: node scripts/run-tests.mjs canh-bao-du-lieu
 */
import type { Member } from '../src/types/genealogy';
import {
  detectDataWarnings,
  ghiChuDaXemLai,
  hasOcrWarningText,
  markNoteReviewed,
  noteNeedsReview,
} from '../src/utils/genealogyRules';
import {
  DATA_RULES,
  checkDataRules,
  checkStatsConsistency,
  computeDataStats,
  isMartyr,
} from '../src/utils/dataRules.mjs';

let passed = 0;
let failed = 0;
function check(name: string, cond: boolean, detail = ''): void {
  if (cond) {
    passed += 1;
    console.log(`OK   ${name}`);
  } else {
    failed += 1;
    console.log(`FAIL ${name}${detail ? ` — ${detail}` : ''}`);
  }
}
const show = (v: unknown): string => JSON.stringify(v);

function member(partial: Partial<Member> & { id: string }): Member {
  return {
    ho_ten: partial.id,
    vai_tro: 'xuat_dinh',
    gioi_tinh: 'Nam',
    doi: 1,
    id_bo: '',
    id_chong: '',
    thu_tu: 1,
    trang_thai: 'da_mat',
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
    version: 1,
    ...partial,
  } as Member;
}

// Một họ nhỏ có đủ các kiểu nối sai.
const members: Member[] = [
  member({ id: 'TO', ho_ten: 'MẪU VĂN TỔ', doi: 1 }),
  member({ id: 'VO_TO', ho_ten: 'TRẦN THỊ VỢ', vai_tro: 'vo_dau', gioi_tinh: 'Nu', doi: 1, id_chong: 'TO' }),
  member({ id: 'GAI', ho_ten: 'MẪU THỊ GÁI', vai_tro: 'con_gai', gioi_tinh: 'Nu', doi: 2, id_bo: 'TO', id_me: 'VO_TO' }),
  // Bố đã bị xóa khỏi danh sách.
  member({ id: 'MAT_BO', doi: 2, id_bo: 'KHONG_CO' }),
  // "Bố" lại là một người Vợ / Con dâu.
  member({ id: 'SAI_BO', doi: 2, id_bo: 'VO_TO' }),
  // Mẹ đã bị xóa khỏi danh sách.
  member({ id: 'MAT_ME', doi: 2, id_bo: 'TO', id_me: 'KHONG_CO' }),
  // "Mẹ" là Suất đinh.
  member({ id: 'SAI_ME', doi: 2, id_bo: 'TO', id_me: 'TO' }),
  // Vợ: chưa nối chồng / chồng đã bị xóa / "chồng" là Con gái.
  member({ id: 'VO_CHUA_NOI', vai_tro: 'vo_dau', gioi_tinh: 'Nu', doi: 2 }),
  member({ id: 'VO_MAT_CHONG', vai_tro: 'vo_dau', gioi_tinh: 'Nu', doi: 2, id_chong: 'KHONG_CO' }),
  member({ id: 'VO_SAI_CHONG', vai_tro: 'vo_dau', gioi_tinh: 'Nu', doi: 2, id_chong: 'GAI' }),
];

console.log('1) detectDataWarnings: mỗi lỗi nối một câu riêng, nói rõ bố / mẹ / chồng');
const warnings = detectDataWarnings(members);
const messageOf = (id: string): string => warnings.find((w) => w.id === id)?.message ?? '(không có)';
const EXPECTED: Array<[string, string]> = [
  ['broken-father-MAT_BO', 'Bố đã nối không còn trong danh sách (có thể đã bị xóa).'],
  ['wrong-father-SAI_BO', 'Bố đã nối (TRẦN THỊ VỢ) là Vợ / Con dâu nên không làm bố được.'],
  ['broken-mother-MAT_ME', 'Mẹ đã nối không còn trong danh sách (có thể đã bị xóa).'],
  [
    'wrong-mother-SAI_ME',
    'Mẹ đã nối (MẪU VĂN TỔ) không đúng vai trò: mẹ phải là Vợ / Con dâu, hoặc là Con gái trong họ khi con nối theo mẹ.',
  ],
  ['missing-husband-VO_CHUA_NOI', 'Vợ / con dâu chưa nối với chồng.'],
  ['broken-husband-VO_MAT_CHONG', 'Chồng đã nối không còn trong danh sách (có thể đã bị xóa).'],
  ['wrong-husband-VO_SAI_CHONG', 'Chồng đã nối (MẪU THỊ GÁI) không phải Suất đinh.'],
];
for (const [id, want] of EXPECTED) {
  check(`${id}: "${want}"`, messageOf(id) === want, `thấy "${messageOf(id)}"`);
}
check(
  'không còn câu chung chung dùng cho nhiều lỗi khác nhau, không còn chữ "người thân" thay cho mã',
  warnings.every((w) => !/người thân/i.test(w.message)) &&
    new Set(warnings.map((w) => w.message)).size >= EXPECTED.length,
  show(warnings.map((w) => w.message)),
);
check(
  'người nối đúng thì không có cảnh báo',
  !warnings.some((w) => ['TO', 'VO_TO', 'GAI'].includes(w.memberId)),
  show(warnings.filter((w) => ['TO', 'VO_TO', 'GAI'].includes(w.memberId))),
);

console.log('2) checkDataRules: thông báo bằng lời thường');
const { issues } = checkDataRules(members, { nowYear: 2026 });
const ruleMessage = (id: string): string =>
  issues.find((i) => i.memberId === id && i.rule === 'R2')?.message ?? '(không có)';
const RULE_EXPECTED: Array<[string, string]> = [
  ['MAT_BO', 'Bố đã nối không còn trong danh sách (có thể đã bị xóa).'],
  ['SAI_BO', 'Bố đã nối TRẦN THỊ VỢ (VO_TO) là Vợ / Con dâu nên không làm bố được.'],
  ['MAT_ME', 'Mẹ đã nối không còn trong danh sách (có thể đã bị xóa).'],
  ['SAI_ME', 'Mẹ đã nối MẪU VĂN TỔ (TO) phải là Vợ / Con dâu, hoặc là Con gái trong họ khi con nối theo mẹ.'],
  ['VO_CHUA_NOI', 'Vợ/con dâu chưa nối chồng.'],
  ['VO_MAT_CHONG', 'Chồng đã nối không còn trong danh sách (có thể đã bị xóa).'],
  ['VO_SAI_CHONG', 'Chồng MẪU THỊ GÁI (GAI) không phải Suất đinh.'],
];
for (const [id, want] of RULE_EXPECTED) {
  check(`R2 ${id}: "${want}"`, ruleMessage(id) === want, `thấy "${ruleMessage(id)}"`);
}
const r8 = checkStatsConsistency(members, { total: 99, alive: 0, dead: members.length });
check(
  'R8 không nhắc tên bảng "members"',
  r8.length === 1 &&
    r8[0].message === `Số liệu Tổng người sắp in (99) lệch với dữ liệu hiện tại (${members.length}).`,
  show(r8),
);
const RAW_NAMES = /\b(id_chong|id_bo|id_me|xuat_dinh|vo_dau|con_gai|members)\b/;
const allTexts = [...issues.map((i) => i.message), ...r8.map((i) => i.message), ...DATA_RULES.map((r) => r.label)];
check(
  'không thông báo hay nhãn quy tắc nào còn tên cột / tên bảng thô',
  allTexts.every((t) => !RAW_NAMES.test(t)),
  show(allTexts.filter((t) => RAW_NAMES.test(t))),
);

console.log('3) isMartyr: "liệt sỹ" / "liệt sĩ", hoa thường, ô Giải thưởng hoặc Ghi chú');
const MARTYR_CASES: Array<[string, Partial<Member>, boolean]> = [
  ['ghi chú "LIỆT SỸ"', { ghi_chu: 'LIỆT SỸ chống Pháp' }, true],
  ['ghi chú "Liệt sĩ" (viết i ngắn, chữ thường)', { ghi_chu: 'Hy sinh 1968, liệt sĩ' }, true],
  ['giải thưởng "Liệt sỹ"', { giai_thuong: 'Liệt sỹ; Huân chương Kháng chiến' }, true],
  ['giải thưởng "LIỆT SĨ"', { giai_thuong: 'LIỆT SĨ' }, true],
  ['chữ có dấu dạng tổ hợp (NFD)', { ghi_chu: 'liệt sỹ'.normalize('NFD') }, true],
  ['không nhắc gì', { ghi_chu: 'Bộ đội xuất ngũ', giai_thuong: 'Huân chương' }, false],
  ['hai dấu cách giữa hai chữ', { giai_thuong: 'Huân chương; liệt  sĩ' }, true],
  ['"Anh hùng liệt sĩ" là chính người đó', { ghi_chu: 'Anh hùng liệt sĩ, hy sinh 1972' }, true],
  ['"Ông là liệt sỹ" là chính người đó', { ghi_chu: 'Ông là liệt sỹ chống Mỹ' }, true],
  ['"Con liệt sỹ" là nói về người thân', { ghi_chu: 'Con liệt sỹ, được ưu tiên' }, false],
  ['"Vợ liệt sĩ" là nói về người thân', { ghi_chu: 'Vợ liệt sĩ Mẫu Văn Ba' }, false],
  ['"Bố là liệt sỹ" là nói về người thân', { ghi_chu: 'Bố là liệt sỹ' }, false],
  ['"Thân nhân liệt sĩ" là nói về người thân', { ghi_chu: 'Thân nhân liệt sĩ' }, false],
  ['có cả hai: bản thân và người thân', { giai_thuong: 'Liệt sỹ', ghi_chu: 'Con liệt sỹ' }, true],
  ['hai ô đều trống', {}, false],
  ['gõ không dấu "liet sy"', { ghi_chu: 'liet sy, hy sinh 1972' }, true],
  ['gõ không dấu "LIET SI" ở danh hiệu', { giai_thuong: 'LIET SI' }, true],
  ['không dấu "vo liet sy" là nói về người thân', { ghi_chu: 'vo liet sy Mau Van Ba' }, false],
  ['không dấu "con cua liet sy" là nói về người thân', { ghi_chu: 'la con cua liet sy' }, false],
  ['"bại liet sinh" không tính', { ghi_chu: 'bi bai liet sinh nam 1990' }, false],
];
for (const [name, partial, want] of MARTYR_CASES) {
  check(`${name} → ${want ? 'liệt sỹ' : 'không phải'}`, isMartyr(member({ id: 'X', ...partial })) === want);
}
check(
  'computeDataStats đếm liệt sỹ theo cùng cách',
  computeDataStats(MARTYR_CASES.map(([, partial], i) => member({ id: `M${i}`, ...partial }))).martyrs ===
    MARTYR_CASES.filter(([, , want]) => want).length,
);

console.log('4) Ghi chú cần xem lại: hết cảnh báo khi đã xem lại hoặc đã xác nhận');
const NOTE_CASES: Array<[string, Partial<Member>, boolean]> = [
  ['"Ảnh gốc mờ, cần kiểm tra"', { ghi_chu: 'Ảnh gốc mờ, cần kiểm tra' }, true],
  ['"Tên chưa chắc"', { ghi_chu: 'Tên chưa chắc' }, true],
  ['chữ hoa "KIỂM TRA năm sinh"', { ghi_chu: 'KIỂM TRA năm sinh' }, true],
  ['chữ có dấu dạng tổ hợp (NFD)', { ghi_chu: 'Chữ mờ, chưa chắc'.normalize('NFD') }, true],
  ['"mời" không phải "mờ"', { ghi_chu: 'Được mời làm chủ tế hằng năm' }, false],
  ['ghi chú thường', { ghi_chu: 'Trưởng họ đời thứ ba' }, false],
  ['ghi chú trống', { ghi_chu: '' }, false],
  ['"Đã kiểm tra" một mình', { ghi_chu: 'Đã kiểm tra với cụ Ba' }, false],
  ['"mờ" rồi "đã kiểm tra"', { ghi_chu: 'Ảnh gốc mờ. Đã kiểm tra với cụ Ba: tên đúng là TRÍ' }, false],
  ['"chưa chắc" rồi "đã được xác nhận"', { ghi_chu: 'Năm sinh chưa chắc; đã được xác nhận 1920' }, false],
  ['"đã xem lại" viết trước chữ "mờ"', { ghi_chu: 'Đã xem lại: chữ mờ trên phả giấy là TRÍ' }, false],
  ['"ĐÃ XÁC MINH" chữ hoa', { ghi_chu: 'KIỂM TRA tên. ĐÃ XÁC MINH' }, false],
  ['"cần các cụ xác nhận" chưa phải đã xác nhận', { ghi_chu: 'Tên mờ, cần các cụ xác nhận' }, true],
  ['"chưa kiểm tra"', { ghi_chu: 'Chưa kiểm tra được năm mất' }, true],
  ['có tích xanh xác nhận', { ghi_chu: 'Ảnh gốc mờ, cần kiểm tra', xac_nhan: 'da_xac_nhan' }, false],
  ['Admin đã gỡ tích xanh', { ghi_chu: 'Ảnh gốc mờ, cần kiểm tra', xac_nhan: 'chua' }, true],
  ['đang tranh chấp', { ghi_chu: 'Tên chưa chắc', xac_nhan: 'tranh_chap' }, true],
];
for (const [name, partial, want] of NOTE_CASES) {
  check(
    `${name} → ${want ? 'cần xem lại' : 'không cảnh báo'}`,
    noteNeedsReview(member({ id: 'N', ...partial })) === want,
  );
}
const noteMembers = NOTE_CASES.map(([, partial], i) => member({ id: `N${i}`, ...partial }));
const noteWarnings = detectDataWarnings(noteMembers).filter((w) => w.category === 'ocr_warning');
check(
  'detectDataWarnings báo đúng những người còn cần xem lại',
  noteWarnings.map((w) => w.memberId).join(',') ===
    NOTE_CASES.map(([, , want], i) => (want ? `N${i}` : '')).filter(Boolean).join(','),
  show(noteWarnings.map((w) => w.memberId)),
);
const marked = markNoteReviewed('Tên mờ, chưa chắc.', '  Căn cứ theo cách đặt tên con của cụ ');
check(
  'bấm "Đã xem lại": thêm câu vào cuối ghi chú, giữ nguyên ghi chú cũ',
  marked === 'Tên mờ, chưa chắc. Đã xem lại (Căn cứ theo cách đặt tên con của cụ).',
  marked,
);
check('sau khi bấm "Đã xem lại" thì hết cảnh báo', !noteNeedsReview(member({ id: 'N', ghi_chu: marked })));
check(
  'nguồn có chữ "kiểm tra" vẫn hết cảnh báo',
  !noteNeedsReview(member({ id: 'N', ghi_chu: markNoteReviewed('Ảnh mờ', 'Cụ Ba kiểm tra phả giấy') })),
);
check('không ghi nguồn thì chỉ thêm "Đã xem lại."', markNoteReviewed('Ảnh mờ', '') === 'Ảnh mờ. Đã xem lại.');
check(
  'ghiChuDaXemLai: "đã rõ", "đã chốt", "đã đối chiếu" có tính; "đã mất", "xem lại" trơn không tính',
  ghiChuDaXemLai('Nay đã rõ') &&
    ghiChuDaXemLai('đã chốt với trưởng chi') &&
    ghiChuDaXemLai('Đã đối chiếu phả giấy') &&
    !ghiChuDaXemLai('Đã mất năm 1950') &&
    !ghiChuDaXemLai('Cần xem lại'),
);
check(
  'sách gia phả vẫn không in ghi chú làm việc, kể cả khi đã xem lại; "mời" thì in',
  hasOcrWarningText(marked) && hasOcrWarningText('Ảnh gốc mờ') && !hasOcrWarningText('Được mời làm chủ tế'),
);

console.log(`\nKết quả: ${passed} đạt, ${failed} hỏng`);
if (failed > 0) process.exit(1);
