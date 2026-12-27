/**
 * Đọc sao kê ngân hàng dán vào (chép từ Excel / CSV / trang web) và ghép với danh sách phải thu
 * của quỹ họ để đề xuất ghi phiếu. Hàm thuần.
 */
import { foldVietnamese } from './search';
import { docMaTuNoiDung } from './vietQr';

export interface DongSaoKe {
  stt: number;
  raw: string;
  ngay: string;
  soTien: number;
  cacSoTien: number[];
  khoa: string;
  /**
   * false = dòng chỉ có số trần (không dấu ngăn nghìn, không đơn vị tiền) và
   * có từ ba số trở lên (số giao dịch, số tài khoản đối ứng…): chưa chắc số
   * nào là tiền, không được chọn sẵn trừ khi khớp số phải thu.
   */
  chacSoTien: boolean;
}

function hopLe(y: number, m: number, d: number): boolean {
  if (m < 1 || m > 12 || d < 1) return false;
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
}

const iso = (y: number, m: number, d: number) =>
  `${String(y).padStart(4, '0')}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;

/** Thay đoạn khớp bằng khoảng trắng cùng độ dài (giữ nguyên vị trí). */
const che = (s: string, i: number, len: number) => s.slice(0, i) + ' '.repeat(len) + s.slice(i + len);

function docNgay(line: string): { ngay: string; con: string } {
  let w = line;
  const found: { idx: number; ngay: string }[] = [];
  const mau: { re: RegExp; kieu: 'ymd' | 'dmy' | 'dmy2' }[] = [
    { re: /(?<!\d)(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})(?!\d)/g, kieu: 'ymd' },
    { re: /(?<!\d)(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})(?!\d)/g, kieu: 'dmy' },
    { re: /(?<!\d)(\d{1,2})[/.-](\d{1,2})[/.-](\d{2})(?!\d)/g, kieu: 'dmy2' },
  ];
  for (const { re, kieu } of mau) {
    const khop = [...w.matchAll(re)];
    for (const m of khop) {
      const a = +m[1], b = +m[2], c = +m[3];
      let y: number, mo: number, d: number;
      if (kieu === 'ymd') [y, mo, d] = [a, b, c];
      else if (kieu === 'dmy') [y, mo, d] = [c, b, a];
      else [y, mo, d] = [2000 + c, b, a];
      if (hopLe(y, mo, d)) found.push({ idx: m.index!, ngay: iso(y, mo, d) });
      w = che(w, m.index!, m[0].length);
    }
  }
  // giờ phút (giây) — bỏ khỏi chuỗi để không bị nhầm thành số tiền
  for (const m of [...w.matchAll(/(?<!\d)\d{1,2}:\d{2}(?::\d{2})?(?!\d)/g)]) w = che(w, m.index!, m[0].length);
  found.sort((p, q) => p.idx - q.idx);
  return { ngay: found[0]?.ngay ?? '', con: w };
}

interface SoTim {
  pos: number;
  v: number;
  /** Có dấu ngăn nghìn, dấu + hoặc đơn vị tiền: chắc là tiền, không phải số giao dịch. */
  ro: boolean;
}

function docTien(w0: string): SoTim[] {
  let w = w0;
  const ds: SoTim[] = [];
  // (a) số có dấu ngăn nghìn, có thể kèm phần lẻ 2 chữ số
  for (const m of [...w0.matchAll(/(?<!\d)(\d{1,3}(?:[.,]\d{3})+)(?:[.,]\d{2})?(?!\d)/g)]) {
    const i = m.index!;
    const truoc = w0.slice(0, i);
    const sau = w0.slice(i + m[0].length);
    // Khoản ghi nợ (tiền ra): -200,000 · ô "- 200,000" · (200,000) · 200,000-
    const ghiNo =
      truoc.endsWith('-') ||
      /(^|[\t;])\s*-\s+$/.test(truoc) ||
      (/\(\s*$/.test(truoc) && /^\s*\)/.test(sau)) ||
      /^-(?=\s|$|[;,\t])/.test(sau);
    if (!ghiNo) {
      const v = parseInt(m[1].replace(/[.,]/g, ''), 10);
      if (v > 0) ds.push({ pos: i, v, ro: true });
    }
    w = che(w, i, m[0].length);
  }
  // (b) số trần kèm đơn vị tiền: "300000 VND", "+300000đ", "300000.00 đồng"
  for (const m of [...w.matchAll(/(?<![\p{L}\d.,-])\+?([1-9]\d{3,9})(?:[.,]00)?\s?(?:vnd|vnđ|đồng|dong|đ)(?![\p{L}\d])/giu)]) {
    ds.push({ pos: m.index!, v: parseInt(m[1], 10), ro: true });
    w = che(w, m.index!, m[0].length);
  }
  // (c) ô chỉ gồm 4–10 chữ số (có thể kèm ".00"), không bắt đầu bằng 0
  const phanCach = w.includes('\t') ? '\t' : w.includes(';') ? ';' : ',';
  let off = 0;
  for (const cell of w.split(phanCach)) {
    const t = cell.trim().replace(/^"|"$/g, '').trim();
    const m = /^(\+)?([1-9]\d{3,9})(?:\.00)?$/.exec(t);
    if (m) ds.push({ pos: off, v: parseInt(m[2], 10), ro: m[1] === '+' });
    off += cell.length + 1;
  }
  ds.sort((p, q) => p.pos - q.pos);
  return ds;
}

/**
 * Đọc từng dòng sao kê. `boQua` = số dòng có ngày nhưng không đọc được số
 * tiền nào (để màn hình báo cho thủ quỹ biết có dòng bị bỏ).
 */
export function docSaoKeChiTiet(text: string): { dong: DongSaoKe[]; boQua: number } {
  const out: DongSaoKe[] = [];
  let boQua = 0;
  text.split(/\r?\n/).forEach((line, i) => {
    const raw = line.replace(/\s+/g, ' ').trim();
    if (!raw) return;
    const { ngay, con } = docNgay(line.replace(/\r/g, ''));
    const tim = docTien(con).filter((x) => x.v >= 1000);
    if (tim.length === 0) {
      if (ngay) boQua += 1;
      return;
    }
    // Số có dấu ngăn nghìn / đơn vị tiền đi trước số trần: số giao dịch, số
    // tài khoản đối ứng đứng trước cột tiền không bị nhận nhầm là tiền.
    const ro = tim.filter((x) => x.ro);
    const soTien = (ro[0] ?? tim[0]).v;
    const cacSoTien = tim.map((x) => x.v);
    const chacSoTien = ro.length > 0 || tim.length <= 2;
    const dau = foldVietnamese(raw).toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 250);
    out.push({ stt: i + 1, raw, ngay, soTien, cacSoTien, khoa: `${ngay}|${soTien}|${dau}`, chacSoTien });
  });
  return { dong: out, boQua };
}

export function docSaoKe(text: string): DongSaoKe[] {
  return docSaoKeChiTiet(text).dong;
}

/**
 * Hai khóa sao kê chỉ cùng một dòng? So ngày + chữ của cả dòng, bỏ qua phần số
 * tiền ở giữa: cùng một dòng nhưng thủ quỹ chọn số tiền khác (hoặc bản app cũ
 * đọc ra số khác) vẫn nhận là đã ghi.
 */
export function cungDongSaoKe(a: string, b: string): boolean {
  if (a === b) return true;
  const bo = (k: string): string | null => {
    const i = k.indexOf('|');
    const j = i < 0 ? -1 : k.indexOf('|', i + 1);
    return j < 0 ? null : k.slice(0, i) + k.slice(j);
  };
  const x = bo(a);
  return x !== null && x === bo(b);
}

export interface DongCanThu {
  member_id: string;
  ho_ten: string;
  ma: number | null;
  phai_thu: number;
  da_dong: number;
  mien: boolean;
}
export interface PhieuDaCo {
  so_phieu: number;
  member_id: string;
  so_tien: number;
  hinh_thuc: 'tien_mat' | 'chuyen_khoan';
  ngay_thu: string;
  huy: boolean;
  sao_ke_key: string;
}
export interface GoiYSaoKe {
  dong: DongSaoKe;
  ma: number | null;
  memberId: string;
  hoTen: string;
  dinh: number;
  congDuc: number;
  daGhi: boolean;
  canhBao: string[];
  chonSan: boolean;
}

const pad4 = (n: number) => String(n).padStart(4, '0');
const tien = (n: number) => `${String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, '.')} đ`;
const ngayVn = (iso: string) => {
  const [y, m, d] = iso.slice(0, 10).split('-');
  return `${d}/${m}/${y}`;
};

export function tachTheoConThieu(soTien: number, conThieu: number, mien: boolean): { dinh: number; congDuc: number } {
  if (mien) return { dinh: 0, congDuc: soTien };
  const dinh = Math.min(soTien, Math.max(conThieu, 0));
  return { dinh, congDuc: soTien - dinh };
}

export function ghepSaoKe(
  dongs: DongSaoKe[],
  ctx: { maCk: string; dong: DongCanThu[]; phieu: PhieuDaCo[] },
): GoiYSaoKe[] {
  const daDeXuat = new Map<string, number>(); // member_id → tổng dinh đã đề xuất trong lần ghép này
  return dongs.map((dong) => {
    const ma = docMaTuNoiDung(dong.raw, ctx.maCk);
    const canhBao: string[] = [];
    const g: GoiYSaoKe = { dong, ma, memberId: '', hoTen: '', dinh: 0, congDuc: 0, daGhi: false, canhBao, chonSan: false };
    const daCoPhieu = ctx.phieu.find(
      (p) => !p.huy && p.sao_ke_key !== '' && cungDongSaoKe(p.sao_ke_key, dong.khoa),
    );
    g.daGhi = !!daCoPhieu;

    const ct = ma === null ? undefined : ctx.dong.find((d) => d.ma === ma);
    if (ma === null) canhBao.push('Không thấy mã người trong nội dung');
    else if (!ct) canhBao.push(`Mã ${pad4(ma)} không có trong danh sách`);

    let ghepDuoc = false;
    let nghiTrung = false;
    if (ct) {
      ghepDuoc = true;
      g.memberId = ct.member_id;
      g.hoTen = ct.ho_ten;
    }
    // Dòng chưa chắc số nào là tiền: nếu có một số đúng bằng số còn thiếu (hoặc
    // số phải thu) của người này thì lấy số đó; không thì để thủ quỹ tự chọn.
    let soTien = dong.soTien;
    let chac = dong.chacSoTien !== false;
    if (!chac && ct && !g.daGhi) {
      const conThieu = Math.max(ct.phai_thu - ct.da_dong - (daDeXuat.get(ct.member_id) ?? 0), 0);
      const khop = [conThieu, ct.phai_thu].find((v) => v > 0 && dong.cacSoTien.includes(v));
      if (khop !== undefined) {
        soTien = khop;
        chac = true;
      }
    }
    if (soTien !== dong.soTien) g.dong = { ...dong, soTien };
    // Dòng đã ghi rồi: số đã đóng đã gồm dòng này, tách lại chỉ gây cảnh báo sai.
    if (ct && !g.daGhi) {
      const conThieu = Math.max(ct.phai_thu - ct.da_dong - (daDeXuat.get(ct.member_id) ?? 0), 0);
      const t = tachTheoConThieu(soTien, conThieu, ct.mien);
      g.dinh = t.dinh;
      g.congDuc = t.congDuc;
      if (ct.mien) canhBao.push('Người này được miễn: ghi là công đức');
      else if (t.congDuc > 0) canhBao.push(`Dư ${tien(t.congDuc)}: ghi là công đức`);
      if (chac) daDeXuat.set(ct.member_id, (daDeXuat.get(ct.member_id) ?? 0) + t.dinh);
    }
    if (daCoPhieu) canhBao.push(`Đã ghi rồi (phiếu #${daCoPhieu.so_phieu})`);
    if (ct && !g.daGhi) {
      const cuaNguoi = ctx.phieu.filter(
        (p) => !p.huy && p.member_id === ct.member_id && p.hinh_thuc === 'chuyen_khoan',
      );
      // (1) Phiếu ghi tay (không có khóa sao kê): đúng số tiền, hoặc các phiếu
      // ghi tay cùng ngày cộng lại đúng số tiền (một khoản tách suất + công đức).
      const tay = cuaNguoi.filter((p) => p.sao_ke_key === '');
      let trung = tay.find((p) => p.so_tien === soTien || p.so_tien === g.dinh);
      let tongTrung = trung?.so_tien ?? 0;
      if (!trung) {
        const theoNgay = new Map<string, PhieuDaCo[]>();
        for (const p of tay) theoNgay.set(p.ngay_thu, [...(theoNgay.get(p.ngay_thu) ?? []), p]);
        for (const nhom of theoNgay.values()) {
          const tong = nhom.reduce((s, p) => s + p.so_tien, 0);
          if (nhom.length > 1 && tong === soTien) {
            trung = nhom[0];
            tongTrung = tong;
            break;
          }
        }
      }
      if (trung) {
        nghiTrung = true;
        canhBao.push(`Có thể đã ghi tay: phiếu #${trung.so_phieu}, ${tien(tongTrung)} ngày ${ngayVn(trung.ngay_thu)}`);
      } else if (dong.ngay !== '') {
        // (2) Cùng giao dịch đã ghi từ một bản sao kê khác (chép từ trang web
        // rồi từ Excel thì chữ của dòng khác nhau nên khóa khác nhau): cùng
        // người, cùng ngày, cùng số tiền.
        const theoKhoa = new Map<string, PhieuDaCo[]>();
        for (const p of cuaNguoi) {
          if (p.sao_ke_key === '' || p.ngay_thu.slice(0, 10) !== dong.ngay) continue;
          theoKhoa.set(p.sao_ke_key, [...(theoKhoa.get(p.sao_ke_key) ?? []), p]);
        }
        for (const nhom of theoKhoa.values()) {
          if (nhom.reduce((s, p) => s + p.so_tien, 0) === soTien) {
            nghiTrung = true;
            canhBao.push(
              `Có thể đã ghi từ một bản sao kê khác: phiếu #${nhom[0].so_phieu}, ${tien(soTien)} ngày ${ngayVn(nhom[0].ngay_thu)}`,
            );
            break;
          }
        }
      }
    }
    if (!chac) canhBao.push('Dòng có nhiều số, chưa chắc số nào là tiền: chọn lại ở cột Số tiền');
    if (soTien === 0) canhBao.push('Không đọc được số tiền');
    if (dong.ngay === '') canhBao.push('Không đọc được ngày');
    g.chonSan = ghepDuoc && !g.daGhi && !nghiTrung && chac && dong.ngay !== '' && soTien > 0;
    return g;
  });
}
