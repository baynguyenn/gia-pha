/**
 * Trang đầu đơn giản (cho các cụ): ngày hôm nay dương và âm lịch, ô tìm
 * người to, giỗ sắp tới, sáu ô việc hay dùng; các công cụ khác ở "Thêm".
 * Có mở trang này mỗi lần vào hay không: lưu trên từng máy.
 */
import { solarToLunar } from './lunar.ts';
import { canChiNam, tenThangAm } from './vanKhan.ts';

export const LS_TRANG_DAU = 'gia_pha_trang_dau_v1';

const THU = ['Chủ nhật', 'Thứ Hai', 'Thứ Ba', 'Thứ Tư', 'Thứ Năm', 'Thứ Sáu', 'Thứ Bảy'];

/** "Thứ Hai, 21/12/2026". */
export function ngayDuongText(d: Date): string {
  return `${THU[d.getDay()]}, ${d.getDate()}/${d.getMonth() + 1}/${d.getFullYear()}`;
}

/** "Mùng 2 tháng Mười Một năm Bính Ngọ" (tháng nhuận ghi "nhuận"). */
export function ngayAmText(d: Date): string {
  const l = solarToLunar(d.getDate(), d.getMonth() + 1, d.getFullYear());
  const ngay = l.day <= 10 ? `Mùng ${l.day}` : `Ngày ${l.day}`;
  return `${ngay} tháng ${tenThangAm(l.month)}${l.leap ? ' nhuận' : ''} năm ${canChiNam(l.year)}`;
}

/**
 * Mở trang đầu khi vào app không. Máy đã chọn thì theo máy; chưa chọn thì
 * Admin, trưởng chi vào thẳng cây (hay làm việc), còn lại mở trang đầu.
 */
export function moTrangDauKhiVao(saved: string | null, role: string): boolean {
  if (saved === '1') return true;
  if (saved === '0') return false;
  return role !== 'admin' && role !== 'truong_chi';
}

/**
 * Có nút / trang Trang đầu không. Gia phả trống vẫn có (ngày âm, lịch giỗ,
 * văn khấn, tin họ vẫn dùng được; trang báo "chưa có người"), chỉ ẩn lúc
 * đang tải lần đầu để không báo nhầm là trống.
 */
export function coTrangDau(dangTai: boolean, soNguoi: number): boolean {
  return soNguoi > 0 || !dangTai;
}
