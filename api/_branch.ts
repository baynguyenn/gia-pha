// Tính phạm vi một chi cho Cron máy chủ (dùng chung cho api/remind-gio.ts và test).
//
// Giống hệt hàm SQL branch_member_ids (supabase/schema.sql): chi = các người
// gốc (có trong bảng members) cộng mọi người nối tới tập đó qua id_bo,
// id_chong hoặc id_me, lặp tới khi không thêm được ai. Gồm vợ/chồng (id_chong)
// và con nhận theo mẹ (id_me). Vòng lặp trong dữ liệu không làm treo.

export interface BranchLink {
  id: string;
  id_bo?: string | null;
  id_chong?: string | null;
  id_me?: string | null;
}

const clean = (v: unknown): string => (typeof v === 'string' ? v : '');

/** Mọi id thuộc các chi có gốc `roots` (gồm cả người gốc, nếu có trong `members`). */
export function branchMemberIds(members: readonly BranchLink[], roots: readonly string[]): Set<string> {
  const known = new Set<string>();
  /** Người cha/chồng/mẹ → những người nối tới. */
  const children = new Map<string, string[]>();
  const link = (parent: string, child: string): void => {
    if (!parent) return;
    const list = children.get(parent);
    if (list) list.push(child);
    else children.set(parent, [child]);
  };
  for (const m of members) {
    const id = clean(m.id);
    if (!id) continue;
    known.add(id);
    link(clean(m.id_bo), id);
    link(clean(m.id_chong), id);
    link(clean(m.id_me), id);
  }
  const result = new Set<string>();
  const queue: string[] = [];
  for (const r of roots) {
    if (known.has(r) && !result.has(r)) {
      result.add(r);
      queue.push(r);
    }
  }
  while (queue.length > 0) {
    const cur = queue.pop() as string;
    for (const next of children.get(cur) ?? []) {
      if (!result.has(next)) {
        result.add(next);
        queue.push(next);
      }
    }
  }
  return result;
}
