import type { Member } from '../types/genealogy';

/** Thành viên tích chọn con + xác nhận thông tin: áp dụng id_me ngay, ghi nhật ký người xác nhận. */
export function motherConfirmRows(changes: { child: Member; motherId: string }[]) {
  return changes.map(({ child, motherId }) => ({ ...child, id_me: motherId }));
}
export function motherConfirmNote(mother: Member, changes: { child: Member; motherId: string }[], byName: string) {
  const assigned = changes.filter((c) => c.motherId === mother.id).map((c) => c.child.ho_ten);
  const removed = changes.filter((c) => !c.motherId).map((c) => c.child.ho_ten);
  const parts = [];
  if (assigned.length) parts.push(`gán con cho ${mother.ho_ten}: ${assigned.join(', ')}`);
  if (removed.length) parts.push(`gỡ gán mẹ ${mother.ho_ten} của: ${removed.join(', ')}`);
  return `Thành viên xác nhận thông tin — ${parts.join('; ')}. Người xác nhận: ${byName}.`;
}
