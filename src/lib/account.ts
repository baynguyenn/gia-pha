// Tài khoản (bảng accounts trong supabase/schema.sql): chuẩn hóa kết quả
// RPC my_account(), đổi vai trò thật sang vai trò giao diện, và dịch lỗi
// đăng nhập / phân quyền sang tiếng Việt. Không gọi mạng ở đây.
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
    dung_chung: r.dung_chung === true,
    ten_dang_nhap: str(r.ten_dang_nhap),
    nhan_nhac_gio: r.nhan_nhac_gio === true,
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
    dung_chung: a.dung_chung,
    ten_dang_nhap: a.ten_dang_nhap,
  };
}

/**
 * Lỗi từ database (schema.sql viết không dấu) sang câu tiếng Việt. `nameOf`
 * đổi mã người (D5_012…) sang họ tên khi gọi từ nơi có danh sách người.
 * Lỗi lạ giữ nguyên để còn biết đường sửa.
 */
export function friendlyPermissionError(
  message: string,
  nameOf: (id: string) => string = (id) => id,
): string {
  const m = message || '';
  if (/failed to fetch|networkerror|load failed|network request failed/i.test(m)) {
    return 'Không kết nối được máy chủ gia phả. Kiểm tra mạng rồi thử lại.';
  }
  const rules: [RegExp, string | ((x: RegExpMatchArray) => string)][] = [
    [/Ten dang nhap da dung/, 'Tên đăng nhập này đã có người dùng. Hãy chọn tên khác.'],
    [/Ten dang nhap khong hop le/, 'Tên đăng nhập chỉ gồm chữ thường không dấu, số, dấu chấm, gạch dưới, gạch ngang (3 đến 30 ký tự).'],
    [/Tai khoan da duoc duyet truoc do/, 'Email này đã có tài khoản đang dùng. Hãy tìm trong thẻ Đang hoạt động hoặc Đã khóa.'],
    [/Chi may chu cap tai khoan/, 'Cấp tài khoản phải đi qua máy chủ của app. Hãy tải lại trang rồi thử lại.'],
    [/Chi truong chi dang hoat dong moi nhan email nhac gio/, 'Chỉ trưởng chi đang hoạt động mới nhận được email nhắc giỗ của chi.'],
    [/Tai khoan dang nhap bang ten khong co email nhan thu/, 'Tài khoản đăng nhập bằng tên nên không có email nhận thư. Nhờ Admin đổi sang đăng nhập bằng email.'],
    [/Tai khoan chua co email nhan thu/, 'Tài khoản chưa có email để nhận thư. Hãy liên hệ Admin.'],
    [/Truong chi chua duoc giao chi nao/, 'Bạn chưa được giao chi nào nên chưa bật được. Hãy nhờ Admin giao chi cho bạn.'],
    [/Tai khoan dung chung chi gui de xuat/, 'Tài khoản dùng chung chỉ gửi đề xuất, không sửa trực tiếp.'],
    [/Tai khoan dung chung khong sua thong tin tai khoan/, 'Tài khoản dùng chung không sửa được thông tin tài khoản.'],
    [/Tai khoan dung chung khong gan voi nguoi tren cay/, 'Tài khoản dùng chung không gắn với người nào trên cây.'],
    [/Tai khoan dung chung chi co vai tro Thanh vien/, 'Tài khoản dùng chung chỉ có vai trò Thành viên.'],
    [/Khong dat chinh tai khoan cua minh/, 'Không đặt chính tài khoản bạn đang dùng làm tài khoản dùng chung.'],
    [/Khong dat tai khoan Admin lam tai khoan dung chung/, 'Không đặt tài khoản Admin làm tài khoản dùng chung.'],
    [/Da co tai khoan dung chung khac/, 'Đã có một tài khoản dùng chung khác. Hãy tắt tài khoản đó trước.'],
    [/Tai khoan nay khong phai tai khoan dung chung/, 'Tài khoản này không phải tài khoản dùng chung nên không tắt theo cách này.'],
    [/Chi Admin dat tai khoan dung chung/, 'Chỉ Admin bật / tắt tài khoản dùng chung.'],
    [/Thieu ho ten nguoi gui/, 'Vui lòng nhập họ tên của bạn trước khi gửi.'],
    [/Hang cho de xuat da day/, 'Hàng chờ đề xuất đang đầy. Hãy đợi Admin duyệt bớt rồi gửi tiếp.'],
    [/De xuat qua dai/, 'Đề xuất quá dài. Hãy rút gọn ghi chú hoặc chia thành nhiều đề xuất.'],
    [/Con nguoi tro toi (\S+): (\S+)/, (x) => `Chưa xóa được ${nameOf(x[1])}: ${nameOf(x[2])} còn đang nối vào người này. Hãy chuyển hoặc xóa những người đó trước.`],
    [/Ma (\S+) dang duoc nguoi khac tro toi/, (x) => `Mã ${x[1]} đang được người khác nối tới, chỉ Admin tạo được người mang mã này.`],
    [/Chi Admin duoc xoa nguoi/, 'Chỉ Admin được xóa người khỏi gia phả.'],
    [/Chi Admin duoc tach nguoi khoi cay/, 'Chỉ Admin được tách một người ra khỏi cây (bỏ trống bố).'],
    [/Thanh vien chi gui de xuat/, 'Thành viên chỉ gửi đề xuất, trưởng chi hoặc Admin sẽ duyệt.'],
    [/Ngoai pham vi chi: tai khoan dang gan voi (\S+)/, (x) => `Tài khoản này đang gắn với ${nameOf(x[1])} ở chi khác, chỉ Admin đổi được.`],
    [/Ngoai pham vi chi/, 'Người này nằm ngoài chi bạn quản lý.'],
    [/approve_account_with_name/, 'Database chưa chạy bản SQL mới nên chưa điền hộ họ tên được. Hãy chạy supabase/schema.sql rồi thử lại.'],
    [/Chi Admin dien ho ten ho/, 'Chỉ Admin điền hộ họ tên người xin vào.'],
    [/Tai khoan da co ho ten hoac da duoc xu ly/, 'Người này vừa tự điền họ tên hoặc đã được xử lý. Hãy bấm nút tải lại rồi xem lại.'],
    [/^Thieu ho ten$/, 'Vui lòng nhập họ và tên.'],
    [/Tai khoan chua co ho ten/, 'Người xin vào chưa điền họ tên, chưa duyệt được.'],
    [/Email cua tai khoan nay chua duoc xac nhan/, 'Chưa duyệt được: chưa ai đăng nhập bằng email này (email chưa được xác nhận). Nhờ chính chủ đăng nhập bằng mã gửi về email hoặc bằng Google một lần, rồi duyệt lại.'],
    [/De xuat them nguoi chi duoc them dung mot nguoi moi|Dong kem theo de xuat them nguoi phai la anh chi em/, 'Đề xuất thêm người chỉ được thêm một người mới, kèm thứ tự của anh chị em người đó. Hãy tải lại trang rồi duyệt lại.'],
    [/Nguoi (\S+) da gan voi tai khoan khac/, (x) => `${nameOf(x[1])} đã gắn với một tài khoản khác.`],
    [/Khong co nguoi (\S+) tren cay/, (x) => `Không còn người mã ${x[1]} trên cây (có thể đã bị xóa).`],
    [/Tai khoan da duoc Admin duyet, chi Admin gan nguoi/, 'Tài khoản này do Admin duyệt, chỉ Admin gắn với người trên cây.'],
    [/Chi Admin mo khoa tai khoan/, 'Chỉ Admin mở khóa tài khoản.'],
    [/Chi duyet hoac tu choi de xuat dang cho/, 'Đề xuất này đã được xử lý rồi.'],
    [/Truong chi chi doi trang thai de xuat/, 'Trưởng chi chỉ duyệt hoặc từ chối, không sửa nội dung đề xuất.'],
    [/Khong tim thay de xuat/, 'Không tìm thấy đề xuất này (có thể đã bị xóa).'],
    [/Khong tim thay tai khoan/, 'Không tìm thấy tài khoản này.'],
    [/Chua dang nhap hoac tai khoan chua duoc duyet|Chua dang nhap/, 'Bạn chưa đăng nhập hoặc tài khoản chưa được duyệt.'],
    [/Chi Admin hoac truong chi duoc luu/, 'Chỉ Admin hoặc trưởng chi được lưu trực tiếp.'],
    [/Chi Admin duoc go xac nhan/, 'Chỉ Admin được gỡ xác nhận.'],
    [/Truong chi chi xac nhan qua nut Thong tin dung/, 'Muốn xác nhận thì bấm nút "Thông tin đúng"; khi sửa chỉ được giữ nguyên hoặc bỏ tích xác nhận.'],
    [/Luot xac nhan qua dai/, 'Họ tên, quan hệ hoặc ghi chú quá dài.'],
    [/Da ghi qua nhieu luot xac nhan trong ngay/, 'Hôm nay bạn đã xác nhận rất nhiều lượt. Hãy thử lại vào ngày mai.'],
    [/Anh dai dien phai la file da tai len kho/, 'Ảnh đại diện phải là ảnh vừa tải lên, không dùng đường dẫn ngoài.'],
    [/Phai dien ten nguoi tai anh/, 'Vui lòng nhập họ tên người tải ảnh.'],
    [/Thieu ten nguoi xac nhan/, 'Vui lòng nhập họ tên người xác nhận.'],
    [/Du lieu vua doi tren may khac/, 'Dữ liệu vừa được sửa trên máy khác. Hãy tải lại rồi thử lại.'],
    [/Qua nhieu dong trong mot lan luu/, 'Quá nhiều dòng trong một lần lưu. Hãy chia nhỏ file rồi nhập lại.'],
    [/Phai con it nhat mot Admin/, 'Phải còn ít nhất một Admin đang hoạt động.'],
    [/Truong chi phai co it nhat mot nguoi goc/, 'Trưởng chi phải được giao ít nhất một người gốc chi.'],
    [/Truong chi chi duyet tai khoan Thanh vien/, 'Trưởng chi chỉ duyệt tài khoản Thành viên.'],
    [/Tai khoan da bi khoa, chi Admin mo lai/, 'Tài khoản đã bị khóa, chỉ Admin mở lại được.'],
    [/Chi Admin dat vai tro/, 'Chỉ Admin đổi vai trò.'],
    [/Vai tro khong hop le|Trang thai khong hop le|Trang thai xac nhan khong hop le/, 'Lựa chọn không hợp lệ. Hãy tải lại trang rồi thử lại.'],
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

/** Vai trò từ app_metadata.role của tài khoản kiểu cũ (không có hàng accounts). */
export function uiRoleFromLegacy(appMetadataRole: unknown): UserRole {
  return appMetadataRole === 'admin' || appMetadataRole === 'member' ? appMetadataRole : 'guest';
}

/** Database chưa có hàm này (chưa chạy bản supabase/schema.sql mới). */
export function isMissingRpc(error: { code?: string; message?: string } | null | undefined): boolean {
  if (!error) return false;
  return (
    error.code === 'PGRST202' ||
    error.code === '42883' ||
    /could not find the function|function .* does not exist/i.test(error.message ?? '')
  );
}

/** Database chưa có hàm my_account (bản cài rất cũ). */
export function isMissingAccountRpc(error: { code?: string; message?: string } | null): boolean {
  return isMissingRpc(error) || /my_account/.test(error?.message ?? '');
}

/** Lỗi mạng tạm thời (mất sóng, máy chủ chưa kịp trả lời), không phải lỗi quyền. */
export function isNetworkError(error: { message?: string } | null | undefined): boolean {
  return /failed to fetch|networkerror|load failed|network request failed|timeout|aborted/i.test(
    error?.message ?? '',
  );
}

export const ROLE_LABELS: Record<AccountRole, string> = {
  member: 'Thành viên',
  truong_chi: 'Trưởng chi',
  admin: 'Admin (trưởng họ)',
};

export function isValidEmail(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim());
}

/**
 * Tên đăng nhập hợp lệ: 3 đến 30 ký tự gồm chữ thường không dấu, số, dấu
 * chấm, gạch dưới, gạch ngang; bắt đầu bằng chữ hoặc số. Giống
 * valid_login_name() trong supabase/schema.sql và api/provision-account.ts.
 */
export const LOGIN_NAME_RE = /^[a-z0-9][a-z0-9._-]{2,29}$/;

/** Chuẩn hóa tên người dùng gõ vào ô đăng nhập: bỏ khoảng trắng hai đầu, chữ thường. */
export function normalizeLoginName(name: string): string {
  return name.trim().toLowerCase();
}

/**
 * Gợi ý tên đăng nhập từ họ tên: bỏ dấu, nối các chữ bằng dấu chấm.
 * "Nguyễn Văn Bảy" → "nguyen.van.bay". Họ tên rỗng → ''.
 */
export function suggestLoginName(hoTen: string): string {
  const folded = hoTen
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[đĐ]/g, 'd')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '.')
    .replace(/^\.+|\.+$/g, '')
    .slice(0, 30)
    .replace(/\.+$/, '');
  return LOGIN_NAME_RE.test(folded) ? folded : '';
}

/** Cách hiện "tài khoản nào" cho người dùng: tên đăng nhập, hoặc email. */
export function accountLoginLabel(a: { email: string; ten_dang_nhap?: string }): string {
  return a.ten_dang_nhap ? `tên đăng nhập ${a.ten_dang_nhap}` : a.email;
}

/** Mật khẩu ngẫu nhiên dễ đọc qua điện thoại (bỏ các ký tự dễ nhầm 0/O, 1/l/I). */
export function randomPassword(length = 10): string {
  const alphabet = 'abcdefghjkmnpqrstuvwxyz23456789';
  const bytes = new Uint32Array(length);
  crypto.getRandomValues(bytes);
  let out = '';
  for (let i = 0; i < length; i += 1) out += alphabet[bytes[i] % alphabet.length];
  return `${out.slice(0, 5)}-${out.slice(5)}`;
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
  if (/expired|invalid/i.test(m) && /otp|token|code|link/i.test(m)) {
    return 'Mã hoặc đường dẫn đăng nhập không đúng hoặc đã hết hạn. Hãy bấm gửi mã mới.';
  }
  if (/invalid login credentials/i.test(m)) return 'Mật khẩu không đúng.';
  if (/different from the old password|same.*password/i.test(m)) {
    return 'Mật khẩu mới phải khác mật khẩu đang dùng.';
  }
  if (/weak|password should|pwned|known to be/i.test(m) && /password/i.test(m)) {
    return 'Mật khẩu này quá dễ đoán nên máy chủ không nhận. Hãy chọn mật khẩu khác.';
  }
  if (/reauthenticat/i.test(m)) {
    return 'Máy chủ yêu cầu xác nhận qua email trước khi đổi mật khẩu. Hãy nhờ Admin đặt lại mật khẩu giúp.';
  }
  if (/signups? not allowed|signup is disabled/i.test(m)) {
    return 'Dòng họ chưa mở đăng ký tài khoản mới. Hãy báo Admin (trưởng họ).';
  }
  if (/provider is not enabled|unsupported provider/i.test(m)) {
    return 'Đăng nhập Google chưa được bật. Hãy dùng email hoặc báo Admin (trưởng họ).';
  }
  if (/access[_ ]denied/i.test(m)) return 'Bạn đã hủy đăng nhập.';
  if (/Tai khoan dung chung/.test(m)) return 'Tài khoản dùng chung không sửa được thông tin tài khoản.';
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
