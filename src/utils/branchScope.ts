// Phạm vi chi phía trình duyệt, tính giống hàm branch_member_ids() ở
// database (supabase/migrations/100_tai_khoan_ca_nhan.sql): người gốc +
// mọi người nối tới qua id_bo, id_me, id_chong (con cháu và vợ/chồng).
// Chỉ dùng để ẩn/hiện nút; quyền thật do database kiểm.
import type { FieldDelta, Member, PendingRequest } from '../types/genealogy';
import { foldVietnamese } from './textSearch';

export { foldVietnamese };

export function branchMemberIds(members: Member[], roots: string[]): Set<string> {
  const ids = new Set<string>();
  if (roots.length === 0) return ids;
  const linked = new Map<string, string[]>();
  const link = (from: string, to: string) => {
    if (!from) return;
    const list = linked.get(from);
    if (list) list.push(to);
    else linked.set(from, [to]);
  };
  const known = new Set<string>();
  for (const m of members) {
    known.add(m.id);
    link(m.id_bo, m.id);
    link(m.id_me, m.id);
    link(m.id_chong, m.id);
  }
  const stack = roots.filter((r) => known.has(r));
  while (stack.length > 0) {
    const id = stack.pop() as string;
    if (ids.has(id)) continue;
    ids.add(id);
    for (const next of linked.get(id) ?? []) stack.push(next);
  }
  return ids;
}

const newValue = (changes: Record<string, FieldDelta>, field: string): string => {
  const v = changes[field]?.new;
  return v === undefined || v === null ? '' : String(v);
};

/**
 * Đề xuất thuộc chi: người được sửa nằm trong chi; người mới (chưa có trên
 * cây) thì bố / chồng / mẹ trong đề xuất phải trong chi. Giống
 * request_in_my_branch() ở database.
 */
export function requestInBranch(
  req: Pick<PendingRequest, 'target_id' | 'changes'>,
  memberIds: Set<string>,
  branchIds: Set<string>,
): boolean {
  if (memberIds.has(req.target_id)) return branchIds.has(req.target_id);
  return ['id_bo', 'id_chong', 'id_me'].some((f) => {
    const id = newValue(req.changes ?? {}, f);
    return id !== '' && branchIds.has(id);
  });
}

/** Mô tả ngắn một người để chọn trong danh sách (phân biệt người trùng tên). */
export function memberLabel(m: Member, byId: Map<string, Member>): string {
  const father = m.id_bo ? byId.get(m.id_bo) : undefined;
  const husband = m.id_chong ? byId.get(m.id_chong) : undefined;
  const rel = father
    ? `con ${father.ho_ten}`
    : husband
      ? `vợ ${husband.ho_ten}`
      : '';
  return `${m.ho_ten} · Đời ${m.doi}${rel ? ` · ${rel}` : ''} · ${m.id}`;
}

/**
 * Xem được số điện thoại, địa chỉ của `memberId` (Luật Bảo vệ dữ liệu cá
 * nhân): Admin; trưởng chi với người trong chi (`branchIds` rỗng nếu không
 * phải trưởng chi); chính người đó (`linkedMemberId` = người trên cây gắn với
 * tài khoản đang hoạt động, rỗng nếu chưa gắn hoặc chưa được duyệt).
 */
export function canViewPrivateFields(
  viewer: { isAdmin: boolean; branchIds: ReadonlySet<string>; linkedMemberId: string },
  memberId: string,
): boolean {
  if (!memberId) return false;
  return viewer.isAdmin || viewer.branchIds.has(memberId) || viewer.linkedMemberId === memberId;
}

/** Tìm người theo tên (không dấu) hoặc mã, tối đa `limit` kết quả. */
export function searchMembers(members: Member[], query: string, limit = 20): Member[] {
  const q = foldVietnamese(query);
  if (!q) return [];
  const words = q.split(/\s+/);
  const out: Member[] = [];
  for (const m of members) {
    const hay = `${foldVietnamese(m.ho_ten)} ${m.id.toLowerCase()}`;
    if (words.every((w) => hay.includes(w))) {
      out.push(m);
      if (out.length >= limit) break;
    }
  }
  return out;
}
