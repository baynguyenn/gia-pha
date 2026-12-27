/**
 * Các cụ cao tuổi: danh sách mừng thọ theo năm (tuổi âm) và danh sách các cụ
 * cần ghi lời kể trước khi quá muộn. Chỉ tính từ dữ liệu đã có trên cây
 * (năm sinh, còn sống), bài kể và ghi âm.
 */
import type { Member, MemberMedia, MemberStory } from '../types/genealogy';
import { canChiNam } from './vanKhan';

export interface NamSinh {
  nam: number;
  /** Năm sinh ghi kèm "?", "khoảng", "~"…: tuổi có thể lệch. */
  chuaChac: boolean;
}

/** Đọc năm sinh từ ô nam_sinh ("1947", "12/3/1947", "khoảng 1947", "1947?"). */
export function docNamSinh(text: string): NamSinh | null {
  const t = String(text ?? '');
  const m = /\b(1[5-9]\d{2}|20\d{2})\b/.exec(t);
  if (!m) return null;
  const chuaChac = /\?|~|khoảng|khoang|chừng|tầm|ước|\bk\.\s*\d/i.test(t);
  return { nam: Number(m[1]), chuaChac };
}

/** Tuổi âm (tuổi mụ) trong năm `nam`: tính cả năm sinh, như cách tính mừng thọ. */
export function tuoiAm(namSinh: number, nam: number): number {
  return nam - namSinh + 1;
}

/** Tên gọi các mốc tròn chục. Các mốc 65, 75… chỉ ghi số tuổi. */
const TEN_MOC: Record<number, string> = {
  60: 'lục tuần',
  70: 'thất tuần',
  80: 'bát tuần',
  90: 'cửu tuần',
  100: 'bách tuế',
};

/** "Thọ 80 tuổi (bát tuần)", "Thọ 75 tuổi", "Thọ 103 tuổi". */
export function nhanMocTho(tuoi: number): string {
  const ten = TEN_MOC[tuoi];
  return `Thọ ${tuoi} tuổi${ten ? ` (${ten})` : ''}`;
}

export interface TuyChonMungTho {
  /** Tuổi bắt đầu mừng thọ theo lệ họ: 60 hoặc 70 (mặc định 70). */
  tuTuoi: number;
  /** true: chỉ các mốc 5 năm (70, 75, 80…), từ 100 tuổi năm nào cũng mừng; false: mọi cụ từ tuTuoi. */
  chiMoc: boolean;
}

export const MUNG_THO_MAC_DINH: TuyChonMungTho = { tuTuoi: 70, chiMoc: true };

export function laMocTho(tuoi: number, opt: TuyChonMungTho): boolean {
  if (tuoi < opt.tuTuoi) return false;
  if (!opt.chiMoc || tuoi >= 100) return true;
  return tuoi % 5 === 0;
}

export interface CuCaoTuoi {
  member: Member;
  namSinh: NamSinh;
  tuoi: number;
  /** "con cụ MẪU VĂN A", "vợ cụ MẪU VĂN B" (để phân biệt người trùng tên). */
  quanHe: string;
}

function quanHeCua(m: Member, byId: Map<string, Member>): string {
  if (m.vai_tro === 'vo_dau') {
    const chong = byId.get(m.id_chong);
    return chong ? `vợ cụ ${chong.ho_ten}` : '';
  }
  const cha = byId.get(m.id_bo);
  if (!cha) return '';
  return `${m.gioi_tinh === 'Nu' ? 'con gái' : 'con'} ${cha.vai_tro === 'con_gai' ? 'bà' : 'cụ'} ${cha.ho_ten}`;
}

function sapXepCu(a: CuCaoTuoi, b: CuCaoTuoi): number {
  return b.tuoi - a.tuoi || a.member.doi - b.member.doi || a.member.ho_ten.localeCompare(b.member.ho_ten, 'vi');
}

/** Người còn sống, đọc được năm sinh, tuổi âm trong năm `nam` từ `tuTuoi` trở lên. */
export function cacCuConSong(members: Member[], nam: number, tuTuoi: number): CuCaoTuoi[] {
  const byId = new Map(members.map((m) => [m.id, m]));
  const out: CuCaoTuoi[] = [];
  for (const m of members) {
    if (m.trang_thai !== 'con_song') continue;
    const ns = docNamSinh(m.nam_sinh);
    if (!ns) continue;
    const tuoi = tuoiAm(ns.nam, nam);
    // Quá 110 tuổi mà còn ghi "còn sống" thường là dữ liệu chưa cập nhật.
    if (tuoi < tuTuoi || tuoi > 110) continue;
    out.push({ member: m, namSinh: ns, tuoi, quanHe: quanHeCua(m, byId) });
  }
  return out.sort(sapXepCu);
}

export function danhSachMungTho(members: Member[], nam: number, opt: TuyChonMungTho = MUNG_THO_MAC_DINH): CuCaoTuoi[] {
  return cacCuConSong(members, nam, opt.tuTuoi).filter((c) => laMocTho(c.tuoi, opt));
}

/**
 * Người còn sống mà chưa đọc được năm sinh, đời cao trước: cần hỏi thêm để
 * không sót cụ nào khi mừng thọ.
 */
export function thieuNamSinh(members: Member[]): Member[] {
  return members
    .filter((m) => m.trang_thai === 'con_song' && !docNamSinh(m.nam_sinh))
    .sort((a, b) => a.doi - b.doi || a.ho_ten.localeCompare(b.ho_ten, 'vi'));
}

/** Quá 110 tuổi mà còn ghi "còn sống": có thể đã mất mà chưa cập nhật. */
export function nghiDaMat(members: Member[], nam: number): Member[] {
  return members.filter((m) => {
    if (m.trang_thai !== 'con_song') return false;
    const ns = docNamSinh(m.nam_sinh);
    return Boolean(ns && tuoiAm(ns.nam, nam) > 110);
  });
}

/**
 * Năm mặc định cho danh sách mừng thọ: lễ thường làm dịp Tết, đầu xuân, nên
 * từ tháng 10 trở đi tính sẵn cho năm tới.
 */
export function namMungThoMacDinh(today: Date): number {
  return today.getMonth() >= 9 ? today.getFullYear() + 1 : today.getFullYear();
}

export function tenNam(nam: number): string {
  return `năm ${nam} (${canChiNam(nam)})`;
}

/** Danh sách chữ để chép gửi Zalo hoặc đọc ở buổi lễ. */
export function chuMungTho(list: CuCaoTuoi[], nam: number, tenHo: string): string {
  const dau = `Danh sách các cụ mừng thọ ${tenNam(nam)}${tenHo ? ` — họ ${tenHo}` : ''}`;
  if (list.length === 0) return `${dau}\n(Chưa có cụ nào đến mốc thọ.)`;
  const dong = list.map((c, i) => {
    const sinh = `sinh ${c.namSinh.nam}${c.namSinh.chuaChac ? ' (chưa chắc)' : ''}`;
    return `${i + 1}. ${c.member.ho_ten} — ${nhanMocTho(c.tuoi)}, ${sinh}${c.quanHe ? `, ${c.quanHe}` : ''}`;
  });
  return [dau, '', ...dong, '', '(Tuổi tính theo tuổi âm: năm nay trừ năm sinh, cộng 1.)'].join('\n');
}

/** Mô tả sẵn cho sự kiện "Mừng thọ" tạo từ danh sách (tối đa 5000 ký tự như database). */
export function moTaSuKienMungTho(list: CuCaoTuoi[]): string {
  const dong = list.map((c, i) => `${i + 1}. ${c.member.ho_ten} — ${nhanMocTho(c.tuoi)}`);
  const text = ['Các cụ mừng thọ:', ...dong].join('\n');
  return text.length > 5000 ? `${text.slice(0, 4990)}\n…` : text;
}

// ===================== Ghi lời các cụ =====================

export interface CuCanGhiLoi extends CuCaoTuoi {
  soBai: number;
  soGhiAm: number;
}

/**
 * Các cụ còn sống từ `tuTuoi` tuổi (tuổi âm năm `nam`), kèm số bài kể, số
 * ghi âm. Cụ chưa có gì lên đầu, rồi cụ nhiều tuổi hơn.
 */
export function danhSachGhiLoi(
  members: Member[],
  stories: Pick<MemberStory, 'member_id' | 'audio_url'>[],
  media: Pick<MemberMedia, 'member_id' | 'kind'>[],
  nam: number,
  tuTuoi: number,
): CuCanGhiLoi[] {
  const soBai = new Map<string, number>();
  const soGhiAm = new Map<string, number>();
  for (const s of stories) {
    soBai.set(s.member_id, (soBai.get(s.member_id) ?? 0) + 1);
    if (s.audio_url) soGhiAm.set(s.member_id, (soGhiAm.get(s.member_id) ?? 0) + 1);
  }
  for (const x of media) {
    if (x.kind === 'audio') soGhiAm.set(x.member_id, (soGhiAm.get(x.member_id) ?? 0) + 1);
  }
  return cacCuConSong(members, nam, tuTuoi)
    .map((c) => ({ ...c, soBai: soBai.get(c.member.id) ?? 0, soGhiAm: soGhiAm.get(c.member.id) ?? 0 }))
    .sort((a, b) => Number(a.soBai + a.soGhiAm > 0) - Number(b.soBai + b.soGhiAm > 0) || sapXepCu(a, b));
}

export function moTaDaGhi(c: Pick<CuCanGhiLoi, 'soBai' | 'soGhiAm'>): string {
  if (c.soBai === 0 && c.soGhiAm === 0) return 'Chưa ghi lời kể nào';
  const parts: string[] = [];
  if (c.soBai > 0) parts.push(`${c.soBai} bài kể`);
  if (c.soGhiAm > 0) parts.push(`${c.soGhiAm} ghi âm`);
  return `Đã có ${parts.join(', ')}`;
}

/** Câu hỏi gợi ý khi ngồi nghe các cụ kể, chia theo chủ đề. */
export const CAU_HOI_GHI_LOI: { chuDe: string; cauHoi: string[] }[] = [
  {
    chuDe: 'Gốc gác',
    cauHoi: [
      'Cụ sinh năm nào, ở đâu? Bố mẹ, ông bà của cụ tên gì, làm nghề gì?',
      'Quê gốc của họ mình ở đâu? Ai là người đầu tiên về đây lập nghiệp?',
      'Nhà thờ họ dựng từ bao giờ, ai góp công? Có đổi chỗ, tu sửa lần nào?',
    ],
  },
  {
    chuDe: 'Cuộc đời của cụ',
    cauHoi: [
      'Hồi nhỏ cụ sống thế nào, đi học ở đâu, chơi với ai?',
      'Cụ làm nghề gì? Có chuyện vui, chuyện khó nào cụ nhớ nhất?',
      'Thời chiến tranh, đói kém, nhà mình sống ra sao? Ai đi bộ đội, ai ở lại?',
      'Cụ gặp cụ ông (cụ bà) thế nào, cưới năm nào, ở đâu?',
    ],
  },
  {
    chuDe: 'Các đời trước và họ hàng',
    cauHoi: [
      'Các đời trước có ai đỗ đạt, có công với làng nước, hay có chuyện gì con cháu nên biết?',
      'Các chi trong họ tách ra từ đời nào, ở những đâu?',
      'Ngày giỗ các cụ đời trên là ngày nào? Mộ các cụ ở đâu, đã cải táng chưa?',
      'Ngày xưa họ mình giỗ Tổ, chia phần, cúng tế thế nào? Có lệ gì riêng?',
    ],
  },
  {
    chuDe: 'Lời dặn',
    cauHoi: [
      'Cụ muốn dặn con cháu điều gì?',
      'Có câu ca, bài hát, món ăn, nghề nào của nhà mình cụ muốn con cháu giữ lại?',
    ],
  },
];

export const MEO_GHI_LOI: string[] = [
  'Ghi âm bằng điện thoại (ứng dụng Ghi âm có sẵn), để máy gần cụ, chỗ yên tĩnh.',
  'Mỗi lần chỉ 15–30 phút, hỏi từ từ, để cụ kể theo ý cụ; lần sau hỏi tiếp.',
  'Đầu bản ghi nói rõ: hôm nay ngày nào, ai hỏi, đang nghe cụ nào kể.',
  'Gửi tệp ghi âm cho trưởng chi hoặc Admin để đưa vào mục "Ký ức & lời kể" của cụ.',
];

/** Chữ để chép gửi Zalo cho cháu đi ghi. */
export function chuCauHoi(tenCu?: string): string {
  const dau = tenCu ? `Câu hỏi gợi ý khi nghe cụ ${tenCu} kể chuyện` : 'Câu hỏi gợi ý khi nghe các cụ kể chuyện';
  const phan = CAU_HOI_GHI_LOI.map((p) => [`${p.chuDe}:`, ...p.cauHoi.map((q) => `- ${q}`)].join('\n'));
  const meo = ['Mẹo:', ...MEO_GHI_LOI.map((x) => `- ${x}`)].join('\n');
  return [dau, '', ...phan.flatMap((x) => [x, '']), meo].join('\n');
}
