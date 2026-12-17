// Giữ Supabase không bị tạm dừng (lệnh 021).
//
// Supabase gói Free tự tạm dừng project sau khoảng 7 ngày không có truy cập.
// Endpoint này được Cron máy chủ triển khai gọi mỗi ngày (xem vercel.json),
// chỉ đọc 1 dòng nhỏ trong bảng app_settings để database có hoạt động.
// Chạy độc lập với nhắc giỗ: không cần RESEND_API_KEY, không gửi email,
// không trả về dữ liệu nào của gia phả.
//
// Biến môi trường (Production):
//   SUPABASE_URL (hoặc VITE_SUPABASE_URL) + SUPABASE_SERVICE_ROLE_KEY
//       BẮT BUỘC có SUPABASE_SERVICE_ROLE_KEY (biến server, không tiền tố
//       VITE_). Không dùng được VITE_SUPABASE_ANON_KEY: schema đã thu hồi mọi
//       quyền của vai trò anon nên truy vấn bằng khóa anon bị từ chối, coi như
//       không có hoạt động nào và project vẫn có thể bị tạm dừng.
//   CRON_SECRET   (tùy chọn) Đã đặt thì bắt buộc có Authorization: Bearer
//       <CRON_SECRET> (Cron của Vercel tự gửi kèm). Chưa đặt thì endpoint này
//       vẫn mở để việc giữ Supabase hoạt động không bị dừng — khác với
//       api/remind-gio.ts (chưa đặt CRON_SECRET là khóa hẳn).

import { cronSecret, hasCronBearer, json, unauthorized } from './_cron.js';

export async function GET(request: Request): Promise<Response> {
  const secret = cronSecret();
  if (secret && !hasCronBearer(request, secret)) {
    return unauthorized();
  }

  const supabaseUrl = (process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || '')
    .trim()
    .replace(/\/+$/, '');
  const serviceKey = (process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim();
  if (!supabaseUrl) {
    console.error('keep-alive: thiếu SUPABASE_URL (hoặc VITE_SUPABASE_URL)');
    return json(
      {
        ok: false,
        error: 'thieu-supabase-url',
        message: 'Thiếu biến môi trường SUPABASE_URL trên máy chủ triển khai.',
      },
      500,
    );
  }
  if (!serviceKey) {
    const onlyAnon = Boolean((process.env.VITE_SUPABASE_ANON_KEY || '').trim());
    console.error('keep-alive: thiếu SUPABASE_SERVICE_ROLE_KEY');
    return json(
      {
        ok: false,
        error: 'thieu-service-role-key',
        message:
          'Thiếu biến môi trường SUPABASE_SERVICE_ROLE_KEY trên máy chủ triển khai (biến server, không tiền tố VITE_). ' +
          (onlyAnon
            ? 'Khóa VITE_SUPABASE_ANON_KEY đang có không dùng thay được: vai trò anon đã bị thu hồi mọi quyền nên Supabase từ chối truy vấn. '
            : '') +
          'Hãy đặt biến này rồi triển khai lại.',
      },
      500,
    );
  }

  const startedAt = new Date().toISOString();
  try {
    // Truy vấn rẻ nhất có thể: 1 cột khóa chính, 1 dòng.
    const res = await fetch(`${supabaseUrl}/rest/v1/app_settings?select=id&limit=1`, {
      headers: { apikey: serviceKey, Authorization: `Bearer ${serviceKey}` },
    });
    await res.text().catch(() => '');
    if (!res.ok) {
      console.error(`keep-alive: Supabase trả mã ${res.status}`);
      return json(
        {
          ok: false,
          status: res.status,
          at: startedAt,
          message:
            'Supabase từ chối truy vấn giữ hoạt động. Kiểm tra SUPABASE_URL và SUPABASE_SERVICE_ROLE_KEY.',
        },
        502,
      );
    }
    return json({ ok: true, status: res.status, at: startedAt });
  } catch (err: unknown) {
    console.error('keep-alive: không gọi được Supabase', err);
    return json(
      { ok: false, at: startedAt, message: 'Không gọi được Supabase (lỗi mạng hoặc sai SUPABASE_URL).' },
      502,
    );
  }
}
