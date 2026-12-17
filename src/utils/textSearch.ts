/**
 * Tìm kiếm không dấu dùng chung cho mọi ô tìm trong app.
 * Gõ "nguyen van tho" hay "Nguyễn Thọ" đều ra "NGUYỄN VĂN THỌ": bỏ dấu, không
 * phân biệt hoa thường, mỗi từ gõ vào chỉ cần có mặt ở đâu đó trong các ô.
 */

/** Bỏ dấu tiếng Việt, chữ thường, bỏ khoảng trắng hai đầu. */
export function foldVietnamese(s: string): string {
  return s
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .toLowerCase()
    .trim();
}

/** Tách chuỗi tìm thành các từ đã bỏ dấu; rỗng khi không gõ gì. */
export function searchWords(query: string): string[] {
  const q = foldVietnamese(query);
  return q ? q.split(/\s+/) : [];
}

/** Mọi từ đều có trong `foldedText` (đã qua foldVietnamese). Không có từ nào thì khớp. */
export function matchesWords(foldedText: string, words: readonly string[]): boolean {
  return words.every((w) => foldedText.includes(w));
}

/** Gõ `query` có khớp các ô `fields` không (không dấu, mọi từ đều phải có). */
export function matchesSearch(query: string, ...fields: (string | null | undefined)[]): boolean {
  const words = searchWords(query);
  if (words.length === 0) return true;
  return matchesWords(foldVietnamese(fields.map((f) => f ?? '').join(' ')), words);
}
