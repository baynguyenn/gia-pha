// Các hàm xử lý một ô CSV. Tệp này không import gì để dùng được ở mọi nơi
// (xuất gia phả, xuất lịch sử thay đổi) và nạp thẳng trong bài kiểm thử.

/**
 * Chặn "công thức trong ô" khi mở tệp bằng Excel: ô bắt đầu bằng = hoặc @
 * (hoặc + / - mà không phải số, số điện thoại) có thể bị Excel chạy như
 * công thức. Thêm dấu nháy đơn ở đầu để Excel coi là chữ; khi nhập lại,
 * csvUnguard bỏ dấu nháy đó nên dữ liệu không đổi. Ô vốn bắt đầu bằng dấu
 * nháy cũng được thêm một dấu, để lúc nhập lại bỏ đi vẫn ra đúng chữ cũ.
 */
export function csvGuard(text: string): string {
  if (/^[=@\t\r']/.test(text)) return `'${text}`;
  if (/^[+-]/.test(text) && !/^[+-][\d\s.,()]*$/.test(text)) return `'${text}`;
  return text;
}

/** Bỏ dấu nháy đơn ở đầu ô (dấu do csvGuard hoặc do Excel thêm để đánh dấu "đây là chữ"). */
export function csvUnguard(text: string): string {
  return text.startsWith("'") ? text.slice(1) : text;
}

/** Một ô CSV: số giữ nguyên, chữ thì chặn công thức và bọc nháy kép khi cần. */
export function csvEscape(value: string | number | null | undefined): string {
  const s = typeof value === 'number' ? String(value) : csvGuard(String(value ?? ''));
  if (/[",\n\r]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
  return s;
}
