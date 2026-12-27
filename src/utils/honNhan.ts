/**
 * Kiểm tra trước khi cưới: hai người có họ với nhau trên gia phả không.
 *
 * - Hai người cùng có trên cây: tìm tổ chung gần nhất, đếm đời hai bên
 *   (tổ chung là đời 1, như Luật Hôn nhân và gia đình 2014, Điều 3 khoản 18),
 *   xét cấm kết hôn theo Điều 5 khoản 2 điểm d (trực hệ, ba đời, cha mẹ nuôi
 *   với con nuôi, thông gia trực hệ, mẹ kế/cha dượng) và theo lệ họ (Admin
 *   đặt số đời).
 * - Máu mủ tính theo bố mẹ ĐẺ (utils/loaiCon.ts): con nuôi, con thừa tự đi
 *   lên theo bố đẻ (id_bo_de), con riêng của vợ đi lên theo mẹ. Nếu theo cây
 *   (tính cả bố mẹ nuôi) thì gần hơn, nêu thêm để gia đình hỏi ý các cụ.
 * - Người kia không có trên cây: dò tên bố mẹ, ông bà của người ấy trong gia
 *   phả (tên người, tên khác, thông tin chồng của con gái trong họ) rồi xét
 *   như trên qua người trùng tên. Thông tin người ấy chỉ tính trên máy,
 *   không lưu, không gửi đi đâu.
 * - Nhắc ghi con cháu bên ngoại: con gái trong họ (và con của họ) đã lớn
 *   hoặc đã lấy chồng mà chưa ghi con, vì người chưa ghi thì không dò được.
 *
 * Kết quả CHỈ tính theo gia phả đã ghi: thiếu người, thiếu nối là sót.
 */
import type { Member } from '../types/genealogy';
import { foldVietnamese } from './search.ts';
import { boMeDeIds, boMeNuoiDuong, chuanLoaiCon, LOAI_CON_INFO } from './loaiCon.ts';
import { chuanLoaiVo } from './nhieuVo.ts';

/** Phạm vi pháp luật cấm: ba đời. */
export const LUAT_BA_DOI = 3;

/** Lệ họ: 0 = họ chưa đặt; 4–20 = không lấy nhau trong N đời; 99 = cả họ. */
export const LE_HO_CA_HO = 99;
export const LE_HO_CHOICES = [0, 4, 5, 6, 7, 8, 9, 10, LE_HO_CA_HO] as const;

export const CAN_CU_TRUC_HE = 'Luật Hôn nhân và gia đình 2014, Điều 5 khoản 2 điểm d; Điều 3 khoản 17.';
export const CAN_CU_BA_DOI = 'Luật Hôn nhân và gia đình 2014, Điều 5 khoản 2 điểm d; Điều 3 khoản 18.';
export const CAN_CU_THONG_GIA = 'Luật Hôn nhân và gia đình 2014, Điều 5 khoản 2 điểm d.';
export const CAN_CU_CON_NUOI = 'Luật Hôn nhân và gia đình 2014, Điều 5 khoản 2 điểm d.';

export const LUU_Y_CHI_TINH_THEO_PHA =
  'Chỉ tính theo gia phả đã ghi. Người chưa được ghi (nhất là con cháu bên ngoại), và con nuôi, con riêng chưa ghi đúng loại con, thì máy không biết. ' +
  'Trước khi cưới, gia đình vẫn nên hỏi các cụ hai bên.';

/** Chuẩn hóa số đời lệ họ: dưới 4 là chưa đặt (luật đã cấm trong 3 đời). */
export function chuanLeHo(v: unknown): number {
  const n = Math.round(Number(v));
  if (!Number.isFinite(n) || n < 4) return 0;
  if (n >= LE_HO_CA_HO) return LE_HO_CA_HO;
  return Math.min(n, 20);
}

export function moTaLeHo(n: number): string {
  const v = chuanLeHo(n);
  if (v === 0) return 'Họ chưa đặt lệ riêng (chỉ xét theo pháp luật: ba đời).';
  if (v === LE_HO_CA_HO) return 'Lệ họ: con cháu cùng một tổ trong gia phả không lấy nhau.';
  return `Lệ họ: con cháu trong họ không lấy nhau trong phạm vi ${v} đời.`;
}

/** Mức cảnh báo, nặng nhất trước. */
export type MucHonNhan = 'cam' | 'le_ho' | 'xa' | 'khong_thay';
const MUC_THU_TU: Record<MucHonNhan, number> = { cam: 0, le_ho: 1, xa: 2, khong_thay: 3 };

export const MUC_INFO: Record<MucHonNhan, { label: string; tone: string }> = {
  cam: { label: 'Pháp luật cấm kết hôn', tone: 'red' },
  le_ho: { label: 'Trong lệ họ: họ không cho lấy nhau', tone: 'orange' },
  xa: { label: 'Có họ xa: pháp luật không cấm', tone: 'sky' },
  khong_thay: { label: 'Không thấy quan hệ họ hàng trên gia phả', tone: 'stone' },
};

export interface QuanHeMau {
  /** Tổ chung gần nhất (người trên cây). */
  tong: Member;
  /** Đời của mỗi người tính từ tổ chung (tổ chung là đời 1). */
  doiA: number;
  doiB: number;
  /** Đường từ người (hoặc người trùng tên) lên tổ chung, gồm cả tổ chung. */
  duongA: Member[];
  duongB: Member[];
  /** Đường nối đi qua con gái trong họ (bên ngoại). */
  quaBenNgoai: boolean;
  /** Đường theo cây (qua bố mẹ nuôi, cha dượng), không cùng dòng máu. */
  theoCay?: boolean;
}

export interface KetQuaHonNhan {
  muc: MucHonNhan;
  tieuDe: string;
  /** Lý do (mỗi dòng một ý), có ghi căn cứ. */
  lyDo: string[];
  quanHe: QuanHeMau | null;
  /** Thiếu dữ liệu có thể làm sót (đường lên dừng sớm, nối đứt). */
  ghiChu: string[];
}

// ---------------------------------------------------------------------------
// Dựng sẵn để tra nhanh

interface NguCanh {
  byId: Map<string, Member>;
  /** Vợ (vo_dau) theo mã chồng. */
  wivesOf: Map<string, Member[]>;
  /** Con theo mã bố/mẹ (id_bo hoặc id_me). */
  childrenOf: Map<string, Member[]>;
  /** Đời nhỏ nhất trên cây (đời Cụ Tổ). */
  minDoi: number;
  /**
   * 'mau': đi lên theo bố mẹ đẻ (máu mủ, mặc định). 'cay': theo đường nối
   * trên cây (id_bo, id_me), tính cả bố mẹ nuôi, cha dượng.
   */
  theo: 'mau' | 'cay';
}

function taoNguCanh(members: Member[], theo: 'mau' | 'cay' = 'mau'): NguCanh {
  const byId = new Map(members.map((m) => [m.id, m]));
  const wivesOf = new Map<string, Member[]>();
  const childrenOf = new Map<string, Member[]>();
  let minDoi = Infinity;
  for (const m of members) {
    if (m.vai_tro === 'vo_dau' && m.id_chong) {
      const list = wivesOf.get(m.id_chong) ?? [];
      list.push(m);
      wivesOf.set(m.id_chong, list);
    }
    for (const pid of new Set([m.id_bo, m.id_me])) {
      if (!pid || pid === m.id) continue;
      const list = childrenOf.get(pid) ?? [];
      list.push(m);
      childrenOf.set(pid, list);
    }
    if (m.vai_tro !== 'vo_dau' && Number.isFinite(Number(m.doi))) minDoi = Math.min(minDoi, Number(m.doi));
  }
  return { byId, wivesOf, childrenOf, minDoi: Number.isFinite(minDoi) ? minDoi : 1, theo };
}

function laNu(m: Member): boolean {
  return m.vai_tro === 'con_gai' || m.vai_tro === 'vo_dau' || m.gioi_tinh === 'Nu';
}
function laNam(m: Member): boolean {
  return m.vai_tro !== 'con_gai' && m.vai_tro !== 'vo_dau' && m.gioi_tinh === 'Nam';
}

/**
 * Bố mẹ có trên cây. Mặc định là bố mẹ ĐẺ (con nuôi, thừa tự: bố đẻ; con
 * riêng của vợ: mẹ); ctx.theo = 'cay' thì theo đường nối trên cây (id_bo,
 * id_me; nối theo mẹ thì id_bo là mẹ).
 */
function chaMe(m: Member, ctx: NguCanh): Member[] {
  const out: Member[] = [];
  for (const id of ctx.theo === 'cay' ? [m.id_bo, m.id_me] : boMeDeIds(m)) {
    if (!id || id === m.id) continue;
    const p = ctx.byId.get(id);
    if (p && !out.includes(p)) out.push(p);
  }
  return out;
}

/** Vợ/chồng ghi trên cây (đang hay đã từng). */
function voChong(m: Member, ctx: NguCanh): Member[] {
  const out: Member[] = [];
  if (m.vai_tro === 'vo_dau' && m.id_chong) {
    const h = ctx.byId.get(m.id_chong);
    if (h) out.push(h);
  }
  for (const w of ctx.wivesOf.get(m.id) ?? []) if (!out.includes(w)) out.push(w);
  return out;
}

interface Buoc {
  depth: number;
  /** Mã người con trên đường đi xuống gốc (null = chính gốc). */
  via: string | null;
}

/** Tổ tiên (kể cả gốc) với số bậc nhỏ nhất. Gốc có thể bắt đầu ở bậc k > 0. */
function toTien(roots: { m: Member; base: number }[], ctx: NguCanh): Map<string, Buoc> {
  const map = new Map<string, Buoc>();
  const queue: Member[] = [];
  for (const r of [...roots].sort((x, y) => x.base - y.base)) {
    const cur = map.get(r.m.id);
    if (!cur || cur.depth > r.base) {
      map.set(r.m.id, { depth: r.base, via: null });
      queue.push(r.m);
    }
  }
  // Duyệt theo bậc tăng dần (các gốc đã xếp theo base, bậc luôn +1).
  queue.sort((x, y) => map.get(x.id)!.depth - map.get(y.id)!.depth);
  for (let i = 0; i < queue.length; i++) {
    const cur = queue[i];
    const d = map.get(cur.id)!.depth;
    for (const p of chaMe(cur, ctx)) {
      const old = map.get(p.id);
      if (!old || old.depth > d + 1) {
        map.set(p.id, { depth: d + 1, via: cur.id });
        queue.push(p);
      }
    }
  }
  return map;
}

/** Đường từ gốc lên tổ tiên `id` (gốc đứng đầu, tổ tiên đứng cuối). */
function duongLen(anc: Map<string, Buoc>, id: string, ctx: NguCanh): Member[] {
  const out: Member[] = [];
  const seen = new Set<string>();
  let cur: string | null = id;
  while (cur && !seen.has(cur)) {
    seen.add(cur);
    const m = ctx.byId.get(cur);
    if (!m) break;
    out.push(m);
    cur = anc.get(cur)?.via ?? null;
  }
  return out.reverse();
}

interface ToChung {
  tong: Member;
  dA: number;
  dB: number;
}

/** So hai khóa số theo thứ tự từng phần tử (âm: x đứng trước). */
function soKhoa(x: number[], y: number[]): number {
  for (let i = 0; i < x.length; i++) if (x[i] !== y[i]) return x[i] - y[i];
  return 0;
}

/**
 * Tổ chung gần nhất: trực hệ (một người là tổ tiên của người kia) luôn đứng
 * trước, vì luật cấm trực hệ ở mọi khoảng cách, kể cả khi hai người còn có
 * một đường họ gần hơn qua bên kia; rồi phạm vi đời nhỏ nhất, rồi tổng số bậc
 * nhỏ nhất.
 */
function timToChung(ancA: Map<string, Buoc>, ancB: Map<string, Buoc>, ctx: NguCanh): ToChung | null {
  let best: ToChung | null = null;
  let bestKey: number[] = [];
  for (const [id, a] of ancA) {
    const b = ancB.get(id);
    const m = ctx.byId.get(id);
    if (!b || !m) continue;
    const key = [
      Math.min(a.depth, b.depth) === 0 ? 0 : 1,
      Math.max(a.depth, b.depth),
      a.depth + b.depth,
      m.vai_tro === 'vo_dau' ? 1 : 0,
    ];
    if (!best || soKhoa(key, bestKey) < 0) {
      best = { tong: m, dA: a.depth, dB: b.depth };
      bestKey = key;
    }
  }
  return best;
}

/** Tên bậc trên theo số đời (để nói "A là ông của B"). */
function tenBacTren(d: number, m: Member): string {
  const nu = laNu(m);
  const nam = laNam(m);
  const pick = (a: string, b: string) => (nam ? a : nu ? b : `${a}/${b}`);
  if (d === 1) return pick('bố', 'mẹ');
  if (d === 2) return pick('ông', 'bà');
  if (d === 3) return 'cụ';
  if (d === 4) return 'kỵ';
  return `tổ tiên ${d} đời trên`;
}

/** Hai người ở đời thứ mấy tính từ gốc chung: gọi theo lời của luật. */
function cachGoiBaDoi(doiA: number, doiB: number): string {
  const lo = Math.min(doiA, doiB);
  const hi = Math.max(doiA, doiB);
  if (lo === 2 && hi === 2) return 'anh chị em ruột (cùng cha mẹ, cùng cha khác mẹ hoặc cùng mẹ khác cha)';
  if (lo === 2 && hi === 3) return 'chú, bác, cô, cậu, dì với cháu ruột';
  if (lo === 3 && hi === 3) return 'anh chị em con chú, con bác, con cô, con cậu, con dì';
  return '';
}

function coQuaBenNgoai(path: Member[], tinhNguoiDau: boolean): boolean {
  const middle = path.slice(tinhNguoiDau ? 0 : 1, -1);
  return middle.some((m) => laNu(m));
}

const ten = (m: Member) => m.ho_ten || m.id;

/** Xét quan hệ máu từ tổ chung đã tìm. tenA/tenB là chữ để nói trong lý do. */
function danhGiaMau(
  tenA: string,
  tenB: string,
  tc: ToChung,
  ngoai: boolean,
  leHo: number,
): { muc: MucHonNhan; lyDo: string[] } {
  const doiA = tc.dA + 1;
  const doiB = tc.dB + 1;
  const pham = Math.max(doiA, doiB);
  const T = ten(tc.tong);
  if (tc.dA === 0 || tc.dB === 0) {
    const [tren, duoi, d] = tc.dA === 0 ? [tenA, tenB, tc.dB] : [tenB, tenA, tc.dA];
    return {
      muc: 'cam',
      lyDo: [
        `Cùng dòng máu về trực hệ: ${tren} là ${tenBacTren(d, tc.tong)} của ${duoi} (cách ${d} đời). ${CAN_CU_TRUC_HE}`,
      ],
    };
  }
  const dongTo = `tổ chung gần nhất là ${T}; tính ${T} là đời 1 thì ${tenA} ở đời ${doiA}, ${tenB} ở đời ${doiB}`;
  if (pham <= LUAT_BA_DOI) {
    const goi = cachGoiBaDoi(doiA, doiB);
    return {
      muc: 'cam',
      lyDo: [`Có họ trong phạm vi ba đời: ${dongTo}${goi ? ` (${goi})` : ''}. ${CAN_CU_BA_DOI}`],
    };
  }
  const ngoaiNote = ngoai
    ? ' Đường nối đi qua con gái trong họ (bên ngoại): tùy lệ họ có tính bên ngoại hay không, nên hỏi ý các cụ.'
    : '';
  if (leHo > 0 && pham <= leHo) {
    const phamText = leHo === LE_HO_CA_HO ? 'cùng một tổ trong gia phả' : `phạm vi ${pham} đời, trong lệ ${leHo} đời của họ`;
    return {
      muc: 'le_ho',
      lyDo: [`Pháp luật không cấm (ngoài ba đời) nhưng phạm lệ họ: ${dongTo}, ${phamText}.${ngoaiNote}`],
    };
  }
  const leText =
    leHo > 0
      ? ` Cũng ngoài lệ ${leHo} đời của họ.`
      : ' Họ chưa đặt lệ riêng (Admin đặt ở mục Lệ họ); nên hỏi ý các cụ trong họ.';
  return {
    muc: 'xa',
    lyDo: [`Có họ xa, ngoài phạm vi ba đời nên pháp luật không cấm: ${dongTo}.${leText}${ngoai ? ' Đường nối đi qua con gái trong họ (bên ngoại).' : ''}`],
  };
}

/** Bố mẹ nuôi (con nuôi, thừa tự) có trên cây: luật coi như cha mẹ. */
function chaMeNuoi(m: Member, ctx: NguCanh): Member[] {
  const out: Member[] = [];
  for (const { id, vai } of boMeNuoiDuong(m)) {
    if (vai === 'cha_duong') continue;
    const p = ctx.byId.get(id);
    if (p && !out.includes(p)) out.push(p);
  }
  return out;
}

/** Cha mẹ nuôi – con nuôi (kể cả con thừa tự): một chiều (b là cha/mẹ nuôi của a). */
function conNuoiMotChieu(a: Member, b: Member, ctx: NguCanh): string[] {
  const out: string[] = [];
  const loai = chuanLoaiCon(a.loai_con);
  if (loai !== 'nuoi' && loai !== 'thua_tu') return out;
  const loaiText = LOAI_CON_INFO[loai].label.toLowerCase();
  const nuoi = chaMeNuoi(a, ctx);
  if (nuoi.includes(b)) {
    out.push(
      `${ten(a)} là ${loaiText} của ${ten(b)}: pháp luật cấm kết hôn giữa cha, mẹ nuôi với con nuôi, kể cả người đã từng là cha, mẹ nuôi. ${CAN_CU_CON_NUOI}`,
    );
    return out;
  }
  // Chưa ghi mẹ nuôi: vợ của bố nuôi có thể là mẹ nuôi.
  const boNuoi = a.id_bo ? ctx.byId.get(a.id_bo) : undefined;
  if (!a.id_me && boNuoi && laNu(b) && voChong(boNuoi, ctx).includes(b)) {
    out.push(
      `${ten(a)} là ${loaiText} của ${ten(boNuoi)}; ${ten(b)} là vợ của ${ten(boNuoi)}, chưa ghi ai là mẹ nuôi: ` +
        `nếu bà cùng nhận nuôi thì là mẹ nuôi, nếu không thì là mẹ kế. Pháp luật cấm cả hai trường hợp. ${CAN_CU_CON_NUOI}`,
    );
  }
  return out;
}

/** Thông gia trực hệ, mẹ kế/cha dượng: một chiều (a nhìn sang b). */
function thongGiaMotChieu(a: Member, b: Member, ctx: NguCanh): string[] {
  const out: string[] = [];
  // b là bố/mẹ (đẻ hoặc nuôi) của vợ/chồng a: cha chồng – con dâu, mẹ vợ – con rể.
  for (const s of voChong(a, ctx)) {
    if (chaMe(s, ctx).includes(b) || chaMeNuoi(s, ctx).includes(b)) {
      out.push(
        `${ten(b)} là ${tenBacTren(1, b)} của ${ten(s)}, người đã hoặc đang là ${laNu(s) ? 'vợ' : 'chồng'} của ${ten(a)}: ` +
          `pháp luật cấm kết hôn giữa cha chồng với con dâu, mẹ vợ với con rể, kể cả khi đã ly hôn hay người kia đã mất. ${CAN_CU_THONG_GIA}`,
      );
    }
  }
  // Con riêng của vợ: bố ghi trên cây (id_bo) là cha dượng.
  if (chuanLoaiCon(a.loai_con) === 'rieng' && a.id_bo === b.id) {
    out.push(
      `${ten(b)} là cha dượng của ${ten(a)} (con riêng của vợ). Pháp luật cấm kết hôn giữa cha dượng với con riêng của vợ. ${CAN_CU_THONG_GIA}`,
    );
    return out;
  }
  // b là vợ/chồng của bố/mẹ (đẻ hoặc nuôi) của a mà không phải chính bố/mẹ: mẹ kế, cha dượng.
  const nuoi = chaMeNuoi(a, ctx);
  const parents = [...chaMe(a, ctx), ...nuoi.filter((p) => !chaMe(a, ctx).includes(p))];
  if (!parents.includes(b)) {
    for (const p of parents) {
      if (!voChong(p, ctx).includes(b)) continue;
      // Vợ của bố nuôi khi chưa ghi mẹ nuôi: đã nói ở conNuoiMotChieu.
      if (nuoi.includes(p) && !a.id_me && laNu(b)) continue;
      const chuaRoMe = laNu(b) && !a.id_me;
      out.push(
        `${ten(b)} là ${laNu(b) ? 'vợ' : 'chồng'} của ${ten(p)} (${tenBacTren(1, p)} của ${ten(a)})` +
          (chuaRoMe
            ? ', chưa ghi ai là mẹ đẻ của ' + ten(a) + ': là mẹ đẻ hoặc mẹ kế'
            : `: là ${laNu(b) ? (chuanLoaiVo(b.loai_vo) === 'le' ? 'vợ lẽ của bố, pháp luật tính như mẹ kế' : 'mẹ kế') : 'cha dượng'}`) +
          `. Pháp luật cấm kết hôn giữa mẹ kế với con riêng của chồng, cha dượng với con riêng của vợ. ${CAN_CU_THONG_GIA}`,
      );
    }
  }
  return out;
}

/** Ghi chú thiếu dữ liệu trên đường lên của một người. */
function khoangTrong(start: Member, anc: Map<string, Buoc>, ctx: NguCanh): string[] {
  const out: string[] = [];
  if (start.vai_tro === 'vo_dau' && chaMe(start, ctx).length === 0) {
    out.push(
      `${ten(start)} là con dâu trong họ: họ hàng bên đẻ không có trên gia phả. Nếu nghi có họ, dò ở thẻ "Người ngoài cây" bằng tên bố mẹ, ông bà bên đẻ của ${ten(start)}.`,
    );
  }
  for (const id of anc.keys()) {
    const p = ctx.byId.get(id);
    if (!p) continue;
    const loai = chuanLoaiCon(p.loai_con);
    if ((loai === 'nuoi' || loai === 'thua_tu') && !p.id_bo_de) {
      out.push(
        `${ten(p)} là ${LOAI_CON_INFO[loai].label.toLowerCase()}, chưa ghi bố đẻ trên cây: họ hàng bên đẻ của ${ten(p)} không xét được.`,
      );
    }
    for (const pid of [p.id_bo, p.id_me, p.id_bo_de]) {
      if (pid && pid !== p.id && !ctx.byId.has(pid)) {
        out.push(`${ten(p)}: bố/mẹ đã ghi (mã ${pid}) không còn trên cây, đường lên bị đứt.`);
      }
    }
    if (
      p.vai_tro !== 'vo_dau' &&
      !p.id_bo &&
      !p.id_me &&
      !loai &&
      Number.isFinite(Number(p.doi)) &&
      Number(p.doi) > ctx.minDoi
    ) {
      out.push(`${ten(p)} (đời ${p.doi}) chưa nối bố mẹ nên đường lên dừng ở đây; có thể sót tổ chung.`);
    }
  }
  return [...new Set(out)];
}

function gopMuc(a: MucHonNhan, b: MucHonNhan): MucHonNhan {
  return MUC_THU_TU[a] <= MUC_THU_TU[b] ? a : b;
}

function tieuDeTheoMuc(muc: MucHonNhan, leHo: number): string {
  if (muc === 'le_ho') {
    return leHo === LE_HO_CA_HO ? 'Cùng tổ trong gia phả: lệ họ không cho lấy nhau' : `Trong lệ họ ${leHo} đời: họ không cho lấy nhau`;
  }
  return MUC_INFO[muc].label;
}

// ---------------------------------------------------------------------------
// 1. Hai người cùng có trên cây

export function kiemTraHaiNguoi(a: Member, b: Member, members: Member[], leHoDoi: number): KetQuaHonNhan {
  const leHo = chuanLeHo(leHoDoi);
  const ctx = taoNguCanh(members);
  if (a.id === b.id) {
    return { muc: 'khong_thay', tieuDe: 'Hai ô đang chọn cùng một người', lyDo: [], quanHe: null, ghiChu: [] };
  }
  const ancA = toTien([{ m: a, base: 0 }], ctx);
  const ancB = toTien([{ m: b, base: 0 }], ctx);
  const tc = timToChung(ancA, ancB, ctx);
  let muc: MucHonNhan = 'khong_thay';
  const lyDo: string[] = [];
  let quanHe: QuanHeMau | null = null;
  if (tc) {
    const duongA = duongLen(ancA, tc.tong.id, ctx);
    const duongB = duongLen(ancB, tc.tong.id, ctx);
    const ngoai = coQuaBenNgoai(duongA, false) || coQuaBenNgoai(duongB, false);
    const r = danhGiaMau(ten(a), ten(b), tc, ngoai, leHo);
    muc = r.muc;
    lyDo.push(...r.lyDo);
    quanHe = { tong: tc.tong, doiA: tc.dA + 1, doiB: tc.dB + 1, duongA, duongB, quaBenNgoai: ngoai };
  }
  const tg = [
    ...conNuoiMotChieu(a, b, ctx),
    ...conNuoiMotChieu(b, a, ctx),
    ...thongGiaMotChieu(a, b, ctx),
    ...thongGiaMotChieu(b, a, ctx),
  ];
  if (tg.length > 0) {
    muc = gopMuc(muc, 'cam');
    lyDo.push(...tg);
  }
  // Theo cây (tính cả bố mẹ nuôi, cha dượng) mà gần hơn máu mủ: không cùng
  // máu nên luật không cấm (trừ cha mẹ nuôi – con nuôi ở trên), nhưng là
  // người trong họ theo gia phả: nêu ra để gia đình hỏi ý các cụ.
  let tieuDeRieng = '';
  if (muc !== 'cam') {
    const ctxCay = taoNguCanh(members, 'cay');
    const ancA2 = toTien([{ m: a, base: 0 }], ctxCay);
    const ancB2 = toTien([{ m: b, base: 0 }], ctxCay);
    const tc2 = timToChung(ancA2, ancB2, ctxCay);
    const pham = (t: ToChung) => Math.max(t.dA, t.dB);
    if (tc2 && (!tc || pham(tc2) < pham(tc))) {
      const duongA = duongLen(ancA2, tc2.tong.id, ctxCay);
      const duongB = duongLen(ancB2, tc2.tong.id, ctxCay);
      const doiA = tc2.dA + 1;
      const doiB = tc2.dB + 1;
      const T = ten(tc2.tong);
      const phamCay = Math.max(doiA, doiB);
      const coLeHo = leHo > 0 && phamCay <= leHo;
      lyDo.push(
        `Theo cây gia phả (tính cả con nuôi, con thừa tự, con riêng): tổ chung là ${T}; tính ${T} là đời 1 thì ${ten(a)} ở đời ${doiA}, ${ten(b)} ở đời ${doiB}. ` +
          'Đường này đi qua bố mẹ nuôi hoặc cha dượng, không cùng dòng máu nên pháp luật không cấm vì họ hàng; ' +
          (coLeHo
            ? `nhưng theo gia phả là người trong họ, trong lệ ${leHo === LE_HO_CA_HO ? 'cả họ' : `${leHo} đời`} của họ.`
            : 'nhiều họ vẫn coi là người trong họ, nên hỏi ý các cụ.'),
      );
      const truoc = muc;
      muc = gopMuc(muc, coLeHo ? 'le_ho' : 'xa');
      if (!quanHe) {
        quanHe = {
          tong: tc2.tong,
          doiA,
          doiB,
          duongA,
          duongB,
          quaBenNgoai: coQuaBenNgoai(duongA, false) || coQuaBenNgoai(duongB, false),
          theoCay: true,
        };
      }
      if (muc === 'xa' && truoc !== 'xa') tieuDeRieng = 'Người trong họ theo cây, không cùng dòng máu: pháp luật không cấm';
    }
  }
  if (!tc) {
    // Không có tổ chung theo bố mẹ đẻ. Có quan hệ nuôi dưỡng (cấm hoặc theo
    // cây) thì nói rõ là không cùng dòng máu, để khỏi hiểu là "không liên quan".
    lyDo.unshift(
      tg.length > 0 || quanHe?.theoCay
        ? 'Theo bố mẹ đẻ, hai người không có tổ chung trên gia phả (không cùng dòng máu).'
        : 'Không tìm thấy tổ chung của hai người trên gia phả.',
    );
  }
  const ghiChu: string[] = [];
  if (voChong(a, ctx).includes(b)) ghiChu.push(`Trên cây đã ghi ${ten(a)} và ${ten(b)} là vợ chồng.`);
  // Chỉ nêu chỗ thiếu khi chưa thấy gì nặng: đã cấm thì thiếu thêm cũng vậy.
  if (muc !== 'cam') ghiChu.push(...khoangTrong(a, ancA, ctx), ...khoangTrong(b, ancB, ctx));
  return {
    muc,
    tieuDe: tieuDeRieng || tieuDeTheoMuc(muc, leHo),
    lyDo,
    quanHe,
    ghiChu: [...new Set(ghiChu)].slice(0, 6),
  };
}

// ---------------------------------------------------------------------------
// 2. Người kia không có trên cây

export type VaiNgoai = 'hoTen' | 'bo' | 'me' | 'ongNoi' | 'baNoi' | 'ongNgoai' | 'baNgoai';

export interface NguoiNgoai {
  hoTen: string;
  namSinh: string;
  bo: string;
  me: string;
  ongNoi: string;
  baNoi: string;
  ongNgoai: string;
  baNgoai: string;
  que: string;
}

export const NGUOI_NGOAI_TRONG: NguoiNgoai = {
  hoTen: '',
  namSinh: '',
  bo: '',
  me: '',
  ongNoi: '',
  baNoi: '',
  ongNgoai: '',
  baNgoai: '',
  que: '',
};

export const VAI_NGOAI: { key: VaiNgoai; label: string; k: number; gioi: 'nam' | 'nu' | 'bat_ky' }[] = [
  { key: 'hoTen', label: 'Chính người ấy', k: 0, gioi: 'bat_ky' },
  { key: 'bo', label: 'Bố', k: 1, gioi: 'nam' },
  { key: 'me', label: 'Mẹ', k: 1, gioi: 'nu' },
  { key: 'ongNoi', label: 'Ông nội', k: 2, gioi: 'nam' },
  { key: 'baNoi', label: 'Bà nội', k: 2, gioi: 'nu' },
  { key: 'ongNgoai', label: 'Ông ngoại', k: 2, gioi: 'nam' },
  { key: 'baNgoai', label: 'Bà ngoại', k: 2, gioi: 'nu' },
];

/** Vợ của ông (khi tên ông có trong thông tin chồng của con gái trong họ). */
const VO_CUA: Partial<Record<VaiNgoai, { label: string; k: number }>> = {
  bo: { label: 'mẹ', k: 1 },
  ongNoi: { label: 'bà nội', k: 2 },
  ongNgoai: { label: 'bà ngoại', k: 2 },
};

/** Các chữ của tên đã bỏ dấu, bỏ ký tự lạ. */
export function chuTen(s: string | null | undefined): string[] {
  return foldVietnamese(s)
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
    .split(' ')
    .filter(Boolean);
}

const TIEN_TO_TEN_KHAC = ['ten thuong goi', 'thuong goi', 'ten goi', 'ten khac', 'con goi', 'ten cu', 'huy', 'thuy', 'hieu', 'tu'];

/** Các cách gọi tên (đã bỏ dấu) của một người, mỗi cách ít nhất 2 chữ. */
function bienTheTen(m: Member): string[][] {
  const out: string[][] = [];
  const push = (words: string[]) => {
    if (words.length >= 2 && !out.some((w) => w.join(' ') === words.join(' '))) out.push(words);
  };
  push(chuTen(m.ho_ten));
  for (const part of String(m.ten_khac ?? '').split(/[;,/()]+/)) {
    let s = chuTen(part).join(' ');
    for (const p of TIEN_TO_TEN_KHAC) {
      if (s === p) s = '';
      else if (s.startsWith(p + ' ')) s = s.slice(p.length + 1);
    }
    push(s.split(' ').filter(Boolean));
  }
  return out;
}

/** So hai tên: trùng hẳn, gần giống (cùng họ, cùng tên, thiếu/thừa tên đệm), hay không. */
export function soTen(a: string[], b: string[]): 'dung' | 'gan' | null {
  if (a.length < 2 || b.length < 2) return null;
  if (a.join(' ') === b.join(' ')) return 'dung';
  if (a[0] !== b[0] || a[a.length - 1] !== b[b.length - 1]) return null;
  const [s, l] = a.length <= b.length ? [a, b] : [b, a];
  if (s.length === l.length) return null;
  let j = 0;
  for (const w of l) if (j < s.length && w === s[j]) j++;
  return j === s.length ? 'gan' : null;
}

/** Năm (4 chữ số) đầu tiên trong chuỗi. */
export function layNam(s: string | null | undefined): number | null {
  const m = /(?:^|\D)(1[4-9]\d\d|20\d\d)(?!\d)/.exec(String(s ?? ''));
  return m ? Number(m[1]) : null;
}

export interface GoiYNgoai {
  /** Người trên cây có thể là bố mẹ/ông bà (hoặc chính) người ấy. */
  neo: Member;
  /** Số đời từ người ấy lên `neo` (0 = chính người ấy). */
  k: number;
  /** "MẪU THỊ LINH có thể là mẹ của người ấy". */
  neoLa: string;
  /** Trùng tên hẳn hay chỉ gần giống. */
  khop: 'dung' | 'gan';
  bangChung: string[];
  /** Năm sinh có hợp lý không (null = không đủ để so). */
  namSinh: 'khop' | 'lech' | null;
  cungQue: boolean | null;
  ketQua: KetQuaHonNhan;
}

export interface KetQuaDo {
  /** Số ô tên đã gõ đủ (ít nhất 2 chữ). */
  soTenDu: number;
  /** Ô gõ thiếu (chỉ 1 chữ). */
  canGoDu: string[];
  goiY: GoiYNgoai[];
  /** Mức chung: nặng nhất trong các gợi ý (bỏ gợi ý lệch năm sinh). */
  muc: MucHonNhan;
}

function namSinhHopLy(neo: Member, k: number, namNguoiAy: number | null): 'khop' | 'lech' | null {
  if (namNguoiAy === null) return null;
  const y = layNam(neo.nam_sinh);
  const mat = neo.trang_thai === 'da_mat' ? layNam(neo.ngay_mat) : null;
  if (k === 0) {
    if (y === null) return null;
    return Math.abs(y - namNguoiAy) <= 2 ? 'khop' : 'lech';
  }
  // Mất trước khi người ấy ra đời (bố có thể mất trước khi con sinh ít tháng).
  if (k === 1 && mat !== null && mat < namNguoiAy - (laNu(neo) ? 0 : 1)) return 'lech';
  if (y === null) return mat !== null && mat < namNguoiAy - 120 ? 'lech' : null;
  const gap = namNguoiAy - y;
  const min = 14 * k;
  const max = k === 1 ? 60 : 55 * k;
  return gap >= min && gap <= max ? 'khop' : 'lech';
}

function cungQueVoi(neo: Member, que: string, ctx: NguCanh): boolean | null {
  const q = chuTen(que).join(' ');
  if (q.length < 3) return null;
  const fields = [neo.dia_chi, neo.ghi_chu, neo.thong_tin_chong, neo.noi_cong_tac];
  for (const p of chaMe(neo, ctx)) fields.push(p.dia_chi, p.ghi_chu);
  for (const s of voChong(neo, ctx)) fields.push(s.dia_chi, s.ghi_chu);
  const text = ` ${fields.map((f) => chuTen(f).join(' ')).join(' | ')} `;
  return text.includes(` ${q} `);
}

/**
 * Dò người kia (không có trên cây) qua tên bố mẹ, ông bà.
 * `self`: người trong họ sắp cưới. Không lưu gì: chỉ tính rồi trả kết quả.
 */
export function doNguoiNgoai(self: Member, input: NguoiNgoai, members: Member[], leHoDoi: number): KetQuaDo {
  const leHo = chuanLeHo(leHoDoi);
  const ctx = taoNguCanh(members);
  const namNguoiAy = layNam(input.namSinh);
  const canGoDu: string[] = [];
  let soTenDu = 0;
  const ancSelf = toTien([{ m: self, base: 0 }], ctx);
  const variants = members.map((m) => ({ m, names: bienTheTen(m) }));
  const conGaiCoChong = members
    .filter((m) => m.vai_tro === 'con_gai' && String(m.thong_tin_chong ?? '').trim())
    .map((m) => ({ m, text: ` ${chuTen(m.thong_tin_chong).join(' ')} ` }));

  interface Tho {
    neo: Member;
    k: number;
    /** Vai của người trên cây đối với người ấy: "mẹ", "bà nội"... */
    vai: string[];
    khop: 'dung' | 'gan';
    bangChung: string[];
  }
  const byKey = new Map<string, Tho>();
  const add = (neo: Member, k: number, vai: string, khop: 'dung' | 'gan', chung: string) => {
    if (neo.id === self.id && k === 0) return;
    const key = `${neo.id}:${k}`;
    const old = byKey.get(key);
    if (!old) {
      byKey.set(key, { neo, k, vai: [vai], khop, bangChung: [chung] });
      return;
    }
    if (!old.vai.includes(vai)) old.vai.push(vai);
    if (!old.bangChung.includes(chung)) old.bangChung.push(chung);
    if (khop === 'dung') old.khop = 'dung';
  };

  for (const vai of VAI_NGOAI) {
    const raw = String(input[vai.key] ?? '').trim();
    if (!raw) continue;
    const words = chuTen(raw);
    if (words.length < 2) {
      canGoDu.push(`${vai.label}: cần gõ đủ họ và tên (ít nhất hai chữ).`);
      continue;
    }
    soTenDu++;
    const vaiThuong = vai.label.toLowerCase();
    for (const { m, names } of variants) {
      if (vai.gioi === 'nam' && laNu(m)) continue;
      if (vai.gioi === 'nu' && laNam(m)) continue;
      let khop: 'dung' | 'gan' | null = null;
      for (const n of names) {
        const r = soTen(words, n);
        if (r === 'dung') {
          khop = 'dung';
          break;
        }
        if (r === 'gan') khop = 'gan';
      }
      if (!khop) continue;
      add(
        m,
        vai.k,
        vaiThuong,
        khop,
        `${vai.label} "${raw}" ${khop === 'dung' ? 'trùng tên' : 'gần giống tên'} ${ten(m)}${m.doi ? ` (đời ${m.doi})` : ''}.`,
      );
    }
    const vo = VO_CUA[vai.key];
    if (vo) {
      const needle = ` ${words.join(' ')} `;
      for (const { m, text } of conGaiCoChong) {
        if (!text.includes(needle)) continue;
        add(
          m,
          vo.k,
          vo.label,
          'dung',
          `${vai.label} "${raw}" có trong thông tin chồng của ${ten(m)}: "${String(m.thong_tin_chong).trim()}".`,
        );
      }
    }
  }

  const goiY: GoiYNgoai[] = [];
  for (const t of byKey.values()) {
    let ketQua: KetQuaHonNhan;
    if (t.k === 0) {
      ketQua = kiemTraHaiNguoi(self, t.neo, members, leHo);
    } else {
      const roots = [{ m: t.neo, base: t.k }];
      // Bà/mẹ là con dâu trong họ: người ấy nhiều phần cũng là con cháu ông chồng.
      let quaChong: Member | null = null;
      if (t.neo.vai_tro === 'vo_dau' && t.neo.id_chong) {
        quaChong = ctx.byId.get(t.neo.id_chong) ?? null;
        if (quaChong) roots.push({ m: quaChong, base: t.k });
      }
      const ancP = toTien(roots, ctx);
      const tc = timToChung(ancSelf, ancP, ctx);
      const tenP = 'người ấy';
      const lyDo: string[] = [];
      let muc: MucHonNhan = 'khong_thay';
      let quanHe: QuanHeMau | null = null;
      if (tc) {
        const duongA = duongLen(ancSelf, tc.tong.id, ctx);
        const duongB = duongLen(ancP, tc.tong.id, ctx);
        const ngoai = coQuaBenNgoai(duongA, false) || coQuaBenNgoai(duongB, true);
        const r = danhGiaMau(ten(self), tenP, tc, ngoai, leHo);
        muc = r.muc;
        lyDo.push(...r.lyDo);
        quanHe = { tong: tc.tong, doiA: tc.dA + 1, doiB: tc.dB + 1, duongA, duongB, quaBenNgoai: ngoai };
        if (quaChong && !duongB.includes(t.neo)) {
          lyDo.push(`Tính theo chồng của ${ten(t.neo)} là ${ten(quaChong)}, nếu người ấy là con cháu của hai ông bà.`);
        }
      } else {
        lyDo.push(`Có người trùng tên trên gia phả nhưng không thấy đường nối máu với ${ten(self)}.`);
      }
      // Người ấy là con của vợ/chồng mình (con riêng): cấm cha dượng/mẹ kế.
      if (t.k === 1 && voChong(self, ctx).includes(t.neo)) {
        muc = 'cam';
        lyDo.push(
          `${ten(t.neo)} là ${laNu(t.neo) ? 'vợ' : 'chồng'} của ${ten(self)}: người ấy là con riêng hoặc con đẻ, pháp luật cấm. ${CAN_CU_THONG_GIA}`,
        );
      }
      ketQua = { muc, tieuDe: tieuDeTheoMuc(muc, leHo), lyDo, quanHe, ghiChu: [] };
    }
    const ns = namSinhHopLy(t.neo, t.k, namNguoiAy);
    const bangChung = [...t.bangChung];
    const yNeo = layNam(t.neo.nam_sinh);
    if (ns === 'khop') bangChung.push(`Năm sinh hợp lý: ${ten(t.neo)} sinh ${yNeo ?? '?'}, người ấy sinh ${namNguoiAy}.`);
    if (ns === 'lech') bangChung.push(`Năm sinh không khớp (${ten(t.neo)} sinh ${t.neo.nam_sinh || '?'}${t.neo.trang_thai === 'da_mat' && t.neo.ngay_mat ? `, mất ${t.neo.ngay_mat}` : ''}): có thể chỉ trùng tên.`);
    const cq = cungQueVoi(t.neo, input.que, ctx);
    if (cq) bangChung.push(`Cùng quê/địa chỉ "${input.que.trim()}".`);
    const neoLa =
      t.k === 0 ? `${ten(t.neo)} có thể là chính người ấy` : `${ten(t.neo)} có thể là ${t.vai.join(' hoặc ')} của người ấy`;
    goiY.push({ neo: t.neo, k: t.k, neoLa, khop: t.khop, bangChung, namSinh: ns, cungQue: cq, ketQua });
  }

  const diem = (g: GoiYNgoai) =>
    MUC_THU_TU[g.ketQua.muc] * 100 + (g.khop === 'dung' ? 0 : 20) + (g.namSinh === 'lech' ? 40 : 0) + (g.cungQue ? -5 : 0) + g.k;
  goiY.sort((x, y) => diem(x) - diem(y) || ten(x.neo).localeCompare(ten(y.neo), 'vi'));

  let muc: MucHonNhan = 'khong_thay';
  for (const g of goiY) if (g.namSinh !== 'lech') muc = gopMuc(muc, g.ketQua.muc);
  return { soTenDu, canGoDu, goiY: goiY.slice(0, 30), muc };
}

// ---------------------------------------------------------------------------
// 3. Nhắc ghi con cháu bên ngoại (hai đời)

export interface NhacGhiNgoai {
  member: Member;
  loai: 'con_gai' | 'chau_ngoai';
  lyDo: string;
}

const KHONG_CAN_GHI = ['khong co con', 'khong chong', 'chua chong', 'khong lap gia dinh', 'mat som', 'mat nho', 'chet tre', 'chet nho', 'tu nho', 'di tu'];

/**
 * Con gái trong họ (và con của con gái) ở các đời gần đây, đã lấy chồng/vợ
 * hoặc đã lớn mà chưa ghi con. Người chưa ghi thì không dò được khi cưới.
 */
export function nhacGhiConNgoai(members: Member[], namNay: number): NhacGhiNgoai[] {
  const ctx = taoNguCanh(members);
  const songDoi = members.filter((m) => m.trang_thai === 'con_song' && m.vai_tro !== 'vo_dau').map((m) => Number(m.doi));
  const allDoi = members.filter((m) => m.vai_tro !== 'vo_dau').map((m) => Number(m.doi));
  const pool = (songDoi.length ? songDoi : allDoi).filter(Number.isFinite);
  if (pool.length === 0) return [];
  const doiTu = Math.max(...pool) - 3;
  const out: NhacGhiNgoai[] = [];
  const daLon = (m: Member) => {
    const y = layNam(m.nam_sinh);
    return y !== null && namNay - y >= 25;
  };
  const boQua = (m: Member) => {
    const g = ` ${chuTen(m.ghi_chu).join(' ')} `;
    return KHONG_CAN_GHI.some((p) => g.includes(` ${p} `));
  };
  for (const m of members) {
    if (Number(m.doi) < doiTu || boQua(m)) continue;
    if ((ctx.childrenOf.get(m.id) ?? []).length > 0) continue;
    const chong = String(m.thong_tin_chong ?? '').trim();
    if (m.vai_tro === 'con_gai') {
      if (!chong && !daLon(m)) continue;
      out.push({
        member: m,
        loai: 'con_gai',
        lyDo: chong ? `Đã ghi chồng (${chong}) nhưng chưa ghi con.` : `Sinh ${m.nam_sinh}, chưa ghi chồng con.`,
      });
      continue;
    }
    if (m.vai_tro === 'vo_dau') continue;
    // Con của con gái (nối theo mẹ): nhắc ghi tiếp đời cháu ngoại.
    const me = m.id_bo ? ctx.byId.get(m.id_bo) : undefined;
    if (!me || me.vai_tro !== 'con_gai') continue;
    const coVo = (ctx.wivesOf.get(m.id) ?? []).length > 0;
    if (!coVo && !chong && !daLon(m)) continue;
    out.push({
      member: m,
      loai: 'chau_ngoai',
      lyDo: `Con của ${ten(me)} (con gái trong họ), ${coVo || chong ? 'đã lập gia đình' : `sinh ${m.nam_sinh}`} nhưng chưa ghi con.`,
    });
  }
  return out.sort((a, b) => Number(a.member.doi) - Number(b.member.doi) || ten(a.member).localeCompare(ten(b.member), 'vi'));
}

/** Đường từ người lên tổ chung để hiện: "A → B → C". */
export function noiDuong(path: Member[]): string {
  return path.map((m) => ten(m)).join(' → ');
}
