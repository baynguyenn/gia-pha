/**
 * Tộc ước: lệ họ thành văn, chia từng điều, có dòng ghi buổi họp họ đã thông
 * qua. Viết bằng chữ thường như bài Lịch sử dòng họ (dòng "#" là tiêu đề
 * chương, dòng "-" là gạch đầu dòng); đoạn bắt đầu bằng "Điều 1." được in đậm
 * phần số điều. Database: bảng clan_rules (supabase/schema.sql, mục 1.21).
 */
import { normalizeHistory, type FamilyHistory } from './lichSu';

/** Giới hạn độ dài, khớp hàm save_clan_rules trong schema.sql. */
export const TOC_UOC_MAX = 20000;
export const THONG_QUA_MAX = 300;
export const TOC_UOC_SO_BAN = 30;

export interface ClanRules extends FamilyHistory {
  /** "Họp họ ngày 10/3/2027 (mùng 10 tháng Hai năm Đinh Mùi) thông qua". */
  thong_qua: string;
}

export const EMPTY_RULES: ClanRules = { id: null, noi_dung: '', thong_qua: '', luu_boi: '', luu_luc: null };

/** Bản mẫu để trưởng họ sửa theo lệ của họ mình, rồi đưa ra họp họ thông qua. */
export const TOC_UOC_MAU = [
  '# Chương I. Quy định chung',
  'Điều 1. Tộc ước này ghi các lệ của dòng họ, để con cháu các chi cùng giữ, cùng làm.',
  '',
  'Điều 2. Con cháu trong họ gồm con cháu nội, con cháu ngoại, các bà, các mẹ là dâu và các ông, các anh là rể của họ.',
  '',
  '# Chương II. Thờ cúng tổ tiên',
  'Điều 3. Giỗ Tổ họ vào ngày ... tháng ... âm lịch hằng năm, tại nhà thờ họ. Mỗi chi cử người về dự và góp cỗ theo phân công của trưởng họ.',
  '',
  'Điều 4. Nhà thờ họ, mộ tổ do trưởng họ trông coi. Việc tu sửa lớn phải bàn ở buổi họp họ.',
  '',
  '# Chương III. Quỹ họ, khuyến học',
  'Điều 5. Mỗi suất đinh đóng góp ... đồng mỗi năm vào quỹ họ. Thu chi quỹ được công khai ở buổi họp họ và trên trang gia phả.',
  '',
  'Điều 6. Con cháu đỗ đại học, đạt giải, có học vị được họ khen thưởng và ghi vào bảng vàng khuyến học.',
  '',
  '# Chương IV. Hiếu hỷ, gia phả',
  'Điều 7. Trong họ có người mất, trưởng chi báo tin cho cả họ; họ cử người đến viếng. Cụ cao tuổi được họ mừng thọ ở các mốc 70, 75, 80, 85, 90 và từ 100 tuổi.',
  '',
  'Điều 8. Gia đình có người sinh, mất, cưới hỏi báo cho trưởng chi trong vòng một tháng để ghi vào gia phả.',
  '',
  'Điều 9. Con cháu trong họ không kết hôn với nhau trong phạm vi ... đời. Theo Luật Hôn nhân và gia đình, cấm kết hôn giữa những người cùng dòng máu về trực hệ và giữa những người có họ trong phạm vi ba đời.',
  '',
  '# Chương V. Thi hành',
  'Điều 10. Tộc ước có hiệu lực từ ngày họp họ thông qua. Sửa đổi, bổ sung phải được buổi họp họ đồng ý.',
].join('\n');

const DIEU = /^(Điều\s+\d+[a-zđ]?\s*[.:])\s*(.*)$/iu;

/** Tách "Điều 3. Giỗ Tổ…" thành phần số điều (in đậm) và phần còn lại. */
export function tachDieu(line: string): { dau: string; con: string } | null {
  const m = DIEU.exec(line.trim());
  return m ? { dau: m[1].replace(/\s+/g, ' '), con: m[2] } : null;
}

/** Dòng "Chương II. Hôn nhân" (viết thường, không dùng dấu #): in đậm như tiêu đề nhỏ. */
export function laChuong(line: string): boolean {
  return /^[Cc]hương\s+(?:[IVXLCDM]+|\d+)(?=$|[\s.:,)])/u.test(line.trim());
}

/** Số điều trong tộc ước (để hiện "gồm 10 điều"). */
export function demDieu(text: string): number {
  return normalizeHistory(text)
    .split('\n')
    .filter((l) => DIEU.test(l.trim())).length;
}

/** Lỗi từ database (câu không dấu) → câu tiếng Việt cho người dùng. */
export function tocUocErrorMessage(message: string): string {
  const m = message || '';
  if (/Chi Admin duoc sua/i.test(m)) return 'Chỉ Admin (trưởng họ) được sửa tộc ước.';
  if (/Chi Admin xem duoc/i.test(m)) return 'Chỉ Admin (trưởng họ) xem được các bản đã lưu.';
  if (/thong qua dai qua/i.test(m)) return `Dòng "thông qua" dài quá ${THONG_QUA_MAX} ký tự.`;
  if (/dai qua/i.test(m)) return `Tộc ước dài quá ${TOC_UOC_MAX.toLocaleString('vi-VN')} ký tự. Hãy rút gọn bớt rồi lưu lại.`;
  if (/clan_rules|PGRST202|Could not find the function|does not exist/i.test(m)) {
    return 'Máy chủ chưa có phần Tộc ước. Admin cần chạy lại supabase/schema.sql rồi 101_quy_ho.sql trên Supabase.';
  }
  if (/Failed to fetch|NetworkError|Load failed/i.test(m)) return 'Mất mạng nên chưa lưu được. Kiểm tra mạng rồi bấm Lưu lại.';
  return `Chưa lưu được (${m}). Thử lại sau ít phút.`;
}

export function toClanRules(data: unknown): ClanRules {
  if (!data || typeof data !== 'object') return EMPTY_RULES;
  const d = data as Partial<ClanRules>;
  return {
    id: typeof d.id === 'number' ? d.id : null,
    noi_dung: typeof d.noi_dung === 'string' ? d.noi_dung : '',
    thong_qua: typeof d.thong_qua === 'string' ? d.thong_qua : '',
    luu_boi: typeof d.luu_boi === 'string' ? d.luu_boi : '',
    luu_luc: typeof d.luu_luc === 'string' ? d.luu_luc : null,
  };
}

// ---------------------------------------------------------------------
// Bản chạy thử (không có máy chủ): lưu trong trình duyệt, giữ 30 bản.
// ---------------------------------------------------------------------
export const LOCAL_RULES_KEY = 'gia-pha:toc-uoc';

type StorageLike = Pick<Storage, 'getItem' | 'setItem'>;

export function loadLocalRulesVersions(storage: StorageLike): ClanRules[] {
  try {
    const parsed: unknown = JSON.parse(storage.getItem(LOCAL_RULES_KEY) || '[]');
    return Array.isArray(parsed) ? parsed.map(toClanRules) : [];
  } catch {
    return [];
  }
}

export function saveLocalRules(
  storage: StorageLike,
  text: string,
  thongQua: string,
  by: string,
  now = new Date(),
): ClanRules {
  const clean = normalizeHistory(text);
  const tq = thongQua.trim();
  if (clean.length > TOC_UOC_MAX) throw new Error(tocUocErrorMessage('dai qua'));
  if (tq.length > THONG_QUA_MAX) throw new Error(tocUocErrorMessage('thong qua dai qua'));
  const versions = loadLocalRulesVersions(storage);
  const latest = versions[0];
  if ((latest && latest.noi_dung === clean && latest.thong_qua === tq) || (!latest && clean === '' && tq === '')) {
    return latest ?? EMPTY_RULES;
  }
  const row: ClanRules = { id: (latest?.id ?? 0) + 1, noi_dung: clean, thong_qua: tq, luu_boi: by, luu_luc: now.toISOString() };
  storage.setItem(LOCAL_RULES_KEY, JSON.stringify([row, ...versions].slice(0, TOC_UOC_SO_BAN)));
  return row;
}
