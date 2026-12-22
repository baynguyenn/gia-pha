/**
 * Phiếu soát gia phả (bảng clan_questions, clan_answers): câu hỏi về chỗ phả
 * ghi mâu thuẫn hoặc thiếu, để cả họ góp ý. Góp ý không tự sửa cây; Admin đọc
 * rồi sửa trên cây và chốt câu hỏi. Nội dung câu hỏi có tên người thật nên chỉ
 * nằm trong database, không đưa vào mã nguồn.
 */
export interface CauHoi {
  id: string;
  ma: string;
  nhom: string;
  cau_hoi: string;
  chi_tiet: string;
  dang_ghi: string;
  goi_y: string[];
  member_ids: string[];
  thu_tu: number;
  trang_thai: 'dang_hoi' | 'da_chot';
  ket_luan: string;
  chot_boi: string;
  chot_luc: string | null;
}

export interface GopY {
  id: string;
  question_id: string;
  noi_dung: string;
  nguon: string;
  ten: string;
  boi_uid: string;
  dung_chung: boolean;
  luc: string;
}

/** Phần Admin soạn; `ma` trống thì là câu mới. */
export type CauHoiDraft = Pick<
  CauHoi,
  'ma' | 'nhom' | 'cau_hoi' | 'chi_tiet' | 'dang_ghi' | 'goi_y' | 'member_ids'
> & { thu_tu?: number };

export const CAU_HOI_TRONG: CauHoiDraft = {
  ma: '',
  nhom: '',
  cau_hoi: '',
  chi_tiet: '',
  dang_ghi: '',
  goi_y: [],
  member_ids: [],
};

const str = (v: unknown): string => (typeof v === 'string' ? v : '');
const strs = (v: unknown): string[] =>
  Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string' && x.trim() !== '').map((x) => x.trim()) : [];

export function toCauHoi(r: Record<string, unknown>): CauHoi {
  return {
    id: str(r.id),
    ma: str(r.ma),
    nhom: str(r.nhom),
    cau_hoi: str(r.cau_hoi),
    chi_tiet: str(r.chi_tiet),
    dang_ghi: str(r.dang_ghi),
    goi_y: strs(r.goi_y),
    member_ids: strs(r.member_ids),
    thu_tu: Number(r.thu_tu) || 0,
    trang_thai: r.trang_thai === 'da_chot' ? 'da_chot' : 'dang_hoi',
    ket_luan: str(r.ket_luan),
    chot_boi: str(r.chot_boi),
    chot_luc: str(r.chot_luc) || null,
  };
}

export function toGopY(r: Record<string, unknown>): GopY {
  return {
    id: str(r.id),
    question_id: str(r.question_id),
    noi_dung: str(r.noi_dung),
    nguon: str(r.nguon),
    ten: str(r.ten),
    boi_uid: str(r.boi_uid),
    dung_chung: r.dung_chung === true,
    luc: str(r.luc),
  };
}

export const xepCauHoi = (list: CauHoi[]): CauHoi[] =>
  [...list].sort((a, b) => a.thu_tu - b.thu_tu || a.cau_hoi.localeCompare(b.cau_hoi, 'vi'));

/** Góp ý theo từng câu, cũ trước mới sau (đọc như một cuộc trao đổi). */
export function gopYTheoCau(list: GopY[]): Map<string, GopY[]> {
  const map = new Map<string, GopY[]>();
  for (const g of [...list].sort((a, b) => a.luc.localeCompare(b.luc))) {
    const cur = map.get(g.question_id);
    if (cur) cur.push(g);
    else map.set(g.question_id, [g]);
  }
  return map;
}

/** Số góp ý mới từ lần mở trước, không tính góp ý của chính mình (số đỏ cho Admin). */
export function demGopYMoi(list: GopY[], daXem: string, uid: string): number {
  const moc = Date.parse(daXem) || 0;
  return list.filter((g) => (g.dung_chung || g.boi_uid !== uid) && (Date.parse(g.luc) || 0) > moc).length;
}

export function mocMoiNhat(list: GopY[], hienTai: string): string {
  return list.reduce((max, g) => ((Date.parse(g.luc) || 0) > (Date.parse(max) || 0) ? g.luc : max), hienTai);
}

/** Đọc tệp JSON danh sách câu hỏi (mảng, hoặc { cau_hoi: [...] }). Sai thì ném lỗi tiếng Việt. */
export function docTepCauHoi(text: string): CauHoiDraft[] {
  let data: unknown;
  try {
    data = JSON.parse(text.replace(/^\uFEFF/, ''));
  } catch {
    throw new Error('Tệp không phải dạng JSON.');
  }
  const list = Array.isArray(data) ? data : (data as { cau_hoi?: unknown } | null)?.cau_hoi;
  if (!Array.isArray(list) || list.length === 0) throw new Error('Tệp không có câu hỏi nào.');
  const seen = new Set<string>();
  return list.map((x, i) => {
    const r = (x ?? {}) as Record<string, unknown>;
    const d: CauHoiDraft = {
      ma: str(r.ma).trim(),
      nhom: str(r.nhom).trim(),
      cau_hoi: str(r.cau_hoi).trim(),
      chi_tiet: str(r.chi_tiet).trim(),
      dang_ghi: str(r.dang_ghi).trim(),
      goi_y: strs(r.goi_y),
      member_ids: strs(r.member_ids),
      thu_tu: Number.isInteger(r.thu_tu) ? (r.thu_tu as number) : i + 1,
    };
    const loi = loiCauHoi(d);
    if (loi) throw new Error(`Câu thứ ${i + 1}: ${loi}`);
    if (!d.ma) throw new Error(`Câu thứ ${i + 1}: thiếu mã (ma), nhập lại tệp sẽ bị trùng câu.`);
    if (seen.has(d.ma)) throw new Error(`Mã "${d.ma}" bị lặp trong tệp.`);
    seen.add(d.ma);
    return d;
  });
}

export function loiCauHoi(d: CauHoiDraft): string {
  if (!d.cau_hoi.trim()) return 'Hãy ghi câu hỏi.';
  if (d.cau_hoi.trim().length > 300) return 'Câu hỏi dài quá 300 chữ cái; phần giải thích ghi ở ô Chi tiết.';
  if (d.chi_tiet.length > 2000) return 'Chi tiết dài quá 2000 chữ cái.';
  if (d.dang_ghi.length > 500) return 'Ô "Trên cây đang ghi" dài quá 500 chữ cái.';
  if (d.goi_y.length > 8 || d.goi_y.some((g) => g.length > 200)) return 'Tối đa 8 gợi ý, mỗi gợi ý 200 chữ cái.';
  if (d.member_ids.length > 30) return 'Mỗi câu hỏi gắn tối đa 30 người.';
  return '';
}

export function loiGopY(noiDung: string, ten: string): string {
  if (!noiDung.trim()) return 'Hãy ghi ý kiến của bạn, hoặc chọn một gợi ý.';
  if (noiDung.trim().length > 2000) return 'Góp ý dài quá 2000 chữ cái.';
  if (ten.trim().length < 2) return 'Hãy ghi họ tên của bạn để cả họ biết ai góp ý.';
  return '';
}

const LS_DA_XEM = 'gia-pha-phieu-soat-da-xem-v1';
const LS_TEN = 'gia-pha-phieu-soat-ten-v1';
const docLS = (k: string): string => {
  try {
    return localStorage.getItem(k) ?? '';
  } catch {
    return '';
  }
};
const ghiLS = (k: string, v: string) => {
  try {
    localStorage.setItem(k, v);
  } catch {
    /* trình duyệt chặn lưu: bỏ qua */
  }
};
export const docMocDaXem = () => docLS(LS_DA_XEM);
export const ghiMocDaXem = (v: string) => ghiLS(LS_DA_XEM, v);
export const docTenGopY = () => docLS(LS_TEN);
export const ghiTenGopY = (v: string) => ghiLS(LS_TEN, v);

export function loiPhieuSoat(raw: string): string {
  const rules: [RegExp, string][] = [
    [/Chua dang nhap/i, 'Bạn cần đăng nhập để góp ý.'],
    [/Chi Admin/i, 'Chỉ Admin được làm việc này.'],
    [/Phai co cau hoi/i, 'Hãy ghi câu hỏi.'],
    [/Cau hoi dai qua muc cho phep/i, 'Câu hỏi hoặc phần chi tiết quá dài.'],
    [/Toi da 8 goi y/i, 'Tối đa 8 gợi ý, mỗi gợi ý 200 chữ cái.'],
    [/toi da 30 nguoi/i, 'Mỗi câu hỏi gắn tối đa 30 người.'],
    [/toi da 300 cau hoi/i, 'Mỗi lần nhập tối đa 300 câu hỏi.'],
    [/khong dung dang/i, 'Tệp câu hỏi không đúng dạng.'],
    [/Phai ghi ket luan/i, 'Hãy ghi kết luận trước khi chốt.'],
    [/Ket luan dai/i, 'Kết luận dài quá 1000 chữ cái.'],
    [/Khong co cau hoi nay/i, 'Câu hỏi này không còn (có thể đã bị xóa).'],
    [/Cau hoi nay da chot/i, 'Câu hỏi này đã được chốt. Nếu thấy kết luận chưa đúng, hãy báo Admin.'],
    [/Phai ghi noi dung/i, 'Hãy ghi ý kiến của bạn, hoặc chọn một gợi ý.'],
    [/Gop y dai/i, 'Góp ý hoặc ô nguồn quá dài.'],
    [/Phai ghi ho ten/i, 'Hãy ghi họ tên của bạn (2 đến 80 chữ cái).'],
    [/da du 200 gop y/i, 'Câu hỏi này đã đủ 200 góp ý.'],
    [/Gui qua nhieu/i, 'Đã gửi quá nhiều góp ý trong một giờ, lát nữa gửi tiếp.'],
    [/khong duoc xoa gop y/i, 'Bạn không được xóa góp ý này.'],
  ];
  const con = /Co nguoi khong con tren cay o cau: (.*)/i.exec(raw);
  if (con) return `Có người không còn trên cây ở câu "${con[1]}".`;
  for (const [re, msg] of rules) if (re.test(raw)) return msg;
  if (/clan_question|clan_answer|function .* does not exist|schema cache/i.test(raw)) {
    return 'Máy chủ chưa có Phiếu soát. Admin cần chạy lại supabase/schema.sql trên Supabase.';
  }
  return raw || 'Chưa lưu được, vui lòng thử lại.';
}
