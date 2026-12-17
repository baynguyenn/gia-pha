/**
 * Bài "Lịch sử dòng họ": dạng chữ thường, không HTML. Quy ước viết đơn giản
 * để người lớn tuổi gõ trên điện thoại vẫn trình bày được:
 *   - dòng bắt đầu bằng "#" là tiêu đề mục;
 *   - dòng bắt đầu bằng "-", "*" hoặc "•" là một gạch đầu dòng;
 *   - để trống một dòng giữa hai đoạn.
 * Database: bảng family_history (supabase/schema.sql, mục 1.14).
 */

/** Giới hạn độ dài, khớp hàm save_family_history trong schema.sql. */
export const LICH_SU_MAX = 30000;

/** Số bản đã lưu được giữ lại (khớp schema.sql). */
export const LICH_SU_SO_BAN = 30;

export interface FamilyHistory {
  id: number | null;
  noi_dung: string;
  luu_boi: string;
  luu_luc: string | null;
}

export const EMPTY_HISTORY: FamilyHistory = { id: null, noi_dung: '', luu_boi: '', luu_luc: null };

export type HistoryBlock =
  | { kind: 'heading'; text: string }
  | { kind: 'paragraph'; lines: string[] }
  | { kind: 'list'; items: string[] };

/** Dàn ý gợi ý cho trưởng họ khi bắt đầu viết. */
export const LICH_SU_GOI_Y = [
  '# Nguồn gốc dòng họ',
  'Cụ tổ là ai, từ đâu đến, về đây vào khoảng năm nào. Gia phả cũ (nếu có) do ai giữ.',
  '',
  '# Quê gốc và nơi sinh sống',
  'Làng, xã gốc của họ; các nơi con cháu sinh sống ngày nay.',
  '',
  '# Nhà thờ họ và mộ tổ',
  '- Nhà thờ họ ở đâu, xây năm nào, tu sửa những lần nào.',
  '- Mộ cụ tổ ở đâu.',
  '',
  '# Các chi, các ngành',
  'Họ chia thành mấy chi, mỗi chi bắt đầu từ cụ nào.',
  '',
  '# Người có công với dòng họ',
  '',
  '# Lệ họ',
  '- Ngày giỗ tổ, ngày họp họ.',
  '- Quỹ họ, khuyến học.',
].join('\n');

const HEADING = /^#+\s*(.*)$/;
const BULLET = /^[-*•]\s+(.*)$/;

/** Đổi xuống dòng về \n và bỏ khoảng trắng cuối bài (giống hàm lưu trên máy chủ). */
export function normalizeHistory(text: string): string {
  return text.replace(/\r\n?/g, '\n').replace(/\s+$/, '');
}

/** Tách bài thành các khối để hiển thị (React tự thoát ký tự, không dùng HTML). */
export function parseHistory(text: string): HistoryBlock[] {
  const blocks: HistoryBlock[] = [];
  let paragraph: string[] = [];
  let list: string[] = [];
  const flush = () => {
    if (paragraph.length) blocks.push({ kind: 'paragraph', lines: paragraph });
    if (list.length) blocks.push({ kind: 'list', items: list });
    paragraph = [];
    list = [];
  };
  for (const raw of normalizeHistory(text).split('\n')) {
    const line = raw.trim();
    if (!line) {
      flush();
      continue;
    }
    const heading = line.match(HEADING);
    if (heading) {
      flush();
      if (heading[1].trim()) blocks.push({ kind: 'heading', text: heading[1].trim() });
      continue;
    }
    const bullet = line.match(BULLET);
    if (bullet) {
      if (paragraph.length) {
        blocks.push({ kind: 'paragraph', lines: paragraph });
        paragraph = [];
      }
      list.push(bullet[1].trim());
      continue;
    }
    if (list.length) {
      blocks.push({ kind: 'list', items: list });
      list = [];
    }
    paragraph.push(line);
  }
  flush();
  return blocks;
}

/** Lỗi từ database (câu không dấu) → câu tiếng Việt cho người dùng. */
export function historyErrorMessage(message: string): string {
  const m = message || '';
  if (/Chi Admin duoc sua/i.test(m)) return 'Chỉ Admin (trưởng họ) được sửa lịch sử dòng họ.';
  if (/Chi Admin xem duoc/i.test(m)) return 'Chỉ Admin (trưởng họ) xem được các bản đã lưu.';
  if (/dai qua/i.test(m)) return `Bài dài quá ${LICH_SU_MAX.toLocaleString('vi-VN')} ký tự. Hãy rút gọn bớt rồi lưu lại.`;
  if (/family_history|PGRST202|Could not find the function|does not exist/i.test(m)) {
    return 'Máy chủ chưa có phần Lịch sử dòng họ. Admin cần chạy lại supabase/schema.sql rồi 101_quy_ho.sql trên Supabase.';
  }
  if (/Failed to fetch|NetworkError|Load failed/i.test(m)) return 'Mất mạng nên chưa lưu được. Kiểm tra mạng rồi bấm Lưu lại.';
  return `Chưa lưu được (${m}). Thử lại sau ít phút.`;
}

/** "Trưởng họ, 18/12/2026" cho dòng "Cập nhật". */
export function describeSaved(h: Pick<FamilyHistory, 'luu_boi' | 'luu_luc'>): string {
  const parts: string[] = [];
  if (h.luu_boi) parts.push(h.luu_boi);
  if (h.luu_luc) {
    const d = new Date(h.luu_luc);
    if (!Number.isNaN(d.getTime())) parts.push(d.toLocaleDateString('vi-VN'));
  }
  return parts.join(', ');
}

// ---------------------------------------------------------------------
// Bản chạy thử (không có máy chủ): lưu trong trình duyệt, cũng giữ 30 bản.
// ---------------------------------------------------------------------
export const LOCAL_HISTORY_KEY = 'gia-pha:lich-su-dong-ho';

type StorageLike = Pick<Storage, 'getItem' | 'setItem'>;

export function loadLocalVersions(storage: StorageLike): FamilyHistory[] {
  try {
    const parsed: unknown = JSON.parse(storage.getItem(LOCAL_HISTORY_KEY) || '[]');
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (v): v is FamilyHistory => Boolean(v) && typeof (v as FamilyHistory).noi_dung === 'string',
    );
  } catch {
    return [];
  }
}

export function loadLocalHistory(storage: StorageLike): FamilyHistory {
  return loadLocalVersions(storage)[0] ?? EMPTY_HISTORY;
}

export function saveLocalHistory(storage: StorageLike, text: string, by: string, now = new Date()): FamilyHistory {
  const clean = normalizeHistory(text);
  if (clean.length > LICH_SU_MAX) throw new Error(historyErrorMessage('dai qua'));
  const versions = loadLocalVersions(storage);
  const latest = versions[0];
  if ((latest && latest.noi_dung === clean) || (!latest && clean === '')) return latest ?? EMPTY_HISTORY;
  const row: FamilyHistory = {
    id: (latest?.id ?? 0) + 1,
    noi_dung: clean,
    luu_boi: by,
    luu_luc: now.toISOString(),
  };
  storage.setItem(LOCAL_HISTORY_KEY, JSON.stringify([row, ...versions].slice(0, LICH_SU_SO_BAN)));
  return row;
}
