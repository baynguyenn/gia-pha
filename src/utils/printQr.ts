// Mã QR dẫn tới trang gia phả trên bản in khổ lớn 120×240 cm (đơn vị mm).
// Phần tính vị trí là hàm thuần (không đọc window, không cần canvas) để test
// chạy được trong Node; phần vẽ dùng ctx của posterDraw / posterRowDraw.
import { qrSvg } from './qrSvg';
import { POSTER_MM } from './posterLayout';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Ctx = any;

export interface QrRect { x: number; y: number; w: number; h: number }
export interface QrPlacement {
  /** Hình vuông chứa mã (đã gồm viền trắng của mã), mm. */
  qr: QrRect;
  /** Cả khối: mã + hai dòng chữ dưới, mm. */
  block: QrRect;
}

/** Cỡ mã (cạnh hình vuông gồm viền trắng) thử lần lượt, mm: 9 cm rồi 8 cm. */
export const QR_SIZES_MM = [90, 80] as const;
/** Chiều cao phần chữ dưới mã, mm. */
export const QR_CAPTION_MM = 18;
/** Mép trong khung hoa văn (đo trên ảnh nền) trừ chừa, mm. */
export const QR_EDGE = { left: 46, right: POSTER_MM.w - 46, bottom: 1158 } as const;
/** Khoảng cách tối thiểu tới ô / đường nối / nhãn, mm. */
export const QR_CLEARANCE_MM = 5;

interface SegLike { x1: number; y1: number; x2: number; y2: number }
interface LayoutLike {
  boxes: { x: number; y: number; w: number; h: number }[];
  lines: { segments: SegLike[] }[];
  labels: { cx: number; cy: number; r: number }[];
  badges?: { cx: number; cy: number; r: number }[];
}

/** Mọi thứ đã vẽ trong vùng cây, dưới dạng hình chữ nhật bao. */
export function layoutObstacles(layout: LayoutLike): QrRect[] {
  const out: QrRect[] = [];
  for (const b of layout.boxes) out.push({ x: b.x, y: b.y, w: b.w, h: b.h });
  for (const l of layout.lines) {
    for (const s of l.segments) {
      const x = Math.min(s.x1, s.x2), y = Math.min(s.y1, s.y2);
      out.push({ x, y, w: Math.abs(s.x2 - s.x1), h: Math.abs(s.y2 - s.y1) });
    }
  }
  for (const c of [...layout.labels, ...(layout.badges ?? [])]) {
    out.push({ x: c.cx - c.r, y: c.cy - c.r, w: 2 * c.r, h: 2 * c.r });
  }
  return out;
}

const overlaps = (a: QrRect, b: QrRect, pad: number) =>
  a.x < b.x + b.w + pad && a.x + a.w > b.x - pad && a.y < b.y + b.h + pad && a.y + a.h > b.y - pad;

/**
 * Chọn chỗ đặt mã: góc dưới bên phải, rồi góc dưới bên trái, thử cỡ 9 cm rồi
 * 8 cm. Chỗ nào đè (hoặc sát dưới 5 mm) ô / đường nối / nhãn thì bỏ. Không
 * có chỗ thì trả null (không vẽ mã, không đè lên cây).
 */
export function planQrPlacement(obstacles: QrRect[]): QrPlacement | null {
  for (const size of QR_SIZES_MM) {
    const h = size + QR_CAPTION_MM;
    const y = QR_EDGE.bottom - h;
    for (const x of [QR_EDGE.right - size, QR_EDGE.left]) {
      const block = { x, y, w: size, h };
      if (obstacles.some((o) => overlaps(block, o, QR_CLEARANCE_MM))) continue;
      return { qr: { x, y, w: size, h: size }, block };
    }
  }
  return null;
}

/** Tên miền hiện dưới mã (chỉ host); URL hỏng thì dùng nguyên chuỗi. */
export function qrHostLabel(url: string): string {
  const m = /^[a-z][a-z0-9+.-]*:\/\/([^/?#]+)/i.exec(url.trim());
  return m ? m[1] : url.trim();
}

/** Các ô đen (đơn vị module) từ path của qrSvg: "M x y h len v1 h-len z". */
export function qrDarkRuns(path: string): { x: number; y: number; len: number }[] {
  const runs: { x: number; y: number; len: number }[] = [];
  const re = /M(\d+) (\d+)h(\d+)v1h-\d+z/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(path))) runs.push({ x: Number(m[1]), y: Number(m[2]), len: Number(m[3]) });
  return runs;
}

/** Vẽ khối mã QR + hai dòng chữ. Gọi sau khi vẽ xong cây. */
export function drawQrBlock(ctx: Ctx, placement: QrPlacement, url: string): void {
  const { qr, block } = placement;
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(block.x, block.y, block.w, block.h);
  ctx.strokeStyle = '#b91c1c';
  ctx.lineWidth = 0.7;
  ctx.strokeRect(block.x, block.y, block.w, block.h);
  const { size, path } = qrSvg(url, { margin: 3 });
  const unit = qr.w / size;
  ctx.fillStyle = '#000000';
  for (const r of qrDarkRuns(path)) {
    // Chồng nhẹ 0,02 module để không hở khe khi co giãn.
    ctx.fillRect(qr.x + r.x * unit, qr.y + r.y * unit, r.len * unit + 0.02, unit + 0.02);
  }
  ctx.textAlign = 'center';
  ctx.textBaseline = 'alphabetic';
  const cx = block.x + block.w / 2;
  const fit = (text: string, weight: number, mm: number) => {
    let s = mm;
    do { ctx.font = `${weight} ${s}px "Be Vietnam Pro", sans-serif`; s -= 0.5; }
    while (s > 3 && ctx.measureText(text).width > block.w - 6);
  };
  ctx.fillStyle = '#7f1d1d';
  fit('Quét để xem gia phả', 700, 6.5);
  ctx.fillText('Quét để xem gia phả', cx, qr.y + qr.h + 6.5);
  ctx.fillStyle = '#44403c';
  const host = qrHostLabel(url);
  fit(host, 600, 5.5);
  ctx.fillText(host, cx, qr.y + qr.h + 13.5);
  ctx.textAlign = 'left';
}

/** Tính chỗ rồi vẽ; trả vị trí đã vẽ, hoặc null nếu không có chỗ trống. */
export function drawQrIfFits(ctx: Ctx, layout: LayoutLike, url: string): QrPlacement | null {
  const placement = planQrPlacement(layoutObstacles(layout));
  if (placement) drawQrBlock(ctx, placement, url);
  return placement;
}
