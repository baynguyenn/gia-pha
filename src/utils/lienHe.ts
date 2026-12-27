// SĐT / địa chỉ: ai xem được của ai (bản tính ở trình duyệt, khớp hàm
// member_contacts() ở database) và cách gửi hai ô này lên máy chủ mà không
// ghi đè mất giá trị người sửa chưa từng thấy.
//
// Vì sao cần: máy chủ chỉ trả SĐT / địa chỉ của người trong phạm vi lúc tải.
// Khi một nhánh được chuyển vào chi của trưởng chi, con cháu của nhánh đó lọt
// vào phạm vi nhưng màn hình vẫn giữ hai ô TRỐNG tải từ trước. Nếu coi "trống"
// là "không có" rồi gửi lên thì xóa mất số điện thoại, địa chỉ thật.
import type { Member } from '../types/genealogy';
import { branchMemberIds } from './branchScope';

/** SĐT + địa chỉ theo mã người: { id: [so_dien_thoai, dia_chi] }. */
export type ContactMap = Record<string, [string, string]>;

export interface ContactViewer {
  admin: boolean;
  /** Tài khoản đang hoạt động, không phải tài khoản dùng chung. */
  active: boolean;
  truongChi: boolean;
  branchRoots: string[];
  /** Người trên cây gắn với tài khoản ('' = chưa gắn). */
  myMemberId: string;
}

/** Mã những người mà tài khoản này xem được SĐT / địa chỉ. */
export function contactVisibleIds(rows: Member[], v: ContactViewer): Set<string> {
  if (v.admin) return new Set(rows.map((m) => m.id));
  const out = new Set<string>();
  if (!v.active) return out;
  if (v.truongChi) for (const id of branchMemberIds(rows, v.branchRoots)) out.add(id);
  if (v.myMemberId) out.add(v.myMemberId);
  return out;
}

/**
 * Trước khi lưu: mã những dòng ĐANG CÓ trên máy chủ mà người sửa xem được
 * liên hệ nhưng màn hình chưa tải liên hệ của họ (`loaded` không có). Phải
 * hỏi máy chủ hai ô đó rồi mới gửi (xem fillUnloadedContact).
 */
export function contactIdsToFetch(
  rows: Pick<Member, 'id'>[],
  o: { isNew: (id: string) => boolean; canSee: (id: string) => boolean; loaded: ReadonlySet<string> },
): string[] {
  return rows.filter((m) => !o.isNew(m.id) && o.canSee(m.id) && !o.loaded.has(m.id)).map((m) => m.id);
}

/**
 * Dòng chưa tải liên hệ: ô đang trống trên màn hình thì giữ giá trị máy chủ
 * (người sửa chưa từng thấy nên không thể cố ý xóa); ô người sửa đã gõ thì
 * lấy giá trị vừa gõ.
 */
export function fillUnloadedContact<T extends { so_dien_thoai: string; dia_chi: string }>(
  m: T,
  server: [string, string] | undefined,
): T {
  const [sdt, dc] = server ?? ['', ''];
  const next = { so_dien_thoai: m.so_dien_thoai || sdt, dia_chi: m.dia_chi || dc };
  return next.so_dien_thoai === m.so_dien_thoai && next.dia_chi === m.dia_chi ? m : { ...m, ...next };
}

/**
 * Gắn liên hệ vừa tải cho những người mới lọt vào phạm vi xem. Chỉ ghi khi
 * máy chủ có giá trị: người vừa thêm (chưa kịp lưu) giữ nguyên ô đang gõ.
 */
export function mergeNewlyVisibleContacts<T extends { id: string; so_dien_thoai: string; dia_chi: string }>(
  rows: T[],
  map: ContactMap,
  only: ReadonlySet<string>,
): T[] {
  let changed = false;
  const next = rows.map((m) => {
    const c = only.has(m.id) ? map[m.id] : undefined;
    if (!c || (m.so_dien_thoai === c[0] && m.dia_chi === c[1])) return m;
    changed = true;
    return { ...m, so_dien_thoai: c[0], dia_chi: c[1] };
  });
  return changed ? next : rows;
}

/** Người ra khỏi phạm vi xem: bỏ SĐT / địa chỉ đang giữ trên máy. */
export function clearContacts<T extends { id: string; so_dien_thoai: string; dia_chi: string }>(
  rows: T[],
  ids: ReadonlySet<string>,
): T[] {
  if (ids.size === 0) return rows;
  let changed = false;
  const next = rows.map((m) => {
    if (!ids.has(m.id) || (m.so_dien_thoai === '' && m.dia_chi === '')) return m;
    changed = true;
    return { ...m, so_dien_thoai: '', dia_chi: '' };
  });
  return changed ? next : rows;
}
