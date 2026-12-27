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
// - Trưởng chi tự bật "nhận email nhắc giỗ của chi mình" (accounts.nhan_nhac_gio):
//   mỗi người nhận một email riêng chỉ gồm các ngày giỗ trong chi của họ
//   (cùng mốc nhắc), chống gửi trùng bằng bảng gio_reminder_log_chi
//   (user_id, member_id, gio_date, moc). Phần Admin không đổi; thiếu cột/bảng
//   của tính năng này thì coi như chưa có người nhận.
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

import { createHash } from 'node:crypto';
import { branchMemberIds, type BranchLink } from './_branch.js';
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

interface BranchRecipient {
  user_id: string;
  email: string;
  ho_ten: string;
  branch_roots: string[];
}

interface ChiLogRow {
  user_id: string;
  member_id: string;
  gio_date: string;
  moc: number;
}

interface ChiResult {
  recipients: number;
  sent: number;
  failed: number;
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
const CHI_LOG_TABLE = 'gio_reminder_log_chi';
/** Trần an toàn số trưởng chi nhận mỗi lần chạy (mỗi người một email). */
const MAX_CHI_RECIPIENTS = 200;
const EMAIL_RE = /^[^\s@<>,;]+@[^\s@<>,;]+\.[^\s@<>,;]+$/;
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
  /** Mặc định là thư của Admin; thư trưởng chi đổi lời chào và dòng cuối. */
  variant: { greeting: string; footer: string } = {
    greeting: 'Kính gửi Admin (trưởng họ),',
    footer: 'Admin (trưởng họ) có thể đổi email nhận và số ngày nhắc lần đầu trong mục "Nhắc giỗ qua email" của ứng dụng.',
  },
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
    variant.greeting,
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
    `Thư này do ứng dụng gia phả gửi tự động, mỗi ngày giỗ được nhắc ${describeMocs(mocs)}. ` + variant.footer,
  ].join('\n');
  return { subject: subject.slice(0, 200), text };
}

/**
 * Trưởng chi đã bật nhận email nhắc giỗ của chi mình (accounts.nhan_nhac_gio).
 * Thiếu cột hoặc thiếu bảng (chưa chạy lại schema.sql) = chưa có người nhận;
 * lỗi khác chỉ ghi log máy chủ, không làm hỏng phần Admin.
 */
async function loadBranchRecipients(
  supabaseUrl: string,
  headers: Record<string, string>,
): Promise<BranchRecipient[]> {
  const result = await fetchAllRows<Partial<BranchRecipient>>(
    `${supabaseUrl}/rest/v1/accounts?select=user_id,email,ho_ten,branch_roots` +
      '&role=eq.truong_chi&status=eq.hoat_dong&nhan_nhac_gio=is.true&ten_dang_nhap=eq.&order=user_id.asc',
    headers,
  );
  if ('failure' in result) {
    if (!isMissingColumn(result.failure) && !isMissingTable(result.failure)) {
      console.error(
        `remind-gio: không đọc được danh sách trưởng chi nhận thư (mã ${result.failure.status} ${result.failure.code})`,
      );
    }
    return [];
  }
  const out: BranchRecipient[] = [];
  for (const row of result.rows) {
    const email = String(row.email ?? '').trim();
    const roots = Array.isArray(row.branch_roots)
      ? row.branch_roots.filter((x): x is string => typeof x === 'string' && x !== '')
      : [];
    if (!row.user_id || !EMAIL_RE.test(email) || roots.length === 0) continue;
    out.push({ user_id: row.user_id, email, ho_ten: String(row.ho_ten ?? ''), branch_roots: roots });
    if (out.length >= MAX_CHI_RECIPIENTS) break;
  }
  return out;
}

/**
 * Resend nhận khoảng 2 thư mỗi giây: nghỉ giữa các thư gửi trưởng chi (thư
 * Admin vừa gửi ngay trước cũng tính). REMIND_GIO_GAP_MS chỉ để test đặt 0.
 */
function resendGapMs(): number {
  const v = Number(process.env.REMIND_GIO_GAP_MS);
  return Number.isFinite(v) && v >= 0 ? v : 600;
}
const sleep = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Khóa chống gửi trùng cho Resend (Resend nhớ khóa 24 giờ): cùng người nhận,
 * cùng ngày (giờ Việt Nam), cùng các mốc giỗ thì cùng khóa. Hai lần chạy
 * chồng nhau (Cron đôi khi gọi hai lần) hay lần chạy bị ngắt giữa lúc gửi và
 * lúc ghi nhật ký vì thế không làm người nhận có hai thư giống nhau.
 */
function idempotencyKey(to: string, today: Date, keys: string[]): string {
  const raw = [to.toLowerCase(), isoDate(today), ...[...keys].sort()].join('\n');
  return `nhac-gio-${createHash('sha256').update(raw).digest('hex')}`;
}

/**
 * Resend trả 409 khi cùng khóa đang được một lần chạy khác gửi, hoặc đã gửi
 * với nội dung khác: coi như thư đã (hoặc đang) đi, không báo lỗi, không ghi
 * nhật ký ở lần chạy này.
 */
const isDuplicateSend = (res: Response): boolean => res.status === 409;

/** Gửi một thư qua Resend; bị từ chối vì gửi quá nhanh (429) thì chờ rồi thử lại một lần. */
async function postResend(
  resendKey: string,
  payload: Record<string, unknown>,
  dedupeKey?: string,
): Promise<Response> {
  const send = (): Promise<Response> =>
    fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${resendKey}`,
        'content-type': 'application/json',
        ...(dedupeKey ? { 'Idempotency-Key': dedupeKey } : {}),
      },
      body: JSON.stringify(payload),
    });
  const first = await send();
  if (first.status !== 429) return first;
  await sleep(resendGapMs() * 2);
  return send();
}

interface ChiSendContext {
  recipients: BranchRecipient[];
  members: MemberRow[];
  candidates: UpcomingAnniversary<MemberRow>[];
  mocs: number[];
  mocOf: (item: UpcomingAnniversary<MemberRow>) => number;
  daysBefore: number;
  today: Date;
  lastDay: Date;
  link: string;
  supabaseUrl: string;
  headers: Record<string, string>;
  resendKey: string;
}

/** Gửi cho mỗi trưởng chi một email các ngày giỗ trong chi của họ; một người lỗi không chặn người khác. */
async function sendToBranchRecipients(ctx: ChiSendContext): Promise<ChiResult> {
  const { recipients, candidates, mocs, mocOf, today, lastDay, supabaseUrl, headers } = ctx;
  const result: ChiResult = { recipients: recipients.length, sent: 0, failed: 0 };
  if (candidates.length === 0) return result;

  // Quan hệ cả cây để tính chi (chỉ đọc khi có người nhận).
  const linksResult = await fetchAllRows<BranchLink>(
    `${supabaseUrl}/rest/v1/members?select=id,id_bo,id_chong,id_me&order=id.asc`,
    headers,
  );
  if ('failure' in linksResult) {
    console.error(
      `remind-gio: không đọc được quan hệ gia đình để tính chi (mã ${linksResult.failure.status} ${linksResult.failure.code})`,
    );
    result.failed = recipients.length;
    return result;
  }
  const links = linksResult.rows;

  // Nhật ký đã gửi cho trưởng chi.
  const logResult = await fetchAllRows<ChiLogRow>(
    `${supabaseUrl}/rest/v1/${CHI_LOG_TABLE}?select=user_id,member_id,gio_date,moc` +
      `&gio_date=gte.${isoDate(today)}&gio_date=lte.${isoDate(lastDay)}` +
      '&order=user_id.asc,member_id.asc,gio_date.asc,moc.asc',
    headers,
  );
  let hasLog = true;
  const sentKeys = new Set<string>();
  if ('failure' in logResult) {
    if (!isMissingTable(logResult.failure)) {
      console.error(
        `remind-gio: không đọc được ${CHI_LOG_TABLE} (mã ${logResult.failure.status} ${logResult.failure.code})`,
      );
      result.failed = recipients.length;
      return result;
    }
    // Chưa có bảng nhật ký: chỉ gửi đúng ngày của các mốc, không nhắc bù được.
    hasLog = false;
  } else {
    for (const row of logResult.rows) {
      sentKeys.add(`${row.user_id}|${row.member_id}|${String(row.gio_date).slice(0, 10)}|${Number(row.moc)}`);
    }
  }

  const from = process.env.REMINDER_FROM_EMAIL || 'Gia phả Đại tộc Nguyễn Văn <onboarding@resend.dev>';
  for (const person of recipients) {
    try {
      const ids = branchMemberIds(links, person.branch_roots);
      let due = candidates.filter((item) => ids.has(item.member.id));
      due = hasLog
        ? due.filter(
            (item) =>
              !sentKeys.has(`${person.user_id}|${item.member.id}|${isoDate(item.solarDate)}|${mocOf(item)}`),
          )
        : due.filter((item) => mocs.includes(item.daysLeft));
      if (due.length === 0) continue;

      const name = person.ho_ten.replace(/\s+/g, ' ').trim();
      const { subject, text } = buildEmail(due, today, 0, ctx.link, mocs, {
        greeting: name ? `Kính gửi trưởng chi ${name},` : 'Kính gửi trưởng chi,',
        footer: 'Bạn nhận thư này vì đã bật nhắc giỗ của chi mình; có thể tắt trong mục Tài khoản của ứng dụng.',
      });
      await sleep(resendGapMs());
      const sendRes = await postResend(
        ctx.resendKey,
        { from, to: [person.email], subject, text },
        idempotencyKey(
          person.email,
          today,
          due.map((item) => `${item.member.id}|${isoDate(item.solarDate)}|${mocOf(item)}`),
        ),
      );
      if (isDuplicateSend(sendRes)) {
        console.warn('remind-gio: thư trưởng chi này đã do một lần chạy khác gửi, bỏ qua');
        continue;
      }
      if (!sendRes.ok) {
        // Chi tiết lỗi của Resend có thể chứa địa chỉ email → chỉ ghi vào log máy chủ.
        const detail = await sendRes.text().catch(() => '');
        console.error(`remind-gio: Resend từ chối thư trưởng chi (mã ${sendRes.status}): ${detail.slice(0, 300)}`);
        result.failed += 1;
        continue;
      }
      result.sent += 1;

      // Thư đã được nhận → ghi nhật ký để lần chạy sau không nhắc lại.
      if (hasLog) {
        try {
          const logRes = await fetch(
            `${supabaseUrl}/rest/v1/${CHI_LOG_TABLE}?on_conflict=user_id,member_id,gio_date,moc`,
            {
              method: 'POST',
              headers: {
                ...headers,
                'content-type': 'application/json',
                Prefer: 'resolution=ignore-duplicates,return=minimal',
              },
              body: JSON.stringify(
                due.map((item) => ({
                  user_id: person.user_id,
                  member_id: item.member.id,
                  gio_date: isoDate(item.solarDate),
                  moc: mocOf(item),
                })),
              ),
            },
          );
          if (!logRes.ok) {
            const failure = await failureOf(logRes);
            console.error(
              `remind-gio: đã gửi thư trưởng chi nhưng không ghi được ${CHI_LOG_TABLE} (mã ${failure.status} ${failure.code}); lần chạy sau có thể nhắc lại`,
            );
          }
        } catch (err: unknown) {
          console.error(`remind-gio: đã gửi thư trưởng chi nhưng không ghi được ${CHI_LOG_TABLE}`, err);
        }
      }
    } catch (err: unknown) {
      console.error('remind-gio: gửi thư cho một trưởng chi bị lỗi', err);
      result.failed += 1;
    }
  }
  return result;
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
  const supabaseUrl = (process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || '').trim().replace(/\/+$/, '');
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
  // Trưởng chi đã bật nhận email nhắc giỗ của chi mình. Email Admin trống mà
  // có người nhận này thì vẫn chạy tiếp; không ai nhận cả thì bỏ qua.
  const recipients = await loadBranchRecipients(supabaseUrl, headers);
  if (!reminderEmail && recipients.length === 0) {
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
  const withChi = (body: Record<string, unknown>, chi: ChiResult | null): Record<string, unknown> =>
    chi ? { ...body, chi } : body;
  if (candidates.length === 0) {
    return json(
      withChi({ ok: true, sent: 0, ...counts }, recipients.length > 0 ? { recipients: recipients.length, sent: 0, failed: 0 } : null),
    );
  }
  /** Mốc đang tới hạn của từng ứng viên (luôn có vì 0 ≤ daysLeft ≤ daysBefore). */
  const mocOf = (item: UpcomingAnniversary<MemberRow>): number => mocForDaysLeft(item.daysLeft, mocs) ?? 0;

  const lastDay = new Date(today.getFullYear(), today.getMonth(), today.getDate() + daysBefore);
  // Phần Admin (bước 6-8) và phần trưởng chi (bước 9) độc lập: một bên lỗi
  // không chặn bên kia.
  const adminPart = async (): Promise<Response> => {
    // 6. Bỏ các mốc đã nhắc (theo nhật ký).
    const logQuery = (columns: string): string =>
      `${supabaseUrl}/rest/v1/${LOG_TABLE}?select=${columns}` +
      `&gio_date=gte.${isoDate(today)}&gio_date=lte.${isoDate(lastDay)}` +
      // Sắp theo khóa đầy đủ để đọc từng trang không bỏ sót dòng (khóa có cả moc).
      `&order=member_id.asc,gio_date.asc${columns.includes('moc') ? ',moc.asc' : ''}`;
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
      const sendRes = await postResend(
        resendKey,
        { from, to: [reminderEmail], subject, text },
        idempotencyKey(
          reminderEmail,
          today,
          due.map((item) => `${item.member.id}|${isoDate(item.solarDate)}|${mocOf(item)}`),
        ),
      );
      if (isDuplicateSend(sendRes)) {
        console.warn('remind-gio: thư Admin hôm nay đã do một lần chạy khác gửi, bỏ qua');
        return json({ ok: true, sent: 0, ...counts, alreadySent: candidates.length, mode, duplicate: true });
      }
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
  };

  let adminRes: Response | null = null;
  if (reminderEmail) adminRes = await adminPart();
  let chi: ChiResult | null = null;
  if (recipients.length > 0) {
    chi = await sendToBranchRecipients({
      recipients,
      members,
      candidates,
      mocs,
      mocOf,
      daysBefore,
      today,
      lastDay,
      link: siteLink(),
      supabaseUrl,
      headers,
      resendKey,
    });
  }
  if (adminRes) {
    if (!chi) return adminRes;
    const body = (await adminRes.json()) as Record<string, unknown>;
    return json(withChi(body, chi), adminRes.status);
  }
  return json(withChi({ ok: true, sent: 0, ...counts }, chi));
}
