/**
 * Test logic thuần mục 4 (xác nhận cả họ) + nhắc giỗ cá nhân.
 * Chạy: npx tsx scripts/test-xac-nhan-gio.ts
 * (không có tsx: npx esbuild scripts/test-xac-nhan-gio.ts --bundle
 *  --platform=node --format=esm --outfile=/tmp/test-xac-nhan-gio.mjs
 *  && node /tmp/test-xac-nhan-gio.mjs)
 */
import fs from 'node:fs';
import path from 'node:path';
import type { Member, MemberConfirmation, PendingRequest } from '../src/types/genealogy';
import {
  branchMembers,
  branchProgress,
  descendantIds,
  disputesForMember,
  evaluateConfirmationState,
} from '../src/utils/confirmation';
import { parseMembersCsv } from '../src/utils/csv';
import {
  buildGioIcs,
  describeGioMocs,
  gioAlarmTrigger,
  googleCalendarGioUrl,
  LS_GIO_REMIND_DAYS_KEY,
  LS_GIO_REMIND_MOCS_KEY,
  loadGioRemindMocs,
  nextGioSolarDate,
  normalizeGioMocs,
  saveGioRemindMocs,
  upcomingGioSolarDates,
} from '../src/utils/gioReminder';
import { lunarToSolar } from '../src/utils/lunar';

let passed = 0;
let failed = 0;
function check(name: string, cond: boolean, detail = '') {
  if (cond) {
    passed += 1;
    console.log(`  ✓ ${name}`);
  } else {
    failed += 1;
    console.log(`  ✗ ${name}${detail ? ` — ${detail}` : ''}`);
  }
}

function member(partial: Partial<Member> & { id: string }): Member {
  return {
    ho_ten: partial.id,
    vai_tro: 'xuat_dinh',
    gioi_tinh: 'Nam',
    doi: 5,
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
    version: 1,
    ...partial,
  };
}

function dung(memberId: string, byName: string): MemberConfirmation {
  return {
    id: `${memberId}-${byName}`,
    member_id: memberId,
    by_name: byName,
    relation: 'con',
    verdict: 'dung',
    note: '',
    created_at: '2026-12-12T00:00:00Z',
  };
}

function req(
  reqId: string,
  targetId: string,
  field: string,
  newValue: string,
  by = 'Người gửi',
): PendingRequest {
  return {
    req_id: reqId,
    ts: 1,
    target_id: targetId,
    base_version: 1,
    type: 'xac_nhan',
    note: 'sửa',
    by,
    changes: { [field]: { old: '', new: newValue } },
    status: 'PENDING',
    created_at: '2026-12-12T00:00:00Z',
  };
}

console.log('1) Hai lượt Đúng khác người -> cho_duyet');
check(
  '1 lượt Đúng vẫn chua',
  evaluateConfirmationState({
    current: 'chua',
    confirmations: [dung('A', 'Mẫu Văn An')],
    pendingRequests: [],
    memberId: 'A',
  }) === 'chua',
);
check(
  '2 lượt cùng một người (khác hoa/thường, khoảng trắng) vẫn chua',
  evaluateConfirmationState({
    current: 'chua',
    confirmations: [dung('A', 'Mẫu Văn An'), dung('A', '  mẫu   văn an ')],
    pendingRequests: [],
    memberId: 'A',
  }) === 'chua',
);
check(
  '2 lượt Đúng của 2 người khác nhau -> cho_duyet',
  evaluateConfirmationState({
    current: 'chua',
    confirmations: [dung('A', 'Mẫu Văn An'), dung('A', 'Mẫu Thị Bình')],
    pendingRequests: [],
    memberId: 'A',
  }) === 'cho_duyet',
);
check(
  'đủ 2 lượt Đúng nhưng còn đề xuất sửa đang chờ -> chua',
  evaluateConfirmationState({
    current: 'chua',
    confirmations: [dung('A', 'An'), dung('A', 'Bình')],
    pendingRequests: [req('R1', 'A', 'nam_sinh', '1950')],
    memberId: 'A',
  }) === 'chua',
);
check(
  'da_xac_nhan giữ nguyên khi không tranh chấp',
  evaluateConfirmationState({
    current: 'da_xac_nhan',
    confirmations: [],
    pendingRequests: [],
    memberId: 'A',
  }) === 'da_xac_nhan',
);

console.log('2) Hai đề xuất khác giá trị cùng một ô -> tranh_chap');
const disputeReqs = [
  req('R1', 'A', 'ngay_gio_am', '17/11', 'An'),
  req('R2', 'A', 'ngay_gio_am', '18/11', 'Bình'),
];
check('phát hiện 1 ô tranh chấp', disputesForMember(disputeReqs, 'A').length === 1);
check(
  'trạng thái -> tranh_chap (kể cả khi đã da_xac_nhan)',
  evaluateConfirmationState({
    current: 'da_xac_nhan',
    confirmations: [dung('A', 'An'), dung('A', 'Bình')],
    pendingRequests: disputeReqs,
    memberId: 'A',
  }) === 'tranh_chap',
);
check(
  '2 đề xuất cùng giá trị không tranh chấp',
  disputesForMember(
    [req('R1', 'A', 'ngay_gio_am', '17/11'), req('R2', 'A', 'ngay_gio_am', '17/11')],
    'A',
  ).length === 0,
);
check(
  '2 đề xuất khác ô không tranh chấp',
  disputesForMember(
    [req('R1', 'A', 'ngay_gio_am', '17/11'), req('R2', 'A', 'nam_sinh', '1950')],
    'A',
  ).length === 0,
);

console.log('3) Đếm con cháu theo chi khớp CSV bundle');
const csvPath = path.resolve(process.cwd(), 'data/gia-pha-mau.csv');
const members = parseMembersCsv(fs.readFileSync(csvPath, 'utf8'));
check('CSV bundle seed mẫu 44 người', members.length === 44, `thấy ${members.length}`);
check(
  'con cháu Cụ Tổ D1_001 gồm vợ = 44',
  descendantIds(members, 'D1_001').size === 44,
  `thấy ${descendantIds(members, 'D1_001').size}`,
);
const progress = branchProgress(members);
check(
  'chia chi theo đời 2 trên seed mẫu',
  progress.headDoi === 2,
  `headDoi=${progress.headDoi}`,
);
const branchTotal = progress.branches.reduce((sum, b) => sum + b.total, 0);
check(
  'tổng các chi + đời trên = 44',
  branchTotal + progress.ancestors.total === 44,
  `${branchTotal} + ${progress.ancestors.total}`,
);
const binhBranch = branchMembers(members, 'D3_001');
check(
  'chi chính mẫu (D3_001) = 35 người gồm vợ',
  binhBranch.length === 35,
  `thấy ${binhBranch.length}`,
);
check(
  'chi D3_001 không chứa người ngoài nhánh (D3_002)',
  !binhBranch.some((m) => m.id === 'D3_002'),
);

console.log('4) Sinh .ics + Google Calendar từ giỗ âm mẫu 17/11 ÂL');
const gioMember = member({
  id: 'TEST_GIO',
  ho_ten: 'MẪU VĂN GIỖ',
  trang_thai: 'da_mat',
  ngay_gio_am: '17/11',
  doi: 6,
});
// Mốc cố định 12/12/2026: giỗ 17/11 ÂL 2026 = 25/12/2026 DL (sắp tới).
const today = new Date(2026, 11, 12);
const expectedSolar = lunarToSolar(17, 11, 2026);
check('lunarToSolar 17/11/2026 ÂL có ngày dương', expectedSolar !== null);
const next = nextGioSolarDate(gioMember, today);
check(
  'lần giỗ tới khớp quy đổi âm->dương',
  next !== null &&
    expectedSolar !== null &&
    next.getFullYear() === expectedSolar.year &&
    next.getMonth() + 1 === expectedSolar.month &&
    next.getDate() === expectedSolar.day,
  `next=${next?.toISOString()} expected=${JSON.stringify(expectedSolar)}`,
);
const fiveYears = upcomingGioSolarDates(gioMember, 5, today);
check('đủ 5 lần giỗ cho 5 năm tới', fiveYears.length === 5, `thấy ${fiveYears.length}`);
check(
  '5 lần giỗ tăng dần theo năm',
  fiveYears.every((d, i) => i === 0 || d.getTime() > fiveYears[i - 1].getTime()),
);
const ics = buildGioIcs([gioMember], [3], 5, today);
const pad = (n: number) => String(n).padStart(2, '0');
const firstYmd = next
  ? `${next.getFullYear()}${pad(next.getMonth() + 1)}${pad(next.getDate())}`
  : '';
check('.ics có DTSTART đúng ngày dương lần giỗ tới', ics.includes(`DTSTART;VALUE=DATE:${firstYmd}`));
check('.ics có 5 sự kiện', (ics.match(/BEGIN:VEVENT/g) ?? []).length === 5);
check(
  '.ics chọn một mốc 3 ngày: mỗi sự kiện đúng 1 chuông, 7 giờ sáng ngày còn 3 ngày',
  (ics.match(/BEGIN:VALARM/g) ?? []).length === 5 && ics.includes('TRIGGER:-P2DT17H'),
);
const icsAll = buildGioIcs([gioMember], [7, 3, 1, 0], 5, today);
check(
  '.ics đủ bốn mốc: 4 chuông × 5 sự kiện, đúng TRIGGER từng mốc',
  (icsAll.match(/BEGIN:VALARM/g) ?? []).length === 20 &&
    ['TRIGGER:-P6DT17H', 'TRIGGER:-P2DT17H', 'TRIGGER:-PT17H', 'TRIGGER:PT7H'].every((t) =>
      icsAll.includes(t),
    ),
);
check(
  '.ics chuông ghi rõ còn bao lâu',
  icsAll.includes('DESCRIPTION:Còn 7 ngày nữa: Giỗ MẪU VĂN GIỖ') &&
    icsAll.includes('DESCRIPTION:Ngày mai: Giỗ MẪU VĂN GIỖ') &&
    icsAll.includes('DESCRIPTION:Hôm nay: Giỗ MẪU VĂN GIỖ'),
);
check(
  'TRIGGER: 7 → -P6DT17H, 3 → -P2DT17H, 1 → -PT17H, 0 → PT7H',
  gioAlarmTrigger(7) === '-P6DT17H' &&
    gioAlarmTrigger(3) === '-P2DT17H' &&
    gioAlarmTrigger(1) === '-PT17H' &&
    gioAlarmTrigger(0) === 'PT7H',
);
check(
  'mô tả mốc nhắc',
  describeGioMocs([0, 1, 3, 7]) === 'trước 7, 3, 1 ngày và sáng ngày giỗ' &&
    describeGioMocs([3]) === 'trước 3 ngày' &&
    describeGioMocs([0]) === 'sáng ngày giỗ',
  describeGioMocs([0, 1, 3, 7]),
);
check(
  'chuẩn hóa mốc: bỏ trùng, bỏ giá trị lạ, sắp xa → gần, rỗng → đủ bốn mốc',
  JSON.stringify(normalizeGioMocs([1, 7, 1, 5, '3', 0])) === '[7,1,0]' &&
    JSON.stringify(normalizeGioMocs([])) === '[7,3,1,0]',
);
{
  const store = new Map<string, string>();
  const g = globalThis as { localStorage?: unknown };
  const saved = g.localStorage;
  g.localStorage = {
    getItem: (k: string) => (store.has(k) ? store.get(k)! : null),
    setItem: (k: string, v: string) => void store.set(k, String(v)),
    removeItem: (k: string) => void store.delete(k),
  };
  const fresh = JSON.stringify(loadGioRemindMocs());
  store.set(LS_GIO_REMIND_DAYS_KEY, '7');
  const fromOld = JSON.stringify(loadGioRemindMocs());
  saveGioRemindMocs([0, 3]);
  const afterSave = JSON.stringify(loadGioRemindMocs());
  const stored = store.get(LS_GIO_REMIND_MOCS_KEY);
  store.set(LS_GIO_REMIND_MOCS_KEY, 'không phải JSON');
  const broken = JSON.stringify(loadGioRemindMocs());
  g.localStorage = saved;
  check(
    'lưu mốc trên máy: mới dùng đủ bốn mốc, giữ lựa chọn cũ 7 ngày, lưu/đọc lại đúng',
    fresh === '[7,3,1,0]' &&
      fromOld === '[7]' &&
      afterSave === '[3,0]' &&
      stored === '[3,0]' &&
      broken === '[7]',
    `${fresh} ${fromOld} ${afterSave} ${stored} ${broken}`,
  );
}
check(
  '.ics tiêu đề dạng "Giỗ <họ tên> (17/11 ÂL)"',
  ics.includes('SUMMARY:Giỗ MẪU VĂN GIỖ (17/11 ÂL)'),
);
check('.ics dùng CRLF', ics.includes('\r\n'));
const gcal = googleCalendarGioUrl(gioMember, [7, 3, 1, 0], today);
check(
  'link Google Calendar TEMPLATE đúng ngày + các mốc nhắc trong mô tả',
  gcal !== null &&
    gcal.startsWith('https://calendar.google.com/calendar/render?action=TEMPLATE') &&
    gcal.includes(`dates=${firstYmd}%2F`) &&
    decodeURIComponent(gcal.replace(/\+/g, ' ')).includes(
      'đặt thông báo trước 7, 3, 1 ngày và sáng ngày giỗ',
    ),
  gcal ?? 'null',
);

console.log(`\nKết quả: ${passed} đạt, ${failed} hỏng`);
if (failed > 0) process.exit(1);
