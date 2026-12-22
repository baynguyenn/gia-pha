import {
  CSV_COLUMNS,
  CsvColumnKey,
  GioiTinh,
  Member,
  PendingRequest,
  TrangThai,
  VaiTro,
} from '../types/genealogy';
import { csvEscape, csvUnguard } from './csvCell';
import { chuanLoaiCon } from './loaiCon';
import { chuanLoaiVo } from './nhieuVo';

export { csvEscape, csvGuard, csvUnguard } from './csvCell';

export type CsvDelimiter = ',' | ';' | '\t';

/**
 * Dò dấu phân cách từ dòng tiêu đề (dòng đầu, bỏ BOM): dấu nào xuất hiện nhiều
 * nhất ngoài ngoặc kép thì chọn; hoà thì ưu tiên dấu phẩy. Không có dấu nào: null.
 */
export function detectCsvDelimiter(content: string): CsvDelimiter | null {
  const text = content.replace(/^\uFEFF/, '');
  const counts: Record<CsvDelimiter, number> = { ',': 0, ';': 0, '\t': 0 };
  let inQuotes = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (ch === '"') inQuotes = !inQuotes;
    else if (!inQuotes) {
      if (ch === '\n' || ch === '\r') {
        if (counts[','] + counts[';'] + counts['\t'] > 0) break;
        continue; // bỏ qua dòng trống đầu tệp
      }
      if (ch === ',' || ch === ';' || ch === '\t') counts[ch]++;
    }
  }
  const best = ([',', ';', '\t'] as CsvDelimiter[]).reduce((a, d) => (counts[d] > counts[a] ? d : a), ',' as CsvDelimiter);
  return counts[best] > 0 ? best : null;
}

/**
 * Chuỗi đọc từ tệp bằng UTF-8 mà có ký tự thay thế U+FFFD nghĩa là tệp không
 * phải UTF-8 (thường là ANSI / Windows-1258 do Excel lưu). Trả thông báo lỗi
 * hoặc null nếu ổn.
 */
export function checkCsvEncoding(text: string): string | null {
  if (!text.includes('\uFFFD')) return null;
  return 'Tệp không phải mã UTF-8 nên chữ có dấu bị vỡ. Trong Excel chọn Lưu thành → "CSV UTF-8 (phân cách bằng dấu phẩy)" rồi nhập lại.';
}

export interface ParsedCsv {
  rows: string[][];
  /** Số dòng (tính từ 1) trong tệp nơi mỗi hàng bắt đầu. */
  rowLines: number[];
  /** Nếu ngoặc kép mở mà không đóng: số dòng nơi ô đó bắt đầu. */
  unclosedQuoteLine: number | null;
}

export function parseCSVDetailed(content: string, delimiter: CsvDelimiter = ','): ParsedCsv {
  const rows: string[][] = [];
  const rowLines: number[] = [];
  let current: string[] = [];
  let field = '';
  let inQuotes = false;
  let line = 1;
  let rowStart = 1;
  let quoteLine = 0;
  const pushRow = () => {
    current.push(field);
    field = '';
    if (current.length > 1 || current[0] !== '') {
      rows.push(current);
      rowLines.push(rowStart);
    }
    current = [];
  };
  for (let i = 0; i < content.length; i++) {
    const char = content[i];
    const next = content[i + 1];
    if (inQuotes) {
      if (char === '"') {
        if (next === '"') {
          field += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        if (char === '\n') line++;
        field += char;
      }
    } else if (char === '"') {
      inQuotes = true;
      quoteLine = line;
    } else if (char === delimiter) {
      current.push(field);
      field = '';
    } else if (char === '\n' || char === '\r') {
      if (char === '\r' && next === '\n') i++;
      pushRow();
      line++;
      rowStart = line;
    } else {
      field += char;
    }
  }
  if (field !== '' || current.length > 0) {
    current.push(field);
    rows.push(current);
    rowLines.push(rowStart);
  }
  return { rows, rowLines, unclosedQuoteLine: inQuotes ? quoteLine : null };
}

export function parseCSV(content: string, delimiter: CsvDelimiter = ','): string[][] {
  return parseCSVDetailed(content, delimiter).rows;
}

const VAI_TRO_VALUES = ['xuat_dinh', 'vo_dau', 'con_gai'];
const GIOI_TINH_VALUES = ['Nam', 'Nu'];
const TRANG_THAI_VALUES = ['con_song', 'da_mat'];
const BOOL_TRUE = ['1', 'true'];
const BOOL_FALSE = ['0', 'false'];
export const CSV_DOI_MAX = 100;
export const CSV_THU_TU_MAX = 1000;

export function parseCSVToMembers(content: string): {
  members: Member[];
  errors: string[];
  /** File có cột id_me hay không — file cũ 22 cột thì false. */
  hasIdMeColumn: boolean;
  /** File có cột ten_khac hay không — file cũ 22/23 cột thì false. */
  hasTenKhacColumn: boolean;
  /** File có cột loai_con hay không — file cũ (trước 12/2026) thì false. */
  hasLoaiConColumn: boolean;
  /** File có cột loai_vo hay không — file 26 cột trở về trước thì false. */
  hasLoaiVoColumn: boolean;
} {
  const noColumns = { hasIdMeColumn: false, hasTenKhacColumn: false, hasLoaiConColumn: false, hasLoaiVoColumn: false };
  const fail = (msg: string, columns = noColumns) => ({ members: [] as Member[], errors: [msg], ...columns });
  const text = content.replace(/^\uFEFF/, '');
  const delimiter = detectCsvDelimiter(text);
  if (!delimiter) {
    if (text.trim() === '') return fail('Tệp CSV không có dòng nào.');
    return fail('Không nhận ra dấu phân cách ở dòng tiêu đề. Tệp cần phân cách các cột bằng dấu phẩy, dấu chấm phẩy hoặc tab.');
  }
  const { rows, rowLines, unclosedQuoteLine } = parseCSVDetailed(text, delimiter);
  if (unclosedQuoteLine !== null) {
    return fail(
      `Dòng ${unclosedQuoteLine}: có dấu ngoặc kép mở mà không đóng, phần còn lại của tệp bị gộp vào một ô. Hãy sửa hoặc xoá dấu ngoặc kép đó.`,
    );
  }
  if (rows.length === 0) {
    return fail('Tệp CSV không có dòng nào.');
  }
  const header = rows[0].map((h) => h.trim());
  const hasIdMeColumn = header.includes('id_me');
  const hasTenKhacColumn = header.includes('ten_khac');
  const hasLoaiConColumn = header.includes('loai_con');
  const hasLoaiVoColumn = header.includes('loai_vo');
  // Chuẩn mới 27 cột. Tệp cũ thiếu id_me (22 cột), ten_khac (23 cột),
  // loai_con, id_bo_de (24 cột) hoặc loai_vo (26 cột) vẫn nhập được: ô thiếu
  // để trống, màn nhập tệp giữ giá trị đang có.
  const optional = ['id_me', 'ten_khac', 'loai_con', 'id_bo_de', 'loai_vo'];
  const required = (CSV_COLUMNS as unknown as string[]).filter((col) => !optional.includes(col));
  const missing = required.filter((col) => !header.includes(col));
  if (missing.length > 0) {
    return fail(
      `Tệp CSV thiếu cột: ${missing.join(', ')}. Tệp cần đủ các cột như tệp do app xuất ra (tệp cũ thiếu cột id_me, ten_khac, loai_con, id_bo_de, loai_vo vẫn nhập được).`,
      { hasIdMeColumn, hasTenKhacColumn, hasLoaiConColumn, hasLoaiVoColumn },
    );
  }
  const colIdx = Object.fromEntries(
    CSV_COLUMNS.map((col) => [col, header.indexOf(col)]),
  ) as Record<CsvColumnKey, number>;
  const members: Member[] = [];
  const errors: string[] = [];
  const seen = new Set<string>();
  for (let n = 1; n < rows.length; n++) {
    const r = rows[n];
    const line = rowLines[n];
    if (r.every((c) => (c ?? '').trim() === '')) continue;
    if (r.length !== header.length) {
      errors.push(
        `Dòng ${line} có ${r.length} ô, cần ${header.length} (có thể thiếu hoặc thừa dấu phân cách / ngoặc kép; ô có dấu phẩy phải đặt trong ngoặc kép).`,
      );
      continue;
    }
    const get = (k: CsvColumnKey) => csvUnguard((r[colIdx[k]] ?? '').trim());
    const id = get('id');
    if (!id) {
      errors.push(`Dòng ${line}: thiếu mã người (cột id).`);
      continue;
    }
    if (seen.has(id)) {
      errors.push(`Dòng ${line}: mã "${id}" trùng với một dòng phía trên.`);
      continue;
    }
    seen.add(id);
    const rowErrors: string[] = [];
    const checkEnum = (col: string, raw: string, allowed: string[]) => {
      if (raw !== '' && !allowed.includes(raw)) {
        rowErrors.push(`cột ${col} có giá trị "${raw}", chỉ nhận: ${allowed.join(', ')} (hoặc để trống)`);
      }
    };
    const checkInt = (col: string, raw: string, max: number): number => {
      if (raw === '') return 1;
      if (!/^\d+$/.test(raw) || Number(raw) < 1 || Number(raw) > max) {
        rowErrors.push(`cột ${col} có giá trị "${raw}", chỉ nhận số nguyên từ 1 đến ${max} (hoặc để trống)`);
        return 1;
      }
      return Number(raw);
    };
    const vaiTroRaw = get('vai_tro');
    checkEnum('vai_tro', vaiTroRaw, VAI_TRO_VALUES);
    const gioiTinhRaw = get('gioi_tinh');
    checkEnum('gioi_tinh', gioiTinhRaw, GIOI_TINH_VALUES);
    const trangThaiRaw = get('trang_thai');
    checkEnum('trang_thai', trangThaiRaw, TRANG_THAI_VALUES);
    const xacMinhRaw = get('chua_xac_minh').toLowerCase();
    checkEnum('chua_xac_minh', xacMinhRaw, [...BOOL_TRUE, ...BOOL_FALSE]);
    const doi = checkInt('doi', get('doi'), CSV_DOI_MAX);
    const thu_tu = checkInt('thu_tu', get('thu_tu'), CSV_THU_TU_MAX);
    if (rowErrors.length > 0) {
      errors.push(`Dòng ${line} (${id}): ${rowErrors.join('; ')}.`);
      continue;
    }
    const vai_tro: VaiTro =
      vaiTroRaw === 'vo_dau' ? 'vo_dau' : vaiTroRaw === 'con_gai' ? 'con_gai' : 'xuat_dinh';
    const gioi_tinh: GioiTinh =
      gioiTinhRaw === 'Nu' || vai_tro !== 'xuat_dinh'
        ? gioiTinhRaw === 'Nam'
          ? 'Nam'
          : 'Nu'
        : 'Nam';
    const trang_thai: TrangThai = trangThaiRaw === 'da_mat' ? 'da_mat' : 'con_song';
    members.push({
      id,
      ho_ten: get('ho_ten'),
      ten_khac: get('ten_khac'),
      vai_tro,
      gioi_tinh,
      doi,
      id_bo: get('id_bo'),
      id_chong: get('id_chong'),
      thu_tu,
      trang_thai,
      nam_sinh: get('nam_sinh'),
      ngay_mat: get('ngay_mat'),
      ngay_gio_am: get('ngay_gio_am'),
      thong_tin_chong: get('thong_tin_chong'),
      nghe_nghiep: get('nghe_nghiep'),
      noi_cong_tac: get('noi_cong_tac'),
      hoc_vi: get('hoc_vi'),
      hoc_ham: get('hoc_ham'),
      giai_thuong: get('giai_thuong'),
      so_dien_thoai: get('so_dien_thoai'),
      dia_chi: get('dia_chi'),
      ghi_chu: get('ghi_chu'),
      chua_xac_minh: BOOL_TRUE.includes(xacMinhRaw),
      id_me: get('id_me'),
      loai_con: chuanLoaiCon(get('loai_con')),
      id_bo_de: get('id_bo_de'),
      loai_vo: vai_tro === 'vo_dau' ? chuanLoaiVo(get('loai_vo')) : '',
      // CSV không mang trạng thái xác nhận cả họ (mục 4) — mặc định
      // 'chua'; khi nhập file, app giữ nguyên trạng thái hiện tại theo ID.
      xac_nhan: 'chua',
      xac_nhan_boi: '',
      xac_nhan_luc: null,
      version: 1,
    });
  }
  return { members, errors, hasIdMeColumn, hasTenKhacColumn, hasLoaiConColumn, hasLoaiVoColumn };
}

/** Parse the bundled CSV into members (used by the store to seed the app). */
export function parseMembersCsv(content: string): Member[] {
  const { members, errors } = parseCSVToMembers(content);
  if (errors.length > 0) {
    console.warn('[gia-pha] bundled CSV parse warnings:', errors);
  }
  return members;
}

function csvCell(value: string | number | boolean | null | undefined): string {
  if (typeof value === 'boolean') return value ? '1' : '';
  return csvEscape(value as string | number);
}

/** Serialize members to the 26-column CSV (UTF-8 BOM for Excel). */
export function serializeMembersCsv(members: Member[]): string {
  const header = CSV_COLUMNS.join(',');
  const rows = members.map((m) => {
    const line = CSV_COLUMNS.map((col) => csvCell(m[col as keyof Member] as string | number | boolean));
    return line.join(',');
  });
  return '\uFEFF' + [header, ...rows].join('\n');
}

/** Serialize a full backup (members + pending requests) as JSON. */
export function serializeBackupJson(members: Member[], requests: PendingRequest[]): string {
  return JSON.stringify(
    {
      version: 1,
      exportedAt: new Date().toISOString(),
      members,
      requests,
    },
    null,
    2,
  );
}

/** Parse a JSON backup produced by serializeBackupJson. */
export function parseBackupJson(text: string): {
  members: Member[];
  requests: PendingRequest[];
} {
  const NOT_A_BACKUP = 'Tệp JSON này không phải bản sao lưu gia phả do app xuất ra.';
  let data: { members?: unknown; requests?: unknown };
  try {
    data = JSON.parse(text);
  } catch {
    throw new Error(NOT_A_BACKUP);
  }
  if (!data || !Array.isArray(data.members)) {
    throw new Error(NOT_A_BACKUP);
  }
  // Mỗi người phải có mã và họ tên dạng chữ; thiếu là tệp hỏng hoặc sai loại.
  const broken = data.members.filter(
    (m) =>
      !m ||
      typeof m !== 'object' ||
      typeof (m as Member).id !== 'string' ||
      !(m as Member).id.trim() ||
      typeof (m as Member).ho_ten !== 'string',
  ).length;
  if (broken > 0) {
    throw new Error(`${NOT_A_BACKUP} Có ${broken} dòng thiếu mã người hoặc họ tên.`);
  }
  const members = data.members as Member[];
  const requests = Array.isArray(data.requests) ? (data.requests as PendingRequest[]) : [];
  return { members, requests };
}

/** Trigger a browser download of text content. */
export function triggerFileDownload(content: string, filename: string, mime: string): void {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
