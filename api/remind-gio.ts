// Nhắc giỗ qua email (bản Nâng cấp) — Cron máy chủ gọi mỗi ngày lúc 01:00 UTC,
// tức 08:00 giờ Việt Nam (xem vercel.json).
//
// Cách hoạt động:
// - Bắt buộc có CRON_SECRET: chưa đặt thì trả 503 và không làm gì (không để
//   người lạ gọi được hàm gửi email); đã đặt thì chỉ nhận request có
//   Authorization: Bearer <CRON_SECRET> (Cron của Vercel tự gửi kèm).
// - Đọc app_settings trên Supabase: reminder_email + reminder_days_before
//   (Admin cài trong giao diện, mục "Nhắc giỗ qua email").
// - "Hôm nay" tính theo lịch Việt Nam (UTC+7), không theo ngày UTC của máy chủ.
// - Ứng viên là các ngày giỗ (ngay_gio_am, âm lịch) còn từ 0 đến
//   `reminder_days_before` ngày nữa. Mỗi lần giỗ được nhắc ở nhiều mốc: lần
//   đầu khi còn `reminder_days_before` ngày, rồi nhắc lại khi còn 7, 3, 1 ngày
//   và sáng ngày giỗ (mốc nào gần hơn lần đầu) — xem api/_gioMoc.ts.
// - Mốc nào của lần giỗ nào đã có trong bảng nhật ký gio_reminder_log
//   (member_id, gio_date, moc) thì bỏ qua; phần còn lại gửi chung 1 email
//   qua Resend, email được nhận rồi mới ghi nhật ký. Nhờ vậy Cron lỡ một
//   ngày thì hôm sau vẫn nhắc bù mốc vừa lỡ, và không nhắc trùng.
// - Bảng nhật ký chưa có cột moc (chưa chạy lại schema.sql): nhắc mỗi lần giỗ
//   một lần như bản cũ. Chưa có bảng nhật ký: chỉ nhắc đúng ngày của các mốc.
// - Chưa cấu hình RESEND_API_KEY hoặc chưa có email nhận → trả 200 {skipped},
//   không lỗi; app vẫn nhắc giỗ trong giao diện.
// - Câu trả lời chỉ gồm số đếm, không có tên người hay địa chỉ email.
//
// Biến môi trường cần trên máy chủ triển khai (Production):
//   CRON_SECRET           BẮT BUỘC. Chuỗi ngẫu nhiên; Vercel Cron tự gửi kèm.
//   SUPABASE_URL + SUPABASE_SERVICE_ROLE_KEY  biến SERVER (không tiền tố
//                         VITE_, chỉ đặt trên Vercel, không lộ ra trình duyệt;
//                         RLS chặn anon nên nhắc giỗ phải đọc bằng khóa này)
//   RESEND_API_KEY        khóa Resend (bắt buộc để gửi email)
//   REMINDER_FROM_EMAIL   địa chỉ gửi đã xác thực trên Resend
//                         (mặc định onboarding@resend.dev — chỉ gửi được tới
//                         email chủ tài khoản Resend khi chưa xác thực domain)
//   SITE_URL              (tùy chọn) địa chỉ web gia phả để gắn vào cuối thư,
//                         vd https://giapha.example.com. Không đặt thì dùng
//                         VERCEL_PROJECT_PRODUCTION_URL (Vercel tự có); không
//                         có cả hai thì thư không có dòng đường dẫn.

import { cronSecret, hasCronBearer, json, unauthorized } from './_cron.js';
import { describeMocs, mocForDaysLeft, reminderMocs } from './_gioMoc.js';
import {
  gioAmHint,
  solarToLunar,
  todayInVietnam,
  upcomingAnniversaries,
  type UpcomingAnniversary,
} from './_lunar.js';

interface MemberRow {
  id: string;
  ho_ten: string;
  doi: number;
  ngay_gio_am: string;
}

interface LogRow {
  member_id: string;
  gio_date: string;
  /** Mốc đã nhắc; -1 = dòng ghi trước khi có cột moc. Bảng cũ không có cột này. */
  moc?: number;
}

interface RestFailure {
  status: number;
  code: string;
}

/** Supabase/PostgREST mặc định trả tối đa 1.000 dòng mỗi lần gọi → đọc theo trang. */
const PAGE_SIZE = 1000;
/** Trần an toàn để vòng đọc trang không bao giờ chạy vô hạn. */
const MAX_ROWS = 100000;
const LOG_TABLE = 'gio_reminder_log';
const WEEKDAYS = ['Chủ nhật', 'Thứ Hai', 'Thứ Ba', 'Thứ Tư', 'Thứ Năm', 'Thứ Sáu', 'Thứ Bảy'];

const pad2 = (n: number): string => String(n).padStart(2, '0');
/** YYYY-MM-DD theo năm/tháng/ngày địa phương của Date (khớp cột gio_date kiểu date). */
const isoDate = (d: Date): string => `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
const viDate = (d: Date): string => `${d.getDate()}/${d.getMonth() + 1}/${d.getFullYear()}`;
const viWeekdayDate = (d: Date): string => `${WEEKDAYS[d.getDay()]}, ngày ${viDate(d)}`;

async function failureOf(res: Response): Promise<RestFailure> {
  let code = '';
  try {
    const body = (await res.json()) as { code?: unknown } | null;
    if (body && typeof body.code === 'string') code = body.code;
  } catch {
    // thân trả lời không phải JSON
  }
  return { status: res.status, code };
}

/**
 * Đọc hết các dòng của một truy vấn PostgREST. `url` đã có select/lọc và
 * `order` theo khóa duy nhất. Mỗi lần xin PAGE_SIZE dòng, lần sau bỏ qua đúng
 * số dòng đã nhận, dừng khi nhận trang rỗng — vẫn đúng cả khi máy chủ đặt
 * giới hạn số dòng mỗi lần thấp hơn PAGE_SIZE.
 */
async function fetchAllRows<T>(
  url: string,
  headers: Record<string, string>,
): Promise<{ rows: T[] } | { failure: RestFailure }> {
  const rows: T[] = [];
  while (rows.length < MAX_ROWS) {
    let res: Response;
    try {
      res = await fetch(`${url}&limit=${PAGE_SIZE}&offset=${rows.length}`, { headers });
    } catch {
      return { failure: { status: 0, code: 'network' } };
    }
    if (res.status === 416) break; // offset vượt quá số dòng: đã đọc hết
    if (!res.ok) return { failure: await failureOf(res) };
    let page: unknown;
    try {
      page = await res.json();
    } catch {
      return { failure: { status: res.status, code: 'invalid-json' } };
    }
    if (!Array.isArray(page) || page.length === 0) break;
    rows.push(...(page as T[]));
  }
  return { rows };
}

/** Bảng chưa tồn tại / chưa có trong schema cache của PostgREST. */
function isMissingTable(f: RestFailure): boolean {
  return f.status === 404 || f.code === '42P01' || f.code === 'PGRST205';
}

/** Cột chưa tồn tại (project cũ chưa chạy lại schema.sql). */
function isMissingColumn(f: RestFailure): boolean {
  return f.code === '42703' || f.code === 'PGRST204';
}

/** Đường dẫn web gia phả cho cuối thư: SITE_URL, không có thì domain production của Vercel. */
function siteLink(): string {
  const raw = (process.env.SITE_URL || process.env.VERCEL_PROJECT_PRODUCTION_URL || '').trim();
  if (!raw) return '';
  const withScheme = /^https?:\/\//i.test(raw) ? raw : `https://${raw}`;
  try {
    return new URL(withScheme).toString().replace(/\/+$/, '');
  } catch {
    return '';
  }
}

function whenLabel(daysLeft: number): string {
  if (daysLeft <= 0) return 'hôm nay';
  if (daysLeft === 1) return 'ngày mai';
  return `còn ${daysLeft} ngày`;
}

function cleanName(name: unknown): string {
  return String(name ?? '').replace(/\s+/g, ' ').trim() || '(chưa có tên)';
}

/** Soạn tiêu đề + nội dung thư nhắc giỗ (văn bản thuần). */
function buildEmail(
  due: UpcomingAnniversary<MemberRow>[],
  today: Date,
  unreadable: number,
  link: string,
  mocs: readonly number[],
): { subject: string; text: string } {
  const lines = due.map((item) => {
    const doi = Number.isFinite(Number(item.member.doi)) ? ` (Đời ${item.member.doi})` : '';
    const lunarMonth = item.lunarText.split('/')[1];
    const moved = item.shiftedToMonthEnd
      ? ` (năm nay tháng ${lunarMonth} âm lịch thiếu, chỉ có 29 ngày, nên cúng vào ngày 29/${lunarMonth})`
      : '';
    return (
      `- ${cleanName(item.member.ho_ten)}${doi}: giỗ ngày ${item.lunarText} âm lịch${moved}, ` +
      `tức ${viWeekdayDate(item.solarDate)} dương lịch — ${whenLabel(item.daysLeft)}.`
    );
  });
  const first = due[0];
  const subject =
    due.length === 1
      ? `Nhắc giỗ: ${cleanName(first.member.ho_ten)} — ${whenLabel(first.daysLeft)} (${first.lunarText} âm lịch)`
      : `Nhắc giỗ dòng tộc: ${due.length} ngày giỗ sắp tới, gần nhất ${whenLabel(first.daysLeft)}`;
  const lunarToday = solarToLunar(today.getDate(), today.getMonth() + 1, today.getFullYear());
  const text = [
    'Kính gửi Admin (trưởng họ),',
    '',
    due.length === 1
      ? 'Gia phả Đại tộc Nguyễn Văn xin nhắc ngày giỗ sắp tới:'
      : `Gia phả Đại tộc Nguyễn Văn xin nhắc ${due.length} ngày giỗ sắp tới:`,
    '',
    ...lines,
    '',
    `Hôm nay là ${viWeekdayDate(today)} dương lịch, tức ngày ${lunarToday.day}/${lunarToday.month}${
      lunarToday.leap ? ' nhuận' : ''
    } âm lịch.`,
    ...(unreadable > 0
      ? [
          '',
          `Lưu ý: còn ${unreadable} người có ngày giỗ ghi chưa đúng dạng nên chưa được nhắc. ` +
            'Admin (trưởng họ) mở mục "Sức khỏe dữ liệu" → "Ngày giỗ" trong ứng dụng để sửa.',
        ]
      : []),
    ...(link ? ['', `Xem chi tiết trên web gia phả: ${link}`] : []),
    '',
    `Thư này do ứng dụng gia phả gửi tự động, mỗi ngày giỗ được nhắc ${describeMocs(mocs)}. ` +
      'Admin (trưởng họ) có thể đổi email nhận và số ngày nhắc lần đầu trong mục "Nhắc giỗ qua email" của ứng dụng.',
  ].join('\n');
  return { subject: subject.slice(0, 200), text };
}

export async function GET(request: Request): Promise<Response> {
  // 1. Khóa: không có CRON_SECRET thì không chạy; có thì phải khớp.
  const secret = cronSecret();
  if (!secret) {
    console.error('remind-gio: chưa đặt CRON_SECRET nên hàm nhắc giỗ đang khóa');
    return json(
      {
        error: 'chua-dat-cron-secret',
        message:
          'Thiếu biến môi trường CRON_SECRET trên máy chủ triển khai nên hàm nhắc giỗ đang khóa. ' +
          'Người cài đặt vào Vercel → Settings → Environment Variables, thêm CRON_SECRET ' +
          '(một chuỗi ngẫu nhiên, nên từ 16 ký tự trở lên) cho môi trường Production rồi triển khai lại. ' +
          'Cron của Vercel sẽ tự gửi kèm Authorization: Bearer <CRON_SECRET>.',
      },
      503,
    );
  }
  if (!hasCronBearer(request, secret)) {
    return unauthorized();
  }

  // 2. Cấu hình máy chủ.
  const supabaseUrl = (process.env.SUPABASE_URL || '').trim().replace(/\/+$/, '');
  const supabaseKey = (process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim();
  const resendKey = (process.env.RESEND_API_KEY || '').trim();
  if (!supabaseUrl || !supabaseKey) {
    console.error('remind-gio: thiếu SUPABASE_URL hoặc SUPABASE_SERVICE_ROLE_KEY');
    return json(
      {
        error: 'thieu-bien-supabase',
        message:
          'Thiếu biến môi trường SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY trên máy chủ triển khai (biến server, không tiền tố VITE_).',
      },
      500,
    );
  }
  if (!resendKey) {
    return json({ skipped: 'chua-cau-hinh-resend' });
  }

  const headers = {
    apikey: supabaseKey,
    Authorization: `Bearer ${supabaseKey}`,
  };

  // 3. Cài đặt nhắc giỗ (project cũ có thể chưa có 2 cột này → bỏ qua êm).
  let reminderEmail = '';
  let daysBefore = 7;
  try {
    const res = await fetch(
      `${supabaseUrl}/rest/v1/app_settings?id=eq.default&select=reminder_email,reminder_days_before`,
      { headers },
    );
    if (!res.ok) {
      const failure = await failureOf(res);
      if (isMissingColumn(failure)) return json({ skipped: 'chua-co-cot-nhac-gio' });
      console.error(`remind-gio: không đọc được app_settings (mã ${failure.status} ${failure.code})`);
      return json({ error: 'khong-doc-duoc-cai-dat', status: failure.status }, 502);
    }
    const rows = (await res.json()) as Array<{
      reminder_email?: string;
      reminder_days_before?: number;
    }>;
    reminderEmail = String(rows[0]?.reminder_email || '').trim();
    const d = Number(rows[0]?.reminder_days_before);
    if (Number.isFinite(d)) daysBefore = Math.min(30, Math.max(0, Math.round(d)));
  } catch (err: unknown) {
    console.error('remind-gio: không gọi được Supabase để đọc cài đặt', err);
    return json({ error: 'khong-doc-duoc-cai-dat' }, 502);
  }
  if (!reminderEmail) {
    return json({ skipped: 'chua-co-email-nhan' });
  }

  // 4. Người đã mất có ghi ngày giỗ âm (đọc theo trang, chỉ lấy cột cần
  // dùng). Người đang ghi "còn sống" mà lỡ có ngày giỗ thì không nhắc: phần
  // cảnh báo dữ liệu trong app sẽ nhắc Admin sửa lại.
  const membersResult = await fetchAllRows<MemberRow>(
    `${supabaseUrl}/rest/v1/members?select=id,ho_ten,doi,ngay_gio_am&ngay_gio_am=neq.&trang_thai=eq.da_mat&order=id.asc`,
    headers,
  );
  if ('failure' in membersResult) {
    console.error(
      `remind-gio: không đọc được members (mã ${membersResult.failure.status} ${membersResult.failure.code})`,
    );
    return json({ error: 'khong-doc-duoc-members', status: membersResult.failure.status }, 502);
  }
  const members = membersResult.rows;
  const unreadable = members.filter((m) => gioAmHint(m.ngay_gio_am) !== null).length;

  // 5. Ứng viên: giỗ còn từ 0 đến daysBefore ngày, tính từ hôm nay theo lịch
  // Việt Nam (Cron chạy 01:00 UTC = 08:00 giờ Việt Nam cùng ngày).
  const today = todayInVietnam(new Date(Date.now()));
  const mocs = reminderMocs(daysBefore);
  const candidates = upcomingAnniversaries(members, daysBefore, today);
  const counts = { daysBefore, mocs, members: members.length, unreadable, candidates: candidates.length };
  if (candidates.length === 0) {
    return json({ ok: true, sent: 0, ...counts });
  }
  /** Mốc đang tới hạn của từng ứng viên (luôn có vì 0 ≤ daysLeft ≤ daysBefore). */
  const mocOf = (item: UpcomingAnniversary<MemberRow>): number => mocForDaysLeft(item.daysLeft, mocs) ?? 0;

  // 6. Bỏ các mốc đã nhắc (theo nhật ký).
  const lastDay = new Date(today.getFullYear(), today.getMonth(), today.getDate() + daysBefore);
  const logQuery = (columns: string): string =>
    `${supabaseUrl}/rest/v1/${LOG_TABLE}?select=${columns}` +
    `&gio_date=gte.${isoDate(today)}&gio_date=lte.${isoDate(lastDay)}&order=member_id.asc,gio_date.asc`;
  let logResult = await fetchAllRows<LogRow>(logQuery('member_id,gio_date,moc'), headers);
  let logMode: 'theo-moc' | 'mot-lan' | 'khong-co' = 'theo-moc';
  if ('failure' in logResult && isMissingColumn(logResult.failure)) {
    // Bảng nhật ký bản cũ (khóa member_id, gio_date): mỗi lần giỗ chỉ nhắc một lần.
    logMode = 'mot-lan';
    logResult = await fetchAllRows<LogRow>(logQuery('member_id,gio_date'), headers);
  }
  let due: UpcomingAnniversary<MemberRow>[];
  if ('failure' in logResult) {
    if (!isMissingTable(logResult.failure)) {
      // Không biết đã nhắc những gì → không gửi để khỏi nhắc trùng; lần chạy sau sẽ nhắc bù.
      console.error(
        `remind-gio: không đọc được ${LOG_TABLE} (mã ${logResult.failure.status} ${logResult.failure.code})`,
      );
      return json({ error: 'khong-doc-duoc-nhat-ky', status: logResult.failure.status }, 502);
    }
    // Chưa có bảng nhật ký: chỉ gửi đúng ngày của các mốc, không nhắc bù được.
    logMode = 'khong-co';
    due = candidates.filter((item) => mocs.includes(item.daysLeft));
  } else if (logMode === 'mot-lan') {
    const sent = new Set(logResult.rows.map((row) => `${row.member_id}|${String(row.gio_date).slice(0, 10)}`));
    due = candidates.filter((item) => !sent.has(`${item.member.id}|${isoDate(item.solarDate)}`));
  } else {
    // Dòng ghi trước khi có cột moc (moc = -1) coi như đã nhắc mốc đầu.
    const sent = new Set(
      logResult.rows.map((row) => {
        const moc = Number(row.moc);
        return `${row.member_id}|${String(row.gio_date).slice(0, 10)}|${moc >= 0 ? moc : mocs[0]}`;
      }),
    );
    due = candidates.filter((item) => !sent.has(`${item.member.id}|${isoDate(item.solarDate)}|${mocOf(item)}`));
  }
  const mode =
    logMode === 'theo-moc'
      ? 'nhac-theo-moc'
      : logMode === 'mot-lan'
        ? 'nhac-bu-theo-nhat-ky'
        : 'dung-ngay-chua-co-bang-nhat-ky';
  const hasLog = logMode !== 'khong-co';
  const alreadySent = hasLog ? candidates.length - due.length : 0;
  if (due.length === 0) {
    return json({ ok: true, sent: 0, ...counts, alreadySent, mode });
  }

  // 7. Gửi 1 email cho tất cả lần giỗ tới mốc nhắc.
  const { subject, text } = buildEmail(due, today, unreadable, siteLink(), mocs);
  const from = process.env.REMINDER_FROM_EMAIL || 'Gia phả Đại tộc Nguyễn Văn <onboarding@resend.dev>';
  try {
    const sendRes = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${resendKey}`,
        'content-type': 'application/json',
      },
      body: JSON.stringify({ from, to: [reminderEmail], subject, text }),
    });
    if (!sendRes.ok) {
      // Chi tiết lỗi của Resend có thể chứa địa chỉ email → chỉ ghi vào log máy chủ.
      const detail = await sendRes.text().catch(() => '');
      console.error(`remind-gio: Resend từ chối (mã ${sendRes.status}): ${detail.slice(0, 300)}`);
      return json({ error: 'gui-email-that-bai', status: sendRes.status, ...counts, mode }, 502);
    }
  } catch (err: unknown) {
    console.error('remind-gio: không gọi được Resend', err);
    return json({ error: 'gui-email-that-bai', ...counts, mode }, 502);
  }

  // 8. Email đã được nhận → ghi nhật ký để các lần chạy sau không nhắc lại.
  let logged = 0;
  if (hasLog) {
    try {
      const byMoc = logMode === 'theo-moc';
      const logRes = await fetch(
        `${supabaseUrl}/rest/v1/${LOG_TABLE}?on_conflict=${byMoc ? 'member_id,gio_date,moc' : 'member_id,gio_date'}`,
        {
          method: 'POST',
          headers: {
            ...headers,
            'content-type': 'application/json',
            Prefer: 'resolution=ignore-duplicates,return=minimal',
          },
          body: JSON.stringify(
            due.map((item) => ({
              member_id: item.member.id,
              gio_date: isoDate(item.solarDate),
              ...(byMoc ? { moc: mocOf(item) } : {}),
            })),
          ),
        },
      );
      if (logRes.ok) {
        logged = due.length;
      } else {
        const failure = await failureOf(logRes);
        console.error(
          `remind-gio: đã gửi email nhưng không ghi được ${LOG_TABLE} (mã ${failure.status} ${failure.code}); lần chạy sau có thể nhắc lại`,
        );
      }
    } catch (err: unknown) {
      console.error(`remind-gio: đã gửi email nhưng không ghi được ${LOG_TABLE}; lần chạy sau có thể nhắc lại`, err);
    }
  }
  return json({ ok: true, sent: due.length, ...counts, alreadySent, logged, mode });
}
