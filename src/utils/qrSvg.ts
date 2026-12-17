/** Vẽ mã QR thành SVG (một <path> duy nhất, gọn) — dùng được cả trong trang in HTML. */
import qrcode from 'qrcode-generator';

type Ecc = 'L' | 'M' | 'Q' | 'H';

export function qrSvg(text: string, opts?: { margin?: number; ecc?: Ecc }): { size: number; path: string } {
  const margin = opts?.margin ?? 4;
  const qr = qrcode(0, opts?.ecc ?? 'M');
  qr.addData(text);
  qr.make();
  const n = qr.getModuleCount();
  let path = '';
  for (let r = 0; r < n; r++) {
    let c = 0;
    while (c < n) {
      if (!qr.isDark(r, c)) {
        c++;
        continue;
      }
      let len = 1;
      while (c + len < n && qr.isDark(r, c + len)) len++;
      path += len === 1 ? `M${c + margin} ${r + margin}h1v1h-1z` : `M${c + margin} ${r + margin}h${len}v1h-${len}z`;
      c += len;
    }
  }
  return { size: n + 2 * margin, path };
}

function esc(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

export function qrSvgMarkup(
  text: string,
  opts?: { margin?: number; ecc?: Ecc; px?: number; title?: string },
): string {
  const { size, path } = qrSvg(text, opts);
  const px = opts?.px ?? 200;
  const title = esc(opts?.title ?? 'Mã QR');
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${size} ${size}" width="${px}" height="${px}" ` +
    `shape-rendering="crispEdges" role="img" aria-label="${title}">` +
    `<rect width="${size}" height="${size}" fill="#fff"/><path d="${path}" fill="#000"/></svg>`
  );
}
