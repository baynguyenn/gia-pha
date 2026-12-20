// Cách xem cây trên màn hình: khoảng đời (Từ Đời X đến Đời Y), nhánh nào mở
// nhánh nào không, và ghi nhớ lựa chọn trên máy.
//
// Mặc định hiện đủ mọi đời. Trạng thái thu/mở KHÔNG lưu thành danh sách mã
// người cố định mà gồm:
// - `spec`: luật chung (nút Mở hết / Thu gọn, hoặc tùy chọn khoảng đời +
//   nhánh) — áp cho mọi người, kể cả người mới thêm hay dữ liệu thật vừa tải
//   về thay dữ liệu mẫu;
// - `overrides`: những ô người dùng tự bấm mở/thu khác với luật.
// Nhờ vậy lưu lại trên máy rất gọn và vẫn đúng khi dữ liệu thay đổi.
import type { Member } from '../types/genealogy';
import type { PositionedCard } from './treeLayout';

/** all = hiện đủ mọi đời (mặc định); collapsed = chỉ gốc và các con; range = Tùy chọn. */
export type TreeViewMode = 'all' | 'collapsed' | 'range';

export interface TreeViewSpec {
  mode: TreeViewMode;
  /** range: đời trên cùng được vẽ; null (hoặc ≤ đời gốc) = vẽ từ gốc. */
  fromDoi: number | null;
  /** range: đời cuối cùng hiện ô (con của đời này thu gọn); null = đến hết. */
  toDoi: number | null;
  /** range: đời của những người đứng đầu nhánh để chọn mở / không mở. */
  branchDoi: number | null;
  /** range: mã những người đứng đầu nhánh được mở; null = mở mọi nhánh. */
  openBranchIds: string[] | null;
}

export interface TreeViewState {
  spec: TreeViewSpec;
  /** Mã người → có thu gọn không, cho những ô người dùng tự bấm khác luật. */
  overrides: Map<string, boolean>;
}

export const DEFAULT_VIEW_SPEC: TreeViewSpec = {
  mode: 'all',
  fromDoi: null,
  toDoi: null,
  branchDoi: null,
  openBranchIds: null,
};

export const presetSpec = (mode: 'all' | 'collapsed'): TreeViewSpec => ({
  ...DEFAULT_VIEW_SPEC,
  mode,
});

export const defaultViewState = (): TreeViewState => ({
  spec: DEFAULT_VIEW_SPEC,
  overrides: new Map(),
});

/** "Từ Đời X" thật sự ẩn đời nào không (X lớn hơn đời gốc đang xem). */
export function effectiveFromDoi(spec: TreeViewSpec, rootDoi: number): number | null {
  if (spec.mode !== 'range' || spec.fromDoi === null) return null;
  return spec.fromDoi > rootDoi ? spec.fromDoi : null;
}

/**
 * Tùy chọn trùng hẳn một nút có sẵn (Mở hết, Thu gọn) thì đổi về nút đó (để
 * nút được tô sáng đúng, khỏi có hai cách gọi cho cùng một kiểu xem). Ngược lại chuẩn hoá các
 * giá trị thừa (nhánh ngoài khoảng đời, đủ mọi nhánh = không lọc).
 */
export function normalizeSpec(
  spec: TreeViewSpec,
  rootDoi: number,
  allBranchIds?: string[],
): TreeViewSpec {
  if (spec.mode !== 'range') return presetSpec(spec.mode);
  const fromDoi = spec.fromDoi !== null && spec.fromDoi > rootDoi ? spec.fromDoi : null;
  const toDoi = spec.toDoi !== null ? Math.max(spec.toDoi, fromDoi ?? rootDoi) : null;
  let branchDoi = spec.branchDoi;
  let openBranchIds = spec.openBranchIds;
  if (
    branchDoi === null ||
    openBranchIds === null ||
    branchDoi <= rootDoi ||
    (toDoi !== null && branchDoi >= toDoi)
  ) {
    branchDoi = null;
    openBranchIds = null;
  } else if (allBranchIds && allBranchIds.every((id) => openBranchIds!.includes(id))) {
    branchDoi = null;
    openBranchIds = null;
  }
  if (fromDoi === null && openBranchIds === null) {
    if (toDoi === null) return presetSpec('all');
    if (toDoi === rootDoi + 1) return presetSpec('collapsed');
  }
  return { mode: 'range', fromDoi, toDoi, branchDoi, openBranchIds };
}

/** Một người có bị thu gọn (ẩn con cháu) theo luật chung không. */
export function isCollapsedBySpec(
  m: Member,
  spec: TreeViewSpec,
  rootDoi: number,
  openBranches: Set<string> | null = spec.openBranchIds ? new Set(spec.openBranchIds) : null,
): boolean {
  if (m.vai_tro === 'vo_dau') return false;
  if (spec.mode === 'all') return false;
  if (spec.mode === 'collapsed') return m.doi >= rootDoi + 1;
  if (spec.toDoi !== null && m.doi >= spec.toDoi) return true;
  if (openBranches && spec.branchDoi !== null && m.doi === spec.branchDoi) {
    return !openBranches.has(m.id);
  }
  return false;
}

/** Tập mã người đang thu gọn = luật chung, trừ những ô người dùng tự bấm. */
export function computeCollapsedIds(
  members: Member[],
  state: TreeViewState,
  rootDoi: number,
): Set<string> {
  const open = state.spec.openBranchIds ? new Set(state.spec.openBranchIds) : null;
  const out = new Set<string>();
  for (const m of members) {
    if (m.vai_tro === 'vo_dau') continue;
    const o = state.overrides.get(m.id);
    if (o ?? isCollapsedBySpec(m, state.spec, rootDoi, open)) out.add(m.id);
  }
  return out;
}

/** Đặt một ô về trạng thái `collapsed`; trùng luật chung thì bỏ ghi đè. */
function withOverride(
  overrides: Map<string, boolean>,
  m: Member,
  collapsed: boolean,
  spec: TreeViewSpec,
  rootDoi: number,
): Map<string, boolean> {
  const next = new Map(overrides);
  if (collapsed === isCollapsedBySpec(m, spec, rootDoi)) next.delete(m.id);
  else next.set(m.id, collapsed);
  return next;
}

/** Người dùng bấm mở/thu một ô trên cây. */
export function toggleMemberCollapse(
  state: TreeViewState,
  m: Member,
  currentlyCollapsed: boolean,
  rootDoi: number,
): TreeViewState {
  return {
    ...state,
    overrides: withOverride(state.overrides, m, !currentlyCollapsed, state.spec, rootDoi),
  };
}

/**
 * Tìm kiếm / "Xem trên cây": mở mọi đời tổ tiên của người cần tới; người đó
 * nằm trên "Từ Đời X" đang chọn thì hạ X xuống đời của họ để họ hiện ra.
 */
export function revealMember(
  state: TreeViewState,
  targetId: string,
  members: Member[],
  rootDoi: number,
): TreeViewState {
  const byId = new Map(members.map((m) => [m.id, m]));
  let cur = byId.get(targetId);
  if (!cur) return state;
  if (cur.vai_tro === 'vo_dau' && cur.id_chong) cur = byId.get(cur.id_chong) ?? cur;

  let spec = state.spec;
  const from = effectiveFromDoi(spec, rootDoi);
  if (from !== null && cur.doi < from) spec = { ...spec, fromDoi: cur.doi };

  const collapsedNow = computeCollapsedIds(members, state, rootDoi);
  let overrides = state.overrides;
  const seen = new Set<string>();
  while (cur && cur.id_bo && !seen.has(cur.id)) {
    seen.add(cur.id);
    const parent = byId.get(cur.id_bo);
    if (!parent) break;
    if (collapsedNow.has(parent.id)) overrides = withOverride(overrides, parent, false, spec, rootDoi);
    cur = parent;
  }
  if (spec === state.spec && overrides === state.overrides) return state;
  return { spec, overrides };
}

/** Các ô đang vẽ có khớp đúng luật chung không (để tô sáng nút "Tùy chọn"). */
export function cardsMatchSpec(
  cards: PositionedCard[],
  spec: TreeViewSpec,
  rootDoi: number,
): boolean {
  const open = spec.openBranchIds ? new Set(spec.openBranchIds) : null;
  return cards.every(
    (c) => c.childrenCount === 0 || c.isCollapsed === isCollapsedBySpec(c.member, spec, rootDoi, open),
  );
}

// ---------------------------------------------------------------------------
// Cây con đang xem: dải đời và danh sách nhánh để chọn.

interface SubtreeInfo {
  /** Người chính (suất đinh, con gái) theo thứ tự trên cây, từ trên xuống. */
  ordered: Member[];
  childrenOf: Map<string, Member[]>;
  byId: Map<string, Member>;
}

function collectSubtree(members: Member[], focusedRootId: string | null): SubtreeInfo {
  const byId = new Map(members.map((m) => [m.id, m]));
  const childrenOf = new Map<string, Member[]>();
  const primaries = members.filter((m) => m.vai_tro !== 'vo_dau');
  const roots: Member[] = [];
  for (const m of primaries) {
    const parent = m.id_bo ? byId.get(m.id_bo) : undefined;
    if (parent && parent.vai_tro !== 'vo_dau' && parent.id !== m.id) {
      const list = childrenOf.get(parent.id) ?? [];
      list.push(m);
      childrenOf.set(parent.id, list);
    } else if (m.doi === 1) {
      roots.push(m);
    }
  }
  const order = (a: Member, b: Member) => a.thu_tu - b.thu_tu || a.id.localeCompare(b.id);
  for (const list of childrenOf.values()) list.sort(order);
  roots.sort(order);

  let start = roots;
  const focused = focusedRootId ? byId.get(focusedRootId) : undefined;
  if (focused) {
    const husband =
      focused.vai_tro === 'vo_dau' && focused.id_chong ? byId.get(focused.id_chong) : undefined;
    start = [husband ?? focused];
  } else if (start.length === 0 && primaries.length > 0) {
    const minDoi = Math.min(...primaries.map((m) => m.doi));
    start = primaries.filter((m) => m.doi === minDoi).sort(order);
  }

  const ordered: Member[] = [];
  const seen = new Set<string>();
  const stack = [...start].reverse();
  while (stack.length > 0) {
    const m = stack.pop()!;
    if (seen.has(m.id)) continue;
    seen.add(m.id);
    ordered.push(m);
    const kids = childrenOf.get(m.id) ?? [];
    for (let i = kids.length - 1; i >= 0; i--) stack.push(kids[i]);
  }
  return { ordered, childrenOf, byId };
}

/** Đời nhỏ nhất và lớn nhất trong cây đang xem (cả họ, hoặc nhánh đang xem riêng). */
export function subtreeDoiRange(
  members: Member[],
  focusedRootId: string | null,
): { minDoi: number; maxDoi: number } {
  const { ordered } = collectSubtree(members, focusedRootId);
  if (ordered.length === 0) return { minDoi: 1, maxDoi: 1 };
  let minDoi = Infinity;
  let maxDoi = -Infinity;
  for (const m of ordered) {
    if (m.doi < minDoi) minDoi = m.doi;
    if (m.doi > maxDoi) maxDoi = m.doi;
  }
  return { minDoi, maxDoi };
}

export interface BranchOption {
  id: string;
  name: string;
  doi: number;
  /** Bố (hoặc mẹ) — phân biệt người trùng tên. */
  parentName: string;
  childrenCount: number;
  /** Tổng con cháu (người chính, không tính vợ). */
  descendantCount: number;
}

/**
 * Những người ở `branchDoi` (trong cây đang xem) có con — mỗi người là đầu
 * một nhánh để chọn mở / không mở. Theo thứ tự trên cây (trái sang phải).
 */
export function listBranchOptions(
  members: Member[],
  focusedRootId: string | null,
  branchDoi: number,
): BranchOption[] {
  const { ordered, childrenOf, byId } = collectSubtree(members, focusedRootId);
  const countMemo = new Map<string, number>();
  const countDesc = (id: string): number => {
    const memo = countMemo.get(id);
    if (memo !== undefined) return memo;
    countMemo.set(id, 0); // chặn vòng lặp mã bố
    let total = 0;
    for (const k of childrenOf.get(id) ?? []) total += 1 + countDesc(k.id);
    countMemo.set(id, total);
    return total;
  };
  const out: BranchOption[] = [];
  for (const m of ordered) {
    if (m.doi !== branchDoi) continue;
    const kids = childrenOf.get(m.id) ?? [];
    if (kids.length === 0) continue;
    out.push({
      id: m.id,
      name: m.ho_ten,
      doi: m.doi,
      parentName: (m.id_bo && byId.get(m.id_bo)?.ho_ten) || '',
      childrenCount: kids.length,
      descendantCount: countDesc(m.id),
    });
  }
  return out;
}

/** Nhãn ngắn của kiểu xem (trên nút "Tùy chọn"), vd "Đời 3–7 · 2/5 nhánh". */
export function describeSpec(
  spec: TreeViewSpec,
  rootDoi: number,
  maxDoi: number,
  branchTotal?: number,
): string {
  if (spec.mode === 'all') return `Đời ${rootDoi}–${maxDoi}`;
  if (spec.mode === 'collapsed') return `Đời ${rootDoi}–${rootDoi + 1}`;
  const from = effectiveFromDoi(spec, rootDoi) ?? rootDoi;
  const to = Math.min(spec.toDoi ?? maxDoi, maxDoi);
  let label = from === to ? `Đời ${from}` : `Đời ${from}–${to}`;
  if (spec.openBranchIds) {
    const n = spec.openBranchIds.length;
    label += branchTotal ? ` · ${n}/${branchTotal} nhánh` : ` · ${n} nhánh`;
  }
  return label;
}

// ---------------------------------------------------------------------------
// Ghi nhớ trên máy (localStorage). Mỗi chỗ vẽ cây (xem / tab Sửa) và mỗi gốc
// (cả họ / từng nhánh đang xem riêng) nhớ riêng; giữ tối đa vài mục gần nhất.

export const TREE_VIEW_STORAGE_KEY = 'gia_pha_tree_view_v1';
const MAX_SAVED_VIEWS = 12;

interface SavedView {
  spec: TreeViewSpec;
  overrides: [string, boolean][];
  t: number;
}

const viewKey = (scope: string, rootId: string | null) => `${scope}:${rootId ?? '*'}`;

const isIntOrNull = (v: unknown): v is number | null =>
  v === null || (typeof v === 'number' && Number.isInteger(v) && v >= 0 && v < 1000);

function parseSpec(raw: unknown): TreeViewSpec | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  // ('default' = Đời 1–4 của bản trước: bỏ, về mặc định hiện hết.)
  if (!['all', 'collapsed', 'range'].includes(r.mode as string)) return null;
  const fromDoi = r.fromDoi ?? null;
  const toDoi = r.toDoi ?? null;
  const branchDoi = r.branchDoi ?? null;
  const ids = r.openBranchIds ?? null;
  if (!isIntOrNull(fromDoi) || !isIntOrNull(toDoi) || !isIntOrNull(branchDoi)) return null;
  if (ids !== null && !(Array.isArray(ids) && ids.every((x) => typeof x === 'string'))) return null;
  return {
    mode: r.mode as TreeViewMode,
    fromDoi,
    toDoi,
    branchDoi,
    openBranchIds: ids as string[] | null,
  };
}

function readAll(storage: Storage): Record<string, SavedView> {
  try {
    const raw = storage.getItem(TREE_VIEW_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {};
  } catch {
    return {};
  }
}

export function loadTreeView(
  scope: string,
  rootId: string | null,
  storage: Storage | undefined = globalThis.localStorage,
): TreeViewState | null {
  if (!storage) return null;
  const saved = readAll(storage)[viewKey(scope, rootId)];
  if (!saved) return null;
  const spec = parseSpec(saved.spec);
  if (!spec) return null;
  const overrides = new Map<string, boolean>();
  if (Array.isArray(saved.overrides)) {
    for (const pair of saved.overrides) {
      if (Array.isArray(pair) && typeof pair[0] === 'string' && typeof pair[1] === 'boolean') {
        overrides.set(pair[0], pair[1]);
      }
    }
  }
  return { spec, overrides };
}

export function saveTreeView(
  scope: string,
  rootId: string | null,
  state: TreeViewState,
  storage: Storage | undefined = globalThis.localStorage,
): void {
  if (!storage) return;
  try {
    const all = readAll(storage);
    all[viewKey(scope, rootId)] = {
      spec: state.spec,
      overrides: [...state.overrides],
      t: Date.now(),
    };
    const keys = Object.keys(all);
    if (keys.length > MAX_SAVED_VIEWS) {
      keys
        .sort((a, b) => (all[b]?.t ?? 0) - (all[a]?.t ?? 0))
        .slice(MAX_SAVED_VIEWS)
        .forEach((k) => delete all[k]);
    }
    storage.setItem(TREE_VIEW_STORAGE_KEY, JSON.stringify(all));
  } catch {
    /* hết chỗ hoặc trình duyệt chặn: bỏ qua, chỉ là không nhớ được */
  }
}
