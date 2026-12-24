// Sổ quỹ họ (migration 101_quy_ho.sql, giai đoạn 1–4): kiểu dữ liệu và các
// hàm thuần dùng cho màn Quỹ họ — chuẩn hóa dữ liệu RPC, trạng thái từng dòng,
// định dạng tiền / ngày, lọc, tin nhắn Zalo, trang in danh sách theo chi,
// báo cáo thu chi, bảng vàng công đức, nội dung chuyển khoản.
// Không gọi mạng, không đụng DOM (test: scripts/test-quy-ho-client.ts).
import { foldVietnamese, hasAllWords, queryWords } from './search';
import { NGAN_HANG, noiDungCk, taoVietQr } from './vietQr';

export type CachTinh = 'dinh' | 'ho';
export type TrangThaiDot = 'mo' | 'da_chot';
export type HinhThuc = 'tien_mat' | 'chuyen_khoan';
export type LoaiPhieu = 'dinh' | 'cong_duc';
export type PhamVi = 'tat_ca' | 'chi' | 'nha';
export type HangMuc = 'le_vat' | 'an_uong' | 'thue_muon' | 'tu_bo' | 'hieu_hy' | 'khuyen_hoc' | 'khac';
export type TrangThaiBao = 'cho' | 'da_ghi' | 'tu_choi' | 'rut';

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
  /** Mã đầu nội dung chuyển khoản của đợt, ví dụ GH27. */
  ma_ck: string;
  /** Admin đã công bố báo cáo thu chi cho mọi thành viên. */
  cong_bo: boolean;
  cong_bo_luc: string;
  /** Tổng cả họ (chỉ có ở quy_ds_dot). */
  phai_thu: number;
  so_dong: number;
  da_thu: number;
  cong_duc: number;
  /** Tổng chi; null = người đang xem chưa được xem (chưa công bố). */
  tong_chi: number | null;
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
  /** Trống = máy chủ tự đặt (GH + 2 số cuối của năm). */
  ma_ck?: string;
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
  /** Số thứ tự của người trong đợt, ghép sau mã chuyển khoản (GH27 0042). */
  ma: number | null;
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
  /** Ghi từ dòng sao kê ngân hàng. */
  tu_sao_ke: boolean;
  /** Khóa dòng sao kê (chỉ người quản lý quỹ thấy). */
  sao_ke_key: string;
  created_at: string;
  huy: boolean;
  huy_ly_do: string;
  huy_boi_ten: string;
  huy_luc: string;
}

export interface QuyPhieuChi {
  id: string;
  so_phieu: number;
  hang_muc: HangMuc;
  noi_dung: string;
  so_tien: number;
  hinh_thuc: HinhThuc;
  ngay_chi: string;
  nguoi_nhan: string;
  ghi_chu: string;
  nguoi_ghi_ten: string;
  created_at: string;
  huy: boolean;
  huy_ly_do: string;
  huy_boi_ten: string;
  huy_luc: string;
}

/**
 * Ghi chú khi tồn đầu đã chốt khác sổ hiện tại (xem QuyBaoCao.ton_dau_lech).
 * Trả '' khi không lệch.
 */
export function ghiChuTonDauLech(q: Pick<QuyBaoCao, 'ton_dau' | 'ton_dau_lech'>): string {
  if (!q.ton_dau_lech) return '';
  return (
    `Tồn đầu kỳ là số đã chốt (${formatVnd(q.ton_dau)}). Tính theo sổ hiện tại là ` +
    `${formatVnd(q.ton_dau + q.ton_dau_lech)}: sau khi chốt có thay đổi ở đợt trước hoặc ở số dư đầu ` +
    `(chênh ${q.ton_dau_lech > 0 ? '+' : '−'}${formatVnd(Math.abs(q.ton_dau_lech))}).`
  );
}

/** Thu chi, tồn quỹ của một đợt. */
export interface QuyBaoCao {
  ton_dau: number;
  /**
   * Tồn đầu tính theo sổ hiện tại trừ tồn đầu đã đóng băng lúc chốt. Khác 0:
   * sau khi chốt có người sửa một đợt trước hoặc số dư đầu. Đợt đang mở luôn 0.
   */
  ton_dau_lech: number;
  thu_dinh: number;
  thu_cong_duc: number;
  tong_thu: number;
  thu_tien_mat: number;
  thu_chuyen_khoan: number;
  tong_chi: number;
  chi_tien_mat: number;
  chi_chuyen_khoan: number;
  so_nguoi_cong_duc: number;
  theo_hang_muc: { hang_muc: HangMuc; so_tien: number; so_phieu: number }[];
  ton_cuoi: number;
}

/** Tiền suất theo chi của cả họ (chỉ số tổng). */
export interface QuyBaoCaoChi {
  root_id: string;
  ho_ten: string;
  doi: number | null;
  so_can_thu: number;
  so_du: number;
  phai_thu: number;
  da_thu: number;
  con_thieu: number;
}

export interface QuyBangVang {
  member_id: string;
  /** "Người hảo tâm" khi ẩn danh. */
  ten: string;
  so_tien: number;
  so_lan: number;
  an_danh: boolean;
  /** Tên thật của người ẩn danh (chỉ người quản lý quỹ thấy). */
  ten_that: string;
}

/** Một lần thành viên tự báo "đã chuyển / đã đưa tiền". */
export interface QuyBao {
  id: string;
  member_id: string;
  ho_ten: string;
  so_tien: number;
  hinh_thuc: HinhThuc;
  ngay: string;
  ghi_chu: string;
  nguoi_bao_ten: string;
  cua_toi: boolean;
  created_at: string;
  trang_thai: TrangThaiBao;
  phieu_ids: string[];
  ly_do: string;
  xu_ly_boi_ten: string;
  xu_ly_luc: string;
}

export interface QuyXemDot {
  dot: QuyDot;
  vai_tro: string;
  /** Admin hoặc thủ quỹ. */
  quan_ly: boolean;
  la_thu_quy: boolean;
  pham_vi: PhamVi;
  co_the_ghi: boolean;
  /** Được xem báo cáo thu chi, bảng vàng. */
  xem_bao_cao: boolean;
  chi_cua_toi: string[];
  nha_cua_toi: string[];
  tong: QuyTong;
  theo_chi: QuyChi[];
  dong: QuyDong[];
  phieu: QuyPhieu[];
  /** null khi không được xem báo cáo. */
  quy: QuyBaoCao | null;
  bao_cao_chi: QuyBaoCaoChi[];
  phieu_chi: QuyPhieuChi[];
  bang_vang: QuyBangVang[];
  bao: QuyBao[];
}

export interface QuyCaiDat {
  so_du_dau: number;
  ngay_so_du_dau: string;
  ghi_chu_so_du: string;
  ngan_hang_bin: string;
  ngan_hang_ten: string;
  so_tai_khoan: string;
  chu_tai_khoan: string;
  updated_by_ten: string;
  updated_at: string;
  la_thu_quy: boolean;
  quan_ly: boolean;
  /** Tên các thủ quỹ đang hoạt động. */
  thu_quy: string[];
}

/** Dữ liệu gửi quy_luu_cai_dat. */
export type QuyCaiDatInput = Pick<
  QuyCaiDat,
  'so_du_dau' | 'ngay_so_du_dau' | 'ghi_chu_so_du' | 'ngan_hang_bin' | 'ngan_hang_ten' | 'so_tai_khoan' | 'chu_tai_khoan'
>;

export interface QuyTaiKhoan {
  user_id: string;
  ho_ten: string;
  email: string;
  /** Tên đăng nhập (tài khoản Admin cấp sẵn); '' = đăng nhập bằng email. */
  ten_dang_nhap: string;
  role: string;
  member_ho_ten: string;
  la_thu_quy: boolean;
}

export interface QuyKetQuaSaoKe {
  ghi: number;
  /** i: thứ tự dòng gửi lên (từ 1). */
  loi: { i: number; loi: string }[];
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
    ma_ck: str(r.ma_ck),
    cong_bo: bool(r.cong_bo),
    cong_bo_luc: str(r.cong_bo_luc),
    phai_thu: num(r.phai_thu),
    so_dong: num(r.so_dong),
    da_thu: num(r.da_thu),
    cong_duc: num(r.cong_duc),
    tong_chi: r.tong_chi == null ? null : num(r.tong_chi),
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
    ma: r.ma == null || !Number.isFinite(Number(r.ma)) ? null : num(r.ma),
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
    tu_sao_ke: bool(r.tu_sao_ke),
    sao_ke_key: str(r.sao_ke_key),
    created_at: str(r.created_at),
    huy: bool(r.huy),
    huy_ly_do: str(r.huy_ly_do),
    huy_boi_ten: str(r.huy_boi_ten),
    huy_luc: str(r.huy_luc),
  };
}

const HANG_MUC_IDS: HangMuc[] = ['le_vat', 'an_uong', 'thue_muon', 'tu_bo', 'hieu_hy', 'khuyen_hoc', 'khac'];
const hangMuc = (v: unknown): HangMuc => (HANG_MUC_IDS.includes(v as HangMuc) ? (v as HangMuc) : 'khac');
const hinhThuc = (v: unknown): HinhThuc => (v === 'chuyen_khoan' ? 'chuyen_khoan' : 'tien_mat');

function normalizePhieuChi(raw: unknown): QuyPhieuChi {
  const r = obj(raw);
  return {
    id: str(r.id),
    so_phieu: num(r.so_phieu),
    hang_muc: hangMuc(r.hang_muc),
    noi_dung: str(r.noi_dung),
    so_tien: num(r.so_tien),
    hinh_thuc: hinhThuc(r.hinh_thuc),
    ngay_chi: str(r.ngay_chi),
    nguoi_nhan: str(r.nguoi_nhan),
    ghi_chu: str(r.ghi_chu),
    nguoi_ghi_ten: str(r.nguoi_ghi_ten),
    created_at: str(r.created_at),
    huy: bool(r.huy),
    huy_ly_do: str(r.huy_ly_do),
    huy_boi_ten: str(r.huy_boi_ten),
    huy_luc: str(r.huy_luc),
  };
}

function normalizeBaoCao(raw: unknown): QuyBaoCao | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const r = obj(raw);
  return {
    ton_dau: num(r.ton_dau),
    ton_dau_lech: num(r.ton_dau_lech),
    thu_dinh: num(r.thu_dinh),
    thu_cong_duc: num(r.thu_cong_duc),
    tong_thu: num(r.tong_thu),
    thu_tien_mat: num(r.thu_tien_mat),
    thu_chuyen_khoan: num(r.thu_chuyen_khoan),
    tong_chi: num(r.tong_chi),
    chi_tien_mat: num(r.chi_tien_mat),
    chi_chuyen_khoan: num(r.chi_chuyen_khoan),
    so_nguoi_cong_duc: num(r.so_nguoi_cong_duc),
    theo_hang_muc: arr(r.theo_hang_muc).map((x) => {
      const h = obj(x);
      return { hang_muc: hangMuc(h.hang_muc), so_tien: num(h.so_tien), so_phieu: num(h.so_phieu) };
    }),
    ton_cuoi: num(r.ton_cuoi),
  };
}

function normalizeBaoCaoChi(raw: unknown): QuyBaoCaoChi {
  const r = obj(raw);
  return {
    root_id: str(r.root_id),
    ho_ten: str(r.ho_ten),
    doi: r.doi == null ? null : num(r.doi),
    so_can_thu: num(r.so_can_thu),
    so_du: num(r.so_du),
    phai_thu: num(r.phai_thu),
    da_thu: num(r.da_thu),
    con_thieu: num(r.con_thieu),
  };
}

function normalizeBangVang(raw: unknown): QuyBangVang {
  const r = obj(raw);
  const anDanh = bool(r.an_danh);
  return {
    member_id: str(r.member_id),
    ten: anDanh ? 'Người hảo tâm' : str(r.ten),
    so_tien: num(r.so_tien),
    so_lan: num(r.so_lan) || 1,
    an_danh: anDanh,
    ten_that: anDanh ? str(r.ten_that) : '',
  };
}

const TRANG_THAI_BAO_IDS: TrangThaiBao[] = ['cho', 'da_ghi', 'tu_choi', 'rut'];

function normalizeBao(raw: unknown): QuyBao {
  const r = obj(raw);
  return {
    id: str(r.id),
    member_id: str(r.member_id),
    ho_ten: str(r.ho_ten),
    so_tien: num(r.so_tien),
    hinh_thuc: hinhThuc(r.hinh_thuc),
    ngay: str(r.ngay),
    ghi_chu: str(r.ghi_chu),
    nguoi_bao_ten: str(r.nguoi_bao_ten),
    cua_toi: bool(r.cua_toi),
    created_at: str(r.created_at),
    trang_thai: TRANG_THAI_BAO_IDS.includes(r.trang_thai as TrangThaiBao) ? (r.trang_thai as TrangThaiBao) : 'cho',
    phieu_ids: arr(r.phieu_ids).map(str),
    ly_do: str(r.ly_do),
    xu_ly_boi_ten: str(r.xu_ly_boi_ten),
    xu_ly_luc: str(r.xu_ly_luc),
  };
}

export function normalizeXemDot(raw: unknown): QuyXemDot {
  const r = obj(raw);
  const phamVi = r.pham_vi === 'tat_ca' || r.pham_vi === 'chi' ? r.pham_vi : 'nha';
  const quy = normalizeBaoCao(r.quy);
  return {
    dot: normalizeDot(r.dot),
    vai_tro: str(r.vai_tro),
    quan_ly: bool(r.quan_ly),
    la_thu_quy: bool(r.la_thu_quy),
    pham_vi: phamVi,
    co_the_ghi: bool(r.co_the_ghi),
    xem_bao_cao: bool(r.xem_bao_cao) && quy !== null,
    chi_cua_toi: arr(r.chi_cua_toi).map(str),
    nha_cua_toi: arr(r.nha_cua_toi).map(str),
    tong: normalizeTong(r.tong),
    theo_chi: arr(r.theo_chi).map(normalizeChi),
    dong: arr(r.dong).map(normalizeDong),
    phieu: arr(r.phieu).map(normalizePhieu),
    quy,
    bao_cao_chi: arr(r.bao_cao_chi).map(normalizeBaoCaoChi),
    phieu_chi: arr(r.phieu_chi).map(normalizePhieuChi),
    bang_vang: arr(r.bang_vang).map(normalizeBangVang),
    bao: arr(r.bao).map(normalizeBao),
  };
}

export function normalizeCaiDat(raw: unknown): QuyCaiDat {
  const r = obj(raw);
  return {
    so_du_dau: num(r.so_du_dau),
    ngay_so_du_dau: str(r.ngay_so_du_dau),
    ghi_chu_so_du: str(r.ghi_chu_so_du),
    ngan_hang_bin: str(r.ngan_hang_bin),
    ngan_hang_ten: str(r.ngan_hang_ten),
    so_tai_khoan: str(r.so_tai_khoan),
    chu_tai_khoan: str(r.chu_tai_khoan),
    updated_by_ten: str(r.updated_by_ten),
    updated_at: str(r.updated_at),
    la_thu_quy: bool(r.la_thu_quy),
    quan_ly: bool(r.quan_ly),
    thu_quy: arr(r.thu_quy).map(str).filter(Boolean),
  };
}

export function normalizeTaiKhoan(raw: unknown): QuyTaiKhoan[] {
  return arr(raw).map((x) => {
    const r = obj(x);
    return {
      user_id: str(r.user_id),
      ho_ten: str(r.ho_ten),
      email: str(r.email),
      ten_dang_nhap: str(r.ten_dang_nhap),
      role: str(r.role),
      member_ho_ten: str(r.member_ho_ten),
      la_thu_quy: bool(r.la_thu_quy),
    };
  });
}

export function normalizeKetQuaSaoKe(raw: unknown): QuyKetQuaSaoKe {
  const r = obj(raw);
  return {
    ghi: num(r.ghi),
    loi: arr(r.loi).map((x) => {
      const l = obj(x);
      return { i: num(l.i), loi: str(l.loi) };
    }),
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
  ghi_chi: 'Ghi phiếu chi',
  huy_chi: 'Hủy phiếu chi',
  cong_bo: 'Công bố báo cáo',
  thoi_cong_bo: 'Thôi công bố báo cáo',
  ghi_sao_ke: 'Ghi từ sao kê',
  bao_dong: 'Báo đã đóng',
  rut_bao: 'Rút lần báo',
  xac_nhan_bao: 'Xác nhận lần báo',
  tu_choi_bao: 'Từ chối lần báo',
  luu_cai_dat: 'Sửa cài đặt quỹ',
  dat_thu_quy: 'Chọn thủ quỹ',
  bo_thu_quy: 'Bỏ thủ quỹ',
};

export const HANG_MUC_LABELS: Record<HangMuc, string> = {
  le_vat: 'Lễ vật, hương hoa',
  an_uong: 'Cỗ, ăn uống',
  thue_muon: 'Thuê rạp, loa, xe',
  tu_bo: 'Tu bổ, xây dựng',
  hieu_hy: 'Hiếu hỷ, thăm hỏi',
  khuyen_hoc: 'Khuyến học',
  khac: 'Khác',
};

export const HANG_MUC_LIST: HangMuc[] = HANG_MUC_IDS;

export const TRANG_THAI_BAO_LABELS: Record<TrangThaiBao, string> = {
  cho: 'Chờ xác nhận',
  da_ghi: 'Đã ghi sổ',
  tu_choi: 'Không xác nhận',
  rut: 'Đã rút',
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

/** Tên trên bảng vàng; tên thật của người ẩn danh chỉ hiện khi được phép. */
export function tenBangVang(b: QuyBangVang, hienTenThat = false): string {
  if (!b.an_danh) return b.ten;
  return hienTenThat && b.ten_that ? `Người hảo tâm (${b.ten_that})` : 'Người hảo tâm';
}

// ---------------------------------------------------------------------
// Chuyển khoản vào quỹ
// ---------------------------------------------------------------------
export interface TaiKhoanQuy {
  bin: string;
  nganHang: string;
  soTaiKhoan: string;
  chuTaiKhoan: string;
}

/** Tài khoản nhận tiền của quỹ lấy từ cài đặt; chưa đặt → null. */
export function taiKhoanQuy(
  c: Pick<QuyCaiDat, 'ngan_hang_bin' | 'ngan_hang_ten' | 'so_tai_khoan' | 'chu_tai_khoan'> | null | undefined,
): TaiKhoanQuy | null {
  if (!c || !/^\d{6}$/.test(c.ngan_hang_bin) || !c.so_tai_khoan) return null;
  const nh = NGAN_HANG.find((n) => n.bin === c.ngan_hang_bin);
  return {
    bin: c.ngan_hang_bin,
    nganHang: c.ngan_hang_ten || nh?.ten || c.ngan_hang_bin,
    soTaiKhoan: c.so_tai_khoan,
    chuTaiKhoan: c.chu_tai_khoan,
  };
}

export function moTaTaiKhoan(tk: TaiKhoanQuy): string {
  return `${tk.nganHang} — STK ${tk.soTaiKhoan}${tk.chuTaiKhoan ? ` — ${tk.chuTaiKhoan}` : ''}`;
}

/** Nội dung chuyển khoản của một người (GH27 0042); đợt / dòng chưa có mã → ''. */
export function noiDungCkDong(dot: Pick<QuyDot, 'ma_ck'>, d: Pick<QuyDong, 'ma'>): string {
  return dot.ma_ck && d.ma !== null ? noiDungCk(dot.ma_ck, d.ma) : '';
}

/** Chuỗi VietQR để vẽ mã QR; chưa có tài khoản hoặc tài khoản sai → ''. */
export function chuoiVietQr(tk: TaiKhoanQuy | null, soTien: number, noiDung: string): string {
  if (!tk) return '';
  try {
    return taoVietQr({
      bin: tk.bin,
      soTaiKhoan: tk.soTaiKhoan,
      soTien: soTien > 0 ? Math.round(soTien) : 0,
      noiDung,
    });
  } catch {
    return '';
  }
}

// ---------------------------------------------------------------------
// Lọc, nhóm
// ---------------------------------------------------------------------
export type LocTrangThai = 'tat_ca' | TrangThaiDong;

export function locDong(
  rows: QuyDong[],
  opts: { chi: string | null; trangThai: LocTrangThai; query: string },
): QuyDong[] {
  const words = queryWords(opts.query);
  return rows.filter(
    (d) =>
      (opts.chi === null || d.chi === opts.chi) &&
      (opts.trangThai === 'tat_ca' || trangThaiDong(d) === opts.trangThai) &&
      (words.length === 0 || hasAllWords(`${foldVietnamese(d.ho_ten)} ${d.member_id.toLowerCase()}`, words)),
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
  let conThieu = 0;
  let soDu = 0;
  let soCanThu = 0;
  for (const d of rows) {
    phaiThu += d.phai_thu;
    daDong += d.da_dong;
    // Cộng phần thiếu của TỪNG người (như database): người đóng dư không bù
    // cho người chưa đóng. Trừ trên tổng thì tin nhắn ghi "còn thiếu 0 đ"
    // trong khi vẫn có người chưa đóng.
    conThieu += Math.max(d.phai_thu - d.da_dong, 0);
    const t = trangThaiDong(d);
    if (t !== 'mien' && t !== 'khong_thu') {
      soCanThu += 1;
      if (t === 'du') soDu += 1;
    }
  }
  return { phaiThu, daDong, conThieu, soDu, soCanThu };
}

// ---------------------------------------------------------------------
// Tin nhắn Zalo, trang in
// ---------------------------------------------------------------------
export function tinNhanZalo(
  dot: Pick<QuyDot, 'ten' | 'ngay_le' | 'muc_moi_suat' | 'cach_tinh' | 'han_thu'> & Partial<Pick<QuyDot, 'ma_ck'>>,
  tenChi: string,
  rows: QuyDong[],
  opts: { kemTen: boolean; nguoiThu?: string; taiKhoan?: TaiKhoanQuy | null },
): string {
  const maCk = dot.ma_ck ?? '';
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
      chua.forEach((d, i) => {
        const ck = opts.taiKhoan ? noiDungCkDong({ ma_ck: maCk }, d) : '';
        lines.push(
          `${i + 1}. ${d.ho_ten} — ${d.da_dong > 0 ? `còn ${formatVnd(conThieu(d))}` : formatVnd(d.phai_thu)}` +
            (ck ? ` — ND: ${ck}` : ''),
        );
      });
    }
  }
  if (opts.taiKhoan) {
    lines.push('', `Chuyển khoản: ${moTaTaiKhoan(opts.taiKhoan)}.`);
    if (maCk) {
      lines.push(
        opts.kemTen
          ? `Nội dung chuyển khoản: ghi đúng mã sau chữ "ND" bên cạnh tên (${maCk} + 4 số) để quỹ ghi sổ nhanh.`
          : `Nội dung chuyển khoản: ${maCk} + mã 4 số của từng người (xem trong mục Quỹ họ hoặc hỏi người thu).`,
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
  dot: Pick<QuyDot, 'ten' | 'ngay_le' | 'muc_moi_suat' | 'cach_tinh' | 'han_thu' | 'trang_thai'> &
    Partial<Pick<QuyDot, 'ma_ck'>>,
  tenChi: string,
  rows: QuyDong[],
  opts: { tenHo: string; truongChi?: string; inLuc?: Date; taiKhoan?: TaiKhoanQuy | null },
): string {
  const t = tongDong(rows);
  const e = escapeHtml;
  const maCk = dot.ma_ck ?? '';
  const coMa = !!maCk && rows.some((d) => d.ma !== null);
  const body = rows
    .map((d, i) => {
      const s = trangThaiDong(d);
      const ghiChu = [s === 'mien' ? `Miễn${d.ly_do_mien ? `: ${d.ly_do_mien}` : ''}` : '', d.ghi_chu]
        .filter(Boolean)
        .join('. ');
      return `<tr>
  <td class="c">${i + 1}</td>
  <td>${e(d.ho_ten)}</td>${coMa ? `\n  <td class="c ma">${e(noiDungCkDong({ ma_ck: maCk }, d))}</td>` : ''}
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
  td.ma { white-space: nowrap; font-family: "Courier New", monospace; font-size: 12px; }
  .ck { margin: 0 0 10px; padding: 6px 8px; border: 1px dashed #777; }
  tfoot td { font-weight: bold; }
  .foot { margin-top: 18px; display: flex; justify-content: space-between; }
  .foot div { text-align: center; width: 45%; }
  .tools { margin-bottom: 12px; text-align: right; }
  .tools button { font-size: 14px; padding: 6px 14px; cursor: pointer; }
  @media print { .tools { display: none; } body { padding: 0; } }
</style>
</head>
<body>
<div class="tools"><button type="button" data-in-trang>In trang này</button></div>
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
${
  opts.taiKhoan
    ? `<div class="ck">Chuyển khoản: <b>${e(moTaTaiKhoan(opts.taiKhoan))}</b>.${
        coMa ? ' Nội dung chuyển khoản ghi đúng cột “Mã CK” của từng người.' : ''
      }</div>`
    : ''
}
<table>
<thead><tr>
  <th>STT</th><th>Họ tên</th>${coMa ? '<th>Mã CK</th>' : ''}<th>Đời</th><th>Năm sinh</th><th>Phải thu</th><th>Đã đóng</th><th>Còn thiếu</th><th>Ký nhận</th><th>Ghi chú</th>
</tr></thead>
<tbody>
${body}
</tbody>
<tfoot><tr>
  <td colspan="${coMa ? 5 : 4}">Cộng (${rows.length} người)</td>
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

const CSS_BAO_CAO = `
  @page { size: A4; margin: 12mm 12mm; }
  * { box-sizing: border-box; }
  body { font-family: "Times New Roman", serif; color: #111; margin: 0; padding: 16px; font-size: 13.5px; }
  h1 { font-size: 19px; text-align: center; margin: 0 0 2px; text-transform: uppercase; }
  h2 { font-size: 15px; text-align: center; margin: 0 0 10px; font-weight: normal; }
  h3 { font-size: 14.5px; margin: 16px 0 6px; text-transform: uppercase; }
  table { width: 100%; border-collapse: collapse; }
  th, td { border: 1px solid #555; padding: 4px 6px; vertical-align: top; }
  th { background: #f3efe6; font-size: 12.5px; }
  td.c { text-align: center; } td.r { text-align: right; white-space: nowrap; }
  tr.sum td { font-weight: bold; background: #faf7f0; }
  .muted { color: #555; font-size: 12px; }
  .foot { margin-top: 22px; display: flex; justify-content: space-between; }
  .foot div { text-align: center; width: 45%; }
  .tools { margin-bottom: 12px; text-align: right; }
  .tools button { font-size: 14px; padding: 6px 14px; cursor: pointer; }
  @media print { .tools { display: none; } body { padding: 0; } }
`;

/**
 * Trang HTML khổ A4: báo cáo thu chi một đợt (tồn đầu, thu, chi theo hạng
 * mục, tồn cuối, tiền suất theo chi, phiếu chi, bảng vàng). Người ẩn danh
 * luôn in là "Người hảo tâm". Mọi chữ đều qua escapeHtml.
 */
export function htmlBaoCao(
  dot: Pick<QuyDot, 'ten' | 'ngay_le' | 'trang_thai'>,
  bc: { quy: QuyBaoCao; bao_cao_chi: QuyBaoCaoChi[]; phieu_chi: QuyPhieuChi[]; bang_vang: QuyBangVang[] },
  opts: { tenHo: string; inLuc?: Date; thuQuy?: string; kemBangVang?: boolean },
): string {
  const e = escapeHtml;
  const q = bc.quy;
  const money = (n: number) => e(groupDigits(n));
  const inLuc = opts.inLuc ?? new Date();
  const chiHopLe = bc.phieu_chi.filter((c) => !c.huy);
  const dongChi = bc.bao_cao_chi
    .map(
      (c) => `<tr>
  <td>${e(chiLabel(c))}</td>
  <td class="c">${c.so_du}/${c.so_can_thu}</td>
  <td class="r">${money(c.phai_thu)}</td>
  <td class="r">${money(c.da_thu)}</td>
  <td class="r">${c.con_thieu ? money(c.con_thieu) : ''}</td>
</tr>`,
    )
    .join('\n');
  const tongChi = bc.bao_cao_chi.reduce(
    (a, c) => ({
      du: a.du + c.so_du,
      can: a.can + c.so_can_thu,
      phai: a.phai + c.phai_thu,
      da: a.da + c.da_thu,
      thieu: a.thieu + c.con_thieu,
    }),
    { du: 0, can: 0, phai: 0, da: 0, thieu: 0 },
  );
  const dongHangMuc = q.theo_hang_muc
    .map(
      (h) =>
        `<tr><td>${e(HANG_MUC_LABELS[h.hang_muc])}</td><td class="c">${h.so_phieu}</td><td class="r">${money(h.so_tien)}</td></tr>`,
    )
    .join('\n');
  const dongPhieuChi = chiHopLe
    .map(
      (c) => `<tr>
  <td class="c">${c.so_phieu}</td>
  <td class="c">${e(formatNgay(c.ngay_chi))}</td>
  <td>${e(HANG_MUC_LABELS[c.hang_muc])}</td>
  <td>${e(c.noi_dung)}${c.nguoi_nhan ? `<div class="muted">Người nhận: ${e(c.nguoi_nhan)}</div>` : ''}</td>
  <td class="r">${money(c.so_tien)}</td>
</tr>`,
    )
    .join('\n');
  const bangVang =
    opts.kemBangVang !== false && bc.bang_vang.length
      ? `<h3>Bảng vàng công đức</h3>
<table>
<thead><tr><th>STT</th><th>Họ tên</th><th>Số tiền</th></tr></thead>
<tbody>
${bc.bang_vang
  .map((b, i) => `<tr><td class="c">${i + 1}</td><td>${e(tenBangVang(b))}</td><td class="r">${money(b.so_tien)}</td></tr>`)
  .join('\n')}
</tbody>
</table>`
      : '';
  return `<!DOCTYPE html>
<html lang="vi">
<head>
<meta charset="utf-8">
<title>${e(`Báo cáo thu chi — ${dot.ten}`)}</title>
<style>${CSS_BAO_CAO}</style>
</head>
<body>
<div class="tools"><button type="button" data-in-trang>In trang này</button></div>
<h1>Họ ${e(opts.tenHo)} — Báo cáo thu chi</h1>
<h2>${e(dotLabel(dot))}${dot.trang_thai === 'da_chot' ? ' · Đã chốt sổ' : ` · Số liệu đến ${e(formatThoiDiem(inLuc.toISOString()))}`}</h2>
<h3>Tổng hợp</h3>
<table>
<tbody>
<tr><td>Tồn quỹ đầu kỳ${q.ton_dau_lech ? ` <span class="muted">(${e(ghiChuTonDauLech(q))})</span>` : ''}</td><td class="r">${money(q.ton_dau)}</td></tr>
<tr><td>Thu tiền suất</td><td class="r">${money(q.thu_dinh)}</td></tr>
<tr><td>Thu công đức${q.so_nguoi_cong_duc ? ` (${q.so_nguoi_cong_duc} người)` : ''}</td><td class="r">${money(q.thu_cong_duc)}</td></tr>
<tr class="sum"><td>Tổng thu <span class="muted">(tiền mặt ${money(q.thu_tien_mat)}, chuyển khoản ${money(q.thu_chuyen_khoan)})</span></td><td class="r">${money(q.tong_thu)}</td></tr>
<tr class="sum"><td>Tổng chi <span class="muted">(tiền mặt ${money(q.chi_tien_mat)}, chuyển khoản ${money(q.chi_chuyen_khoan)})</span></td><td class="r">${money(q.tong_chi)}</td></tr>
<tr class="sum"><td>Tồn quỹ cuối kỳ</td><td class="r">${money(q.ton_cuoi)}</td></tr>
</tbody>
</table>
${
  bc.bao_cao_chi.length
    ? `<h3>Tiền suất theo chi</h3>
<table>
<thead><tr><th>Chi</th><th>Đã đủ</th><th>Phải thu</th><th>Đã thu</th><th>Còn thiếu</th></tr></thead>
<tbody>
${dongChi}
<tr class="sum"><td>Cộng</td><td class="c">${tongChi.du}/${tongChi.can}</td><td class="r">${money(tongChi.phai)}</td><td class="r">${money(tongChi.da)}</td><td class="r">${tongChi.thieu ? money(tongChi.thieu) : ''}</td></tr>
</tbody>
</table>`
    : ''
}
${
  q.theo_hang_muc.length
    ? `<h3>Chi theo hạng mục</h3>
<table>
<thead><tr><th>Hạng mục</th><th>Số phiếu</th><th>Số tiền</th></tr></thead>
<tbody>
${dongHangMuc}
<tr class="sum"><td colspan="2">Cộng</td><td class="r">${money(q.tong_chi)}</td></tr>
</tbody>
</table>
<h3>Chi tiết các khoản chi</h3>
<table>
<thead><tr><th>Số</th><th>Ngày</th><th>Hạng mục</th><th>Nội dung</th><th>Số tiền</th></tr></thead>
<tbody>
${dongPhieuChi}
</tbody>
</table>`
    : '<h3>Chi</h3><p>Chưa có khoản chi nào.</p>'
}
${bangVang}
<div class="foot">
  <div>In lúc ${e(formatThoiDiem(inLuc.toISOString()))}</div>
  <div>Thủ quỹ${opts.thuQuy ? `<br><br><br>${e(opts.thuQuy)}` : ''}</div>
</div>
</body>
</html>`;
}

/** Trang HTML khổ A4: bảng vàng công đức của một đợt (để in, dán ở nhà thờ họ). */
export function htmlBangVang(
  dot: Pick<QuyDot, 'ten' | 'ngay_le'>,
  bangVang: QuyBangVang[],
  opts: { tenHo: string },
): string {
  const e = escapeHtml;
  const tong = bangVang.reduce((a, b) => a + b.so_tien, 0);
  const body = bangVang
    .map(
      (b, i) =>
        `<tr><td class="c">${i + 1}</td><td>${e(tenBangVang(b))}</td><td class="r">${e(formatVnd(b.so_tien))}</td></tr>`,
    )
    .join('\n');
  return `<!DOCTYPE html>
<html lang="vi">
<head>
<meta charset="utf-8">
<title>${e(`Bảng vàng công đức — ${dot.ten}`)}</title>
<style>${CSS_BAO_CAO}
  h1 { font-size: 26px; color: #8a5a00; letter-spacing: 1px; margin-top: 8px; }
  h2 { font-size: 17px; }
  td { font-size: 15px; padding: 6px 8px; }
  .loi { text-align: center; font-style: italic; margin-top: 18px; }
</style>
</head>
<body>
<div class="tools"><button type="button" data-in-trang>In trang này</button></div>
<h1>Bảng vàng công đức</h1>
<h2>Họ ${e(opts.tenHo)} — ${e(dotLabel(dot))}</h2>
<table>
<thead><tr><th>STT</th><th>Họ tên</th><th>Số tiền</th></tr></thead>
<tbody>
${body || '<tr><td colspan="3" class="c">Chưa có ai công đức.</td></tr>'}
<tr class="sum"><td colspan="2">Tổng công đức (${bangVang.length} lượt ghi)</td><td class="r">${e(formatVnd(tong))}</td></tr>
</tbody>
</table>
<p class="loi">Dòng họ ${e(opts.tenHo)} xin ghi nhận và cảm ơn tấm lòng của bà con, con cháu.</p>
</body>
</html>`;
}

/** Tin nhắn báo cáo thu chi gửi nhóm Zalo của họ. */
export function tinNhanBaoCao(
  dot: Pick<QuyDot, 'ten' | 'ngay_le' | 'trang_thai'>,
  q: QuyBaoCao,
  bangVang: QuyBangVang[],
  opts: { kemBangVang: boolean; ngay?: Date },
): string {
  const lines: string[] = [];
  lines.push(`BÁO CÁO THU CHI — ${dotLabel(dot).toUpperCase()}`);
  lines.push(dot.trang_thai === 'da_chot' ? 'Đã chốt sổ.' : `Số liệu đến ngày ${formatNgay(todayIso(opts.ngay))}.`);
  lines.push('', `Tồn quỹ đầu: ${formatVnd(q.ton_dau)}`);
  if (q.ton_dau_lech) lines.push(`(${ghiChuTonDauLech(q)})`);
  lines.push(
    `Thu: ${formatVnd(q.tong_thu)} (tiền suất ${formatVnd(q.thu_dinh)}, công đức ${formatVnd(q.thu_cong_duc)}` +
      (q.so_nguoi_cong_duc ? ` của ${q.so_nguoi_cong_duc} người` : '') +
      ')',
  );
  lines.push(`Chi: ${formatVnd(q.tong_chi)}`);
  for (const h of q.theo_hang_muc) lines.push(`- ${HANG_MUC_LABELS[h.hang_muc]}: ${formatVnd(h.so_tien)}`);
  lines.push(`Tồn quỹ cuối: ${formatVnd(q.ton_cuoi)}`);
  if (opts.kemBangVang && bangVang.length) {
    lines.push('', 'Bảng vàng công đức:');
    bangVang.forEach((b, i) => lines.push(`${i + 1}. ${tenBangVang(b)} — ${formatVnd(b.so_tien)}`));
  }
  lines.push('', 'Xin cảm ơn bà con, con cháu đã chung tay đóng góp.');
  return lines.join('\n');
}
