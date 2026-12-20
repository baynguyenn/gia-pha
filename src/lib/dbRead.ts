// Đọc dữ liệu từ Supabase: danh sách cột công khai của bảng members và đọc
// hết một bảng theo trang (API Supabase mặc định cắt mỗi lần đọc ở 1.000
// dòng, nên gia phả trên 1.000 người phải đọc nhiều trang).

/**
 * Cột bảng members mà mọi tài khoản đã duyệt đọc được. KHÔNG gồm
 * so_dien_thoai và dia_chi: hai cột này chỉ đọc qua hàm member_contacts()
 * theo vai trò (xem supabase/schema.sql mục 6).
 */
export const MEMBER_PUBLIC_COLUMNS =
  'id, ho_ten, ten_khac, vai_tro, gioi_tinh, doi, id_bo, id_chong, thu_tu, trang_thai, ' +
  'nam_sinh, ngay_mat, ngay_gio_am, thong_tin_chong, nghe_nghiep, noi_cong_tac, ' +
  'hoc_vi, hoc_ham, giai_thuong, ghi_chu, chua_xac_minh, id_me, loai_con, id_bo_de, loai_vo, ' +
  'xac_nhan, xac_nhan_boi, xac_nhan_luc, version, updated_at';

export const PAGE_SIZE = 1000;

interface PageResult<T> {
  data: T[] | null;
  error: { message: string; code?: string } | null;
  count?: number | null;
}

/**
 * Đọc hết các dòng của một câu truy vấn. `page(from, to)` trả về câu truy
 * vấn đã `.range(from, to)`, sắp xếp theo một thứ tự KHÔNG trùng (thêm khóa
 * chính làm tiêu chí cuối) và nên chọn `{ count: 'exact' }` để biết tổng số
 * dòng — nhờ đó vẫn đọc đủ khi máy chủ đặt trần thấp hơn 1.000 dòng mỗi lần.
 */
export async function fetchAllRows<T>(
  page: (from: number, to: number) => PromiseLike<PageResult<T>>,
  maxRows = 100000,
): Promise<{ data: T[] | null; error: { message: string; code?: string } | null }> {
  const rows: T[] = [];
  let total: number | null = null;
  while (rows.length < maxRows) {
    const from = rows.length;
    const { data, error, count } = await page(from, from + PAGE_SIZE - 1);
    if (error) return { data: null, error };
    const got = data ?? [];
    rows.push(...got);
    if (typeof count === 'number') total = count;
    if (got.length === 0) break;
    if (total !== null ? rows.length >= total : got.length < PAGE_SIZE) break;
  }
  return { data: rows, error: null };
}

/** Chia mảng thành các đoạn (dùng cho điều kiện `in (...)` dài). */
export function chunk<T>(items: T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size));
  return out;
}
