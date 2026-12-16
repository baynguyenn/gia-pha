// Quy đổi âm lịch Việt Nam ↔ dương lịch (thuật toán Hồ Ngọc Đức, múi giờ +7).
// Dùng cho nhắc giỗ: ngày giỗ lưu dạng DD/MM âm lịch (ngay_gio_am), cần biết
// ngày dương sắp tới để nhắc trước trong app và qua email.
// LƯU Ý: api/_lunar.ts là bản sao của phần quy đổi này cho Cron máy chủ
// (serverless function không import từ src/) — sửa một chỗ phải sửa cả hai.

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
  let C1 = (0.1734 - 0.000393 * T) * Math.sin(M * dr) + 0.0021 * Math.sin(2 * dr * M);
  C1 -= 0.4068 * Math.sin(Mpr * dr) + 0.0161 * Math.sin(dr * 2 * Mpr);
  C1 -= 0.0004 * Math.sin(dr * 3 * Mpr);
  C1 += 0.0104 * Math.sin(dr * 2 * F) - 0.0051 * Math.sin(dr * (M + Mpr));
  C1 -= 0.0074 * Math.sin(dr * (M - Mpr)) + 0.0004 * Math.sin(dr * (2 * F + M));
  C1 -= 0.0004 * Math.sin(dr * (2 * F - M)) - 0.0006 * Math.sin(dr * (2 * F + Mpr));
  C1 += 0.001 * Math.sin(dr * (2 * F - Mpr)) + 0.0005 * Math.sin(dr * (2 * Mpr + M));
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
  const k = Math.floor((dayNumber - 2415021.076998695) / 29.530588853);
  let monthStart = getNewMoonDay(k + 1, TZ);
  if (monthStart > dayNumber) {
    monthStart = getNewMoonDay(k, TZ);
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
  if (lunarDay > nextMonthStart - monthStart) return null; // ngày 30 của tháng thiếu
  return jdToDate(monthStart + lunarDay - 1);
}

export interface UpcomingAnniversary<T> {
  member: T;
  /** Ngày giỗ âm gốc "DD/MM". */
  lunarText: string;
  /** Ngày dương tương ứng (giờ địa phương, 00:00). */
  solarDate: Date;
  /** Số ngày còn lại tính từ hôm nay (0 = hôm nay). */
  daysLeft: number;
}

/**
 * Các ngày giỗ (ngay_gio_am DD/MM âm lịch) diễn ra trong `withinDays` ngày tới
 * tính từ `today` (mặc định hôm nay). Năm âm hiện tại và năm sau đều xét để
 * không sót giỗ quanh Tết. Ngày 30 của tháng thiếu được dời về 29 (ngày cuối
 * tháng) như phong tục cúng giỗ.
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
    const match = (m.ngay_gio_am || '').trim().match(/^(\d{1,2})\/(\d{1,2})$/);
    if (!match) continue;
    const ld = parseInt(match[1], 10);
    const lm = parseInt(match[2], 10);
    if (lm < 1 || lm > 12 || ld < 1 || ld > 30) continue;
    let best: UpcomingAnniversary<T> | null = null;
    for (const ly of [lunarNow.year, lunarNow.year + 1]) {
      let solar = lunarToSolar(ld, lm, ly);
      if (!solar && ld === 30) solar = lunarToSolar(29, lm, ly); // tháng thiếu: giỗ ngày cuối tháng
      if (!solar) continue;
      const solarDate = new Date(solar.year, solar.month - 1, solar.day);
      const daysLeft = Math.round((solarDate.getTime() - start.getTime()) / 86400000);
      if (daysLeft < 0 || daysLeft > withinDays) continue;
      if (!best || daysLeft < best.daysLeft) {
        best = { member: m, lunarText: `${ld}/${lm}`, solarDate, daysLeft };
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
