// Hoàn tác: chỉ đảo ngược đúng những gì MỘT thao tác đã đổi.
//
// Trước 1/2027 mục Hoàn tác giữ ảnh chụp cả cây lúc thao tác, và bấm Hoàn tác
// là đưa cả cây về ảnh chụp đó: mọi thứ người khác sửa, thêm sau thời điểm ấy
// cũng bị trả về cũ hoặc xóa (màn So sánh tích sẵn mọi ô). Giờ mỗi mục giữ
// thêm phần chênh lệch của chính thao tác; khi hoàn tác, phần chênh lệch đó
// được đảo ngược trên cây HIỆN TẠI, thay đổi của người khác giữ nguyên.
import type { Member } from '../types/genealogy';

export interface UndoOps {
  /** Người đang có bị thao tác sửa: các ô bị đổi, kèm giá trị TRƯỚC thao tác. */
  changed: { id: string; old: Partial<Member> }[];
  /** Mã những người thao tác thêm mới. */
  added: string[];
  /** Những người thao tác xóa (bản ngay trước khi xóa). */
  removed: Member[];
}

/** Ô kỹ thuật, không phải nội dung thao tác đổi. */
const BO_QUA = new Set(['version', 'updated_at']);

/** Phần chênh lệch của một thao tác: cây ngay trước (before) và ngay sau (after). */
export function undoOpsFromDiff(before: Member[], after: Member[]): UndoOps {
  const beforeById = new Map(before.map((m) => [m.id, m]));
  const afterIds = new Set(after.map((m) => m.id));
  const ops: UndoOps = { changed: [], added: [], removed: [] };
  for (const m of after) {
    const b = beforeById.get(m.id);
    if (!b) {
      ops.added.push(m.id);
      continue;
    }
    if (b === m) continue;
    const old: Record<string, unknown> = {};
    const bRec = b as unknown as Record<string, unknown>;
    const mRec = m as unknown as Record<string, unknown>;
    for (const k of new Set([...Object.keys(bRec), ...Object.keys(mRec)])) {
      if (!BO_QUA.has(k) && bRec[k] !== mRec[k]) old[k] = bRec[k];
    }
    if (Object.keys(old).length > 0) ops.changed.push({ id: m.id, old: old as Partial<Member> });
  }
  for (const b of before) if (!afterIds.has(b.id)) ops.removed.push({ ...b });
  return ops;
}

export function undoOpsEmpty(ops: UndoOps): boolean {
  return ops.changed.length === 0 && ops.added.length === 0 && ops.removed.length === 0;
}

/**
 * Cây muốn có sau khi hoàn tác: cây HIỆN TẠI với đúng phần của thao tác được
 * đảo ngược. Người bị thao tác sửa mà nay không còn trên cây thì bỏ qua (không
 * dựng lại); người thao tác đã xóa mà nay đã có lại thì giữ bản hiện tại.
 */
export function undoTarget(current: Member[], ops: UndoOps): Member[] {
  const added = new Set(ops.added);
  const oldById = new Map(ops.changed.map((c) => [c.id, c.old]));
  const out = current
    .filter((m) => !added.has(m.id))
    .map((m) => {
      const old = oldById.get(m.id);
      return old ? { ...m, ...old } : m;
    });
  const have = new Set(out.map((m) => m.id));
  for (const r of ops.removed) if (!have.has(r.id)) out.push({ ...r });
  return out;
}
