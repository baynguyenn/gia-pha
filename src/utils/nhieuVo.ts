// Một ông nhiều vợ: đánh số các bà ①②③ và ghi con của bà nào.
//
// - Chỉ đánh số khi chồng có từ 2 vợ trở lên (một vợ thì không cần).
// - Số của bà là thứ tự vợ (`thu_tu`) khi mọi bà đều có thứ tự > 0 và không
//   trùng nhau; thiếu hay trùng thì đếm 1, 2, 3… theo thứ tự xếp trên cây
//   (thu_tu, rồi mã), để số trên cây luôn liền nhau và không trùng.
// - Con mang số của mẹ khi bố có từ 2 vợ và mẹ (`id_me`) là một trong các bà.
import type { LoaiVo, Member } from '../types/genealogy';

/** Chuẩn hóa loại vợ: lạ thì coi như chưa ghi. */
export function chuanLoaiVo(v: unknown): LoaiVo {
  const s = String(v ?? '').trim();
  return s === 'ke' || s === 'le' ? s : '';
}

export const LOAI_VO_LIST: LoaiVo[] = ['', 'ke', 'le'];

export const LOAI_VO_INFO: Record<LoaiVo, { label: string; ngan: string; moTa: string }> = {
  '': { label: 'Vợ cả, hoặc chưa rõ', ngan: '', moTa: '' },
  ke: {
    label: 'Vợ kế',
    ngan: 'Vợ kế',
    moTa: 'Lấy sau khi bà trước mất hoặc đã thôi; vẫn là vợ chính, con xét con trưởng như con vợ cả.',
  },
  le: {
    label: 'Vợ lẽ (vợ thứ)',
    ngan: 'Vợ lẽ',
    moTa: 'Lấy khi bà cả còn; con trai bà xét con trưởng sau con trai các bà vợ chính.',
  },
};

/** Các vợ của từng chồng (theo id_chong), xếp như trên cây: thu_tu, rồi mã. */
export function voTheoChong(members: Member[]): Map<string, Member[]> {
  const out = new Map<string, Member[]>();
  for (const m of members) {
    if (m.vai_tro !== 'vo_dau' || !m.id_chong) continue;
    const list = out.get(m.id_chong);
    if (list) list.push(m);
    else out.set(m.id_chong, [m]);
  }
  for (const list of out.values()) list.sort((a, b) => a.thu_tu - b.thu_tu || a.id.localeCompare(b.id));
  return out;
}

export interface SoNhieuVo {
  /** id bà vợ → số (chỉ các bà của chồng có từ 2 vợ). */
  soVo: Map<string, number>;
  /** id người con → số của mẹ (chỉ khi bố có từ 2 vợ và đã ghi mẹ là một bà). */
  soMe: Map<string, number>;
}

export function soNhieuVo(members: Member[]): SoNhieuVo {
  const soVo = new Map<string, number>();
  const wives = voTheoChong(members);
  for (const list of wives.values()) {
    if (list.length < 2) continue;
    const thuTu = list.map((w) => Number(w.thu_tu));
    const dungThuTu = thuTu.every((n) => Number.isInteger(n) && n > 0) && new Set(thuTu).size === thuTu.length;
    list.forEach((w, i) => soVo.set(w.id, dungThuTu ? thuTu[i] : i + 1));
  }
  const soMe = new Map<string, number>();
  for (const m of members) {
    if (!m.id_bo || !m.id_me) continue;
    const list = wives.get(m.id_bo);
    if (!list || list.length < 2) continue;
    const so = soVo.get(m.id_me);
    if (so !== undefined && list.some((w) => w.id === m.id_me)) soMe.set(m.id, so);
  }
  return { soVo, soMe };
}

const TEN_SO = ['', 'cả', 'hai', 'ba', 'tư', 'năm', 'sáu', 'bảy', 'tám', 'chín', 'mười'];

/** "bà cả", "bà hai", "bà ba"… (số lớn hơn 10 thì "bà 11"). */
export function tenBa(so: number): string {
  return `bà ${TEN_SO[so] ?? String(so)}`;
}

/**
 * Hạng của mẹ một người con khi tìm con trưởng: con vợ cả trước, rồi con vợ
 * hai… Bố một vợ (hoặc nối theo mẹ) thì mọi con cùng hạng 0. Bố từ 2 vợ mà
 * con chưa ghi mẹ (hoặc ghi mẹ không phải vợ của bố) thì cũng hạng 0, xét
 * theo thứ tự con cùng với con vợ cả: chỉ người đã ghi rõ là con bà sau mới
 * bị xếp sau. Dữ liệu ghi mẹ còn dở thì sao con trưởng không nhảy sang người
 * khác chỉ vì thiếu dữ liệu; cảnh báo "Con chưa gán mẹ" nhắc ghi cho đủ.
 */
export function hangMe(child: Member, wivesOfFather: Member[] | undefined): number {
  if (!wivesOfFather || wivesOfFather.length < 2) return 0;
  // Vợ lẽ xếp sau mọi bà vợ chính (vợ cả, vợ kế, bà chưa ghi loại), mỗi nhóm
  // giữ thứ tự vợ như trên cây.
  const xep = [
    ...wivesOfFather.filter((w) => chuanLoaiVo(w.loai_vo) !== 'le'),
    ...wivesOfFather.filter((w) => chuanLoaiVo(w.loai_vo) === 'le'),
  ];
  const i = xep.findIndex((w) => w.id === child.id_me);
  return i >= 0 ? i : 0;
}
