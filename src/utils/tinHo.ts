/**
 * Tin hiếu hỷ của họ (bảng family_news): loại tin, quyền (giống các hàm
 * save_family_news, approve_family_news, delete_family_news trong
 * supabase/schema.sql; database kiểm lại), các mốc tang lễ tính từ ngày
 * mất, và soạn tin để chép sang Zalo.
 */
import type { Member } from '../types/genealogy';
import { lunarToSolar, solarToLunar } from './lunar';
import type { AlbumViewer } from './suKien';
import { canChiNam, tenThangAm } from './vanKhan';

export type LoaiTin = 'hieu' | 'cuoi' | 'sinh' | 'do_dat' | 'khac';
export const LOAI_TIN: readonly LoaiTin[] = ['hieu', 'cuoi', 'sinh', 'do_dat', 'khac'];

export type TrangThaiTin = 'da_duyet' | 'cho_duyet';

export interface FamilyNews {
  id: string;
  loai: LoaiTin;
  tieu_de: string;
  noi_dung: string;
  member_id: string;
  /** 'YYYY-MM-DD' hoặc null. */
  ngay: string | null;
  thoi_gian: string;
  dia_diem: string;
  trang_thai: TrangThaiTin;
  dang_boi: string;
  dang_boi_uid: string;
  dang_boi_member: string;
  dang_luc: string;
  sua_luc: string | null;
  duyet_boi: string;
  duyet_luc: string | null;
}

export interface LoaiTinInfo {
  /** Tên loại, hiện trên nút chọn và nhãn tin. */
  ten: string;
  /** Dòng đầu khi chép tin. */
  dauTin: string;
  vui: boolean;
  nguoiLabel: string;
  ngayLabel: string;
  thoiGianLabel: string;
  thoiGianHint: string;
  diaDiemLabel: string;
  diaDiemHint: string;
  noiDungHint: string;
}

export const LOAI_TIN_INFO: Record<LoaiTin, LoaiTinInfo> = {
  hieu: {
    ten: 'Tin buồn',
    dauTin: 'TIN BUỒN',
    vui: false,
    nguoiLabel: 'Người đã mất (chọn trên cây)',
    ngayLabel: 'Ngày mất (dương lịch)',
    thoiGianLabel: 'Lễ tang',
    thoiGianHint: 'Ví dụ: Lễ nhập quan 9 giờ ngày 21/12; lễ viếng từ 14 giờ; đưa tang 7 giờ ngày 23/12',
    diaDiemLabel: 'Tang lễ tổ chức tại',
    diaDiemHint: 'Ví dụ: Nhà riêng, thôn Đông; an táng tại nghĩa trang làng',
    noiDungHint: 'Ví dụ: Hưởng thọ 86 tuổi. Gia đình xin báo để họ hàng gần xa được biết.',
  },
  cuoi: {
    ten: 'Tin cưới',
    dauTin: 'TIN VUI: ĐÁM CƯỚI',
    vui: true,
    nguoiLabel: 'Người trong họ (chú rể hoặc cô dâu)',
    ngayLabel: 'Ngày cưới',
    thoiGianLabel: 'Giờ đón dâu, tiệc cưới',
    thoiGianHint: 'Ví dụ: Tiệc cưới 11 giờ; lễ thành hôn 15 giờ',
    diaDiemLabel: 'Tổ chức tại',
    diaDiemHint: 'Ví dụ: Tư gia, thôn Đông',
    noiDungHint: 'Ví dụ: Cháu Nguyễn Văn B (con ông Nguyễn Văn A) kết duyên cùng cô Trần Thị C.',
  },
  sinh: {
    ten: 'Thêm cháu',
    dauTin: 'TIN VUI: THÊM CHÁU',
    vui: true,
    nguoiLabel: 'Bố hoặc mẹ của cháu (hoặc cháu, nếu đã có trên cây)',
    ngayLabel: 'Ngày sinh',
    thoiGianLabel: 'Đầy tháng, thôi nôi (nếu có)',
    thoiGianHint: 'Ví dụ: Lễ đầy tháng 10 giờ ngày 20/1',
    diaDiemLabel: 'Tại',
    diaDiemHint: '',
    noiDungHint: 'Ví dụ: Gia đình anh B vừa đón cháu trai, đặt tên Nguyễn Văn D, mẹ tròn con vuông.',
  },
  do_dat: {
    ten: 'Đỗ đạt, khen thưởng',
    dauTin: 'TIN VUI: ĐỖ ĐẠT',
    vui: true,
    nguoiLabel: 'Người được mừng',
    ngayLabel: 'Ngày',
    thoiGianLabel: 'Lễ mừng (nếu có)',
    thoiGianHint: '',
    diaDiemLabel: 'Tại',
    diaDiemHint: '',
    noiDungHint: 'Ví dụ: Cháu đỗ thủ khoa Đại học Y Hà Nội năm 2026.',
  },
  khac: {
    ten: 'Tin khác',
    dauTin: 'THÔNG BÁO',
    vui: false,
    nguoiLabel: 'Người liên quan (nếu có)',
    ngayLabel: 'Ngày',
    thoiGianLabel: 'Thời gian',
    thoiGianHint: '',
    diaDiemLabel: 'Địa điểm',
    diaDiemHint: '',
    noiDungHint: '',
  },
};

export const isLoaiTin = (x: unknown): x is LoaiTin => typeof x === 'string' && (LOAI_TIN as readonly string[]).includes(x);

/** Hàng đọc từ database thành FamilyNews đủ trường. */
export function toFamilyNews(row: Record<string, unknown>): FamilyNews {
  const str = (v: unknown) => (typeof v === 'string' ? v : '');
  const opt = (v: unknown) => (typeof v === 'string' && v ? v : null);
  return {
    id: str(row.id),
    loai: isLoaiTin(row.loai) ? row.loai : 'khac',
    tieu_de: str(row.tieu_de),
    noi_dung: str(row.noi_dung),
    member_id: str(row.member_id),
    ngay: opt(row.ngay),
    thoi_gian: str(row.thoi_gian),
    dia_diem: str(row.dia_diem),
    trang_thai: row.trang_thai === 'cho_duyet' ? 'cho_duyet' : 'da_duyet',
    dang_boi: str(row.dang_boi),
    dang_boi_uid: str(row.dang_boi_uid),
    dang_boi_member: str(row.dang_boi_member),
    dang_luc: str(row.dang_luc),
    sua_luc: opt(row.sua_luc),
    duyet_boi: str(row.duyet_boi),
    duyet_luc: opt(row.duyet_luc),
  };
}

// ===== Quyền (giống database) =====

export type NewsViewer = AlbumViewer;

export const canPostNews = (v: NewsViewer): boolean => !v.isShared && v.role !== 'guest';

/** Tin đăng lên hiện ngay (không chờ duyệt). */
export const newsGoesDirect = (v: NewsViewer, memberId: string): boolean =>
  v.role === 'admin' || (v.role === 'truong_chi' && (memberId === '' || v.branchIds.has(memberId)));

const reviewerOf = (n: Pick<FamilyNews, 'member_id' | 'dang_boi_member'>, v: NewsViewer): boolean =>
  v.role === 'admin' ||
  (v.role === 'truong_chi' &&
    ((n.member_id !== '' && v.branchIds.has(n.member_id)) ||
      (n.dang_boi_member !== '' && v.branchIds.has(n.dang_boi_member))));

// Không tự duyệt tin mình gửi (trừ Admin) — giống approve_family_news.
export const canReviewNews = (n: FamilyNews, v: NewsViewer): boolean =>
  !v.isShared && n.trang_thai === 'cho_duyet' && reviewerOf(n, v)
  && (v.role === 'admin' || v.uid === '' || n.dang_boi_uid !== v.uid);

export const canManageNews = (n: FamilyNews, v: NewsViewer): boolean => {
  if (v.isShared || v.role === 'guest') return false;
  if (v.role === 'admin') return true;
  if (v.uid !== '' && n.dang_boi_uid === v.uid && (v.role === 'truong_chi' || n.trang_thai === 'cho_duyet')) {
    return true;
  }
  return reviewerOf(n, v);
};

export const newsToReview = (list: FamilyNews[], v: NewsViewer): FamilyNews[] =>
  list.filter((n) => canReviewNews(n, v));

/** Lúc tin hiện cho cả họ (lúc duyệt, hoặc lúc đăng nếu hiện ngay), mili giây. */
export const newsShownAt = (n: Pick<FamilyNews, 'duyet_luc' | 'dang_luc'>): number =>
  Date.parse(n.duyet_luc ?? n.dang_luc) || 0;

/**
 * Tin đã hiện, người khác đăng, sau lần mở Tin họ gần nhất. Chưa mở lần nào
 * thì chỉ tính tin 30 ngày gần đây (khỏi báo hàng trăm tin cũ).
 */
export function unseenNews(list: FamilyNews[], lastSeen: string, uid: string, now = Date.now()): FamilyNews[] {
  const since = Date.parse(lastSeen) || now - 30 * 86_400_000;
  return list.filter(
    (n) => n.trang_thai === 'da_duyet' && (uid === '' || n.dang_boi_uid !== uid) && newsShownAt(n) > since,
  );
}

/** Mốc "đã xem" mới: tin hiện muộn nhất trong danh sách (theo giờ máy chủ). */
export function latestShownIso(list: FamilyNews[], fallback: string): string {
  let max = Date.parse(fallback) || 0;
  for (const n of list) if (n.trang_thai === 'da_duyet') max = Math.max(max, newsShownAt(n));
  return max > 0 ? new Date(max).toISOString() : fallback;
}

export const LS_TIN_HO_SEEN_KEY = 'gia_pha_tin_ho_seen_v1';

export function loadNewsSeen(): string {
  try {
    return localStorage.getItem(LS_TIN_HO_SEEN_KEY) ?? '';
  } catch {
    return '';
  }
}

export function saveNewsSeen(iso: string): void {
  try {
    localStorage.setItem(LS_TIN_HO_SEEN_KEY, iso);
  } catch {
    // Trình duyệt chặn bộ nhớ: lần sau vẫn báo tin mới, không sao.
  }
}

/** Sắp xếp: tin chờ duyệt (mình được duyệt) lên đầu, rồi mới đăng trước. */
export function sortNews(list: FamilyNews[], v: NewsViewer): FamilyNews[] {
  return [...list].sort((a, b) => {
    const ra = canReviewNews(a, v) ? 0 : 1;
    const rb = canReviewNews(b, v) ? 0 : 1;
    if (ra !== rb) return ra - rb;
    return b.dang_luc.localeCompare(a.dang_luc);
  });
}

// ===== Kiểm trước khi gửi (giống save_family_news) =====

export interface NewsDraft {
  loai: LoaiTin;
  tieu_de: string;
  noi_dung: string;
  member_id: string;
  /** 'YYYY-MM-DD' hoặc ''. */
  ngay: string;
  thoi_gian: string;
  dia_diem: string;
}

export const EMPTY_NEWS_DRAFT: NewsDraft = {
  loai: 'hieu',
  tieu_de: '',
  noi_dung: '',
  member_id: '',
  ngay: '',
  thoi_gian: '',
  dia_diem: '',
};

export function draftFromNews(n: FamilyNews): NewsDraft {
  return {
    loai: n.loai,
    tieu_de: n.tieu_de,
    noi_dung: n.noi_dung,
    member_id: n.member_id,
    ngay: n.ngay ?? '',
    thoi_gian: n.thoi_gian,
    dia_diem: n.dia_diem,
  };
}

/** '' = hợp lệ; còn lại là câu báo lỗi. `today` dạng 'YYYY-MM-DD'. */
export function newsDraftError(d: NewsDraft, today: string): string {
  const title = d.tieu_de.trim();
  if (!title) return 'Hãy ghi tiêu đề tin.';
  if (title.length > 200) return 'Tiêu đề dài quá 200 chữ.';
  if (d.noi_dung.length > 3000) return 'Nội dung dài quá 3000 chữ.';
  if (d.thoi_gian.trim().length > 300 || d.dia_diem.trim().length > 300) {
    return 'Ô thời gian, địa điểm mỗi ô tối đa 300 chữ.';
  }
  if (d.ngay) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(d.ngay)) return 'Ngày chưa đúng.';
    const nextYear = `${Number(today.slice(0, 4)) + 1}${today.slice(4)}`;
    if (d.ngay < '1900-01-01' || d.ngay > nextYear) return 'Ngày chưa đúng.';
    if (d.loai === 'hieu' && d.ngay > today) return 'Ngày mất không thể sau hôm nay.';
  }
  return '';
}

/** Tiêu đề gợi ý theo loại tin và người được chọn. */
export function suggestTitle(loai: LoaiTin, m: Pick<Member, 'ho_ten' | 'gioi_tinh'> | undefined): string {
  if (!m) return '';
  const xung = m.gioi_tinh === 'Nu' ? 'Bà' : 'Ông';
  switch (loai) {
    case 'hieu':
      return `Tin buồn: ${xung} ${m.ho_ten} từ trần`;
    case 'cuoi':
      return `Mừng đám cưới ${m.ho_ten}`;
    case 'sinh':
      return `Mừng gia đình ${m.ho_ten} thêm cháu`;
    case 'do_dat':
      return `Mừng ${m.ho_ten}`;
    default:
      return '';
  }
}

/** Câu lỗi tiếng Việt từ lỗi database (database viết không dấu). */
export function newsErrorMessage(raw: string): string {
  const rules: [RegExp, string][] = [
    [/Chua dang nhap/i, 'Bạn cần đăng nhập để đăng tin.'],
    [/Tai khoan dung chung/i, 'Tài khoản dùng chung chỉ xem, không đăng hay duyệt tin.'],
    [/Loai tin khong hop le/i, 'Loại tin chưa đúng.'],
    [/Phai co tieu de/i, 'Hãy ghi tiêu đề tin.'],
    [/Tieu de dai/i, 'Tiêu đề dài quá 200 chữ.'],
    [/Noi dung tin dai/i, 'Nội dung dài quá 3000 chữ.'],
    [/Thoi gian, dia diem dai/i, 'Ô thời gian, địa điểm mỗi ô tối đa 300 chữ.'],
    [/Khong co nguoi nay/i, 'Không tìm thấy người này trên cây.'],
    [/Ngay cua tin/i, 'Ngày chưa đúng.'],
    [/20 tin dang cho duyet/i, 'Bạn đã gửi 20 tin đang chờ duyệt. Đợi trưởng chi hoặc Admin duyệt bớt rồi gửi tiếp.'],
    [/khong duoc sua tin/i, 'Bạn không được sửa tin này.'],
    [/khong thuoc chi/i, 'Người này không thuộc chi của bạn.'],
    [/da duoc duyet/i, 'Tin này đã được duyệt rồi.'],
    [/khong duoc duyet tin/i, 'Bạn không được duyệt tin này.'],
    [/Khong tu duyet tin minh gui/i, 'Bạn không tự duyệt tin mình gửi. Tin chờ trưởng chi của người đó hoặc Admin duyệt.'],
    [/Khong co tin nay/i, 'Tin này không còn (có thể đã bị xóa).'],
    [/khong duoc xoa tin/i, 'Bạn không được xóa tin này.'],
  ];
  for (const [re, msg] of rules) if (re.test(raw)) return msg;
  if (/family_news|save_family_news|function .* does not exist|schema cache/i.test(raw)) {
    return 'Máy chủ chưa có phần Tin họ. Admin cần chạy lại supabase/schema.sql trên Supabase.';
  }
  return raw || 'Chưa lưu được, vui lòng thử lại.';
}

// ===== Các mốc sau ngày mất =====

export interface NgayDuong {
  day: number;
  month: number;
  year: number;
}

export interface MocTangLe {
  /** Ngày mất theo âm lịch. */
  amLich: { day: number; month: number; year: number; leap: boolean };
  /** Ngày giỗ hằng năm, dạng ghi vào ô "Ngày giỗ (âm lịch)": "d/m". */
  gioAm: string;
  /** Câu đọc: "ngày 5 tháng Chạp năm Ất Tỵ". */
  amLichText: string;
  /** 49 ngày, 100 ngày: tính cả ngày mất là ngày thứ nhất. */
  ngay49: NgayDuong;
  ngay100: NgayDuong;
  /** Giỗ đầu (năm sau) và giỗ hết (năm thứ hai), theo âm lịch đổi ra dương. */
  gioDau: NgayDuong | null;
  gioHet: NgayDuong | null;
}

function parseIsoDate(iso: string): NgayDuong | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  if (!m) return null;
  const d = { year: Number(m[1]), month: Number(m[2]), day: Number(m[3]) };
  const t = new Date(Date.UTC(d.year, d.month - 1, d.day));
  if (t.getUTCFullYear() !== d.year || t.getUTCMonth() !== d.month - 1 || t.getUTCDate() !== d.day) return null;
  return d;
}

export function addDays(d: NgayDuong, n: number): NgayDuong {
  const t = new Date(Date.UTC(d.year, d.month - 1, d.day + n));
  return { year: t.getUTCFullYear(), month: t.getUTCMonth() + 1, day: t.getUTCDate() };
}

export const formatNgay = (d: NgayDuong): string =>
  `${String(d.day).padStart(2, '0')}/${String(d.month).padStart(2, '0')}/${d.year}`;

/** 'YYYY-MM-DD' → 'dd/mm/yyyy' ('' nếu không đọc được). */
export function formatIsoNgay(iso: string | null): string {
  const d = iso ? parseIsoDate(iso) : null;
  return d ? formatNgay(d) : '';
}

/** Ngày giỗ năm `lunarYear`: tháng nhuận làm vào tháng thường; tháng thiếu thì lùi về 29. */
function gioSolar(day: number, month: number, lunarYear: number): NgayDuong | null {
  for (let d = day; d >= Math.max(1, day - 1); d -= 1) {
    const s = lunarToSolar(d, month, lunarYear, false);
    if (s) return s;
  }
  return null;
}

/** Các mốc tính từ ngày mất 'YYYY-MM-DD'; null nếu ngày chưa đúng. */
export function mocTangLe(ngayMatIso: string): MocTangLe | null {
  const d = parseIsoDate(ngayMatIso);
  if (!d) return null;
  const am = solarToLunar(d.day, d.month, d.year);
  if (am.day < 1) return null;
  return {
    amLich: am,
    gioAm: `${am.day}/${am.month}`,
    amLichText: `ngày ${am.day} tháng ${tenThangAm(am.month)}${am.leap ? ' (nhuận)' : ''} năm ${canChiNam(am.year)}`,
    ngay49: addDays(d, 48),
    ngay100: addDays(d, 99),
    gioDau: gioSolar(am.day, am.month, am.year + 1),
    gioHet: gioSolar(am.day, am.month, am.year + 2),
  };
}

// ===== Soạn tin để chép =====

export function newsShareText(
  n: Pick<FamilyNews, 'loai' | 'tieu_de' | 'noi_dung' | 'ngay' | 'thoi_gian' | 'dia_diem'>,
  tenHo: string,
): string {
  const info = LOAI_TIN_INFO[n.loai];
  const lines: string[] = [info.dauTin, n.tieu_de.trim()];
  if (n.noi_dung.trim()) lines.push('', n.noi_dung.trim());
  const ngay = formatIsoNgay(n.ngay);
  if (ngay) {
    if (n.loai === 'hieu') {
      const moc = mocTangLe(n.ngay ?? '');
      lines.push('', `Mất ngày ${ngay}${moc ? ` (tức ${moc.amLichText})` : ''}.`);
    } else {
      lines.push('', `${info.ngayLabel}: ${ngay}.`);
    }
  }
  if (n.thoi_gian.trim()) lines.push(`${info.thoiGianLabel}: ${n.thoi_gian.trim()}`);
  if (n.dia_diem.trim()) lines.push(`${info.diaDiemLabel}: ${n.dia_diem.trim()}`);
  const ho = tenHo.trim();
  lines.push('', n.loai === 'hieu' ? `${ho ? `Họ ${ho}` : 'Ban liên lạc họ'} kính báo.` : `${ho ? `Họ ${ho}` : 'Cả họ'} xin chung vui.`);
  return lines.join('\n');
}
