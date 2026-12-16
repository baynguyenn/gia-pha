/**
 * Test hai hàm Cron máy chủ: api/remind-gio.ts (nhắc giỗ qua email) và
 * api/keep-alive.ts (giữ Supabase hoạt động). Không gọi mạng thật: fetch
 * được thay bằng Supabase REST + Resend giả lập trong bộ nhớ, đồng hồ
 * (Date.now) được đặt cố định.
 *
 * Chạy: node scripts/run-tests.mjs cron-nhac-gio
 */
import { GET as remindGio } from '../api/remind-gio';
import { GET as keepAlive } from '../api/keep-alive';
import { safeEqual } from '../api/_cron';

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

// ---------------------------------------------------------------------------
// Máy chủ giả lập
// ---------------------------------------------------------------------------
interface MemberRow {
  id: string;
  ho_ten: string;
  doi: number;
  ngay_gio_am: string;
  so_dien_thoai?: string;
  /** Bỏ trống = đã mất (đa số dữ liệu thử là người đã mất). */
  trang_thai?: 'da_mat' | 'con_song';
}
interface LogRow {
  member_id: string;
  gio_date: string;
}
interface Call {
  url: string;
  method: string;
  headers: Record<string, string>;
  body: string;
}
interface FakeState {
  settings: Record<string, unknown> | { fail: number; code?: string };
  members: MemberRow[];
  /** Bảng nhật ký; `{ fail }` = máy chủ trả lỗi khi đọc (404 = chưa có bảng). */
  log: LogRow[] | { fail: number; code?: string };
  /** Giới hạn số dòng mỗi lần gọi của máy chủ (Supabase mặc định 1.000). */
  maxRows: number;
  resendStatus: number;
  logInsertStatus: number;
  calls: Call[];
  emails: Array<{ from: string; to: string[]; subject: string; text: string }>;
}

const SERVICE_KEY = 'service-role-key-test';
const ANON_KEY = 'anon-key-test';
const SUPABASE = 'https://fake-project.supabase.co';
const REMINDER_EMAIL = 'truongho@example.com';

function newState(partial: Partial<FakeState> = {}): FakeState {
  return {
    settings: { reminder_email: REMINDER_EMAIL, reminder_days_before: 3 },
    members: [],
    log: [],
    maxRows: 1000,
    resendStatus: 200,
    logInsertStatus: 201,
    calls: [],
    emails: [],
    ...partial,
  };
}

let state = newState();

function reply(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
}

function page<T>(rows: T[], params: URLSearchParams): T[] {
  const offset = Number(params.get('offset') ?? 0);
  const limit = Math.min(Number(params.get('limit') ?? state.maxRows), state.maxRows);
  return rows.slice(offset, offset + limit);
}

globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
  const url = new URL(String(input));
  const method = (init?.method ?? 'GET').toUpperCase();
  const headers = Object.fromEntries(
    Object.entries((init?.headers ?? {}) as Record<string, string>).map(([k, v]) => [k.toLowerCase(), v]),
  );
  const body = typeof init?.body === 'string' ? init.body : '';
  state.calls.push({ url: url.toString(), method, headers, body });

  if (url.host === 'api.resend.com') {
    if (state.resendStatus >= 400) {
      // Lỗi thật của Resend có thể nhắc lại địa chỉ email → hàm không được chuyển tiếp ra ngoài.
      return reply({ message: `You can only send testing emails to ${REMINDER_EMAIL}` }, state.resendStatus);
    }
    state.emails.push(JSON.parse(body));
    return reply({ id: 'email-1' }, state.resendStatus);
  }
  if (url.origin !== SUPABASE) return reply({ message: 'unexpected host' }, 500);
  // RLS/thu hồi quyền: chỉ khóa service-role đọc được.
  if (headers.apikey !== SERVICE_KEY || headers.authorization !== `Bearer ${SERVICE_KEY}`) {
    return reply({ code: '42501', message: 'permission denied' }, 401);
  }
  const table = url.pathname.replace('/rest/v1/', '');
  if (table === 'app_settings') {
    if ('fail' in state.settings) {
      const f = state.settings as { fail: number; code?: string };
      return reply({ code: f.code ?? '', message: 'error' }, f.fail);
    }
    return reply([{ id: 'default', ...state.settings }]);
  }
  if (table === 'members') {
    const rows = state.members
      .filter((m) => (url.searchParams.get('ngay_gio_am') === 'neq.' ? m.ngay_gio_am !== '' : true))
      .filter((m) =>
        url.searchParams.get('trang_thai') === 'eq.da_mat' ? (m.trang_thai ?? 'da_mat') === 'da_mat' : true,
      )
      .sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
    const columns = (url.searchParams.get('select') ?? '').split(',');
    return reply(
      page(rows, url.searchParams).map((m) =>
        Object.fromEntries(columns.map((c) => [c, (m as unknown as Record<string, unknown>)[c]])),
      ),
    );
  }
  if (table === 'gio_reminder_log') {
    if (!Array.isArray(state.log)) {
      return reply({ code: state.log.code ?? '', message: 'error' }, state.log.fail);
    }
    if (method === 'POST') {
      if (state.logInsertStatus >= 400) return reply({ code: 'XX000', message: 'error' }, state.logInsertStatus);
      for (const row of JSON.parse(body) as LogRow[]) {
        if (!state.log.some((r) => r.member_id === row.member_id && r.gio_date === row.gio_date)) {
          state.log.push({ member_id: row.member_id, gio_date: row.gio_date });
        }
      }
      return new Response(null, { status: 201 });
    }
    const [gte, lte] = url.searchParams.getAll('gio_date').map((v) => v.replace(/^(gte|lte)\./, ''));
    const rows = state.log
      .filter((r) => r.gio_date >= gte && r.gio_date <= lte)
      .sort((a, b) => (a.member_id + a.gio_date < b.member_id + b.gio_date ? -1 : 1));
    return reply(page(rows, url.searchParams));
  }
  return reply({ code: 'PGRST205', message: 'not found' }, 404);
}) as typeof fetch;

const ENV_KEYS = [
  'CRON_SECRET',
  'SUPABASE_URL',
  'SUPABASE_SERVICE_ROLE_KEY',
  'VITE_SUPABASE_URL',
  'VITE_SUPABASE_ANON_KEY',
  'RESEND_API_KEY',
  'REMINDER_FROM_EMAIL',
  'SITE_URL',
  'VERCEL_PROJECT_PRODUCTION_URL',
];
function setEnv(env: Record<string, string>): void {
  for (const key of ENV_KEYS) delete process.env[key];
  Object.assign(process.env, env);
}
const FULL_ENV = {
  CRON_SECRET: 'bi-mat-cron-0123456789',
  SUPABASE_URL: `${SUPABASE}/`,
  SUPABASE_SERVICE_ROLE_KEY: SERVICE_KEY,
  RESEND_API_KEY: 're_test',
};
const cronRequest = (path: string, secret?: string): Request =>
  new Request(`https://gia-pha.example/api/${path}`, {
    headers: secret === undefined ? {} : { authorization: `Bearer ${secret}` },
  });

const realNow = Date.now;
function setClock(isoUtc: string): void {
  const fixed = new Date(isoUtc).getTime();
  Date.now = () => fixed;
}
// Hàm ghi console.error khi gặp lỗi (đúng ý đồ) → gom lại cho đỡ rối màn hình test.
const errorLog: string[] = [];
console.error = (...args: unknown[]) => {
  errorLog.push(args.map(String).join(' '));
};

async function run(
  handler: (request: Request) => Promise<Response>,
  request: Request,
): Promise<{ status: number; body: Record<string, unknown>; raw: string }> {
  const res = await handler(request);
  const raw = await res.text();
  return { status: res.status, body: JSON.parse(raw) as Record<string, unknown>, raw };
}

// Tháng 7 âm năm Bính Ngọ bắt đầu 13/8/2026 → 12/7 = 24/8, 14/7 = 26/8, 15/7 = 27/8, 16/7 = 28/8.
// Id bắt đầu bằng "Z" để nằm ở trang cuối khi xếp theo id (sau 2.400 người "A…").
function familyMembers(): MemberRow[] {
  const bulk: MemberRow[] = Array.from({ length: 2400 }, (_, i) => ({
    id: `A${String(i).padStart(5, '0')}`,
    ho_ten: `MẪU VĂN ĐÔNG ${i}`,
    doi: 5,
    ngay_gio_am: i % 3 === 0 ? '1/1' : i % 3 === 1 ? '2/2 ÂL' : '',
    so_dien_thoai: '0900000000',
  }));
  return [
    ...bulk,
    { id: 'Z1', ho_ten: 'MẪU VĂN RẰM', doi: 4, ngay_gio_am: '15/7', so_dien_thoai: '0911111111' },
    { id: 'Z2', ho_ten: 'MẪU THỊ BẢY', doi: 4, ngay_gio_am: 'rằm tháng 7' },
    { id: 'Z3', ho_ten: 'MẪU VĂN MƯỜI BỐN', doi: 5, ngay_gio_am: '14/7 âm lịch' },
    { id: 'Z4', ho_ten: 'MẪU VĂN HÔM NAY', doi: 3, ngay_gio_am: '12/7' },
    { id: 'Z5', ho_ten: 'MẪU VĂN ĐÃ QUA', doi: 3, ngay_gio_am: '11/7' },
    { id: 'Z6', ho_ten: 'MẪU VĂN CÒN XA', doi: 6, ngay_gio_am: '20/7' },
    { id: 'Z7', ho_ten: 'MẪU VĂN KHÓ ĐỌC', doi: 6, ngay_gio_am: 'tháng 7' },
    { id: 'Z8', ho_ten: 'MẪU VĂN MƯỜI SÁU', doi: 6, ngay_gio_am: '16/7' },
    // Ghi nhầm: còn sống mà có ngày giỗ đúng hạn nhắc → không được nhắc.
    { id: 'Z9', ho_ten: 'MẪU VĂN CÒN SỐNG', doi: 6, ngay_gio_am: '15/7', trang_thai: 'con_song' },
  ];
}
const MORNING_24 = '2026-08-24T01:00:00Z'; // 08:00 ngày 24/8/2026 giờ Việt Nam
const dueIds = (): string[] =>
  state.emails.flatMap((e) => familyMembers().filter((m) => e.text.includes(`- ${m.ho_ten} (`)).map((m) => m.id));

async function main(): Promise<void> {
  console.log('1) remind-gio: chưa đặt CRON_SECRET thì khóa, đặt rồi thì phải đúng Bearer');
  setClock(MORNING_24);
  state = newState({ members: familyMembers() });
  setEnv({ ...FULL_ENV, CRON_SECRET: '' });
  let r = await run(remindGio, cronRequest('remind-gio'));
  check(
    'không có CRON_SECRET → 503, lời nhắc tiếng Việt nêu tên biến cần đặt',
    r.status === 503 &&
      r.body.error === 'chua-dat-cron-secret' &&
      String(r.body.message).startsWith('Thiếu biến môi trường CRON_SECRET') &&
      String(r.body.message).includes('Environment Variables'),
    r.raw,
  );
  r = await run(remindGio, cronRequest('remind-gio', ''));
  check('không có CRON_SECRET: gửi "Bearer " rỗng cũng vẫn 503', r.status === 503, r.raw);
  setEnv({ ...FULL_ENV, CRON_SECRET: '   ' });
  check('CRON_SECRET toàn khoảng trắng coi như chưa đặt', (await run(remindGio, cronRequest('remind-gio', ''))).status === 503);
  setEnv(FULL_ENV);
  const denied = [
    await run(remindGio, cronRequest('remind-gio')),
    await run(remindGio, cronRequest('remind-gio', 'sai-bi-mat')),
    await run(remindGio, cronRequest('remind-gio', FULL_ENV.CRON_SECRET.toUpperCase())),
    await run(remindGio, cronRequest('remind-gio', `${FULL_ENV.CRON_SECRET}x`)),
    await run(remindGio, new Request('https://gia-pha.example/api/remind-gio', { headers: { authorization: FULL_ENV.CRON_SECRET } })),
  ];
  check('thiếu / sai / thừa ký tự / thiếu chữ Bearer → 401', denied.every((d) => d.status === 401 && d.body.error === 'unauthorized'), show(denied.map((d) => d.status)));
  check('bị từ chối thì không gọi Supabase hay Resend lần nào', state.calls.length === 0, `${state.calls.length} lần gọi`);
  check(
    'so sánh hằng thời gian: đúng → true; sai, khác độ dài, rỗng → false',
    safeEqual('Bearer abc', 'Bearer abc') && !safeEqual('Bearer abc', 'Bearer abd') && !safeEqual('a', 'ab') && !safeEqual('', 'a') && safeEqual('', ''),
  );

  console.log('2) remind-gio: thiếu cấu hình thì báo rõ, không gửi gì');
  setEnv({ ...FULL_ENV, RESEND_API_KEY: '' });
  r = await run(remindGio, cronRequest('remind-gio', FULL_ENV.CRON_SECRET));
  check('chưa có RESEND_API_KEY → 200 skipped', r.status === 200 && r.body.skipped === 'chua-cau-hinh-resend', r.raw);
  setEnv({ ...FULL_ENV, SUPABASE_SERVICE_ROLE_KEY: '' });
  r = await run(remindGio, cronRequest('remind-gio', FULL_ENV.CRON_SECRET));
  check(
    'thiếu SUPABASE_SERVICE_ROLE_KEY → 500, câu báo cùng kiểu "Thiếu biến môi trường …"',
    r.status === 500 && String(r.body.message).startsWith('Thiếu biến môi trường SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY'),
    r.raw,
  );
  setEnv(FULL_ENV);
  state = newState({ members: familyMembers(), settings: { reminder_email: '  ', reminder_days_before: 3 } });
  r = await run(remindGio, cronRequest('remind-gio', FULL_ENV.CRON_SECRET));
  check('chưa có email nhận → 200 skipped', r.status === 200 && r.body.skipped === 'chua-co-email-nhan', r.raw);
  state = newState({ settings: { fail: 400, code: '42703' } });
  r = await run(remindGio, cronRequest('remind-gio', FULL_ENV.CRON_SECRET));
  check('project cũ chưa có cột nhắc giỗ → 200 skipped', r.status === 200 && r.body.skipped === 'chua-co-cot-nhac-gio', r.raw);
  state = newState({ settings: { fail: 401, code: '42501' } });
  r = await run(remindGio, cronRequest('remind-gio', FULL_ENV.CRON_SECRET));
  check('Supabase từ chối đọc cài đặt (sai khóa…) → 502, không giả vờ "bỏ qua"', r.status === 502 && r.body.error === 'khong-doc-duoc-cai-dat', r.raw);

  console.log('3) remind-gio: lần chạy đầy đủ — đọc theo trang, 1 email, ghi nhật ký sau khi gửi');
  state = newState({ members: familyMembers() });
  r = await run(remindGio, cronRequest('remind-gio', FULL_ENV.CRON_SECRET));
  check(
    'trả về 200 với các số đếm: 4 lần giỗ trong thư, 1 ô ngày giỗ chưa đọc được',
    r.status === 200 &&
      show(r.body) ===
        show({
          ok: true,
          sent: 4,
          daysBefore: 3,
          members: 1608,
          unreadable: 1,
          candidates: 4,
          alreadySent: 0,
          logged: 4,
          mode: 'nhac-bu-theo-nhat-ky',
        }),
    r.raw,
  );
  check(
    'câu trả lời không chứa email người nhận, tên người hay số điện thoại',
    !r.raw.includes('@') && !r.raw.includes('MẪU') && !r.raw.includes('09'),
    r.raw,
  );
  const memberCalls = state.calls.filter((c) => c.url.includes('/rest/v1/members'));
  check(
    'members đọc theo trang 1.000 dòng, xếp theo id, tới khi hết (0, 1000, 1608)',
    show(memberCalls.map((c) => new URL(c.url).searchParams.get('offset'))) === show(['0', '1000', '1608']) &&
      memberCalls.every((c) => {
        const p = new URL(c.url).searchParams;
        return p.get('limit') === '1000' && p.get('order') === 'id.asc' && p.get('select') === 'id,ho_ten,doi,ngay_gio_am';
      }),
    show(memberCalls.map((c) => c.url.split('?')[1])),
  );
  check(
    'gửi đúng 1 email tới địa chỉ cài đặt, gồm cả người ở trang cuối, xếp gần trước xa sau',
    state.emails.length === 1 &&
      show(state.emails[0].to) === show([REMINDER_EMAIL]) &&
      show(dueIds().sort()) === show(['Z1', 'Z2', 'Z3', 'Z4']) &&
      state.emails[0].text.indexOf('MẪU VĂN HÔM NAY') < state.emails[0].text.indexOf('MẪU VĂN MƯỜI BỐN') &&
      state.emails[0].text.indexOf('MẪU VĂN MƯỜI BỐN') < state.emails[0].text.indexOf('MẪU VĂN RẰM'),
    show(dueIds()),
  );
  const mail = state.emails[0];
  check('tiêu đề thư', mail.subject === 'Nhắc giỗ dòng tộc: 4 ngày giỗ sắp tới, gần nhất hôm nay', mail.subject);
  check(
    'nội dung thư: từng dòng có ngày âm, thứ + ngày dương, số ngày còn lại',
    mail.text.includes('- MẪU VĂN RẰM (Đời 4): giỗ ngày 15/7 âm lịch, tức Thứ Năm, ngày 27/8/2026 dương lịch — còn 3 ngày.') &&
      mail.text.includes('- MẪU THỊ BẢY (Đời 4): giỗ ngày 15/7 âm lịch, tức Thứ Năm, ngày 27/8/2026 dương lịch — còn 3 ngày.') &&
      mail.text.includes('- MẪU VĂN MƯỜI BỐN (Đời 5): giỗ ngày 14/7 âm lịch, tức Thứ Tư, ngày 26/8/2026 dương lịch — còn 2 ngày.') &&
      mail.text.includes('- MẪU VĂN HÔM NAY (Đời 3): giỗ ngày 12/7 âm lịch, tức Thứ Hai, ngày 24/8/2026 dương lịch — hôm nay.'),
    mail.text,
  );
  check(
    'nội dung thư: lời chào, ngày hôm nay (dương + âm), lưu ý ô ngày giỗ chưa đọc được, chữ ký tự động',
    mail.text.startsWith('Kính gửi Admin (trưởng họ),\n\nGia phả dòng tộc xin nhắc 4 ngày giỗ sắp tới:\n\n- ') &&
      mail.text.includes('\nHôm nay là Thứ Hai, ngày 24/8/2026 dương lịch, tức ngày 12/7 âm lịch.\n') &&
      mail.text.includes('Lưu ý: còn 1 người có ngày giỗ ghi chưa đúng dạng nên chưa được nhắc. Admin (trưởng họ) mở mục') &&
      mail.text.trimEnd().endsWith('trong mục "Nhắc giỗ qua email" của ứng dụng.'),
    mail.text,
  );
  check(
    'không có SITE_URL lẫn VERCEL_PROJECT_PRODUCTION_URL → thư không có dòng đường dẫn trống',
    !mail.text.includes('web gia phả') && !/[ \t]$/m.test(mail.text),
    mail.text,
  );
  const resendIdx = state.calls.findIndex((c) => c.url.includes('api.resend.com'));
  const insertIdx = state.calls.findIndex((c) => c.method === 'POST' && c.url.includes('gio_reminder_log'));
  check(
    'nhật ký chỉ ghi SAU khi Resend nhận thư; đủ 4 dòng (member_id, gio_date dương lịch)',
    resendIdx > 0 &&
      insertIdx > resendIdx &&
      show([...(state.log as LogRow[])].sort((a, b) => (a.member_id < b.member_id ? -1 : 1))) ===
        show([
          { member_id: 'Z1', gio_date: '2026-08-27' },
          { member_id: 'Z2', gio_date: '2026-08-27' },
          { member_id: 'Z3', gio_date: '2026-08-26' },
          { member_id: 'Z4', gio_date: '2026-08-24' },
        ]),
    show(state.log),
  );
  const insertCall = state.calls[insertIdx];
  check(
    'ghi nhật ký kiểu "trùng thì bỏ qua" theo khóa (member_id, gio_date)',
    new URL(insertCall.url).searchParams.get('on_conflict') === 'member_id,gio_date' &&
      insertCall.headers.prefer.includes('resolution=ignore-duplicates'),
    show(insertCall.headers),
  );
  check(
    'mọi lần gọi Supabase đều dùng khóa service-role; Resend dùng RESEND_API_KEY',
    state.calls.filter((c) => c.url.startsWith(SUPABASE)).every((c) => c.headers.apikey === SERVICE_KEY) &&
      state.calls[resendIdx].headers.authorization === 'Bearer re_test',
  );

  console.log('4) remind-gio: không nhắc trùng, nhắc bù khi Cron lỡ ngày');
  state.calls = [];
  state.emails = [];
  r = await run(remindGio, cronRequest('remind-gio', FULL_ENV.CRON_SECRET));
  check(
    'chạy lại cùng ngày: không gửi thêm thư nào (4 lần giỗ đã có trong nhật ký)',
    r.status === 200 && r.body.sent === 0 && r.body.alreadySent === 4 && state.emails.length === 0 && !state.calls.some((c) => c.method === 'POST'),
    r.raw,
  );
  setClock('2026-08-25T01:00:00Z');
  r = await run(remindGio, cronRequest('remind-gio', FULL_ENV.CRON_SECRET));
  check(
    'hôm sau: chỉ nhắc lần giỗ mới vào tầm (16/7 âm, còn 3 ngày); tiêu đề dạng một người',
    r.body.sent === 1 &&
      r.body.alreadySent === 3 &&
      show(dueIds()) === show(['Z8']) &&
      state.emails[0].subject === 'Nhắc giỗ: MẪU VĂN MƯỜI SÁU — còn 3 ngày (16/7 âm lịch)' &&
      state.emails[0].text.includes('Gia phả dòng tộc xin nhắc ngày giỗ sắp tới:'),
    `${r.raw} ${state.emails[0]?.subject}`,
  );
  // Cron lỡ hai ngày 24 và 25/8, tới 26/8 mới chạy: cách cũ (chỉ gửi khi còn đúng 3 ngày) mất hẳn
  // lời nhắc của Z1, Z2, Z3; nay phải nhắc bù tất cả trong một thư.
  setClock('2026-08-26T01:00:00Z');
  state = newState({ members: familyMembers() });
  r = await run(remindGio, cronRequest('remind-gio', FULL_ENV.CRON_SECRET));
  check(
    'Cron lỡ 2 ngày: nhắc bù giỗ còn 0, 1, 2 ngày trong cùng một thư',
    r.body.sent === 4 &&
      state.emails.length === 1 &&
      show(dueIds().sort()) === show(['Z1', 'Z2', 'Z3', 'Z8']) &&
      state.emails[0].text.includes('MẪU VĂN MƯỜI BỐN (Đời 5): giỗ ngày 14/7 âm lịch, tức Thứ Tư, ngày 26/8/2026 dương lịch — hôm nay.') &&
      state.emails[0].text.includes('MẪU VĂN RẰM (Đời 4): giỗ ngày 15/7 âm lịch, tức Thứ Năm, ngày 27/8/2026 dương lịch — ngày mai.') &&
      state.emails[0].text.includes('— còn 2 ngày.'),
    `${r.raw} ${show(dueIds())}`,
  );

  console.log('5) remind-gio: lỗi giữa chừng');
  setClock(MORNING_24);
  state = newState({ members: familyMembers(), resendStatus: 403 });
  r = await run(remindGio, cronRequest('remind-gio', FULL_ENV.CRON_SECRET));
  check(
    'Resend từ chối → 502, KHÔNG ghi nhật ký (hôm sau còn nhắc lại được)',
    r.status === 502 && r.body.error === 'gui-email-that-bai' && r.body.status === 403 && (state.log as LogRow[]).length === 0 && !state.calls.some((c) => c.method === 'POST' && c.url.includes('gio_reminder_log')),
    r.raw,
  );
  check('lỗi Resend có nhắc địa chỉ email nhưng câu trả lời của hàm thì không', !r.raw.includes('@'), r.raw);
  state = newState({ members: familyMembers(), logInsertStatus: 500 });
  r = await run(remindGio, cronRequest('remind-gio', FULL_ENV.CRON_SECRET));
  check('thư đã gửi nhưng ghi nhật ký lỗi → vẫn 200, báo logged = 0', r.status === 200 && r.body.sent === 4 && r.body.logged === 0, r.raw);
  state = newState({ members: familyMembers(), log: { fail: 500, code: 'XX000' } });
  r = await run(remindGio, cronRequest('remind-gio', FULL_ENV.CRON_SECRET));
  check(
    'không đọc được nhật ký (lỗi máy chủ) → 502 và không gửi thư (tránh nhắc trùng)',
    r.status === 502 && r.body.error === 'khong-doc-duoc-nhat-ky' && state.emails.length === 0,
    r.raw,
  );

  console.log('6) remind-gio: chưa có bảng gio_reminder_log → cách cũ, chỉ nhắc đúng ngày');
  for (const missing of [
    { fail: 404, code: 'PGRST205' },
    { fail: 404, code: '' },
    { fail: 400, code: '42P01' },
  ]) {
    state = newState({ members: familyMembers(), log: missing });
    r = await run(remindGio, cronRequest('remind-gio', FULL_ENV.CRON_SECRET));
    check(
      `bảng chưa có (HTTP ${missing.fail} ${missing.code || 'không mã'}): chỉ nhắc giỗ còn đúng 3 ngày, không ghi nhật ký`,
      r.status === 200 &&
        r.body.sent === 2 &&
        r.body.mode === 'dung-ngay-chua-co-bang-nhat-ky' &&
        r.body.logged === 0 &&
        show(dueIds().sort()) === show(['Z1', 'Z2']) &&
        !state.calls.some((c) => c.method === 'POST' && c.url.includes('gio_reminder_log')),
      `${r.raw} ${show(dueIds())}`,
    );
  }

  console.log('7) remind-gio: giới hạn dòng thấp hơn, giờ Việt Nam, tháng thiếu, đường dẫn web');
  state = newState({ members: familyMembers(), maxRows: 400 });
  r = await run(remindGio, cronRequest('remind-gio', FULL_ENV.CRON_SECRET));
  check(
    'máy chủ chỉ trả 400 dòng mỗi lần: vẫn đọc đủ 1.608 người và nhắc đủ 4 lần giỗ',
    r.body.members === 1608 && r.body.sent === 4 && show(dueIds().sort()) === show(['Z1', 'Z2', 'Z3', 'Z4']),
    r.raw,
  );
  // 17:30 UTC ngày 26/8 = 00:30 ngày 27/8 ở Việt Nam. Tính theo ngày UTC sẽ nhắc nhầm giỗ 14/7 (26/8).
  setClock('2026-08-26T17:30:00Z');
  state = newState({ members: familyMembers(), settings: { reminder_email: REMINDER_EMAIL, reminder_days_before: 0 } });
  r = await run(remindGio, cronRequest('remind-gio', FULL_ENV.CRON_SECRET));
  check(
    '"hôm nay" theo lịch Việt Nam: 17:30 UTC 26/8 đã là 27/8 → nhắc giỗ rằm tháng 7, ghi "hôm nay"',
    r.body.sent === 2 &&
      show(dueIds().sort()) === show(['Z1', 'Z2']) &&
      state.emails[0].text.includes('— hôm nay.') &&
      state.emails[0].text.includes('Hôm nay là Thứ Năm, ngày 27/8/2026 dương lịch, tức ngày 15/7 âm lịch.'),
    `${r.raw} ${show(dueIds())}`,
  );
  // Tháng Chạp năm Giáp Thìn chỉ có 29 ngày: giỗ 30 tháng Chạp cúng 28/1/2025.
  setClock('2025-01-25T01:00:00Z');
  setEnv({ ...FULL_ENV, SITE_URL: 'https://giapha.example.com/' });
  state = newState({ members: [{ id: 'C1', ho_ten: 'MẪU THỊ CHẠP', doi: 2, ngay_gio_am: '30 tháng Chạp' }] });
  r = await run(remindGio, cronRequest('remind-gio', FULL_ENV.CRON_SECRET));
  check(
    'giỗ 30 tháng Chạp năm tháng thiếu: nhắc cho ngày 29, thư nói rõ lý do',
    r.body.sent === 1 &&
      state.emails[0].text.includes(
        '- MẪU THỊ CHẠP (Đời 2): giỗ ngày 30/12 âm lịch (năm nay tháng 12 âm lịch thiếu, chỉ có 29 ngày, nên cúng vào ngày 29/12), tức Thứ Ba, ngày 28/1/2025 dương lịch — còn 3 ngày.',
      ) &&
      show(state.log) === show([{ member_id: 'C1', gio_date: '2025-01-28' }]),
    `${r.raw}\n${state.emails[0]?.text}`,
  );
  check(
    'SITE_URL có sẵn → dòng đường dẫn đầy đủ, bỏ dấu "/" cuối',
    state.emails[0].text.includes('\nXem chi tiết trên web gia phả: https://giapha.example.com\n'),
    state.emails[0].text,
  );
  setEnv({ ...FULL_ENV, VERCEL_PROJECT_PRODUCTION_URL: 'gia-pha-mau.vercel.app' });
  state = newState({ members: [{ id: 'C1', ho_ten: 'MẪU THỊ CHẠP', doi: 2, ngay_gio_am: '30 tháng Chạp' }] });
  await run(remindGio, cronRequest('remind-gio', FULL_ENV.CRON_SECRET));
  check(
    'chỉ có VERCEL_PROJECT_PRODUCTION_URL → tự thêm https://',
    state.emails[0].text.includes('\nXem chi tiết trên web gia phả: https://gia-pha-mau.vercel.app\n'),
    state.emails[0].text,
  );
  setEnv({ ...FULL_ENV, SITE_URL: 'https://uu-tien.example.com', VERCEL_PROJECT_PRODUCTION_URL: 'gia-pha-mau.vercel.app' });
  state = newState({ members: [{ id: 'C1', ho_ten: 'MẪU THỊ CHẠP', doi: 2, ngay_gio_am: '30 tháng Chạp' }] });
  await run(remindGio, cronRequest('remind-gio', FULL_ENV.CRON_SECRET));
  check('có cả hai thì ưu tiên SITE_URL', state.emails[0].text.includes('web gia phả: https://uu-tien.example.com\n'), state.emails[0].text);

  console.log('8) keep-alive: cần khóa service-role, CRON_SECRET tùy chọn');
  setClock(MORNING_24);
  state = newState();
  setEnv({ SUPABASE_URL: SUPABASE, SUPABASE_SERVICE_ROLE_KEY: SERVICE_KEY });
  r = await run(keepAlive, cronRequest('keep-alive'));
  check(
    'chưa đặt CRON_SECRET: vẫn mở, truy vấn rẻ select=id&limit=1 bằng khóa service-role → 200',
    r.status === 200 &&
      r.body.ok === true &&
      state.calls.length === 1 &&
      state.calls[0].url === `${SUPABASE}/rest/v1/app_settings?select=id&limit=1` &&
      state.calls[0].headers.apikey === SERVICE_KEY,
    `${r.raw} ${show(state.calls.map((c) => c.url))}`,
  );
  check('câu trả lời không mang dữ liệu gia phả (chỉ ok, status, at)', show(Object.keys(r.body).sort()) === show(['at', 'ok', 'status']), r.raw);
  state = newState();
  setEnv({ VITE_SUPABASE_URL: SUPABASE, VITE_SUPABASE_ANON_KEY: ANON_KEY });
  r = await run(keepAlive, cronRequest('keep-alive'));
  check(
    'chỉ có khóa anon → 500 nói rõ cần SUPABASE_SERVICE_ROLE_KEY, không gọi Supabase, không báo thành công giả',
    r.status === 500 &&
      r.body.ok === false &&
      r.body.error === 'thieu-service-role-key' &&
      String(r.body.message).includes('SUPABASE_SERVICE_ROLE_KEY') &&
      String(r.body.message).includes('VITE_SUPABASE_ANON_KEY') &&
      state.calls.length === 0,
    r.raw,
  );
  setEnv({ SUPABASE_SERVICE_ROLE_KEY: SERVICE_KEY });
  r = await run(keepAlive, cronRequest('keep-alive'));
  check('thiếu SUPABASE_URL → 500', r.status === 500 && r.body.error === 'thieu-supabase-url', r.raw);
  setEnv({ VITE_SUPABASE_URL: SUPABASE, SUPABASE_SERVICE_ROLE_KEY: SERVICE_KEY, CRON_SECRET: FULL_ENV.CRON_SECRET });
  state = newState();
  const kaDenied = [await run(keepAlive, cronRequest('keep-alive')), await run(keepAlive, cronRequest('keep-alive', 'sai'))];
  check('đã đặt CRON_SECRET: thiếu hoặc sai Bearer → 401, không gọi Supabase', kaDenied.every((d) => d.status === 401) && state.calls.length === 0);
  r = await run(keepAlive, cronRequest('keep-alive', FULL_ENV.CRON_SECRET));
  check('đã đặt CRON_SECRET: đúng Bearer → 200 (URL lấy từ VITE_SUPABASE_URL cũng được)', r.status === 200 && r.body.ok === true, r.raw);
  setEnv({ SUPABASE_URL: SUPABASE, SUPABASE_SERVICE_ROLE_KEY: 'khoa-sai' });
  r = await run(keepAlive, cronRequest('keep-alive'));
  check('Supabase từ chối (khóa sai) → 502, ok = false', r.status === 502 && r.body.ok === false && r.body.status === 401, r.raw);

  Date.now = realNow;
  console.log(`\n(đã gom ${errorLog.length} dòng console.error do các ca lỗi cố ý)`);
  console.log(`Kết quả: ${passed} đạt, ${failed} hỏng`);
  if (failed > 0) process.exit(1);
}

main().catch((err) => {
  console.log('FAIL test dừng giữa chừng', err);
  process.exit(1);
});
