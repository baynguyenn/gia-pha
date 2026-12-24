/**
 * Sự kiện & Album: kiểu dữ liệu, nhãn, sắp xếp, quyền (tính lại ở trình duyệt
 * để ẩn / hiện nút; database mới là nơi quyết định, xem mục 5.11 của
 * supabase/schema.sql), câu báo lỗi. Tệp thuần, không gọi máy chủ.
 */
import { solarToLunar } from './lunar';
import { foldVietnamese, hasAllWords, queryWords } from './search';
import { canChiNam } from './vanKhan';

export type LoaiSuKien =
  | 'gio_to'
  | 'hop_ho'
  | 'tet'
  | 'khanh_thanh'
  | 'tao_mo'
  | 'mung_tho'
  | 'cuoi_hoi'
  | 'khac'
  | 'tu_lieu';

/** Loại sự kiện theo thứ tự hiện trong ô chọn. 'tu_lieu' là album Tư liệu dòng họ. */
export const LOAI_SU_KIEN: { value: LoaiSuKien; label: string }[] = [
  { value: 'gio_to', label: 'Giỗ Tổ' },
  { value: 'hop_ho', label: 'Họp họ' },
  { value: 'tet', label: 'Tết' },
  { value: 'khanh_thanh', label: 'Khánh thành, trùng tu' },
  { value: 'tao_mo', label: 'Tảo mộ' },
  { value: 'mung_tho', label: 'Mừng thọ' },
  { value: 'cuoi_hoi', label: 'Cưới hỏi' },
  { value: 'khac', label: 'Sự kiện khác' },
  { value: 'tu_lieu', label: 'Tư liệu dòng họ' },
];
const LOAI_SET = new Set(LOAI_SU_KIEN.map((x) => x.value));

export function loaiLabel(loai: string): string {
  return LOAI_SU_KIEN.find((x) => x.value === loai)?.label ?? 'Sự kiện khác';
}

export interface FamilyEvent {
  id: string;
  loai: LoaiSuKien;
  ten: string;
  /** Ngày dương lịch 'YYYY-MM-DD' nếu biết. */
  ngay: string | null;
  nam: number | null;
  dia_diem: string;
  mo_ta: string;
  tao_boi: string;
  tao_boi_uid: string | null;
  tao_luc: string;
  sua_boi: string;
  sua_luc: string;
  /** Số người một mâm khi tính cỗ (2–20, mặc định 6). */
  nguoi_moi_mam: number;
}

export type TrangThaiAnh = 'da_duyet' | 'cho_duyet';

export interface EventPhoto {
  id: string;
  event_id: string;
  /** Đường dẫn trong kho gia-pha-media (không phải link xem được ngay). */
  url: string;
  url_nho: string;
  chu_thich: string;
  nguoi_trong_anh: string[];
  trang_thai: TrangThaiAnh;
  tai_boi: string;
  tai_boi_uid: string | null;
  tai_boi_member: string;
  tai_luc: string;
  duyet_boi: string;
  duyet_luc: string | null;
}

const str = (v: unknown): string => (typeof v === 'string' ? v : '');
const strOrNull = (v: unknown): string | null => (typeof v === 'string' && v !== '' ? v : null);

export function normalizeEvent(raw: unknown): FamilyEvent {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const loai = LOAI_SET.has(r.loai as LoaiSuKien) ? (r.loai as LoaiSuKien) : 'khac';
  const nam = typeof r.nam === 'number' && Number.isFinite(r.nam) ? r.nam : null;
  return {
    id: str(r.id),
    loai,
    ten: str(r.ten),
    ngay: strOrNull(r.ngay)?.slice(0, 10) ?? null,
    nam,
    dia_diem: str(r.dia_diem),
    mo_ta: str(r.mo_ta),
    tao_boi: str(r.tao_boi),
    tao_boi_uid: strOrNull(r.tao_boi_uid),
    tao_luc: str(r.tao_luc),
    sua_boi: str(r.sua_boi),
    sua_luc: str(r.sua_luc),
    nguoi_moi_mam:
      typeof r.nguoi_moi_mam === 'number' && r.nguoi_moi_mam >= 2 && r.nguoi_moi_mam <= 20 ? r.nguoi_moi_mam : 6,
  };
}

export function normalizePhoto(raw: unknown): EventPhoto {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  return {
    id: str(r.id),
    event_id: str(r.event_id),
    url: str(r.url),
    url_nho: str(r.url_nho),
    chu_thich: str(r.chu_thich),
    nguoi_trong_anh: Array.isArray(r.nguoi_trong_anh)
      ? r.nguoi_trong_anh.filter((x): x is string => typeof x === 'string')
      : [],
    trang_thai: r.trang_thai === 'cho_duyet' ? 'cho_duyet' : 'da_duyet',
    tai_boi: str(r.tai_boi),
    tai_boi_uid: strOrNull(r.tai_boi_uid),
    tai_boi_member: str(r.tai_boi_member),
    tai_luc: str(r.tai_luc),
    duyet_boi: str(r.duyet_boi),
    duyet_luc: strOrNull(r.duyet_luc),
  };
}

// ===== Ngày tháng =====

/** 'YYYY-MM-DD' → [ngày, tháng, năm], hoặc null nếu sai dạng. */
export function parseIsoDate(iso: string | null | undefined): [number, number, number] | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso ?? '');
  if (!m) return null;
  const y = Number(m[1]);
  const mo = Number(m[2]);
  const d = Number(m[3]);
  const date = new Date(Date.UTC(y, mo - 1, d));
  if (date.getUTCFullYear() !== y || date.getUTCMonth() !== mo - 1 || date.getUTCDate() !== d) return null;
  return [d, mo, y];
}

/**
 * Dòng ngày của một sự kiện: "10/3/2025, nhằm ngày 11/2 năm Ất Tỵ (âm lịch)",
 * chỉ có năm thì "Năm 1998", không có gì thì chuỗi rỗng.
 */
export function eventDateLabel(ev: Pick<FamilyEvent, 'ngay' | 'nam'>): string {
  const parts = parseIsoDate(ev.ngay);
  if (parts) {
    const [d, mo, y] = parts;
    const l = solarToLunar(d, mo, y);
    return `${d}/${mo}/${y}, nhằm ngày ${l.day}/${l.month}${l.leap ? ' nhuận' : ''} năm ${canChiNam(l.year)} (âm lịch)`;
  }
  return ev.nam ? `Năm ${ev.nam}` : '';
}

// ===== Sắp xếp, nhóm, tìm =====

function compareEvents(a: FamilyEvent, b: FamilyEvent): number {
  const na = a.nam ?? -Infinity;
  const nb = b.nam ?? -Infinity;
  if (na !== nb) return nb - na;
  const da = a.ngay ?? '';
  const db = b.ngay ?? '';
  if (da !== db) return da < db ? 1 : -1;
  return a.tao_luc < b.tao_luc ? 1 : a.tao_luc > b.tao_luc ? -1 : 0;
}

export function eventMatches(ev: FamilyEvent, query: string): boolean {
  const words = queryWords(query);
  if (words.length === 0) return true;
  const text = foldVietnamese(
    [ev.ten, ev.dia_diem, ev.mo_ta, loaiLabel(ev.loai), ev.nam ?? ''].join(' '),
  );
  return hasAllWords(text, words);
}

export interface EventYearGroup {
  nam: number;
  events: FamilyEvent[];
}

/** Sự kiện (trừ Tư liệu dòng họ) nhóm theo năm, năm mới nhất trước. */
export function groupEventsByYear(events: FamilyEvent[], query = ''): EventYearGroup[] {
  const groups = new Map<number, FamilyEvent[]>();
  for (const ev of [...events].sort(compareEvents)) {
    if (ev.loai === 'tu_lieu' || ev.nam === null || !eventMatches(ev, query)) continue;
    const list = groups.get(ev.nam) ?? [];
    list.push(ev);
    groups.set(ev.nam, list);
  }
  return [...groups.entries()].map(([nam, list]) => ({ nam, events: list }));
}

/** Album Tư liệu dòng họ, xếp theo tên. */
export function tuLieuAlbums(events: FamilyEvent[], query = ''): FamilyEvent[] {
  return events
    .filter((ev) => ev.loai === 'tu_lieu' && eventMatches(ev, query))
    .sort((a, b) => a.ten.localeCompare(b.ten, 'vi'));
}

/** Ảnh của một sự kiện theo thứ tự tải lên. */
export function photosOfEvent(photos: EventPhoto[], eventId: string): EventPhoto[] {
  return photos
    .filter((p) => p.event_id === eventId)
    .sort((a, b) => (a.tai_luc < b.tai_luc ? -1 : a.tai_luc > b.tai_luc ? 1 : 0));
}

/** Số ảnh đã duyệt và ảnh bìa (ảnh đã duyệt đầu tiên) của từng sự kiện. */
export function eventCovers(photos: EventPhoto[]): Map<string, { count: number; cover: EventPhoto | null }> {
  const out = new Map<string, { count: number; cover: EventPhoto | null }>();
  for (const p of [...photos].sort((a, b) => (a.tai_luc < b.tai_luc ? -1 : 1))) {
    if (p.trang_thai !== 'da_duyet') continue;
    const cur = out.get(p.event_id) ?? { count: 0, cover: null };
    cur.count += 1;
    if (!cur.cover) cur.cover = p;
    out.set(p.event_id, cur);
  }
  return out;
}

/** Ảnh đã duyệt có gắn tên người này, mới nhất trước. */
export function photosOfMember(photos: EventPhoto[], memberId: string): EventPhoto[] {
  return photos
    .filter((p) => p.trang_thai === 'da_duyet' && p.nguoi_trong_anh.includes(memberId))
    .sort((a, b) => (a.tai_luc < b.tai_luc ? 1 : a.tai_luc > b.tai_luc ? -1 : 0));
}

// ===== Quyền (bản tính lại ở trình duyệt) =====

export interface AlbumViewer {
  role: 'admin' | 'truong_chi' | 'member' | 'guest';
  /** Mã tài khoản đăng nhập ('' nếu không có). */
  uid: string;
  isShared: boolean;
  /** Người trong (các) chi trưởng chi quản lý. */
  branchIds: Set<string>;
}

export const canCreateEvent = (v: AlbumViewer): boolean =>
  !v.isShared && (v.role === 'admin' || v.role === 'truong_chi');

export const canEditEvent = (ev: FamilyEvent, v: AlbumViewer): boolean =>
  !v.isShared &&
  (v.role === 'admin' || (v.role === 'truong_chi' && v.uid !== '' && ev.tao_boi_uid === v.uid));

export const canUploadPhoto = (v: AlbumViewer): boolean => !v.isShared && v.role !== 'guest';

/** Ảnh của người này tải lên phải chờ duyệt (Thành viên). */
export const uploadNeedsReview = (v: AlbumViewer): boolean => v.role === 'member';

export const canReviewPhoto = (p: EventPhoto, v: AlbumViewer): boolean =>
  !v.isShared &&
  p.trang_thai === 'cho_duyet' &&
  (v.role === 'admin' ||
    (v.role === 'truong_chi' && p.tai_boi_member !== '' && v.branchIds.has(p.tai_boi_member)));

export const canManagePhoto = (p: EventPhoto, v: AlbumViewer): boolean => {
  if (v.isShared || v.role === 'guest') return false;
  if (v.role === 'admin') return true;
  if (v.uid !== '' && p.tai_boi_uid === v.uid && (v.role === 'truong_chi' || p.trang_thai === 'cho_duyet')) {
    return true;
  }
  return canReviewPhoto(p, v);
};

/** Ảnh đang chờ mà người này được duyệt. */
export function photosToReview(photos: EventPhoto[], v: AlbumViewer): EventPhoto[] {
  return photos.filter((p) => canReviewPhoto(p, v));
}

/** Ảnh người này đã gửi, đang chờ duyệt. */
export function myPendingPhotos(photos: EventPhoto[], v: AlbumViewer): EventPhoto[] {
  return photos.filter((p) => p.trang_thai === 'cho_duyet' && v.uid !== '' && p.tai_boi_uid === v.uid);
}

// ===== Kiểm dữ liệu sự kiện (giống hàm save_family_event) =====

export interface EventDraft {
  loai: LoaiSuKien;
  ten: string;
  /** 'YYYY-MM-DD' hoặc ''. */
  ngay: string;
  /** Năm gõ tay ('' nếu chưa gõ). Có ngày thì năm lấy theo ngày. */
  nam: string;
  dia_diem: string;
  mo_ta: string;
}

export const EMPTY_EVENT_DRAFT: EventDraft = {
  loai: 'gio_to',
  ten: '',
  ngay: '',
  nam: '',
  dia_diem: '',
  mo_ta: '',
};

export function draftFromEvent(ev: FamilyEvent): EventDraft {
  return {
    loai: ev.loai,
    ten: ev.ten,
    ngay: ev.ngay ?? '',
    nam: ev.nam ? String(ev.nam) : '',
    dia_diem: ev.dia_diem,
    mo_ta: ev.mo_ta,
  };
}

/** Năm sẽ lưu: theo ngày nếu có, không thì theo ô năm; null nếu trống. */
export function draftYear(d: EventDraft): number | null {
  const parts = parseIsoDate(d.ngay);
  if (parts) return parts[2];
  const t = d.nam.trim();
  return /^\d{1,4}$/.test(t) ? Number(t) : null;
}

/** Câu báo lỗi đầu tiên, hoặc '' nếu lưu được. */
export function eventDraftError(d: EventDraft, currentYear: number): string {
  const ten = d.ten.trim();
  if (!ten) return 'Hãy đặt tên cho sự kiện (vd: Giỗ Tổ năm 2025).';
  if (ten.length > 200) return 'Tên dài quá 200 chữ.';
  if (d.ngay && !parseIsoDate(d.ngay)) return 'Ngày chưa đúng.';
  if (!d.ngay && d.nam.trim() && !/^\d{1,4}$/.test(d.nam.trim())) return 'Năm chỉ gồm chữ số, vd 1998.';
  const nam = draftYear(d);
  if (nam !== null && (nam < 1000 || nam > currentYear + 1)) {
    return `Năm phải từ 1000 đến ${currentYear + 1}.`;
  }
  if (nam === null && d.loai !== 'tu_lieu') return 'Hãy ghi năm diễn ra (không nhớ ngày thì chỉ cần năm).';
  if (d.dia_diem.trim().length > 300) return 'Địa điểm dài quá 300 chữ.';
  if (d.mo_ta.length > 5000) return 'Phần mô tả dài quá 5.000 chữ.';
  return '';
}

/** Câu báo lỗi tiếng Việt từ lỗi máy chủ. */
export function albumErrorMessage(raw: string): string {
  const msg = raw || '';
  if (/Chi Admin hoac truong chi duoc tao/i.test(msg)) return 'Chỉ Admin hoặc trưởng chi được tạo, sửa sự kiện.';
  if (/nguoi tao duoc sua/i.test(msg)) return 'Chỉ Admin hoặc người tạo được sửa sự kiện này.';
  if (/nguoi tao duoc xoa|duoc xoa su kien/i.test(msg)) return 'Chỉ Admin hoặc người tạo được xóa sự kiện này.';
  if (/xoa het anh/i.test(msg)) return 'Sự kiện còn ảnh. Xóa hết ảnh trước, hoặc nhờ Admin xóa.';
  if (/Khong co su kien/i.test(msg)) return 'Sự kiện này không còn nữa (có thể vừa bị xóa). Hãy tải lại trang.';
  if (/Khong co anh/i.test(msg)) return 'Ảnh này không còn nữa (có thể vừa bị xóa).';
  if (/Loai su kien/i.test(msg)) return 'Loại sự kiện chưa đúng.';
  if (/Phai dat ten/i.test(msg)) return 'Hãy đặt tên cho sự kiện.';
  if (/Phai ghi nam/i.test(msg)) return 'Hãy ghi năm diễn ra sự kiện.';
  if (/Nam su kien/i.test(msg)) return 'Năm chưa đúng.';
  if (/dai qua/i.test(msg)) return 'Nội dung dài quá mức cho phép.';
  if (/dung chung/i.test(msg)) return 'Tài khoản dùng chung chỉ xem được, không tải hay sửa ảnh.';
  if (/da co trong album/i.test(msg)) return 'Ảnh này đã có trong album.';
  if (/da tai len kho/i.test(msg)) return 'Tải ảnh lên chưa xong. Hãy thử lại.';
  if (/200 anh dang cho duyet/i.test(msg)) return 'Bạn đã gửi 200 ảnh đang chờ duyệt. Chờ duyệt bớt rồi gửi tiếp.';
  if (/100 nguoi/i.test(msg)) return 'Mỗi ảnh gắn tên tối đa 100 người.';
  if (/khong con trong kho/i.test(msg)) {
    return 'Tệp của ảnh này không còn trong kho (người gửi đã xóa tệp). Hãy từ chối ảnh và nhờ người gửi tải lại.';
  }
  if (/da duoc duyet/i.test(msg)) return 'Ảnh này đã được duyệt rồi.';
  if (/khong duoc duyet/i.test(msg)) return 'Bạn không được duyệt ảnh này (người gửi không thuộc chi của bạn).';
  if (/khong duoc (sua|xoa) anh/i.test(msg)) return 'Bạn không được sửa hoặc xóa ảnh này.';
  if (/Chua dang nhap/i.test(msg)) return 'Bạn cần đăng nhập.';
  if (/family_events|event_photos|function .* does not exist|schema cache|Could not find the function/i.test(msg)) {
    return 'Máy chủ chưa có phần Sự kiện & Album. Admin cần chạy lại supabase/schema.sql trên Supabase.';
  }
  if (/failed to fetch|network|load failed|timeout/i.test(msg)) {
    return 'Không kết nối được máy chủ. Hãy kiểm tra mạng rồi thử lại.';
  }
  return msg || 'Có lỗi, hãy thử lại sau ít phút.';
}

// ===== Tệp trong kho =====

/** Đường dẫn ảnh và bản nhỏ của một lần tải (tên tệp kèm thời gian + ngẫu nhiên). */
export function eventPhotoPaths(eventId: string, stamp: number, rand: string): { url: string; nho: string } {
  const safe = rand.replace(/[^a-z0-9]/gi, '').slice(0, 10) || '0';
  const base = `su-kien/${eventId}/anh-${stamp}-${safe}`;
  return { url: `${base}.jpg`, nho: `${base}-nho.jpg` };
}

/** Cỡ ảnh khi tải lên: ảnh xem lớn và bản nhỏ cho lưới. */
export const ANH_LON_PX = 1600;
export const ANH_NHO_PX = 480;

// ===== Dung lượng kho =====

/** Gói miễn phí của Supabase cho kho tệp khoảng 1 GB. */
export const KHO_GIOI_HAN_BYTE = 1024 * 1024 * 1024;

export function formatBytes(n: number): string {
  if (!Number.isFinite(n) || n <= 0) return '0 KB';
  const fmt = (x: number, digits: number) =>
    x.toLocaleString('vi-VN', { maximumFractionDigits: digits, minimumFractionDigits: 0 });
  if (n >= 1024 ** 3) return `${fmt(n / 1024 ** 3, 1)} GB`;
  if (n >= 1024 ** 2) return `${fmt(n / 1024 ** 2, 0)} MB`;
  return `${fmt(Math.max(1, n / 1024), 0)} KB`;
}

/** 'ok' | 'gan_day' (từ 80%) | 'day' (từ 95%). */
export function storageLevel(bytes: number, limit = KHO_GIOI_HAN_BYTE): 'ok' | 'gan_day' | 'day' {
  const ratio = bytes / limit;
  if (ratio >= 0.95) return 'day';
  if (ratio >= 0.8) return 'gan_day';
  return 'ok';
}
