// Quy đổi âm lịch Việt Nam ↔ dương lịch (thuật toán Hồ Ngọc Đức, múi giờ +7)
// và đọc ngày giỗ âm lịch (ngay_gio_am) cho nhắc giỗ trong app và qua email.
// LƯU Ý: api/_lunar.ts là bản sao của file này cho Cron máy chủ (serverless
// function không import từ src/) — sửa một chỗ phải sửa cả hai. Sau phần chú
// thích đầu file, hai bản phải giống nhau từng byte: scripts/test-am-lich.ts
// kiểm việc này cùng bảng đối chiếu Tết, tháng nhuận và ngày sóc thiên văn.

const TZ = 7; // Việt Nam UTC+7

function jdFromDate(dd: number, mm: number, yy: number): number {
  const a = Math.floor((14 - mm) / 12);
  const y = yy + 4800 - a;
  const m = mm + 12 * a - 3;
  let jd =
    dd +
    Math.floor((153 * m + 2) / 5) +
    365 * y +
    Math.floor(y / 4) -
    Math.floor(y / 100) +
    Math.floor(y / 400) -
    32045;
  if (jd < 2299161) {
    jd = dd + Math.floor((153 * m + 2) / 5) + 365 * y + Math.floor(y / 4) - 32083;
  }
  return jd;
}

function jdToDate(jd: number): { day: number; month: number; year: number } {
  let a: number;
  let b: number;
  let c: number;
  if (jd > 2299160) {
    a = jd + 32044;
    b = Math.floor((4 * a + 3) / 146097);
    c = a - Math.floor((b * 146097) / 4);
  } else {
    b = 0;
    c = jd + 32082;
  }
  const d = Math.floor((4 * c + 3) / 1461);
  const e = c - Math.floor((1461 * d) / 4);
  const m = Math.floor((5 * e + 2) / 153);
  const day = e - Math.floor((153 * m + 2) / 5) + 1;
  const month = m + 3 - 12 * Math.floor(m / 10);
  const year = b * 100 + d - 4800 + Math.floor(m / 10);
  return { day, month, year };
}

/** Ngày sóc (mùng 1 âm) thứ k kể từ 1/1/1900, trả về Julian day. */
function getNewMoonDay(k: number, timeZone: number): number {
  const T = k / 1236.85;
  const T2 = T * T;
  const T3 = T2 * T;
  const dr = Math.PI / 180;
  let Jd1 = 2415020.75933 + 29.53058868 * k + 0.0001178 * T2 - 0.000000155 * T3;
  Jd1 += 0.00033 * Math.sin((166.56 + 132.87 * T - 0.009173 * T2) * dr);
  const M = 359.2242 + 29.10535608 * k - 0.0000333 * T2 - 0.00000347 * T3;
  const Mpr = 306.0253 + 385.81691806 * k + 0.0107306 * T2 + 0.00001236 * T3;
  const F = 21.2964 + 390.67050646 * k - 0.0016528 * T2 - 0.00000239 * T3;
  // Chép đúng từng dòng "C1 = C1 ± a ± b" của thuật toán gốc. KHÔNG gộp thành
  // "C1 -= a + b": phép gộp đó đổi dấu số hạng thứ hai, làm ngày sóc lệch tới
  // khoảng một giờ và sai mùng 1 những tháng có sóc sát nửa đêm.
  let C1 = (0.1734 - 0.000393 * T) * Math.sin(M * dr) + 0.0021 * Math.sin(2 * dr * M);
  C1 = C1 - 0.4068 * Math.sin(Mpr * dr) + 0.0161 * Math.sin(dr * 2 * Mpr);
  C1 = C1 - 0.0004 * Math.sin(dr * 3 * Mpr);
  C1 = C1 + 0.0104 * Math.sin(dr * 2 * F) - 0.0051 * Math.sin(dr * (M + Mpr));
  C1 = C1 - 0.0074 * Math.sin(dr * (M - Mpr)) + 0.0004 * Math.sin(dr * (2 * F + M));
  C1 = C1 - 0.0004 * Math.sin(dr * (2 * F - M)) - 0.0006 * Math.sin(dr * (2 * F + Mpr));
  C1 = C1 + 0.001 * Math.sin(dr * (2 * F - Mpr)) + 0.0005 * Math.sin(dr * (2 * Mpr + M));
  const deltat =
    T < -11
      ? 0.001 + 0.000839 * T + 0.0002261 * T2 - 0.00000845 * T3 - 0.000000081 * T * T3
      : -0.000278 + 0.000265 * T + 0.000262 * T2;
  const JdNew = Jd1 + C1 - deltat;
  return Math.floor(JdNew + 0.5 + timeZone / 24);
}

/** Kinh độ mặt trời tại Julian day, trả về cung 0–11 (mỗi cung 30°). */
function getSunLongitude(jdn: number, timeZone: number): number {
  const T = (jdn - 2451545.5 - timeZone / 24) / 36525;
  const T2 = T * T;
  const dr = Math.PI / 180;
  const M = 357.5291 + 35999.0503 * T - 0.0001559 * T2 - 0.00000048 * T * T2;
  const L0 = 280.46645 + 36000.76983 * T + 0.0003032 * T2;
  let DL = (1.9146 - 0.004817 * T - 0.000014 * T2) * Math.sin(dr * M);
  DL += (0.019993 - 0.000101 * T) * Math.sin(dr * 2 * M) + 0.00029 * Math.sin(dr * 3 * M);
  let L = L0 + DL;
  L *= dr;
  L -= Math.PI * 2 * Math.floor(L / (Math.PI * 2));
  return Math.floor((L / Math.PI) * 6);
}

/** Julian day của mùng 1 tháng 11 âm lịch năm yy. */
function getLunarMonth11(yy: number, timeZone: number): number {
  const off = jdFromDate(31, 12, yy) - 2415021;
  const k = Math.floor(off / 29.530588853);
  let nm = getNewMoonDay(k, timeZone);
  const sunLong = getSunLongitude(nm, timeZone);
  if (sunLong >= 9) {
    nm = getNewMoonDay(k - 1, timeZone);
  }
  return nm;
}

/** Chỉ số tháng nhuận kể từ tháng 11 âm (a11 = Julian day mùng 1 tháng 11). */
function getLeapMonthOffset(a11: number, timeZone: number): number {
  const k = Math.floor((a11 - 2415021.076998695) / 29.530588853 + 0.5);
  let last = 0;
  let i = 1;
  let arc = getSunLongitude(getNewMoonDay(k + i, timeZone), timeZone);
  do {
    last = arc;
    i += 1;
    arc = getSunLongitude(getNewMoonDay(k + i, timeZone), timeZone);
  } while (arc !== last && i < 14);
  return i - 1;
}

export interface LunarDate {
  day: number;
  month: number;
  year: number;
  leap: boolean;
}

/** Dương lịch → âm lịch Việt Nam. */
export function solarToLunar(dd: number, mm: number, yy: number): LunarDate {
  const dayNumber = jdFromDate(dd, mm, yy);
  // k ước lượng theo chu kỳ trăng TRUNG BÌNH nên có thể lệch một tháng so với
  // sóc thật. Bản gốc chỉ lùi một bước (k+1 → k); khi sóc thật đến muộn hơn
  // ước lượng (vd 7/5/2054) thì ra "ngày 0". Lùi cho tới khi mùng 1 không còn
  // sau ngày cần đổi, rồi tiến nếu mùng 1 tháng kế đã tới.
  let k = Math.floor((dayNumber - 2415021.076998695) / 29.530588853) + 1;
  let monthStart = getNewMoonDay(k, TZ);
  while (monthStart > dayNumber) {
    k -= 1;
    monthStart = getNewMoonDay(k, TZ);
  }
  for (let next = getNewMoonDay(k + 1, TZ); next <= dayNumber; next = getNewMoonDay(k + 1, TZ)) {
    k += 1;
    monthStart = next;
  }
  let a11 = getLunarMonth11(yy, TZ);
  let b11 = a11;
  let lunarYear: number;
  if (a11 >= monthStart) {
    lunarYear = yy;
    a11 = getLunarMonth11(yy - 1, TZ);
  } else {
    lunarYear = yy + 1;
    b11 = getLunarMonth11(yy + 1, TZ);
  }
  const lunarDay = dayNumber - monthStart + 1;
  const diff = Math.floor((monthStart - a11) / 29);
  let lunarLeap = false;
  let lunarMonth = diff + 11;
  if (b11 - a11 > 365) {
    const leapMonthDiff = getLeapMonthOffset(a11, TZ);
    if (diff >= leapMonthDiff) {
      lunarMonth = diff + 10;
      if (diff === leapMonthDiff) lunarLeap = true;
    }
  }
  if (lunarMonth > 12) lunarMonth -= 12;
  if (lunarMonth >= 11 && diff < 4) lunarYear -= 1;
  return { day: lunarDay, month: lunarMonth, year: lunarYear, leap: lunarLeap };
}

/**
 * Âm lịch → dương lịch. Trả về null nếu ngày âm không tồn tại trong năm đó
 * (vd 30 tháng Chạp năm tháng Chạp chỉ có 29 ngày, hoặc tháng nhuận không có).
 */
export function lunarToSolar(
  lunarDay: number,
  lunarMonth: number,
  lunarYear: number,
  lunarLeap = false,
): { day: number; month: number; year: number } | null {
  let a11: number;
  let b11: number;
  if (lunarMonth < 11) {
    a11 = getLunarMonth11(lunarYear - 1, TZ);
    b11 = getLunarMonth11(lunarYear, TZ);
  } else {
    a11 = getLunarMonth11(lunarYear, TZ);
    b11 = getLunarMonth11(lunarYear + 1, TZ);
  }
  const k = Math.floor(0.5 + (a11 - 2415021.076998695) / 29.530588853);
  let off = lunarMonth - 11;
  if (off < 0) off += 12;
  if (b11 - a11 > 365) {
    const leapOff = getLeapMonthOffset(a11, TZ);
    let leapMonth = leapOff - 2;
    if (leapMonth < 0) leapMonth += 12;
    if (lunarLeap && lunarMonth !== leapMonth) return null;
    if (lunarLeap || off >= leapOff) off += 1;
  } else if (lunarLeap) {
    return null;
  }
  const monthStart = getNewMoonDay(k + off, TZ);
  const nextMonthStart = getNewMoonDay(k + off + 1, TZ);
  if (lunarDay < 1 || lunarDay > nextMonthStart - monthStart) return null; // vd ngày 30 của tháng thiếu
  return jdToDate(monthStart + lunarDay - 1);
}

// ---------------------------------------------------------------------------
// Ngày giỗ âm lịch (cột ngay_gio_am, do người dùng tự gõ)
// ---------------------------------------------------------------------------

/** Ngày giỗ âm lịch đã đọc được: ngày 1–30, tháng 1–12. */
export interface GioAm {
  day: number;
  month: number;
}

/** Lời nhắc chung khi ô ngày giỗ có chữ nhưng app chưa đọc được. */
export const GIO_AM_HINT =
  'Chưa đọc được ngày giỗ. Hãy ghi dạng ngày/tháng âm lịch, ví dụ 15/7.';

// Tên tháng âm lịch viết bằng chữ (đã bỏ dấu, chữ thường). Cố ý KHÔNG có
// "một": "tháng Một" nơi hiểu là tháng 1, nơi (cách gọi cũ) là tháng 11 nên
// không đoán; app này gọi tháng 1 là tháng Giêng, tháng 11 là tháng Mười Một.
const GIO_MONTH_WORDS: Record<string, number> = {
  gieng: 1,
  hai: 2,
  ba: 3,
  tu: 4,
  bon: 4,
  nam: 5,
  sau: 6,
  bay: 7,
  tam: 8,
  chin: 9,
  muoi: 10,
  'muoi mot': 11,
  chap: 12,
  'muoi hai': 12,
};

type GioAmScan =
  | { kind: 'empty' }
  | { kind: 'ok'; gio: GioAm }
  | { kind: 'out_of_range' }
  | { kind: 'thang_mot' }
  | { kind: 'unknown' };

function gioMonthNumber(token: string): number {
  if (/^\d+$/.test(token)) return parseInt(token, 10);
  return Object.prototype.hasOwnProperty.call(GIO_MONTH_WORDS, token)
    ? GIO_MONTH_WORDS[token]
    : NaN;
}

function scanGioAm(text: unknown): GioAmScan {
  const raw = String(text ?? '').trim();
  if (!raw) return { kind: 'empty' };
  // Bỏ dấu + chữ thường để nhận cả chữ gõ không dấu ("ram thang 7", "15/7 AL").
  let s = raw
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/đ/g, 'd')
    .replace(/[()[\]{},;:]/g, ' ');
  // Bỏ nhãn "âm lịch" / "ÂL" / "âm" (nhãn dương lịch thì giữ lại để không đọc nhầm).
  s = s.replace(/(^|[^a-z])(?:am\s*lich|a\.?l\.?|am)(?![a-z])/g, '$1 ');
  s = s.replace(/\s+/g, ' ').trim();
  // Bỏ chữ dẫn đầu "giỗ", "ngày giỗ", "ngày" và dấu thừa hai đầu.
  s = s.replace(/^(?:ngay gio|gio)? ?(?:ngay)? ?/, '');
  s = s.replace(/^[-\s]+/, '').replace(/[-.\s]+$/, '');

  let day = NaN;
  let month = NaN;
  let monthToken = '';
  // "15/7", "15-07", "15.7", "mồng 3/2"
  let m = s.match(/^(?:m[uo]ng ?)?(\d{1,2}) ?[/\-.–—] ?(\d{1,2})$/);
  if (m) {
    day = parseInt(m[1], 10);
    month = parseInt(m[2], 10);
  } else {
    // "15 tháng 7", "mùng 5 tháng Giêng", "30 tháng Chạp"
    m = s.match(/^(?:m[uo]ng ?)?(\d{1,2}) ?(?:thang|thg|th)\.? ?(\d{1,2}|[a-z]+(?: [a-z]+)?)$/);
    if (m) {
      day = parseInt(m[1], 10);
      monthToken = m[2];
    } else {
      // "rằm tháng 7", "rằm tháng Giêng", "rằm 7", "Rằm/7" (cách app viết gọn)
      m = s.match(/^ram ?(?:(?:thang|thg|th)\.? ?|[/\-.–—] ?)?(\d{1,2}|[a-z]+(?: [a-z]+)?)$/);
      if (m) {
        day = 15;
        monthToken = m[1];
      }
    }
    if (m) {
      if (monthToken === 'mot') return { kind: 'thang_mot' };
      month = gioMonthNumber(monthToken);
      if (Number.isNaN(month)) return { kind: 'unknown' };
    }
  }
  if (!m) return { kind: 'unknown' };
  if (!(day >= 1 && day <= 30 && month >= 1 && month <= 12)) return { kind: 'out_of_range' };
  return { kind: 'ok', gio: { day, month } };
}

/**
 * Đọc ngày giỗ âm lịch người dùng gõ tự do. Nhận các dạng thường gặp:
 * "15/7", "15-07", "15.7", "15/7 ÂL", "15/07 âm lịch", "15 tháng 7",
 * "rằm tháng 7", "rằm 7", "Rằm/7", "mùng 5 tháng Giêng", "30 tháng Chạp",
 * "mồng 3/2" (có dấu hoặc không dấu). Trả null khi trống, không hiểu, ngày
 * ngoài 1–30, tháng ngoài 1–12, có năm đi kèm, có ghi dương lịch, ghi
 * "nhuận", hoặc ghi "tháng Một" (dễ nhầm tháng 1 với tháng 11). Phải khớp cả
 * chuỗi: không đoán từ một phần chữ.
 */
export function parseGioAm(text: unknown): GioAm | null {
  const scan = scanGioAm(text);
  return scan.kind === 'ok' ? scan.gio : null;
}

/** Dạng chuẩn "ngày/tháng" của ngày giỗ âm, vd { day: 15, month: 7 } → "15/7". */
export function formatGioAm(gio: GioAm): string {
  return `${gio.day}/${gio.month}`;
}

/**
 * Lời nhắc tiếng Việt cho ô nhập ngày giỗ: null khi ô trống hoặc đã đọc được;
 * ngược lại là câu hướng dẫn ghi lại (dùng cho form và cảnh báo dữ liệu).
 */
export function gioAmHint(text: unknown): string | null {
  const scan = scanGioAm(text);
  switch (scan.kind) {
    case 'empty':
    case 'ok':
      return null;
    case 'out_of_range':
      return 'Ngày giỗ âm lịch chưa hợp lệ: ngày từ 1 đến 30, tháng từ 1 đến 12. Hãy ghi dạng ngày/tháng, ví dụ 15/7.';
    case 'thang_mot':
      return 'Chưa đọc được ngày giỗ: "tháng Một" dễ nhầm giữa tháng 1 (tháng Giêng) và tháng 11 âm lịch. Hãy ghi bằng số, ví dụ 15/1 hoặc 15/11.';
    default:
      return GIO_AM_HINT;
  }
}

/**
 * Ngày dương của lần giỗ trong năm âm `lunarYear` (tính theo tháng thường,
 * không theo tháng nhuận). Giỗ ngày 30 mà năm đó tháng thiếu (chỉ 29 ngày)
 * thì cúng vào ngày cuối tháng (29) theo phong tục; `lunarDay` là ngày âm
 * thực cúng năm đó.
 */
export function gioSolarDate(
  gio: GioAm,
  lunarYear: number,
): { day: number; month: number; year: number; lunarDay: number } | null {
  let lunarDay = gio.day;
  let solar = lunarToSolar(lunarDay, gio.month, lunarYear);
  if (!solar && gio.day === 30) {
    lunarDay = 29;
    solar = lunarToSolar(lunarDay, gio.month, lunarYear);
  }
  return solar ? { ...solar, lunarDay } : null;
}

/**
 * "Hôm nay" theo lịch Việt Nam (UTC+7) dù máy đang chạy ở múi giờ nào (máy
 * chủ Cron chạy UTC). Trả về Date lúc 00:00 có năm/tháng/ngày ĐỊA PHƯƠNG
 * bằng ngày ở Việt Nam, đúng dạng `today` mà upcomingAnniversaries cần.
 */
export function todayInVietnam(now: Date = new Date()): Date {
  const vn = new Date(now.getTime() + TZ * 60 * 60 * 1000);
  return new Date(vn.getUTCFullYear(), vn.getUTCMonth(), vn.getUTCDate());
}

export interface UpcomingAnniversary<T> {
  member: T;
  /** Ngày giỗ âm dạng chuẩn "ngày/tháng" (vd "15/7"), đọc từ ngay_gio_am. */
  lunarText: string;
  /** Ngày dương tương ứng (giờ địa phương, 00:00). */
  solarDate: Date;
  /** Số ngày còn lại tính từ hôm nay (0 = hôm nay). */
  daysLeft: number;
  /** true khi giỗ ngày 30 rơi vào tháng thiếu nên năm nay cúng ngày 29. */
  shiftedToMonthEnd: boolean;
}

/**
 * Các ngày giỗ (ngay_gio_am, âm lịch) diễn ra trong `withinDays` ngày tới
 * tính từ `today` (mặc định hôm nay theo giờ máy). Năm âm hiện tại và năm sau
 * đều xét để không sót giỗ quanh Tết. Ngày 30 của tháng thiếu được dời về 29
 * (ngày cuối tháng) như phong tục cúng giỗ. Ngày giỗ ghi mà parseGioAm chưa
 * đọc được thì bị bỏ qua ở đây và hiện ở cảnh báo dữ liệu (detectDataWarnings).
 */
export function upcomingAnniversaries<T extends { ngay_gio_am: string }>(
  members: T[],
  withinDays: number,
  today: Date = new Date(),
): UpcomingAnniversary<T>[] {
  const start = new Date(today.getFullYear(), today.getMonth(), today.getDate());
  const lunarNow = solarToLunar(start.getDate(), start.getMonth() + 1, start.getFullYear());
  const out: UpcomingAnniversary<T>[] = [];
  for (const m of members) {
    const gio = parseGioAm(m.ngay_gio_am);
    if (!gio) continue;
    let best: UpcomingAnniversary<T> | null = null;
    for (const ly of [lunarNow.year, lunarNow.year + 1]) {
      const solar = gioSolarDate(gio, ly);
      if (!solar) continue;
      const solarDate = new Date(solar.year, solar.month - 1, solar.day);
      const daysLeft = Math.round((solarDate.getTime() - start.getTime()) / 86400000);
      if (daysLeft < 0 || daysLeft > withinDays) continue;
      if (!best || daysLeft < best.daysLeft) {
        best = {
          member: m,
          lunarText: formatGioAm(gio),
          solarDate,
          daysLeft,
          shiftedToMonthEnd: solar.lunarDay !== gio.day,
        };
      }
    }
    if (best) out.push(best);
  }
  out.sort(
    (a, b) => a.daysLeft - b.daysLeft || a.lunarText.localeCompare(b.lunarText),
  );
  return out;
}

/** Nhãn "còn X ngày" thân thiện cho banner nhắc giỗ. */
export function daysLeftLabel(daysLeft: number): string {
  if (daysLeft <= 0) return 'Hôm nay';
  if (daysLeft === 1) return 'Ngày mai';
  return `Còn ${daysLeft} ngày`;
}
