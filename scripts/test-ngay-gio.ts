/**
 * Test đọc ngày giỗ âm lịch gõ tự do (parseGioAm / gioAmHint), quy tắc giỗ
 * ngày 30 của tháng thiếu, danh sách giỗ sắp tới, "hôm nay" theo giờ Việt
 * Nam và cảnh báo dữ liệu cho ngày giỗ chưa đọc được.
 *
 * Chạy: node scripts/run-tests.mjs ngay-gio
 */
import type { Member } from '../src/types/genealogy';
import {
  GIO_AM_HINT,
  formatGioAm,
  gioAmHint,
  gioSolarDate,
  lunarToSolar,
  parseGioAm,
  solarToLunar,
  todayInVietnam,
  upcomingAnniversaries,
} from '../src/utils/lunar';
import * as apiLunar from '../api/_lunar';
import { buildLunarAnniversaryCalendar, detectDataWarnings } from '../src/utils/genealogyRules';
import {
  buildGioIcs,
  canRemindGio,
  gioEventTitle,
  gioLunarText,
  nextGioSolarDate,
  parseGioAm as parseGioAmFromReminder,
} from '../src/utils/gioReminder';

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

// ---------------------------------------------------------------------------
console.log('1) parseGioAm đọc được các cách ghi thường gặp');
const ACCEPT: Array<[string, number, number]> = [
  ['15/7', 15, 7],
  ['15/07', 15, 7],
  ['05/01', 5, 1],
  ['  15 / 7  ', 15, 7],
  ['15-07', 15, 7],
  ['15.7', 15, 7],
  ['15–7', 15, 7],
  ['15/7 ÂL', 15, 7],
  ['15/7ÂL', 15, 7],
  ['15/7 AL', 15, 7],
  ['15/7 (ÂL)', 15, 7],
  ['15/7 - ÂL', 15, 7],
  ['15/07 âm lịch', 15, 7],
  ['15/7 Âm Lịch.', 15, 7],
  ['15/7 âm', 15, 7],
  ['15 tháng 7', 15, 7],
  ['15 thang 7', 15, 7],
  ['15 thg 7', 15, 7],
  ['ngày 15 tháng 7 âm lịch', 15, 7],
  ['Ngày 15 tháng 7 (ÂL)', 15, 7],
  ['Giỗ: 15/7', 15, 7],
  ['giỗ ngày 15/7 ÂL', 15, 7],
  ['rằm tháng 7', 15, 7],
  ['Rằm tháng Bảy', 15, 7],
  ['ram thang 7', 15, 7],
  ['Rằm tháng Giêng', 15, 1],
  // Cách app viết gọn ngày âm (ngayAmNgan): chép lại vào ô vẫn đọc được.
  ['Rằm/7', 15, 7],
  ['rằm 7', 15, 7],
  ['mùng 5 tháng Giêng', 5, 1],
  ['Mùng 10 tháng 3 âm lịch', 10, 3],
  ['mồng 3/2', 3, 2],
  ['mong 3 thang 2', 3, 2],
  ['30 tháng Chạp', 30, 12],
  ['23 THÁNG CHẠP', 23, 12],
  ['10 tháng Mười Một', 10, 11],
  ['2 tháng mười hai', 2, 12],
  ['20 tháng mười', 20, 10],
  ['8 tháng Tư', 8, 4],
  ['5 tháng năm', 5, 5],
  ['9 tháng chín', 9, 9],
  ['1/1', 1, 1],
  ['30/12', 30, 12],
  // Chữ có dấu ở dạng tổ hợp (NFD), như khi dán từ nơi khác vào.
  ['rằm tháng 7'.normalize('NFD'), 15, 7],
  ['mùng 5 tháng Giêng'.normalize('NFD'), 5, 1],
];
for (const [text, day, month] of ACCEPT) {
  const got = parseGioAm(text);
  check(
    `"${text.normalize('NFC')}" → ${day}/${month}`,
    got !== null && got.day === day && got.month === month && gioAmHint(text) === null,
    `thấy ${show(got)}, gợi ý ${show(gioAmHint(text))}`,
  );
}

console.log('2) parseGioAm từ chối chữ không chắc chắn, gioAmHint hướng dẫn ghi lại');
const REJECT: string[] = [
  '15',
  'tháng 7',
  'rằm',
  'không rõ',
  'abc',
  '15/7/2020',
  '15/7/98',
  '15/7 DL',
  '15/7 dương lịch',
  '15/7 nhuận',
  '15/7 hoặc 16/7',
  '15-16/7',
  '15/7 âm lịch (tức 27/8/2026)',
  '15//7',
  '115/7',
  '15/777',
  'mùng một tháng hai',
  '15 tháng constructor',
  '15 tháng toString',
];
for (const text of REJECT) {
  check(
    `"${text}" → chưa đọc được`,
    parseGioAm(text) === null && gioAmHint(text) === GIO_AM_HINT,
    `thấy ${show(parseGioAm(text))}, gợi ý ${show(gioAmHint(text))}`,
  );
}
for (const text of ['15/13', '31/7', '0/7', '15/0', '32 tháng 7', '00/00']) {
  const hint = gioAmHint(text);
  check(
    `"${text}" → ngoài khoảng ngày 1–30, tháng 1–12`,
    parseGioAm(text) === null && hint !== null && hint.includes('ngày từ 1 đến 30') && hint.includes('15/7'),
    `thấy ${show(parseGioAm(text))}, gợi ý ${show(hint)}`,
  );
}
// "tháng Một": nơi là tháng 1, nơi (cách gọi cũ) là tháng 11 → không đoán.
for (const text of ['15 tháng Một', 'rằm tháng một', 'mùng 3 tháng một ÂL']) {
  const hint = gioAmHint(text);
  check(
    `"${text}" → không đoán tháng 1 hay tháng 11`,
    parseGioAm(text) === null && hint !== null && hint.includes('tháng Một') && hint.includes('15/11'),
    `thấy ${show(parseGioAm(text))}, gợi ý ${show(hint)}`,
  );
}
check(
  'ô trống / chỉ có khoảng trắng / null / undefined: không đọc được và cũng không nhắc',
  ['', '   ', null, undefined].every((t) => parseGioAm(t) === null && gioAmHint(t) === null),
);
check('gợi ý chung đúng câu chữ', GIO_AM_HINT === 'Chưa đọc được ngày giỗ. Hãy ghi dạng ngày/tháng âm lịch, ví dụ 15/7.');
check('formatGioAm ra dạng chuẩn ngày/tháng', formatGioAm({ day: 5, month: 1 }) === '5/1');
check(
  'bản api/_lunar.ts và gioReminder.ts dùng cùng một bộ đọc',
  show(apiLunar.parseGioAm('rằm tháng 7')) === show({ day: 15, month: 7 }) &&
    apiLunar.gioAmHint('tháng 7') === GIO_AM_HINT &&
    parseGioAmFromReminder === parseGioAm,
);

// ---------------------------------------------------------------------------
console.log('3) Giỗ ngày 30 rơi vào tháng thiếu thì cúng ngày cuối tháng (29)');
let shortMonths = 0;
let fullMonths = 0;
let day30Fails = 0;
let day30Detail = '';
for (let y = 2020; y <= 2035; y += 1) {
  for (let m = 1; m <= 12; m += 1) {
    const exact = lunarToSolar(30, m, y);
    const got = gioSolarDate({ day: 30, month: m }, y);
    if (exact) {
      fullMonths += 1;
      if (!got || got.lunarDay !== 30 || show({ ...got, lunarDay: undefined }) !== show(exact)) {
        day30Fails += 1;
        day30Detail ||= `30/${m}/${y}: ${show(got)}`;
      }
    } else {
      shortMonths += 1;
      const last = lunarToSolar(29, m, y);
      // Ngày dương kế tiếp phải là mùng 1 → 29 đúng là ngày cuối tháng.
      const next = got ? new Date(Date.UTC(got.year, got.month - 1, got.day + 1)) : null;
      const nextLunar = next
        ? solarToLunar(next.getUTCDate(), next.getUTCMonth() + 1, next.getUTCFullYear())
        : null;
      if (
        !got ||
        !last ||
        got.lunarDay !== 29 ||
        got.day !== last.day ||
        got.month !== last.month ||
        got.year !== last.year ||
        nextLunar?.day !== 1
      ) {
        day30Fails += 1;
        day30Detail ||= `30/${m}/${y} (tháng thiếu): ${show(got)}`;
      }
    }
  }
}
check(
  `giỗ 30 của ${shortMonths} tháng thiếu và ${fullMonths} tháng đủ (2020–2035) đều ra đúng ngày`,
  day30Fails === 0 && shortMonths > 50 && fullMonths > 50,
  `${day30Fails} lỗi, vd ${day30Detail}`,
);
// Tháng Chạp năm Giáp Thìn (2024) chỉ có 29 ngày: giỗ 30 tháng Chạp cúng 28/1/2025.
check(
  'giỗ 30 tháng Chạp năm âm 2024 → 28/1/2025 (29 tháng Chạp)',
  show(gioSolarDate({ day: 30, month: 12 }, 2024)) === show({ day: 28, month: 1, year: 2025, lunarDay: 29 }),
  show(gioSolarDate({ day: 30, month: 12 }, 2024)),
);
check(
  'ngày 29 trở xuống không bị dời',
  show(gioSolarDate({ day: 15, month: 7 }, 2026)) === show({ day: 27, month: 8, year: 2026, lunarDay: 15 }),
  show(gioSolarDate({ day: 15, month: 7 }, 2026)),
);

// ---------------------------------------------------------------------------
console.log('4) upcomingAnniversaries: giỗ sắp tới, đếm ngày, giỗ quanh Tết');
const people = [
  member({ id: 'A', ngay_gio_am: '15/7' }),
  member({ id: 'B', ngay_gio_am: 'rằm tháng 7' }),
  member({ id: 'C', ngay_gio_am: '15/07 âm lịch' }),
  member({ id: 'D', ngay_gio_am: 'tháng 7' }), // chưa đọc được → bỏ qua
  member({ id: 'E', ngay_gio_am: '18/7' }),
  member({ id: 'F', ngay_gio_am: '' }),
];
// Rằm tháng 7 năm Bính Ngọ = 27/8/2026.
const in3 = upcomingAnniversaries(people, 3, new Date(2026, 7, 24));
check(
  '24/8/2026, nhắc trước 3 ngày: thấy A, B, C (15/7 âm = 27/8), còn 3 ngày',
  show(in3.map((x) => x.member.id).sort()) === show(['A', 'B', 'C']) &&
    in3.every(
      (x) =>
        x.daysLeft === 3 &&
        x.lunarText === '15/7' &&
        x.shiftedToMonthEnd === false &&
        x.solarDate.getFullYear() === 2026 &&
        x.solarDate.getMonth() === 7 &&
        x.solarDate.getDate() === 27,
    ),
  show(in3.map((x) => [x.member.id, x.daysLeft, x.lunarText])),
);
const in30 = upcomingAnniversaries(people, 30, new Date(2026, 7, 24, 23, 59));
check(
  'trong 30 ngày: thêm E (18/7 âm = 30/8, còn 6 ngày), xếp gần trước xa sau; giờ trong ngày không ảnh hưởng',
  show(in30.map((x) => [x.member.id, x.daysLeft])) === show([['A', 3], ['B', 3], ['C', 3], ['E', 6]]),
  show(in30.map((x) => [x.member.id, x.daysLeft])),
);
const onDay = upcomingAnniversaries(people, 3, new Date(2026, 7, 27));
check(
  'đúng ngày giỗ: còn 0 ngày (hôm nay); giỗ 18/7 lúc này còn đúng 3 ngày',
  show(onDay.map((x) => [x.member.id, x.daysLeft])) === show([['A', 0], ['B', 0], ['C', 0], ['E', 3]]),
  show(onDay.map((x) => [x.member.id, x.daysLeft])),
);
const dayAfter = upcomingAnniversaries(people, 30, new Date(2026, 7, 28));
check(
  'qua ngày giỗ một hôm: 15/7 không còn trong danh sách 30 ngày tới',
  show(dayAfter.map((x) => x.member.id)) === show(['E']),
  show(dayAfter.map((x) => [x.member.id, x.daysLeft])),
);
// 10/2/2026 là 23 tháng Chạp năm Ất Tỵ; giỗ mùng 2 tháng Giêng thuộc năm âm kế tiếp (18/2/2026).
const aroundTet = upcomingAnniversaries([member({ id: 'T', ngay_gio_am: 'mùng 2 tháng Giêng' })], 10, new Date(2026, 1, 10));
check(
  'giỗ đầu tháng Giêng vẫn thấy khi hôm nay còn trong tháng Chạp',
  aroundTet.length === 1 && aroundTet[0].daysLeft === 8 && aroundTet[0].lunarText === '2/1',
  show(aroundTet.map((x) => [x.daysLeft, x.lunarText])),
);
const shifted = upcomingAnniversaries([member({ id: 'S', ngay_gio_am: '30 tháng Chạp' })], 5, new Date(2025, 0, 25));
check(
  'giỗ 30 tháng Chạp, năm tháng Chạp thiếu: nhắc cho 28/1/2025, đánh dấu đã dời về cuối tháng',
  shifted.length === 1 &&
    shifted[0].daysLeft === 3 &&
    shifted[0].lunarText === '30/12' &&
    shifted[0].shiftedToMonthEnd === true &&
    shifted[0].solarDate.getDate() === 28 &&
    shifted[0].solarDate.getMonth() === 0,
  show(shifted.map((x) => [x.daysLeft, x.lunarText, x.shiftedToMonthEnd])),
);

// ---------------------------------------------------------------------------
console.log('5) todayInVietnam: ngày theo giờ Việt Nam (UTC+7), không theo giờ máy chủ');
const ymd = (d: Date): string => `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`;
check('01:00 UTC 27/8 (giờ chạy Cron) = 08:00 ngày 27/8 ở Việt Nam', ymd(todayInVietnam(new Date('2026-08-27T01:00:00Z'))) === '2026-8-27');
check('17:30 UTC 26/8 = 00:30 ngày 27/8 ở Việt Nam', ymd(todayInVietnam(new Date('2026-08-26T17:30:00Z'))) === '2026-8-27');
check('16:59 UTC 26/8 = 23:59 ngày 26/8 ở Việt Nam', ymd(todayInVietnam(new Date('2026-08-26T16:59:59Z'))) === '2026-8-26');
check('17:00 UTC 31/12/2026 = 00:00 ngày 1/1/2027 ở Việt Nam', ymd(todayInVietnam(new Date('2026-12-31T17:00:00Z'))) === '2027-1-1');
const vnMidnight = todayInVietnam(new Date('2026-08-26T17:30:00Z'));
check(
  'kết quả là 00:00 và dùng thẳng được cho upcomingAnniversaries (15/7 âm là "hôm nay")',
  vnMidnight.getHours() === 0 &&
    vnMidnight.getMinutes() === 0 &&
    upcomingAnniversaries([people[0]], 0, vnMidnight)[0]?.daysLeft === 0,
);

// ---------------------------------------------------------------------------
console.log('6) Cảnh báo dữ liệu: ngày giỗ có ghi nhưng chưa đọc được');
const dataMembers = [
  member({ id: 'OK1', ngay_gio_am: '15/7' }),
  member({ id: 'OK2', ngay_gio_am: 'rằm tháng 7 âm lịch' }),
  member({ id: 'TRONG', ngay_gio_am: '' }),
  member({ id: 'SAI1', ho_ten: 'MẪU VĂN SAI', ngay_gio_am: ' tháng 7 ' }),
  member({ id: 'SAI2', ngay_gio_am: '15/13' }),
  member({ id: 'SONG', trang_thai: 'con_song', ngay_gio_am: 'chưa rõ' }),
];
const gioWarnings = detectDataWarnings(dataMembers).filter((w) => w.category === 'gio_unparsed');
check(
  'chỉ cảnh báo các ô có chữ mà chưa đọc được',
  show(gioWarnings.map((w) => w.memberId)) === show(['SAI1', 'SAI2', 'SONG']),
  show(gioWarnings.map((w) => w.memberId)),
);
const w1 = gioWarnings.find((w) => w.memberId === 'SAI1');
check(
  'cảnh báo nêu nguyên văn đã ghi, cách ghi lại và hậu quả chưa được nhắc giỗ',
  !!w1 &&
    w1.id === 'gio-unparsed-SAI1' &&
    w1.memberName === 'MẪU VĂN SAI' &&
    w1.message === `Ngày giỗ đang ghi "tháng 7". ${GIO_AM_HINT} Chưa sửa thì người này không được nhắc giỗ.`,
  show(w1),
);
check(
  'ngày/tháng ngoài khoảng có lời nhắc riêng',
  !!gioWarnings.find((w) => w.memberId === 'SAI2')?.message.includes('ngày từ 1 đến 30'),
);
check(
  'không sinh cảnh báo loại khác cho dữ liệu này',
  detectDataWarnings(dataMembers).length === gioWarnings.length,
  show(detectDataWarnings(dataMembers).map((w) => w.category)),
);

console.log('7) Lịch giỗ theo tháng và nhắc giỗ cá nhân dùng cùng bộ đọc');
const cal = buildLunarAnniversaryCalendar([
  ...dataMembers,
  member({ id: 'GIENG', ngay_gio_am: 'mùng 5 tháng Giêng' }),
]);
check(
  '"rằm tháng 7 âm lịch" vào tháng Bảy ngày 15; "mùng 5 tháng Giêng" vào tháng Giêng',
  show(cal.byMonth[7].map((x) => [x.member.id, x.day])) === show([['OK1', 15], ['OK2', 15]]) &&
    show(cal.byMonth[1].map((x) => [x.member.id, x.day])) === show([['GIENG', 5]]),
  show({ t7: cal.byMonth[7].map((x) => x.member.id), t1: cal.byMonth[1].map((x) => x.member.id) }),
);
check(
  'người đã mất mà ngày giỗ trống hoặc chưa đọc được nằm ở danh sách cần bổ sung; người còn sống thì không',
  show(cal.missingLunarDate.map((m) => m.id)) === show(['TRONG', 'SAI1', 'SAI2']),
  show(cal.missingLunarDate.map((m) => m.id)),
);
const ram = member({ id: 'RAM', ho_ten: 'MẪU VĂN RẰM', ngay_gio_am: 'Rằm tháng 7 (ÂL)', doi: 6 });
const nextRam = nextGioSolarDate(ram, new Date(2026, 7, 24));
check(
  'nhắc giỗ cá nhân nhận "Rằm tháng 7 (ÂL)": chọn được, lần tới 27/8/2026, tiêu đề ghi 15/7 ÂL',
  canRemindGio(ram) &&
    gioLunarText(ram) === '15/7' &&
    gioEventTitle(ram) === 'Giỗ MẪU VĂN RẰM (15/7 ÂL)' &&
    nextRam !== null &&
    ymd(nextRam) === '2026-8-27',
  `${gioEventTitle(ram)}; ${nextRam ? ymd(nextRam) : 'null'}`,
);
check(
  'mô tả trong file .ics ghi ngày giỗ dạng chuẩn',
  buildGioIcs([ram], [3], 1, new Date(2026, 7, 24))
    .replace(/\r\n /g, '')
    .includes('Ngày giỗ Âm lịch 15/7 của MẪU VĂN RẰM'),
);
check(
  'chưa đọc được thì không chọn nhắc được và hiện nguyên văn',
  !canRemindGio(member({ id: 'X', ngay_gio_am: 'tháng 7' })) &&
    gioLunarText(member({ id: 'X', ngay_gio_am: ' tháng 7 ' })) === 'tháng 7',
);

console.log(`\nKết quả: ${passed} đạt, ${failed} hỏng`);
if (failed > 0) process.exit(1);
