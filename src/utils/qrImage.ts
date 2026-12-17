// Ảnh PNG mã QR để in dán / gửi Zalo: tên tệp không dấu và bố cục ảnh.
// Hàm thuần (đo chữ do nơi gọi truyền vào) để test chạy được trong Node.
import { qrSvg } from './qrSvg';

/** Tên tệp không dấu, chỉ chữ thường / số / gạch ngang: "ma-qr-xac-nhan-<id>.png". */
export function qrFileName(prefix: string, id: string): string {
  const slug = (s: string) =>
    s
      .normalize('NFD')
      .replace(/[̀-ͯ]/g, '')
      .replace(/đ/g, 'd')
      .replace(/Đ/g, 'D')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '');
  const tail = slug(id);
  return `${slug(prefix) || 'ma-qr'}${tail ? `-${tail}` : ''}.png`;
}

/** Ngắt chữ thành dòng theo từ; từ dài quá bề rộng thì cắt theo ký tự. */
export function wrapLines(text: string, maxW: number, measure: (s: string) => number): string[] {
  const words = text.trim().split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let cur = '';
  const push = (w: string) => {
    let rest = w;
    while (measure(rest) > maxW && rest.length > 1) {
      let n = rest.length - 1;
      while (n > 1 && measure(rest.slice(0, n)) > maxW) n--;
      lines.push(rest.slice(0, n));
      rest = rest.slice(n);
    }
    cur = rest;
  };
  for (const w of words) {
    if (!cur) { push(w); continue; }
    if (measure(`${cur} ${w}`) <= maxW) cur = `${cur} ${w}`;
    else { lines.push(cur); cur = ''; push(w); }
  }
  if (cur) lines.push(cur);
  return lines;
}

export const QR_PNG = {
  qrPx: 1000, // cạnh mã (gồm viền trắng của mã) khoảng 1000 px
  border: 100, // viền trắng quanh ảnh
  titleFont: 52,
  subtitleFont: 36,
  urlFont: 30,
  gap: 48,
} as const;

export interface QrPngLayout {
  width: number;
  height: number;
  /** Số px mỗi ô mã (nguyên để nét sắc). */
  unit: number;
  moduleCount: number;
  qrX: number;
  qrY: number;
  qrSize: number;
  title: { text: string; y: number }[];
  subtitle: { text: string; y: number }[];
  url: { text: string; y: number }[];
}

/**
 * Bố cục ảnh: nền trắng, mã ở trên, tiêu đề / phụ đề / đường dẫn bên dưới.
 * `measure(text, fontPx, bold)` trả bề rộng chữ (px).
 */
export function layoutQrPng(
  opts: { url: string; title: string; subtitle?: string },
  measure: (text: string, fontPx: number, bold: boolean) => number,
): QrPngLayout {
  const { qrPx, border, titleFont, subtitleFont, urlFont, gap } = QR_PNG;
  const { size } = qrSvg(opts.url);
  const unit = Math.max(1, Math.floor(qrPx / size));
  const qrSize = unit * size;
  const width = qrSize + 2 * border;
  const textW = width - 2 * border;
  const place = (text: string, font: number, bold: boolean, startY: number, lineH: number) => {
    const lines = wrapLines(text, textW, (s) => measure(s, font, bold));
    return { lines: lines.map((t, i) => ({ text: t, y: startY + font + i * lineH })), end: startY + lines.length * lineH };
  };
  let y = border + qrSize + gap;
  const title = place(opts.title, titleFont, true, y, Math.round(titleFont * 1.25));
  y = title.end;
  let subtitle: { text: string; y: number }[] = [];
  if (opts.subtitle?.trim()) {
    y += 12;
    const s = place(opts.subtitle, subtitleFont, false, y, Math.round(subtitleFont * 1.3));
    subtitle = s.lines;
    y = s.end;
  }
  y += 24;
  const url = place(opts.url, urlFont, false, y, Math.round(urlFont * 1.3));
  return {
    width,
    height: url.end + border,
    unit,
    moduleCount: size,
    qrX: border,
    qrY: border,
    qrSize,
    title: title.lines,
    subtitle,
    url: url.lines,
  };
}
