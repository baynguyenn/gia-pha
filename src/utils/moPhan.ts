/**
 * Mộ phần: kiểm và đổi ô "Vị trí" thành đường dẫn bản đồ. Cùng quy tắc với
 * hàm public.save_member_grave trong supabase/schema.sql (database kiểm
 * lại, ở đây chỉ để báo lỗi ngay khi gõ).
 */
import type { Member } from '../types/genealogy';
import { matchesQuery } from './search';

export interface MemberGrave {
  member_id: string;
  noi_an_tang: string;
  vi_tri: string;
  ghi_chu: string;
  /** Đường dẫn ảnh mộ trong kho riêng: <member_id>/mo-....jpg (tối đa 6). */
  anh: string[];
  updated_by: string;
  updated_at: string;
}

/** Mỗi mộ giữ tối đa bấy nhiêu ảnh (database kiểm lại). */
export const MO_ANH_TOI_DA = 6;

/** Đường dẫn ảnh mộ mới; database chỉ nhận dạng <member_id>/mo-<chữ, số, . _ ->. */
export function gravePhotoPath(memberId: string, now = Date.now(), rand = Math.random()): string {
  const tail = Math.floor(rand * 36 ** 6)
    .toString(36)
    .padStart(6, '0');
  return `${memberId}/mo-${now.toString(36)}-${tail}.jpg`;
}

/** Hàng đọc từ database (bản cũ chưa có cột anh) thành MemberGrave đủ trường. */
export function toMemberGrave(row: Record<string, unknown>): MemberGrave {
  const str = (v: unknown) => (typeof v === 'string' ? v : '');
  return {
    member_id: str(row.member_id),
    noi_an_tang: str(row.noi_an_tang),
    vi_tri: str(row.vi_tri),
    ghi_chu: str(row.ghi_chu),
    anh: Array.isArray(row.anh) ? row.anh.filter((x): x is string => typeof x === 'string' && x !== '') : [],
    updated_by: str(row.updated_by),
    updated_at: str(row.updated_at),
  };
}

/** Mộ còn thông tin gì để giữ (chữ hoặc ảnh). */
export function graveHasContent(g: Pick<MemberGrave, 'noi_an_tang' | 'vi_tri' | 'ghi_chu' | 'anh'>): boolean {
  return Boolean(g.noi_an_tang.trim() || g.vi_tri.trim() || g.ghi_chu.trim() || g.anh.length);
}

const COORD_RE = /^(-?\d{1,2}(?:\.\d+)?)\s*,\s*(-?\d{1,3}(?:\.\d+)?)$/;
const MAPS_LINK_RE =
  /^https:\/\/(maps\.app\.goo\.gl\/|goo\.gl\/maps\/|(www\.)?google\.com(\.vn)?\/maps|maps\.google\.com(\.vn)?\/)[^\s<>"]*$/;

export function parseCoords(viTri: string): { lat: number; lng: number } | null {
  const m = viTri.trim().match(COORD_RE);
  if (!m) return null;
  const lat = Number(m[1]);
  const lng = Number(m[2]);
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) return null;
  return { lat, lng };
}

/** '' = hợp lệ (kể cả ô trống); còn lại là câu báo lỗi cho người dùng. */
export function viTriError(viTri: string): string {
  const v = viTri.trim();
  if (!v) return '';
  if (COORD_RE.test(v)) {
    return parseCoords(v) ? '' : 'Tọa độ không đúng: vĩ độ từ -90 đến 90, kinh độ từ -180 đến 180.';
  }
  if (v.length <= 500 && MAPS_LINK_RE.test(v)) return '';
  return 'Ô Vị trí chỉ nhận tọa độ (ví dụ 21.0285, 105.8542) hoặc đường dẫn chép từ Google Maps.';
}

/** Đường dẫn mở bản đồ; '' khi chưa có vị trí hợp lệ. */
export function mapUrl(viTri: string): string {
  const v = viTri.trim();
  const c = parseCoords(v);
  if (c) return `https://www.google.com/maps/search/?api=1&query=${c.lat},${c.lng}`;
  return viTriError(v) === '' ? v : '';
}

/** Chỉ đường từ chỗ đang đứng tới mộ (chỉ khi có tọa độ). */
export function directionsUrl(viTri: string): string {
  const c = parseCoords(viTri);
  return c ? `https://www.google.com/maps/dir/?api=1&destination=${c.lat},${c.lng}` : '';
}

export function formatCoords(lat: number, lng: number): string {
  return `${lat.toFixed(6)}, ${lng.toFixed(6)}`;
}

/** Câu lỗi tiếng Việt từ lỗi của hàm database (database viết không dấu). */
export function graveErrorMessage(raw: string): string {
  if (/Chi Admin hoac truong chi/i.test(raw)) return 'Chỉ Admin hoặc trưởng chi được sửa mộ phần.';
  if (/toi da 6 anh/i.test(raw)) return `Mỗi mộ giữ tối đa ${MO_ANH_TOI_DA} ảnh. Xóa bớt ảnh cũ rồi thêm.`;
  if (/Anh mo phai la file/i.test(raw)) return 'Ảnh chưa tải lên được kho ảnh. Hãy thử lại.';
  if (/khong thuoc chi/i.test(raw)) return 'Người này không thuộc chi của bạn.';
  if (/Khong co nguoi nay/i.test(raw)) return 'Không tìm thấy người này trên cây.';
  if (/Toa do/i.test(raw) || /Vi tri mo phan/i.test(raw)) return viTriError('x');
  if (/save_member_grave|set_grave_photos|member_graves|function .* does not exist|schema cache/i.test(raw)) {
    return 'Máy chủ chưa có phần Mộ phần. Admin cần chạy lại supabase/schema.sql trên Supabase.';
  }
  return raw || 'Chưa lưu được, vui lòng thử lại.';
}

export const isDeceased = (m: Pick<Member, 'trang_thai'>): boolean => m.trang_thai !== 'con_song';

export interface GraveGroup {
  place: string;
  rows: { member: Member; grave: MemberGrave }[];
}

/**
 * Danh sách đi tảo mộ: gom người đã có thông tin mộ theo nơi an táng (cùng
 * nghĩa trang thì đi một chuyến), nơi nhiều mộ lên trước; trong nhóm sắp
 * theo đời rồi thứ tự.
 */
export function groupGravesByPlace(
  members: Member[],
  graves: Map<string, MemberGrave>,
  query = '',
): GraveGroup[] {
  const byPlace = new Map<string, GraveGroup>();
  for (const m of members) {
    const g = graves.get(m.id);
    if (!g) continue;
    if (query && !matchesQuery(query, m.ho_ten, m.ten_khac, g.noi_an_tang, g.ghi_chu)) continue;
    const place = g.noi_an_tang.trim() || 'Chưa ghi nơi an táng';
    const key = place.toLocaleLowerCase('vi');
    if (!byPlace.has(key)) byPlace.set(key, { place, rows: [] });
    byPlace.get(key)!.rows.push({ member: m, grave: g });
  }
  const groups = [...byPlace.values()];
  for (const gr of groups) {
    gr.rows.sort((a, b) => a.member.doi - b.member.doi || (a.member.thu_tu ?? 0) - (b.member.thu_tu ?? 0));
  }
  return groups.sort((a, b) => b.rows.length - a.rows.length || a.place.localeCompare(b.place, 'vi'));
}

/** Người đã mất chưa có thông tin mộ, sắp theo đời. */
export function missingGraves(members: Member[], graves: Map<string, MemberGrave>, query = ''): Member[] {
  return members
    .filter((m) => isDeceased(m) && !graves.has(m.id))
    .filter((m) => !query || matchesQuery(query, m.ho_ten, m.ten_khac))
    .sort((a, b) => a.doi - b.doi || (a.thu_tu ?? 0) - (b.thu_tu ?? 0));
}

/** Văn bản thuần để chép gửi Zalo trước buổi tảo mộ. */
export function gravesToText(groups: GraveGroup[]): string {
  const lines: string[] = ['DANH SÁCH MỘ PHẦN'];
  for (const gr of groups) {
    lines.push('', `${gr.place} (${gr.rows.length} mộ)`);
    for (const { member, grave } of gr.rows) {
      const parts = [`- ${member.ho_ten} (đời ${member.doi})`];
      if (grave.ghi_chu.trim()) parts.push(grave.ghi_chu.trim());
      const url = mapUrl(grave.vi_tri);
      if (url) parts.push(url);
      lines.push(parts.join(' — '));
    }
  }
  return lines.join('\n');
}
