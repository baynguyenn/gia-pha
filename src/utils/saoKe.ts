/**
 * Đọc sao kê ngân hàng dán vào (chép từ Excel / CSV / trang web) và ghép với danh sách phải thu
 * của quỹ họ để đề xuất ghi phiếu. Hàm thuần.
 */
import { foldVietnamese } from './textSearch';
import { docMaTuNoiDung } from './vietQr';

export interface DongSaoKe {
  stt: number;
  raw: string;
  ngay: string;
  soTien: number;
  cacSoTien: number[];
  khoa: string;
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

function docTien(w0: string): number[] {
  let w = w0;
  const ds: { pos: number; v: number }[] = [];
  // (a) số có dấu ngăn nghìn, có thể kèm phần lẻ 2 chữ số
  for (const m of [...w0.matchAll(/(?<!\d)(\d{1,3}(?:[.,]\d{3})+)(?:[.,]\d{2})?(?!\d)/g)]) {
    const i = m.index!;
    if (!(i > 0 && w0[i - 1] === '-')) {
      const v = parseInt(m[1].replace(/[.,]/g, ''), 10);
      if (v > 0) ds.push({ pos: i, v });
    }
    w = che(w, i, m[0].length);
  }
  // (b) ô chỉ gồm 4–10 chữ số, không bắt đầu bằng 0
  const phanCach = w.includes('\t') ? '\t' : w.includes(';') ? ';' : ',';
  let off = 0;
  for (const cell of w.split(phanCach)) {
    const t = cell.trim().replace(/^"|"$/g, '').replace(/^\+/, '');
    if (/^[1-9]\d{3,9}$/.test(t)) ds.push({ pos: off, v: parseInt(t, 10) });
    off += cell.length + 1;
  }
  ds.sort((p, q) => p.pos - q.pos);
  return ds.map((d) => d.v);
}

export function docSaoKe(text: string): DongSaoKe[] {
  const out: DongSaoKe[] = [];
  text.split(/\r?\n/).forEach((line, i) => {
    const raw = line.replace(/\s+/g, ' ').trim();
    if (!raw) return;
    const { ngay, con } = docNgay(line.replace(/\r/g, ''));
    const cacSoTien = docTien(con).filter((v) => v >= 1000);
    if (cacSoTien.length === 0) return;
    const soTien = cacSoTien[0];
    const dau = foldVietnamese(raw).toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 250);
    out.push({ stt: i + 1, raw, ngay, soTien, cacSoTien, khoa: `${ngay}|${soTien}|${dau}` });
  });
  return out;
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
    const daCoPhieu = ctx.phieu.find((p) => !p.huy && p.sao_ke_key !== '' && p.sao_ke_key === dong.khoa);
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
    // Dòng đã ghi rồi: số đã đóng đã gồm dòng này, tách lại chỉ gây cảnh báo sai.
    if (ct && !g.daGhi) {
      const conThieu = Math.max(ct.phai_thu - ct.da_dong - (daDeXuat.get(ct.member_id) ?? 0), 0);
      const t = tachTheoConThieu(dong.soTien, conThieu, ct.mien);
      g.dinh = t.dinh;
      g.congDuc = t.congDuc;
      if (ct.mien) canhBao.push('Người này được miễn: ghi là công đức');
      else if (t.congDuc > 0) canhBao.push(`Dư ${tien(t.congDuc)}: ghi là công đức`);
      daDeXuat.set(ct.member_id, (daDeXuat.get(ct.member_id) ?? 0) + t.dinh);
    }
    if (daCoPhieu) canhBao.push(`Đã ghi rồi (phiếu #${daCoPhieu.so_phieu})`);
    if (ct && !g.daGhi) {
      const trung = ctx.phieu.find(
        (p) =>
          !p.huy &&
          p.member_id === ct.member_id &&
          p.hinh_thuc === 'chuyen_khoan' &&
          p.sao_ke_key === '' &&
          (p.so_tien === dong.soTien || p.so_tien === g.dinh),
      );
      if (trung) {
        nghiTrung = true;
        canhBao.push(`Có thể đã ghi tay: phiếu #${trung.so_phieu}, ${tien(trung.so_tien)} ngày ${ngayVn(trung.ngay_thu)}`);
      }
    }
    if (dong.soTien === 0) canhBao.push('Không đọc được số tiền');
    if (dong.ngay === '') canhBao.push('Không đọc được ngày');
    g.chonSan = ghepDuoc && !g.daGhi && !nghiTrung && dong.ngay !== '' && dong.soTien > 0;
    return g;
  });
}
