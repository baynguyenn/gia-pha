import type { Member } from '../types/genealogy';

// Danh hiệu dùng chung cho thống kê, bộ lọc và bản in — mọi nơi đếm phải
// gọi cùng một hàm để các con số khớp nhau.

/**
 * Người được ghi là liệt sỹ: ô "Giải thưởng / Danh hiệu" hoặc ô "Ghi chú" có
 * chữ "liệt sỹ" / "liệt sĩ" (không phân biệt hoa thường, chấp nhận cả chữ
 * gõ dạng tổ hợp dấu và nhiều dấu cách).
 */
export function isLietSy(m: Pick<Member, 'giai_thuong' | 'ghi_chu'>): boolean {
  const text = `${m.giai_thuong ?? ''} ${m.ghi_chu ?? ''}`.normalize('NFC').toUpperCase();
  return /LIỆT\s+S[ỸĨ]/u.test(text);
}
