import { DataWarning, Member } from '../types/genealogy';
import { gioAmHint, parseGioAm } from './lunar';
import { hangMe, voTheoChong } from './nhieuVo';
import { hangLoaiCon } from './loaiCon';

// Chữ trong ghi chú báo thông tin lúc nhập chưa chắc (ảnh phả giấy mờ, chưa
// chắc, cần kiểm tra). Dò theo cả từ: "mời" không tính là "mờ".
const OCR_KEYWORDS = ['MỜ', 'CHƯA CHẮC', 'KIỂM TRA'];
// Dấu hiệu đã xem lại xong: "đã [được] kiểm tra", "đã xác nhận", "đã xem lại"…
const DA_XEM_LAI = [
  'KIỂM TRA', 'XÁC NHẬN', 'XÁC MINH', 'XEM LẠI', 'ĐỐI CHIẾU', 'RÀ SOÁT', 'SOÁT', 'CHỐT', 'RÕ', 'CHẮC',
];

/**
 * Chuẩn viết hoa họ tên: thành viên cập nhật chỉ cần đánh tên thường,
 * app nhận dạng lên phả đồ/bản in thì viết hoa hoàn toàn cả họ và tên.
 * Chuẩn hoá NFC, gộp khoảng trắng thừa, hoa toàn bộ theo locale vi-VN
 * (giữ nguyên dấu).
 */
export function normalizeHoTen(value: unknown): string {
  return String(value ?? '')
    .normalize('NFC')
    .trim()
    .replace(/\s+/g, ' ')
    .toLocaleUpperCase('vi-VN');
}

/** Con dâu chưa rõ chồng: vo_dau chưa gắn id_chong nhưng có id_bo (nhánh riêng). */
export function isStandaloneDaughterInLaw(m: Member): boolean {
  return m.vai_tro === 'vo_dau' && !String(m.id_chong || '').trim() && Boolean(String(m.id_bo || '').trim());
}

/** Ghi chú viết hoa, chỉ còn chữ và số, mỗi từ cách nhau một dấu cách và có
 *  dấu cách ở hai đầu, để dò theo cả từ bằng includes(' TỪ '). */
function tuTrongGhiChu(ghiChu: string): string {
  const words = String(ghiChu ?? '')
    .normalize('NFC')
    .toLocaleUpperCase('vi-VN')
    .replace(/[^\p{L}\p{M}\p{N}]+/gu, ' ')
    .trim();
  return ` ${words} `;
}

/**
 * Ghi chú có chữ báo chưa chắc ("mờ", "chưa chắc", "kiểm tra"), kể cả khi đã
 * ghi thêm "đã kiểm tra". Sách gia phả dùng hàm này để không in các ghi chú
 * làm việc. Còn cần xem lại hay không: noteNeedsReview.
 */
export function hasOcrWarningText(ghiChu: string): boolean {
  if (!ghiChu) return false;
  const text = tuTrongGhiChu(ghiChu);
  return OCR_KEYWORDS.some((kw) => text.includes(` ${kw} `));
}

/** Ghi chú đã ghi rõ là xem lại xong: "đã kiểm tra", "đã được xác nhận", "đã xem lại"… */
export function ghiChuDaXemLai(ghiChu: string): boolean {
  if (!ghiChu) return false;
  const text = tuTrongGhiChu(ghiChu);
  return DA_XEM_LAI.some((v) => text.includes(` ĐÃ ${v} `) || text.includes(` ĐÃ ĐƯỢC ${v} `));
}

/**
 * Ghi chú của người này còn cần xem lại: có chữ báo chưa chắc, chưa ghi "đã
 * kiểm tra / đã xác nhận / đã xem lại…", và người đó chưa có tích xanh xác
 * nhận. Sửa thông tin sau khi xác nhận thì mất tích xanh, cảnh báo hiện lại.
 */
export function noteNeedsReview(m: Pick<Member, 'ghi_chu' | 'xac_nhan'>): boolean {
  if (m.xac_nhan === 'da_xac_nhan') return false;
  return hasOcrWarningText(m.ghi_chu) && !ghiChuDaXemLai(m.ghi_chu);
}

/** Ghi chú sau khi Admin bấm "Đã xem lại": thêm câu "Đã xem lại (nguồn)." vào cuối. */
export function markNoteReviewed(ghiChu: string, nguon: string): string {
  const base = String(ghiChu ?? '').trim().replace(/[\s.;,]+$/, '');
  const src = String(nguon ?? '').trim().replace(/\s+/g, ' ').replace(/[\s.;,]+$/, '');
  const mark = `Đã xem lại${src ? ` (${src})` : ''}.`;
  return base ? `${base}. ${mark}` : mark;
}

/**
 * A parent (id_bo) is normally an xuat_dinh father. Documented exception:
 * a con_gai mother may be the parent (e.g. D6_069 con nối theo mẹ).
 * Mother-links are valid: no broken-link warning, only the generation check.
 */
export function isMotherLink(parent: Member | undefined): boolean {
  return parent?.vai_tro === 'con_gai';
}

// ---------------------------------------------------------------------------
// Ký hiệu gia phả (chốt 11/12/2026, theo đề xuất của cháu trong họ; anh sửa
// 11/12 13:45: bỏ chữ "Đã mất" trên thẻ, thay bằng M cho mọi người đã mất;
// hoa con gái đổi trắng → xanh):
//   M  = đã mất (mọi người đã mất, 74 người)
//   ✿ đỏ  = con dâu (vo_dau, 92 người)   |   ✿ xanh = con gái (con_gai, 135 người)
//   ★ đỏ  = con trưởng: con trai lớn nhất của vợ cả; vợ cả không có con trai
//          thì con trai lớn nhất của bà hai… (anh chốt 20/12/2026). Bố một
//          vợ: con trai có thu_tu nhỏ nhất như cũ. Con đẻ trước, rồi con
//          thừa tự, rồi con nuôi; con riêng của vợ không tính (20/12/2026).
//          Con vợ lẽ xét sau con các bà vợ chính (vợ cả, vợ kế).
//   ★ viền vàng = đích tôn (con trưởng mà bố cũng là con trưởng, 32 người)
//   ?  = chưa xác minh (cột chua_xac_minh; mặc định đời 1–3)
// M / hoa / sao tính tự động từ dữ liệu sẵn có; chỉ "?" là cờ nhập tay.
// ---------------------------------------------------------------------------

export interface PersonSymbols {
  /** Đã mất → ký hiệu M (thay chữ "Đã mất" trên thẻ, theo yêu cầu anh 11/12 13:45). */
  isDeceased: boolean;
  /** 'red' = con dâu (vo_dau), 'blue' = con gái (con_gai), null = không phải. */
  flower: 'red' | 'blue' | null;
  /** Con trưởng (con trai lớn nhất của vợ cả; xem computeEldestSonIds). */
  isEldestSon: boolean;
  /** Đích tôn (con trưởng của một con trưởng). */
  isDirectGrandson: boolean;
  /** Chưa xác minh → dấu "?". */
  needsVerification: boolean;
}

/** Tính 1 lần cho cả cây: tập ID con trưởng + tập ID đích tôn. */
export function computeEldestSonIds(members: Member[]): {
  eldestSonIds: Set<string>;
  directGrandsonIds: Set<string>;
} {
  const kidsByFather = new Map<string, Member[]>();
  for (const m of members) {
    if (!m.id_bo) continue;
    const list = kidsByFather.get(m.id_bo);
    if (list) list.push(m);
    else kidsByFather.set(m.id_bo, [m]);
  }
  // Con đẻ trước, rồi con thừa tự, rồi con nuôi; con riêng của vợ không xét
  // (hangLoaiCon). Bố nhiều vợ: con trai của vợ cả trước, rồi bà hai…, vợ lẽ
  // sau mọi bà vợ chính; trong cùng một mẹ thì theo thứ tự con. Con chưa ghi
  // mẹ xét cùng con vợ cả (hangMe).
  const wivesOf = voTheoChong(members);
  const eldestSonIds = new Set<string>();
  for (const [fatherId, kids] of kidsByFather) {
    const wives = wivesOf.get(fatherId);
    const sons = kids
      .filter((k) => k.gioi_tinh === 'Nam' && hangLoaiCon(k) !== null)
      .sort(
        (a, b) =>
          (hangLoaiCon(a) ?? 9) - (hangLoaiCon(b) ?? 9) ||
          hangMe(a, wives) - hangMe(b, wives) ||
          (a.thu_tu || 99) - (b.thu_tu || 99),
      );
    if (sons.length > 0) eldestSonIds.add(sons[0].id);
  }
  const directGrandsonIds = new Set<string>();
  for (const id of eldestSonIds) {
    const m = members.find((x) => x.id === id);
    if (m && m.id_bo && eldestSonIds.has(m.id_bo)) directGrandsonIds.add(id);
  }
  return { eldestSonIds, directGrandsonIds };
}

export function getPersonSymbols(
  member: Member,
  eldestSonIds: Set<string>,
  directGrandsonIds: Set<string>,
): PersonSymbols {
  return {
    isDeceased: member.trang_thai === 'da_mat',
    flower:
      member.vai_tro === 'vo_dau' ? 'red' : member.vai_tro === 'con_gai' ? 'blue' : null,
    isEldestSon: eldestSonIds.has(member.id),
    isDirectGrandson: directGrandsonIds.has(member.id),
    needsVerification: member.chua_xac_minh === true,
  };
}

/** Dòng năm gọn (chỉ năm, không ngày/tháng) cho hàng vợ trên ô cây: dòng dưới
 *  của vợ đã có huy hiệu ký hiệu nên khoảng năm đầy đủ (vd "1946–6/8/1979")
 *  không còn chỗ và bị cắt "...". Ngày/tháng đầy đủ vẫn xem được trong bảng
 *  chi tiết. Chuẩn hiển thị của anh: "dưới là năm sinh năm mất" (11/12).
 *  Người đã mất chỉ có năm sinh thì hiện "YYYY–" (dấu gạch ngang mở); trạng
 *  thái đã mất đã có huy hiệu M trên dòng tên nên không ghi thêm chữ. */
export function lifeTextYearsOnly(m: Member, withAge = false): string {
  const yearOf = (v: string): string => {
    const match = String(v || '').match(/\b(1[6-9]\d{2}|20\d{2})\b/);
    return match ? match[1] : '';
  };
  const yB = yearOf(m.nam_sinh);
  const yM = yearOf(m.ngay_mat);
  if (yB && yM) return `${yB}–${yM}`;
  if (yB) {
    if (m.trang_thai === 'da_mat') return `${yB}–`;
    const age = new Date().getFullYear() - Number(yB);
    return withAge && age >= 0 ? `Sinh: ${yB} (${age} tuổi)` : `Sinh: ${yB}`;
  }
  if (yM) return `Mất: ${yM}`;
  return '';
}
/** Chú giải ký hiệu dùng chung cho cây + bản in. */
export const SYMBOL_LEGEND: { symbol: string; label: string; cls?: string; round?: boolean }[] = [
  { symbol: 'M', label: 'Đã mất', cls: 'text-amber-300' },
  { symbol: '★', label: 'Sao đỏ — Con trưởng / Đích tôn (đích tôn: viền vàng)', cls: 'text-red-400' },
  { symbol: '✿', label: 'Hoa đỏ — Con dâu', cls: 'text-red-400' },
  { symbol: '✿', label: 'Hoa xanh — Con gái', cls: 'text-sky-400' },
  { symbol: '?', label: 'Chưa xác minh — cần các cụ xác nhận', cls: 'text-amber-300' },
  { symbol: '1', label: 'Số tròn — Ông nhiều vợ: thứ tự vợ, và con của bà nào', round: true },
];


export function detectDataWarnings(members: Member[]): DataWarning[] {
  const byId = new Map(members.map((m) => [m.id, m]));
  const warnings: DataWarning[] = [];

  for (const m of members) {
    // 1. Đứt đường dẫn (Broken links)
    if (m.vai_tro === 'vo_dau') {
      if (!m.id_chong) {
        warnings.push({
          id: `missing-husband-${m.id}`,
          category: 'broken_link',
          memberId: m.id,
          memberName: m.ho_ten,
          doi: m.doi,
          vaiTro: m.vai_tro,
          message: `Vợ / con dâu chưa nối với chồng.`,
        });
      } else {
        const husband = byId.get(m.id_chong);
        if (!husband) {
          warnings.push({
            id: `broken-husband-${m.id}`,
            category: 'broken_link',
            memberId: m.id,
            memberName: m.ho_ten,
            doi: m.doi,
            vaiTro: m.vai_tro,
            message: `Chồng đã nối không còn trong danh sách (có thể đã bị xóa).`,
          });
        } else if (husband.vai_tro !== 'xuat_dinh') {
          warnings.push({
            id: `wrong-husband-${m.id}`,
            category: 'broken_link',
            memberId: m.id,
            memberName: m.ho_ten,
            doi: m.doi,
            vaiTro: m.vai_tro,
            message: `Chồng đã nối (${husband.ho_ten}) không phải Suất đinh.`,
          });
        } else if (husband.doi !== m.doi) {
          warnings.push({
            id: `generation-wife-${m.id}`,
            category: 'generation_mismatch',
            memberId: m.id,
            memberName: m.ho_ten,
            doi: m.doi,
            vaiTro: m.vai_tro,
            message: `Đời vợ (Đời ${m.doi}) lệch với Đời chồng ${husband.ho_ten} (Đời ${husband.doi}).`,
          });
        }
      }
    }

    if (m.vai_tro !== 'vo_dau') {
      if (m.id_bo) {
        const father = byId.get(m.id_bo);
        if (!father) {
          warnings.push({
            id: `broken-father-${m.id}`,
            category: 'broken_link',
            memberId: m.id,
            memberName: m.ho_ten,
            doi: m.doi,
            vaiTro: m.vai_tro,
            message: `Bố đã nối không còn trong danh sách (có thể đã bị xóa).`,
          });
        } else if (father.vai_tro !== 'xuat_dinh' && !isMotherLink(father)) {
          warnings.push({
            id: `wrong-father-${m.id}`,
            category: 'broken_link',
            memberId: m.id,
            memberName: m.ho_ten,
            doi: m.doi,
            vaiTro: m.vai_tro,
            message: `Bố đã nối (${father.ho_ten}) là Vợ / Con dâu nên không làm bố được.`,
          });
        } else if (father.doi !== m.doi - 1) {
          warnings.push({
            id: `generation-father-${m.id}`,
            category: 'generation_mismatch',
            memberId: m.id,
            memberName: m.ho_ten,
            doi: m.doi,
            vaiTro: m.vai_tro,
            message: `Đời con (Đời ${m.doi}) ≠ Đời ${isMotherLink(father) ? 'mẹ' : 'bố'} ${father.ho_ten} + 1 (chuẩn là Đời ${father.doi + 1}).`,
          });
        }
      }
    }

    // 1b. Mẹ (id_me): sai mã / sai vai trò / lệch đời = cảnh báo đứt đường dẫn;
    // mẹ không phải vợ của bố chỉ cảnh báo (không chặn lưu).
    if (m.id_me) {
      const mother = byId.get(m.id_me);
      if (!mother) {
        warnings.push({
          id: `broken-mother-${m.id}`,
          category: 'broken_link',
          memberId: m.id,
          memberName: m.ho_ten,
          doi: m.doi,
          vaiTro: m.vai_tro,
          message: `Mẹ đã nối không còn trong danh sách (có thể đã bị xóa).`,
        });
      } else if (mother.vai_tro === 'vo_dau') {
        if (mother.doi !== m.doi - 1) {
          warnings.push({
            id: `generation-mother-${m.id}`,
            category: 'generation_mismatch',
            memberId: m.id,
            memberName: m.ho_ten,
            doi: m.doi,
            vaiTro: m.vai_tro,
            message: `Đời con (Đời ${m.doi}) ≠ Đời mẹ ${mother.ho_ten} + 1 (chuẩn là Đời ${mother.doi + 1}).`,
          });
        } else if (!m.id_bo || mother.id_chong !== m.id_bo) {
          warnings.push({
            id: `mother-not-father-wife-${m.id}`,
            category: 'broken_link',
            memberId: m.id,
            memberName: m.ho_ten,
            doi: m.doi,
            vaiTro: m.vai_tro,
            message: `Mẹ ${mother.ho_ten} không phải vợ của bố — kiểm tra lại gán mẹ.`,
          });
        }
      } else if (!(mother.vai_tro === 'con_gai' && m.id_bo === mother.id)) {
        warnings.push({
          id: `wrong-mother-${m.id}`,
          category: 'broken_link',
          memberId: m.id,
          memberName: m.ho_ten,
          doi: m.doi,
          vaiTro: m.vai_tro,
          message: `Mẹ đã nối (${mother.ho_ten}) không đúng vai trò: mẹ phải là Vợ / Con dâu, hoặc là Con gái trong họ khi con nối theo mẹ.`,
        });
      }
    }

    // 2. Ghi chú cần xem lại (hết khi ghi chú có "đã kiểm tra / đã xem lại…"
    // hoặc người đó đã có tích xanh xác nhận).
    if (noteNeedsReview(m)) {
      warnings.push({
        id: `ocr-${m.id}`,
        category: 'ocr_warning',
        memberId: m.id,
        memberName: m.ho_ten,
        doi: m.doi,
        vaiTro: m.vai_tro,
        message: `Ghi chú có chữ "MỜ", "CHƯA CHẮC" hoặc "KIỂM TRA": thông tin lúc nhập chưa chắc chắn, cần xem lại.`,
      });
    }

    // 3. Ngày giỗ âm lịch có ghi nhưng app chưa đọc được: người này sẽ không
    // có trong lịch giỗ và không được nhắc giỗ cho tới khi ghi lại.
    const gioHint = gioAmHint(m.ngay_gio_am);
    if (gioHint) {
      warnings.push({
        id: `gio-unparsed-${m.id}`,
        category: 'gio_unparsed',
        memberId: m.id,
        memberName: m.ho_ten,
        doi: m.doi,
        vaiTro: m.vai_tro,
        message: `Ngày giỗ đang ghi "${String(m.ngay_gio_am).trim()}". ${gioHint} Chưa sửa thì người này không được nhắc giỗ.`,
      });
    } else if (m.trang_thai !== 'da_mat' && String(m.ngay_gio_am ?? '').trim() !== '') {
      // Có ngày giỗ nhưng đang ghi "còn sống": hai ô trái nhau. Không nhắc
      // giỗ cho người còn sống, nên phải báo để Admin sửa một trong hai ô.
      warnings.push({
        id: `gio-con-song-${m.id}`,
        category: 'gio_unparsed',
        memberId: m.id,
        memberName: m.ho_ten,
        doi: m.doi,
        vaiTro: m.vai_tro,
        message: `Có ghi ngày giỗ "${String(m.ngay_gio_am).trim()}" nhưng tình trạng đang là "Còn sống". Nếu đã mất, hãy đổi tình trạng thành "Đã mất"; nếu còn sống, hãy xóa ngày giỗ. Chưa sửa thì người này không được nhắc giỗ.`,
      });
    }
  }

  return warnings;
}

export function validateNewMember(
  members: Member[],
  data: {
    ho_ten: string;
    vai_tro: string;
    gioi_tinh: string;
    doi: number;
    id_bo: string;
    id_chong: string;
    thu_tu: number | null;
  },
): { ok: boolean; error?: string } {
  const byId = new Map(members.map((m) => [m.id, m]));
  if (!data.ho_ten.trim()) return { ok: false, error: 'Họ và tên không được để trống.' };
  if (data.vai_tro === 'vo_dau') {
    if (!data.id_chong.trim()) {
      return { ok: false, error: 'Vợ / Con dâu bắt buộc phải có Mã Chồng (id_chong).' };
    }
    const husband = byId.get(data.id_chong.trim());
    if (!husband) {
      return { ok: false, error: `Người thân đã chọn không tồn tại.` };
    }
    if (husband.vai_tro !== 'xuat_dinh') {
      return { ok: false, error: 'Chồng phải là suất đinh.' };
    }
    if (husband.doi !== data.doi) {
      return {
        ok: false,
        error: `Đời của vợ phải bằng Đời của chồng (${husband.ho_ten}, Đời ${husband.doi}).`,
      };
    }
  } else {
    if (!data.id_bo.trim()) {
      return { ok: false, error: 'Suất đinh / Con gái bắt buộc phải nối bố/mẹ.' };
    }
    const father = byId.get(data.id_bo.trim());
    if (!father) {
      return { ok: false, error: `Người thân đã chọn không tồn tại.` };
    }
    if (father.vai_tro !== 'xuat_dinh' && !isMotherLink(father)) {
      return { ok: false, error: 'Bố phải là suất đinh (hoặc mẹ, trong trường hợp nối theo mẹ đã xác nhận).' };
    }
    if (father.doi !== data.doi - 1) {
      return {
        ok: false,
        error: `Đời của con phải bằng Đời bố + 1 (${father.ho_ten}, Đời ${father.doi} → con phải là Đời ${father.doi + 1}).`,
      };
    }
  }
  if (data.vai_tro === 'xuat_dinh' && data.gioi_tinh !== 'Nam') {
    return { ok: false, error: 'Suất đinh bắt buộc là Nam.' };
  }
  if (data.vai_tro === 'vo_dau' && data.gioi_tinh !== 'Nu') {
    return { ok: false, error: 'Vợ / Con dâu bắt buộc là Nữ.' };
  }
  if (data.vai_tro === 'con_gai' && data.gioi_tinh !== 'Nu') {
    return { ok: false, error: 'Con gái bắt buộc là Nữ.' };
  }
  return { ok: true };
}

export function canAddMember(
  members: Member[],
  current: Member,
  targetType: 'xuat_dinh' | 'vo_dau' | 'con_gai',
): boolean {
  if (targetType === 'vo_dau') return current.vai_tro === 'xuat_dinh';
  return current.vai_tro === 'xuat_dinh';
}

/** Extract the birth year from nam_sinh ("1947" or a date starting with a year). */
function birthYearOf(m: Member): number | null {
  const match = /(\d{4})/.exec(m.nam_sinh ?? '');
  return match ? parseInt(match[1], 10) : null;
}

/**
 * Nhà còn người chưa rõ năm sinh mà lần ghi vừa đặt số cho một người: nếu số
 * đó đang có anh chị em giữ thì người vừa được đặt số nhận đúng số ấy, những
 * người đứng sau lùi một chỗ (gõ 2 cho người đang thứ 9: người đó thứ 2,
 * người thứ 2..8 thành 3..9). Thứ tự giữa những người còn lại không đổi.
 * `current`: cả nhà, đã xếp theo thu_tu rồi `tieRank`. Trả null (giữ y số đã
 * gõ) khi không ai trùng số, khi anh chị em còn trùng số với nhau (chưa có
 * thứ tự để chèn vào), hoặc khi đánh lại 1..n không cho đúng số đã gõ.
 */
function shiftForHandPlaced(current: Member[], tieRank?: ReadonlyMap<string, number>): Member[] | null {
  if (!tieRank) return null;
  const placed = current.filter((m) => tieRank.has(m.id));
  if (placed.length === 0) return null;
  const held = new Set<number>();
  for (const m of current) {
    if (tieRank.has(m.id)) continue;
    if (held.has(m.thu_tu)) return null;
    held.add(m.thu_tu);
  }
  if (!placed.some((m) => held.has(m.thu_tu))) return null;
  return placed.every((m) => current.indexOf(m) + 1 === m.thu_tu) ? current : null;
}

/**
 * Auto-sort siblings by age (back-end formula for the family rule "anh chị em
 * cùng bố mẹ xếp thứ tự theo tuổi"), but ONLY where the data settles the
 * order: a father's children are sorted by birth year ascending (oldest
 * first, leftmost on the tree) when EVERY one of them has a known birth year;
 * same birth year keeps current order (stable sort), thu_tu is renumbered
 * 1..n contiguously.
 * A group that still has a child without a known birth year is NOT sorted:
 * its thu_tu is the order written in the paper genealogy and stays as it is,
 * numbers included. Birth years cannot place the undated child, and moving
 * the dated ones around them would state an order nobody recorded. Before
 * 1/2027 such a group was sorted as soon as 2 years were known and the
 * undated children were sent to the end, so an undated eldest son lost #1
 * (and with it the con trưởng / đích tôn marks and the xưng hô) whenever any
 * sibling was saved.
 * Returns the same array reference when nothing changes, otherwise a new
 * array with only the changed members replaced.
 * `onlyFathers`: chỉ xét con của những người bố này (các nhóm anh chị em mà
 * lần ghi vừa đụng tới); bỏ trống = cả cây.
 * `tieRank`: những người lần ghi vừa đặt số (xem planSiblingOrder). Hai người
 * trùng thu_tu thì ai có số nhỏ hơn đứng trước (không có = 0), rồi mới tới
 * mã; nhà chưa đủ năm sinh thì xem shiftForHandPlaced.
 */
export function reassignThuTuByAge(
  members: Member[],
  onlyFathers?: ReadonlySet<string>,
  tieRank?: ReadonlyMap<string, number>,
): Member[] {
  const byFather = new Map<string, Member[]>();
  for (const m of members) {
    if ((m.vai_tro === 'xuat_dinh' || m.vai_tro === 'con_gai') && m.id_bo && (!onlyFathers || onlyFathers.has(m.id_bo))) {
      const list = byFather.get(m.id_bo) ?? [];
      list.push(m);
      byFather.set(m.id_bo, list);
    }
  }
  const newThuTu = new Map<string, number>();
  for (const kids of byFather.values()) {
    if (kids.length < 2) continue;
    const current = [...kids].sort(
      (a, b) =>
        (a.thu_tu || 999) - (b.thu_tu || 999) ||
        (tieRank?.get(a.id) ?? 0) - (tieRank?.get(b.id) ?? 0) ||
        a.id.localeCompare(b.id),
    );
    const order = kids.every((m) => birthYearOf(m) !== null)
      ? [...current].sort((a, b) => (birthYearOf(a) ?? 0) - (birthYearOf(b) ?? 0))
      : shiftForHandPlaced(current, tieRank);
    order?.forEach((m, i) => newThuTu.set(m.id, i + 1));
  }
  if (newThuTu.size === 0) return members;
  let changed = false;
  const next = members.map((m) => {
    const t = newThuTu.get(m.id);
    if (t !== undefined && t !== m.thu_tu) {
      changed = true;
      return { ...m, thu_tu: t };
    }
    return m;
  });
  return changed ? next : members;
}

/**
 * Xếp lại thứ tự anh chị em sau một lần ghi, sao cho màn hình và máy chủ
 * LUÔN giống nhau.
 * - `before`: cây trước lần ghi (bản máy chủ đang giữ).
 * - `raw`: cây sau khi áp các dòng vừa sửa / thêm / xóa, chưa xếp lại.
 * - `touchedIds`: mã các dòng lần ghi này sửa, thêm hoặc xóa.
 * - `canWrite`: người sửa có ghi được dòng này không (trưởng chi: trong chi).
 * Chỉ xét các nhóm anh chị em mà lần ghi đụng tới. Nhóm nào có người bị
 * đổi thứ tự mà người sửa không ghi được thì giữ nguyên cả nhóm.
 * Nhà đủ năm sinh xếp theo tuổi; nhà còn người chưa rõ năm sinh giữ thứ tự
 * phả (xem reassignThuTuByAge), nên số Thứ tự đặt bằng tay ở nhà đó được giữ
 * ở các lần ghi sau.
 * Trả về `next` (cây để hiện) và `extras`: những người ĐANG CÓ, ngoài
 * `touchedIds`, bị đổi thu_tu — phải gửi lên máy chủ cùng lần ghi.
 */
export function planSiblingOrder(
  before: Member[],
  raw: Member[],
  touchedIds: ReadonlySet<string>,
  canWrite: (id: string) => boolean,
): { next: Member[]; extras: Member[] } {
  const beforeById = new Map(before.map((m) => [m.id, m]));
  const rawById = new Map(raw.map((m) => [m.id, m]));
  const fathers = new Set<string>();
  const tieRank = new Map<string, number>();
  for (const id of touchedIds) {
    const b = beforeById.get(id);
    const r = rawById.get(id);
    if (b?.id_bo) fathers.add(b.id_bo);
    if (r?.id_bo) fathers.add(r.id_bo);
    // Người lần ghi này vừa đặt số (đổi số, mới thêm, hoặc vừa vào nhóm). Trùng
    // số với một anh chị em thì dời lên đứng trước người đang giữ số đó, dời
    // xuống đứng sau, tức là nhận đúng số vừa gõ thay vì phân định theo mã.
    if (!r) continue;
    if (!b || b.id_bo !== r.id_bo || r.thu_tu < b.thu_tu) tieRank.set(id, -1);
    else if (r.thu_tu > b.thu_tu) tieRank.set(id, 1);
  }
  if (fathers.size === 0) return { next: raw, extras: [] };
  const sorted = reassignThuTuByAge(raw, fathers, tieRank);
  if (sorted === raw) return { next: raw, extras: [] };
  const blocked = new Set<string>();
  for (const m of sorted) {
    const r = rawById.get(m.id);
    if (r && r.thu_tu !== m.thu_tu && !touchedIds.has(m.id) && !canWrite(m.id)) blocked.add(m.id_bo);
  }
  const next =
    blocked.size === 0
      ? sorted
      : sorted.map((m) => (blocked.has(m.id_bo) ? (rawById.get(m.id) ?? m) : m));
  const extras = next.filter((m) => {
    if (touchedIds.has(m.id)) return false;
    const b = beforeById.get(m.id);
    return !!b && b.thu_tu !== m.thu_tu;
  });
  return { next, extras };
}

/** Một người sẽ được app tự đổi số thứ tự khi xếp lại anh chị em. */
export interface SiblingOrderChange {
  id: string;
  hoTen: string;
  /** Ô năm sinh như đang ghi ('' = không rõ): lý do người này được xếp chỗ đó. */
  namSinh: string;
  idBo: string;
  tenBo: string;
  /** Số đang có trên cây trước lần ghi; null = người mới thêm. */
  current: number | null;
  /** Số trước khi app xếp: bằng `current`, trừ khi lần ghi này đặt số khác. */
  from: number;
  /** Số app sẽ ghi. */
  to: number;
}

/**
 * Những người app sẽ tự đổi thu_tu khi ghi `raw`, ngoài các ô người duyệt
 * đang thấy trên màn So sánh. Cùng phép xếp và cùng tham số với
 * planSiblingOrder (commitComparedChanges gọi lúc ghi), để người duyệt thấy
 * trước ai bị đổi thứ tự. Xếp theo từng bố rồi theo số mới.
 */
export function siblingOrderChanges(
  before: Member[],
  raw: Member[],
  touchedIds: ReadonlySet<string>,
  canWrite: (id: string) => boolean,
): SiblingOrderChange[] {
  const { next } = planSiblingOrder(before, raw, touchedIds, canWrite);
  if (next === raw) return [];
  const rawById = new Map(raw.map((m) => [m.id, m]));
  const beforeById = new Map(before.map((m) => [m.id, m]));
  const changes: SiblingOrderChange[] = [];
  for (const m of next) {
    const r = rawById.get(m.id);
    if (!r || r.thu_tu === m.thu_tu) continue;
    changes.push({
      id: m.id,
      hoTen: m.ho_ten,
      namSinh: (m.nam_sinh ?? '').trim(),
      idBo: m.id_bo,
      tenBo: rawById.get(m.id_bo)?.ho_ten ?? '',
      current: beforeById.get(m.id)?.thu_tu ?? null,
      from: r.thu_tu,
      to: m.thu_tu,
    });
  }
  return changes.sort((a, b) => a.idBo.localeCompare(b.idBo) || a.to - b.to);
}

export interface FamilyRelations {
  /** Bố suất đinh (id_bo). Null nếu nối theo mẹ / chưa nối. */
  father: Member | null;
  /** Mẹ theo id_me; trường hợp nối theo mẹ thì là mẹ con_gai ở id_bo. */
  mother: Member | null;
  /** Hàng id_bo thô (bố suất đinh hoặc mẹ con_gai nối theo mẹ). */
  parentLink: Member | null;
  /** Các vợ của bố (để Admin chọn mẹ khi id_me còn trống). */
  fatherWives: Member[];
  spouse: Member | null;
  children: Member[];
  siblings: Member[];
  daughters: Member[];
}

export function getFamilyRelations(members: Member[], memberId: string): FamilyRelations {
  const byId = new Map(members.map((m) => [m.id, m]));
  const member = byId.get(memberId);
  if (!member) {
    return {
      father: null,
      mother: null,
      parentLink: null,
      fatherWives: [],
      spouse: null,
      children: [],
      siblings: [],
      daughters: [],
    };
  }
  const parentLink = member.id_bo ? (byId.get(member.id_bo) ?? null) : null;
  const father = parentLink && parentLink.vai_tro === 'xuat_dinh' ? parentLink : null;
  // Mẹ: ưu tiên id_me; nối theo mẹ (id_bo trỏ về mẹ con_gai) thì mẹ chính là
  // hàng id_bo — không hiện trùng một người ở cả dòng Bố lẫn dòng Mẹ.
  const motherById = member.id_me ? (byId.get(member.id_me) ?? null) : null;
  const mother = motherById ?? (parentLink && isMotherLink(parentLink) ? parentLink : null);
  const fatherWives = father
    ? members
        .filter((m) => m.vai_tro === 'vo_dau' && m.id_chong === father.id)
        .sort((a, b) => (a.thu_tu ?? 999) - (b.thu_tu ?? 999))
    : [];
  let spouse: Member | null = null;
  if (member.vai_tro === 'xuat_dinh') {
    spouse = members.find((m) => m.vai_tro === 'vo_dau' && m.id_chong === member.id) ?? null;
  } else if (member.vai_tro === 'vo_dau' && member.id_chong) {
    spouse = byId.get(member.id_chong) ?? null;
  }
  // Con của một người: suất đinh/con_gai theo bố/mẹ (cây vẫn nhóm theo bố);
  // vợ/con dâu theo id_me (các con đã gán mẹ là người này).
  const children = members
    .filter((m) => (member.vai_tro === 'vo_dau' ? m.id_me === member.id : m.id_bo === member.id))
    .sort((a, b) => (a.thu_tu ?? 999) - (b.thu_tu ?? 999));
  const siblings = parentLink
    ? members
        .filter((m) => m.id !== member.id && m.id_bo === parentLink.id)
        .sort((a, b) => (a.thu_tu ?? 999) - (b.thu_tu ?? 999))
    : [];
  const daughters = children.filter((c) => c.vai_tro === 'con_gai');
  return { father, mother, parentLink, fatherWives, spouse, children, siblings, daughters };
}

/**
 * Dạng Title Case của họ tên (vd "MẪU VĂN THANH" -> "Mẫu Văn Thanh"),
 * để khớp ghi chú viết kiểu "Vợ của Mẫu Văn Thanh".
 */
export function titleCaseName(name: string): string {
  return String(name ?? '')
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .map((w) => {
      const lower = w.toLocaleLowerCase('vi-VN');
      return lower.charAt(0).toLocaleUpperCase('vi-VN') + lower.slice(1);
    })
    .join(' ');
}

/**
 * Đồng bộ ghi chú phối ngẫu khi đổi tên: thay tên cũ -> tên mới trong ghi_chu
 * của vợ/chồng, gồm cả dạng Title Case của tên cũ (thay bằng Title Case của
 * tên mới). Chỉ gọi cho ghi chú của người phối ngẫu, không đụng người khác.
 */
export function syncSpouseNoteName(note: string, oldName: string, newName: string): string {
  const oldClean = String(oldName ?? '').trim();
  const newClean = String(newName ?? '').trim();
  if (!note || !oldClean || !newClean || oldClean === newClean) return note;
  let next = note.split(oldClean).join(newClean);
  const oldTitle = titleCaseName(oldClean);
  const newTitle = titleCaseName(newClean);
  if (oldTitle && oldTitle !== oldClean) {
    next = next.split(oldTitle).join(newTitle);
  }
  return next;
}

/**
 * Chuẩn hoá đoạn "vợ của X" trong ghi chú theo tên chồng đúng (theo id_chong),
 * bất kể X đang ghi tên cũ/sai nào (ca D3_003_V1 14/12/2026: khôi phục tên
 * chồng nhưng ghi chú vợ còn tên trung gian sai nên thay tên cũ->mới không
 * chữa được). Giữ phần đuôi sau tên đúng (vd năm sinh chồng "… 1999").
 */
export function canonicalWifeOfNote(note: string, husbandName: string): string {
  const husband = normalizeHoTen(husbandName);
  if (!note || !husband) return note;
  const variants = [...new Set([husband, titleCaseName(husband), husband.toLocaleLowerCase('vi-VN')])];
  return note.replace(/(vợ của\s+)([^;.\n,]+)/gi, (whole, prefix: string, segment: string) => {
    const seg = segment.trim();
    for (const v of variants) {
      if (seg === v) return prefix + husband;
      if (seg.startsWith(v + ' ') || seg.startsWith(v + '(')) {
        return prefix + husband + seg.slice(v.length);
      }
    }
    const year = seg.match(/\s+((?:1[6-9]|20)\d{2})$/);
    return prefix + husband + (year ? ' ' + year[1] : '');
  });
}

/** Chuẩn hoá đoạn "Chồng: X" / "Vợ: X" trong ghi chú theo tên phối ngẫu đúng. */
export function canonicalSpouseLabelNote(note: string, label: 'Chồng' | 'Vợ', spouseName: string): string {
  const spouse = normalizeHoTen(spouseName);
  if (!note || !spouse) return note;
  const re = new RegExp('(' + label + ':\\s*)([^;.\\n,]+)', 'gi');
  return note.replace(re, (_whole, prefix: string, segment: string) => {
    const seg = segment.trim();
    const year = seg.match(/\s+((?:1[6-9]|20)\d{2})$/);
    const startsRight = [spouse, titleCaseName(spouse)].some(
      (v) => seg === v || seg.startsWith(v + ' ') || seg.startsWith(v + '('),
    );
    return prefix + spouse + (startsRight ? seg.slice(spouse.length) : year ? ' ' + year[1] : '');
  });
}

export { calculateVietnameseKinship } from './kinship';
export type { KinshipResult } from './kinship';

export const LUNAR_MONTH_NAMES: string[] = [
  '',
  'Tháng Giêng',
  'Tháng Hai',
  'Tháng Ba',
  'Tháng Tư',
  'Tháng Năm',
  'Tháng Sáu',
  'Tháng Bảy',
  'Tháng Tám',
  'Tháng Chín',
  'Tháng Mười',
  'Tháng Mười Một',
  'Tháng Chạp',
];

export interface LunarAnniversaryItem {
  member: Member;
  day: number;
  month: number;
  rawText: string;
  spouseOrFatherInfo: string;
}

/**
 * Group death anniversaries by lunar month from ngay_gio_am (free text read
 * by parseGioAm: "15/7", "rằm tháng 7", "mùng 5 tháng Giêng"…).
 * Members who are deceased without a readable lunar date are listed
 * separately (empty, or written in a form the app cannot read).
 */
export function buildLunarAnniversaryCalendar(members: Member[]): {
  byMonth: Record<number, LunarAnniversaryItem[]>;
  missingLunarDate: Member[];
} {
  const byId = new Map(members.map((m) => [m.id, m]));
  const spouseOrFatherInfo = (m: Member): string => {
    if (m.vai_tro === 'vo_dau' && m.id_chong) {
      const h = byId.get(m.id_chong);
      if (h) return `Chồng: ${h.ho_ten}`;
    }
    if (m.vai_tro === 'xuat_dinh') {
      const w = members.find((x) => x.vai_tro === 'vo_dau' && x.id_chong === m.id);
      if (w) return `Vợ: ${w.ho_ten}`;
    }
    if (m.id_bo) {
      const p = byId.get(m.id_bo);
      if (p) return `${p.vai_tro === 'con_gai' ? 'Mẹ' : 'Bố'}: ${p.ho_ten}`;
    }
    return '';
  };
  const byMonth: Record<number, LunarAnniversaryItem[]> = {};
  for (let m = 1; m <= 12; m++) byMonth[m] = [];
  const missingLunarDate: Member[] = [];
  for (const m of members) {
    const raw = (m.ngay_gio_am || '').trim();
    const gio = parseGioAm(raw);
    // Người đang ghi "còn sống" mà lỡ có ngày giỗ: không đưa vào lịch giỗ
    // (đã có cảnh báo dữ liệu để Admin sửa).
    if (gio && m.trang_thai === 'da_mat') {
      byMonth[gio.month].push({
        member: m,
        day: gio.day,
        month: gio.month,
        rawText: raw,
        spouseOrFatherInfo: spouseOrFatherInfo(m),
      });
      continue;
    }
    if (m.trang_thai === 'da_mat') missingLunarDate.push(m);
  }
  for (let m = 1; m <= 12; m++) {
    byMonth[m].sort(
      (a, b) => a.day - b.day || a.member.ho_ten.localeCompare(b.member.ho_ten, 'vi'),
    );
  }
  return { byMonth, missingLunarDate };
}
