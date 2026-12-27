import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { confirmerLabel } from '../utils/confirmation';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Crosshair,
  FolderTree,
  GitBranch,
  Link2,
  Maximize2,
  Minimize2,
  Scissors,
  Sparkles,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { Member } from '../types/genealogy';
import {
  computeEldestSonIds,
  getPersonSymbols,
  noteNeedsReview,
  lifeTextYearsOnly,
} from '../utils/genealogyRules';
import { LoaiConChip, LoaiVoChip, SoTron, SymbolBadges } from './SymbolBadges';
import { moTaLoaiCon } from '../utils/loaiCon';
import { soNhieuVo, tenBa } from '../utils/nhieuVo';
import { SITE_TITLE_SENTENCE } from '../siteTitle';
import { TreeControlActions, TreeDisplayControls, TreeDisplayMode } from './TreeDisplayControls';
import {
  AVATAR_PRIMARY_PX,
  AVATAR_WIFE_PX,
  buildOrgTreeLayout,
  CARD_WIDTH,
  diffMemberSets,
  fitNameFontSize,
  OrthogonalConnector,
  PositionedCard,
  ROOT_DRAGON_H,
  ROOT_SCALE,
  wifeRowHeight,
} from '../utils/treeLayout';
import {
  cardsMatchSpec,
  computeCollapsedIds,
  defaultViewState,
  effectiveFromDoi,
  isCollapsedBySpec,
  listBranchOptions,
  loadTreeView,
  normalizeSpec,
  presetSpec,
  revealMember,
  saveTreeView,
  subtreeDoiRange,
  toggleMemberCollapse,
  type TreeViewSpec,
  type TreeViewState,
} from '../utils/treeView';

// Ngưỡng phân biệt "chạm/bấm" với "kéo cây" (px màn hình). Dưới ngưỡng thì
// cây chưa dịch và lần nhả tay vẫn là một cú bấm mở thẻ.
const TAP_SLOP_MOUSE = 5;
const TAP_SLOP_TOUCH = 10;
const MIN_SCALE = 0.16;
const MAX_SCALE = 2.2;
const clampScale = (v: number) => Math.min(MAX_SCALE, Math.max(MIN_SCALE, v));
// Nút "Chữ to": ô cây dùng cỡ chữ cố định (bố cục ô và bản in đã chốt), nên
// thay vì đổi cỡ chữ thì phóng cả cây. Tên Đời 2 trở xuống gốc 11,5px; phóng
// 125% thì hiện khoảng 14px trên mọi máy. Đây là mức tối thiểu mỗi lần căn lại
// cây khi đang bật Chữ to; người dùng vẫn tự thu nhỏ được.
const CHU_TO_FACTOR = 1.25;
const CHU_TO_MIN_SCALE = 1.25;

/**
 * Vị trí x của khung nhìn để đặt một ô: vừa màn hình thì canh giữa; ô rộng hơn
 * màn hình (ô Cụ Tổ trên điện thoại khi "Chữ to") thì canh mép trái, chừa 12px,
 * để tên (viết từ trái) hiện đủ — phần bị khuất là huy hiệu bên phải.
 */
function xToShowCard(cardX: number, cardWidth: number, scale: number, vw: number): number {
  const margin = 12;
  if (cardWidth * scale > vw - margin * 2) return margin - cardX * scale;
  return vw / 2 - (cardX + cardWidth / 2) * scale;
}

interface OrgChartCanvasProps {
  members: Member[];
  selectedMemberId: string | null;
  highlightedMemberId: string | null;
  focusedRootId: string | null;
  onSetFocusedRootId: (id: string | null) => void;
  onSelectMember: (member: Member) => void;
  matchingFilterIds: Set<string> | null; // null when no filter active
  pendingTargetIds: Set<string>;
  warningMemberIds: Set<string>;
  focusRequest: { memberId: string; nonce: number } | null;
  /** Bản Nâng cấp: member_id → URL ảnh đại diện (thiếu thì ô như cũ). */
  avatarUrls?: Map<string, string>;
  /** Ẩn thanh chú giải nổi trên cây (App đưa thanh này lên header / nút xổ xuống). */
  hideLegendBar?: boolean;
  /** Đăng ký các thao tác Mở hết/Thu gọn/Tùy chọn để App gọi từ header. */
  onRegisterTreeControls?: (actions: TreeControlActions | null) => void;
  // Interactive Admin Edit Mode props (used in tab Sửa & Nối)
  editableMode?: boolean;
  connectingSource?: Member | null;
  onStartConnect?: (member: Member) => void;
  onCompleteConnectToTarget?: (targetHusbandOrFather: Member) => void;
  onCutMemberLink?: (member: Member) => void;
  onMoveSiblingOrder?: (member: Member, direction: 'left' | 'right') => void;
  onQuickFixDoi?: (member: Member) => void;
  /** Nút "Chữ to" ở đầu trang: bật/tắt thì cây phóng to/thu nhỏ theo (ô cây cỡ chữ cố định). */
  chuTo?: boolean;
  /**
   * Tên chỗ vẽ cây để ghi nhớ cách mở/thu trên máy (màn xem và tab Sửa nhớ
   * riêng). null = không ghi nhớ.
   */
  viewStorageScope?: string | null;
}

export const OrgChartCanvas: React.FC<OrgChartCanvasProps> = ({
  members,
  selectedMemberId,
  highlightedMemberId,
  focusedRootId,
  onSetFocusedRootId,
  onSelectMember,
  matchingFilterIds,
  pendingTargetIds,
  warningMemberIds,
  focusRequest,
  avatarUrls,
  hideLegendBar = false,
  onRegisterTreeControls,
  editableMode = false,
  connectingSource = null,
  onStartConnect,
  onCompleteConnectToTarget,
  onCutMemberLink,
  onMoveSiblingOrder,
  onQuickFixDoi,
  chuTo = false,
  viewStorageScope = 'xem',
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);

  const focusedRootMember = useMemo(
    () => (focusedRootId ? members.find((m) => m.id === focusedRootId) ?? null : null),
    [focusedRootId, members]
  );

  // Ký hiệu gia phả: tập ID con trưởng + đích tôn (tính 1 lần cho cả cây).
  const { eldestSonIds, directGrandsonIds } = useMemo(
    () => computeEldestSonIds(members),
    [members]
  );
  // Ông nhiều vợ: số ①②③ của các bà và của mẹ từng người con.
  const { soVo, soMe } = useMemo(() => soNhieuVo(members), [members]);
  // Con nuôi, thừa tự, con riêng: câu giải thích cho nhãn trên thẻ.
  const loaiConTitle = useMemo(() => {
    const byId = new Map(members.map((m) => [m.id, m]));
    return (m: Member) => {
      const t = moTaLoaiCon(m, byId);
      return t ? `${m.ho_ten}: ${t}` : '';
    };
  }, [members]);

  // Đời của gốc đang xem (Cụ Tổ = 1, hoặc đời của gốc nhánh đang xem riêng).
  const baseDoi = focusedRootMember ? focusedRootMember.doi : 1;

  // Cách mở/thu cây = luật chung (Mở hết — mặc định / Thu gọn / Tùy chọn khoảng
  // đời + nhánh) + những ô người dùng tự bấm khác luật (utils/treeView.ts).
  // Luật áp cho mọi người nên người mới thêm, cập nhật realtime hay dữ liệu
  // thật vừa tải về thay dữ liệu mẫu đều tự xếp đúng, không phải dò lại mã.
  // Lựa chọn được nhớ trên máy theo từng gốc (cả họ / nhánh đang xem riêng).
  const [viewState, setViewState] = useState<TreeViewState>(
    () =>
      (viewStorageScope ? loadTreeView(viewStorageScope, focusedRootId) : null) ??
      defaultViewState(),
  );
  // Cờ căn lại khung nhìn sau khi layout mới tính xong (tránh căn theo layout cũ).
  const pendingCenterRef = useRef(false);
  // Tăng mỗi lần bộ dữ liệu bị thay toàn bộ hoặc đổi gốc nhánh -> căn lại về gốc.
  const [recenterEpoch, setRecenterEpoch] = useState(0);

  // So bộ dữ liệu ngay trong lúc vẽ: đổi gốc nhánh -> lấy cách xem đã nhớ của
  // gốc đó (chưa có thì hiện hết) và căn lại; thay toàn bộ dữ liệu -> giữ
  // cách xem, chỉ căn lại về gốc; sửa lẻ / realtime -> giữ nguyên.
  const [syncedView, setSyncedView] = useState({ members, rootId: focusedRootId });
  if (syncedView.members !== members || syncedView.rootId !== focusedRootId) {
    const rootChanged = syncedView.rootId !== focusedRootId;
    const replaced = !rootChanged && diffMemberSets(syncedView.members, members).replaced;
    setSyncedView({ members, rootId: focusedRootId });
    if (rootChanged) {
      setViewState(
        (viewStorageScope ? loadTreeView(viewStorageScope, focusedRootId) : null) ??
          defaultViewState(),
      );
    }
    if (rootChanged || replaced) setRecenterEpoch((n) => n + 1);
  }

  // Ghi nhớ trên máy mỗi khi đổi cách xem. Khi đổi gốc, viewState đã được
  // nạp lại cho gốc mới ngay trong lúc vẽ nên không ghi nhầm sang gốc khác.
  useEffect(() => {
    if (!viewStorageScope) return;
    saveTreeView(viewStorageScope, focusedRootId, viewState);
  }, [viewState, focusedRootId, viewStorageScope]);

  const collapsedIds = useMemo(
    () => computeCollapsedIds(members, viewState, baseDoi),
    [members, viewState, baseDoi],
  );
  const fromDoi = effectiveFromDoi(viewState.spec, baseDoi);

  const avatarIds = useMemo(
    () => (avatarUrls && avatarUrls.size > 0 ? new Set(avatarUrls.keys()) : undefined),
    [avatarUrls]
  );

  const layout = useMemo(
    () =>
      buildOrgTreeLayout(
        members,
        collapsedIds,
        focusedRootId,
        editableMode,
        undefined,
        avatarIds,
        fromDoi,
      ),
    [members, collapsedIds, focusedRootId, editableMode, avatarIds, fromDoi]
  );

  const [transform, setTransform] = useState({ x: 40, y: 30, scale: 1 });
  // Trạng thái "Chữ to" mới nhất cho các hàm căn cây (không cần tạo lại hàm khi bật/tắt).
  const chuToRef = useRef(chuTo);
  const scaleClass = (vw: number) => (vw < 640 ? 'phone' : vw < 1024 ? 'tablet' : 'pc');
  const savedScale = (vw: number): number | null => {
    try {
      const v = Number(localStorage.getItem(`gia_pha_tree_scale_${scaleClass(vw)}`));
      return v >= MIN_SCALE && v <= MAX_SCALE ? v : null;
    } catch { return null; }
  };
  const [viewportSize, setViewportSize] = useState({ width: 1200, height: 800 });
  const [showUnlinkedTray, setShowUnlinkedTray] = useState(false);

  // Drag / Pinch state refs for 60fps interaction without re-binding listeners.
  // Kéo và thu/phóng đều cộng dồn theo từng bước (so với vị trí ngón tay lần
  // trước) nên không phụ thuộc `transform` trong closure có kịp cập nhật không.
  // `moved` = cử chỉ ĐANG diễn ra đã vượt ngưỡng kéo (hoặc là thu/phóng hai
  // ngón) nên lần nhả tay không phải một cú chạm. Cờ được xoá ở MỌI lần đặt
  // chuột/ngón tay xuống — kể cả đặt lên nút, ô tên — và ngay sau cú click bị
  // nuốt (onClickCapture), nên không bao giờ sót lại sang cú chạm kế tiếp.
  const dragStateRef = useRef<{
    isDragging: boolean;
    startX: number;
    startY: number;
    lastX: number;
    lastY: number;
    moved: boolean;
  }>({
    isDragging: false,
    startX: 0,
    startY: 0,
    lastX: 0,
    lastY: 0,
    moved: false,
  });

  const pinchStateRef = useRef<{
    active: boolean;
    lastDist: number;
    lastMidX: number;
    lastMidY: number;
  }>({
    active: false,
    lastDist: 0,
    lastMidX: 0,
    lastMidY: 0,
  });

  // Track drag-and-drop connect on PC
  const [dragHoverTargetId, setDragHoverTargetId] = useState<string | null>(null);

  // Observe viewport dimensions for virtualization & centering
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const update = () => {
      setViewportSize({ width: el.clientWidth || 1000, height: el.clientHeight || 700 });
    };
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const centerOnRoot = useCallback(
    (customLayout = layout) => {
      const el = containerRef.current;
      const vw = el?.clientWidth || viewportSize.width;
      if (customLayout.cards.length === 0) return;

      // Center horizontally on the root card (first card) at comfortable top offset
      const rootCard = customLayout.cards[0];
      const baseScale = savedScale(vw) ?? (vw < 640 ? 0.9 : 1.0);
      const targetScale = chuToRef.current ? Math.max(baseScale, CHU_TO_MIN_SCALE) : baseScale;
      let nextX = xToShowCard(rootCard.x, rootCard.width, targetScale, vw);
      // "Từ Đời X": hàng gốc là nhiều người — vừa màn thì căn giữa cả hàng,
      // không vừa thì bắt đầu từ nhóm đầu tiên (nhánh trưởng) sát mép trái.
      if (customLayout.rootGroups.length > 0) {
        const totalW = customLayout.bounds.width * targetScale;
        nextX = totalW <= vw ? (vw - totalW) / 2 : 16 - (rootCard.x - 40) * targetScale;
      }
      // Chừa chỗ cho dải "Đang xem riêng nhánh" / "Đang nối" (top 72px) khi có.
      const nextY = focusedRootId || connectingSource ? 76 : 24;
      setTransform({ x: nextX, y: nextY, scale: targetScale });
    },
    [layout, viewportSize.width, focusedRootId, connectingSource]
  );

  // Bộ dữ liệu vừa thay toàn bộ / vừa đổi gốc nhánh: đánh dấu căn lại. Effect
  // này phải đứng TRƯỚC effect căn bên dưới để cùng một lần vẽ là căn luôn —
  // lúc này `layout` đã tính theo trạng thái thu/mở mới (đặt ngay trong lúc vẽ).
  useEffect(() => {
    if (recenterEpoch > 0) pendingCenterRef.current = true;
  }, [recenterEpoch]);

  // Sau Mở hết/Thu gọn/Tùy chọn (hoặc đổi gốc nhánh / bộ dữ liệu): layout mới
  // xong mới căn khung nhìn về Cụ Tổ/gốc nhánh, cây luôn trong tầm nhìn.
  useEffect(() => {
    if (pendingCenterRef.current && layout.cards.length > 0) {
      pendingCenterRef.current = false;
      centerOnRoot(layout);
    }
  }, [layout, centerOnRoot]);

  // Center on initial mount
  const didInitCenterRef = useRef(false);
  useEffect(() => {
    if (!didInitCenterRef.current && layout.cards.length > 0) {
      didInitCenterRef.current = true;
      centerOnRoot(layout);
    }
  }, [centerOnRoot, layout]);

  const fitEntireTree = useCallback(() => {
    const el = containerRef.current;
    if (!el || layout.cards.length === 0) return;
    const vw = el.clientWidth || 1000;
    const vh = el.clientHeight || 700;
    const scaleX = (vw - 48) / Math.max(layout.bounds.width, 400);
    const scaleY = (vh - 48) / Math.max(layout.bounds.height, 300);
    const nextScale = Math.min(1.1, Math.max(0.18, Math.min(scaleX, scaleY)));
    const nextX = (vw - layout.bounds.width * nextScale) / 2;
    const nextY = Math.max(20, (vh - layout.bounds.height * nextScale) / 2);
    setTransform({ x: nextX, y: nextY, scale: nextScale });
  }, [layout]);

  // Tìm kiếm / "Giỗ sắp tới" / cảnh báo: mở các đời tổ tiên của người được
  // chọn rồi đưa ô của họ vào giữa màn hình.
  // - Mỗi yêu cầu (nonce) chỉ xử lý MỘT lần: trước đây effect chạy lại mỗi khi
  //   `members` đổi (ai đó sửa một người, realtime) nên khung nhìn cứ nhảy về
  //   người đã tìm lần trước và nhánh vừa thu lại bị mở ra.
  // - Việc căn giữa chờ đúng layout đã mở nhánh: `pendingFocus` đặt cùng lượt
  //   với `collapsedIds`, nên lần vẽ có `pendingFocus` là lần vẽ có layout mới
  //   (không căn theo toạ độ cũ của ô trong layout trước khi mở nhánh).
  const handledFocusNonceRef = useRef<number | null>(null);
  const [pendingFocus, setPendingFocus] = useState<{ memberId: string; nonce: number } | null>(
    null,
  );

  useEffect(() => {
    if (!focusRequest) return;
    if (handledFocusNonceRef.current === focusRequest.nonce) return;
    const targetId = focusRequest.memberId;
    const byId = new Map(members.map((m) => [m.id, m]));
    const target = byId.get(targetId);
    if (!target) return; // dữ liệu chưa có người này: chờ lần `members` đổi sau

    // Đang xem riêng một nhánh mà người cần tìm nằm ngoài nhánh: về xem toàn họ
    // trước (effect chạy lại khi focusedRootId đổi) thay vì đứng yên.
    if (focusedRootId && byId.has(focusedRootId)) {
      const husband =
        target.vai_tro === 'vo_dau' && target.id_chong ? byId.get(target.id_chong) : undefined;
      let cur: Member | undefined = husband ?? target;
      let inside = false;
      const seen = new Set<string>();
      while (cur && !seen.has(cur.id)) {
        if (cur.id === focusedRootId) {
          inside = true;
          break;
        }
        seen.add(cur.id);
        cur = cur.id_bo ? byId.get(cur.id_bo) : undefined;
      }
      if (!inside) {
        onSetFocusedRootId(null);
        return;
      }
    }

    handledFocusNonceRef.current = focusRequest.nonce;
    setViewState((prev) => revealMember(prev, targetId, members, baseDoi));
    setPendingFocus({ memberId: targetId, nonce: focusRequest.nonce });
  }, [focusRequest, members, focusedRootId, onSetFocusedRootId, baseDoi]);

  useEffect(() => {
    if (!pendingFocus) return;
    setPendingFocus(null);
    const positioned = layout.cardById.get(pendingFocus.memberId);
    if (!positioned) return; // không có ô trên cây đang vẽ: bỏ, không treo lại để nhảy muộn

    const el = containerRef.current;
    const vw = el?.clientWidth || viewportSize.width;
    const vh = el?.clientHeight || viewportSize.height;
    const cy = positioned.y + positioned.height / 2;
    setTransform((prev) => {
      const minFocus = (vw < 640 ? 1.2 : 1.1) * (chuToRef.current ? CHU_TO_FACTOR : 1);
      const targetScale = clampScale(Math.max(prev.scale, minFocus));
      return {
        x: xToShowCard(positioned.x, positioned.width, targetScale, vw),
        y: vh / 2 - cy * targetScale,
        scale: targetScale,
      };
    });
  }, [pendingFocus, layout, viewportSize.height, viewportSize.width]);

  useEffect(() => {
    if (!didInitCenterRef.current) return;
    const t = setTimeout(() => {
      try {
        localStorage.setItem(
          `gia_pha_tree_scale_${scaleClass(viewportSize.width)}`,
          String(transform.scale),
        );
      } catch { /* ignore */ }
    }, 300);
    return () => clearTimeout(t);
  }, [transform.scale, viewportSize.width]);

  // Wheel zoom around mouse pointer
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const handleWheel = (e: WheelEvent) => {
      e.preventDefault();
      const rect = el.getBoundingClientRect();
      const mouseX = e.clientX - rect.left;
      const mouseY = e.clientY - rect.top;

      setTransform((prev) => {
        const factor = e.deltaY < 0 ? 1.11 : 0.9;
        const nextScale = clampScale(prev.scale * factor);
        const worldX = (mouseX - prev.x) / prev.scale;
        const worldY = (mouseY - prev.y) / prev.scale;
        return {
          scale: nextScale,
          x: mouseX - worldX * nextScale,
          y: mouseY - worldY * nextScale,
        };
      });
    };

    el.addEventListener('wheel', handleWheel, { passive: false });
    return () => el.removeEventListener('wheel', handleWheel);
  }, []);

  // Nút, ô nhập… đánh dấu data-no-pan: đặt tay lên đó không kéo cây.
  const isNoPanTarget = (target: EventTarget | null) =>
    Boolean((target as HTMLElement | null)?.closest?.('[data-no-pan="true"]'));

  // Mở đầu một cử chỉ mới: luôn xoá cờ `moved` của cử chỉ trước.
  const beginGesture = (clientX: number, clientY: number, canPan: boolean) => {
    dragStateRef.current = {
      isDragging: canPan,
      startX: clientX,
      startY: clientY,
      lastX: clientX,
      lastY: clientY,
      moved: false,
    };
  };

  // Dịch cây theo ngón tay/chuột. Chưa vượt ngưỡng thì cây đứng yên (cú bấm
  // hơi run tay vẫn là bấm); vượt ngưỡng thì bắt kịp ngay vị trí con trỏ.
  const panTo = (clientX: number, clientY: number, slop: number): boolean => {
    const st = dragStateRef.current;
    if (!st.moved) {
      if (Math.abs(clientX - st.startX) <= slop && Math.abs(clientY - st.startY) <= slop) {
        return false;
      }
      st.moved = true;
    }
    const dx = clientX - st.lastX;
    const dy = clientY - st.lastY;
    st.lastX = clientX;
    st.lastY = clientY;
    if (dx !== 0 || dy !== 0) {
      setTransform((prev) => ({ ...prev, x: prev.x + dx, y: prev.y + dy }));
    }
    return true;
  };

  // Mouse pan handlers
  const handleMouseDown = (e: React.MouseEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    beginGesture(e.clientX, e.clientY, !isNoPanTarget(e.target));
  };

  const handleMouseUp = () => {
    dragStateRef.current.isDragging = false;
    containerRef.current?.classList.remove('tree-dragging');
  };

  const handleMouseMove = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!dragStateRef.current.isDragging) return;
    // Nút chuột đã nhả ở ngoài vùng cây (không nhận được mouseup): dừng kéo.
    if ((e.buttons & 1) === 0) {
      handleMouseUp();
      return;
    }
    if (panTo(e.clientX, e.clientY, TAP_SLOP_MOUSE)) {
      containerRef.current?.classList.add('tree-dragging');
    }
  };

  // Touch pan & 2-finger pinch zoom for iOS / Android
  const touchMid = (el: HTMLElement, t1: React.Touch, t2: React.Touch) => {
    const rect = el.getBoundingClientRect();
    return {
      dist: Math.max(Math.hypot(t2.clientX - t1.clientX, t2.clientY - t1.clientY), 10),
      midX: (t1.clientX + t2.clientX) / 2 - rect.left,
      midY: (t1.clientY + t2.clientY) / 2 - rect.top,
    };
  };

  const handleTouchStart = (e: React.TouchEvent<HTMLDivElement>) => {
    const el = containerRef.current;
    if (!el) return;

    if (e.touches.length >= 2) {
      // Hai ngón = thu/phóng: không phải cú chạm, nhấc tay không mở thẻ.
      dragStateRef.current.isDragging = false;
      dragStateRef.current.moved = true;
      const { dist, midX, midY } = touchMid(el, e.touches[0], e.touches[1]);
      pinchStateRef.current = { active: true, lastDist: dist, lastMidX: midX, lastMidY: midY };
    } else if (e.touches.length === 1) {
      pinchStateRef.current.active = false;
      const t = e.touches[0];
      beginGesture(t.clientX, t.clientY, !isNoPanTarget(e.target));
    }
  };

  const handleTouchMove = (e: React.TouchEvent<HTMLDivElement>) => {
    const el = containerRef.current;
    if (!el) return;

    if (e.touches.length >= 2 && pinchStateRef.current.active) {
      const pinch = pinchStateRef.current;
      const { dist, midX, midY } = touchMid(el, e.touches[0], e.touches[1]);
      const factor = dist / pinch.lastDist;
      const fromX = pinch.lastMidX;
      const fromY = pinch.lastMidY;
      pinch.lastDist = dist;
      pinch.lastMidX = midX;
      pinch.lastMidY = midY;
      // Điểm của cây nằm giữa hai ngón lúc trước vẫn nằm giữa hai ngón lúc này
      // (vừa thu/phóng vừa kéo bằng hai ngón được).
      setTransform((prev) => {
        const nextScale = clampScale(prev.scale * factor);
        const worldX = (fromX - prev.x) / prev.scale;
        const worldY = (fromY - prev.y) / prev.scale;
        return { scale: nextScale, x: midX - worldX * nextScale, y: midY - worldY * nextScale };
      });
    } else if (e.touches.length === 1 && dragStateRef.current.isDragging) {
      const t = e.touches[0];
      panTo(t.clientX, t.clientY, TAP_SLOP_TOUCH);
    }
  };

  const lastTapRef = useRef<{ t: number; x: number; y: number } | null>(null);
  const suppressClickUntilRef = useRef(0);
  const pendingSelectRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const handleTouchEnd = (e: React.TouchEvent<HTMLDivElement>) => {
    const wasDrag = dragStateRef.current.moved;
    const wasPinch = pinchStateRef.current.active;
    pinchStateRef.current.active = false;
    if (e.touches.length > 0) {
      // Còn ngón trên màn hình (vừa nhấc một ngón sau khi thu/phóng): ngón còn
      // lại kéo tiếp từ đúng chỗ đang đứng, khung nhìn không giật.
      if (wasPinch && e.touches.length === 1) {
        const rest = e.touches[0];
        dragStateRef.current = {
          isDragging: true,
          startX: rest.clientX,
          startY: rest.clientY,
          lastX: rest.clientX,
          lastY: rest.clientY,
          moved: true,
        };
      }
      return;
    }
    dragStateRef.current.isDragging = false;
    if (wasDrag || e.changedTouches.length !== 1) return;
    // Chạm nhanh hai lần lên một NÚT (vd mở rồi thu một nhánh) không phải là
    // chạm đúp để phóng to.
    if (isNoPanTarget(e.target)) {
      lastTapRef.current = null;
      return;
    }
    const t = e.changedTouches[0];
    const now = Date.now();
    const last = lastTapRef.current;
    if (last && now - last.t < 300 && Math.hypot(t.clientX - last.x, t.clientY - last.y) < 24) {
      lastTapRef.current = null;
      suppressClickUntilRef.current = now + 400;
      if (pendingSelectRef.current) { clearTimeout(pendingSelectRef.current); pendingSelectRef.current = null; }
      zoomAt(t.clientX, t.clientY, 1.6);
    } else {
      lastTapRef.current = { t: now, x: t.clientX, y: t.clientY };
    }
  };

  // Hệ điều hành huỷ cử chỉ (cuộc gọi tới, vuốt cạnh màn hình…): không coi là chạm.
  const handleTouchCancel = () => {
    dragStateRef.current.isDragging = false;
    dragStateRef.current.moved = true;
    pinchStateRef.current.active = false;
    lastTapRef.current = null;
  };

  // Bấm mở/thu một ô: callback giữ nguyên giữa các lần vẽ (đọc dữ liệu qua ref)
  // để các ô cây không phải vẽ lại chỉ vì đổi hàm.
  const membersByIdRef = useRef<Map<string, Member>>(new Map());
  membersByIdRef.current = useMemo(() => new Map(members.map((m) => [m.id, m])), [members]);
  const baseDoiRef = useRef(baseDoi);
  baseDoiRef.current = baseDoi;
  const toggleNodeCollapse = useCallback((memberId: string, e: React.MouseEvent) => {
    e.stopPropagation();
    const member = membersByIdRef.current.get(memberId);
    if (!member) return;
    const rootDoi = baseDoiRef.current;
    setViewState((prev) => {
      const current = prev.overrides.get(memberId) ?? isCollapsedBySpec(member, prev.spec, rootDoi);
      return toggleMemberCollapse(prev, member, current, rootDoi);
    });
  }, []);

  // Đổi luật chung (nút có sẵn hoặc Tùy chọn): bỏ các ô tự bấm, căn lại về gốc.
  const applySpec = useCallback((spec: TreeViewSpec) => {
    pendingCenterRef.current = true;
    setViewState({ spec, overrides: new Map() });
  }, []);

  const expandAllGenerations = useCallback(() => applySpec(presetSpec('all')), [applySpec]);
  const collapseToTop = useCallback(() => applySpec(presetSpec('collapsed')), [applySpec]);

  // Dải đời của cây đang xem và danh sách nhánh cho hộp "Tùy chọn".
  const doiRange = useMemo(
    () => subtreeDoiRange(members, focusedRootId),
    [members, focusedRootId],
  );
  const getBranchOptions = useCallback(
    (branchDoi: number) => listBranchOptions(members, focusedRootId, branchDoi),
    [members, focusedRootId],
  );
  const applyCustomSpec = useCallback(
    (spec: TreeViewSpec) => {
      const all =
        spec.branchDoi !== null ? getBranchOptions(spec.branchDoi).map((b) => b.id) : undefined;
      applySpec(normalizeSpec(spec, baseDoi, all));
    },
    [applySpec, baseDoi, getBranchOptions],
  );
  // Xem trước số ô sẽ hiện với một tùy chọn (dựng thử bố cục, không vẽ).
  const previewCardCount = useCallback(
    (spec: TreeViewSpec) => {
      const state = { spec, overrides: new Map<string, boolean>() };
      return buildOrgTreeLayout(
        members,
        computeCollapsedIds(members, state, baseDoi),
        focusedRootId,
        editableMode,
        undefined,
        undefined,
        effectiveFromDoi(spec, baseDoi),
      ).cards.length;
    },
    [members, baseDoi, focusedRootId, editableMode],
  );

  // Nút được tô sáng = cách xem đang chọn, nếu cây ĐANG vẽ thật sự khớp (suy từ
  // các ô trên màn hình); người dùng tự mở/thu một nhánh thì không nút nào sáng.
  const activeMode = useMemo<TreeDisplayMode>(
    () =>
      cardsMatchSpec(layout.cards, viewState.spec, baseDoi) ? viewState.spec.mode : 'custom',
    [layout.cards, baseDoi, viewState.spec],
  );
  const treeControlActions = useMemo<TreeControlActions>(
    () => ({
      expandAll: expandAllGenerations,
      collapseTop: collapseToTop,
      activeMode,
      baseDoi,
      viewSpec: viewState.spec,
      minDoi: baseDoi,
      maxDoi: Math.max(baseDoi, doiRange.maxDoi),
      getBranchOptions,
      applyCustom: applyCustomSpec,
      previewCardCount,
    }),
    [
      expandAllGenerations,
      collapseToTop,
      activeMode,
      baseDoi,
      viewState.spec,
      doiRange.maxDoi,
      getBranchOptions,
      applyCustomSpec,
      previewCardCount,
    ],
  );

  // App (header màn rộng / nút xổ xuống điện thoại) gọi các thao tác này;
  // trạng thái thu/mở cây vẫn một nguồn duy nhất ở đây.
  useEffect(() => {
    if (!onRegisterTreeControls) return;
    onRegisterTreeControls(treeControlActions);
    return () => onRegisterTreeControls(null);
  }, [onRegisterTreeControls, treeControlActions]);

  // Viewport culling virtualization for 380–2.000+ cards
  const visibleCards = useMemo(() => {
    if (layout.cards.length <= 280) return layout.cards;
    const pad = 420;
    const minWorldX = (-transform.x - pad) / transform.scale;
    const maxWorldX = (viewportSize.width - transform.x + pad) / transform.scale;
    const minWorldY = (-transform.y - pad) / transform.scale;
    const maxWorldY = (viewportSize.height - transform.y + pad) / transform.scale;

    return layout.cards.filter(
      (c) =>
        c.x + c.width >= minWorldX &&
        c.x <= maxWorldX &&
        c.y + c.height >= minWorldY &&
        c.y <= maxWorldY
    );
  }, [layout.cards, transform.scale, transform.x, transform.y, viewportSize.height, viewportSize.width]);

  const zoomBy = (factor: number) => {
    const el = containerRef.current;
    const cx = (el?.clientWidth || viewportSize.width) / 2;
    const cy = (el?.clientHeight || viewportSize.height) / 2;
    setTransform((prev) => {
      const nextScale = clampScale(prev.scale * factor);
      const worldX = (cx - prev.x) / prev.scale;
      const worldY = (cy - prev.y) / prev.scale;
      return {
        scale: nextScale,
        x: cx - worldX * nextScale,
        y: cy - worldY * nextScale,
      };
    });
  };

  // Phóng/thu giữ nguyên góc trên-trái của ô gần giữa màn hình nhất: ô nở ra
  // về bên phải và xuống dưới, tên (viết từ trái) không bị đẩy ra ngoài mép
  // trái như khi phóng quanh tâm màn hình.
  const zoomKeepingCardCorner = (factor: number) => {
    const el = containerRef.current;
    const vw = el?.clientWidth || viewportSize.width;
    const vh = el?.clientHeight || viewportSize.height;
    setTransform((prev) => {
      let ax = vw / 2;
      let ay = vh / 2;
      let best = Infinity;
      for (const c of layout.cards) {
        const left = prev.x + c.x * prev.scale;
        const top = prev.y + c.y * prev.scale;
        const w = c.width * prev.scale;
        const h = c.height * prev.scale;
        if (left > vw || top > vh || left + w < 0 || top + h < 0) continue;
        const d = Math.hypot(left + w / 2 - vw / 2, top + h / 2 - vh / 2);
        if (d < best) {
          best = d;
          ax = Math.min(Math.max(left, 0), vw);
          ay = Math.min(Math.max(top, 0), vh);
        }
      }
      const nextScale = clampScale(prev.scale * factor);
      const worldX = (ax - prev.x) / prev.scale;
      const worldY = (ay - prev.y) / prev.scale;
      return { scale: nextScale, x: ax - worldX * nextScale, y: ay - worldY * nextScale };
    });
  };

  // Bật "Chữ to": phóng cây thêm 1/4 nhưng ít nhất tới CHU_TO_MIN_SCALE (điện
  // thoại mặc định 90% nên chỉ nhân 1/4 thì tên vẫn dưới 13px). Tắt: trả về
  // mức trước khi bật, tính cả phần người dùng tự phóng/thu trong lúc bật.
  const chuToOnRef = useRef<{ before: number; after: number } | null>(null);
  useEffect(() => {
    if (chuToRef.current === chuTo) return;
    chuToRef.current = chuTo;
    if (chuTo) {
      const before = transform.scale;
      const after = clampScale(Math.max(before * CHU_TO_FACTOR, CHU_TO_MIN_SCALE));
      chuToOnRef.current = { before, after };
      zoomKeepingCardCorner(after / before);
    } else {
      const on = chuToOnRef.current;
      chuToOnRef.current = null;
      zoomKeepingCardCorner(on ? on.before / on.after : 1 / CHU_TO_FACTOR);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chuTo]);

  // Double-click / double-tap: zoom in around the pointer
  const zoomAt = useCallback((clientX: number, clientY: number, factor: number) => {
    const el = containerRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const mouseX = clientX - rect.left;
    const mouseY = clientY - rect.top;
    setTransform((prev) => {
      const nextScale = clampScale(prev.scale * factor);
      const worldX = (mouseX - prev.x) / prev.scale;
      const worldY = (mouseY - prev.y) / prev.scale;
      return {
        scale: nextScale,
        x: mouseX - worldX * nextScale,
        y: mouseY - worldY * nextScale,
      };
    });
  }, []);

  return (
    <div className="relative flex-1 w-full h-full overflow-hidden bg-[#f7ead0] select-none">
      {/* Subtle heritage grid pattern */}
      <div
        className="absolute inset-0 pointer-events-none opacity-35"
        style={{
          backgroundImage:
            'radial-gradient(circle, #d6c5a9 1px, transparent 1px)',
          backgroundSize: '24px 24px',
        }}
      />

      {/* Active Subtree Focus Banner ("Xem riêng từ nhánh này") */}
      {focusedRootMember && (
        <div className="absolute top-[72px] left-1/2 -translate-x-1/2 z-20 flex items-center gap-2.5 bg-amber-950/95 text-amber-50 px-4 py-2 rounded-full shadow-lg border border-amber-400/50 text-xs sm:text-sm max-w-[92vw]">
          <GitBranch className="w-4 h-4 text-amber-300 shrink-0" />
          <span className="cat-ngang">
            Đang xem riêng nhánh: <strong className="text-amber-200">{focusedRootMember.ho_ten}</strong> (Đời{' '}
            {focusedRootMember.doi})
          </span>
          <button
            type="button"
            onClick={() => onSetFocusedRootId(null)}
            className="ml-1 px-3 py-1 pointer-coarse:py-2 rounded-full bg-amber-400 text-amber-950 font-semibold hover:bg-amber-300 transition shrink-0 cursor-pointer"
          >
            Xem toàn họ
          </button>
        </div>
      )}

      {/* Active Connect Mode Banner (in Admin Edit Mode) */}
      {editableMode && connectingSource && (
        <div className="absolute top-[72px] left-1/2 -translate-x-1/2 z-30 flex items-center gap-2 bg-red-900 text-white px-4 py-2 rounded-full shadow-xl border-2 border-amber-300 text-xs sm:text-sm max-w-[94vw] animate-pulse">
          <Link2 className="w-4 h-4 text-amber-300 shrink-0" />
          <span className="cat-ngang">
            Đang chọn nhánh nối cho <strong>{connectingSource.ho_ten}</strong> (
            {connectingSource.vai_tro === 'vo_dau' ? 'chạm vào thẻ chồng màu đỏ' : 'chạm vào thẻ bố màu đỏ'})
          </span>
          <button
            type="button"
            onClick={() => onStartConnect?.(connectingSource)}
            className="px-3 py-1 pointer-coarse:py-2 rounded-full bg-white/20 hover:bg-white/30 text-xs font-semibold shrink-0 cursor-pointer"
          >
            Hủy
          </button>
        </div>
      )}

      {/* Top-Left Legend & Quick Generation Controls — chỉ hiện nổi trên cây
          ở tab Sửa (editableMode); màn chính App đưa lên header/nút xổ xuống. */}
      {!hideLegendBar && (
        <div
          data-no-pan="true"
          className="absolute top-[72px] left-3 z-10 bg-white/92 backdrop-blur-sm border border-amber-900/15 rounded-xl px-2.5 py-1.5 shadow-sm"
        >
          <TreeDisplayControls actions={treeControlActions} />
        </div>
      )}

      {/* Floating Unlinked / Disconnected Members Pill */}
      {layout.unlinkedMembers.length > 0 && (
        <div data-no-pan="true" className="absolute bottom-3 left-3 z-20 max-w-xs sm:max-w-sm">
          <button
            type="button"
            onClick={() => setShowUnlinkedTray((v) => !v)}
            aria-expanded={showUnlinkedTray}
            className="flex items-center gap-1.5 px-3 py-1.5 min-h-9 rounded-xl bg-amber-100 hover:bg-amber-200 text-amber-950 border border-amber-400 shadow-md text-xs font-semibold transition cursor-pointer"
          >
            <AlertTriangle className="w-3.5 h-3.5 text-amber-700" />
            <span>Chưa nối vào cây ({layout.unlinkedMembers.length})</span>
          </button>

          {showUnlinkedTray && (
            <div className="mt-1.5 bg-white/95 backdrop-blur border border-amber-300 rounded-xl shadow-xl p-2.5 max-h-52 overflow-y-auto space-y-1.5">
              <div className="text-[11px] text-stone-500 font-medium">
                Những người chưa nối vào cây (Admin sẽ nối lại trong tab “Sửa & Nối”).{' '}
                {layout.unlinkedArea
                  ? 'Họ cùng vợ và con cháu được xếp ở khu “Chưa nối vào cây” phía dưới cây chính — bấm một tên để tới đó.'
                  : 'Đang xem riêng một nhánh nên họ không hiện trên cây; bấm “Xem toàn họ” để thấy khu “Chưa nối vào cây”.'}
              </div>
              {layout.unlinkedMembers.map((u) => (
                <div
                  key={u.id}
                  onClick={() => {
                    // Đưa ô của người này (trong khu "Chưa nối vào cây") vào giữa màn hình.
                    setPendingFocus({ memberId: u.id, nonce: Date.now() });
                    onSelectMember(u);
                  }}
                  className="flex items-center justify-between gap-2 p-1.5 min-h-9 rounded-lg border border-stone-200 hover:bg-amber-50 cursor-pointer"
                >
                  <div>
                    <div className="font-bold text-stone-900">{u.ho_ten}</div>
                    <div className="text-[10px] text-stone-500">
                      Đời {u.doi} •{' '}
                      {u.vai_tro === 'vo_dau' ? 'Vợ/Dâu chưa nối chồng' : 'Chưa nối bố/mẹ'}
                    </div>
                  </div>
                  {editableMode && onStartConnect && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onStartConnect(u);
                      }}
                      className="px-2.5 py-1.5 rounded bg-red-700 text-white text-[11px] font-semibold hover:bg-red-800 shrink-0 cursor-pointer"
                    >
                      🔗 Nối
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Bottom-Right Zoom / Pan Controls */}
      <div
        data-no-pan="true"
        className="absolute bottom-3 right-3 z-10 flex flex-row items-center gap-1 bg-white/95 backdrop-blur border border-stone-300 rounded-xl p-1 shadow-md"
      >
        <button
          type="button"
          onClick={() => zoomBy(1.18)}
          className="zoom-btn rounded-lg hover:bg-stone-100 text-stone-700 cursor-pointer flex items-center justify-center"
          title="Phóng to"
          aria-label="Phóng to"
        >
          <ZoomIn className="w-6 h-6" />
        </button>
        <span className="text-sm font-semibold text-stone-600 px-1 min-w-[52px] text-center">
          {Math.round(transform.scale * 100)}%
        </span>
        <button
          type="button"
          onClick={() => zoomBy(0.84)}
          className="zoom-btn rounded-lg hover:bg-stone-100 text-stone-700 cursor-pointer flex items-center justify-center"
          title="Thu nhỏ"
          aria-label="Thu nhỏ"
        >
          <ZoomOut className="w-6 h-6" />
        </button>
        <div className="w-px h-6 sm:h-4 bg-stone-200" />
        <button
          type="button"
          onClick={() => centerOnRoot()}
          className="zoom-btn rounded-lg hover:bg-stone-100 text-stone-700 cursor-pointer flex items-center justify-center"
          title="Về Cụ Tổ / gốc nhánh"
          aria-label="Về Cụ Tổ / gốc nhánh"
        >
          <Crosshair className="w-6 h-6" />
        </button>
        <button
          type="button"
          onClick={fitEntireTree}
          className="zoom-btn rounded-lg hover:bg-stone-100 text-stone-700 cursor-pointer flex items-center justify-center"
          title="Thu nhỏ cho vừa cả cây trong màn hình"
          aria-label="Thu nhỏ cho vừa cả cây trong màn hình"
        >
          <Maximize2 className="w-6 h-6" />
        </button>
      </div>

      {/* Main Pannable & Zoomable Viewport */}
      <div
        ref={containerRef}
        onMouseDown={handleMouseDown}
        onMouseMove={handleMouseMove}
        onMouseUp={handleMouseUp}
        onMouseLeave={handleMouseUp}
        onClickCapture={(e) => {
          // Cú click sinh ra khi nhả tay sau một lần KÉO cây (chuột nhả trên
          // đúng ô vừa nắm): nuốt ở đây, trước khi tới ô/tên, rồi xoá cờ.
          if (dragStateRef.current.moved) {
            dragStateRef.current.moved = false;
            e.stopPropagation();
            e.preventDefault();
          }
        }}
        onDoubleClick={(e) => zoomAt(e.clientX, e.clientY, 1.35)}
        onTouchStart={handleTouchStart}
        onTouchMove={handleTouchMove}
        onTouchEnd={handleTouchEnd}
        onTouchCancel={handleTouchCancel}
        className="tree-viewport w-full h-full cursor-grab active:cursor-grabbing touch-none"
      >
        {/* Khung cây KHÔNG dùng will-change / translate3d: hai thứ đó bắt trình duyệt
            giữ cả cây thành một tấm ảnh dựng sẵn, phóng to thì chữ nhoè, thu nhỏ thì
            rất lâu mới nét. Để trình duyệt vẽ thẳng theo mức đang xem thì chữ nét ngay. */}
        <div
          style={{
            transform: `translate(${transform.x}px, ${transform.y}px) scale(${transform.scale})`,
            transformOrigin: '0 0',
            width: layout.bounds.width,
            height: layout.bounds.height,
            ['--hz' as string]: Math.min(2.5, Math.max(1.15, 16 / (12 * transform.scale))),
          }}
          className="relative"
        >
          {/* Orthogonal SVG Connector Layer (memo: kéo/thu phóng không vẽ lại hàng nghìn dây) */}
          <ConnectorLayer
            connectors={layout.connectors}
            width={layout.bounds.width}
            height={layout.bounds.height}
          />

          {/* Khu "Chưa nối vào cây": khung + nhãn, các ô bên trong là ô cây bình thường */}
          {layout.unlinkedArea && (
            <div
              data-unlinked-area="true"
              className="absolute rounded-3xl border-[3px] border-dashed border-amber-700/60 bg-amber-200/25 pointer-events-none"
              style={{
                left: layout.unlinkedArea.x,
                top: layout.unlinkedArea.y,
                width: layout.unlinkedArea.width,
                height: layout.unlinkedArea.height,
              }}
            >
              <div className="px-6 pt-3 text-amber-950">
                <div className="flex items-center gap-2 text-lg font-bold leading-7 whitespace-nowrap overflow-hidden">
                  <AlertTriangle className="w-5 h-5 text-amber-700 shrink-0" />
                  <span className="cat-ngang">
                    Chưa nối vào cây — {layout.unlinkedArea.peopleCount} người
                  </span>
                </div>
                <div className="text-xs leading-4 text-amber-900/90 cat-ngang">
                  Chưa rõ bố hoặc chồng trong dữ liệu nên tạm xếp ở đây (kèm vợ, con cháu).
                </div>
              </div>
            </div>
          )}

          {/* "Từ Đời X": nhãn "Con của …" trên mỗi nhóm anh chị em cùng bố/mẹ
              (các đời phía trên đang ẩn nên không còn dây nối lên bố/mẹ). */}
          {layout.rootGroups.map((g) => (
            <div
              key={`grp-${g.parent.id}-${g.x}`}
              data-root-group="true"
              className="absolute flex flex-col items-center justify-end pointer-events-none"
              style={{ left: g.x, top: g.y, width: g.width, height: g.height }}
              title={`Con của ${g.parent.ho_ten} (Đời ${g.parent.doi})`}
            >
              <div className="max-w-full cat-ngang px-2.5 py-0.5 rounded-full bg-amber-100/95 border border-amber-700/30 text-[12px] leading-5 font-semibold text-amber-950 shadow-2xs">
                Con của {g.parent.ho_ten}{' '}
                <span className="font-normal text-amber-800/80">· Đời {g.parent.doi}</span>
              </div>
              <div className="w-full h-2 mt-1 border-x-2 border-t-2 border-amber-800/35 rounded-t-md" />
            </div>
          ))}

          {/* Positioned Member Cards */}
          {visibleCards.map((card) => (
            <OrgMemberCard
              key={card.member.id}
              card={card}
              isSelected={
                selectedMemberId === card.member.id ||
                (card.mergedDaughters ?? []).some((d) => d.id === selectedMemberId) ||
                card.wives.some((w) => w.id === selectedMemberId)
              }
              isHighlighted={
                highlightedMemberId === card.member.id ||
                (card.mergedDaughters ?? []).some((d) => d.id === highlightedMemberId) ||
                card.wives.some((w) => w.id === highlightedMemberId)
              }
              isDimmed={
                matchingFilterIds !== null &&
                ![
                  card.member.id,
                  ...(card.mergedDaughters ?? []).map((d) => d.id),
                  ...card.wives.map((w) => w.id),
                ].some((id) => matchingFilterIds.has(id))
              }
              hasPending={pendingTargetIds.has(card.member.id)}
              hasWarning={warningMemberIds.has(card.member.id)}
              pendingTargetIds={pendingTargetIds}
              warningMemberIds={warningMemberIds}
              avatarUrls={avatarUrls}
              eldestSonIds={eldestSonIds}
              directGrandsonIds={directGrandsonIds}
              soVo={soVo}
              soMe={soMe}
              loaiConTitle={loaiConTitle}
              selectedMemberId={selectedMemberId}
              highlightedMemberId={highlightedMemberId}
              editableMode={editableMode}
              connectingSource={connectingSource}
              isDragHoverTarget={dragHoverTargetId === card.member.id}
              onDragHoverTarget={setDragHoverTargetId}
              onToggleCollapse={toggleNodeCollapse}
              onFocusSubtree={onSetFocusedRootId}
              onClickCard={(member) => {
                // (Cú click sau khi kéo cây đã bị nuốt ở onClickCapture của khung.)
                if (Date.now() < suppressClickUntilRef.current) return;
                const lastTap = lastTapRef.current;
                if (lastTap && Date.now() - lastTap.t < 350 && !editableMode) {
                  if (pendingSelectRef.current) clearTimeout(pendingSelectRef.current);
                  pendingSelectRef.current = setTimeout(() => onSelectMember(member), 300);
                  return;
                }
                if (
                  editableMode &&
                  connectingSource &&
                  member.vai_tro === 'xuat_dinh' &&
                  connectingSource.id !== member.id &&
                  onCompleteConnectToTarget
                ) {
                  onCompleteConnectToTarget(member);
                  return;
                }
                onSelectMember(member);
              }}
              onStartConnect={onStartConnect}
              onCompleteConnectToTarget={onCompleteConnectToTarget}
              onCutMemberLink={onCutMemberLink}
              onMoveSiblingOrder={onMoveSiblingOrder}
              onQuickFixDoi={onQuickFixDoi}
            />
          ))}
        </div>
      </div>
    </div>
  );
};

/**
 * Lớp dây nối. Tách riêng + memo để khi kéo / thu phóng (chỉ đổi transform)
 * React không phải dựng và so lại toàn bộ dây nối của cây lớn ở mỗi khung hình.
 */
const ConnectorLayer = React.memo(function ConnectorLayer({
  connectors,
  width,
  height,
}: {
  connectors: OrthogonalConnector[];
  width: number;
  height: number;
}) {
  return (
    <svg
      width={width}
      height={height}
      className="absolute inset-0 pointer-events-none overflow-visible"
    >
      {connectors.map((line) => {
        if (line.isMismatch) {
          return (
            <line
              key={line.id}
              x1={line.x1}
              y1={line.y1}
              x2={line.x2}
              y2={line.y2}
              stroke="#ea580c"
              strokeWidth={2.6}
              strokeDasharray="6 4"
            />
          );
        }
        if (line.kind === 'spouse') {
          return (
            <line
              key={line.id}
              x1={line.x1}
              y1={line.y1}
              x2={line.x2}
              y2={line.y2}
              stroke="#44403c"
              strokeWidth={2.2}
              strokeDasharray="3 2"
            />
          );
        }
        return (
          <line
            key={line.id}
            x1={line.x1}
            y1={line.y1}
            x2={line.x2}
            y2={line.y2}
            stroke="#991b1b"
            strokeOpacity={0.72}
            strokeWidth={2}
            strokeLinecap="square"
          />
        );
      })}
    </svg>
  );
});

/**
 * Badge nhỏ trạng thái xác nhận cả họ (mục 4) trên ô cây — bổ sung, KHÔNG
 * đổi ký hiệu đã chốt (M/hoa đỏ/hoa xanh/sao/? giữ nguyên). 'chua' không hiện.
 */
/**
 * Dòng nhỏ dưới tên trên thẻ: năm sinh – mất, rồi tên khác (chữ nghiêng).
 * Dài quá thì cắt "…"; rê chuột (hoặc mở ngăn chi tiết) để xem đủ.
 */
function LifeAndAltName({ member }: { member: Member }) {
  const life = member.nam_sinh || member.ngay_mat ? lifeTextYearsOnly(member, true) : '';
  const alt = (member.ten_khac ?? '').trim();
  if (!life && !alt) return null;
  return (
    <span className="cat-ngang" title={[life, alt].filter(Boolean).join(' · ')}>
      {life}
      {life && alt ? ' · ' : ''}
      {alt && <i>{alt}</i>}
    </span>
  );
}

function XacNhanBadge({ member }: { member: Member }) {
  // Lệnh 016: chỉ tích xanh cạnh tên khi đã xác nhận; trạng thái cũ
  // cho_duyet/tranh_chap không hiện nữa (xếp vào chưa xác nhận).
  if (member.xac_nhan !== 'da_xac_nhan') return null;
  return (
    <span
      className="inline-flex items-center justify-center w-3.5 h-3.5 rounded-full text-[9px] font-extrabold leading-none shrink-0 bg-emerald-600 text-white"
      title={`Đã xác nhận — ${confirmerLabel(member)}${member.xac_nhan_luc ? ` lúc ${new Date(member.xac_nhan_luc).toLocaleString('vi-VN')}` : ''}`}
      data-xac-nhan-canh-ten="true"
      aria-hidden="true"
    >
      ✓
    </span>
  );
}

/**
 * Phần trình đọc màn hình đọc thêm ở cuối mỗi dòng người trong ô cây: đời,
 * đã mất, ngày giỗ, đã xác nhận. Pill "Giỗ", huy hiệu M/✿/★/? và dấu ✓ nhìn
 * thấy thì ẩn khỏi trình đọc (aria-hidden) để không đọc lặp hay đọc ký hiệu khó
 * hiểu. Tên nút lấy từ chữ hiện trên dòng chứ không dùng aria-label, nên luôn
 * chứa đúng chữ nhìn thấy (WCAG 2.5.3 — nói "bấm Nguyễn Văn A" là trúng).
 */
function PersonRowSrInfo({ p, extra }: { p: Member; extra?: string }) {
  const parts = [`Đời ${p.doi}`];
  if (p.trang_thai === 'da_mat') parts.push('đã mất');
  if (p.ngay_gio_am) parts.push(`giỗ ${p.ngay_gio_am} âm lịch`);
  if (p.xac_nhan === 'da_xac_nhan') parts.push('đã xác nhận');
  if (extra) parts.push(extra);
  return <span className="sr-only">, {parts.join(', ')}</span>;
}

interface OrgMemberCardProps {
  card: PositionedCard;
  isSelected: boolean;
  isHighlighted: boolean;
  isDimmed: boolean;
  hasPending: boolean;
  hasWarning: boolean;
  pendingTargetIds: Set<string>;
  warningMemberIds: Set<string>;
  /** Bản Nâng cấp: member_id → URL ảnh đại diện. */
  avatarUrls?: Map<string, string>;
  /** Ký hiệu gia phả: tập ID con trưởng + đích tôn (tính 1 lần ở component cha). */
  eldestSonIds: Set<string>;
  directGrandsonIds: Set<string>;
  /** Ông nhiều vợ (utils/nhieuVo.ts): id bà → số; id người con → số của mẹ. */
  soVo: Map<string, number>;
  soMe: Map<string, number>;
  /** Câu giải thích con nuôi / thừa tự / con riêng ('' = con đẻ). */
  loaiConTitle: (m: Member) => string;
  selectedMemberId: string | null;
  highlightedMemberId: string | null;
  editableMode: boolean;
  connectingSource: Member | null;
  isDragHoverTarget: boolean;
  onDragHoverTarget: (id: string | null) => void;
  onToggleCollapse: (id: string, e: React.MouseEvent) => void;
  onFocusSubtree: (id: string) => void;
  onClickCard: (member: Member) => void;
  onStartConnect?: (member: Member) => void;
  onCompleteConnectToTarget?: (target: Member) => void;
  onCutMemberLink?: (member: Member) => void;
  onMoveSiblingOrder?: (member: Member, dir: 'left' | 'right') => void;
  onQuickFixDoi?: (member: Member) => void;
}

const OrgMemberCard: React.FC<OrgMemberCardProps> = React.memo(
  ({
    card,
    isSelected,
    isHighlighted,
    isDimmed,
    hasPending,
    hasWarning,
    pendingTargetIds,
    warningMemberIds,
    avatarUrls,
    eldestSonIds,
    directGrandsonIds,
    soVo,
    soMe,
    loaiConTitle,
    selectedMemberId,
    highlightedMemberId,
    editableMode,
    connectingSource,
    isDragHoverTarget,
    onDragHoverTarget,
    onToggleCollapse,
    onFocusSubtree,
    onClickCard,
    onStartConnect,
    onCompleteConnectToTarget,
    onCutMemberLink,
    onMoveSiblingOrder,
    onQuickFixDoi,
  }) => {
    const { member } = card;

    // Strict Role Color Scheme per ANTIGRAVITY_SPEC.md:
    // - Đỏ (xuat_dinh): Đàn ông suất đinh trong họ
    // - Đen (vo_dau): Vợ / Con dâu
    // - Xanh (con_gai): Con gái trong họ
    const roleTheme =
      member.vai_tro === 'xuat_dinh'
        ? {
            border: 'border-red-700',
            bg: 'bg-gradient-to-b from-red-50 to-white',
            topBar: 'bg-red-800 text-red-50',
            nameText: 'text-red-950',
            roleTag: 'Suất đinh',
          }
        : member.vai_tro === 'vo_dau'
          ? {
              border: 'border-stone-800',
              bg: 'bg-gradient-to-b from-stone-100 to-white',
              topBar: 'bg-stone-800 text-stone-50',
              nameText: 'text-stone-900',
              roleTag: member.thu_tu > 1 ? `Vợ ${member.thu_tu}` : 'Vợ/Dâu',
            }
          : {
              border: 'border-sky-700',
              bg: 'bg-gradient-to-b from-sky-50 to-white',
              topBar: 'bg-sky-700 text-sky-50',
              nameText: 'text-sky-950',
              roleTag: 'Con gái',
            };

    const canReceiveConnection =
      editableMode &&
      Boolean(connectingSource) &&
      member.vai_tro === 'xuat_dinh' &&
      connectingSource?.id !== member.id;

    // Dòng dưới tên = năm sinh – năm mất (chỉ năm, chuẩn anh chốt 11/12: ai có
    // ngày tháng năm mất thì dưới tên chỉ cần năm sinh - năm mất, ngày giỗ hiện
    // badge bên phải). Ngày/tháng đầy đủ xem trong bảng chi tiết.

    // Tên 1 dòng, chữ tự thu nhỏ vừa khung (chuẩn anh chốt 11/12: TÊN KHÔNG
    // XUỐNG DÒNG). Bề rộng tên = ô trừ đệm, ảnh đại diện và cột phải
    // (pill giỗ / huy hiệu, lấy hàng rộng hơn).
    const primarySymbols = getPersonSymbols(member, eldestSonIds, directGrandsonIds);
    const iconCount =
      (primarySymbols.isDeceased ? 1 : 0) +
      (primarySymbols.flower ? 1 : 0) +
      (primarySymbols.isEldestSon ? 1 : 0) +
      (primarySymbols.needsVerification ? 1 : 0);
    const rightColW = Math.max(
      member.trang_thai === 'da_mat' && member.ngay_gio_am ? 54 : 0,
      iconCount * 17,
    );
    const nameAvailPx =
      CARD_WIDTH - 24 - (avatarUrls?.get(member.id) ? AVATAR_PRIMARY_PX + 6 : 0) - (rightColW ? rightColW + 4 : 0);
    const nameFontSize = fitNameFontSize(member.ho_ten, nameAvailPx, 12);

    const ocrFlag = noteNeedsReview(member);

    // Mỗi dòng người trong ô (chồng, vợ, con gái gộp ô) là một nút: Tab tới
    // được, Enter/Space mở chi tiết. Tên nút lấy từ chữ trên dòng cộng phần
    // PersonRowSrInfo ở cuối dòng (đời, đã mất, giỗ) — không dùng aria-label.
    const personRowA11y = (p: Member) =>
      editableMode
        ? {}
        : {
            role: 'button' as const,
            tabIndex: 0,
            onKeyDown: (e: React.KeyboardEvent) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                e.stopPropagation();
                onClickCard(p);
              }
            },
          };

    return (
      <div
        style={{
          left: card.x,
          top: card.y,
          width: CARD_WIDTH,
          // Cụ Tổ card is laid out at 2x (visual) size but drawn at 1x and scaled
          // with CSS, so all inner text/paddings stay proportional and crisp.
          height: card.isFounder ? card.height / ROOT_SCALE : card.height,
          transform: card.isFounder ? `scale(${ROOT_SCALE})` : undefined,
          transformOrigin: 'top left',
        }}
        onMouseEnter={(e) => {
          const el = e.currentTarget;
          const vp = el.closest('.tree-viewport')?.getBoundingClientRect();
          if (!vp) return;
          const r = el.getBoundingClientRect();
          const ox = r.left < vp.left + vp.width * 0.15 ? 'left' : r.right > vp.right - vp.width * 0.15 ? 'right' : 'center';
          const oy = r.top < vp.top + vp.height * 0.15 ? 'top' : r.bottom > vp.bottom - vp.height * 0.15 ? 'bottom' : 'center';
          el.style.setProperty('--hz-origin', `${ox} ${oy}`);
        }}
        onClick={() => onClickCard(member)}
        onDragOver={(e) => {
          if (editableMode && member.vai_tro === 'xuat_dinh') {
            e.preventDefault();
            onDragHoverTarget(member.id);
          }
        }}
        onDragLeave={() => {
          if (isDragHoverTarget) onDragHoverTarget(null);
        }}
        onDrop={(e) => {
          if (editableMode && member.vai_tro === 'xuat_dinh') {
            e.preventDefault();
            onDragHoverTarget(null);
            onCompleteConnectToTarget?.(member);
          }
        }}
        className={`org-card group absolute rounded-xl border-2 shadow-sm flex flex-col justify-between cursor-pointer ${!editableMode && !connectingSource && !card.isFounder ? 'org-card-zoom' : ''} ${
          roleTheme.border
        } ${roleTheme.bg} ${isDimmed ? 'opacity-25' : 'opacity-100'} ${
          isSelected
            ? 'ring-4 ring-amber-400 shadow-lg z-10'
            : isHighlighted
              ? 'ring-4 ring-amber-500 animate-pulse shadow-xl z-10'
              : 'hover:shadow-md'
        } ${
          canReceiveConnection || isDragHoverTarget
            ? 'ring-4 ring-emerald-500 scale-[1.03] z-20'
            : ''
        }`}
      >
        {/* Cụ Tổ: dải cuộn tiêu đề dòng tộc ở trên cùng của thẻ
            (giống băng rôn trang trí ở đầu cây — chỉ thẻ Đời 1). */}
        {card.isFounder && (
          <div
            className="relative overflow-hidden rounded-t-[10px] shrink-0"
            style={{ height: ROOT_DRAGON_H }}
          >
            <img
              src="/images/ui-title-banner.png"
              alt={SITE_TITLE_SENTENCE}
              className="w-full h-full object-contain bg-[#f7ead0]"
              draggable={false}
            />
          </div>
        )}

        {/* Card Header Bar */}
        <div
          className={`flex items-center justify-between px-2 py-1 ${card.isFounder ? '' : 'rounded-t-[10px]'} text-[10px] font-semibold ${roleTheme.topBar}`}
        >
          <span className="flex items-center gap-1 min-w-0">
            <span className="cat-ngang">
              Đời {member.doi} •{' '}
              {card.isFounder
                ? 'CỤ TỔ'
                : member.vai_tro === 'vo_dau'
                  ? roleTheme.roleTag
                  : card.mergedDaughters?.length
                    ? `Thứ ${member.thu_tu}–${card.mergedDaughters[card.mergedDaughters.length - 1].thu_tu}`
                    : `Thứ ${member.thu_tu}`}
            </span>
            {/* Bố nhiều vợ: con của bà nào (số khớp số trước tên bà ở thẻ bố). */}
            {soMe.has(member.id) && (
              <span className="inline-flex items-center gap-0.5 shrink-0 whitespace-nowrap">
                <SoTron so={soMe.get(member.id)!} title={`Con ${tenBa(soMe.get(member.id)!)}`} tone="onDark" />
                con {tenBa(soMe.get(member.id)!)}
              </span>
            )}
            {!card.isFounder && <LoaiConChip member={member} title={loaiConTitle(member)} tone="onDark" />}
          </span>
          <div className="flex items-center gap-1 shrink-0">
            {/* Ngày giỗ KHÔNG hiện trên thanh tiêu đề nữa — chuẩn hóa như dòng vợ
                (anh dặn 11/12): pill "Giỗ X" ở bên phải dòng tên, cùng một kiểu
                cho chồng, con gái và vợ. */}
            {hasPending && (
              <span
                className="w-2 h-2 rounded-full bg-amber-300 inline-block"
                title="Đang có đề xuất chờ duyệt"
              />
            )}
            {(hasWarning || ocrFlag || card.hasMismatchWithParent) && (
              <span
                className="text-amber-300 font-bold"
                title="Cần kiểm tra"
              >
                ⚠
              </span>
            )}
          </div>
        </div>

        {/* Family rows: husband (red) on top, wives (black) below in thu_tu order.
            Compact name-only rows when the card is crowded in edit mode (3-wife family). */}
        <div className="px-2 py-1 flex-1 flex flex-col justify-center min-h-0">
          {/* Husband / primary row. Không đánh dấu data-no-pan: đặt tay lên tên
              vẫn kéo được cây; chạm (không kéo quá ngưỡng) mới mở thẻ. */}
          <div
            data-member-row={member.id}
            {...personRowA11y(member)}
            onClick={(e) => {
              e.stopPropagation();
              onClickCard(member);
            }}
            className={`rounded px-1 py-0.5 cursor-pointer ${
              selectedMemberId === member.id ? 'bg-amber-100/80' : ''
            } ${highlightedMemberId === member.id ? 'bg-amber-200/70' : ''}`}
          >
            <div className="flex items-center gap-1.5">
              {/* Ảnh đại diện tròn (bản Nâng cấp); không có ảnh thì khối tên
                  giữ trọn chiều rộng như cũ. */}
              {avatarUrls?.get(member.id) && (
                <img
                  src={avatarUrls.get(member.id)}
                  alt=""
                  draggable={false}
                  loading="lazy"
                  className="rounded-full object-cover shrink-0 border border-stone-300"
                  style={{ width: AVATAR_PRIMARY_PX, height: AVATAR_PRIMARY_PX }}
                />
              )}
              <div className="flex-1 min-w-0 flex items-start gap-1">
                <div className="flex-1 min-w-0">
                  {/* Tên chồng. Không còn chip "Đã mất" — người đã mất có huy
                      hiệu M (anh dặn 11/12 13:45). */}
                  <div
                    className={`font-display font-bold leading-[1.45] whitespace-nowrap pt-px overflow-x-clip text-ellipsis ${roleTheme.nameText}`}
                    style={{ fontSize: nameFontSize }}
                    title={member.ten_khac ? `${member.ho_ten} (${member.ten_khac})` : member.ho_ten}
                  >
                    {member.ho_ten} <XacNhanBadge member={member} />
                  </div>
                  {/* Dòng năm sinh/mất chỉ hiện khi có năm để hiện — người không có năm nào
                      thì huy hiệu M bên phải đã nói trạng thái rồi. */}
                  {!(editableMode && card.wives.length >= 3) &&
                    (member.nam_sinh || member.ngay_mat || member.ten_khac?.trim()) && (
                      <div className="flex items-center justify-between gap-1 text-[10px] text-stone-600">
                        <LifeAndAltName member={member} />
                        {(member.hoc_vi || member.hoc_ham) && (
                          <span className="px-1 py-0.2 bg-amber-100 text-amber-900 border border-amber-300 rounded text-[9px] font-semibold cat-ngang max-w-[70px]">
                            {member.hoc_ham || member.hoc_vi}
                          </span>
                        )}
                      </div>
                    )}
                </div>
                {/* Chuẩn hiển thị chung cả app (anh chốt 11/12, lấy dòng vợ
                    một dòng vợ làm chuẩn): cột phải xếp dọc — pill ngày giỗ
                    bên trên, huy hiệu ký hiệu (M / hoa / sao / ?) bên dưới. */}
                <div className="flex flex-col items-end gap-0.5 shrink-0" aria-hidden="true">
                  {member.trang_thai === 'da_mat' && member.ngay_gio_am && (
                    <span
                      className="px-1 rounded bg-black/20 text-[9px] text-stone-700"
                      title={`Đã mất • Giỗ ÂL: ${member.ngay_gio_am}`}
                    >
                      Giỗ {member.ngay_gio_am}
                    </span>
                  )}
                  <SymbolBadges symbols={primarySymbols} />
                </div>
              </div>
            </div>
            <PersonRowSrInfo p={member} />
          </div>

          {/* Con gái thứ hai gộp chung ô (Vr3): dòng xanh bấm mở chi tiết riêng */}
          {(card.mergedDaughters ?? []).map((d) => (

              <div
                key={d.id}
                data-member-row={d.id}
                {...personRowA11y(d)}
                onClick={(e) => { e.stopPropagation(); onClickCard(d); }}
                className={`border-t border-sky-300/70 rounded px-1 py-0.5 cursor-pointer flex items-center gap-1.5 overflow-hidden ${
                  selectedMemberId === d.id ? 'bg-amber-100/80' : ''
                } ${highlightedMemberId === d.id ? 'bg-amber-200/70' : ''}`}
              >
                {avatarUrls?.get(d.id) && (
                  <img src={avatarUrls.get(d.id)} alt="" draggable={false} loading="lazy"
                    className="rounded-full object-cover shrink-0 border border-stone-300"
                    style={{ width: AVATAR_WIFE_PX, height: AVATAR_WIFE_PX }} />
                )}
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-1">
                    <div className="font-display font-bold leading-[1.45] whitespace-nowrap pt-px overflow-x-clip text-ellipsis text-sky-950 flex-1 min-w-0"
                      style={{ fontSize: fitNameFontSize(d.ho_ten, CARD_WIDTH - 24 - (avatarUrls?.get(d.id) ? AVATAR_WIFE_PX + 6 : 0) - (d.trang_thai === 'da_mat' && d.ngay_gio_am ? 58 : 0), 11) }}
                      title={d.ho_ten}>{d.ho_ten}</div>
                    {d.trang_thai === 'da_mat' && d.ngay_gio_am && (
                      <span className="px-1 rounded bg-black/20 text-[9px] text-stone-700 shrink-0" title={`Đã mất • Giỗ ÂL: ${d.ngay_gio_am}`} aria-hidden="true">Giỗ {d.ngay_gio_am}</span>
                    )}
                    <XacNhanBadge member={d} />
                    {pendingTargetIds.has(d.id) && <span className="w-2 h-2 rounded-full bg-amber-400 inline-block shrink-0" title="Đang có đề xuất chờ duyệt" />}
                  </div>
                  <div className="flex items-center justify-between gap-1 text-[10px] text-stone-600">
                    <LifeAndAltName member={d} />
                    <span className="flex items-center gap-1 shrink-0 ml-auto">
                      <LoaiConChip member={d} title={loaiConTitle(d)} />
                      {/* Nhãn chữ ("Con nuôi") để trình đọc đọc; huy hiệu ký hiệu thì ẩn. */}
                      <span className="inline-flex shrink-0" aria-hidden="true">
                        <SymbolBadges symbols={getPersonSymbols(d, eldestSonIds, directGrandsonIds)} />
                      </span>
                    </span>
                  </div>
                </div>
                <PersonRowSrInfo p={d} />
              </div>
          ))}

          {/* Wife rows (black text, in thu_tu order) */}
          {card.wives.map((wife) => {
            const wifeSelected = selectedMemberId === wife.id;
            const wifeHighlighted = highlightedMemberId === wife.id;
            const wifePending = pendingTargetIds.has(wife.id);
            const wifeWarning =
              warningMemberIds.has(wife.id) || noteNeedsReview(wife);
            const compactWife = editableMode && card.wives.length >= 3;
            const wifeSo = soVo.get(wife.id);
            return (
              <div
                key={wife.id}
                data-member-row={wife.id}
                {...personRowA11y(wife)}
                onClick={(e) => {
                  e.stopPropagation();
                  onClickCard(wife);
                }}
                style={{
                  height: wifeRowHeight(wife, compactWife, Boolean(avatarUrls?.get(wife.id))),
                }}
                className={`border-t border-stone-300/70 rounded px-1 py-0.5 cursor-pointer flex items-center gap-1.5 overflow-hidden ${
                  wifeSelected ? 'bg-amber-100/80' : ''
                } ${wifeHighlighted ? 'bg-amber-200/70' : ''}`}
              >
                {/* Ảnh đại diện vợ (bản Nâng cấp); có ảnh thì tên được xuống
                    2 dòng và dòng cao thêm (wifeRowHeight) để không bị cắt. */}
                {avatarUrls?.get(wife.id) && (
                  <img
                    src={avatarUrls.get(wife.id)}
                    alt=""
                    draggable={false}
                    loading="lazy"
                    className="rounded-full object-cover shrink-0 border border-stone-300"
                    style={{ width: AVATAR_WIFE_PX, height: AVATAR_WIFE_PX }}
                  />
                )}
                <div className="flex-1 min-w-0">
                <div className="flex items-center gap-1">
                  {/* Ông nhiều vợ: số thứ tự vợ trước tên (con mang cùng số). */}
                  {wifeSo !== undefined && (
                    <SoTron so={wifeSo} title={`Vợ thứ ${wifeSo} (${tenBa(wifeSo)})`} />
                  )}
                  <div
                    className="font-display font-bold leading-[1.45] whitespace-nowrap pt-px overflow-x-clip text-ellipsis text-stone-900 flex-1 min-w-0"
                    style={{
                      fontSize: fitNameFontSize(
                        wife.ho_ten,
                        CARD_WIDTH -
                          24 -
                          (wifeSo !== undefined ? 20 : 0) -
                          (avatarUrls?.get(wife.id) ? AVATAR_WIFE_PX + 6 : 0) -
                          (wife.trang_thai === 'da_mat' && wife.ngay_gio_am ? 58 : 0),
                        11,
                      ),
                    }}
                    title={wife.ho_ten}
                  >
                    {wife.ho_ten}
                  </div>
                  {/* Tên vợ được ưu tiên hiện đủ: không còn nhãn "Vợ N" (anh dặn
                      11/12 13:45: bỏ Vợ 1/2/3). Badge giỗ vẫn ở dòng tên khi có
                      ngày giỗ. Huy hiệu ký hiệu (hoa/M/?) xuống dòng dưới — để
                      dòng tên vợ có trọn chiều rộng, không bị cắt "…". */}
                  {compactWife && (
                    <span className="inline-flex shrink-0" aria-hidden="true">
                      <SymbolBadges
                        symbols={getPersonSymbols(wife, eldestSonIds, directGrandsonIds)}
                      />
                    </span>
                  )}
                  {wife.trang_thai === 'da_mat' && wife.ngay_gio_am && (
                    <span
                      className="px-1 rounded bg-black/20 text-[9px] text-stone-700 shrink-0"
                      title={`Đã mất • Giỗ ÂL: ${wife.ngay_gio_am}`}
                      aria-hidden="true"
                    >
                      Giỗ {wife.ngay_gio_am}
                    </span>
                  )}
                  <XacNhanBadge member={wife} />
                  {wifePending && (
                    <span
                      className="w-2 h-2 rounded-full bg-amber-400 inline-block shrink-0"
                      title="Đang có đề xuất chờ duyệt"
                    />
                  )}
                  {wifeWarning && (
                    <span
                      className="text-amber-500 font-bold text-[10px] shrink-0"
                      title="Cần kiểm tra"
                      aria-hidden="true"
                    >
                      ⚠
                    </span>
                  )}
                  {editableMode && (
                    <>
                      {wife.id_chong && onCutMemberLink && (
                        <button
                          type="button"
                          data-no-pan="true"
                          onClick={(e) => {
                            e.stopPropagation();
                            onCutMemberLink(wife);
                          }}
                          className="p-0.5 rounded bg-rose-100 hover:bg-rose-200 text-rose-800 shrink-0 cursor-pointer"
                          title="Ngắt liên kết chồng hiện tại"
                        >
                          <Scissors className="w-2.5 h-2.5" />
                        </button>
                      )}
                      {onStartConnect && (
                        <button
                          type="button"
                          data-no-pan="true"
                          draggable
                          onDragStart={(e) => {
                            e.dataTransfer.setData('text/plain', wife.id);
                            onStartConnect(wife);
                          }}
                          onClick={(e) => {
                            e.stopPropagation();
                            onStartConnect(wife);
                          }}
                          className={`px-1 py-0.5 rounded font-semibold flex items-center gap-0.5 shrink-0 cursor-pointer ${
                            connectingSource?.id === wife.id
                              ? 'bg-amber-500 text-white'
                              : 'bg-emerald-100 hover:bg-emerald-200 text-emerald-900'
                          }`}
                          title="Kéo thả (máy tính) hoặc chạm (điện thoại) để nối vào thẻ chồng màu đỏ"
                        >
                          <Link2 className="w-2.5 h-2.5" />
                          <span className="text-[9px]">Nối</span>
                        </button>
                      )}
                    </>
                  )}
                </div>
                {/* Dòng dưới: năm sinh/mất (chỉ năm) bên trái, huy hiệu ký hiệu
                    bên phải. Không còn nhãn "Vợ N" (anh dặn 11/12 13:45) và
                    không còn chữ "Đã mất" — người đã mất có huy hiệu M.
                    Vợ không có năm nào thì chỉ hiện huy hiệu. Huy hiệu để dòng
                    dưới để dòng tên vợ hiện đủ, không bị cắt "…" (chuẩn 09:43). */}
                {!compactWife && (
                  <div className="flex items-center justify-between gap-1 text-[10px] text-stone-600">
                    <LifeAndAltName member={wife} />
                    <span className="flex items-center gap-1 shrink-0 ml-auto">
                      <LoaiVoChip member={wife} />
                      {/* Nhãn chữ ("Vợ kế") để trình đọc đọc; huy hiệu ký hiệu thì ẩn. */}
                      <span className="inline-flex shrink-0" aria-hidden="true">
                        <SymbolBadges
                          symbols={getPersonSymbols(wife, eldestSonIds, directGrandsonIds)}
                        />
                      </span>
                    </span>
                  </div>
                )}
                </div>
                <PersonRowSrInfo p={wife} extra={wifeWarning ? 'cần kiểm tra' : undefined} />
              </div>
            );
          })}
        </div>

        {/* Hover Quick Subtree Focus Button (Normal Mode) */}
        {!editableMode && card.childrenCount > 0 && (
          <button
            type="button"
            data-no-pan="true"
            onClick={(e) => {
              e.stopPropagation();
              onFocusSubtree(member.id);
            }}
            className="opacity-0 pointer-events-none group-hover:opacity-100 group-hover:pointer-events-auto focus-visible:opacity-100 focus-visible:pointer-events-auto transition-opacity absolute -top-2.5 -right-2 bg-amber-600 hover:bg-amber-700 text-white rounded-full p-1 shadow border border-white cursor-pointer before:absolute before:-inset-2 before:content-['']"
            title="Xem riêng từ nhánh này"
            aria-label={`Xem riêng nhánh ${member.ho_ten}`}
          >
            <GitBranch className="w-3 h-3" />
          </button>
        )}

        {/* Admin Interactive Branch-Edit Controls right on card */}
        {editableMode && (
          <div
            data-no-pan="true"
            onClick={(e) => e.stopPropagation()}
            className="flex items-center justify-between gap-0.5 px-1.5 pb-1 text-[10px]"
          >
            <div className="flex items-center gap-0.5">
              {(member.id_bo || member.id_chong) && (
                <button
                  type="button"
                  onClick={() => onCutMemberLink?.(member)}
                  className="px-1.5 py-0.5 rounded bg-rose-100 hover:bg-rose-200 text-rose-800 font-semibold flex items-center gap-0.5 cursor-pointer"
                  title="Ngắt liên kết bố/chồng hiện tại"
                >
                  <Scissors className="w-2.5 h-2.5" />
                </button>
              )}
              {member.doi > 1 || member.vai_tro === 'vo_dau' ? (
                <button
                  type="button"
                  draggable
                  onDragStart={(e) => {
                    e.dataTransfer.setData('text/plain', member.id);
                    onStartConnect?.(member);
                  }}
                  onClick={() => onStartConnect?.(member)}
                  className={`px-1.5 py-0.5 rounded font-semibold flex items-center gap-0.5 cursor-pointer ${
                    connectingSource?.id === member.id
                      ? 'bg-amber-500 text-white'
                      : 'bg-emerald-100 hover:bg-emerald-200 text-emerald-900'
                  }`}
                  title="Kéo thả (máy tính) hoặc chạm (điện thoại) để nối vào thẻ suất đinh màu đỏ"
                >
                  <Link2 className="w-2.5 h-2.5" />
                  <span>Nối</span>
                </button>
              ) : null}
              {card.hasMismatchWithParent && onQuickFixDoi && (
                <button
                  type="button"
                  onClick={() => onQuickFixDoi(member)}
                  className="px-1 py-0.5 rounded bg-orange-500 hover:bg-orange-600 text-white font-bold cursor-pointer"
                  title="Khớp Đời ngay"
                >
                  Khớp Đời
                </button>
              )}
            </div>
            {member.vai_tro !== 'vo_dau' && member.id_bo && (
              <div className="flex items-center gap-0.5">
                <button
                  type="button"
                  onClick={() => onMoveSiblingOrder?.(member, 'left')}
                  className="p-0.5 rounded bg-stone-200 hover:bg-stone-300 text-stone-800 cursor-pointer"
                  title="Đẩy sang trái (tăng thứ bậc anh/chị)"
                >
                  <ArrowLeft className="w-2.5 h-2.5" />
                </button>
                <button
                  type="button"
                  onClick={() => onMoveSiblingOrder?.(member, 'right')}
                  className="p-0.5 rounded bg-stone-200 hover:bg-stone-300 text-stone-800 cursor-pointer"
                  title="Đẩy sang phải (giảm thứ bậc em)"
                >
                  <ArrowRight className="w-2.5 h-2.5" />
                </button>
              </div>
            )}
          </div>
        )}

        {/* Expand / Collapse Descendants Pill at Bottom of Father Card */}
        {card.childrenCount > 0 && (
          <button
            type="button"
            data-no-pan="true"
            onClick={(e) => onToggleCollapse(member.id, e)}
            // before:… nới vùng chạm ra ~50×36px (xuống dưới và sang hai bên, chỉ
            // lấn lên ô 4px) mà không đổi hình nút — nút 30×19px quá nhỏ cho ngón tay.
            className={`absolute left-1/2 -translate-x-1/2 -bottom-3.5 z-10 px-2 py-0.5 rounded-full text-[10px] font-bold shadow border transition cursor-pointer whitespace-nowrap before:absolute before:-inset-x-2.5 before:-top-1 before:-bottom-3 before:content-[''] ${
              card.isCollapsed
                ? 'bg-red-700 hover:bg-red-800 text-white border-amber-200'
                : 'bg-white hover:bg-stone-100 text-red-900 border-red-300'
            }`}
            title={
              card.isCollapsed
                ? `Mở nhánh này (${card.descendantCount} con cháu, kể cả dâu)`
                : `Thu gọn nhánh này (${card.childrenCount} con)`
            }
            // Tên đọc bắt đầu bằng đúng chữ trên nút (người điều khiển bằng giọng nói đọc theo chữ thấy).
            aria-label={
              card.isCollapsed
                ? `Mở ${card.descendantCount} người, nhánh ${member.ho_ten} (con cháu, kể cả dâu)`
                : `Thu nhánh ${member.ho_ten} (${card.childrenCount} con)`
            }
            aria-expanded={!card.isCollapsed}
          >
            {/* Chữ thay cho "+29" / "−2": người lớn tuổi đọc là hiểu, không cần đoán dấu. */}
            {card.isCollapsed ? `Mở ${card.descendantCount} người` : 'Thu nhánh'}
          </button>
        )}
      </div>
    );
  }
);
