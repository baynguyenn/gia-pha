import { CSV_COLUMNS } from '../types/genealogy';
import { chuanLoaiCon } from './loaiCon';
import { chuanLoaiVo } from './nhieuVo';
import type { CsvColumnKey, FieldDelta, Member, XacNhanStatus } from '../types/genealogy';

/** Chuẩn hoá một dòng members (từ database, localStorage hoặc đề xuất) về kiểu Member. */
export function normalizeMemberRow(row: any): Member {
  return {
    id: String(row.id ?? '').trim(),
    ho_ten: String(row.ho_ten ?? '').trim(),
    ten_khac: String(row.ten_khac ?? '').trim(),
    vai_tro: ['xuat_dinh', 'vo_dau', 'con_gai'].includes(row.vai_tro) ? row.vai_tro : 'xuat_dinh',
    gioi_tinh: row.gioi_tinh === 'Nu' ? 'Nu' : 'Nam',
    doi: Math.max(1, Number(row.doi) || 1),
    id_bo: String(row.id_bo ?? '').trim(),
    id_chong: String(row.id_chong ?? '').trim(),
    thu_tu: Math.max(1, Number(row.thu_tu) || 1),
    trang_thai: row.trang_thai === 'da_mat' ? 'da_mat' : 'con_song',
    nam_sinh: String(row.nam_sinh ?? '').trim(),
    ngay_mat: String(row.ngay_mat ?? '').trim(),
    ngay_gio_am: String(row.ngay_gio_am ?? '').trim(),
    thong_tin_chong: String(row.thong_tin_chong ?? '').trim(),
    nghe_nghiep: String(row.nghe_nghiep ?? '').trim(),
    noi_cong_tac: String(row.noi_cong_tac ?? '').trim(),
    hoc_vi: String(row.hoc_vi ?? '').trim(),
    hoc_ham: String(row.hoc_ham ?? '').trim(),
    giai_thuong: String(row.giai_thuong ?? '').trim(),
    so_dien_thoai: String(row.so_dien_thoai ?? '').trim(),
    dia_chi: String(row.dia_chi ?? '').trim(),
    ghi_chu: String(row.ghi_chu ?? '').trim(),
    chua_xac_minh: row.chua_xac_minh === true || row.chua_xac_minh === 1 || row.chua_xac_minh === '1',
    id_me: String(row.id_me ?? '').trim(),
    loai_con: chuanLoaiCon(row.loai_con),
    id_bo_de: String(row.id_bo_de ?? '').trim(),
    loai_vo: chuanLoaiVo(row.loai_vo),
    xac_nhan: (['chua', 'cho_duyet', 'da_xac_nhan', 'tranh_chap'].includes(row.xac_nhan)
      ? row.xac_nhan
      : 'chua') as XacNhanStatus,
    xac_nhan_boi: String(row.xac_nhan_boi ?? '').trim(),
    xac_nhan_luc: row.xac_nhan_luc ? String(row.xac_nhan_luc) : null,
    version: Math.max(1, Number(row.version) || 1),
    updated_at: row.updated_at,
  };
}

/**
 * Ghép các ô thay đổi của một đề xuất vào hồ sơ (chưa tăng version).
 * Người chưa có trên cây thì dựng hồ sơ mới từ các ô đề xuất.
 * Ô xung đột (giá trị hiện tại khác giá trị cũ lúc đề xuất) mà người duyệt
 * chọn "giữ hiện tại" thì bỏ qua.
 */
export function buildMemberFromChanges(
  existing: Member | undefined,
  targetId: string,
  changes: Record<string, FieldDelta>,
  conflictResolutions: Record<string, 'keep_current' | 'use_new'> = {},
): Member {
  if (!existing) {
    const draft: any = {
      id: targetId,
      ho_ten: 'THÀNH VIÊN MỚI',
      ten_khac: '',
      vai_tro: 'xuat_dinh',
      gioi_tinh: 'Nam',
      doi: 1,
      id_bo: '',
      id_chong: '',
      thu_tu: 1,
      trang_thai: 'con_song',
      nam_sinh: '',
      ngay_mat: '',
      ngay_gio_am: '',
      thong_tin_chong: '',
      nghe_nghiep: '',
      noi_cong_tac: '',
      hoc_vi: '',
      hoc_ham: '',
      giai_thuong: '',
      so_dien_thoai: '',
      dia_chi: '',
      ghi_chu: '',
      chua_xac_minh: false,
      id_me: '',
      loai_con: '',
      id_bo_de: '',
      loai_vo: '',
      version: 1,
    };
    for (const col of CSV_COLUMNS) {
      if (changes[col] !== undefined) {
        draft[col] = changes[col].new;
      }
    }
    // Mã do người duyệt quyết định (có thể là mã mới cấp lại), KHÔNG lấy
    // changes.id: mã trong đề xuất trỏ tới người đang có thì sẽ ghi đè họ.
    draft.id = targetId;
    return normalizeMemberRow(draft);
  }
  const merged: any = { ...existing };
  for (const [field, delta] of Object.entries(changes)) {
    // Đề xuất sửa không bao giờ đổi mã người.
    if (field === '_action' || field === 'id') continue;
    if (!CSV_COLUMNS.includes(field as CsvColumnKey)) continue;
    const currentVal = String((existing as any)[field] ?? '');
    const oldVal = String(delta.old ?? '');
    if (currentVal !== oldVal && conflictResolutions[field] === 'keep_current') continue;
    merged[field] = delta.new;
  }
  return normalizeMemberRow(merged);
}
