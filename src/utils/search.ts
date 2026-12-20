// Tìm kiếm dùng chung cho mọi ô tìm trong app.
//
// - Không cần gõ dấu: "nguyen van an" khớp "NGUYỄN VĂN AN".
// - Không cần gõ đủ, đúng thứ tự: "nguyen an" khớp "Nguyễn Văn An",
//   "an 1950" khớp người tên An sinh năm 1950 (mỗi từ gõ vào chỉ cần có mặt).
// - Gõ có dấu vẫn được; khi xếp kết quả, người khớp đúng dấu đứng trước.

/**
 * Bỏ dấu tiếng Việt, chữ thường, gộp khoảng trắng. "Ð/ð" (U+00D0, U+00F0:
 * trông y hệt Đ, hay gặp trong chữ chuyển mã cũ, chữ nhận dạng từ ảnh) cũng
 * thành "d" như "Đ/đ".
 */
export function foldVietnamese(s: string | null | undefined): string {
  return String(s ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[đð]/g, 'd')
    .replace(/[ĐÐ]/g, 'D')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

/** Các từ của câu tìm (đã bỏ dấu). Câu rỗng = mảng rỗng. */
export function queryWords(query: string | null | undefined): string[] {
  const q = foldVietnamese(query);
  return q ? q.split(' ') : [];
}

/** Chuỗi (đã bỏ dấu) có chứa đủ mọi từ tìm không. Không có từ nào = khớp. */
export function hasAllWords(foldedText: string, words: string[]): boolean {
  return words.every((w) => foldedText.includes(w));
}

/**
 * Câu tìm có khớp với các ô dữ liệu không (gộp các ô lại rồi so).
 * Câu tìm rỗng = khớp tất cả.
 */
export function matchesQuery(
  query: string | null | undefined,
  ...fields: (string | number | null | undefined)[]
): boolean {
  const words = queryWords(query);
  if (words.length === 0) return true;
  return hasAllWords(foldVietnamese(fields.map((f) => String(f ?? '')).join(' ')), words);
}

/** Chữ thường giữ dấu, gộp khoảng trắng: để biết người dùng gõ đúng dấu. */
function lowerKeepMarks(s: string | null | undefined): string {
  return String(s ?? '')
    .normalize('NFC')
    .toLocaleLowerCase('vi-VN')
    .replace(/\s+/g, ' ')
    .trim();
}

export interface PersonSearchFields {
  ho_ten: string;
  ten_khac?: string;
}

/** Mỗi từ tìm là đầu (hoặc trọn) một chữ trong chuỗi: "an" khớp "An", "Anh", không khớp "Lan". */
function wordsAtWordStart(foldedText: string, words: string[]): boolean {
  const parts = foldedText.split(/[^a-z0-9]+/).filter(Boolean);
  return words.every((w) => parts.some((part) => part.startsWith(w)));
}

/**
 * Tìm người, xếp người khớp tên lên trước:
 *   0–1. họ tên có mọi từ đã gõ ở đầu chữ ("an" → An, Anh);
 *   2.   họ tên chứa mọi từ ở giữa chữ ("an" → Lan, Thanh);
 *   3–4. như trên nhưng nhờ thêm tên khác (húy, tự…);
 *   5.   khớp nhờ các ô khác (`extra`: mã, năm sinh, ngày giỗ, ghi chú…).
 * Cùng mức, người gõ đúng dấu ("Án" → ÁN) đứng trước; rồi giữ thứ tự gốc.
 */
export function searchPeople<T extends PersonSearchFields>(
  people: T[],
  query: string | null | undefined,
  extra: (p: T) => (string | number | null | undefined)[] = () => [],
  limit = Number.POSITIVE_INFINITY,
): T[] {
  const words = queryWords(query);
  if (words.length === 0) return [];
  const exact = lowerKeepMarks(query);
  const ranked: { p: T; rank: number; i: number }[] = [];
  people.forEach((p, i) => {
    const name = foldVietnamese(p.ho_ten);
    const both = `${name} ${foldVietnamese(p.ten_khac)}`;
    let rank: number;
    if (wordsAtWordStart(name, words)) rank = 1;
    else if (hasAllWords(name, words)) rank = 2;
    else if (wordsAtWordStart(both, words)) rank = 3;
    else if (hasAllWords(both, words)) rank = 4;
    else if (hasAllWords(`${both} ${foldVietnamese(extra(p).map((f) => String(f ?? '')).join(' '))}`, words)) rank = 5;
    else return;
    // Gõ đúng dấu: xếp trên người cùng mức nhưng khác dấu.
    if (rank <= 4 && (lowerKeepMarks(p.ho_ten).includes(exact) || lowerKeepMarks(p.ten_khac).includes(exact))) {
      rank -= 0.5;
    }
    ranked.push({ p, rank, i });
  });
  ranked.sort((a, b) => a.rank - b.rank || a.i - b.i);
  return ranked.slice(0, limit).map((r) => r.p);
}

// Các chữ có dấu ứng với một chữ không dấu (cả hoa lẫn thường).
const MARKED: Record<string, string> = {
  a: 'aàáảãạăằắẳẵặâầấẩẫậAÀÁẢÃẠĂẰẮẲẴẶÂẦẤẨẪẬ',
  e: 'eèéẻẽẹêềếểễệEÈÉẺẼẸÊỀẾỂỄỆ',
  i: 'iìíỉĩịIÌÍỈĨỊ',
  o: 'oòóỏõọôồốổỗộơờớởỡợOÒÓỎÕỌÔỒỐỔỖỘƠỜỚỞỠỢ',
  u: 'uùúủũụưừứửữựUÙÚỦŨỤƯỪỨỬỮỰ',
  y: 'yỳýỷỹỵYỲÝỶỸỴ',
  d: 'dđDĐ',
};

/**
 * Mẫu regex (Postgres `~*`) khớp một từ đã bỏ dấu với chữ có dấu bất kỳ, để
 * lọc trên máy chủ mà không cần gõ dấu: "bay" khớp "Bảy", "Bày", "BAY".
 */
export function accentInsensitivePattern(foldedWord: string): string {
  return [...foldedWord]
    .map((ch) => (MARKED[ch] ? `[${MARKED[ch]}]` : ch.replace(/[\\^$.|?*+()[\]{}]/g, '\\$&')))
    .join('');
}
