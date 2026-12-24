// Gọi các RPC sổ quỹ họ (migration 101_quy_ho.sql). Lỗi từ database đã là
// câu tiếng Việt; ở đây chỉ dịch các lỗi chung (chưa cài migration, mất
// mạng, không có quyền).
import { friendlyPermissionError } from './account';
import { supabase } from './supabase';
import {
  normalizeCaiDat,
  normalizeDot,
  normalizeKetQuaSaoKe,
  normalizeNhatKy,
  normalizeTaiKhoan,
  normalizeXemDot,
  type HangMuc,
  type HinhThuc,
  type QuyCaiDat,
  type QuyCaiDatInput,
  type QuyDot,
  type QuyDotInput,
  type QuyKetQuaSaoKe,
  type QuyNhatKy,
  type QuyTaiKhoan,
  type QuyXemDot,
} from '../utils/quyHo';

type RpcError = { code?: string; message?: string } | null;
/** Phần tối thiểu của Supabase client mà sổ quỹ cần (dễ thay khi thử). */
export interface RpcClient {
  rpc: (fn: string, args?: Record<string, unknown>) => PromiseLike<{ data: unknown; error: RpcError }>;
}

export function friendlyQuyError(error: RpcError): string {
  const code = error?.code ?? '';
  const msg = error?.message ?? '';
  if (code === 'PGRST202' || code === '42883' || /Could not find the function|function .*quy_.* does not exist/i.test(msg)) {
    return 'Máy chủ chưa cài sổ quỹ: chạy file supabase/migrations/101_quy_ho.sql trong Supabase SQL Editor.';
  }
  if (/Failed to fetch|NetworkError|Load failed|network/i.test(msg)) {
    return 'Mất kết nối mạng, thử lại sau.';
  }
  return friendlyPermissionError(msg) || 'Có lỗi, thử lại sau.';
}

export interface GhiThuInput {
  dotId: string;
  /** Trống = người ngoài cây (chỉ công đức, cần hoTen). */
  memberId: string;
  hoTen: string;
  soTienDinh: number;
  soTienCongDuc: number;
  hinhThuc: HinhThuc;
  /** 'YYYY-MM-DD' */
  ngayThu: string;
  ghiChu: string;
  anDanh: boolean;
}

export interface GhiChiInput {
  dotId: string;
  hangMuc: HangMuc;
  noiDung: string;
  soTien: number;
  hinhThuc: HinhThuc;
  /** 'YYYY-MM-DD' */
  ngayChi: string;
  nguoiNhan: string;
  ghiChu: string;
}

/** Một dòng sao kê đã ghép người, gửi quy_ghi_sao_ke. */
export interface DongGhiSaoKe {
  member_id: string;
  dinh: number;
  cong_duc: number;
  /** 'YYYY-MM-DD' */
  ngay: string;
  noi_dung: string;
  /** Khóa dòng sao kê (chống ghi trùng khi dán lại). */
  khoa: string;
}

export interface BaoDongInput {
  dotId: string;
  memberId: string;
  soTien: number;
  hinhThuc: HinhThuc;
  /** 'YYYY-MM-DD' */
  ngay: string;
  ghiChu: string;
}

export type XuLyBaoInput =
  | { baoId: string; hanhDong: 'ghi'; soTienDinh: number; soTienCongDuc: number; ngay: string }
  | { baoId: string; hanhDong: 'da_co'; phieuId: string }
  | { baoId: string; hanhDong: 'tu_choi'; lyDo: string };

export function createQuyApi(client: RpcClient | null) {
  async function call(fn: string, args: Record<string, unknown> = {}): Promise<unknown> {
    if (!client) throw new Error('Sổ quỹ cần máy chủ Supabase (chế độ dữ liệu mẫu trên máy không có sổ quỹ).');
    const { data, error } = await client.rpc(fn, args);
    if (error) throw new Error(friendlyQuyError(error));
    return data;
  }
  return {
    available: Boolean(client),
    async dsDot(): Promise<QuyDot[]> {
      const data = await call('quy_ds_dot');
      return Array.isArray(data) ? data.map(normalizeDot) : [];
    },
    async xemDot(dotId: string): Promise<QuyXemDot> {
      return normalizeXemDot(await call('quy_xem_dot', { p_dot_id: dotId }));
    },
    async nhatKy(dotId: string): Promise<QuyNhatKy[]> {
      return normalizeNhatKy(await call('quy_nhat_ky_dot', { p_dot_id: dotId }));
    },
    async luuDot(input: QuyDotInput): Promise<string> {
      return String(await call('quy_luu_dot', { p_dot: input }));
    },
    async lapDanhSach(dotId: string): Promise<{ them: number; bo: number; cap_nhat: number; giu: number }> {
      const r = (await call('quy_lap_danh_sach', { p_dot_id: dotId })) as Record<string, unknown> | null;
      return {
        them: Number(r?.them ?? 0),
        bo: Number(r?.bo ?? 0),
        cap_nhat: Number(r?.cap_nhat ?? 0),
        // Người đã đóng nhiều hơn mức mới / sẽ thành miễn: máy chủ giữ nguyên dòng.
        giu: Number(r?.giu ?? 0),
      };
    },
    async chotDot(dotId: string, chot: boolean): Promise<void> {
      await call('quy_chot_dot', { p_dot_id: dotId, p_chot: chot });
    },
    async xoaDot(dotId: string): Promise<void> {
      await call('quy_xoa_dot', { p_dot_id: dotId });
    },
    async suaDong(dotId: string, memberId: string, soTien: number, mien: boolean, lyDo: string, ghiChu: string) {
      await call('quy_sua_dong', {
        p_dot_id: dotId, p_member_id: memberId, p_so_tien: soTien, p_mien: mien, p_ly_do: lyDo, p_ghi_chu: ghiChu,
      });
    },
    async themNguoi(dotId: string, memberId: string, soTien: number, ghiChu: string) {
      await call('quy_them_nguoi', { p_dot_id: dotId, p_member_id: memberId, p_so_tien: soTien, p_ghi_chu: ghiChu });
    },
    async boDong(dotId: string, memberId: string) {
      await call('quy_bo_dong', { p_dot_id: dotId, p_member_id: memberId });
    },
    async ghiThu(x: GhiThuInput): Promise<{ so_phieu: number; loai: string; so_tien: number }[]> {
      const r = (await call('quy_ghi_thu', {
        p_dot_id: x.dotId,
        p_member_id: x.memberId,
        p_ho_ten: x.hoTen,
        p_so_tien_dinh: x.soTienDinh,
        p_so_tien_cong_duc: x.soTienCongDuc,
        p_hinh_thuc: x.hinhThuc,
        p_ngay_thu: x.ngayThu,
        p_ghi_chu: x.ghiChu,
        p_an_danh: x.anDanh,
      })) as { phieu?: { so_phieu: number; loai: string; so_tien: number }[] } | null;
      return r?.phieu ?? [];
    },
    async huyPhieu(phieuId: string, lyDo: string) {
      await call('quy_huy_phieu', { p_phieu_id: phieuId, p_ly_do: lyDo });
    },

    // ---- Giai đoạn 2: phiếu chi, công bố, cài đặt, thủ quỹ ----
    async ghiChi(x: GhiChiInput): Promise<{ id: string; so_phieu: number }> {
      const r = (await call('quy_ghi_chi', {
        p_dot_id: x.dotId,
        p_hang_muc: x.hangMuc,
        p_noi_dung: x.noiDung,
        p_so_tien: x.soTien,
        p_hinh_thuc: x.hinhThuc,
        p_ngay_chi: x.ngayChi,
        p_nguoi_nhan: x.nguoiNhan,
        p_ghi_chu: x.ghiChu,
      })) as Record<string, unknown> | null;
      return { id: String(r?.id ?? ''), so_phieu: Number(r?.so_phieu ?? 0) };
    },
    async huyChi(phieuId: string, lyDo: string) {
      await call('quy_huy_chi', { p_phieu_id: phieuId, p_ly_do: lyDo });
    },
    async congBo(dotId: string, congBo: boolean) {
      await call('quy_cong_bo', { p_dot_id: dotId, p_cong_bo: congBo });
    },
    async layCaiDat(): Promise<QuyCaiDat> {
      return normalizeCaiDat(await call('quy_lay_cai_dat'));
    },
    async luuCaiDat(x: QuyCaiDatInput) {
      await call('quy_luu_cai_dat', { p_cai_dat: x });
    },
    async dsTaiKhoan(): Promise<QuyTaiKhoan[]> {
      return normalizeTaiKhoan(await call('quy_ds_tai_khoan'));
    },
    async datThuQuy(userId: string, bat: boolean) {
      await call('quy_dat_thu_quy', { p_user_id: userId, p_bat: bat });
    },

    // ---- Giai đoạn 3: ghi hàng loạt từ sao kê ----
    async ghiSaoKe(dotId: string, dong: DongGhiSaoKe[]): Promise<QuyKetQuaSaoKe> {
      return normalizeKetQuaSaoKe(await call('quy_ghi_sao_ke', { p_dot_id: dotId, p_dong: dong }));
    },

    // ---- Giai đoạn 4: thành viên tự báo đã đóng ----
    async baoDong(x: BaoDongInput): Promise<string> {
      return String(
        await call('quy_bao_dong', {
          p_dot_id: x.dotId,
          p_member_id: x.memberId,
          p_so_tien: x.soTien,
          p_hinh_thuc: x.hinhThuc,
          p_ngay: x.ngay,
          p_ghi_chu: x.ghiChu,
        }),
      );
    },
    async rutBao(baoId: string) {
      await call('quy_rut_bao', { p_bao_id: baoId });
    },
    async xuLyBao(x: XuLyBaoInput) {
      await call('quy_xu_ly_bao', {
        p_bao_id: x.baoId,
        p_hanh_dong: x.hanhDong,
        p_so_tien_dinh: x.hanhDong === 'ghi' ? x.soTienDinh : 0,
        p_so_tien_cong_duc: x.hanhDong === 'ghi' ? x.soTienCongDuc : 0,
        p_ngay: x.hanhDong === 'ghi' && x.ngay ? x.ngay : null,
        p_phieu_id: x.hanhDong === 'da_co' ? x.phieuId : null,
        p_ly_do: x.hanhDong === 'tu_choi' ? x.lyDo : '',
      });
    },
  };
}

export type QuyApi = ReturnType<typeof createQuyApi>;

export const quyApi: QuyApi = createQuyApi(
  supabase ? { rpc: (fn, args) => supabase!.rpc(fn, args) } : null,
);

/**
 * Mở trang in trong tab mới (bấm "In" hoặc Ctrl+P ở đó). Trình duyệt chặn
 * cửa sổ bật lên thì in qua khung ẩn ngay trên trang này.
 */
export function moTrangIn(html: string): void {
  const w = window.open('', '_blank');
  if (w) {
    w.document.open();
    w.document.write(html);
    w.document.close();
    // Nút "In trang này": gắn việc bấm từ trang này. Trang mới mang theo
    // Content-Security-Policy (script-src 'self') nên onclick viết trong HTML
    // bị trình duyệt chặn.
    w.document.querySelectorAll('[data-in-trang]').forEach((btn) => {
      btn.addEventListener('click', () => w.print());
    });
    w.focus();
    return;
  }
  const frame = document.createElement('iframe');
  frame.style.position = 'fixed';
  frame.style.width = '0';
  frame.style.height = '0';
  frame.style.border = '0';
  frame.srcdoc = html;
  frame.onload = () => {
    frame.contentWindow?.print();
    setTimeout(() => frame.remove(), 60_000);
  };
  document.body.appendChild(frame);
}
