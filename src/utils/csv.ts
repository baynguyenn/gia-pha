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

export function parseCSV(content: string): string[][] {
  const rows: string[][] = [];
  let current: string[] = [];
  let field = '';
  let inQuotes = false;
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
        field += char;
      }
    } else if (char === '"') {
      inQuotes = true;
    } else if (char === ',') {
      current.push(field);
      field = '';
    } else if (char === '\n' || char === '\r') {
      if (char === '\r' && next === '\n') i++;
      current.push(field);
      field = '';
      if (current.length > 1 || current[0] !== '') rows.push(current);
      current = [];
    } else {
      field += char;
    }
  }
  if (field !== '' || current.length > 0) {
    current.push(field);
    rows.push(current);
  }
  return rows;
}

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
  const rows = parseCSV(content.replace(/^\uFEFF/, ''));
  if (rows.length === 0) {
    return {
      members: [],
      errors: ['Tệp CSV không có dòng nào.'],
      hasIdMeColumn: false,
      hasTenKhacColumn: false,
      hasLoaiConColumn: false,
      hasLoaiVoColumn: false,
    };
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
    return {
      members: [],
      errors: [
        `Tệp CSV thiếu cột: ${missing.join(', ')}. Tệp cần đủ các cột như tệp do app xuất ra (tệp cũ thiếu cột id_me, ten_khac, loai_con, id_bo_de, loai_vo vẫn nhập được).`,
      ],
      hasIdMeColumn,
      hasTenKhacColumn,
      hasLoaiConColumn,
      hasLoaiVoColumn,
    };
  }
  const colIdx = Object.fromEntries(
    CSV_COLUMNS.map((col) => [col, header.indexOf(col)]),
  ) as Record<CsvColumnKey, number>;
  const members: Member[] = [];
  const errors: string[] = [];
  const seen = new Set<string>();
  for (let line = 1; line < rows.length; line++) {
    const r = rows[line];
    if (r.every((c) => (c ?? '').trim() === '')) continue;
    const get = (k: CsvColumnKey) => csvUnguard((r[colIdx[k]] ?? '').trim());
    const id = get('id');
    if (!id) {
      errors.push(`Dòng ${line + 1}: thiếu mã người (cột id).`);
      continue;
    }
    if (seen.has(id)) {
      errors.push(`Dòng ${line + 1}: mã "${id}" trùng với một dòng phía trên.`);
      continue;
    }
    seen.add(id);
    const vaiTroRaw = get('vai_tro');
    const vai_tro: VaiTro =
      vaiTroRaw === 'vo_dau' ? 'vo_dau' : vaiTroRaw === 'con_gai' ? 'con_gai' : 'xuat_dinh';
    const gioiTinhRaw = get('gioi_tinh');
    const gioi_tinh: GioiTinh =
      gioiTinhRaw === 'Nu' || vai_tro !== 'xuat_dinh'
        ? gioiTinhRaw === 'Nam'
          ? 'Nam'
          : 'Nu'
        : 'Nam';
    const trangThaiRaw = get('trang_thai');
    const trang_thai: TrangThai = trangThaiRaw === 'da_mat' ? 'da_mat' : 'con_song';
    members.push({
      id,
      ho_ten: get('ho_ten'),
      ten_khac: get('ten_khac'),
      vai_tro,
      gioi_tinh,
      doi: Math.max(1, parseInt(get('doi') || '1', 10) || 1),
      id_bo: get('id_bo'),
      id_chong: get('id_chong'),
      thu_tu: Math.max(1, parseInt(get('thu_tu') || '1', 10) || 1),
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
      chua_xac_minh: get('chua_xac_minh') === '1' || get('chua_xac_minh').toLowerCase() === 'true',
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
