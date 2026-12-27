import type { Member } from '../types/genealogy';
import { foldVietnamese } from './search';

// Bảng vàng khuyến học: gom người có học hàm, học vị, giải thưởng thành các
// nhóm theo thứ tự Học hàm → Học vị → Giải thưởng. Hàm thuần, không đụng dữ liệu.
// Dùng foldVietnamese (utils/search) để so chữ không dấu, cùng quy tắc với ô tìm kiếm.

export interface BangVangEntry {
  member: Member;
  /** Mọi mục của người này (học hàm, học vị, giải thưởng), đã bỏ ô rỗng và trùng. */
  items: string[];
}

export interface BangVangGroup {
  key: string;
  title: string;
  entries: BangVangEntry[];
}

const EMPTY_WORDS = new Set([
  'khong', 'khong co', 'chua co', 'chua ro', 'chua biet', 'khac', 'n/a', 'na', 'none', 'null', 'x',
]);

/** Ô coi như chưa điền: rỗng, "không", "-", "..." và các giá trị kiểu đó. */
export function isEmptyValue(v: string | null | undefined): boolean {
  const f = foldVietnamese(v ?? '');
  if (!/[a-z0-9]/.test(f)) return true;
  return EMPTY_WORDS.has(f);
}

function splitItems(raw: string | null | undefined, seps: RegExp): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  for (const part of (raw ?? '').split(seps)) {
    const t = part.trim().replace(/\s+/g, ' ');
    if (isEmptyValue(t)) continue;
    const k = foldVietnamese(t);
    if (seen.has(k)) continue;
    seen.add(k);
    out.push(t);
  }
  return out;
}

const isMartyrText = (s: string) => /liet\s*s[yi]/.test(foldVietnamese(s));

/** Học hàm / học vị: tách theo ; , / và xuống dòng. */
const listOf = (raw: string) => splitItems(raw, /[;,/\n]+/);
/** Giải thưởng: chỉ tách theo ; và xuống dòng vì tên giải có thể chứa dấu phẩy. */
const awardsOf = (raw: string) => splitItems(raw, /[;\n]+/).filter((s) => !isMartyrText(s));

type Level = { key: string; title: string; rank: number };

const hamLevel = (s: string): Level | null => {
  const f = foldVietnamese(s);
  if (/\b(pho giao su|pgs)\b/.test(f)) return { key: 'pgs', title: 'Phó giáo sư', rank: 2 };
  if (/\b(giao su|gs)\b/.test(f)) return { key: 'gs', title: 'Giáo sư', rank: 1 };
  return null;
};

const viLevel = (s: string): Level => {
  const f = foldVietnamese(s);
  // Nhận cả cách viết "sỹ", "kĩ sư", "tiến sĩ khoa học"; "CKI" không được lọt vào Chuyên khoa II.
  if (/\b(tien s[iy]|ts|tskh)\b/.test(f)) return { key: 'vi-ts', title: 'Tiến sĩ', rank: 10 };
  if (/chuyen khoa (cap )?(ii|2)\b|\bck ?(ii|2)\b/.test(f)) return { key: 'vi-ck2', title: 'Chuyên khoa II', rank: 11 };
  if (/\b(thac s[iy]|ths)\b/.test(f)) return { key: 'vi-ths', title: 'Thạc sĩ', rank: 12 };
  if (/chuyen khoa (cap )?(i|1)\b|\bck ?(i|1)\b/.test(f)) return { key: 'vi-ck1', title: 'Chuyên khoa I', rank: 13 };
  if (/\bbac s[iy]\b/.test(f)) return { key: 'vi-bs', title: 'Bác sĩ', rank: 14 };
  if (/\bk[yi] su\b/.test(f)) return { key: 'vi-ks', title: 'Kỹ sư', rank: 15 };
  if (/\bcu nhan\b/.test(f)) return { key: 'vi-cn', title: 'Cử nhân', rank: 16 };
  // Phả chỉ ghi tên trường, không ghi bằng cấp. Chỉ nhận khi ô bắt đầu bằng chữ đó:
  // "Sau đại học" không phải bậc Đại học; "Thạc sĩ Đại học X" đã ra Thạc sĩ ở trên.
  if (/^dai hoc\b/.test(f)) return { key: 'vi-dh', title: 'Đại học', rank: 17 };
  if (/^cao dang\b/.test(f)) return { key: 'vi-cd', title: 'Cao đẳng', rank: 18 };
  return { key: `vi-${f}`, title: s, rank: 20 };
};

export function buildBangVang(members: Member[]): BangVangGroup[] {
  const buckets = new Map<string, { title: string; rank: number; entries: BangVangEntry[] }>();
  const sorted = [...members].sort((a, b) => a.doi - b.doi || a.thu_tu - b.thu_tu);

  for (const m of sorted) {
    const hams = listOf(m.hoc_ham);
    const vis = listOf(m.hoc_vi);
    const awards = awardsOf(m.giai_thuong);
    const items = [...hams, ...vis, ...awards];
    if (items.length === 0) continue;

    let best: Level | null = null;
    for (const h of hams) {
      const l = hamLevel(h);
      if (l && (!best || l.rank < best.rank)) best = l;
    }
    // Học hàm ghi tự do không nhận ra: vẫn coi là học hàm (xếp sau Phó giáo sư).
    if (!best && hams.length > 0) best = { key: 'ham-khac', title: 'Học hàm khác', rank: 3 };
    if (!best) {
      for (const v of vis) {
        const l = viLevel(v);
        if (!best || l.rank < best.rank) best = l;
      }
    }
    if (!best) best = { key: 'giai-thuong', title: 'Giải thưởng và khen thưởng', rank: 1000 };

    let b = buckets.get(best.key);
    if (!b) {
      b = { title: best.title, rank: best.rank, entries: [] };
      buckets.set(best.key, b);
    }
    b.entries.push({ member: m, items });
  }

  return [...buckets.entries()]
    .sort((a, b) => a[1].rank - b[1].rank || a[1].title.localeCompare(b[1].title, 'vi'))
    .map(([key, b]) => ({ key, title: b.title, entries: b.entries }));
}

export function countBangVang(groups: BangVangGroup[]): number {
  return groups.reduce((n, g) => n + g.entries.length, 0);
}

function entryLine(e: BangVangEntry): string {
  const m = e.member;
  const work = [m.nghe_nghiep, m.noi_cong_tac].filter((x) => !isEmptyValue(x)).map((x) => x.trim());
  const parts = [`${m.ho_ten} (đời ${m.doi})`, e.items.join('; ')];
  if (work.length) parts.push(work.join(', '));
  return parts.join(' - ');
}

/** Văn bản thuần để đọc ở họp họ hoặc dán vào Zalo. */
export function bangVangToText(groups: BangVangGroup[], title = 'BẢNG VÀNG KHUYẾN HỌC'): string {
  if (groups.length === 0) return `${title}\n\nChưa có ai được ghi học hàm, học vị hay giải thưởng.`;
  const lines = [title];
  for (const g of groups) {
    lines.push('', `${g.title.toUpperCase()} (${g.entries.length})`);
    g.entries.forEach((e, i) => lines.push(`${i + 1}. ${entryLine(e)}`));
  }
  return lines.join('\n');
}
