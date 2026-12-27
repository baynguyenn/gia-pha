/**
 * Con nuôi, con thừa tự, con riêng (12/2026).
 *
 * Trên cây, người con vẫn treo dưới id_bo (bố nuôi dưỡng / cha dượng) như mọi
 * người con khác; cột loai_con cho biết quan hệ thật:
 *   - ''       con đẻ.
 *   - 'thua_tu' con thừa tự: nhận về để nối dõi, lo việc thờ cúng (thường là
 *              con của anh em). id_bo là bố nhận, id_bo_de là bố đẻ.
 *   - 'nuoi'   con nuôi. id_bo / id_me là bố mẹ nuôi, id_bo_de là bố (mẹ) đẻ
 *              nếu có trên cây.
 *   - 'rieng'  con riêng của vợ (với chồng trước). id_bo là cha dượng, id_me
 *              là mẹ đẻ.
 *
 * Máu mủ (Trước khi cưới) tính theo bố mẹ đẻ; con trưởng: con đẻ trước, rồi
 * con thừa tự, rồi con nuôi; con riêng của vợ không tính con trưởng.
 */
import type { LoaiCon, Member } from '../types/genealogy';

export const LOAI_CON_LIST: LoaiCon[] = ['', 'thua_tu', 'nuoi', 'rieng'];

export const LOAI_CON_INFO: Record<LoaiCon, { label: string; ngan: string; moTa: string }> = {
  '': { label: 'Con đẻ', ngan: '', moTa: 'Con đẻ của bố (mẹ) ghi trên cây.' },
  thua_tu: {
    label: 'Con thừa tự',
    ngan: 'Thừa tự',
    moTa: 'Nhận về để nối dõi, lo việc thờ cúng (thường là con của anh em). Ghi thêm bố đẻ nếu có trên cây.',
  },
  nuoi: { label: 'Con nuôi', ngan: 'Con nuôi', moTa: 'Ghi thêm bố (mẹ) đẻ nếu có trên cây.' },
  rieng: {
    label: 'Con riêng của vợ',
    ngan: 'Con riêng',
    moTa: 'Con của vợ với chồng trước: bố ghi trên cây là cha dượng, mẹ là mẹ đẻ.',
  },
};

export function chuanLoaiCon(v: unknown): LoaiCon {
  const s = String(v ?? '').trim();
  return s === 'nuoi' || s === 'thua_tu' || s === 'rieng' ? s : '';
}

/** Có ghi bố đẻ được không (con nuôi, con thừa tự). */
export const coBoDe = (loai: LoaiCon | undefined) => loai === 'nuoi' || loai === 'thua_tu';

/**
 * Thứ bậc khi xét con trưởng: con đẻ 0, thừa tự 1, con nuôi 2. Con riêng
 * của vợ không phải con của bố: null (không xét).
 */
export function hangLoaiCon(m: Pick<Member, 'loai_con'>): number | null {
  const l = chuanLoaiCon(m.loai_con);
  if (l === 'rieng') return null;
  return l === 'thua_tu' ? 1 : l === 'nuoi' ? 2 : 0;
}

/**
 * Mã bố mẹ ĐẺ có trên cây (để tính máu mủ). Con đẻ: id_bo, id_me. Con nuôi,
 * thừa tự: id_bo_de (nếu có). Con riêng của vợ: id_me.
 */
export function boMeDeIds(m: Member): string[] {
  const l = chuanLoaiCon(m.loai_con);
  const ids = l === '' ? [m.id_bo, m.id_me] : l === 'rieng' ? [m.id_me] : [m.id_bo_de];
  return [...new Set(ids.filter((id): id is string => Boolean(id) && id !== m.id))];
}

/** Bố mẹ nuôi dưỡng không cùng máu: con nuôi, thừa tự (bố mẹ nuôi); con riêng (cha dượng). */
export function boMeNuoiDuong(m: Member): { id: string; vai: 'bo_nuoi' | 'me_nuoi' | 'cha_duong' }[] {
  const l = chuanLoaiCon(m.loai_con);
  if (l === 'nuoi' || l === 'thua_tu') {
    const out: { id: string; vai: 'bo_nuoi' | 'me_nuoi' }[] = [];
    if (m.id_bo && m.id_bo !== m.id) out.push({ id: m.id_bo, vai: 'bo_nuoi' });
    if (m.id_me && m.id_me !== m.id && m.id_me !== m.id_bo) out.push({ id: m.id_me, vai: 'me_nuoi' });
    return out;
  }
  if (l === 'rieng' && m.id_bo && m.id_bo !== m.id) return [{ id: m.id_bo, vai: 'cha_duong' }];
  return [];
}

/** Con đẻ đã làm con nuôi / thừa tự nhà khác, theo mã bố (mẹ) đẻ. */
export function conDaChoDi(members: Member[]): Map<string, Member[]> {
  const map = new Map<string, Member[]>();
  for (const m of members) {
    if (!m.id_bo_de || !coBoDe(m.loai_con)) continue;
    const list = map.get(m.id_bo_de) ?? [];
    list.push(m);
    map.set(m.id_bo_de, list);
  }
  for (const list of map.values()) list.sort((a, b) => (a.thu_tu || 99) - (b.thu_tu || 99));
  return map;
}

/**
 * Câu ngắn nói quan hệ của người con với bố trên cây, vd "con thừa tự của ông
 * B (con đẻ ông A)". Con đẻ: ''. `ten` trả tên hiển thị của một người.
 */
export function moTaLoaiCon(m: Member, byId: Map<string, Member>, ten: (x: Member) => string = (x) => x.ho_ten): string {
  const l = chuanLoaiCon(m.loai_con);
  if (!l) return '';
  const bo = m.id_bo ? byId.get(m.id_bo) : undefined;
  const de = m.id_bo_de ? byId.get(m.id_bo_de) : undefined;
  const xung = (p: Member) => (p.vai_tro === 'con_gai' || p.gioi_tinh === 'Nu' ? 'bà' : 'ông');
  const boText = bo ? ` ${xung(bo)} ${ten(bo)}` : '';
  if (l === 'rieng') return `con riêng của vợ${boText ? `, cha dượng là${boText}` : ''}`;
  const dau = l === 'thua_tu' ? 'con thừa tự' : 'con nuôi';
  return `${dau}${boText ? ` của${boText}` : ''}${de ? ` (con đẻ ${xung(de)} ${ten(de)})` : ''}`;
}
