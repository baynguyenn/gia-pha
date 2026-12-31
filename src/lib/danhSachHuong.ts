/**
 * Đọc, ghi danh sách thắp hương: trên Supabase qua các hàm gift_lists,
 * save_gift_list, delete_gift_list; ở bản chạy thử (chưa nối máy chủ) thì lưu
 * trong trình duyệt này. Mọi hàm trả về toàn bộ các danh sách sau khi làm.
 */
import { supabase } from './supabase';
import { loiMayChu, toDanhSachHuong, type DanhSachHuong, type DanhSachNhap } from '../utils/danhSachHuong';

const KHOA = 'gia_pha_danh_sach_huong_v1';

function docMay(): DanhSachHuong[] {
  try {
    return toDanhSachHuong(JSON.parse(window.localStorage.getItem(KHOA) ?? '[]'));
  } catch {
    return [];
  }
}

function ghiMay(ds: DanhSachHuong[]): DanhSachHuong[] {
  const xep = [...ds].sort((a, b) => b.ngay.localeCompare(a.ngay));
  window.localStorage.setItem(KHOA, JSON.stringify(xep));
  return xep;
}

async function goi(fn: string, args?: Record<string, unknown>): Promise<DanhSachHuong[]> {
  const { data, error } = await supabase!.rpc(fn, args);
  if (error) throw new Error(loiMayChu(error.message));
  return toDanhSachHuong(data);
}

export async function taiDanhSach(): Promise<DanhSachHuong[]> {
  return supabase ? goi('gift_lists') : docMay();
}

/** cu = null: tạo danh sách mới. */
export async function luuDanhSach(cu: DanhSachHuong | null, nhap: DanhSachNhap): Promise<DanhSachHuong[]> {
  if (supabase) {
    return goi('save_gift_list', {
      p_id: cu?.id ?? null,
      p_phien_ban: cu?.phien_ban ?? 0,
      p_tieu_de: nhap.tieu_de,
      p_ngay: nhap.ngay || null,
      p_ghi_chu: nhap.ghi_chu,
      p_dong: nhap.dong,
    });
  }
  const moi: DanhSachHuong = {
    ...nhap,
    id: cu?.id ?? `may-${Date.now()}`,
    phien_ban: (cu?.phien_ban ?? 0) + 1,
    luu_boi: 'Bạn (bản chạy thử)',
    luu_luc: new Date().toISOString(),
  };
  return ghiMay([moi, ...docMay().filter((d) => d.id !== moi.id)]);
}

export async function xoaDanhSach(id: string): Promise<DanhSachHuong[]> {
  return supabase ? goi('delete_gift_list', { p_id: id }) : ghiMay(docMay().filter((d) => d.id !== id));
}
