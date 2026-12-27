export const CSV_COLUMNS = [
  'id',
  'ho_ten',
  'vai_tro',
  'gioi_tinh',
  'doi',
  'id_bo',
  'id_chong',
  'thu_tu',
  'trang_thai',
  'nam_sinh',
  'ngay_mat',
  'ngay_gio_am',
  'thong_tin_chong',
  'nghe_nghiep',
  'noi_cong_tac',
  'hoc_vi',
  'hoc_ham',
  'giai_thuong',
  'so_dien_thoai',
  'dia_chi',
  'ghi_chu',
  'chua_xac_minh',
  'id_me',
  // Thêm sau (12/2026), đặt cuối để tệp cũ 23 cột vẫn đúng vị trí; tệp thiếu
  // cột này vẫn nhập được.
  'ten_khac',
  // Con nuôi, thừa tự, con riêng (12/2026): cũng đặt cuối, tệp cũ thiếu vẫn nhập được.
  'loai_con',
  'id_bo_de',
  // Vợ kế / vợ lẽ (12/2026), chỉ cho vợ / con dâu.
  'loai_vo',
] as const;

export type CsvColumnKey = (typeof CSV_COLUMNS)[number];

export type VaiTro = 'xuat_dinh' | 'vo_dau' | 'con_gai';

/**
 * Loại con (12/2026): '' con đẻ; 'nuoi' con nuôi; 'thua_tu' con thừa tự (nhận
 * về để nối dõi, lo thờ cúng); 'rieng' con riêng của vợ. Con nuôi, thừa tự:
 * id_bo / id_me là bố mẹ nuôi, id_bo_de là bố (mẹ) đẻ nếu có trên cây. Con
 * riêng của vợ: id_bo là cha dượng, id_me là mẹ đẻ. Xem utils/loaiCon.ts.
 */
export type LoaiCon = '' | 'nuoi' | 'thua_tu' | 'rieng';

/**
 * Loại vợ (12/2026, chỉ vợ / con dâu): '' chưa ghi (bà cả, hoặc không rõ);
 * 'ke' vợ kế (lấy sau khi bà trước mất / đã thôi, vẫn là chính thất); 'le'
 * vợ lẽ (vợ thứ, lấy khi bà cả còn). Xem utils/nhieuVo.ts.
 */
export type LoaiVo = '' | 'ke' | 'le';

/** Mục 4 (12/12/2026): trạng thái xác nhận cả họ của một người. */
export type XacNhanStatus = 'chua' | 'cho_duyet' | 'da_xac_nhan' | 'tranh_chap';

export const XAC_NHAN_LABELS: Record<XacNhanStatus, string> = {
  chua: 'Chưa xác nhận',
  cho_duyet: 'Chờ Admin duyệt xác nhận',
  da_xac_nhan: 'Đã xác nhận',
  tranh_chap: 'Tranh chấp — chờ Admin phân xử',
};
export type GioiTinh = 'Nam' | 'Nu';
export type TrangThai = 'con_song' | 'da_mat';

export interface Member {
  id: string;
  ho_ten: string;
  /** Tên khác: húy, tự, thụy, hiệu, tên thường gọi… (ghi tự do, có thể trống). */
  ten_khac: string;
  vai_tro: VaiTro;
  gioi_tinh: GioiTinh;
  doi: number;
  id_bo: string;
  id_chong: string;
  thu_tu: number;
  trang_thai: TrangThai;
  nam_sinh: string;
  ngay_mat: string;
  ngay_gio_am: string;
  thong_tin_chong: string;
  nghe_nghiep: string;
  noi_cong_tac: string;
  hoc_vi: string;
  hoc_ham: string;
  giai_thuong: string;
  so_dien_thoai: string;
  dia_chi: string;
  ghi_chu: string;
  /** Chưa xác minh (hiện dấu "?" — mặc định cho đời 1–3, Admin tắt khi đã xác nhận). */
  chua_xac_minh: boolean;
  /** Mã mẹ (id_me): vợ của bố, hoặc mẹ con_gai trong trường hợp nối theo mẹ. Trống = chưa gán/chưa rõ. */
  id_me: string;
  /** Loại con: '' con đẻ, 'nuoi', 'thua_tu', 'rieng' (xem LoaiCon). */
  loai_con: LoaiCon;
  /** Bố (mẹ) đẻ trên cây của con nuôi, con thừa tự; trống = không có trên cây. */
  id_bo_de: string;
  /** Vợ / con dâu: '' chưa ghi, 'ke' vợ kế, 'le' vợ lẽ (xem LoaiVo). */
  loai_vo: LoaiVo;
  /** Mục 4: xác nhận cả họ. Khác chua_xac_minh (dấu "?" trên cây/in). */
  xac_nhan: XacNhanStatus;
  /** Admin đã duyệt da_xac_nhan (trống nếu chưa). */
  xac_nhan_boi: string;
  /** Thời điểm Admin duyệt da_xac_nhan (ISO) hoặc null. */
  xac_nhan_luc: string | null;
  version: number;
  updated_at?: string;
}

export interface NewMemberInput {
  ho_ten: string;
  ten_khac: string;
  vai_tro: VaiTro;
  gioi_tinh: GioiTinh;
  doi: number;
  id_bo: string;
  id_chong: string;
  thu_tu: number;
  trang_thai: TrangThai;
  nam_sinh: string;
  ngay_mat: string;
  ngay_gio_am: string;
  thong_tin_chong: string;
  nghe_nghiep: string;
  noi_cong_tac: string;
  hoc_vi: string;
  hoc_ham: string;
  giai_thuong: string;
  so_dien_thoai: string;
  dia_chi: string;
  ghi_chu: string;
  chua_xac_minh: boolean;
  id_me: string;
  loai_con: LoaiCon;
  id_bo_de: string;
  loai_vo: LoaiVo;
}

export interface ImportResult {
  imported: number;
  skipped: number;
  errors: string[];
  newMembers: Member[];
}

export type RequestType = 'CAP_NHAT_MOI' | 'THEM_NGUOI';

export const REQUEST_TYPE_LABELS: Record<string, string> = {
  CAP_NHAT_MOI: 'Cập nhật thông tin',
  THEM_NGUOI: 'Thêm người mới',
  xac_nhan: 'Đề xuất sửa từ trang xác nhận',
  gan_me: 'Đề xuất chọn con của mẹ',
};

/** One field change inside a pending request. The field name is the map key. */
export interface FieldDelta {
  old: string | number | null;
  new: string | number | null;
}

export interface PendingRequest {
  req_id: string;
  ts: number;
  target_id: string;
  base_version: number;
  type: string;
  note: string;
  by: string;
  changes: Record<string, FieldDelta>;
  status: 'PENDING' | 'APPROVED' | 'REJECTED';
  created_at: string;
}

export type UserRole = 'guest' | 'member' | 'admin';

export interface AppSettings {
  id: string;
  // Không còn cột mật khẩu chữ thường (lệnh 004): đăng nhập dùng Supabase Auth.
  /** Email nhận nhắc giỗ tự động (bản Nâng cấp; trống = chỉ nhắc trong app). */
  reminder_email?: string;
  /** Nhắc trước ngày giỗ bao nhiêu ngày (mặc định 3). */
  reminder_days_before?: number;
  /** Tên họ in trên cuộn thư bản in (trống = lấy họ Cụ Tổ). */
  ten_ho?: string;
  cau_doi_trai?: string;
  cau_doi_phai?: string;
  /**
   * Lệ họ: không kết hôn trong phạm vi N đời (0 = chưa đặt; 4–20; 99 = cả họ).
   * Không có khóa này = database chưa có cột (chưa chạy SQL mới): khi lưu
   * cài đặt khác thì không gửi cột này.
   */
  le_ho_doi?: number;
  updated_at?: string;
}

/** Bản Nâng cấp: ảnh đại diện / ảnh tư liệu / ghi âm của một người (bảng member_media). */
export type MemberMediaKind = 'avatar' | 'photo' | 'audio';

export interface MemberMedia {
  id: string;
  member_id: string;
  kind: MemberMediaKind;
  url: string;
  caption: string;
  created_at: string;
}

/** Bản Nâng cấp: bài ký ức / lời kể của một người (bảng member_stories). */
export interface MemberStory {
  id: string;
  member_id: string;
  title: string;
  content: string;
  audio_url: string;
  created_at: string;
}

export interface DataWarning {
  id: string;
  category: 'broken_link' | 'generation_mismatch' | 'ocr_warning' | 'gio_unparsed';
  memberId: string;
  memberName: string;
  doi: number;
  vaiTro: VaiTro;
  message: string;
}

export interface UndoAction {
  /** Mã của mục trong phiên làm việc (để gắn / bỏ đúng mục). */
  id: number;
  label: string;
  timestamp: number;
  /** Ảnh chụp cả cây ngay trước thao tác (chỉ dùng khi không có `ops`). */
  previousMembers: Member[];
  /**
   * Phần chênh lệch của chính thao tác. Có thì Hoàn tác chỉ đảo đúng phần
   * này trên cây hiện tại, không đụng thay đổi của người khác.
   */
  ops?: import('../utils/hoanTac').UndoOps;
}

export const FIELD_LABELS: Record<CsvColumnKey, string> = {
  id: 'Hồ sơ',
  ho_ten: 'Họ và tên',
  vai_tro: 'Vai trò',
  gioi_tinh: 'Giới tính',
  doi: 'Đời thứ',
  id_bo: 'Bố',
  id_chong: 'Chồng',
  thu_tu: 'Thứ tự',
  trang_thai: 'Tình trạng',
  nam_sinh: 'Năm sinh (hoặc ngày sinh)',
  ngay_mat: 'Năm mất (hoặc ngày mất)',
  ngay_gio_am: 'Ngày giỗ (âm lịch)',
  thong_tin_chong: 'Thông tin nhà chồng (với con gái)',
  nghe_nghiep: 'Nghề nghiệp',
  noi_cong_tac: 'Nơi công tác',
  hoc_vi: 'Học vị',
  hoc_ham: 'Học hàm',
  giai_thuong: 'Giải thưởng / Danh hiệu',
  so_dien_thoai: 'Số điện thoại',
  dia_chi: 'Địa chỉ',
  ghi_chu: 'Ghi chú',
  chua_xac_minh: 'Chưa xác minh (hiện dấu "?")',
  id_me: 'Mẹ',
  ten_khac: 'Tên khác (húy, tự, thường gọi…)',
  loai_con: 'Loại con (đẻ, nuôi, thừa tự, con riêng)',
  id_bo_de: 'Bố đẻ (của con nuôi, con thừa tự)',
  loai_vo: 'Vợ cả, vợ kế hay vợ lẽ',
};

export const VAI_TRO_LABELS: Record<VaiTro, string> = {
  xuat_dinh: 'Suất đinh',
  vo_dau: 'Vợ / Con dâu',
  con_gai: 'Con gái',
};

export const TRANG_THAI_LABELS: Record<TrangThai, string> = {
  con_song: 'Còn sống',
  da_mat: 'Đã mất',
};

/** Nhật ký sửa (member_changes): nguồn của một lần ghi members. */
export type ChangeSource =
  | 'admin_direct'
  | 'approve_request'
  | 'import_csv'
  | 'undo'
  | 'create'
  | 'delete'
  | 'xac_nhan'
  | 'member_confirm';

export const CHANGE_SOURCE_LABELS: Record<ChangeSource, string> = {
  admin_direct: 'Admin sửa trực tiếp',
  approve_request: 'Duyệt đề xuất',
  import_csv: 'Nhập CSV',
  undo: 'Hoàn tác',
  create: 'Thêm người mới',
  delete: 'Xóa người',
  xac_nhan: 'Xác nhận cả họ',
  member_confirm: 'Thành viên xác nhận',
};

/**
 * Ngữ cảnh ghi kèm mỗi lần ghi members (5 cột last_* trên bảng members).
 * Trigger trên Supabase chép sang member_changes. `confirmedBy` lưu ở cột
 * last_change_note, `requestId` ở last_request_id.
 */
export interface ChangeContext {
  changedBy: string;
  source: ChangeSource;
  confirmedBy: string;
  batchId: string;
  requestId?: string;
}

/** Một dòng nhật ký sửa (bảng member_changes, chỉ đọc từ app). */
export interface MemberChange {
  id: string;
  member_id: string;
  field: string;
  old_value: string | null;
  new_value: string | null;
  changed_by: string;
  source: string;
  request_id: string | null;
  confirmed_by: string;
  batch_id: string | null;
  created_at: string;
}

/** Mục 4: một lượt xác nhận "Đúng/Sai" (bảng member_confirmations, chỉ thêm + đọc). */
export interface MemberConfirmation {
  id: string;
  member_id: string;
  /** Tên người xác nhận TỰ KHAI — là gợi ý, không phải bằng chứng. */
  by_name: string;
  /** Quan hệ tự khai với người được xác nhận. */
  relation: string;
  verdict: 'dung' | 'sai';
  note: string;
  created_at: string;
}

/** Tài khoản cá nhân: trạng thái do trưởng chi/Admin duyệt. */
export type AccountStatus = 'cho_duyet' | 'hoat_dong' | 'khoa' | 'khong_co_tai_khoan';
export type AccountRole = 'member' | 'truong_chi' | 'admin';
/** Vai trò thật đang có hiệu lực; rỗng = chưa duyệt hoặc bị khóa. */
export type EffectiveRole = '' | AccountRole;

export interface AccountInfo {
  user_id: string;
  email: string;
  ho_ten: string;
  gioi_thieu: string;
  so_dien_thoai: string;
  /** Người trên cây gắn với tài khoản (trống = chưa gắn). */
  member_id: string;
  role: AccountRole;
  /** Gốc các chi mà trưởng chi quản lý. */
  branch_roots: string[];
  status: AccountStatus;
  effective_role: EffectiveRole;
  /**
   * Tài khoản dùng chung: nhiều người đăng nhập bằng một mật khẩu, chỉ xem
   * cây và gửi đề xuất (không sửa, không xác nhận, không xem SĐT/địa chỉ).
   */
  dung_chung: boolean;
  /**
   * Tên đăng nhập của tài khoản Admin cấp sẵn (đăng nhập bằng tên + mật
   * khẩu); '' = đăng nhập bằng email hoặc Google. Khi có tên, `email` chỉ là
   * email kỹ thuật, không hiện cho người dùng.
   */
  ten_dang_nhap: string;
  /** Trưởng chi đã bật nhận email nhắc giỗ của chi mình (accounts.nhan_nhac_gio). */
  nhan_nhac_gio: boolean;
}

/** Một dòng trong màn quản lý tài khoản (bảng accounts). */
export interface AccountListItem {
  user_id: string;
  email: string;
  ho_ten: string;
  gioi_thieu: string;
  so_dien_thoai: string;
  member_id: string;
  role: AccountRole;
  branch_roots: string[];
  status: Exclude<AccountStatus, 'khong_co_tai_khoan'>;
  approved_at: string;
  created_at: string;
  dung_chung: boolean;
  ten_dang_nhap: string;
}
