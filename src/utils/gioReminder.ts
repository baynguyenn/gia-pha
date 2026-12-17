// Nhắc giỗ cá nhân (12/12/2026): mỗi người tự chọn danh sách giỗ muốn
// nhắc trên máy của mình (localStorage), nối Google Calendar (link
// TEMPLATE từng giỗ) hoặc tải file lịch máy .ics (5 năm tới, VALARM).
// Ngày giỗ âm lịch (ngay_gio_am) do người dùng tự gõ, đọc bằng parseGioAm
// của lunar.ts ("15/7", "rằm tháng 7", "mùng 5 tháng Giêng"…); quy đổi
// dương lịch cũng bằng lunar.ts (thuật toán Hồ Ngọc Đức). Ngày 30 của
// tháng thiếu dời về 29 như phong tục cúng giỗ (khớp upcomingAnniversaries).
import type { Member } from '../types/genealogy';
import { formatGioAm, gioSolarDate, parseGioAm, solarToLunar, type GioAm } from './lunar';
import { SITE_TITLE_SENTENCE } from '../siteTitle';

// Giữ tên xuất cũ: nơi khác vẫn import parseGioAm từ file này.
export { parseGioAm };

/** localStorage: danh sách id người đã chọn nhắc giỗ trên máy này. */
export const LS_GIO_SELECTED_KEY = 'gia_pha_gio_selected_v1';
/** localStorage cũ: chỉ một mốc nhắc trước (1 / 3 / 7 ngày). Còn đọc để giữ lựa chọn cũ. */
export const LS_GIO_REMIND_DAYS_KEY = 'gia_pha_gio_remind_days_v1';
/** localStorage: các mốc nhắc đã chọn, vd [7, 3, 1, 0]. */
export const LS_GIO_REMIND_MOCS_KEY = 'gia_pha_gio_remind_mocs_v2';

/** Mốc nhắc giỗ: còn 7, 3, 1 ngày, hoặc 0 = sáng ngày giỗ. */
export type GioRemindMoc = 7 | 3 | 1 | 0;
/** Mọi mốc, từ xa tới gần. Mặc định nhắc đủ cả bốn. */
export const GIO_REMIND_MOCS: readonly GioRemindMoc[] = [7, 3, 1, 0];
/** Giờ chuông nhắc trong file lịch (.ics): 7 giờ sáng. */
export const GIO_ALARM_HOUR = 7;

function isMoc(v: unknown): v is GioRemindMoc {
  return v === 7 || v === 3 || v === 1 || v === 0;
}

/** Sắp xếp từ xa tới gần, bỏ trùng; rỗng thì trả mặc định (đủ bốn mốc). */
export function normalizeGioMocs(mocs: readonly unknown[]): GioRemindMoc[] {
  const set = new Set(mocs.filter(isMoc));
  const out = GIO_REMIND_MOCS.filter((m) => set.has(m));
  return out.length > 0 ? out : [...GIO_REMIND_MOCS];
}

/** Tên một mốc để hiện trên nút: "7 ngày", "Sáng ngày giỗ". */
export function gioMocLabel(moc: GioRemindMoc): string {
  return moc === 0 ? 'Sáng ngày giỗ' : `${moc} ngày`;
}

/**
 * Câu mô tả các mốc: "trước 7, 3, 1 ngày và sáng ngày giỗ",
 * "trước 3 ngày", "sáng ngày giỗ".
 */
export function describeGioMocs(mocs: readonly GioRemindMoc[]): string {
  const list = normalizeGioMocs(mocs);
  const days = list.filter((m) => m > 0);
  const parts: string[] = [];
  if (days.length > 0) parts.push(`trước ${days.join(', ')} ngày`);
  if (list.includes(0)) parts.push('sáng ngày giỗ');
  return parts.join(' và ');
}

export function loadGioSelected(): string[] {
  try {
    const raw = localStorage.getItem(LS_GIO_SELECTED_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((x) => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

export function saveGioSelected(ids: string[]): void {
  try {
    localStorage.setItem(LS_GIO_SELECTED_KEY, JSON.stringify([...new Set(ids)]));
  } catch {
    // ignore storage errors
  }
}

/**
 * Các mốc nhắc đã chọn trên máy này. Chưa chọn bao giờ thì đủ bốn mốc;
 * máy còn lựa chọn cũ (một mốc 1 / 3 / 7 ngày) thì giữ đúng mốc đó.
 */
export function loadGioRemindMocs(): GioRemindMoc[] {
  try {
    const raw = localStorage.getItem(LS_GIO_REMIND_MOCS_KEY);
    if (raw) {
      let parsed: unknown = null;
      try {
        parsed = JSON.parse(raw);
      } catch {
        // hỏng thì đọc tiếp lựa chọn cũ bên dưới
      }
      if (Array.isArray(parsed)) return normalizeGioMocs(parsed);
    }
    const old = localStorage.getItem(LS_GIO_REMIND_DAYS_KEY);
    if (old !== null) {
      const v = Number(old);
      if (v === 1 || v === 3 || v === 7) return [v];
    }
  } catch {
    // ignore storage errors
  }
  return [...GIO_REMIND_MOCS];
}

export function saveGioRemindMocs(mocs: readonly GioRemindMoc[]): void {
  try {
    localStorage.setItem(LS_GIO_REMIND_MOCS_KEY, JSON.stringify(normalizeGioMocs(mocs)));
  } catch {
    // ignore storage errors
  }
}

/**
 * Email nhắc giỗ (máy chủ, api/_gioMoc.ts): nhắc lần đầu trước `daysBefore`
 * ngày rồi nhắc lại khi còn 7, 3, 1 ngày và sáng ngày giỗ. Trả câu mô tả
 * cho giao diện Admin, vd 7 → "khi còn 7, 3, 1 ngày và sáng ngày giỗ".
 * Phải khớp reminderMocs + describeMocs của máy chủ (có test so sánh).
 */
export function describeEmailMocs(daysBefore: number): string {
  const first = Math.min(30, Math.max(0, Math.round(Number(daysBefore) || 0)));
  const days = [first, ...[7, 3, 1].filter((m) => m < first)].filter((m) => m > 0);
  return days.length === 0 ? 'vào sáng ngày giỗ' : `khi còn ${days.join(', ')} ngày và sáng ngày giỗ`;
}

/** Người có thể chọn nhắc giỗ: đã mất và có ngày giỗ âm lịch đọc được. */
export function canRemindGio(m: Pick<Member, 'trang_thai' | 'ngay_gio_am'>): boolean {
  return m.trang_thai === 'da_mat' && parseGioAm(m.ngay_gio_am) !== null;
}

/**
 * Ngày giỗ âm dạng chuẩn "ngày/tháng" để hiển thị (vd "rằm tháng 7 âm lịch"
 * → "15/7"); chưa đọc được thì trả nguyên văn đã gõ.
 */
export function gioLunarText(member: Pick<Member, 'ngay_gio_am'>): string {
  const gio = parseGioAm(member.ngay_gio_am);
  return gio ? formatGioAm(gio) : String(member.ngay_gio_am ?? '').trim();
}

function solarOfLunarYear(gio: GioAm, lunarYear: number): Date | null {
  const solar = gioSolarDate(gio, lunarYear); // ngày 30 của tháng thiếu → 29
  return solar ? new Date(solar.year, solar.month - 1, solar.day) : null;
}

/**
 * Các lần giỗ sắp tới (ngày dương) của một người: từ hôm nay trở đi,
 * lấy `count` lần (mặc định 5 năm tới cho file .ics).
 */
export function upcomingGioSolarDates(
  member: Pick<Member, 'ngay_gio_am'>,
  count = 5,
  today: Date = new Date(),
): Date[] {
  const gio = parseGioAm(member.ngay_gio_am);
  if (!gio) return [];
  const start = new Date(today.getFullYear(), today.getMonth(), today.getDate());
  const lunarNow = solarToLunar(start.getDate(), start.getMonth() + 1, start.getFullYear());
  const out: Date[] = [];
  for (let ly = lunarNow.year; out.length < count && ly <= lunarNow.year + count + 2; ly += 1) {
    const solar = solarOfLunarYear(gio, ly);
    if (solar && solar.getTime() >= start.getTime()) out.push(solar);
  }
  return out;
}

/** Lần giỗ tới (ngày dương) hoặc null nếu chưa có ngày giỗ âm. */
export function nextGioSolarDate(
  member: Pick<Member, 'ngay_gio_am'>,
  today: Date = new Date(),
): Date | null {
  return upcomingGioSolarDates(member, 1, today)[0] ?? null;
}

export function gioEventTitle(member: Pick<Member, 'ho_ten' | 'ngay_gio_am'>): string {
  return `Giỗ ${member.ho_ten} (${gioLunarText(member)} ÂL)`;
}

function yyyymmdd(d: Date): string {
  return `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(
    d.getDate(),
  ).padStart(2, '0')}`;
}

function plusDays(d: Date, days: number): Date {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() + days);
}

/**
 * Link "Thêm vào Google Calendar" cho lần giỗ tới (sự kiện cả ngày).
 * Link TEMPLATE của Google không có tham số đặt thông báo nhắc trước,
 * nên các mốc nhắc được ghi vào mô tả để người dùng đặt thông báo
 * tương ứng khi bấm Lưu (giao diện cũng dặn rõ việc này).
 */
export function googleCalendarGioUrl(
  member: Member,
  mocs: readonly GioRemindMoc[],
  today: Date = new Date(),
): string | null {
  const solar = nextGioSolarDate(member, today);
  if (!solar) return null;
  const params = new URLSearchParams({
    action: 'TEMPLATE',
    text: gioEventTitle(member),
    dates: `${yyyymmdd(solar)}/${yyyymmdd(plusDays(solar, 1))}`,
    details:
      `Ngày giỗ Âm lịch ${gioLunarText(member)} của ${member.ho_ten} (Đời ${member.doi}) — ` +
      `${SITE_TITLE_SENTENCE}. Nhắc giỗ: khi lưu sự kiện này, đặt thông báo ${describeGioMocs(mocs)}.`,
    ctz: 'Asia/Ho_Chi_Minh',
  });
  return `https://calendar.google.com/calendar/render?${params.toString()}`;
}

function icsEscape(text: string): string {
  return text
    .replace(/\\/g, '\\\\')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,')
    .replace(/\r?\n/g, '\\n');
}

/** Gập dòng .ics theo RFC 5545 (tối đa 75 octet, dòng tiếp bắt đầu bằng dấu cách). */
function icsFold(line: string): string {
  const encoder = new TextEncoder();
  if (encoder.encode(line).length <= 75) return line;
  const parts: string[] = [];
  let current = '';
  let currentBytes = 0;
  for (const ch of line) {
    const len = encoder.encode(ch).length;
    const limit = parts.length === 0 ? 75 : 74;
    if (currentBytes + len > limit) {
      parts.push(current);
      current = ch;
      currentBytes = len;
    } else {
      current += ch;
      currentBytes += len;
    }
  }
  if (current) parts.push(current);
  return parts.join('\r\n ');
}

function icsStamp(now: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return (
    `${now.getUTCFullYear()}${pad(now.getUTCMonth() + 1)}${pad(now.getUTCDate())}` +
    `T${pad(now.getUTCHours())}${pad(now.getUTCMinutes())}${pad(now.getUTCSeconds())}Z`
  );
}

/**
 * TRIGGER của VALARM cho một mốc, tính từ 0 giờ ngày giỗ (sự kiện cả
 * ngày): chuông kêu lúc GIO_ALARM_HOUR giờ sáng của ngày còn `moc` ngày.
 * 7 → -P6DT17H, 3 → -P2DT17H, 1 → -PT17H, 0 → PT7H.
 */
export function gioAlarmTrigger(moc: GioRemindMoc): string {
  if (moc === 0) return `PT${GIO_ALARM_HOUR}H`;
  const hoursBefore = 24 - GIO_ALARM_HOUR;
  return moc === 1 ? `-PT${hoursBefore}H` : `-P${moc - 1}DT${hoursBefore}H`;
}

function gioAlarmText(member: Pick<Member, 'ho_ten' | 'ngay_gio_am'>, moc: GioRemindMoc): string {
  const when = moc === 0 ? 'Hôm nay' : moc === 1 ? 'Ngày mai' : `Còn ${moc} ngày nữa`;
  return `${when}: ${gioEventTitle(member)}`;
}

/**
 * File .ics chứa sự kiện giỗ cả ngày quy đổi sẵn `years` năm tới cho mỗi
 * người đã chọn, mỗi mốc nhắc là một VALARM (7 giờ sáng ngày đó).
 */
export function buildGioIcs(
  members: Member[],
  mocs: readonly GioRemindMoc[],
  years = 5,
  today: Date = new Date(),
): string {
  const alarmMocs = normalizeGioMocs(mocs);
  const lines: string[] = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Gia pha dong toc//Nhac gio ca nhan//VI',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    'X-WR-CALNAME:Giỗ dòng tộc',
  ];
  const stamp = icsStamp(today);
  for (const member of members) {
    const dates = upcomingGioSolarDates(member, years, today);
    for (const solar of dates) {
      lines.push(
        'BEGIN:VEVENT',
        `UID:gio-${member.id}-${yyyymmdd(solar)}@gia-pha-mau`,
        `DTSTAMP:${stamp}`,
        `DTSTART;VALUE=DATE:${yyyymmdd(solar)}`,
        `DTEND;VALUE=DATE:${yyyymmdd(plusDays(solar, 1))}`,
        `SUMMARY:${icsEscape(gioEventTitle(member))}`,
        `DESCRIPTION:${icsEscape(
          `Ngày giỗ Âm lịch ${gioLunarText(member)} của ${member.ho_ten} (Đời ${member.doi}) — ${SITE_TITLE_SENTENCE}.`,
        )}`,
        ...alarmMocs.flatMap((moc) => [
          'BEGIN:VALARM',
          'ACTION:DISPLAY',
          `DESCRIPTION:${icsEscape(gioAlarmText(member, moc))}`,
          `TRIGGER:${gioAlarmTrigger(moc)}`,
          'END:VALARM',
        ]),
        'END:VEVENT',
      );
    }
  }
  lines.push('END:VCALENDAR');
  return lines.map(icsFold).join('\r\n') + '\r\n';
}

/** Tải file .ics xuống máy (trình duyệt). */
export function downloadGioIcs(members: Member[], mocs: readonly GioRemindMoc[]): string {
  const ics = buildGioIcs(members, mocs, 5);
  const fileName = 'nhac-gio.ics';
  const blob = new Blob([ics], { type: 'text/calendar;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 5000);
  return fileName;
}
