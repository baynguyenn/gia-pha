import { Member } from '../types/genealogy';
import { buildPosterTree, layoutPoster, measurePoster, POSTER_MM, type PosterLayoutOptions, type PosterMeasure } from './posterLayout';
import { POSTER_FONTS, type PosterFontKey } from './posterFonts';
import { drawPoster } from './posterDraw';
import { SITE_TITLE, SITE_TITLE_SENTENCE } from '../siteTitle';
import { layoutRowPoster, measureRowPoster, type RowLayoutOptions, type RowMeasure } from './posterRowLayout';
import { drawRowPoster } from './posterRowDraw';
import { isLietSy } from './danhHieu';
import { matchesQuery } from './search';
import {
  AVATAR_PRIMARY_PX,
  AVATAR_WIFE_PX,
  buildOrgTreeLayout,
  CARD_BOTTOM_PAD_H,
  CARD_HEADER_H,
  CARD_WIDTH,
  LIFE_LINE_H,
  NAME_LINE_H,
  PositionedCard,
  ROOT_DRAGON_H,
  ROOT_SCALE,
  ROW_PAD_H,
  wifeRowHeight,
} from './treeLayout';
import {
  computeEldestSonIds,
  getPersonSymbols,
  lifeTextYearsOnly,
  PersonSymbols,
  SYMBOL_LEGEND,
  isStandaloneDaughterInLaw,
  normalizeHoTen,
} from './genealogyRules';
import { soNhieuVo } from './nhieuVo';
import { chuanLoaiCon, LOAI_CON_INFO } from './loaiCon';

// ---------------------------------------------------------------------------
// In ấn gia phả (nhóm B, chốt 11/12/2026; anh dặn 11/12 13:51: bản in phải
// xuất ra định dạng ẢNH như ảnh mẫu — render cây thành ảnh PNG độ phân giải
// cao theo đúng bố cục/màu phả đồ truyền thống, tải về in khổ lớn).
//
// Cách làm: dùng đúng bộ máy bố cục của cây trên web (buildOrgTreeLayout) rồi
// vẽ lại toàn bộ cây lên canvas 2D (nền giấy cổ, thẻ chồng đỏ / vợ đen /
// con gái xanh, dây nối đỏ, huy hiệu M / hoa / sao / ?), kèm tiêu đề + thống
// kê + bảng chú giải ở đầu ảnh và dòng chân trang (ngày in, phạm vi).
// Canvas dùng được font Be Vietnam Pro đã tải sẵn trên trang (document.fonts).
// ---------------------------------------------------------------------------

export type PrintScopeKind = 'recent3' | 'recent5' | 'all' | 'branch' | 'poster' | 'genRange';

export interface PrintScope {
  kind: PrintScopeKind;
  /** ID của tổ nhánh (chỉ dùng khi kind === 'branch'). */
  branchRootId?: string;
  /** In từ đời này… (chỉ dùng khi kind === 'genRange'). */
  tuDoi?: number;
  /** …đến hết đời này; bằng `tuDoi` thì in đúng một đời. */
  denDoi?: number;
}

const FONT = '"Be Vietnam Pro", "Segoe UI", system-ui, sans-serif';

const COLORS = {
  parchment: '#f7ead0',
  ink: '#292524',
  muted: '#57534e',
  gold: '#b45309',
  titleRed: '#7f1d1d',
  connector: '#991b1b',
  spouseLine: '#44403c',
  mismatch: '#ea580c',
  headerText: '#fef2f2',
  headerTextBlue: '#f0f9ff',
  wifeName: '#1c1917',
  divider: '#d6d3d1',
  badge: {
    m: { bg: '#fef3c7', fg: '#92400e', border: '#fcd34d' },
    redFlower: { bg: '#fee2e2', fg: '#b91c1c', border: '#fca5a5' },
    blueFlower: { bg: '#dbeafe', fg: '#0000cc', border: '#93c5fd' },
    star: { bg: '#fee2e2', fg: '#b91c1c', border: '#fca5a5' },
    grandson: { bg: '#fef3c7', fg: '#b91c1c', border: '#fbbf24' },
    question: { bg: '#fef3c7', fg: '#92400e', border: '#fbbf24' },
  },
} as const;

function roleColors(vaiTro: Member['vai_tro']) {
  if (vaiTro === 'con_gai') {
    return {
      border: '#0369a1',
      topBar: '#0369a1',
      topBarText: COLORS.headerTextBlue,
      nameText: '#082f49',
      bgTop: '#f0f9ff',
    };
  }
  if (vaiTro === 'vo_dau') {
    return {
      border: '#292524',
      topBar: '#292524',
      topBarText: '#fafaf9',
      nameText: '#1c1917',
      bgTop: '#f5f5f4',
    };
  }
  return {
    border: '#b91c1c',
    topBar: '#991b1b',
    topBarText: COLORS.headerText,
    nameText: '#450a0a',
    bgTop: '#fef2f2',
  };
}

// --- Phạm vi in -------------------------------------------------------------

export function getScopeLabel(scope: PrintScope, members: Member[]): string {
  const maxDoi = Math.max(...members.map((m) => m.doi));
  if (scope.kind === 'recent3') return `3 đời gần (Đời ${maxDoi - 2}–${maxDoi})`;
  if (scope.kind === 'recent5') return `5 đời gần (Đời ${maxDoi - 4}–${maxDoi})`;
  if (scope.kind === 'all') return `Đủ ${maxDoi} đời (Đời 1–${maxDoi})`;
  if (scope.kind === 'poster') return 'Khổ lớn 120×240 mẫu (đủ đời)';
  if (scope.kind === 'genRange') {
    return scope.tuDoi === scope.denDoi
      ? `Chỉ Đời ${scope.tuDoi ?? ''} (khổ 120×240)`
      : `Đời ${scope.tuDoi ?? ''}–${scope.denDoi ?? ''} (khổ 120×240)`;
  }
  const root = members.find((m) => m.id === scope.branchRootId);
  return root ? `Chi ${normalizeHoTen(root.ho_ten)} (Đời ${root.doi})` : 'Theo chi';
}

/**
 * Người từ đời `tu` đến đời `den`, xếp theo thứ tự trên cây cả họ. Cha của đời
 * trên cùng không có trong bản in, nên bố cục dựa vào thứ tự này để anh em một
 * nhà đứng cạnh nhau (xem `roots` ở buildPosterTree). Vợ đi theo đời của chồng.
 */
function membersInGenRange(members: Member[], tu: number, den: number): Member[] {
  const { roots, childrenOf, byId } = buildPosterTree(members);
  const order = new Map<string, number>();
  const stack = [...roots].reverse();
  while (stack.length > 0) {
    const m = stack.pop()!;
    if (order.has(m.id)) continue;
    order.set(m.id, order.size);
    stack.push(...[...(childrenOf.get(m.id) ?? [])].reverse());
  }
  const rank = (m: Member) => order.get(m.id) ?? order.size;
  return members
    .filter((m) => {
      const husband = m.vai_tro === 'vo_dau' && m.id_chong ? byId.get(m.id_chong) : undefined;
      const doi = (husband ?? m).doi;
      return doi >= tu && doi <= den;
    })
    .sort((a, b) => rank(a) - rank(b));
}

export function filterMembersForScope(members: Member[], scope: PrintScope): Member[] {
  if (scope.kind === 'all' || scope.kind === 'poster') return members;
  const maxDoi = Math.max(...members.map((m) => m.doi));
  if (scope.kind === 'recent3') return members.filter((m) => m.doi >= maxDoi - 2);
  if (scope.kind === 'recent5') return members.filter((m) => m.doi >= maxDoi - 4);
  if (scope.kind === 'genRange') {
    if (scope.tuDoi === undefined || scope.denDoi === undefined) return [];
    return membersInGenRange(members, scope.tuDoi, scope.denDoi);
  }
  // Theo chi: tổ nhánh + toàn bộ con cháu của tổ (đi theo bố/mẹ) + vợ của họ.
  const rootId = scope.branchRootId;
  if (!rootId) return members;
  const kidsByFather = new Map<string, Member[]>();
  for (const m of members) {
    if (!m.id_bo) continue;
    const list = kidsByFather.get(m.id_bo) ?? [];
    list.push(m);
    kidsByFather.set(m.id_bo, list);
  }
  const keep = new Set<string>([rootId]);
  const walk = (id: string) => {
    for (const kid of kidsByFather.get(id) ?? []) {
      if (!keep.has(kid.id)) {
        keep.add(kid.id);
        walk(kid.id);
      }
    }
  };
  walk(rootId);
  return members.filter(
    (m) => keep.has(m.id) || (m.vai_tro === 'vo_dau' && m.id_chong && keep.has(m.id_chong)),
  );
}

/** Số người (kể cả vợ) trong phạm vi — dùng cho tiêu đề ảnh + ấn bản. */
export function countScopeMembers(members: Member[], scope: PrintScope): number {
  return filterMembersForScope(members, scope).length;
}

/** Người có thể làm gốc chi (có con, không phải vợ) kèm tên bố để phân biệt người trùng tên. */
export interface BranchRootOption {
  member: Member;
  fatherName: string;
}

/** Danh sách gốc chi, xếp theo đời rồi thứ tự; lọc theo tên không dấu (rỗng = không lọc). */
export function searchBranchRoots(members: Member[], query: string, limit = 30): BranchRootOption[] {
  const hasKids = new Set<string>();
  const byId = new Map<string, Member>();
  for (const m of members) {
    byId.set(m.id, m);
    if (m.id_bo) hasKids.add(m.id_bo);
  }
  return members
    .filter((m) => m.vai_tro !== 'vo_dau' && hasKids.has(m.id))
    .filter((m) => matchesQuery(query, m.ho_ten, m.ten_khac))
    .sort((a, b) => a.doi - b.doi || a.thu_tu - b.thu_tu)
    .slice(0, limit)
    .map((m) => ({ member: m, fatherName: (m.id_bo && byId.get(m.id_bo)?.ho_ten) || '' }));
}

/** Các đời có người trong dữ liệu (tăng dần) kèm số người, dùng cho ô chọn "Theo đời". */
export function listGenerations(members: Member[]): { doi: number; count: number }[] {
  const counts = new Map<number, number>();
  for (const m of members) counts.set(m.doi, (counts.get(m.doi) ?? 0) + 1);
  return [...counts.entries()].map(([doi, count]) => ({ doi, count })).sort((a, b) => a.doi - b.doi);
}

/** Tên file xuất: cả cây giữ tên gốc; theo chi / theo đời thêm nhãn phạm vi vào tên. */
export function scopedExportFileName(baseFileName: string, scope: PrintScope, members: Member[]): string {
  if (scope.kind === 'poster' || scope.kind === 'all') return baseFileName;
  const slug = stripDiacritics(getScopeLabel(scope, members))
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
  return baseFileName.replace(/\.png$/i, `-${slug}.png`);
}

/** Liệt sỹ: dùng chung một luật với thống kê / bộ lọc (utils/danhHieu). */
export function isMartyr(m: Member): boolean {
  return isLietSy(m);
}

// --- Tra cứu phạm húy (B3) ---------------------------------------------------

export function stripDiacritics(s: string): string {
  return s
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[đð]/g, 'd')
    .replace(/[ĐÐ]/g, 'D')
    .toLowerCase();
}

export interface NameMatch {
  member: Member;
  /** Tên gọi (từ cuối của họ tên) dùng để so trùng — hoặc chữ trùng trong ô Tên khác. */
  givenName: string;
  /** Trùng với một chữ trong ô Tên khác (húy, tự…), không phải tên gọi. */
  fromAltName?: boolean;
}

// Chữ chỉ loại tên trong ô Tên khác ("húy Tý; tự Bình"): bỏ đi trước khi so,
// để người định đặt tên "Huy", "Tú"… không bị báo trùng vì chữ "húy", "tự".
// So có dấu: "húy" (nhãn) khác "Huy" (tên).
const ALT_NAME_LABELS =
  /(^|[\s,;:.()/-])(còn gọi là|gọi là|thường gọi|tục gọi|tên thường|tên tục|tên chữ|pháp danh|biệt hiệu|bút danh|húy|tự|thụy|hiệu|tên)(?=$|[\s,;:.()/-])/giu;

/** Các chữ tên trong ô Tên khác, đã bỏ chữ chỉ loại tên. */
export function altNameWords(tenKhac: string | null | undefined): string[] {
  return String(tenKhac ?? '')
    .normalize('NFC')
    .replace(ALT_NAME_LABELS, ' ')
    .split(/[\s,;:.()/-]+/u)
    .filter(Boolean);
}

export function givenNameOf(hoTen: string): string {
  const parts = (hoTen || '').trim().split(/\s+/);
  return parts.length > 0 ? parts[parts.length - 1] : '';
}

/**
 * Tìm mọi người có tên gọi trùng với tên cần đặt (so không dấu, không phân
 * biệt hoa thường). Khớp khi tên gọi bằng đúng tên nhập, hoặc họ tên kết thúc
 * bằng đúng cụm tên nhập (vd nhập "Mẫu Chính" khớp "MẪU THỊ PHỤ").
 */
export function findNameMatches(members: Member[], query: string): NameMatch[] {
  const q = stripDiacritics(query.trim());
  if (!q) return [];
  const qParts = q.split(/\s+/);
  const lastQ = qParts[qParts.length - 1];
  const out: NameMatch[] = [];
  for (const m of members) {
    const norm = stripDiacritics(m.ho_ten || '');
    const given = givenNameOf(m.ho_ten || '');
    if (
      stripDiacritics(given) === lastQ ||
      norm.endsWith(' ' + q) ||
      stripDiacritics(given) === q
    ) {
      out.push({ member: m, givenName: given });
      continue;
    }
    // Tên húy / tên tự… ghi ở ô Tên khác cũng phải tránh.
    const altHit = altNameWords(m.ten_khac).find((w) => stripDiacritics(w) === lastQ);
    if (altHit) out.push({ member: m, givenName: altHit, fromAltName: true });
  }
  out.sort((a, b) => a.member.doi - b.member.doi || a.member.thu_tu - b.member.thu_tu);
  return out;
}

// --- Vẽ canvas ---------------------------------------------------------------

function rr(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
) {
  const rad = Math.max(0, Math.min(r, w / 2, h / 2));
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.arcTo(x + w, y, x + w, y + h, rad);
  ctx.arcTo(x + w, y + h, x, y + h, rad);
  ctx.arcTo(x, y + h, x, y, rad);
  ctx.arcTo(x, y, x + w, y, rad);
  ctx.closePath();
}

function rrTop(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
) {
  const rad = Math.max(0, Math.min(r, w / 2, h / 2));
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.arcTo(x + w, y, x + w, y + rad, rad);
  ctx.lineTo(x + w, y + h);
  ctx.lineTo(x, y + h);
  ctx.arcTo(x, y, x + rad, y, rad);
  ctx.closePath();
}

function rrBottom(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
) {
  const rad = Math.max(0, Math.min(r, w / 2, h / 2));
  ctx.beginPath();
  ctx.moveTo(x, y);
  ctx.lineTo(x + w, y);
  ctx.arcTo(x + w, y + h, x + w, y + h - rad, rad);
  ctx.arcTo(x, y + h, x, y + h - rad, rad);
  ctx.closePath();
}

function setFont(ctx: CanvasRenderingContext2D, weight: number, px: number) {
  ctx.font = `${weight} ${px}px ${FONT}`;
}

function textWidth(ctx: CanvasRenderingContext2D, text: string): number {
  return ctx.measureText(text).width;
}

function truncateTo(ctx: CanvasRenderingContext2D, text: string, maxW: number): string {
  if (textWidth(ctx, text) <= maxW) return text;
  const ell = '…';
  let lo = 0;
  let hi = text.length;
  while (lo < hi) {
    const mid = Math.floor((lo + hi + 1) / 2);
    if (textWidth(ctx, text.slice(0, mid) + ell) <= maxW) lo = mid;
    else hi = mid - 1;
  }
  return lo > 0 ? text.slice(0, lo) + ell : ell;
}

/** Tên 1 dòng, chữ tự thu nhỏ vừa bề rộng (chuẩn anh chốt 11/12: TÊN KHÔNG
 *  XUỐNG DÒNG). Trả cỡ chữ đã đặt cho ctx. */
function fitNameFont(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxW: number,
  basePx: number,
  k: number,
): number {
  let size = basePx;
  setFont(ctx, 700, size * k);
  while (size > 8.5 && textWidth(ctx, text) > maxW) {
    size -= 0.5;
    setFont(ctx, 700, size * k);
  }
  return size;
}

function wrapName(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxW: number,
  maxLines: number,
): string[] {
  const words = text.split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let cur = '';
  for (const word of words) {
    const trial = cur ? `${cur} ${word}` : word;
    if (textWidth(ctx, trial) <= maxW) {
      cur = trial;
    } else {
      if (cur) lines.push(cur);
      // Từ đơn quá dài thì cắt theo ký tự.
      if (textWidth(ctx, word) > maxW) {
        let chunk = '';
        for (const ch of word) {
          if (textWidth(ctx, chunk + ch) > maxW) {
            lines.push(chunk);
            chunk = ch;
          } else chunk += ch;
        }
        cur = chunk;
      } else {
        cur = word;
      }
      if (lines.length >= maxLines) break;
    }
  }
  if (lines.length < maxLines && cur) lines.push(cur);
  if (lines.length > maxLines) {
    const kept = lines.slice(0, maxLines);
    kept[maxLines - 1] = truncateTo(ctx, kept[maxLines - 1], maxW);
    return kept;
  }
  // Tên dài hơn số dòng cho phép thì cắt dòng cuối bằng "…".
  if (lines.length === maxLines && cur && lines[lines.length - 1] !== cur) {
    lines[maxLines - 1] = truncateTo(ctx, lines[maxLines - 1], maxW);
  }
  return lines;
}

interface BadgeSpec {
  glyph: string;
  bg: string;
  fg: string;
  border: string;
}

function badgeSpecs(symbols: PersonSymbols): BadgeSpec[] {
  const out: BadgeSpec[] = [];
  if (symbols.isDeceased) {
    out.push({ glyph: 'M', ...COLORS.badge.m });
  }
  if (symbols.flower === 'red') {
    out.push({ glyph: '✿', ...COLORS.badge.redFlower });
  } else if (symbols.flower === 'blue') {
    out.push({ glyph: '✿', ...COLORS.badge.blueFlower });
  }
  if (symbols.isEldestSon) {
    out.push({
      glyph: '★',
      ...(symbols.isDirectGrandson ? COLORS.badge.grandson : COLORS.badge.star),
    });
  }
  if (symbols.needsVerification) {
    out.push({ glyph: '?', ...COLORS.badge.question });
  }
  return out;
}

/** Chiều rộng cụm huy hiệu (k = hệ số phóng to của thẻ, 1 hoặc 2 với Cụ Tổ). */
function badgesWidth(ctx: CanvasRenderingContext2D, specs: BadgeSpec[], k: number): number {
  if (specs.length === 0) return 0;
  setFont(ctx, 700, 9 * k);
  let w = 0;
  for (const b of specs) {
    w += textWidth(ctx, b.glyph) + 2 * 2 * k + 2 * k; // padding px-0.5 + viền
  }
  w += (specs.length - 1) * 2 * k; // gap-0.5
  return w;
}

function drawBadges(
  ctx: CanvasRenderingContext2D,
  specs: BadgeSpec[],
  x: number,
  y: number,
  k: number,
) {
  if (specs.length === 0) return;
  const h = 13 * k;
  setFont(ctx, 700, 9 * k);
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'left';
  let cx = x;
  for (const b of specs) {
    const gw = textWidth(ctx, b.glyph);
    const bw = gw + 2 * 2 * k;
    rr(ctx, cx, y, bw, h, 3 * k);
    ctx.fillStyle = b.bg;
    ctx.fill();
    ctx.lineWidth = 1 * k;
    ctx.strokeStyle = b.border;
    ctx.stroke();
    ctx.fillStyle = b.fg;
    ctx.fillText(b.glyph, cx + 2 * k, y + h / 2 + 0.5 * k);
    cx += bw + 2 * k;
  }
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
}

/** Pill "Giỗ X" trên thanh tiêu đề thẻ (nền đen mờ, chữ vàng) hoặc dòng vợ. */
function drawGioPill(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  k: number,
  onHeader: boolean,
) {
  setFont(ctx, 600, 9 * k);
  const pad = 4 * k;
  const w = textWidth(ctx, text) + pad * 2;
  const h = 12 * k;
  rr(ctx, x, y, w, h, 3 * k);
  ctx.fillStyle = onHeader ? 'rgba(0,0,0,0.25)' : 'rgba(0,0,0,0.2)';
  ctx.fill();
  ctx.fillStyle = onHeader ? '#fde68a' : '#44403c';
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'left';
  ctx.fillText(text, x + pad, y + h / 2 + 0.5 * k);
  ctx.textBaseline = 'alphabetic';
  return w;
}

/** Vẽ ảnh đại diện tròn (bản Nâng cấp); ảnh lỗi/thiếu thì vẽ vòng chữ cái đầu tên. */
function drawAvatarCircle(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement | null,
  name: string,
  cx: number,
  cy: number,
  r: number,
  k: number,
) {
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.clip();
  if (img && img.naturalWidth > 0) {
    const scale = Math.max((r * 2) / img.naturalWidth, (r * 2) / img.naturalHeight);
    const dw = img.naturalWidth * scale;
    const dh = img.naturalHeight * scale;
    ctx.drawImage(img, cx - dw / 2, cy - dh / 2, dw, dh);
  } else {
    ctx.fillStyle = '#e7e5e4';
    ctx.fillRect(cx - r, cy - r, r * 2, r * 2);
    const initials = (name || '?')
      .split(' ')
      .filter(Boolean)
      .slice(-2)
      .map((w) => w[0])
      .join('');
    setFont(ctx, 700, 10 * k);
    ctx.fillStyle = '#57534e';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(initials, cx, cy + 0.5 * k);
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
  }
  ctx.restore();
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.lineWidth = 1 * k;
  ctx.strokeStyle = '#d6d3d1';
  ctx.stroke();
}

/** Nạp trước ảnh đại diện cho bản in (lỗi/timeout từng ảnh → null, vẽ chữ cái đầu). */
async function loadAvatarImages(
  avatarUrls: Map<string, string>,
): Promise<Map<string, HTMLImageElement | null>> {
  const entries = await Promise.all(
    Array.from(avatarUrls.entries()).map(
      ([id, url]) =>
        new Promise<[string, HTMLImageElement | null]>((resolve) => {
          const img = new Image();
          img.crossOrigin = 'anonymous';
          const timer = window.setTimeout(() => resolve([id, null]), 6000);
          img.onload = () => {
            window.clearTimeout(timer);
            resolve([id, img]);
          };
          img.onerror = () => {
            window.clearTimeout(timer);
            resolve([id, null]);
          };
          img.src = url;
        }),
    ),
  );
  return new Map(entries);
}

function lifeTextOf(m: Member): string {
  // Chuẩn anh chốt 11/12: dưới tên chỉ năm sinh - năm mất, ngày giỗ ở badge phải.
  return lifeTextYearsOnly(m);
}

function drawFamilyCard(
  ctx: CanvasRenderingContext2D,
  card: PositionedCard,
  eldestSonIds: Set<string>,
  directGrandsonIds: Set<string>,
  bannerImg: HTMLImageElement | null,
  avatarImages?: Map<string, HTMLImageElement | null>,
) {
  const m = card.member;
  const k = card.isFounder ? ROOT_SCALE : 1;
  // Con dâu chưa rõ chồng: ô gia đình đỏ như ô con trai, dòng đỏ
  // "- CHƯA RÕ CHỒNG" trên, con dâu đen dưới (chuẩn 15:23 13/12).
  const standalone = isStandaloneDaughterInLaw(m);
  const theme = roleColors(standalone ? 'xuat_dinh' : m.vai_tro);
  const x = card.x;
  const y = card.y;
  const w = card.width;
  const h = card.height;
  const stripH = card.isFounder ? ROOT_DRAGON_H * k : 0;
  const bodyY = y + stripH;
  const bodyH = h - stripH;

  // Dải cuộn trên thẻ Cụ Tổ (ảnh banner thật; fallback: dải vàng + chữ).
  // Chỉ bo góc trên (góc dưới vuông để khít với thân thẻ bên dưới).
  if (card.isFounder) {
    if (bannerImg) {
      ctx.save();
      rrTop(ctx, x, y, w, stripH, 12 * k);
      ctx.clip();
      const iw = bannerImg.naturalWidth;
      const ih = bannerImg.naturalHeight;
      const scale = Math.max(w / iw, stripH / ih);
      const dw = iw * scale;
      const dh = ih * scale;
      ctx.drawImage(bannerImg, x + (w - dw) / 2, y + (stripH - dh) / 2, dw, dh);
      ctx.restore();
    } else {
      rrTop(ctx, x, y, w, stripH, 12 * k);
      const grad = ctx.createLinearGradient(x, y, x, y + stripH);
      grad.addColorStop(0, '#f59e0b');
      grad.addColorStop(1, '#b45309');
      ctx.fillStyle = grad;
      ctx.fill();
      setFont(ctx, 700, 13 * k);
      ctx.fillStyle = '#451a03';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(SITE_TITLE, x + w / 2, y + stripH / 2);
      ctx.textAlign = 'left';
      ctx.textBaseline = 'alphabetic';
    }
  }

  // Thân thẻ: nền gradient nhạt → trắng, viền 2px màu vai trò.
  // Thẻ Cụ Tổ chỉ bo góc dưới (góc trên vuông để khít với dải cuộn).
  if (card.isFounder) rrBottom(ctx, x, bodyY, w, bodyH, 12 * k);
  else rr(ctx, x, bodyY, w, bodyH, 12 * k);
  const bg = ctx.createLinearGradient(x, bodyY, x, bodyY + bodyH);
  bg.addColorStop(0, theme.bgTop);
  bg.addColorStop(1, '#ffffff');
  ctx.fillStyle = bg;
  ctx.fill();
  ctx.lineWidth = 2 * k;
  ctx.strokeStyle = theme.border;
  ctx.stroke();

  // Thanh tiêu đề: "Đời X • Thứ Y" + pill Giỗ (chỉ khi đã mất và có ngày giỗ).
  // Thanh nằm trong viền thẻ (lùi vào 2px mỗi bên) như DOM: thẻ thường bo góc
  // trên 10px, thẻ Cụ Tổ để vuông (nằm dưới dải cuộn).
  const headerH = CARD_HEADER_H * k;
  const hx = x + 2 * k;
  const hy = bodyY + 2 * k;
  const hw = w - 4 * k;
  const hh = headerH - 2 * k;
  if (card.isFounder) {
    ctx.fillStyle = theme.topBar;
    ctx.fillRect(hx, hy, hw, hh);
  } else {
    ctx.save();
    rr(ctx, hx, hy, hw, hh, 10 * k);
    ctx.clip();
    ctx.fillStyle = theme.topBar;
    ctx.fillRect(hx, hy, hw, hh);
    ctx.restore();
    // Bo góc dưới của thanh tiêu đề (chỉ bo góc trên).
    ctx.fillStyle = theme.topBar;
    ctx.fillRect(hx, hy + hh - 10 * k, hw, 10 * k);
  }
  setFont(ctx, 600, 10 * k);
  ctx.fillStyle = theme.topBarText;
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'left';
  // Ngày giỗ không hiện trên thanh tiêu đề — chuẩn hóa pill "Giỗ X" bên phải
  // dòng tên như dòng vợ (anh dặn 11/12).
  // Con nuôi, thừa tự, con riêng: thêm nhãn chữ sau "Thứ Y" (như thẻ trên cây).
  const loaiNgan = !card.isFounder && !standalone && m.vai_tro !== 'vo_dau' ? LOAI_CON_INFO[chuanLoaiCon(m.loai_con)].ngan : '';
  const headerText = `Đời ${m.doi} • ${card.isFounder ? 'CỤ TỔ' : standalone ? 'Con dâu' : m.vai_tro === 'vo_dau' ? 'Vợ/Dâu' : `Thứ ${m.thu_tu}`}${loaiNgan ? ` • ${loaiNgan}` : ''}`;
  const headerAvail = hw - 16 * k;
  ctx.fillText(truncateTo(ctx, headerText, headerAvail), hx + 8 * k, hy + hh / 2);
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';

  // Khối chồng: ảnh đại diện tròn (nếu có) + tên (tối đa 2 dòng) + huy hiệu + dòng năm.
  const padX = 8 * k;
  const innerW = w - padX * 2;
  const hasAvatar = !standalone && Boolean(avatarImages?.has(m.id));
  const avatarSpace = hasAvatar ? (AVATAR_PRIMARY_PX + 6) * k : 0;
  const symbols = getPersonSymbols(m, eldestSonIds, directGrandsonIds);
  const specs = standalone ? [] : badgeSpecs(symbols);
  const bw = badgesWidth(ctx, specs, k);
  const gioText = !standalone && m.trang_thai === 'da_mat' && m.ngay_gio_am ? `Giỗ ${m.ngay_gio_am}` : '';
  let gioW = 0;
  if (gioText) {
    setFont(ctx, 600, 9 * k);
    gioW = textWidth(ctx, gioText) + 8 * k;
  }
  // Cột phải chuẩn chung: pill giỗ trên, huy hiệu dưới — bề rộng là max hai hàng.
  const nameMaxW = innerW - avatarSpace - (Math.max(bw, gioW) > 0 ? Math.max(bw, gioW) + 4 * k : 0);
  const nameTop = bodyY + headerH + 2 * k;
  const life = lifeTextOf(m);
  const hasLife = !standalone && Boolean(m.nam_sinh || m.ngay_mat);
  const husbandTextH = NAME_LINE_H + (hasLife ? LIFE_LINE_H : 0);
  const rightColH = gioText ? 30 : 0;
  const husbandBlockH =
    Math.max(husbandTextH, hasAvatar ? AVATAR_PRIMARY_PX : 0, rightColH) * k + ROW_PAD_H * k;
  if (hasAvatar) {
    drawAvatarCircle(
      ctx,
      avatarImages?.get(m.id) ?? null,
      m.ho_ten,
      x + padX + (AVATAR_PRIMARY_PX / 2) * k,
      nameTop + (Math.max(husbandTextH, AVATAR_PRIMARY_PX) / 2) * k,
      (AVATAR_PRIMARY_PX / 2) * k,
      k,
    );
  }
  ctx.fillStyle = theme.nameText;
  ctx.textBaseline = 'top';
  const primaryName = standalone ? '- CHƯA RÕ CHỒNG' : normalizeHoTen(m.ho_ten);
  fitNameFont(ctx, primaryName, nameMaxW, 12, k);
  ctx.fillText(primaryName, x + padX + avatarSpace, nameTop + 1 * k);
  if (gioText) {
    drawGioPill(ctx, gioText, x + w - padX - gioW, nameTop, k, false);
  }
  if (bw > 0) {
    drawBadges(ctx, specs, x + w - padX - bw, nameTop + (gioText ? 14 * k : 0), k);
  }
  if (hasLife) {
    setFont(ctx, 400, 10 * k);
    ctx.fillStyle = COLORS.muted;
    ctx.fillText(life, x + padX + avatarSpace, nameTop + NAME_LINE_H * k);
  }
  ctx.textBaseline = 'alphabetic';

  // Các dòng vợ: tên (1 dòng) + dòng năm + huy hiệu; pill Giỗ ở dòng tên.
  // Con dâu chưa rõ chồng nằm ở dòng vợ này, dưới dòng đỏ placeholder.
  let rowY = bodyY + headerH + husbandBlockH;
  for (const wife of standalone ? [m, ...card.wives] : card.wives) {
    // Vạch phân cách.
    ctx.strokeStyle = COLORS.divider;
    ctx.lineWidth = 1 * k;
    ctx.beginPath();
    ctx.moveTo(x + padX, rowY);
    ctx.lineTo(x + w - padX, rowY);
    ctx.stroke();
    const wSymbols = getPersonSymbols(wife, eldestSonIds, directGrandsonIds);
    const wSpecs = badgeSpecs(wSymbols);
    const wGio = wife.trang_thai === 'da_mat' && wife.ngay_gio_am ? `Giỗ ${wife.ngay_gio_am}` : '';
    let wGioW = 0;
    if (wGio) {
      setFont(ctx, 600, 9 * k);
      wGioW = textWidth(ctx, wGio) + 8 * k;
    }
    const wifeHasAvatar = Boolean(avatarImages?.has(wife.id));
    const wifeAvatarSpace = wifeHasAvatar ? (AVATAR_WIFE_PX + 6) * k : 0;
    const wifeRowH = wifeRowHeight(wife, false, wifeHasAvatar) * k;
    if (wifeHasAvatar) {
      drawAvatarCircle(
        ctx,
        avatarImages?.get(wife.id) ?? null,
        wife.ho_ten,
        x + padX + (AVATAR_WIFE_PX / 2) * k,
        rowY + wifeRowH / 2,
        (AVATAR_WIFE_PX / 2) * k,
        k,
      );
    }
    const wifeNameTop = rowY + 2 * k;
    const wifeNameMaxW = innerW - wifeAvatarSpace - (wGioW > 0 ? wGioW + 4 * k : 0);
    ctx.fillStyle = COLORS.wifeName;
    ctx.textBaseline = 'top';
    // Tên vợ 1 dòng, chữ tự thu nhỏ (TÊN KHÔNG XUỐNG DÒNG).
    fitNameFont(ctx, normalizeHoTen(wife.ho_ten), wifeNameMaxW, 11, k);
    ctx.fillText(normalizeHoTen(wife.ho_ten), x + padX + wifeAvatarSpace, wifeNameTop + 1 * k);
    if (wGio) {
      drawGioPill(ctx, wGio, x + w - padX - wGioW, wifeNameTop, k, false);
    }
    // Dòng dưới: năm (chỉ năm) bên trái, huy hiệu bên phải.
    const wifeLifeTop = wifeNameTop + 16 * k;
    const wifeLife = lifeTextYearsOnly(wife);
    const wBw = badgesWidth(ctx, wSpecs, k);
    if (wife.nam_sinh || wife.ngay_mat) {
      setFont(ctx, 400, 10 * k);
      ctx.fillStyle = COLORS.muted;
      ctx.fillText(
        truncateTo(ctx, wifeLife, innerW - wifeAvatarSpace - (wBw > 0 ? wBw + 4 * k : 0)),
        x + padX + wifeAvatarSpace,
        wifeLifeTop,
      );
    }
    if (wBw > 0) {
      drawBadges(ctx, wSpecs, x + w - padX - wBw, wifeLifeTop, k);
    }
    ctx.textBaseline = 'alphabetic';
    rowY += wifeRowH;
  }
}

function loadBannerImage(): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new Image();
    const timer = window.setTimeout(() => resolve(null), 5000);
    img.onload = () => {
      window.clearTimeout(timer);
      resolve(img);
    };
    img.onerror = () => {
      window.clearTimeout(timer);
      resolve(null);
    };
    img.src = '/images/ui-title-banner.png';
  });
}

export interface PrintRenderResult {
  canvas: HTMLCanvasElement;
  width: number;
  height: number;
  scale: number;
  peopleCount: number;
  label: string;
  fileName: string;
}

export function printFileName(scope: PrintScope, members: Member[]): string {
  const label = getScopeLabel(scope, members)
    .replace(/[^\p{L}\p{N}]+/gu, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '');
  const d = new Date();
  const ymd = `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(
    d.getDate(),
  ).padStart(2, '0')}`;
  return `gia-pha-${label}-${ymd}.png`;
}

/**
 * Render toàn bộ cây trong phạm vi thành một canvas PNG.
 * Tỉ lệ (scale) tự thích ứng để canvas không vượt giới hạn trình duyệt
 * (chiều dài tối đa ~16.384px, diện tích ~60 triệu điểm ảnh); cây đủ 9 đời
 * rất dài nên tỉ lệ sẽ < 1, ảnh vẫn xem rõ khi phóng to / in khổ lớn.
 */
export async function renderPrintCanvas(
  members: Member[],
  scope: PrintScope,
  opts?: { targetWidth?: number; avatarUrls?: Map<string, string> },
): Promise<PrintRenderResult> {
  await document.fonts.ready;
  const filtered = filterMembersForScope(members, scope);
  // Ảnh đại diện trong phạm vi in (bản Nâng cấp): bố cục chừa chỗ theo đúng
  // tập người có ảnh để chiều cao ô khớp ảnh vẽ ra.
  const scopeAvatarUrls = new Map<string, string>();
  if (opts?.avatarUrls) {
    const filteredIds = new Set(filtered.map((m) => m.id));
    for (const [id, url] of opts.avatarUrls) {
      if (filteredIds.has(id)) scopeAvatarUrls.set(id, url);
    }
  }
  const avatarImages =
    scopeAvatarUrls.size > 0 ? await loadAvatarImages(scopeAvatarUrls) : undefined;
  const layout = buildOrgTreeLayout(
    filtered,
    new Set<string>(),
    scope.kind === 'branch' ? (scope.branchRootId ?? null) : null,
    false,
    // Tính ký hiệu sao trưởng/đích tôn theo TOÀN BỘ gia phả, không theo phạm vi
    // in — nếu không, tổ của chi (anh em nằm ngoài chi) sẽ bị gắn sao nhầm.
    members,
    scopeAvatarUrls.size > 0 ? new Set(scopeAvatarUrls.keys()) : undefined,
  );
  const { eldestSonIds, directGrandsonIds } = computeEldestSonIds(members);
  const label = getScopeLabel(scope, members);
  const peopleCount = filtered.length;

  // Thống kê cho tiêu đề ảnh.
  const maxDoi = Math.max(...filtered.map((m) => m.doi));
  const minDoi = Math.min(...filtered.map((m) => m.doi));
  const alive = filtered.filter((m) => m.trang_thai === 'con_song').length;
  const dead = filtered.filter((m) => m.trang_thai === 'da_mat').length;
  const martyrs = filtered.filter(isMartyr).length;
  // Mục 4: bản in ghi thêm tiến độ xác nhận cả họ (tổng tính từ dữ liệu thật).
  const confirmedCount = members.filter((m) => m.xac_nhan === 'da_xac_nhan').length;
  const statsText = `Tổng ${peopleCount} người • ${maxDoi - minDoi + 1} đời • Còn sống ${alive} • Đã mất ${dead} • Liệt sỹ ${martyrs} • Đã xác nhận ${confirmedCount}/${members.length}`;

  // Kích thước ảnh (đơn vị bố cục): lề trên 48 + đầu ảnh (dải cuộn + thống kê
  // + chú giải + vạch phân cách = bannerH + 86) + khoảng cách 48 + cây + chân
  // trang (2 dòng + lề dưới 24 = 76).
  const margin = 48;
  const bannerImg = await loadBannerImage();
  const treeW = Math.max(1, Math.ceil(layout.bounds.width));
  const treeH = Math.max(1, Math.ceil(layout.bounds.height));
  const bannerW = Math.min(Math.max(560, treeW * 0.45), 1800);
  const bannerH = bannerW / 4.75;
  const totalW = treeW + margin * 2;
  const totalH = Math.ceil(bannerH + 182 + treeH + 76);

  const scale = Math.max(
    0.25,
    Math.min(
      2,
      16384 / Math.max(totalW, totalH),
      Math.sqrt(60_000_000 / (totalW * totalH)),
      opts?.targetWidth ? opts.targetWidth / totalW : 2,
    ),
  );
  const canvas = document.createElement('canvas');
  canvas.width = Math.ceil(totalW * scale);
  canvas.height = Math.ceil(totalH * scale);
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Trình duyệt không hỗ trợ canvas 2D');
  ctx.scale(scale, scale);

  // Nền giấy cổ.
  ctx.fillStyle = COLORS.parchment;
  ctx.fillRect(0, 0, totalW, totalH);

  // --- Đầu ảnh: dải cuộn + thống kê + chú giải.
  let cy = margin;
  if (bannerImg) {
    const bw = bannerW;
    const bh = bannerH;
    const bx = (totalW - bw) / 2;
    ctx.drawImage(bannerImg, bx, cy, bw, bh);
    cy += bh;
  } else {
    setFont(ctx, 700, 34);
    ctx.fillStyle = COLORS.titleRed;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(SITE_TITLE, totalW / 2, cy + 20);
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
    cy += 44;
  }
  cy += 16;
  setFont(ctx, 700, 18);
  ctx.fillStyle = COLORS.titleRed;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'top';
  ctx.fillText(statsText, totalW / 2, cy);
  cy += 26;
  // Chú giải ký hiệu (căn giữa cả dòng). Đo đúng bằng font sẽ vẽ: nhãn 14px
  // thường, glyph huy hiệu 12px đậm, ô huy hiệu rộng = glyph + 8, gap sau ô 6.
  setFont(ctx, 400, 14);
  ctx.textAlign = 'left';
  const legendItems = SYMBOL_LEGEND.map((item) => ({
    symbol: item.symbol,
    label: item.label,
    color:
      item.symbol === '✿' && item.label.includes('xanh')
        ? COLORS.badge.blueFlower.fg
        : item.symbol === '✿'
          ? COLORS.badge.redFlower.fg
          : item.symbol === '★'
            ? COLORS.badge.star.fg
            : COLORS.badge.m.fg,
  }));
  const legendGap = 18;
  let legendW = 0;
  setFont(ctx, 700, 14);
  legendW += textWidth(ctx, 'Ký hiệu:');
  for (const it of legendItems) {
    setFont(ctx, 700, 12);
    const bw = textWidth(ctx, it.symbol) + 8;
    setFont(ctx, 400, 14);
    legendW += legendGap + bw + 6 + textWidth(ctx, it.label);
  }
  let lx = (totalW - legendW) / 2;
  ctx.textBaseline = 'middle';
  setFont(ctx, 700, 14);
  ctx.fillStyle = COLORS.gold;
  ctx.fillText('Ký hiệu:', lx, cy + 12);
  lx += textWidth(ctx, 'Ký hiệu:') + legendGap;
  for (const it of legendItems) {
    // Ô huy hiệu nhỏ.
    setFont(ctx, 700, 12);
    const gw = textWidth(ctx, it.symbol);
    const bw = gw + 8;
    rr(ctx, lx, cy + 12 - 9, bw, 18, 4);
    ctx.fillStyle = '#fffbeb';
    ctx.fill();
    ctx.lineWidth = 1;
    ctx.strokeStyle = '#d97706';
    ctx.stroke();
    ctx.fillStyle = it.color;
    ctx.fillText(it.symbol, lx + 4, cy + 12 + 0.5);
    lx += bw + 6;
    setFont(ctx, 400, 14);
    ctx.fillStyle = COLORS.ink;
    ctx.fillText(it.label, lx, cy + 12);
    lx += textWidth(ctx, it.label) + legendGap;
  }
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  cy += 24;
  // Vạch vàng phân cách.
  ctx.strokeStyle = '#d97706';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(margin, cy + 10);
  ctx.lineTo(totalW - margin, cy + 10);
  ctx.stroke();
  cy += 20;

  // --- Cây: dây nối trước, thẻ sau.
  const ox = margin - layout.bounds.minX;
  const oy = cy + margin - layout.bounds.minY;
  ctx.save();
  ctx.translate(ox, oy);
  for (const line of layout.connectors) {
    ctx.beginPath();
    ctx.moveTo(line.x1, line.y1);
    ctx.lineTo(line.x2, line.y2);
    if (line.isMismatch) {
      ctx.strokeStyle = COLORS.mismatch;
      ctx.lineWidth = 2.6;
      ctx.setLineDash([6, 4]);
    } else if (line.kind === 'spouse') {
      ctx.strokeStyle = COLORS.spouseLine;
      ctx.lineWidth = 2.2;
      ctx.setLineDash([3, 2]);
    } else {
      ctx.strokeStyle = COLORS.connector;
      ctx.globalAlpha = 0.72;
      ctx.lineWidth = 2;
      ctx.setLineDash([]);
    }
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.globalAlpha = 1;
  }
  for (const card of layout.cards) {
    drawFamilyCard(ctx, card, eldestSonIds, directGrandsonIds, bannerImg, avatarImages);
  }
  ctx.restore();

  // --- Chân trang.
  const now = new Date();
  const dateStr = `${String(now.getDate()).padStart(2, '0')}/${String(
    now.getMonth() + 1,
  ).padStart(2, '0')}/${now.getFullYear()}`;
  const timeStr = `${String(now.getHours()).padStart(2, '0')}:${String(
    now.getMinutes(),
  ).padStart(2, '0')}`;
  setFont(ctx, 400, 14);
  ctx.fillStyle = COLORS.muted;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'top';
  ctx.fillText(
    `Dữ liệu đến ${dateStr} ${timeStr}, ${peopleCount} người • Còn sống ${alive} • Đã mất ${dead} • Đã xác nhận ${confirmedCount}/${members.length} • Phạm vi: ${label}`,
    totalW / 2,
    cy + margin + treeH + 16,
  );
  ctx.fillText(
    SITE_TITLE_SENTENCE,
    totalW / 2,
    cy + margin + treeH + 38,
  );
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';

  return {
    canvas,
    width: canvas.width,
    height: canvas.height,
    scale,
    peopleCount,
    label,
    fileName: printFileName(scope, members),
  };
}

// --- Xuất ảnh: thất bại phải báo rõ, không im lặng --------------------------
// Ảnh in đủ cỡ là 9600×4800 px (~46 triệu điểm ảnh). Điện thoại / máy tính
// bảng (nhất là iPhone/iPad) hay từ chối cấp bộ nhớ cho canvas cỡ này: vẫn trả
// về canvas nhưng mọi lệnh vẽ bị bỏ qua (ảnh trắng), hoặc toBlob trả về null.
// Trước đây cả hai trường hợp đều trôi qua và hộp thoại vẫn báo "Đã tải ảnh".

/** Ảnh in đủ cỡ (4 px/mm) và bề ngang bản nửa cỡ dùng khi thiết bị không đủ bộ nhớ. */
export const POSTER_FULL_PX = {
  w: POSTER_MM.w * POSTER_MM.pxPerMm, // 9600
  h: POSTER_MM.h * POSTER_MM.pxPerMm, // 4800
} as const;
export const POSTER_HALF_WIDTH_PX = POSTER_FULL_PX.w / 2; // 4800 (ảnh 4800×2400)

/**
 * Thiết bị / trình duyệt không tạo nổi ảnh cỡ này (không cấp được vùng vẽ,
 * vẽ ra trắng, hoặc không nén được thành file). Nơi gọi dựa vào lỗi này để
 * mời tải bản nửa cỡ thay vì báo "đã tải".
 */
export class CanvasExportError extends Error {
  readonly width: number;
  readonly height: number;
  constructor(message: string, width: number, height: number) {
    super(message);
    this.name = 'CanvasExportError';
    this.width = width;
    this.height = height;
  }
}

/** Đọc độ đục (alpha) của một điểm ảnh; đọc không được coi như trong suốt. */
function pixelAlpha(ctx: CanvasRenderingContext2D, x: number, y: number): number {
  try {
    return ctx.getImageData(x, y, 1, 1).data[3];
  } catch {
    return 0;
  }
}

/**
 * Tạo canvas và KIỂM là vẽ được thật: tô thử một điểm ở góc xa nhất rồi đọc
 * lại (rẻ, 1 điểm ảnh). Trình duyệt từ chối cấp bộ nhớ thì điểm đó vẫn trong
 * suốt -> ném CanvasExportError thay vì để ra ảnh trắng.
 */
function createCheckedCanvas(width: number, height: number): {
  canvas: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D;
} {
  const fail = () =>
    new CanvasExportError(
      `Thiết bị này không tạo được ảnh cỡ ${width}×${height} px (trình duyệt không cấp đủ bộ nhớ cho ảnh khổ lớn).`,
      width,
      height,
    );
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  let ctx: CanvasRenderingContext2D | null = null;
  try {
    ctx = canvas.getContext('2d');
  } catch {
    ctx = null;
  }
  if (!ctx || canvas.width !== width || canvas.height !== height) throw fail();
  ctx.fillStyle = '#000';
  ctx.fillRect(width - 1, height - 1, 1, 1);
  const ok = pixelAlpha(ctx, width - 1, height - 1) > 0;
  ctx.clearRect(width - 1, height - 1, 1, 1);
  if (!ok) throw fail();
  return { canvas, ctx };
}

/**
 * Sau khi vẽ xong: nền giấy phủ kín tranh nên điểm giữa và hai góc phải đục.
 * Còn trong suốt nghĩa là trình duyệt đã bỏ vùng vẽ giữa chừng (hết bộ nhớ).
 */
function assertCanvasPainted(canvas: HTMLCanvasElement, ctx: CanvasRenderingContext2D): void {
  const w = canvas.width;
  const h = canvas.height;
  const points: [number, number][] = [[0, 0], [w >> 1, h >> 1], [w - 1, h - 1]];
  if (points.some(([x, y]) => pixelAlpha(ctx, x, y) === 0)) {
    throw new CanvasExportError(
      `Thiết bị này vẽ ảnh cỡ ${w}×${h} px bị trắng (trình duyệt hết bộ nhớ khi vẽ ảnh khổ lớn).`,
      w,
      h,
    );
  }
}

/** Canvas -> file PNG trong bộ nhớ. Trình duyệt trả về rỗng thì ném CanvasExportError. */
export function canvasToPngBlob(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolve, reject) => {
    const fail = () =>
      reject(
        new CanvasExportError(
          `Trình duyệt không tạo được file ảnh ${canvas.width}×${canvas.height} px (thiếu bộ nhớ khi nén ảnh).`,
          canvas.width,
          canvas.height,
        ),
      );
    try {
      canvas.toBlob((blob) => {
        if (!blob || blob.size === 0) fail();
        else resolve(blob);
      }, 'image/png');
    } catch {
      fail();
    }
  });
}

/** Đưa file đã có trong bộ nhớ cho trình duyệt tải về. */
export function downloadBlob(blob: Blob, fileName: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 5000);
}

/**
 * Nén canvas thành PNG rồi tải về. Trả về số byte của file; KHÔNG tạo được
 * file thì ném CanvasExportError (trước đây im lặng bỏ qua).
 */
export async function downloadCanvasPng(canvas: HTMLCanvasElement, fileName: string): Promise<number> {
  const blob = await canvasToPngBlob(canvas);
  downloadBlob(blob, fileName);
  return blob.size;
}

// --- Bản in khổ lớn 120×240 cm (lệnh CL 011 lần 3) -------------------------
// Xếp cây theo cành bằng contour trong posterLayout.ts (đơn vị mm), vẽ ở
// 4px/mm = PNG 9600×4800. Font chữ trong ô chọn theo bảng 5 phương án
// (mục 5.3 nhận xét lần 2): dòng VỪA đầu tiên; dữ liệu mẫu hiện tại
// là Barlow Semi Condensed SemiBold (chiều cao chữ hoa giữ như Be Vietnam Pro).

export interface PosterOptions {
  calligraphyLeft?: string;
  calligraphyRight?: string;
  /** Bề ngang ảnh (px). Bỏ trống = đủ cỡ 9600; xem trước 1200; bản nửa cỡ 4800. */
  targetWidth?: number;
  ten_ho?: string; cau_doi_trai?: string; cau_doi_phai?: string;
  /** Địa chỉ in thành mã QR ở góc bản in khổ lớn. Bỏ trống = không in mã. */
  qrUrl?: string;
}

/** Tên hai bản in như hiện trong hộp thoại (dùng lại trong lời báo lỗi). */
export const PRINT_KIND_TITLES = {
  hard: 'Xuất bản in gia phả',
  poster: 'Xuất phả đồ trực quan',
} as const;

// Đo phương án là bước nặng nhất và bị hỏi nhiều lần cho cùng một danh sách
// (dòng thông tin, ảnh xem trước, rồi ảnh tải về): nhớ kết quả theo chính mảng
// members. Mảng mới (dữ liệu đổi / phạm vi đổi) thì tự đo lại.
const posterMeasureCache = new WeakMap<Member[], PosterMeasure>();
const rowMeasureCache = new WeakMap<Member[], RowMeasure>();

function measurePosterCached(members: Member[]): PosterMeasure {
  let m = posterMeasureCache.get(members);
  if (!m) {
    m = measurePoster(members);
    posterMeasureCache.set(members, m);
  }
  return m;
}

function measureRowPosterCached(members: Member[]): RowMeasure {
  let m = rowMeasureCache.get(members);
  if (!m) {
    m = measureRowPoster(members);
    rowMeasureCache.set(members, m);
  }
  return m;
}

const cmText = (v: number) => v.toFixed(1).replace(/\.0$/, '').replace('.', ',');

interface FitNeed {
  needWcm: number;
  haveWcm: number;
  needHcm: number;
  haveHcm: number;
  /** needHcm mới là mức tối thiểu (đo nhanh dừng ở bề ngang). */
  heightIsMin?: boolean;
}

/** Phương án "đỡ tràn nhất" để nêu con số trong lời báo. */
function leastOverflow<T extends FitNeed>(rows: T[]): T | undefined {
  const over = (r: FitNeed) => Math.max(r.needWcm / r.haveWcm, r.needHcm / r.haveHcm);
  return [...rows].sort((a, b) => over(a) - over(b))[0];
}

/**
 * Lời báo "cây không vừa khổ" bằng lời thường: nói đúng chiều bị vượt (ngang
 * hay cao) kèm con số cần / có, rồi việc người dùng làm được. Không nêu tên
 * phương án nội bộ. `otherKindFits`: bản in còn lại có vừa phạm vi này không.
 */
function tooBigMessage(
  members: Member[],
  best: FitNeed | undefined,
  kind: keyof typeof PRINT_KIND_TITLES,
  otherKindFits: boolean,
): string {
  const generations = new Set(members.map((m) => m.doi)).size;
  let why = 'dù đã dùng cỡ chữ nhỏ nhất, cây vẫn không vừa vùng vẽ';
  if (best) {
    const tooWide = best.needWcm > best.haveWcm + 0.001;
    const tooTall = best.needHcm > best.haveHcm + 0.001;
    const have = `vùng vẽ cây chỉ rộng ${cmText(best.haveWcm)} cm, cao ${cmText(best.haveHcm)} cm`;
    const tall = `${best.heightIsMin ? 'ít nhất' : 'khoảng'} ${cmText(best.needHcm)} cm`;
    if (tooWide && tooTall) {
      why = `dù đã dùng cỡ chữ nhỏ nhất, cây vẫn cần rộng khoảng ${cmText(best.needWcm)} cm và cao ${tall}, trong khi ${have}`;
    } else if (tooWide) {
      why = `dù đã dùng cỡ chữ nhỏ nhất, hàng đông người nhất vẫn cần rộng khoảng ${cmText(best.needWcm)} cm, trong khi ${have}`;
    } else if (tooTall) {
      why = `cây có ${generations} đời nên cần cao ${tall}, trong khi ${have} (bề ngang thì vừa)`;
    }
  }
  const other = kind === 'poster' ? PRINT_KIND_TITLES.hard : PRINT_KIND_TITLES.poster;
  const otherHint = otherKindFits ? ` Bản “${other}” thì vừa với phạm vi này — hãy chọn bản đó.` : '';
  return (
    `Cây quá lớn so với khổ 120×240 cm (${members.length} người, ${generations} đời): ${why}.` +
    otherHint +
    ` ${otherKindFits ? 'Hoặc' : 'Hãy'} in theo chi (chọn “Theo chi” rồi lấy người gốc chi ở đời thấp hơn để cây ít đời, ít người hơn), hoặc in ít đời hơn (chọn “Theo đời” rồi chọn từ đời nào đến đời nào).`
  );
}

/** Chọn phương án xếp vừa đầu tiên theo thứ tự mục 5.3; không vừa thì ném lỗi nói rõ vượt chiều nào. */
export function choosePosterOptions(members: Member[]): PosterLayoutOptions {
  const m = measurePosterCached(members);
  const row = m.alternatives.find((a) => a.key === m.chosenKey);
  if (!row) {
    // Bản hàng ngang có vừa không (đo nhanh, kết quả được nhớ lại) để chỉ đường.
    let rowKindFits = false;
    try {
      rowKindFits = Boolean(measureRowPosterCached(members).chosen);
    } catch {
      rowKindFits = false;
    }
    throw new Error(tooBigMessage(members, leastOverflow(m.alternatives), 'poster', rowKindFits));
  }
  return {
    font: row.font,
    foldDoi: row.foldDoi,
    lineGapMm: row.foldDoi ? 20 : undefined,
    stretch: true,
  };
}

/**
 * Dòng thông tin kỹ thuật của phương án in — chỉ để Admin xem trong hộp thoại
 * (không in lên tranh, CL lần 3 mục 3).
 */
export function posterPlanInfo(members: Member[]): string {
  const m = measurePosterCached(members);
  const row = m.alternatives.find((a) => a.key === m.chosenKey);
  const cm = (v: number) => v.toFixed(1).replace('.', ',');
  if (!row) return `${PRINT_KIND_TITLES.poster} • không vừa khổ 120×240 cm`;
  const family = POSTER_FONTS[row.font].family;
  return `${PRINT_KIND_TITLES.poster} • Chữ: ${family} • cây rộng ${cm(row.needWcm)}/${cm(row.haveWcm)} cm • cao dư ${cm(row.spareHcm)} cm`;
}

/** Font chưa tải được thì DỪNG, không vẽ font dự phòng rộng hơn làm tràn ô (CL lần 3 mục 1). */
async function ensurePosterFonts(font: PosterFontKey): Promise<void> {
  const fontSpec = POSTER_FONTS[font];
  const message = 'Chưa tải được font chữ in — hãy kiểm tra mạng rồi thử lại.';
  try {
    // Đo chữ đã dùng bảng advance của đúng font này nên phải nạp trước khi vẽ.
    const loaded = await document.fonts.load(`${fontSpec.weight} 40px "${fontSpec.family}"`);
    const loadedBe = await document.fonts.load(`700 40px "Be Vietnam Pro"`);
    // Tiêu đề cuốn thư vẽ Barlow Semi Condensed (posterDraw) nên nạp luôn.
    const loadedTitle = await document.fonts.load(`600 40px "Barlow Semi Condensed"`);
    if (
      loaded.length === 0 || loadedBe.length === 0 || loadedTitle.length === 0 ||
      !document.fonts.check(`${fontSpec.weight} 40px "${fontSpec.family}"`) ||
      !document.fonts.check(`700 40px "Be Vietnam Pro"`)
    ) {
      throw new Error(message);
    }
  } catch {
    throw new Error(message);
  }
}

/** Khung nền mẫu (viền + rồng + cuốn thư + câu đối); không tải được thì vẽ không khung. */
function loadFrameImage(): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = '/images/print-frame.webp';
  });
}

export interface PosterRenderResult {
  canvas: HTMLCanvasElement;
  /** Nhãn phạm vi lưu vào lịch sử ấn bản. */
  label: string;
  width: number;
  height: number;
  /** Có yêu cầu in mã QR nhưng không có chỗ trống nên đã bỏ qua. */
  qrSkipped?: boolean;
}

/** Canvas khổ tranh đã kiểm vẽ được, hệ toạ độ mm, đã tô nền giấy + khung. */
async function preparePosterCanvas(opts?: PosterOptions) {
  const PX = POSTER_MM.pxPerMm; // 4px/mm
  const scale = opts?.targetWidth ? opts.targetWidth / POSTER_FULL_PX.w : 1;
  const { canvas, ctx } = createCheckedCanvas(
    Math.ceil(POSTER_FULL_PX.w * scale),
    Math.ceil(POSTER_FULL_PX.h * scale),
  );
  ctx.scale(scale * PX, scale * PX); // từ đây vẽ theo mm
  ctx.fillStyle = COLORS.parchment;
  ctx.fillRect(0, 0, POSTER_MM.w, POSTER_MM.h);
  const frameImg = await loadFrameImage();
  if (frameImg) ctx.drawImage(frameImg, 0, 0, POSTER_MM.w, POSTER_MM.h);
  return { canvas, ctx, frameImg };
}

export async function renderPosterCanvas(members: Member[], opts?: PosterOptions): Promise<PosterRenderResult> {
  const layout = layoutPoster(members, choosePosterOptions(members));
  await ensurePosterFonts(layout.font);
  const { canvas, ctx, frameImg } = await preparePosterCanvas(opts);
  // Ông nhiều vợ: số ①②③ trước tên các bà và tên con (chỉ vẽ, bố cục giữ nguyên).
  const qr = drawPoster(ctx, layout, members, frameImg, new Date().toLocaleDateString('vi-VN'), opts, opts?.qrUrl, soNhieuVo(members));
  assertCanvasPainted(canvas, ctx);
  return {
    canvas,
    label: 'Cả cây — phả đồ trực quan (120×240 cm)',
    width: canvas.width,
    height: canvas.height,
    ...(opts?.qrUrl && !qr ? { qrSkipped: true } : {}),
  };
}

// --- "Xuất bản in gia phả" hàng ngang nhà thờ họ (lệnh CL 012) -------------
// Mỗi đời một hàng ngang trải khổ, đường nối mỗi nhà một tầng riêng đỏ/xanh
// xen kẽ, không chồng/đè ô/chữ. Phương án cỡ chữ chọn theo bảng bước 5 lệnh 012.

export function chooseRowOptions(members: Member[]): RowLayoutOptions {
  const m = measureRowPosterCached(members);
  if (!m.chosen) {
    // Phả đồ trực quan xếp chồng anh em không con nên đôi khi vừa trong khi
    // bản hàng ngang không vừa (vd một chi 637 người, 8 đời) — đo để chỉ đường.
    // Tốn khoảng 0,1 giây cho mỗi 1.000 người, kết quả được nhớ lại.
    let posterKindFits = false;
    try {
      posterKindFits = Boolean(measurePosterCached(members).chosenKey);
    } catch {
      posterKindFits = false;
    }
    const best = leastOverflow(m.rows.map((r) => ({ ...r, heightIsMin: r.widthOnly })));
    throw new Error(tooBigMessage(members, best, 'hard', posterKindFits));
  }
  return m.chosen;
}

/**
 * Dòng thông tin kỹ thuật của phương án in — chỉ để Admin xem trong hộp thoại
 * (không in lên tranh, lệnh 012 bước 6).
 */
export function hardPrintPlanInfo(members: Member[]): string {
  const m = measureRowPosterCached(members);
  const row = m.rows.find((r) => r.key === m.chosenKey);
  const cm = (v: number) => v.toFixed(1).replace('.', ',');
  if (!row) return `${PRINT_KIND_TITLES.hard} • không vừa khổ 120×240 cm`;
  const family = POSTER_FONTS[row.font].family;
  return `${PRINT_KIND_TITLES.hard} • Chữ: ${family} • chữ nhỏ nhất: tên cao ${cm(row.minMainCap)} mm, dòng phụ cao ${cm(row.minSubCap)} mm • ${row.crossings} chỗ đường nối cắt nhau (khác màu)`;
}

export async function renderHardPrintCanvas(members: Member[], opts?: PosterOptions): Promise<PosterRenderResult> {
  const layout = layoutRowPoster(members, chooseRowOptions(members));
  // Font chưa tải được thì báo lỗi, không vẽ font dự phòng (lệnh 012 bước 6).
  await ensurePosterFonts(layout.font);
  const { canvas, ctx, frameImg } = await preparePosterCanvas(opts);
  const qr = drawRowPoster(ctx, layout, members, frameImg, new Date().toLocaleDateString('vi-VN'), opts, opts?.qrUrl, soNhieuVo(members));
  assertCanvasPainted(canvas, ctx);
  return {
    canvas,
    label: 'Cả cây — bản in hàng ngang (120×240 cm)',
    width: canvas.width,
    height: canvas.height,
    ...(opts?.qrUrl && !qr ? { qrSkipped: true } : {}),
  };
}
