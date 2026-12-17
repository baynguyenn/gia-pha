// Sổ quỹ họ (giai đoạn 1, migration 101_quy_ho.sql): kiểu dữ liệu và các hàm
// thuần dùng cho màn Quỹ họ — chuẩn hóa dữ liệu RPC, trạng thái từng dòng,
// định dạng tiền / ngày, lọc, tin nhắn Zalo và trang in danh sách theo chi.
// Không gọi mạng, không đụng DOM (test: scripts/test-quy-ho-client.ts).
import { foldVietnamese, matchesWords, searchWords } from './textSearch';

export type CachTinh = 'dinh' | 'ho';
export type TrangThaiDot = 'mo' | 'da_chot';
export type HinhThuc = 'tien_mat' | 'chuyen_khoan';
export type LoaiPhieu = 'dinh' | 'cong_duc';
export type PhamVi = 'tat_ca' | 'chi' | 'nha';

export interface QuyDot {
  id: string;
  ten: string;
  nam: number;
  ngay_le: string;
  muc_moi_suat: number;
  cach_tinh: CachTinh;
  tuoi_tu: number;
  tuoi_mien: number;
  /** 'YYYY-MM-DD' hoặc rỗng. */
  han_thu: string;
  ghi_chu: string;
  trang_thai: TrangThaiDot;
  created_at: string;
  chot_luc: string;
  /** Tổng cả họ (chỉ có ở quy_ds_dot). */
  phai_thu: number;
  so_dong: number;
  da_thu: number;
  cong_duc: number;
}

/** Dữ liệu gửi quy_luu_dot (id trống = tạo mới). */
export interface QuyDotInput {
  id?: string;
  ten: string;
  nam: number;
  ngay_le: string;
  muc_moi_suat: number;
  cach_tinh: CachTinh;
  tuoi_tu: number;
  tuoi_mien: number;
  han_thu: string;
  ghi_chu: string;
}

export interface QuyTong {
  so_dong: number;
  so_mien: number;
  so_du: number;
  so_mot_phan: number;
  so_chua: number;
  phai_thu: number;
  da_thu: number;
  con_thieu: number;
  cong_duc: number;
  tien_mat: number;
  chuyen_khoan: number;
  so_phieu: number;
}

export interface QuyChi {
  /** Mã người gốc chi; rỗng = chưa thuộc chi nào có trưởng chi. */
  root_id: string;
  ho_ten: string;
  doi: number | null;
  truong_chi: string;
  so_dong: number;
  /** Số dòng phải đóng (không tính miễn / không thu). */
  so_can_thu: number;
  so_du: number;
  so_chua: number;
  phai_thu: number;
  da_thu: number;
  con_thieu: number;
}

export interface QuyDong {
  member_id: string;
  ho_ten: string;
  doi: number;
  nam_sinh: string;
  so_suat: number;
  so_tien: number;
  mien: boolean;
  ly_do_mien: string;
  sua_tay: boolean;
  nguon: 'tu_dong' | 'them_tay';
  ghi_chu: string;
  updated_by_ten: string;
  updated_at: string;
  chi: string;
  /** Số phải thu thật (miễn = 0). */
  phai_thu: number;
  da_dong: number;
  cong_duc: number;
  ngay_gan_nhat: string;
}

export interface QuyPhieu {
  id: string;
  so_phieu: number;
  member_id: string;
  ho_ten: string;
  loai: LoaiPhieu;
  so_tien: number;
  hinh_thuc: HinhThuc;
  ngay_thu: string;
  ghi_chu: string;
  an_danh: boolean;
  chi: string;
  nguoi_ghi_ten: string;
  /** Phiếu do chính người đang xem ghi. */
  cua_toi: boolean;
  created_at: string;
  huy: boolean;
  huy_ly_do: string;
  huy_boi_ten: string;
  huy_luc: string;
}

export interface QuyXemDot {
  dot: QuyDot;
  vai_tro: string;
  pham_vi: PhamVi;
  co_the_ghi: boolean;
  chi_cua_toi: string[];
  nha_cua_toi: string[];
  tong: QuyTong;
  theo_chi: QuyChi[];
  dong: QuyDong[];
  phieu: QuyPhieu[];
}

export interface QuyNhatKy {
  id: number;
  member_id: string;
  hanh_dong: string;
  chi_tiet: Record<string, unknown>;
  actor_ten: string;
  at: string;
}

// ---------------------------------------------------------------------
// Chuẩn hóa dữ liệu RPC (jsonb) — không tin kiểu, thiếu thì lấy mặc định.
// ---------------------------------------------------------------------
type Raw = Record<string, unknown>;
const obj = (v: unknown): Raw => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Raw) : {});
const arr = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
const str = (v: unknown): string => (typeof v === 'string' ? v : v == null ? '' : String(v));
const num = (v: unknown): number => {
  const n = typeof v === 'number' ? v : Number(v);
  return Number.isFinite(n) ? n : 0;
};
const bool = (v: unknown): boolean => v === true;

export function normalizeDot(raw: unknown): QuyDot {
  const r = obj(raw);
  return {
    id: str(r.id),
    ten: str(r.ten),
    nam: num(r.nam),
    ngay_le: str(r.ngay_le),
    muc_moi_suat: num(r.muc_moi_suat),
    cach_tinh: r.cach_tinh === 'ho' ? 'ho' : 'dinh',
    tuoi_tu: num(r.tuoi_tu),
    tuoi_mien: num(r.tuoi_mien),
    han_thu: str(r.han_thu),
    ghi_chu: str(r.ghi_chu),
    trang_thai: r.trang_thai === 'da_chot' ? 'da_chot' : 'mo',
    created_at: str(r.created_at),
    chot_luc: str(r.chot_luc),
    phai_thu: num(r.phai_thu),
    so_dong: num(r.so_dong),
    da_thu: num(r.da_thu),
    cong_duc: num(r.cong_duc),
  };
}

function normalizeTong(raw: unknown): QuyTong {
  const r = obj(raw);
  return {
    so_dong: num(r.so_dong),
    so_mien: num(r.so_mien),
    so_du: num(r.so_du),
    so_mot_phan: num(r.so_mot_phan),
    so_chua: num(r.so_chua),
    phai_thu: num(r.phai_thu),
    da_thu: num(r.da_thu),
    con_thieu: num(r.con_thieu),
    cong_duc: num(r.cong_duc),
    tien_mat: num(r.tien_mat),
    chuyen_khoan: num(r.chuyen_khoan),
    so_phieu: num(r.so_phieu),
  };
}

function normalizeChi(raw: unknown): QuyChi {
  const r = obj(raw);
  return {
    root_id: str(r.root_id),
    ho_ten: str(r.ho_ten),
    doi: r.doi == null ? null : num(r.doi),
    truong_chi: str(r.truong_chi),
    so_dong: num(r.so_dong),
    so_can_thu: num(r.so_can_thu),
    so_du: num(r.so_du),
    so_chua: num(r.so_chua),
    phai_thu: num(r.phai_thu),
    da_thu: num(r.da_thu),
    con_thieu: num(r.con_thieu),
  };
}

function normalizeDong(raw: unknown): QuyDong {
  const r = obj(raw);
  return {
    member_id: str(r.member_id),
    ho_ten: str(r.ho_ten),
    doi: num(r.doi),
    nam_sinh: str(r.nam_sinh),
    so_suat: num(r.so_suat),
    so_tien: num(r.so_tien),
    mien: bool(r.mien),
    ly_do_mien: str(r.ly_do_mien),
    sua_tay: bool(r.sua_tay),
    nguon: r.nguon === 'them_tay' ? 'them_tay' : 'tu_dong',
    ghi_chu: str(r.ghi_chu),
    updated_by_ten: str(r.updated_by_ten),
    updated_at: str(r.updated_at),
    chi: str(r.chi),
    phai_thu: num(r.phai_thu),
    da_dong: num(r.da_dong),
    cong_duc: num(r.cong_duc),
    ngay_gan_nhat: str(r.ngay_gan_nhat),
  };
}

function normalizePhieu(raw: unknown): QuyPhieu {
  const r = obj(raw);
  return {
    id: str(r.id),
    so_phieu: num(r.so_phieu),
    member_id: str(r.member_id),
    ho_ten: str(r.ho_ten),
    loai: r.loai === 'cong_duc' ? 'cong_duc' : 'dinh',
    so_tien: num(r.so_tien),
    hinh_thuc: r.hinh_thuc === 'chuyen_khoan' ? 'chuyen_khoan' : 'tien_mat',
    ngay_thu: str(r.ngay_thu),
    ghi_chu: str(r.ghi_chu),
    an_danh: bool(r.an_danh),
    chi: str(r.chi),
    nguoi_ghi_ten: str(r.nguoi_ghi_ten),
    cua_toi: bool(r.cua_toi),
    created_at: str(r.created_at),
    huy: bool(r.huy),
    huy_ly_do: str(r.huy_ly_do),
    huy_boi_ten: str(r.huy_boi_ten),
    huy_luc: str(r.huy_luc),
  };
}

export function normalizeXemDot(raw: unknown): QuyXemDot {
  const r = obj(raw);
  const phamVi = r.pham_vi === 'tat_ca' || r.pham_vi === 'chi' ? r.pham_vi : 'nha';
  return {
    dot: normalizeDot(r.dot),
    vai_tro: str(r.vai_tro),
    pham_vi: phamVi,
    co_the_ghi: bool(r.co_the_ghi),
    chi_cua_toi: arr(r.chi_cua_toi).map(str),
    nha_cua_toi: arr(r.nha_cua_toi).map(str),
    tong: normalizeTong(r.tong),
    theo_chi: arr(r.theo_chi).map(normalizeChi),
    dong: arr(r.dong).map(normalizeDong),
    phieu: arr(r.phieu).map(normalizePhieu),
  };
}

export function normalizeNhatKy(raw: unknown): QuyNhatKy[] {
  return arr(raw).map((x) => {
    const r = obj(x);
    return {
      id: num(r.id),
      member_id: str(r.member_id),
      hanh_dong: str(r.hanh_dong),
      chi_tiet: obj(r.chi_tiet),
      actor_ten: str(r.actor_ten),
      at: str(r.at),
    };
  });
}

// ---------------------------------------------------------------------
// Trạng thái, tiền, ngày
// ---------------------------------------------------------------------
export type TrangThaiDong = 'mien' | 'du' | 'mot_phan' | 'chua' | 'khong_thu';

export function trangThaiDong(d: Pick<QuyDong, 'mien' | 'phai_thu' | 'da_dong'>): TrangThaiDong {
  if (d.mien) return 'mien';
  if (d.phai_thu <= 0) return 'khong_thu';
  if (d.da_dong >= d.phai_thu) return 'du';
  if (d.da_dong > 0) return 'mot_phan';
  return 'chua';
}

export const TRANG_THAI_DONG_LABELS: Record<TrangThaiDong, string> = {
  chua: 'Chưa đóng',
  mot_phan: 'Còn thiếu',
  du: 'Đã đủ',
  mien: 'Miễn',
  khong_thu: 'Không thu',
};

export const CACH_TINH_LABELS: Record<CachTinh, string> = {
  dinh: 'Theo suất đinh',
  ho: 'Theo hộ',
};

export const HINH_THUC_LABELS: Record<HinhThuc, string> = {
  tien_mat: 'Tiền mặt',
  chuyen_khoan: 'Chuyển khoản',
};

export const LOAI_PHIEU_LABELS: Record<LoaiPhieu, string> = {
  dinh: 'Tiền suất',
  cong_duc: 'Công đức',
};

export const HANH_DONG_LABELS: Record<string, string> = {
  tao_dot: 'Tạo đợt thu',
  sua_dot: 'Sửa đợt thu',
  lap_danh_sach: 'Cập nhật danh sách',
  chot_dot: 'Chốt đợt',
  mo_lai_dot: 'Mở lại đợt',
  xoa_dot: 'Xóa đợt',
  sua_dong: 'Sửa dòng',
  them_nguoi: 'Thêm người',
  bo_nguoi: 'Bỏ người',
  ghi_thu: 'Ghi thu',
  huy_phieu: 'Hủy phiếu',
};

export function conThieu(d: Pick<QuyDong, 'phai_thu' | 'da_dong'>): number {
  return Math.max(d.phai_thu - d.da_dong, 0);
}

/** Năm sinh không có 4 chữ số liền nhau: không tính được tuổi. */
export function chuaRoNamSinh(namSinh: string): boolean {
  return !/\d{4}/.test(namSinh);
}

/** 1234567 → "1.234.567" (dấu chấm ngăn nghìn, như cách viết tiền ở Việt Nam). */
export function groupDigits(n: number): string {
  const sign = n < 0 ? '-' : '';
  const digits = String(Math.trunc(Math.abs(n)));
  return sign + digits.replace(/\B(?=(\d{3})+(?!\d))/g, '.');
}

export function formatVnd(n: number): string {
  return `${groupDigits(n)} đ`;
}

/** Chữ người gõ → số đồng (chỉ giữ chữ số). Rỗng → 0. */
export function parseVnd(s: string): number {
  const digits = (s || '').replace(/\D/g, '').slice(0, 13);
  return digits ? Number(digits) : 0;
}

/** Hiển thị lại ô nhập tiền khi đang gõ: "200000" → "200.000". */
export function formatVndInput(s: string): string {
  const n = parseVnd(s);
  return (s || '').replace(/\D/g, '') ? groupDigits(n) : '';
}

/** 'YYYY-MM-DD' hoặc thời điểm ISO → 'dd/mm/yyyy'. */
export function formatNgay(iso: string): string {
  if (!iso) return '';
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso);
  if (m && iso.length <= 10) return `${m[3]}/${m[2]}/${m[1]}`;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  const p = (x: number) => String(x).padStart(2, '0');
  return `${p(d.getDate())}/${p(d.getMonth() + 1)}/${d.getFullYear()}`;
}

export function formatThoiDiem(iso: string): string {
  const d = new Date(iso);
  if (!iso || Number.isNaN(d.getTime())) return '';
  const p = (x: number) => String(x).padStart(2, '0');
  return `${p(d.getHours())}:${p(d.getMinutes())} ${formatNgay(iso)}`;
}

/** Hôm nay theo giờ máy, dạng 'YYYY-MM-DD' (cho ô ngày thu). */
export function todayIso(now: Date = new Date()): string {
  const p = (x: number) => String(x).padStart(2, '0');
  return `${now.getFullYear()}-${p(now.getMonth() + 1)}-${p(now.getDate())}`;
}

/** Một lần thu: phần trong số còn thiếu là tiền suất, phần dư là công đức. */
export function tachTienThu(soTien: number, thieu: number): { dinh: number; congDuc: number } {
  const dinh = Math.max(Math.min(soTien, thieu), 0);
  return { dinh, congDuc: Math.max(soTien - dinh, 0) };
}

export function chiLabel(c: Pick<QuyChi, 'root_id' | 'ho_ten' | 'doi'> | undefined): string {
  if (!c || !c.root_id) return 'Chưa có trưởng chi';
  const ten = c.ho_ten || c.root_id;
  return c.doi ? `Chi ${ten} (đời ${c.doi})` : `Chi ${ten}`;
}

export function dotLabel(d: Pick<QuyDot, 'ten' | 'ngay_le'>): string {
  return d.ngay_le ? `${d.ten} (${d.ngay_le})` : d.ten;
}

// ---------------------------------------------------------------------
// Lọc, nhóm
// ---------------------------------------------------------------------
export type LocTrangThai = 'tat_ca' | TrangThaiDong;

export function locDong(
  rows: QuyDong[],
  opts: { chi: string | null; trangThai: LocTrangThai; query: string },
): QuyDong[] {
  const words = searchWords(opts.query);
  return rows.filter(
    (d) =>
      (opts.chi === null || d.chi === opts.chi) &&
      (opts.trangThai === 'tat_ca' || trangThaiDong(d) === opts.trangThai) &&
      (words.length === 0 || matchesWords(`${foldVietnamese(d.ho_ten)} ${d.member_id.toLowerCase()}`, words)),
  );
}

/** Gom dòng theo chi, giữ thứ tự chi của máy chủ; chi lạ xếp cuối. */
export function nhomTheoChi(rows: QuyDong[], theoChi: QuyChi[]): { chi: string; rows: QuyDong[] }[] {
  const order = new Map(theoChi.map((c, i) => [c.root_id, i]));
  const groups = new Map<string, QuyDong[]>();
  for (const d of rows) {
    const g = groups.get(d.chi);
    if (g) g.push(d);
    else groups.set(d.chi, [d]);
  }
  return [...groups.entries()]
    .sort(([a], [b]) => (order.get(a) ?? 1e9) - (order.get(b) ?? 1e9) || a.localeCompare(b))
    .map(([chi, rs]) => ({ chi, rows: rs }));
}

/** Tổng của một nhóm dòng (để in / nhắn tin theo chi). */
export function tongDong(rows: QuyDong[]) {
  let phaiThu = 0;
  let daDong = 0;
  let soDu = 0;
  let soCanThu = 0;
  for (const d of rows) {
    phaiThu += d.phai_thu;
    daDong += d.da_dong;
    const t = trangThaiDong(d);
    if (t !== 'mien' && t !== 'khong_thu') {
      soCanThu += 1;
      if (t === 'du') soDu += 1;
    }
  }
  return { phaiThu, daDong, conThieu: Math.max(phaiThu - daDong, 0), soDu, soCanThu };
}

// ---------------------------------------------------------------------
// Tin nhắn Zalo, trang in
// ---------------------------------------------------------------------
export function tinNhanZalo(
  dot: Pick<QuyDot, 'ten' | 'ngay_le' | 'muc_moi_suat' | 'cach_tinh' | 'han_thu'>,
  tenChi: string,
  rows: QuyDong[],
  opts: { kemTen: boolean; nguoiThu?: string },
): string {
  const t = tongDong(rows);
  const lines: string[] = [];
  lines.push(`${dotLabel(dot).toUpperCase()}`);
  lines.push(tenChi);
  lines.push(
    `Mức đóng: ${formatVnd(dot.muc_moi_suat)}/${dot.cach_tinh === 'ho' ? 'hộ' : 'suất'}` +
      (dot.han_thu ? `. Hạn: ${formatNgay(dot.han_thu)}` : '') +
      '.',
  );
  lines.push(
    `Đã đủ ${t.soDu}/${t.soCanThu} ${dot.cach_tinh === 'ho' ? 'hộ' : 'suất'}; đã thu ${formatVnd(t.daDong)}, còn thiếu ${formatVnd(t.conThieu)}.`,
  );
  if (opts.kemTen) {
    const da = rows.filter((d) => trangThaiDong(d) === 'du');
    const chua = rows.filter((d) => {
      const s = trangThaiDong(d);
      return s === 'chua' || s === 'mot_phan';
    });
    if (da.length) {
      lines.push('', `Cảm ơn các gia đình đã đóng (${da.length}):`);
      da.forEach((d, i) => lines.push(`${i + 1}. ${d.ho_ten}`));
    }
    if (chua.length) {
      lines.push('', `Chưa đóng đủ (${chua.length}):`);
      chua.forEach((d, i) =>
        lines.push(
          `${i + 1}. ${d.ho_ten} — ${d.da_dong > 0 ? `còn ${formatVnd(conThieu(d))}` : formatVnd(d.phai_thu)}`,
        ),
      );
    }
  }
  if (opts.nguoiThu) lines.push('', `Đóng tiền: liên hệ ${opts.nguoiThu}.`);
  return lines.join('\n');
}

export function escapeHtml(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/**
 * Trang HTML khổ A4 để in danh sách thu của một chi: cột "Ký nhận" để
 * trưởng chi cầm đi thu từng nhà. Mọi chữ đều qua escapeHtml.
 */
export function htmlInDanhSach(
  dot: Pick<QuyDot, 'ten' | 'ngay_le' | 'muc_moi_suat' | 'cach_tinh' | 'han_thu' | 'trang_thai'>,
  tenChi: string,
  rows: QuyDong[],
  opts: { tenHo: string; truongChi?: string; inLuc?: Date },
): string {
  const t = tongDong(rows);
  const e = escapeHtml;
  const body = rows
    .map((d, i) => {
      const s = trangThaiDong(d);
      const ghiChu = [s === 'mien' ? `Miễn${d.ly_do_mien ? `: ${d.ly_do_mien}` : ''}` : '', d.ghi_chu]
        .filter(Boolean)
        .join('. ');
      return `<tr>
  <td class="c">${i + 1}</td>
  <td>${e(d.ho_ten)}</td>
  <td class="c">${d.doi || ''}</td>
  <td class="c">${e(d.nam_sinh)}</td>
  <td class="r">${s === 'mien' ? '—' : e(groupDigits(d.phai_thu))}</td>
  <td class="r">${d.da_dong ? e(groupDigits(d.da_dong)) : ''}</td>
  <td class="r">${s === 'chua' || s === 'mot_phan' ? e(groupDigits(conThieu(d))) : ''}</td>
  <td class="sig"></td>
  <td class="note">${e(ghiChu)}</td>
</tr>`;
    })
    .join('\n');
  const inLuc = opts.inLuc ?? new Date();
  const donVi = dot.cach_tinh === 'ho' ? 'hộ' : 'suất';
  return `<!DOCTYPE html>
<html lang="vi">
<head>
<meta charset="utf-8">
<title>${e(`Danh sách thu — ${tenChi}`)}</title>
<style>
  @page { size: A4; margin: 12mm 10mm; }
  * { box-sizing: border-box; }
  body { font-family: "Times New Roman", serif; color: #111; margin: 0; padding: 16px; font-size: 13px; }
  h1 { font-size: 18px; text-align: center; margin: 0 0 2px; text-transform: uppercase; }
  h2 { font-size: 15px; text-align: center; margin: 0 0 8px; font-weight: normal; }
  .meta { display: flex; flex-wrap: wrap; gap: 4px 18px; margin: 6px 0 10px; }
  table { width: 100%; border-collapse: collapse; }
  th, td { border: 1px solid #555; padding: 4px 5px; vertical-align: top; }
  th { background: #f3efe6; font-size: 12px; }
  td.c { text-align: center; } td.r { text-align: right; white-space: nowrap; }
  td.sig { width: 22mm; } td.note { font-size: 11px; width: 34mm; }
  tfoot td { font-weight: bold; }
  .foot { margin-top: 18px; display: flex; justify-content: space-between; }
  .foot div { text-align: center; width: 45%; }
  .tools { margin-bottom: 12px; text-align: right; }
  .tools button { font-size: 14px; padding: 6px 14px; cursor: pointer; }
  @media print { .tools { display: none; } body { padding: 0; } }
</style>
</head>
<body>
<div class="tools"><button type="button" onclick="window.print()">In trang này</button></div>
<h1>Họ ${e(opts.tenHo)} — ${e(dot.ten)}</h1>
<h2>${e(tenChi)}${dot.ngay_le ? ` · Ngày lễ: ${e(dot.ngay_le)}` : ''}</h2>
<div class="meta">
  <span>Mức đóng: <b>${e(formatVnd(dot.muc_moi_suat))}/${donVi}</b></span>
  ${dot.han_thu ? `<span>Hạn thu: <b>${e(formatNgay(dot.han_thu))}</b></span>` : ''}
  <span>Đã đủ: <b>${t.soDu}/${t.soCanThu}</b> ${donVi}</span>
  <span>Đã thu: <b>${e(formatVnd(t.daDong))}</b></span>
  <span>Còn thiếu: <b>${e(formatVnd(t.conThieu))}</b></span>
  ${dot.trang_thai === 'da_chot' ? '<span><b>Đợt đã chốt</b></span>' : ''}
</div>
<table>
<thead><tr>
  <th>STT</th><th>Họ tên</th><th>Đời</th><th>Năm sinh</th><th>Phải thu</th><th>Đã đóng</th><th>Còn thiếu</th><th>Ký nhận</th><th>Ghi chú</th>
</tr></thead>
<tbody>
${body}
</tbody>
<tfoot><tr>
  <td colspan="4">Cộng (${rows.length} người)</td>
  <td class="r">${e(groupDigits(t.phaiThu))}</td>
  <td class="r">${e(groupDigits(t.daDong))}</td>
  <td class="r">${e(groupDigits(t.conThieu))}</td>
  <td colspan="2"></td>
</tr></tfoot>
</table>
<div class="foot">
  <div>In lúc ${e(formatThoiDiem(inLuc.toISOString()))}</div>
  <div>Người thu${opts.truongChi ? `<br><br><br>${e(opts.truongChi)}` : ''}</div>
</div>
</body>
</html>`;
}
