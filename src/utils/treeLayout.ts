import { Member } from '../types/genealogy';
import { computeEldestSonIds, getPersonSymbols } from './genealogyRules';

export const CARD_WIDTH = 204;
// Family card height is computed per card (see familyCardHeight): the header bar,
// the husband block (name up to 2 lines + life line) and one row per wife must all
// fit inside the frame. A fixed 104px clipped 2-wife cards on mobile — the husband
// name overlapped the header bar and the 2nd wife's years were cut off at the bottom.
export const CARD_HEIGHT = 104; // legacy fallback / default; layout uses familyCardHeight

// Cụ Tổ (Đời 1) card is rendered 2x other cards, with a golden dragon strip on
// top. The layout reserves the doubled (visual) width/height so children and
// connectors sit below the enlarged card; the renderer draws the card at 1x
// and scales it with CSS so all inner text stays proportional and crisp.
export const ROOT_SCALE = 2;
export const ROOT_DRAGON_H = 40; // scroll-banner strip height in the unscaled card (80px visually); matches the banner image aspect (~4.75:1) so it is not cropped

export const CARD_HEADER_H = 24; // top bar (py-1 + 10px text)
export const NAME_LINE_H = 19; // 12px bold, leading 1.4 — roomy so Vietnamese tone marks (dấu) on capitals are never clipped
export const LIFE_LINE_H = 14; // 10px life text (years)
export const ROW_PAD_H = 6; // py-0.5 + spacing inside a row block
export const WIFE_ROW_H = 35; // name 16 (11px, leading 1.4) + life 14 + pad 4 + border 1
export const WIFE_ROW_COMPACT_H = 21; // edit mode with 3 wives: name only, no life line (21 = tên 15.4 + đệm 4 + dư dấu)
export const EDIT_ROW_H = 22; // admin controls row at the card bottom (edit mode only)
export const CARD_BOTTOM_PAD_H = 6;
// Bản Nâng cấp: ảnh đại diện tròn trên ô cây. Ảnh nằm bên trái khối tên;
// chiều cao ô tính lại theo ảnh để tên vẫn hiện đầy đủ, không tràn khung.
export const AVATAR_PRIMARY_PX = 30; // ảnh người chính (chồng/con gái)
export const AVATAR_WIFE_PX = 24; // ảnh vợ trong ô gia đình

/**
 * Chuẩn anh chốt 11/12: TÊN KHÔNG XUỐNG DÒNG — tên luôn 1 dòng, chữ tự thu
 * nhỏ vừa bề rộng còn lại (không cắt "...", không wrap). Ước lượng bề rộng
 * ký tự hoa đậm Be Vietnam Pro ≈ 0,64em, cộng biên an toàn cho dấu.
 */
export function fitNameFontSize(
  name: string,
  availPx: number,
  basePx: number,
  minPx = 8.5,
): number {
  const len = Math.max(1, (name || '').trim().length);
  const fit = availPx / (len * 0.64);
  return Math.max(minPx, Math.min(basePx, Math.floor(fit * 2) / 2));
}

/**
 * Chiều cao 1 dòng vợ trong ô gia đình. Tên vợ luôn 1 dòng (chữ tự thu nhỏ),
 * kể cả khi có ảnh đại diện.
 */
export function wifeRowHeight(wife: Member, compact: boolean, hasAvatar: boolean): number {
  if (compact) return hasAvatar ? AVATAR_WIFE_PX + 4 : WIFE_ROW_COMPACT_H;
  return Math.max(WIFE_ROW_H, hasAvatar ? AVATAR_WIFE_PX + 8 : 0);
}

/**
 * Height of one family card so no row ever overflows its frame.
 * Husband name wraps to at most 2 lines (line-clamp-2); each wife row is one
 * name line + one life line (both truncated). In edit mode with 3 wives the
 * rows are compact (name only) and an admin-controls row is added at the bottom.
 */
export function familyCardHeight(
  primary: Member,
  wives: Member[],
  editableMode: boolean,
  /** (Giữ tương thích chữ ký cũ; tên 1 dòng tự thu nhỏ nên không còn dùng.) */
  _badgeChars = 0,
  /** Tập ID người có ảnh đại diện (bản Nâng cấp); thiếu thì ô như cũ. */
  avatarIds?: Set<string>,
): number {
  const wivesCount = wives.length;
  const compact = editableMode && wivesCount >= 3;
  const hasAvatar = Boolean(avatarIds?.has(primary.id));
  // Tên luôn 1 dòng (chữ tự thu nhỏ vừa khung — chuẩn anh chốt 11/12).
  const husbandLines = 1;
  // Life line below the name shows only when there are years to show — a deceased
  // person without years is covered by the M badge; a living person without
  // years shows just the name (no such case in the current data).
  // Tên khác (húy, tự…) cũng nằm trên dòng này.
  const showLifeLine = !compact && (primary.nam_sinh || primary.ngay_mat || (primary.ten_khac ?? '').trim());
  const husbandTextH = husbandLines * NAME_LINE_H + (showLifeLine ? LIFE_LINE_H : 0);
  // Cột phải chuẩn chung: pill giỗ trên (~14px) + huy hiệu dưới (~14px).
  const rightColH =
    primary.trang_thai === 'da_mat' && primary.ngay_gio_am ? 30 : 0;
  const husbandBlock =
    Math.max(husbandTextH, hasAvatar ? AVATAR_PRIMARY_PX : 0, rightColH) + ROW_PAD_H;
  const wivesBlock = wives.reduce(
    (sum, w) => sum + wifeRowHeight(w, compact, Boolean(avatarIds?.has(w.id))),
    0,
  );
  return (
    CARD_HEADER_H +
    husbandBlock +
    wivesBlock +
    (editableMode ? EDIT_ROW_H : 0) +
    CARD_BOTTOM_PAD_H
  );
}
export const SPOUSE_GAP = 18;
export const SIBLING_GAP = 28;
export const LEVEL_GAP = 76;
// Khu "Chưa nối vào cây" (người đời > 1 thiếu / sai mã bố, vợ thiếu / sai mã
// chồng): xếp thành các cây nhỏ bên dưới cây chính, kèm vợ và con cháu.
export const UNLINKED_AREA_GAP = 150; // khoảng trống giữa đáy cây chính và khung khu chưa nối
export const UNLINKED_AREA_LABEL_H = 64; // dải nhãn trên đầu khung
export const UNLINKED_AREA_PAD = 28; // đệm trong khung
export const UNLINKED_TREE_GAP = 56; // khoảng cách giữa hai cây nhỏ cùng hàng
export const UNLINKED_ROW_GAP = 72; // khoảng cách giữa hai hàng cây nhỏ
export const UNLINKED_WRAP_MIN_WIDTH = 1600; // khu rộng tối thiểu trước khi xuống hàng
export const UNLINKED_AREA_MIN_WIDTH = 560; // đủ chỗ cho dòng nhãn khi khu chỉ có một ô
// "Từ Đời X" (ẩn các đời phía trên): mỗi nhóm anh chị em cùng bố/mẹ có nhãn
// "Con của …" phía trên, các nhóm cách nhau rộng hơn anh em ruột.
export const ROOT_GROUP_LABEL_H = 40; // dải nhãn phía trên hàng gốc (gồm khe tới ô)
export const ROOT_GROUP_GAP = SIBLING_GAP * 3; // khoảng cách giữa hai nhóm khác bố/mẹ

export interface PositionedCard {
  member: Member;
  x: number; // Top-left X
  y: number; // Top-left Y
  width: number;
  height: number;
  isPrimary: boolean; // true for bloodline card (xuat_dinh / con_gai / root), false for horizontal wife card
  wives: Member[]; // wives rendered INSIDE the family card (husband red on top, wives black below, in thu_tu order)
  mergedDaughters?: Member[]; // con gái thứ 2-3 gộp chung ô: dòng phụ bấm mở chi tiết riêng
  childrenCount: number; // direct children count
  descendantCount: number; // total descendants (including spouses of descendants)
  isCollapsed: boolean;
  hasMismatchWithParent: boolean;
  isFounder: boolean; // true for the Đời 1 founder card (2x size + dragon strip)
}

export interface OrthogonalConnector {
  id: string;
  kind: 'spouse' | 'parent-drop' | 'bus-bar' | 'child-drop';
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  isMismatch?: boolean; // orange dashed line when generation mismatches!
}

/** Khung khu "Chưa nối vào cây" (cùng hệ toạ độ với cards/connectors). */
export interface UnlinkedArea {
  x: number;
  y: number;
  width: number;
  height: number;
  /** Số cây nhỏ (mỗi người chưa nối là gốc một cây). */
  treeCount: number;
  /** Tổng số người trong khu, kể cả vợ và con cháu đang thu gọn. */
  peopleCount: number;
}

/** Nhãn "Con của …" phía trên một nhóm gốc khi đang ẩn các đời phía trên. */
export interface RootGroupLabel {
  x: number;
  y: number;
  width: number;
  height: number;
  /** Bố (hoặc mẹ — con nối theo mẹ) của cả nhóm. */
  parent: Member;
  /** Số người (ô gốc) trong nhóm. */
  count: number;
}

export interface OrgTreeLayoutResult {
  cards: PositionedCard[];
  cardById: Map<string, PositionedCard>;
  connectors: OrthogonalConnector[];
  /** Người cần nối lại: đời > 1 thiếu / sai mã bố, vợ thiếu / sai mã chồng. */
  unlinkedMembers: Member[];
  /** null khi không có ai chưa nối, hoặc đang xem riêng một nhánh. */
  unlinkedArea: UnlinkedArea | null;
  /** Nhãn nhóm gốc khi vẽ "Từ Đời X" (rỗng khi vẽ từ gốc như thường). */
  rootGroups: RootGroupLabel[];
  bounds: {
    minX: number;
    maxX: number;
    minY: number;
    maxY: number;
    width: number;
    height: number;
  };
}

interface InternalTreeNode {
  primary: Member;
  wives: Member[]; // sorted ascending by thu_tu
  children: InternalTreeNode[]; // sorted ascending by thu_tu
  directChildrenCount: number;
  descendantCount: number;
  isCollapsed: boolean;
  cardHeight: number; // familyCardHeight(primary, wives.length, editableMode) — visual height (2x + dragon strip for the founder)
  cardWidth: number; // visual width (CARD_WIDTH, or 2x for the founder)
  isFounder: boolean; // true for the Đời 1 founder card
  // Relative X of primary card CENTER (`cx`) within this subtree
  relCx: number;
  depth: number; // 0-indexed level from root
  // Contours per relative depth `d` (0 = this node's level, 1 = children's level, ...)
  leftContour: number[];
  rightContour: number[];
}

export function buildOrgTreeLayout(
  members: Member[],
  collapsedIds: Set<string>,
  focusedRootId: string | null = null,
  editableMode: boolean = false,
  /** Tập thành viên để tính ký hiệu con trưởng/đích tôn. In ấn theo chi truyền
   * toàn bộ gia phả vào đây để tổ của chi không bị gắn sao trưởng nhầm (anh em
   * của tổ nằm ngoài chi). Mặc định = chính `members`. */
  symbolMembers?: Member[],
  /** Tập ID người có ảnh đại diện (bản Nâng cấp) để tính chiều cao ô. */
  avatarIds?: Set<string>,
  /** "Từ Đời X": ẩn các đời phía trên X, vẽ từ những người ở Đời X (null = vẽ từ gốc). */
  fromDoi: number | null = null,
): OrgTreeLayoutResult {
  if (members.length === 0) {
    return {
      cards: [],
      cardById: new Map(),
      connectors: [],
      unlinkedMembers: [],
      unlinkedArea: null,
      rootGroups: [],
      bounds: { minX: 0, maxX: 800, minY: 0, maxY: 600, width: 800, height: 600 },
    };
  }

  const byId = new Map<string, Member>(members.map((m) => [m.id, m]));
  const wivesByHusband = new Map<string, Member[]>();
  const childrenByFather = new Map<string, Member[]>();

  // Ký hiệu gia phả: tập ID con trưởng + đích tôn (tính 1 lần cho cả cây).
  const { eldestSonIds, directGrandsonIds } = computeEldestSonIds(symbolMembers ?? members);

  const unlinkedMembers: Member[] = [];
  const primaryCandidates: Member[] = [];
  // Gốc các cây nhỏ trong khu "Chưa nối vào cây": người đời > 1 thiếu / sai
  // mã bố (kèm vợ + con cháu của họ) và vợ thiếu / sai mã chồng (một ô riêng).
  const orphanRoots: Member[] = [];

  for (const m of members) {
    if (m.vai_tro === 'vo_dau') {
      const husband = m.id_chong ? byId.get(m.id_chong) : undefined;
      if (husband && husband.vai_tro === 'xuat_dinh') {
        const list = wivesByHusband.get(husband.id) ?? [];
        list.push(m);
        wivesByHusband.set(husband.id, list);
      } else {
        unlinkedMembers.push(m);
        orphanRoots.push(m);
      }
    } else {
      primaryCandidates.push(m);
    }
  }

  // Sort wives by thu_tu ascending (1, 2, 3...)
  for (const list of wivesByHusband.values()) {
    list.sort((a, b) => a.thu_tu - b.thu_tu || a.id.localeCompare(b.id));
  }

  const roots: Member[] = [];

  for (const m of primaryCandidates) {
    const father = m.id_bo ? byId.get(m.id_bo) : undefined;
    // Parent is usually an xuat_dinh father; a con_gai mother is also allowed
    // (documented exception: con nối theo mẹ).
    if (father && father.vai_tro !== 'vo_dau' && father.id !== m.id) {
      const list = childrenByFather.get(father.id) ?? [];
      list.push(m);
      childrenByFather.set(father.id, list);
    } else {
      if (m.doi === 1) {
        roots.push(m);
      } else {
        unlinkedMembers.push(m);
        orphanRoots.push(m);
      }
    }
  }

  // Sort children by thu_tu ascending (left -> right: oldest child on left, youngest on right)
  for (const list of childrenByFather.values()) {
    list.sort((a, b) => a.thu_tu - b.thu_tu || a.id.localeCompare(b.id));
  }
  roots.sort((a, b) => a.thu_tu - b.thu_tu || a.id.localeCompare(b.id));

  // Choose active roots (supports "Xem riêng từ nhánh này")
  let activeRoots: Member[] = roots;
  // Đang xem riêng một nhánh thì chỉ vẽ nhánh đó, không vẽ khu "Chưa nối vào cây".
  let focusedView = false;
  if (focusedRootId) {
    const target = byId.get(focusedRootId);
    if (target) {
      focusedView = true;
      if (target.vai_tro === 'vo_dau' && target.id_chong && byId.get(target.id_chong)) {
        activeRoots = [byId.get(target.id_chong)!];
      } else {
        activeRoots = [target];
      }
    }
  }

  // Fallback if no doi=1 root exists yet
  if (activeRoots.length === 0 && primaryCandidates.length > 0) {
    const minDoi = Math.min(...primaryCandidates.map((m) => m.doi));
    activeRoots = primaryCandidates.filter((m) => m.doi === minDoi);
  }

  // "Từ Đời X": gốc mới là những người ở Đời X (đời đầu tiên ≥ X trên mỗi
  // nhánh, phòng dữ liệu lệch đời) nằm dưới các gốc đang vẽ, giữ đúng thứ tự
  // trên cây. Không đi qua người đang thu gọn: nhánh không chọn mở thì con
  // cháu của nhánh đó không hiện. Không còn ai ở Đời X thì vẽ như thường.
  let trimmedView = false;
  if (fromDoi !== null && activeRoots.length > 0) {
    const collected: Member[] = [];
    const seen = new Set<string>();
    const walk = (m: Member) => {
      if (seen.has(m.id)) return;
      seen.add(m.id);
      if (m.doi >= fromDoi) {
        collected.push(m);
        return;
      }
      if (collapsedIds.has(m.id)) return;
      for (const kid of childrenByFather.get(m.id) ?? []) walk(kid);
    };
    for (const r of activeRoots) walk(r);
    const same =
      collected.length === activeRoots.length && collected.every((m, i) => m === activeRoots[i]);
    if (collected.length > 0 && !same) {
      activeRoots = collected;
      trimmedView = true;
    }
  }

  const visited = new Set<string>();

  // Count full descendants regardless of collapse state (for "+ [số con cháu]" badge)
  const memoDescendantCount = new Map<string, number>();
  const countDescendants = (memberId: string, stack = new Set<string>()): number => {
    if (memoDescendantCount.has(memberId)) return memoDescendantCount.get(memberId)!;
    if (stack.has(memberId)) return 0;
    stack.add(memberId);
    const kids = childrenByFather.get(memberId) ?? [];
    let total = 0;
    for (const k of kids) {
      const kWives = wivesByHusband.get(k.id) ?? [];
      total += 1 + kWives.length + countDescendants(k.id, stack);
    }
    memoDescendantCount.set(memberId, total);
    return total;
  };

  // Build visible hierarchy with contour-based compact orthogonal layout
  const buildSubtree = (primary: Member, depth: number): InternalTreeNode => {
    visited.add(primary.id);
    const wives = wivesByHusband.get(primary.id) ?? [];
    for (const w of wives) visited.add(w.id);

    const rawKids = childrenByFather.get(primary.id) ?? [];
    const descendantCount = countDescendants(primary.id);
    const isCollapsed = rawKids.length > 0 && collapsedIds.has(primary.id);

    const visibleChildNodes: InternalTreeNode[] = [];
    if (!isCollapsed) {
      for (const kid of rawKids) {
        if (!visited.has(kid.id)) {
          visibleChildNodes.push(buildSubtree(kid, depth + 1));
        }
      }
    }

    // Family card: wives render INSIDE the husband's card (stacked below),
    // so the family unit is just one card wide.
    // Vợ chưa nối chồng (ô riêng trong khu "Chưa nối vào cây") không bao giờ
    // vẽ kiểu Cụ Tổ, kể cả khi ghi Đời 1.
    const isFounder = primary.doi === 1 && primary.vai_tro !== 'vo_dau';
    const cardWidth = isFounder ? CARD_WIDTH * ROOT_SCALE : CARD_WIDTH;
    // Huy hiệu ký hiệu trên dòng tên chồng chiếm chỗ (~3 ký tự/huy hiệu, đã tính
    // dư để tên không bị cắt "...") nên trừ vào chiều rộng tên khi tính chiều
    // cao ô, tránh tên tràn khung.
    const sym = getPersonSymbols(primary, eldestSonIds, directGrandsonIds);
    const iconChars =
      (sym.isDeceased ? 3 : 0) +
      (sym.flower ? 3 : 0) +
      (sym.isEldestSon ? 3 : 0) +
      (sym.needsVerification ? 3 : 0);
    // Cột phải xếp dọc (pill giỗ trên, huy hiệu dưới) nên bề rộng chiếm là
    // max của hai hàng, không cộng dồn.
    const badgeChars = Math.max(
      iconChars,
      primary.trang_thai === 'da_mat' && primary.ngay_gio_am ? 9 : 0,
    );
    const cardHeight = isFounder
      ? (familyCardHeight(primary, wives, editableMode, badgeChars, avatarIds) + ROOT_DRAGON_H) * ROOT_SCALE
      : familyCardHeight(primary, wives, editableMode, badgeChars, avatarIds);
    const selfLeft = -cardWidth / 2;
    const selfRight = cardWidth / 2;

    if (visibleChildNodes.length === 0) {
      return {
        primary,
        wives,
        children: [],
        directChildrenCount: rawKids.length,
        descendantCount,
        isCollapsed,
        cardHeight,
        cardWidth,
        isFounder,
        relCx: 0,
        depth,
        leftContour: [selfLeft],
        rightContour: [selfRight],
      };
    }

    // Position children left-to-right using per-depth contour separation (zero overlap, compact width!)
    const childOffsets: number[] = [0];
    const mergedLeft: number[] = [...visibleChildNodes[0].leftContour];
    const mergedRight: number[] = [...visibleChildNodes[0].rightContour];

    for (let i = 1; i < visibleChildNodes.length; i++) {
      const child = visibleChildNodes[i];
      let requiredShift = 0;
      const overlapLevels = Math.min(mergedRight.length, child.leftContour.length);
      for (let d = 0; d < overlapLevels; d++) {
        const minShiftAtLevel = mergedRight[d] + SIBLING_GAP - child.leftContour[d];
        if (minShiftAtLevel > requiredShift) {
          requiredShift = minShiftAtLevel;
        }
      }
      childOffsets.push(requiredShift);

      // Merge child's contours into running contour
      for (let d = 0; d < child.leftContour.length; d++) {
        const shiftedLeft = child.leftContour[d] + requiredShift;
        const shiftedRight = child.rightContour[d] + requiredShift;
        if (d < mergedLeft.length) {
          mergedLeft[d] = Math.min(mergedLeft[d], shiftedLeft);
          mergedRight[d] = Math.max(mergedRight[d], shiftedRight);
        } else {
          mergedLeft.push(shiftedLeft);
          mergedRight.push(shiftedRight);
        }
      }
    }

    // Center the father's RED card directly above the midpoint of first & last child centers!
    const firstChildCx = childOffsets[0];
    const lastChildCx = childOffsets[childOffsets.length - 1];
    const childrenMidpoint = (firstChildCx + lastChildCx) / 2;

    // Shift all children so father's center sits at relCx = 0
    for (let i = 0; i < visibleChildNodes.length; i++) {
      visibleChildNodes[i].relCx = childOffsets[i] - childrenMidpoint;
    }

    const leftContour = [selfLeft, ...mergedLeft.map((v) => v - childrenMidpoint)];
    const rightContour = [selfRight, ...mergedRight.map((v) => v - childrenMidpoint)];

    return {
      primary,
      wives,
      children: visibleChildNodes,
      directChildrenCount: rawKids.length,
      descendantCount,
      isCollapsed,
      cardHeight,
      cardWidth,
      isFounder,
      relCx: 0,
      depth,
      leftContour,
      rightContour,
    };
  };

  const rootTrees = activeRoots.map((r) => buildSubtree(r, 0));

  // Vòng lặp mã bố (A là bố B, B lại là bố A): không ai trong vòng là gốc nên
  // cả vòng không nối được tới gốc nào. Lấy người đời nhỏ nhất của mỗi vòng
  // làm gốc một cây nhỏ "chưa nối" để không ai biến mất khỏi màn hình.
  // (Tính theo quan hệ bố–con thật, không phụ thuộc nhánh đang thu gọn.)
  {
    const reachable = new Set<string>();
    const markReachable = (startId: string) => {
      const stack = [startId];
      while (stack.length > 0) {
        const id = stack.pop()!;
        if (reachable.has(id)) continue;
        reachable.add(id);
        for (const kid of childrenByFather.get(id) ?? []) stack.push(kid.id);
      }
    };
    for (const r of roots) markReachable(r.id);
    for (const o of orphanRoots) markReachable(o.id);
    const leftovers = primaryCandidates.filter((m) => !reachable.has(m.id));
    if (leftovers.length > 0) {
      leftovers.sort((a, b) => a.doi - b.doi || a.thu_tu - b.thu_tu || a.id.localeCompare(b.id));
      for (const m of leftovers) {
        if (reachable.has(m.id)) continue;
        unlinkedMembers.push(m);
        orphanRoots.push(m);
        markReachable(m.id);
      }
    }
  }

  // Các cây nhỏ "Chưa nối vào cây" (không vẽ khi đang xem riêng một nhánh).
  // Xếp sau cây chính nên ai đã nằm trong cây chính (vd dữ liệu chưa có Đời 1,
  // người đời nhỏ nhất được lấy làm gốc) thì không lặp lại ở đây.
  const orphanTrees: InternalTreeNode[] = [];
  if (!focusedView) {
    const sortedOrphans = [...orphanRoots].sort(
      (a, b) =>
        a.doi - b.doi ||
        Number(a.vai_tro === 'vo_dau') - Number(b.vai_tro === 'vo_dau') ||
        a.thu_tu - b.thu_tu ||
        a.id.localeCompare(b.id),
    );
    for (const o of sortedOrphans) {
      if (!visited.has(o.id)) orphanTrees.push(buildSubtree(o, 0));
    }
  }

  // Level Y positions from the tallest card on each level (card height varies
  // with wife count), so a tall card never overlaps the level below it.
  const computeLevels = (trees: InternalTreeNode[]) => {
    const levelMaxHeight = new Map<number, number>();
    const collectHeights = (node: InternalTreeNode) => {
      levelMaxHeight.set(
        node.depth,
        Math.max(levelMaxHeight.get(node.depth) ?? 0, node.cardHeight),
      );
      for (const c of node.children) collectHeights(c);
    };
    for (const t of trees) collectHeights(t);
    const maxDepth =
      levelMaxHeight.size === 0 ? 0 : Math.max(...levelMaxHeight.keys());
    const ys: number[] = [];
    let accY = 0;
    for (let d = 0; d <= maxDepth; d++) {
      ys[d] = accY;
      accY += (levelMaxHeight.get(d) ?? CARD_HEIGHT) + LEVEL_GAP;
    }
    // Chiều cao thật của cả khối (không tính khe dưới hàng cuối).
    const totalHeight = trees.length === 0 ? 0 : accY - LEVEL_GAP;
    return { ys, totalHeight };
  };
  const levelY = computeLevels(rootTrees).ys;

  // Position multiple roots side-by-side if more than one root exists
  const rootOffsets: number[] = [];
  if (rootTrees.length > 0) {
    rootOffsets.push(0);
    const accRight = [...rootTrees[0].rightContour];
    for (let i = 1; i < rootTrees.length; i++) {
      const rt = rootTrees[i];
      // Ẩn đời trên: anh chị em ruột sát nhau như thường, khác bố/mẹ thì cách xa
      // hơn để nhìn ra từng nhà. Vẽ từ gốc (nhiều Cụ Tổ) giữ khoảng cách cũ.
      const gap = !trimmedView
        ? SIBLING_GAP * 2
        : rt.primary.id_bo === rootTrees[i - 1].primary.id_bo
          ? SIBLING_GAP
          : ROOT_GROUP_GAP;
      let shift = 0;
      const levels = Math.min(accRight.length, rt.leftContour.length);
      for (let d = 0; d < levels; d++) {
        shift = Math.max(shift, accRight[d] + gap - rt.leftContour[d]);
      }
      rootOffsets.push(shift);
      for (let d = 0; d < rt.rightContour.length; d++) {
        const sr = rt.rightContour[d] + shift;
        if (d < accRight.length) accRight[d] = Math.max(accRight[d], sr);
        else accRight.push(sr);
      }
    }
  }

  const cards: PositionedCard[] = [];
  const cardById = new Map<string, PositionedCard>();
  const connectors: OrthogonalConnector[] = [];

  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;

  const updateBounds = (x: number, y: number, w: number, h: number) => {
    if (x < minX) minX = x;
    if (x + w > maxX) maxX = x + w;
    if (y < minY) minY = y;
    if (y + h > maxY) maxY = y + h;
  };

  // Emit absolute coordinates and orthogonal SVG lines
  const emitNode = (
    node: InternalTreeNode,
    absCx: number,
    levels: number[],
    yOffset: number,
    parentMember?: Member,
  ) => {
    const y = yOffset + levels[node.depth];
    const primaryX = absCx - node.cardWidth / 2;

    const hasMismatchWithParent = Boolean(
      parentMember && node.primary.doi !== parentMember.doi + 1
    );

    const primaryCard: PositionedCard = {
      member: node.primary,
      x: primaryX,
      y,
      width: node.cardWidth,
      height: node.cardHeight,
      isPrimary: true,
      wives: node.wives,
      childrenCount: node.directChildrenCount,
      descendantCount: node.descendantCount,
      isCollapsed: node.isCollapsed,
      hasMismatchWithParent,
      isFounder: node.isFounder,
    };
    cards.push(primaryCard);
    cardById.set(node.primary.id, primaryCard);
    updateBounds(primaryX, y, node.cardWidth, node.cardHeight);

    // Wives render INSIDE the family card (no separate cards, no spouse connectors).
    // Map each wife's id to the family card so search/focus on a wife centers her family box.
    for (const wife of node.wives) {
      cardById.set(wife.id, primaryCard);
    }

    // Orthogonal connector from bottom center of RED father card straight down to children
    if (node.children.length > 0) {
      const parentBottomY = y + node.cardHeight;
      const childTopY = yOffset + levels[node.depth + 1];
      const busY = parentBottomY + (childTopY - parentBottomY) / 2;

      // 1. Vertical drop straight from bottom of Father's RED card (`absCx`)
      connectors.push({
        id: `pdrop-${node.primary.id}`,
        kind: 'parent-drop',
        x1: absCx,
        y1: parentBottomY,
        x2: absCx,
        y2: busY,
      });

      const childAbsCenters = node.children.map((c) => absCx + c.relCx);
      const busMinX = Math.min(absCx, ...childAbsCenters);
      const busMaxX = Math.max(absCx, ...childAbsCenters);

      // 2. Horizontal orthogonal bus bar
      if (busMaxX - busMinX > 0.5) {
        connectors.push({
          id: `bus-${node.primary.id}`,
          kind: 'bus-bar',
          x1: busMinX,
          y1: busY,
          x2: busMaxX,
          y2: busY,
        });
      }

      // 3. Vertical drops into each child card (orange dashed if generation mismatch!)
      node.children.forEach((child, idx) => {
        const childCx = childAbsCenters[idx];
        const childMismatch = child.primary.doi !== node.primary.doi + 1;
        connectors.push({
          id: `cdrop-${node.primary.id}-${child.primary.id}`,
          kind: 'child-drop',
          x1: childCx,
          y1: busY,
          x2: childCx,
          y2: childTopY,
          isMismatch: childMismatch,
        });

        emitNode(child, childCx, levels, yOffset, node.primary);
      });
    }
  };

  rootTrees.forEach((rt, idx) => {
    emitNode(rt, rootOffsets[idx], levelY, 0);
  });

  // Nhãn "Con của …" trên mỗi nhóm anh chị em cùng bố/mẹ (chỉ khi ẩn đời trên).
  const rootGroups: RootGroupLabel[] = [];
  if (trimmedView) {
    let i = 0;
    while (i < rootTrees.length) {
      const parentId = rootTrees[i].primary.id_bo;
      let j = i;
      while (j + 1 < rootTrees.length && rootTrees[j + 1].primary.id_bo === parentId) j++;
      const parent = parentId ? byId.get(parentId) : undefined;
      if (parent) {
        const left = rootOffsets[i] - rootTrees[i].cardWidth / 2;
        const right = rootOffsets[j] + rootTrees[j].cardWidth / 2;
        const y = levelY[0] - ROOT_GROUP_LABEL_H;
        const label: RootGroupLabel = {
          x: left,
          y,
          width: right - left,
          height: ROOT_GROUP_LABEL_H - 10,
          parent,
          count: j - i + 1,
        };
        rootGroups.push(label);
        updateBounds(label.x, label.y, label.width, label.height);
      }
      i = j + 1;
    }
  }

  // Khu "Chưa nối vào cây": nằm dưới cây chính, căn giữa theo ô gốc (Cụ Tổ)
  // để kéo thẳng xuống là thấy. Mỗi cây nhỏ có lưới hàng riêng; nhiều cây thì
  // xếp thành nhiều hàng (không kéo khu rộng vô hạn).
  let unlinkedArea: UnlinkedArea | null = null;
  if (orphanTrees.length > 0) {
    const hasMainTree = Number.isFinite(minX);
    const mainWidth = hasMainTree ? maxX - minX : 0;
    const wrapWidth = Math.max(UNLINKED_WRAP_MIN_WIDTH, mainWidth);
    const placed = orphanTrees.map((tree) => {
      const left = Math.min(...tree.leftContour);
      const right = Math.max(...tree.rightContour);
      const levels = computeLevels([tree]);
      return { tree, left, width: right - left, height: levels.totalHeight, levels: levels.ys, x: 0, y: 0 };
    });
    let rowX = 0;
    let rowY = 0;
    let rowH = 0;
    let contentW = 0;
    for (const p of placed) {
      if (rowX > 0 && rowX + p.width > wrapWidth) {
        rowY += rowH + UNLINKED_ROW_GAP;
        rowX = 0;
        rowH = 0;
      }
      p.x = rowX;
      p.y = rowY;
      rowX += p.width + UNLINKED_TREE_GAP;
      rowH = Math.max(rowH, p.height);
      contentW = Math.max(contentW, p.x + p.width);
    }
    const contentH = rowY + rowH;
    const areaW = Math.max(UNLINKED_AREA_MIN_WIDTH, contentW + UNLINKED_AREA_PAD * 2);
    const areaH = UNLINKED_AREA_LABEL_H + contentH + UNLINKED_AREA_PAD;
    const anchorCx = rootTrees.length > 0 ? rootOffsets[0] : 0;
    const areaX = anchorCx - areaW / 2;
    const areaY = hasMainTree ? maxY + UNLINKED_AREA_GAP : 0;
    const contentX = areaX + (areaW - contentW) / 2;
    const contentY = areaY + UNLINKED_AREA_LABEL_H;
    let peopleCount = 0;
    for (const p of placed) {
      peopleCount += 1 + p.tree.wives.length + p.tree.descendantCount;
      emitNode(p.tree, contentX + p.x - p.left, p.levels, contentY + p.y);
    }
    updateBounds(areaX, areaY, areaW, areaH);
    unlinkedArea = {
      x: areaX,
      y: areaY,
      width: areaW,
      height: areaH,
      treeCount: orphanTrees.length,
      peopleCount,
    };
  }

  if (!Number.isFinite(minX)) {
    minX = 0;
    maxX = 800;
    minY = 0;
    maxY = 600;
  }

  // Normalize so minX >= 60, minY >= 60 for clean padding
  const shiftX = 60 - minX;
  const shiftY = 60 - minY;
  for (const c of cards) {
    c.x += shiftX;
    c.y += shiftY;
  }
  for (const line of connectors) {
    line.x1 += shiftX;
    line.x2 += shiftX;
    line.y1 += shiftY;
    line.y2 += shiftY;
  }
  if (unlinkedArea) {
    unlinkedArea.x += shiftX;
    unlinkedArea.y += shiftY;
  }
  for (const g of rootGroups) {
    g.x += shiftX;
    g.y += shiftY;
  }

  const width = maxX - minX + 120;
  const height = maxY - minY + 120;

  return {
    cards,
    cardById,
    connectors,
    unlinkedMembers,
    unlinkedArea,
    rootGroups,
    bounds: {
      minX: 0,
      maxX: width,
      minY: 0,
      maxY: height,
      width,
      height,
    },
  };
}

/**
 * Compute default collapsed IDs:
 * Open Đời 1 -> Đời 4 (cards at Đời 1..4 are visible),
 * collapse from Đời 5 downwards (so cards at Đời >= 4 have their children collapsed by default).
 * Áp cho mọi người có thể có con (suất đinh và con gái nối con theo mẹ); vợ
 * nằm trong ô chồng nên không cần.
 */
export function getDefaultCollapsedIds(members: Member[], rootDoi = 1): Set<string> {
  const maxOpenDoi = rootDoi + 3; // e.g., rootDoi=1 -> cards up to Đời 4 are shown; children of Đời 4 (which are Đời 5) are collapsed
  const collapsed = new Set<string>();
  for (const m of members) {
    if (m.vai_tro !== 'vo_dau' && m.doi >= maxOpenDoi) {
      collapsed.add(m.id);
    }
  }
  return collapsed;
}

/** "Thu gọn": chỉ còn ô gốc và các con của gốc (2 đời trên cùng). */
export function getTopCollapsedIds(members: Member[], rootDoi = 1): Set<string> {
  const collapsed = new Set<string>();
  for (const m of members) {
    if (m.vai_tro !== 'vo_dau' && m.doi >= rootDoi + 1) {
      collapsed.add(m.id);
    }
  }
  return collapsed;
}

/** Chế độ mở/thu của cây; 'custom' = người dùng đã tự mở/thu từng nhánh. */
export type TreeDisplayModeKey = 'default' | 'all' | 'collapsed' | 'custom';

/** Một người mới (chưa có trạng thái mở/thu) có bị thu gọn theo chế độ đang chọn không. */
export function isCollapsedByMode(m: Member, mode: TreeDisplayModeKey, rootDoi = 1): boolean {
  if (m.vai_tro === 'vo_dau') return false;
  if (mode === 'collapsed') return m.doi >= rootDoi + 1;
  if (mode === 'all') return false;
  return m.doi >= rootDoi + 3;
}

/**
 * Chế độ mở/thu ĐANG THẬT SỰ hiển thị, suy từ các ô đã vẽ (không phải nút bấm
 * gần nhất), để nút được tô sáng luôn khớp với cây trên màn hình.
 * Nhiều chế độ cùng khớp (cây chỉ có 2–3 đời) thì ưu tiên `preferred`.
 */
export function detectDisplayMode(
  cards: PositionedCard[],
  rootDoi = 1,
  preferred: TreeDisplayModeKey = 'default',
): TreeDisplayModeKey {
  let matchDefault = true;
  let matchAll = true;
  let matchCollapsed = true;
  for (const c of cards) {
    if (c.childrenCount === 0) continue;
    const doi = c.member.doi;
    if (c.isCollapsed) matchAll = false;
    if (c.isCollapsed !== doi >= rootDoi + 3) matchDefault = false;
    if (c.isCollapsed !== doi >= rootDoi + 1) matchCollapsed = false;
    if (!matchAll && !matchDefault && !matchCollapsed) return 'custom';
  }
  const matches: Record<TreeDisplayModeKey, boolean> = {
    default: matchDefault,
    all: matchAll,
    collapsed: matchCollapsed,
    custom: false,
  };
  if (matches[preferred]) return preferred;
  if (matchDefault) return 'default';
  if (matchAll) return 'all';
  if (matchCollapsed) return 'collapsed';
  return 'custom';
}

/**
 * So bộ dữ liệu cũ và mới theo mã người:
 * - `replaced`: bộ dữ liệu đã thay gần như toàn bộ (dữ liệu thật vừa tải về thay
 *   dữ liệu mẫu, nhập lại CSV…) — chưa tới một nửa số người còn chung mã;
 * - `added`: những người mới xuất hiện (sửa lẻ / cập nhật realtime từng người).
 */
export function diffMemberSets(
  prev: Member[],
  next: Member[],
): { replaced: boolean; added: Member[] } {
  const prevIds = new Set<string>();
  for (const m of prev) prevIds.add(m.id);
  const added: Member[] = [];
  let shared = 0;
  for (const m of next) {
    if (prevIds.has(m.id)) shared += 1;
    else added.push(m);
  }
  const replaced = next.length > 0 && shared * 2 < Math.max(prevIds.size, next.length);
  return { replaced, added };
}

/**
 * Ensure all ancestors of `targetId` are expanded so search-and-focus can scroll directly to `targetId`.
 * Trả lại đúng `currentCollapsed` (cùng tham chiếu) khi không phải mở thêm nhánh nào.
 */
export function expandAncestorsOf(
  targetId: string,
  members: Member[],
  currentCollapsed: Set<string>
): Set<string> {
  const byId = new Map(members.map((m) => [m.id, m]));
  let curr = byId.get(targetId);
  if (!curr) return currentCollapsed;

  // If target is a wife, start from her husband
  if (curr.vai_tro === 'vo_dau' && curr.id_chong) {
    const h = byId.get(curr.id_chong);
    if (h) curr = h;
  }

  let next: Set<string> | null = null;
  const visited = new Set<string>();
  while (curr && curr.id_bo && !visited.has(curr.id)) {
    visited.add(curr.id);
    if (currentCollapsed.has(curr.id_bo)) {
      if (!next) next = new Set(currentCollapsed);
      next.delete(curr.id_bo);
    }
    curr = byId.get(curr.id_bo);
  }
  return next ?? currentCollapsed;
}
