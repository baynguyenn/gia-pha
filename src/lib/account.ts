// Tài khoản cá nhân (migration supabase/migrations/100_tai_khoan_ca_nhan.sql):
// chuẩn hóa kết quả RPC my_account(), đổi vai trò thật sang vai trò giao
// diện, và dịch lỗi đăng nhập sang tiếng Việt. Không gọi mạng ở đây.
import type {
  AccountInfo,
  AccountListItem,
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

/** Một dòng bảng accounts cho màn quản lý tài khoản. */
export function normalizeAccountRow(raw: unknown): AccountListItem {
  const a = normalizeAccount(raw);
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const status: AccountListItem['status'] =
    a.status === 'khong_co_tai_khoan' ? 'cho_duyet' : a.status;
  return {
    user_id: a.user_id,
    email: a.email,
    ho_ten: a.ho_ten,
    gioi_thieu: a.gioi_thieu,
    so_dien_thoai: a.so_dien_thoai,
    member_id: a.member_id,
    role: a.role,
    branch_roots: a.branch_roots,
    status,
    approved_at: str(r.approved_at),
    created_at: str(r.created_at),
  };
}

/**
 * Lỗi phân quyền từ database (migration 100 viết không dấu) sang câu tiếng
 * Việt. Lỗi lạ giữ nguyên để còn biết đường sửa.
 */
export function friendlyPermissionError(message: string): string {
  const m = message || '';
  const rules: [RegExp, string | ((x: RegExpMatchArray) => string)][] = [
    [/Chi Admin duoc xoa nguoi/, 'Chỉ Admin được xóa người khỏi gia phả.'],
    [/Chi Admin duoc tach nguoi khoi cay/, 'Chỉ Admin được tách một người ra khỏi cây (bỏ trống bố).'],
    [/Thanh vien chi gui de xuat/, 'Thành viên chỉ gửi đề xuất, trưởng chi hoặc Admin sẽ duyệt.'],
    [/Ngoai pham vi chi: tai khoan dang gan voi (\S+)/, (x) => `Tài khoản này đang gắn với ${x[1]} ở chi khác, chỉ Admin đổi được.`],
    [/Ngoai pham vi chi/, 'Người này nằm ngoài chi bạn quản lý.'],
    [/Tai khoan chua co ho ten/, 'Người xin vào chưa điền họ tên, chưa duyệt được.'],
    [/Nguoi (\S+) da gan voi tai khoan khac/, (x) => `Người ${x[1]} đã gắn với một tài khoản khác.`],
    [/Khong co nguoi (\S+) tren cay/, (x) => `Không có người mã ${x[1]} trên cây.`],
    [/Phai con it nhat mot Admin/, 'Phải còn ít nhất một Admin đang hoạt động.'],
    [/Truong chi phai co it nhat mot nguoi goc/, 'Trưởng chi phải được giao ít nhất một người gốc chi.'],
    [/Truong chi chi duyet tai khoan Thanh vien/, 'Trưởng chi chỉ duyệt tài khoản Thành viên.'],
    [/Tai khoan da bi khoa, chi Admin mo lai/, 'Tài khoản đã bị khóa, chỉ Admin mở lại được.'],
    [/Chi Admin dat vai tro/, 'Chỉ Admin đổi vai trò.'],
    [/Khong co quyen/, 'Bạn không có quyền làm việc này.'],
    [/row-level security|permission denied/i, 'Bạn không có quyền làm việc này.'],
  ];
  for (const [re, out] of rules) {
    const hit = m.match(re);
    if (hit) return typeof out === 'string' ? out : out(hit);
  }
  return m;
}

/**
 * Vai trò giao diện. Trưởng chi dùng vai trò giao diện Thành viên, cộng thêm quyền sửa và
 * duyệt trong chi (store: isTruongChi, canEditMember, reviewRequests).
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
