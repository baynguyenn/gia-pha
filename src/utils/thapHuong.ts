/**
 * Thắp hương tưởng niệm người đã khuất (bảng memorial_incense trong
 * supabase/schema.sql, mục 1.22 và 5.17): kiểu dữ liệu, chuẩn hóa kết quả từ
 * máy chủ, câu báo lỗi tiếng Việt, và bản lưu trong trình duyệt cho bản chạy
 * thử (chưa nối máy chủ). Mỗi người thắp cho một cụ tối đa một nén mỗi ngày
 * (ngày giờ Việt Nam); thắp lại trong ngày thì sửa lời.
 */

/** Độ dài tối đa của lời tưởng nhớ, khớp hàm light_incense. */
export const LOI_TOI_DA = 200;
/** Số lời tưởng nhớ mới nhất hiện ra, khớp hàm memorial_incense. */
export const SO_LOI_HIEN = 30;

export interface LoiTuongNho {
  id: string;
  loi: string;
  boi: string;
  luc: string;
  /** Người đang xem xóa được lời này (người viết, Admin, trưởng chi của chi đó). */
  xoa_duoc: boolean;
}

export interface ThapHuong {
  /** Tổng số nén hương đã thắp cho người này. */
  tong: number;
  /** Số nén thắp hôm nay. */
  hom_nay: number;
  /** Người đang xem đã thắp hôm nay chưa. */
  da_thap: boolean;
  /** Lời của người đang xem hôm nay ('' nếu chưa thắp hoặc không ghi lời). */
  loi_cua_toi: string;
  loi: LoiTuongNho[];
}

export const THAP_HUONG_TRONG: ThapHuong = { tong: 0, hom_nay: 0, da_thap: false, loi_cua_toi: '', loi: [] };

const soNguyen = (v: unknown) => {
  const n = typeof v === 'number' ? v : typeof v === 'string' ? Number(v) : NaN;
  return Number.isFinite(n) && n > 0 ? Math.floor(n) : 0;
};
const chuoi = (v: unknown) => (typeof v === 'string' ? v : '');

/** Kết quả hàm memorial_incense / light_incense / clear_incense_message → ThapHuong. */
export function toThapHuong(data: unknown): ThapHuong {
  if (!data || typeof data !== 'object') return THAP_HUONG_TRONG;
  const d = data as Record<string, unknown>;
  const loi = Array.isArray(d.loi) ? d.loi : [];
  return {
    tong: soNguyen(d.tong),
    hom_nay: soNguyen(d.hom_nay),
    da_thap: d.da_thap === true,
    loi_cua_toi: chuoi(d.loi_cua_toi),
    loi: loi
      .filter((x): x is Record<string, unknown> => Boolean(x) && typeof x === 'object')
      .map((x) => ({
        id: String(x.id ?? ''),
        loi: chuoi(x.loi),
        boi: chuoi(x.boi),
        luc: chuoi(x.luc),
        xoa_duoc: x.xoa_duoc === true,
      }))
      .filter((x) => x.id && x.loi),
  };
}

/** Lời tưởng nhớ gọn: bỏ khoảng trắng thừa, xuống dòng thành dấu cách (như máy chủ). */
export function chuanLoi(s: string): string {
  return s.replace(/\s+/g, ' ').trim();
}

/** Ngày hôm nay theo giờ Việt Nam (UTC+7), dạng YYYY-MM-DD, như incense_today(). */
export function ngayVN(now: Date = new Date()): string {
  return new Date(now.getTime() + 7 * 3600 * 1000).toISOString().slice(0, 10);
}

/** "12 nén hương" / "Chưa có ai thắp hương". */
export function cauSoNen(t: ThapHuong): string {
  if (t.tong === 0) return 'Chưa có ai thắp hương';
  const homNay = t.hom_nay > 0 ? ` · hôm nay ${t.hom_nay.toLocaleString('vi-VN')}` : '';
  return `Đã có ${t.tong.toLocaleString('vi-VN')} nén hương${homNay}`;
}

/** Lỗi từ database (câu không dấu) → câu tiếng Việt cho người dùng. */
export function thapHuongErrorMessage(message: string): string {
  const m = message || '';
  if (/dung chung/i.test(m)) return 'Tài khoản dùng chung chỉ xem được, không thắp hương được. Hãy đăng nhập tài khoản riêng.';
  if (/Chua dang nhap/i.test(m)) return 'Cần đăng nhập (tài khoản đã được duyệt) để thắp hương.';
  if (/da khuat/i.test(m)) return 'Chỉ thắp hương cho người đã khuất có trên gia phả.';
  if (/dai qua/i.test(m)) return `Lời tưởng nhớ dài quá ${LOI_TOI_DA} chữ. Hãy viết ngắn lại.`;
  if (/100 nen/i.test(m)) return 'Hôm nay bạn đã thắp 100 nén hương. Mai thắp tiếp nhé.';
  if (/khong duoc xoa/i.test(m)) return 'Bạn không được xóa lời này.';
  if (/Khong co loi/i.test(m)) return 'Lời này đã được xóa.';
  if (/memorial_incense|light_incense|clear_incense|PGRST202|Could not find the function|does not exist/i.test(m)) {
    return 'Máy chủ chưa có phần Thắp hương. Admin cần chạy lại supabase/schema.sql trên Supabase.';
  }
  if (/Failed to fetch|NetworkError|Load failed/i.test(m)) return 'Mất mạng nên chưa thắp được. Kiểm tra mạng rồi bấm lại.';
  return `Chưa thắp được (${m}). Thử lại sau ít phút.`;
}

// ---------------------------------------------------------------------
// Bản chạy thử: lưu trong trình duyệt (chỉ máy này thấy).
// ---------------------------------------------------------------------

export const LOCAL_KEY = 'gia-pha-thap-huong-v1';

/** Một nén hương lưu trên máy. */
export interface NenCuc {
  id: string;
  member_id: string;
  ngay: string;
  loi: string;
  luc: string;
}

/** Đọc danh sách nén hương đã lưu trên máy (hỏng thì coi như trống). */
export function docCuc(raw: string | null): NenCuc[] {
  if (!raw) return [];
  try {
    const arr = JSON.parse(raw);
    if (!Array.isArray(arr)) return [];
    return arr
      .filter((x) => x && typeof x === 'object' && typeof x.id === 'string' && typeof x.member_id === 'string')
      .map((x) => ({
        id: x.id,
        member_id: x.member_id,
        ngay: chuoi(x.ngay),
        loi: chuanLoi(chuoi(x.loi)).slice(0, LOI_TOI_DA),
        luc: chuoi(x.luc),
      }));
  } catch {
    return [];
  }
}

/** Tóm tắt như hàm memorial_incense, trên dữ liệu lưu ở máy (người xem là chủ máy). */
export function tomTatCuc(rows: NenCuc[], memberId: string, now: Date = new Date(), boi = 'Bạn (trên máy này)'): ThapHuong {
  const homNay = ngayVN(now);
  const cua = rows.filter((r) => r.member_id === memberId);
  const mine = cua.find((r) => r.ngay === homNay);
  return {
    tong: cua.length,
    hom_nay: cua.filter((r) => r.ngay === homNay).length,
    da_thap: Boolean(mine),
    loi_cua_toi: mine?.loi ?? '',
    loi: cua
      .filter((r) => r.loi)
      .sort((a, b) => b.luc.localeCompare(a.luc))
      .slice(0, SO_LOI_HIEN)
      .map((r) => ({ id: r.id, loi: r.loi, boi, luc: r.luc, xoa_duoc: true })),
  };
}

/** Thắp một nén (đã thắp hôm nay thì chỉ sửa lời nếu có lời mới). Trả danh sách mới. */
export function thapCuc(rows: NenCuc[], memberId: string, loi: string, now: Date = new Date()): NenCuc[] {
  const sach = chuanLoi(loi);
  if (sach.length > LOI_TOI_DA) throw new Error('Loi tuong nho dai qua 200 ky tu');
  const homNay = ngayVN(now);
  const i = rows.findIndex((r) => r.member_id === memberId && r.ngay === homNay);
  if (i >= 0) {
    if (!sach) return rows;
    return rows.map((r, k) => (k === i ? { ...r, loi: sach } : r));
  }
  const id = `cuc-${now.getTime().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
  return [...rows, { id, member_id: memberId, ngay: homNay, loi: sach, luc: now.toISOString() }];
}

/** Xóa lời của một nén (nén vẫn tính). */
export function xoaLoiCuc(rows: NenCuc[], id: string): NenCuc[] {
  return rows.map((r) => (r.id === id ? { ...r, loi: '' } : r));
}
