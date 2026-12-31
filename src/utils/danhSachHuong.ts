/**
 * Danh sách thắp hương, mừng, công đức của một dịp (khánh thành nhà thờ họ…),
 * chép theo sổ giấy để lưu niệm; không dính tới sổ quỹ. Hàm thuần: đọc bảng
 * dán vào, tìm, cộng tiền, chép gửi Zalo, trang in. Database: bảng gift_lists
 * (supabase/schema.sql, mục 1.21b và 5.19).
 */
import { checkCsvEncoding, csvEscape, csvUnguard, detectCsvDelimiter, parseCSVDetailed } from './csv';
import { escapeHtml, formatNgay, formatVnd, groupDigits } from './quyHo';
import { foldVietnamese, matchesQuery } from './search';

/** Giới hạn, khớp hàm save_gift_list trong schema.sql. */
export const SO_DONG_MAX = 2000;
const TIEN_MAX = 999_999_999_999;
const DAI_MAX = { ten: 200, dia_chi: 200, hien_vat: 300, ghi_chu: 300 } as const;

export interface DongHuong {
  ten: string;
  dia_chi: string;
  /** Số đồng; 0 = không ghi tiền (chỉ có hiện vật, hoặc sổ không ghi). */
  so_tien: number;
  hien_vat: string;
  ghi_chu: string;
}

export interface DanhSachHuong {
  id: string;
  tieu_de: string;
  /** 'YYYY-MM-DD' hoặc '' khi không rõ ngày. */
  ngay: string;
  ghi_chu: string;
  dong: DongHuong[];
  phien_ban: number;
  luu_boi: string;
  luu_luc: string;
}

export type DanhSachNhap = Pick<DanhSachHuong, 'tieu_de' | 'ngay' | 'ghi_chu' | 'dong'>;

export const DONG_TRONG: DongHuong = { ten: '', dia_chi: '', so_tien: 0, hien_vat: '', ghi_chu: '' };

const chu = (v: unknown) => (typeof v === 'string' ? v : '');

export function toDanhSachHuong(data: unknown): DanhSachHuong[] {
  if (!Array.isArray(data)) return [];
  return data
    .filter((d): d is Record<string, unknown> => Boolean(d) && typeof d === 'object')
    .map((d) => ({
      id: chu(d.id),
      tieu_de: chu(d.tieu_de),
      ngay: chu(d.ngay),
      ghi_chu: chu(d.ghi_chu),
      dong: (Array.isArray(d.dong) ? d.dong : [])
        .filter((x): x is Record<string, unknown> => Boolean(x) && typeof x === 'object')
        .map((x) => ({
          ten: chu(x.ten),
          dia_chi: chu(x.dia_chi),
          so_tien: Number(x.so_tien) || 0,
          hien_vat: chu(x.hien_vat),
          ghi_chu: chu(x.ghi_chu),
        })),
      phien_ban: Number(d.phien_ban) || 1,
      luu_boi: chu(d.luu_boi),
      luu_luc: chu(d.luu_luc),
    }));
}

/**
 * Số tiền viết trong sổ → số đồng: "500.000", "500,000 đ", "500k", "500 nghìn",
 * "2 triệu", "1,5tr". Trống → 0. Không đọc được → null (báo người nhập xem
 * lại, không đoán).
 */
export function docSoTien(text: string): number | null {
  const s = foldVietnamese(text).replace(/\s+/g, '');
  if (!s || s === '-') return 0;
  const co = /^(\d+(?:[.,]\d+)?)(k|nghin|ngan|tr|trieu)(?:d|dong|vnd)?$/.exec(s);
  if (co) {
    const n = Number(co[1].replace(',', '.')) * (co[2].startsWith('t') ? 1_000_000 : 1000);
    const tron = Math.round(n);
    return Math.abs(n - tron) < 1e-6 && tron <= TIEN_MAX ? tron : null;
  }
  const thuong = /^(\d+|\d{1,3}(?:\.\d{3})+|\d{1,3}(?:,\d{3})+)(?:d|dong|vnd)?$/.exec(s);
  if (!thuong) return null;
  const n = Number(thuong[1].replace(/[.,]/g, ''));
  return n <= TIEN_MAX ? n : null;
}

type Cot = keyof DongHuong | 'stt';
const TEN_COT: Record<string, Cot> = {
  stt: 'stt',
  tt: 'stt',
  ten: 'ten',
  'ho ten': 'ten',
  'ho va ten': 'ten',
  'dia chi': 'dia_chi',
  'so tien': 'so_tien',
  tien: 'so_tien',
  'hien vat': 'hien_vat',
  'ghi chu': 'ghi_chu',
};
const COT_MAC_DINH: Cot[] = ['ten', 'dia_chi', 'so_tien', 'hien_vat', 'ghi_chu'];
export const DONG_TIEU_DE = 'Họ tên;Địa chỉ;Số tiền;Hiện vật;Ghi chú';

/**
 * Đọc bảng dán từ Excel (tab) hoặc tệp CSV (; hay ,). Có dòng tiêu đề thì
 * theo tên cột, không thì theo thứ tự: họ tên, địa chỉ, số tiền, hiện vật,
 * ghi chú. Dòng lỗi báo kèm số dòng.
 */
export function docBang(text: string): { dong: DongHuong[]; loi: string[] } {
  const maLoi = checkCsvEncoding(text);
  if (maLoi) return { dong: [], loi: [maLoi] };
  const sach = text.replace(/^\uFEFF/, '');
  const { rows, rowLines, unclosedQuoteLine } = parseCSVDetailed(sach, detectCsvDelimiter(sach) ?? ';');
  if (unclosedQuoteLine !== null) {
    return { dong: [], loi: [`Dòng ${unclosedQuoteLine}: dấu ngoặc kép (") mở mà không đóng.`] };
  }
  const dong: DongHuong[] = [];
  const loi: string[] = [];
  let cot = COT_MAC_DINH;
  let batDau = 0;
  const dau = (rows[0] ?? []).map((o) => TEN_COT[foldVietnamese(csvUnguard(o))]);
  if (dau.includes('ten')) {
    const la = rows[0].filter((o, i) => o.trim() && !dau[i]);
    if (la.length > 0) loi.push(`Không hiểu cột: ${la.join(', ')}.`);
    cot = dau;
    batDau = 1;
  }
  for (let i = batDau; i < rows.length; i += 1) {
    const o = rows[i].map((x) => csvUnguard(x).trim());
    if (o.every((x) => !x)) continue;
    const so = rowLines[i];
    const d: DongHuong = { ...DONG_TRONG };
    o.forEach((x, k) => {
      const c = cot[k];
      if (c === 'so_tien') {
        const n = docSoTien(x);
        if (n === null) loi.push(`Dòng ${so}: không đọc được số tiền "${x}".`);
        else d.so_tien = n;
      } else if (c && c !== 'stt') d[c] = x;
      else if (k >= cot.length && x) loi.push(`Dòng ${so}: thừa cột "${x}".`);
    });
    // "500,000" trong tệp cách nhau bằng dấu phẩy bị cắt thành "500" và "000".
    if (/^\d{3}$/.test(d.hien_vat)) {
      loi.push(`Dòng ${so}: số tiền có dấu phẩy bị cắt đôi, hãy viết dạng 500000 hoặc 500.000.`);
    }
    if (!d.ten) loi.push(`Dòng ${so}: chưa có họ tên.`);
    dong.push(d);
  }
  return { dong, loi };
}

export function bangCsv(dong: DongHuong[]): string {
  const hang = dong.map((d) =>
    [d.ten, d.dia_chi, d.so_tien || '', d.hien_vat, d.ghi_chu].map((x) => csvEscape(x)).join(','),
  );
  return `\uFEFF${[DONG_TIEU_DE.replace(/;/g, ','), ...hang].join('\r\n')}\r\n`;
}

/** Lỗi trước khi lưu ('' = lưu được). Cùng điều kiện với save_gift_list. */
export function loiDanhSach(d: DanhSachNhap): string {
  if (!d.tieu_de.trim()) return 'Hãy đặt tên danh sách.';
  if (d.tieu_de.trim().length > 200) return 'Tên danh sách dài quá 200 ký tự.';
  if (d.ghi_chu.trim().length > 2000) return 'Ghi chú dài quá 2.000 ký tự.';
  if (d.dong.length > SO_DONG_MAX) return `Danh sách quá ${groupDigits(SO_DONG_MAX)} dòng.`;
  for (let i = 0; i < d.dong.length; i += 1) {
    const r = d.dong[i];
    if (!r.ten.trim()) return `Dòng ${i + 1} chưa có họ tên.`;
    for (const k of Object.keys(DAI_MAX) as (keyof typeof DAI_MAX)[]) {
      if (r[k].length > DAI_MAX[k]) return `Dòng ${i + 1} có ô dài quá ${DAI_MAX[k]} ký tự.`;
    }
    if (!Number.isSafeInteger(r.so_tien) || r.so_tien < 0 || r.so_tien > TIEN_MAX) return `Dòng ${i + 1}: số tiền không đúng.`;
  }
  return '';
}

export const tongTien = (dong: DongHuong[]) => dong.reduce((a, d) => a + d.so_tien, 0);

/** Lọc theo ô tìm, giữ số thứ tự gốc trong sổ. */
export function locDongHuong(dong: DongHuong[], q: string): { stt: number; d: DongHuong }[] {
  return dong
    .map((d, i) => ({ stt: i + 1, d }))
    .filter(({ d }) => matchesQuery(q, d.ten, d.dia_chi, d.hien_vat, d.ghi_chu));
}

/** Tiền và hiện vật của một dòng: "500.000 đ, 1 lẵng hoa". */
export function phanMung(d: DongHuong): string {
  return [d.so_tien ? formatVnd(d.so_tien) : '', d.hien_vat].filter(Boolean).join(', ');
}

export function tinNhanDanhSach(ds: DanhSachHuong): string {
  const dau = [ds.tieu_de.toLocaleUpperCase('vi-VN')];
  if (ds.ngay) dau.push(`Ngày ${formatNgay(ds.ngay)}`);
  if (ds.ghi_chu) dau.push(ds.ghi_chu);
  const than = ds.dong.map((d, i) => {
    const ai = d.dia_chi ? `${d.ten} (${d.dia_chi})` : d.ten;
    const mung = phanMung(d);
    return `${i + 1}. ${ai}${mung ? `: ${mung}` : ''}${d.ghi_chu ? ` - ${d.ghi_chu}` : ''}`;
  });
  const tong = tongTien(ds.dong);
  return [...dau, '', ...than, '', `Tổng: ${ds.dong.length} dòng${tong ? `, ${formatVnd(tong)}` : ''}`].join('\n');
}

/** Trang HTML khổ A4 để in, dán ở nhà thờ họ. Mọi chữ đều qua escapeHtml. */
export function htmlDanhSach(ds: DanhSachHuong, tenHo: string): string {
  const e = escapeHtml;
  const than = ds.dong
    .map(
      (d, i) =>
        `<tr><td class="c">${i + 1}</td><td>${e(d.ten)}</td><td>${e(d.dia_chi)}</td><td class="r">${d.so_tien ? e(groupDigits(d.so_tien)) : ''}</td><td>${e([d.hien_vat, d.ghi_chu].filter(Boolean).join('; '))}</td></tr>`,
    )
    .join('\n');
  return `<!DOCTYPE html>
<html lang="vi">
<head>
<meta charset="utf-8">
<title>${e(ds.tieu_de)}</title>
<style>
  @page { size: A4; margin: 12mm; }
  * { box-sizing: border-box; }
  body { font-family: "Times New Roman", serif; color: #111; margin: 0; padding: 16px; font-size: 14.5px; }
  h1 { font-size: 22px; text-align: center; margin: 0 0 4px; color: #8a1c1c; text-transform: uppercase; }
  .phu { text-align: center; margin: 0 0 6px; white-space: pre-wrap; }
  table { width: 100%; border-collapse: collapse; margin-top: 10px; }
  thead { display: table-header-group; }
  tr { break-inside: avoid; }
  th, td { border: 1px solid #555; padding: 5px 7px; vertical-align: top; }
  th { background: #f3efe6; }
  td.c { text-align: center; } td.r { text-align: right; white-space: nowrap; }
  tr.sum td { font-weight: bold; background: #faf7f0; }
  .tools { margin-bottom: 12px; text-align: right; }
  .tools button { font-size: 14px; padding: 6px 14px; cursor: pointer; }
  @media print { .tools { display: none; } body { padding: 0; } }
</style>
</head>
<body>
<div class="tools"><button type="button" data-in-trang>In trang này</button></div>
<h1>${e(ds.tieu_de)}</h1>
<p class="phu">${e([tenHo ? `Họ ${tenHo}` : '', ds.ngay ? `Ngày ${formatNgay(ds.ngay)}` : ''].filter(Boolean).join(' - '))}</p>
${ds.ghi_chu ? `<p class="phu">${e(ds.ghi_chu)}</p>` : ''}
<table>
<thead><tr><th>STT</th><th>Họ tên</th><th>Địa chỉ</th><th>Số tiền (đ)</th><th>Hiện vật, ghi chú</th></tr></thead>
<tbody>
${than || '<tr><td colspan="5" class="c">Chưa có ai.</td></tr>'}
<tr class="sum"><td colspan="3">Tổng (${ds.dong.length} dòng)</td><td class="r">${e(groupDigits(tongTien(ds.dong)))}</td><td></td></tr>
</tbody>
</table>
</body>
</html>`;
}

/** Lỗi từ database (câu không dấu) → câu tiếng Việt cho người dùng. */
export function loiMayChu(message: string): string {
  const m = message || '';
  if (/Chi Admin/i.test(m)) return 'Chỉ Admin (trưởng họ) được sửa danh sách này.';
  if (/nguoi khac sua/i.test(m)) {
    return 'Danh sách vừa được sửa ở máy khác nên chưa lưu. Tải tệp CSV phần đang sửa để giữ lại, rồi đóng, mở lại danh sách.';
  }
  if (/Khong tim thay danh sach/i.test(m)) return 'Danh sách này đã bị xóa.';
  const dong = /Dong (\d+)/.exec(m);
  if (dong) return `Dòng ${dong[1]} chưa đúng: xem lại họ tên, số tiền, độ dài chữ.`;
  if (/gift_list|PGRST202|Could not find the function|does not exist/i.test(m)) {
    return 'Máy chủ chưa có phần Danh sách thắp hương. Admin cần chạy lại supabase/schema.sql rồi 101_quy_ho.sql trên Supabase.';
  }
  if (/Failed to fetch|NetworkError|Load failed/i.test(m)) return 'Mất mạng. Kiểm tra mạng rồi thử lại.';
  return `Chưa làm được (${m}). Thử lại sau ít phút.`;
}
