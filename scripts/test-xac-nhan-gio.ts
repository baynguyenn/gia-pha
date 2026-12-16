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
  googleCalendarGioUrl,
  nextGioSolarDate,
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
const ics = buildGioIcs([gioMember], 3, 5, today);
const pad = (n: number) => String(n).padStart(2, '0');
const firstYmd = next
  ? `${next.getFullYear()}${pad(next.getMonth() + 1)}${pad(next.getDate())}`
  : '';
check('.ics có DTSTART đúng ngày dương lần giỗ tới', ics.includes(`DTSTART;VALUE=DATE:${firstYmd}`));
check('.ics có 5 sự kiện', (ics.match(/BEGIN:VEVENT/g) ?? []).length === 5);
check('.ics có VALARM nhắc trước 3 ngày', ics.includes('TRIGGER:-P3D'));
check(
  '.ics tiêu đề dạng "Giỗ <họ tên> (17/11 ÂL)"',
  ics.includes('SUMMARY:Giỗ MẪU VĂN GIỖ (17/11 ÂL)'),
);
check('.ics dùng CRLF', ics.includes('\r\n'));
const gcal = googleCalendarGioUrl(gioMember, 7, today);
check(
  'link Google Calendar TEMPLATE đúng ngày + nhắc 7 ngày trong mô tả',
  gcal !== null &&
    gcal.startsWith('https://calendar.google.com/calendar/render?action=TEMPLATE') &&
    gcal.includes(`dates=${firstYmd}%2F`) &&
    decodeURIComponent(gcal.replace(/\+/g, ' ')).includes('trước 7 ngày'),
  gcal ?? 'null',
);

console.log(`\nKết quả: ${passed} đạt, ${failed} hỏng`);
if (failed > 0) process.exit(1);
