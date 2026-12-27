/**
 * Tình trạng hệ thống và sổ bàn giao (màn của Admin): đọc kết quả hàm
 * system_status() trong database và đánh giá những việc cần lo, để trang gia
 * phả không phụ thuộc vào một người.
 */
import { formatBytes, storageLevel } from './suKien';

export interface AdminInfo {
  hoTen: string;
  email: string;
  tenDangNhap: string;
  memberId: string;
  /** Lần đăng nhập cuối (ISO) hoặc null nếu chưa rõ. */
  lanCuoi: string | null;
  laToi: boolean;
}

export interface BackupRun {
  luc: string;
  ketQua: 'ok' | 'loi';
  dungLuong: number;
  ghiChu: string;
}

export interface BackupInfo {
  ganNhat: BackupRun | null;
  lanDuoc: { luc: string; dungLuong: number } | null;
}

export type LoaiSaoLuu = 'database' | 'anh';

export interface SystemStatus {
  phienBan: number;
  luc: string;
  admins: AdminInfo[];
  taiKhoan: { truongChi: number; thanhVien: number; dungChung: number; choDuyet: number; khoa: number };
  saoLuu: Record<LoaiSaoLuu, BackupInfo>;
  kho: { soTep: number; dungLuong: number };
  loi7Ngay: number;
  soNguoi: number;
}

const num = (v: unknown): number => {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
};
const str = (v: unknown): string => (typeof v === 'string' ? v : '');
const obj = (v: unknown): Record<string, unknown> =>
  v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : {};

function normalizeBackup(raw: unknown): BackupInfo {
  const b = obj(raw);
  const g = b.gan_nhat ? obj(b.gan_nhat) : null;
  const d = b.lan_duoc ? obj(b.lan_duoc) : null;
  return {
    ganNhat:
      g && str(g.luc)
        ? {
            luc: str(g.luc),
            ketQua: g.ket_qua === 'ok' ? 'ok' : 'loi',
            dungLuong: num(g.dung_luong),
            ghiChu: str(g.ghi_chu),
          }
        : null,
    lanDuoc: d && str(d.luc) ? { luc: str(d.luc), dungLuong: num(d.dung_luong) } : null,
  };
}

/** Kết quả thô của system_status() → dữ liệu gọn cho giao diện. */
export function normalizeSystemStatus(raw: unknown): SystemStatus {
  const r = obj(raw);
  const tk = obj(r.tai_khoan);
  const sl = obj(r.sao_luu);
  const kho = obj(r.kho);
  const admins = Array.isArray(r.admins) ? r.admins : [];
  return {
    phienBan: num(r.phien_ban),
    luc: str(r.luc),
    admins: admins.map((a) => {
      const x = obj(a);
      return {
        hoTen: str(x.ho_ten).trim(),
        email: str(x.email),
        tenDangNhap: str(x.ten_dang_nhap),
        memberId: str(x.member_id),
        lanCuoi: str(x.lan_cuoi) || null,
        laToi: x.la_toi === true,
      };
    }),
    taiKhoan: {
      truongChi: num(tk.truong_chi),
      thanhVien: num(tk.thanh_vien),
      dungChung: num(tk.dung_chung),
      choDuyet: num(tk.cho_duyet),
      khoa: num(tk.khoa),
    },
    saoLuu: { database: normalizeBackup(sl.database), anh: normalizeBackup(sl.anh) },
    kho: { soTep: num(kho.so_tep), dungLuong: num(kho.dung_luong) },
    loi7Ngay: num(r.loi_7_ngay),
    soNguoi: num(r.so_nguoi),
  };
}

/** Sao lưu chạy hằng tuần: quá số ngày này chưa có lần được là đáng lo. */
export const SAO_LUU_QUA_HAN_NGAY = 10;
/** Admin không đăng nhập quá số ngày này thì nhắc. */
export const ADMIN_VANG_NGAY = 180;

const NGAY_MS = 86_400_000;

export function soNgayTu(iso: string | null, now: Date): number | null {
  if (!iso) return null;
  const t = new Date(iso).getTime();
  if (Number.isNaN(t)) return null;
  return Math.max(0, Math.floor((now.getTime() - t) / NGAY_MS));
}

/** "hôm nay", "hôm qua", "5 ngày trước", "3 tháng trước", "2 năm trước". */
export function baoLauTruoc(iso: string | null, now: Date): string {
  const d = soNgayTu(iso, now);
  if (d === null) return 'chưa rõ';
  if (d === 0) return 'hôm nay';
  if (d === 1) return 'hôm qua';
  if (d < 60) return `${d} ngày trước`;
  if (d < 730) return `${Math.floor(d / 30)} tháng trước`;
  return `${Math.floor(d / 365)} năm trước`;
}

/** ISO → "20/12/2026 lúc 01:05" theo giờ máy đang dùng. */
export function ngayGio(iso: string | null): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const p = (n: number) => String(n).padStart(2, '0');
  return `${p(d.getDate())}/${p(d.getMonth() + 1)}/${d.getFullYear()} lúc ${p(d.getHours())}:${p(d.getMinutes())}`;
}

export function ngayThang(iso: string | null): string {
  return ngayGio(iso).replace(/ lúc .*$/, '');
}

export function tenAdmin(a: AdminInfo): string {
  return a.hoTen || a.tenDangNhap || a.email || 'Admin chưa ghi tên';
}

/** Cách Admin đăng nhập, để người nhận bàn giao biết: email hoặc tên đăng nhập. */
export function cachDangNhap(a: AdminInfo): string {
  if (a.tenDangNhap) return `tên đăng nhập "${a.tenDangNhap}"`;
  return a.email ? `email ${a.email}` : '';
}

export type MucDo = 'loi' | 'canh_bao' | 'luu_y' | 'tot';

export interface ViecCanLo {
  mucDo: MucDo;
  tieuDe: string;
  chiTiet: string;
}

export const TEN_SAO_LUU: Record<LoaiSaoLuu, string> = {
  database: 'Sao lưu dữ liệu gia phả',
  anh: 'Sao lưu ảnh và ghi âm',
};

function danhGiaSaoLuu(loai: LoaiSaoLuu, b: BackupInfo, now: Date): ViecCanLo {
  const ten = TEN_SAO_LUU[loai];
  if (!b.ganNhat) {
    return {
      mucDo: 'canh_bao',
      tieuDe: `${ten}: chưa thấy lần nào`,
      chiTiet:
        'Chưa có lần sao lưu tự động nào báo về. Có thể máy sao lưu trên GitHub chưa được cài (thiếu secret), ' +
        'hoặc mới cập nhật bản này và chưa tới sáng thứ Hai. Người lo kỹ thuật xem tab Actions trên GitHub (docs/TRIEN-KHAI.md, mục G).',
    };
  }
  const daysOk = soNgayTu(b.lanDuoc?.luc ?? null, now);
  if (b.ganNhat.ketQua === 'loi') {
    return {
      mucDo: 'loi',
      tieuDe: `${ten}: lần gần nhất bị hỏng`,
      chiTiet:
        `Lần chạy ${ngayGio(b.ganNhat.luc)} không thành. ` +
        (b.lanDuoc ? `Lần được gần nhất: ${ngayGio(b.lanDuoc.luc)}. ` : 'Chưa có lần nào thành. ') +
        'Người lo kỹ thuật mở tab Actions trên GitHub xem lỗi, thường do secret hết hạn hoặc sai.',
    };
  }
  if (daysOk !== null && daysOk > SAO_LUU_QUA_HAN_NGAY) {
    return {
      mucDo: 'canh_bao',
      tieuDe: `${ten}: đã ${daysOk} ngày chưa chạy`,
      chiTiet:
        'Sao lưu chạy mỗi sáng thứ Hai. Lâu vậy chưa chạy là máy sao lưu trên GitHub đã dừng: ' +
        'người lo kỹ thuật mở tab Actions, bật lại "Sao lưu database hằng tuần" và bấm chạy tay một lần.',
    };
  }
  return {
    mucDo: 'tot',
    tieuDe: `${ten}: tốt`,
    chiTiet: `Lần gần nhất ${ngayGio(b.ganNhat.luc)} (${baoLauTruoc(b.ganNhat.luc, now)}), ${formatBytes(b.ganNhat.dungLuong)}.`,
  };
}

/**
 * Những việc Admin cần lo, nặng trước nhẹ sau. Không có gì đáng lo thì chỉ
 * còn các dòng "tốt".
 */
export function danhGiaHeThong(s: SystemStatus, opts: { now: Date; appVersion: number }): ViecCanLo[] {
  const { now } = opts;
  const out: ViecCanLo[] = [];
  if (s.phienBan && s.phienBan < opts.appVersion) {
    out.push({
      mucDo: 'loi',
      tieuDe: 'Database chưa chạy bản SQL mới',
      chiTiet: 'Chạy lại toàn bộ supabase/schema.sql rồi supabase/migrations/101_quy_ho.sql trong SQL Editor của Supabase (đúng thứ tự), rồi tải lại trang.',
    });
  }
  if (s.admins.length <= 1) {
    out.push({
      mucDo: 'canh_bao',
      tieuDe: 'Họ mới có một Admin',
      chiTiet:
        'Nếu Admin ốm đau, đi xa hay mất liên lạc thì không ai duyệt, sửa, cấp tài khoản được. ' +
        'Nên giao thêm một người tin cậy (trưởng chi hoặc con cháu biết máy tính) làm Admin ở Quản trị → Tài khoản.',
    });
  } else {
    out.push({ mucDo: 'tot', tieuDe: `Có ${s.admins.length} Admin`, chiTiet: s.admins.map(tenAdmin).join(', ') + '.' });
  }
  for (const a of s.admins) {
    const d = soNgayTu(a.lanCuoi, now);
    if (!a.laToi && d !== null && d > ADMIN_VANG_NGAY) {
      out.push({
        mucDo: 'luu_y',
        tieuDe: `${tenAdmin(a)} đã ${baoLauTruoc(a.lanCuoi, now)} chưa vào`,
        chiTiet: 'Hỏi thăm xem người này còn làm Admin được không; nếu không thì giao cho người khác.',
      });
    }
  }
  out.push(danhGiaSaoLuu('database', s.saoLuu.database, now));
  out.push(danhGiaSaoLuu('anh', s.saoLuu.anh, now));
  const level = storageLevel(s.kho.dungLuong);
  if (level !== 'ok') {
    out.push({
      mucDo: level === 'day' ? 'loi' : 'canh_bao',
      tieuDe: `Kho ảnh ${level === 'day' ? 'gần đầy' : 'sắp đầy'}: ${formatBytes(s.kho.dungLuong)}`,
      chiTiet: 'Gói miễn phí của Supabase có khoảng 1 GB. Tải bản sao lưu ảnh về máy, xóa ảnh trùng hoặc mờ, hoặc nâng gói Supabase.',
    });
  } else {
    out.push({
      mucDo: 'tot',
      tieuDe: `Kho ảnh: ${formatBytes(s.kho.dungLuong)}`,
      chiTiet: `${s.kho.soTep.toLocaleString('vi-VN')} tệp, còn chỗ trên khoảng 1 GB của gói miễn phí.`,
    });
  }
  if (s.loi7Ngay > 0) {
    out.push({
      mucDo: 'luu_y',
      tieuDe: `${s.loi7Ngay} lỗi giao diện trong 7 ngày qua`,
      chiTiet: 'Bấm "Xem lỗi" ở dải vàng trên trang chính để đọc, rồi báo người lo kỹ thuật nếu lỗi lặp lại.',
    });
  }
  const rank: Record<MucDo, number> = { loi: 0, canh_bao: 1, luu_y: 2, tot: 3 };
  return out.map((v, i) => ({ v, i })).sort((a, b) => rank[a.v.mucDo] - rank[b.v.mucDo] || a.i - b.i).map((x) => x.v);
}

/** Số việc cần lo (không tính dòng "tốt"), để hiện số đỏ trên menu. */
export function soViecCanLo(list: ViecCanLo[]): number {
  return list.filter((v) => v.mucDo === 'loi' || v.mucDo === 'canh_bao').length;
}

/** Các dịch vụ mà người nhận bàn giao cần nắm (điền tay trên sổ in). */
export const DICH_VU_BAN_GIAO: { ten: string; dungDe: string }[] = [
  { ten: 'Supabase', dungDe: 'Database gia phả, kho ảnh, đăng nhập' },
  { ten: 'Vercel', dungDe: 'Chạy trang web, nhắc giỗ mỗi sáng' },
  { ten: 'GitHub', dungDe: 'Mã nguồn, sao lưu tự động hằng tuần' },
  { ten: 'Tên miền (nếu có)', dungDe: 'Địa chỉ trang web' },
  { ten: 'Resend (nếu bật nhắc giỗ qua email)', dungDe: 'Gửi email nhắc giỗ' },
  { ten: 'Gmail của dòng họ (nếu có)', dungDe: 'Gửi thư có mã đăng nhập' },
  { ten: 'Google Cloud (nếu bật đăng nhập Google)', dungDe: 'Nút đăng nhập bằng Google' },
];
