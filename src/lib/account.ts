// Tài khoản cá nhân (migration supabase/migrations/100_tai_khoan_ca_nhan.sql):
// chuẩn hóa kết quả RPC my_account(), đổi vai trò thật sang vai trò giao
// diện, và dịch lỗi đăng nhập sang tiếng Việt. Không gọi mạng ở đây.
import type {
  AccountInfo,
  AccountRole,
  AccountStatus,
  EffectiveRole,
  UserRole,
} from '../types/genealogy';

const STATUSES: AccountStatus[] = ['cho_duyet', 'hoat_dong', 'khoa', 'khong_co_tai_khoan'];
const ROLES: AccountRole[] = ['member', 'truong_chi', 'admin'];

const str = (v: unknown): string => (typeof v === 'string' ? v : '');

export function normalizeAccount(raw: unknown): AccountInfo {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const status = STATUSES.includes(r.status as AccountStatus)
    ? (r.status as AccountStatus)
    : 'khong_co_tai_khoan';
  const role = ROLES.includes(r.role as AccountRole) ? (r.role as AccountRole) : 'member';
  const effective = ROLES.includes(r.effective_role as AccountRole)
    ? (r.effective_role as EffectiveRole)
    : '';
  return {
    user_id: str(r.user_id),
    email: str(r.email),
    ho_ten: str(r.ho_ten),
    gioi_thieu: str(r.gioi_thieu),
    so_dien_thoai: str(r.so_dien_thoai),
    member_id: str(r.member_id),
    role,
    branch_roots: Array.isArray(r.branch_roots)
      ? r.branch_roots.filter((x): x is string => typeof x === 'string')
      : [],
    status,
    effective_role: effective,
  };
}

/**
 * Vai trò giao diện. Trưởng chi tạm dùng giao diện Thành viên; quyền sửa và
 * duyệt trong chi do server kiểm (giao diện riêng ở giai đoạn 4).
 */
export function uiRoleFromEffective(effective: EffectiveRole): UserRole {
  if (effective === 'admin') return 'admin';
  if (effective === 'truong_chi' || effective === 'member') return 'member';
  return 'guest';
}

/** Vai trò từ app_metadata.role của tài khoản dùng chung kiểu cũ. */
export function uiRoleFromLegacy(appMetadataRole: unknown): UserRole {
  return appMetadataRole === 'admin' || appMetadataRole === 'member' ? appMetadataRole : 'guest';
}

/** Project chưa chạy migration 100 (chưa có hàm my_account). */
export function isMissingAccountRpc(error: { code?: string; message?: string } | null): boolean {
  if (!error) return false;
  return (
    error.code === 'PGRST202' ||
    error.code === '42883' ||
    /my_account/.test(error.message ?? '')
  );
}

export const ROLE_LABELS: Record<AccountRole, string> = {
  member: 'Thành viên',
  truong_chi: 'Trưởng chi',
  admin: 'Quản trị (Admin)',
};

export function isValidEmail(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim());
}

/** Lỗi Supabase Auth / RPC tài khoản sang câu tiếng Việt dễ hiểu. */
export function friendlyAuthError(message: string): string {
  const m = message || '';
  if (/failed to fetch|networkerror|load failed|network request failed/i.test(m)) {
    return 'Không kết nối được máy chủ gia phả. Kiểm tra mạng rồi thử lại.';
  }
  const wait = m.match(/after (\d+) seconds?/i);
  if (wait) return `Vừa gửi rồi. Vui lòng đợi ${wait[1]} giây rồi thử lại.`;
  if (/rate limit/i.test(m)) {
    return 'Hệ thống đã gửi quá nhiều email trong giờ này. Vui lòng thử lại sau hoặc đăng nhập bằng Google.';
  }
  if (/expired|invalid/i.test(m) && /otp|token|code/i.test(m)) {
    return 'Mã không đúng hoặc đã hết hạn. Hãy kiểm tra lại, hoặc bấm gửi mã mới.';
  }
  if (/signups? not allowed|signup is disabled/i.test(m)) {
    return 'Dòng họ chưa mở đăng ký tài khoản mới. Hãy báo trưởng họ.';
  }
  if (/provider is not enabled|unsupported provider/i.test(m)) {
    return 'Đăng nhập Google chưa được bật. Hãy dùng email hoặc báo trưởng họ.';
  }
  if (/Thieu ho ten/.test(m)) return 'Vui lòng nhập họ tên.';
  if (/Thong tin qua dai/.test(m)) return 'Thông tin quá dài, vui lòng rút gọn.';
  if (/da bi khoa/.test(m)) return 'Tài khoản đã bị khóa.';
  return m;
}

/** Đọc lỗi Supabase trả về trên URL sau khi chuyển hướng đăng nhập. */
export function authErrorFromUrl(href: string): string | null {
  let url: URL;
  try {
    url = new URL(href);
  } catch {
    return null;
  }
  const hash = new URLSearchParams(url.hash.replace(/^#/, ''));
  const desc =
    hash.get('error_description') ??
    url.searchParams.get('error_description') ??
    hash.get('error') ??
    url.searchParams.get('error');
  return desc ? desc.replace(/\+/g, ' ') : null;
}

/** Địa chỉ quay về sau khi đăng nhập: trang hiện tại, bỏ phần #. */
export function authRedirectUrl(href: string): string {
  const url = new URL(href);
  url.hash = '';
  url.searchParams.delete('error');
  url.searchParams.delete('error_code');
  url.searchParams.delete('error_description');
  return url.toString();
}
