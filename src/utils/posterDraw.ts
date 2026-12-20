// Vẽ phả đồ khổ lớn theo posterLayout (đơn vị mm). Dùng chung cho trình
// duyệt (printExport.renderPosterCanvas) và script xuất PNG bằng Node
// (@napi-rs/canvas) để hai đường vẽ giống hệt nhau. Lệnh CL 011 lần 3.
import type { Member } from '../types/genealogy';
import { POSTER_MM, POSTER_TITLE_ZONE, POSTER_COUPLET_ZONE, type PosterLayout, type PosterTextLine } from './posterLayout';
import { chuanLoaiVo, type SoNhieuVo } from './nhieuVo';
import { chuanLoaiCon } from './loaiCon';
import { POSTER_FONTS } from './posterFonts';
import { drawQrIfFits, type QrPlacement } from './printQr';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Ctx = any;


// Tiêu đề trên dải chiếu thư đỏ của ảnh nền không chữ: vẽ chữ vàng
// "GIA PHẢ ĐẠI TỘC" / "HỌ <họ của Cụ Tổ>" để bản chia sẻ không trống tên họ.
export interface PosterTextSettings { ten_ho?: string; cau_doi_trai?: string; cau_doi_phai?: string }
export const DEFAULT_COUPLET_LEFT = 'Phúc Đức Tổ Tiên Gieo Trồng Từ Kiếp Trước';
export const DEFAULT_COUPLET_RIGHT = 'Nhân Tâm Con Cháu Bồi Đắp Mãi Về Sau';
// Ảnh nền trống chữ (017): app tự viết cuộn thư + câu đối đúng vị trí cuộn thư và cột câu đối.
export function drawPosterTitle(ctx: Ctx, members: Member[], text?: PosterTextSettings) {
  const root = [...members].sort((a, b) => a.doi - b.doi)[0];
  const surname = (text?.ten_ho?.trim() || (root?.ho_ten ?? '').trim().split(/\s+/)[0] || '').toUpperCase();
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillStyle = '#7f1d1d';
  // Chữ chỉ trong phần giấy trơn giữa hai trục cuộn thư (POSTER_TITLE_ZONE,
  // x 1110-1310, y 125-195mm): Barlow Semi Condensed hẹp nên cỡ ~22mm vẫn
  // vừa bề rộng tối đa 190mm; họ dài thì tự co thêm, hai dòng cùng cỡ.
  const titleFont = (s: number) => { ctx.font = `600 ${s}px "Barlow Semi Condensed", "Be Vietnam Pro", sans-serif`; };
  const fitTitle = (t: string) => { let s = 28; titleFont(s); while (s > 10 && ctx.measureText(t).width > POSTER_TITLE_ZONE.maxTextW) { s -= 1; titleFont(s); } return s; };
  const line2 = surname ? `HỌ ${surname}` : '';
  const titleSize = Math.min(fitTitle('GIA PHẢ ĐẠI TỘC'), line2 ? fitTitle(line2) : 28);
  titleFont(titleSize);
  const titleCx = (POSTER_TITLE_ZONE.x0 + POSTER_TITLE_ZONE.x1) / 2; // tâm ô giấy, lệch tâm khổ 10mm
  ctx.fillText('GIA PHẢ ĐẠI TỘC', titleCx, POSTER_TITLE_ZONE.line1Y);
  if (line2) ctx.fillText(line2, titleCx, POSTER_TITLE_ZONE.line2Y);
  // Câu đối dọc đỏ 2 bên: mỗi từ một dòng trong cột câu đối của khung.
  ctx.fillStyle = '#b91c1c';
  const coupletWords = (t: string) => t.trim().split(/\s+/).filter(Boolean);
  const coupletSize = (words: string[]) => {
    if (!words.length) return 40;
    const step = Math.min(72, 600 / words.length);
    let size = Math.min(40, step * 0.72);
    do { ctx.font = `600 ${size}px "Barlow Semi Condensed", "Be Vietnam Pro", sans-serif`; if (Math.max(...words.map((w) => ctx.measureText(w.toUpperCase()).width)) <= POSTER_COUPLET_ZONE.maxTextW) break; size -= 2; } while (size > 18);
    return size;
  };
  const leftWords = coupletWords(text?.cau_doi_trai?.trim() || DEFAULT_COUPLET_LEFT);
  const rightWords = coupletWords(text?.cau_doi_phai?.trim() || DEFAULT_COUPLET_RIGHT);
  const sharedSize = Math.min(coupletSize(leftWords), coupletSize(rightWords));
  const couplet = (words: string[], cx: number) => {
    if (!words.length) return;
    const top = 300, bottom = 900, step = Math.min(72, (bottom - top) / words.length);
    ctx.font = `600 ${sharedSize}px "Barlow Semi Condensed", "Be Vietnam Pro", sans-serif`;
    const y0 = (top + bottom) / 2 - ((words.length - 1) * step) / 2;
    words.forEach((w, i) => ctx.fillText(w.toUpperCase(), cx, y0 + i * step));
  };
  couplet(leftWords, POSTER_COUPLET_ZONE.leftCx);
  couplet(rightWords, POSTER_COUPLET_ZONE.rightCx);
  ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
}

/** Đường kính số tròn (mm) theo cỡ chữ của dòng, tối đa 5 mm. */
const duongKinhSo = (fontMm: number) => Math.min(fontMm * 0.72, 5);
/** Khoảng trống cần ở mỗi bên dòng chữ (mm) để số nằm gọn trong ô. */
export const choCanChoSo = (fontMm: number) => duongKinhSo(fontMm) * 1.3 + 0.3;

/**
 * Ông nhiều vợ (utils/nhieuVo.ts): dòng nào mang số tròn ①②③ — số thứ tự
 * vợ ở tên một bà, số của mẹ ở tên người con. Mặc định dòng tên đầu tiên;
 * có `choTrong` (khoảng trống mỗi bên dòng, mm) thì lấy dòng tên đầu tiên
 * còn đủ chỗ cho số, không dòng nào đủ thì dòng rộng chỗ nhất. Các dòng
 * khác: undefined.
 */
export function soTronCuaDong(
  lines: PosterTextLine[],
  so: SoNhieuVo,
  choTrong?: (line: PosterTextLine) => number,
): (number | undefined)[] {
  const out: (number | undefined)[] = lines.map(() => undefined);
  const nhom = new Map<string, number[]>();
  lines.forEach((l, i) => {
    if (l.kind !== 'wife' && l.kind !== 'main') return;
    const key = `${l.kind}:${l.memberId}`;
    nhom.set(key, [...(nhom.get(key) ?? []), i]);
  });
  for (const idx of nhom.values()) {
    const l = lines[idx[0]];
    const n = l.kind === 'wife' ? so.soVo.get(l.memberId) : so.soMe.get(l.memberId);
    if (n === undefined) continue;
    let chon = idx[0];
    if (choTrong) {
      const cho = idx.map((i) => choTrong(lines[i]));
      const vua = idx.findIndex((_, k) => cho[k] >= choCanChoSo(lines[idx[k]].fontMm));
      chon = idx[vua >= 0 ? vua : cho.indexOf(Math.max(...cho))];
    }
    out[chon] = n;
  }
  return out;
}

/**
 * Vị trí số tròn của một dòng chữ rộng `tw` căn giữa ô: đường kính, x tâm số
 * và x tâm chữ. Còn chỗ thì số nằm trong ô, sát trước chữ; dòng gần kín ô
 * thì tâm số nằm trên viền trái (thò ra khe giữa hai ô ≤ 2,5 mm, khe tối
 * thiểu 3–4 mm) và chữ dịch phải vừa đủ cho khỏi đè, trong phần đệm còn lại.
 */
export function choSoTron(tw: number, fontMm: number, boxX: number, boxW: number) {
  // Đường kính theo cỡ chữ nhưng tối đa 5 mm: tên đời 1–2 chữ to, số nằm
  // trên viền trái chỉ thò ra ≤ 2,5 mm, vẫn trong khe tối thiểu 3 mm.
  const d = duongKinhSo(fontMm);
  const gap = d * 0.3;
  const textX0 = boxX + (boxW - tw) / 2;
  let cx = textX0 - gap - d / 2;
  let shift = 0;
  if (cx - d / 2 < boxX + 0.3) {
    cx = boxX;
    const need = boxX + d / 2 + gap - textX0;
    if (need > 0) shift = Math.min(need, Math.max(0, (boxW - tw) / 2 - 0.3));
  }
  return { d, cx, textX: boxX + boxW / 2 + shift };
}

/**
 * Vẽ số tròn bên trái một dòng chữ căn giữa ô (vị trí theo choSoTron); trả
 * về x tâm để vẽ chữ. Chỉ vẽ, không đổi bố cục (khổ in đã canh vừa giữ
 * nguyên). Font của dòng chữ phải đang được đặt.
 */
export function drawPosterSoTron(
  ctx: Ctx,
  so: number,
  text: string,
  fontMm: number,
  capEm: number,
  boxX: number,
  boxW: number,
  baseline: number,
  color: string,
  setFont: (weight: number, mm: number, family?: string) => void,
): number {
  const { d, cx, textX } = choSoTron(ctx.measureText(text).width, fontMm, boxX, boxW);
  const cy = baseline - (fontMm * capEm) / 2;
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, d / 2, 0, Math.PI * 2);
  ctx.fillStyle = '#fffdf5';
  ctx.fill();
  ctx.lineWidth = Math.max(0.25, fontMm * 0.07);
  ctx.strokeStyle = color;
  ctx.stroke();
  setFont(700, d * (so > 9 ? 0.55 : 0.72), 'Be Vietnam Pro');
  ctx.fillStyle = color;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(String(so), cx, cy + d * 0.03);
  ctx.restore();
  return textX;
}

/**
 * Chữ nhãn nhỏ cạnh tên trên poster: con thừa tự, con nuôi, con riêng của
 * vợ; vợ kế, vợ lẽ. Con đẻ, vợ cả: không có nhãn.
 */
export function nhanLoaiPoster(m: Member | undefined): string | null {
  if (!m) return null;
  if (m.vai_tro === 'vo_dau') {
    const lv = chuanLoaiVo(m.loai_vo);
    return lv === 'ke' ? 'vợ kế' : lv === 'le' ? 'vợ lẽ' : null;
  }
  const lc = chuanLoaiCon(m.loai_con);
  return lc === 'thua_tu' ? 'thừa tự' : lc === 'nuoi' ? 'con nuôi' : lc === 'rieng' ? 'con riêng' : null;
}

/** Cỡ chữ nhãn (mm): nửa cỡ dòng, không dưới 2,6 mm cho còn đọc được. */
const coNhan = (fontMm: number) => Math.min(Math.max(fontMm * 0.5, 2.6), 4);

/** Chỗ đặt nhãn cạnh một dòng chữ (mm): x tâm chữ, mép trái và bề rộng khung nhãn. */
export interface ChoNhan {
  textX: number;
  x0: number;
  w: number;
  size: number;
}

/**
 * Tìm chỗ cho nhãn bên phải một dòng chữ trong ô, không đổi bố cục. Đủ chỗ
 * bên phải thì chữ giữ nguyên giữa ô; không đủ mà cả dòng còn rộng thì dịch
 * chữ sang trái, chữ + nhãn cân giữa ô. Dòng có số ①②③ (`coSo`) thì chữ đã
 * đặt theo số, chỉ dùng chỗ bên phải. Không vừa: null. Font của dòng chữ
 * phải đang được đặt.
 */
export function datNhanPoster(
  ctx: Ctx,
  nhan: string,
  text: string,
  fontMm: number,
  boxX: number,
  boxW: number,
  textX: number,
  coSo: boolean,
  setFont: (weight: number, mm: number, family?: string) => void,
): ChoNhan | null {
  const tw = ctx.measureText(text).width;
  const size = coNhan(fontMm);
  ctx.save();
  setFont(600, size, 'Be Vietnam Pro');
  const w = ctx.measureText(nhan).width + size * 0.6;
  ctx.restore();
  const gap = Math.max(0.8, fontMm * 0.2);
  const right = boxX + boxW - 0.6;
  if (textX + tw / 2 + gap + w <= right) return { textX, x0: textX + tw / 2 + gap, w, size };
  if (coSo) return null;
  const group = tw + gap + w;
  if (group > boxW - 2) return null;
  const left = boxX + (boxW - group) / 2;
  return { textX: left + tw / 2, x0: left + tw + gap, w, size };
}

/**
 * Vẽ nhãn (khung viền đứt như trên cây): mép trái `x0`, rộng `w`, tâm dọc
 * `cy` (mm).
 */
export function vePosterNhan(
  ctx: Ctx,
  nhan: string,
  x0: number,
  w: number,
  size: number,
  cy: number,
  setFont: (weight: number, mm: number, family?: string) => void,
) {
  const h = size * 1.2;
  ctx.save();
  setFont(600, size, 'Be Vietnam Pro');
  ctx.setLineDash([size * 0.35, size * 0.25]);
  ctx.lineWidth = 0.25;
  ctx.strokeStyle = '#78716c';
  ctx.strokeRect(x0, cy - h / 2, w, h);
  ctx.fillStyle = '#57534e';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText(nhan, x0 + size * 0.3, cy);
  ctx.restore();
}

/** Nhãn một người chưa có chỗ cạnh dòng nào: vẽ thành dòng riêng nếu ô còn chỗ. */
export interface NhanRieng {
  memberId: string;
  nhan: string;
  /** Chỉ số dòng cuối của người đó (nhãn nằm ngay dưới dòng này). */
  sauDong: number;
  /** Chiều cao dòng nhãn (mm), gồm khoảng cách phía trên. */
  cao: number;
  size: number;
  w: number;
}

/**
 * Xếp nhãn loại con / loại vợ cho các dòng chữ của một ô (hoặc một người
 * trong khối). Mỗi người có nhãn: dòng đầu tiên của người đó còn chỗ (tên
 * trước, tên kín ô thì tới dòng năm sinh – mất) — xem datNhanPoster. `x0s`:
 * x tâm chữ từng dòng khi không có nhãn; `coSo`: dòng có số ①②③. `fontDong`
 * đặt font của một dòng chữ. Người không vừa dòng nào: trong `rieng`.
 */
export function xepNhanPoster(
  ctx: Ctx,
  lines: PosterTextLine[],
  byId: Map<string, Member>,
  boxX: number,
  boxW: number,
  x0s: number[],
  coSo: boolean[],
  fontDong: (line: PosterTextLine) => void,
  setFont: (weight: number, mm: number, family?: string) => void,
): { theoDong: ((ChoNhan & { nhan: string }) | undefined)[]; rieng: NhanRieng[] } {
  const theoDong: ((ChoNhan & { nhan: string }) | undefined)[] = lines.map(() => undefined);
  const daCo = new Set<string>();
  const cuoi = new Map<string, number>();
  lines.forEach((l, i) => {
    if (l.kind !== 'placeholder') cuoi.set(l.memberId, i);
  });
  lines.forEach((line, i) => {
    if (line.kind === 'placeholder' || daCo.has(line.memberId)) return;
    const nhan = nhanLoaiPoster(byId.get(line.memberId));
    if (!nhan) return;
    fontDong(line);
    const cho = datNhanPoster(ctx, nhan, line.text, line.fontMm, boxX, boxW, x0s[i], coSo[i], setFont);
    if (!cho) return;
    theoDong[i] = { ...cho, nhan };
    daCo.add(line.memberId);
  });
  const rieng: NhanRieng[] = [];
  for (const [memberId, sauDong] of cuoi) {
    if (daCo.has(memberId)) continue;
    const nhan = nhanLoaiPoster(byId.get(memberId));
    if (!nhan) continue;
    const size = coNhan(lines[sauDong].fontMm);
    ctx.save();
    setFont(600, size, 'Be Vietnam Pro');
    const w = ctx.measureText(nhan).width + size * 0.6;
    ctx.restore();
    if (w > boxW - 2) continue;
    rieng.push({ memberId, nhan, sauDong, cao: size * 1.2 + 0.8, size, w });
  }
  return { theoDong, rieng };
}

export function drawPoster(
  ctx: Ctx,
  layout: PosterLayout,
  members: Member[],
  frameImg: unknown | null,
  dateStr: string,
  text?: PosterTextSettings,
  qrUrl?: string,
  so?: SoNhieuVo,
): QrPlacement | null {
  const fontSpec = POSTER_FONTS[layout.font];
  ctx.fillStyle = '#f7ead0';
  ctx.fillRect(0, 0, POSTER_MM.w, POSTER_MM.h);
  if (frameImg) ctx.drawImage(frameImg, 0, 0, POSTER_MM.w, POSTER_MM.h);
  drawPosterTitle(ctx, members, text);
  const mmFont = (weight: number, mm: number, family = fontSpec.family) => {
    ctx.font = `${weight} ${mm}px "${family}", "Be Vietnam Pro", sans-serif`;
  };

  // Line gấp khúc vuông góc, vẽ trước ô. Nét 1,2mm đỏ đậm; nối theo mẹ đứt nét cam.
  ctx.lineCap = 'square';
  for (const line of layout.lines) {
    ctx.beginPath();
    for (const seg of line.segments) {
      ctx.moveTo(seg.x1, seg.y1);
      ctx.lineTo(seg.x2, seg.y2);
    }
    ctx.lineWidth = 1.2;
    if (line.motherLink) {
      ctx.strokeStyle = '#ea580c';
      ctx.setLineDash([4, 3]);
    } else {
      ctx.strokeStyle = '#b91c1c';
      ctx.setLineDash([]);
    }
    ctx.stroke();
  }
  ctx.setLineDash([]);

  // Ô/khối: nền trắng ngà đặc, viền đỏ; chồng đỏ, vợ đen, con gái xanh dương.
  const byId = new Map(members.map((m) => [m.id, m]));
  for (const box of layout.boxes) {
    ctx.fillStyle = '#fffdf5';
    ctx.strokeStyle = '#b91c1c';
    ctx.lineWidth = box.doi <= 4 ? 0.7 : 0.5;
    ctx.beginPath();
    ctx.rect(box.x, box.y, box.w, box.h);
    ctx.fill();
    ctx.stroke();
    if (box.kind === 'block') {
      ctx.strokeStyle = '#d6d3d1';
      ctx.lineWidth = 0.35;
      for (let i = 1; i < box.personTops.length; i++) {
        const y = box.personTops[i] - 1;
        ctx.beginPath();
        ctx.moveTo(box.x + 1, y);
        ctx.lineTo(box.x + box.w - 1, y);
        ctx.stroke();
      }
    }
    ctx.textAlign = 'center';
    ctx.textBaseline = 'alphabetic';
    let cursor = box.y + 2; // đệm trên 2mm khớp linesHeightMm
    const choTrong = (l: PosterTextLine) => {
      mmFont(fontSpec.weight, l.fontMm);
      return (box.w - ctx.measureText(l.text).width) / 2;
    };
    const soDong = so ? soTronCuaDong(box.textLines, so, choTrong) : [];
    const x0s = box.textLines.map((l, i) => {
      if (soDong[i] === undefined) return box.x + box.w / 2;
      mmFont(fontSpec.weight, l.fontMm);
      return choSoTron(ctx.measureText(l.text).width, l.fontMm, box.x, box.w).textX;
    });
    const { theoDong: nhanDong, rieng } = xepNhanPoster(
      ctx, box.textLines, byId, box.x, box.w, x0s, soDong.map((n) => n !== undefined),
      (l) => mmFont(fontSpec.weight, l.fontMm), mmFont,
    );
    // Nhãn không vừa cạnh dòng nào: thành dòng riêng ngay dưới người đó nếu
    // đáy ô còn trống; ô khối thì chỉ ở người cuối (không đẩy chữ người dưới
    // qua vạch ngăn).
    const rongDuoi = () =>
      box.y + box.h - 1.5 - box.textLines.reduce((sum, l) => sum + l.gapBeforeMm + l.fontMm * 1.25, box.y + 2);
    let du = rieng.length ? rongDuoi() : 0;
    const dongRieng = new Map(rieng.map((r) => [r.sauDong, r]));
    const nguoiCuoi = box.kind === 'block' ? box.personTops[box.personTops.length - 1] - 1 : -Infinity;
    box.textLines.forEach((line, i) => {
      cursor += line.gapBeforeMm;
      const person = byId.get(line.memberId);
      const color =
        line.kind === 'placeholder' ? '#e60000'
        : line.kind === 'wife' ? '#1c1917'
        : person?.vai_tro === 'con_gai' ? '#0000cc'
        : line.kind === 'life' && person?.vai_tro === 'vo_dau' ? '#1c1917'
        : '#e60000';
      mmFont(fontSpec.weight, line.fontMm);
      const baseline = cursor + line.fontMm * fontSpec.capHeightEm + line.fontMm * 0.12;
      const soTron = soDong[i];
      if (soTron !== undefined) {
        drawPosterSoTron(ctx, soTron, line.text, line.fontMm, fontSpec.capHeightEm, box.x, box.w, baseline, color, mmFont);
      }
      const nhan = nhanDong[i];
      ctx.fillStyle = color;
      ctx.fillText(line.text, nhan ? nhan.textX : x0s[i], baseline);
      if (nhan) vePosterNhan(ctx, nhan.nhan, nhan.x0, nhan.w, nhan.size, baseline - (line.fontMm * fontSpec.capHeightEm) / 2, mmFont);
      cursor += line.fontMm * 1.25;
      const r = dongRieng.get(i);
      if (r && r.cao <= du && cursor >= nguoiCuoi) {
        vePosterNhan(ctx, r.nhan, box.x + (box.w - r.w) / 2, r.w, r.size, cursor + r.cao - r.size * 0.6 - 0.2, mmFont);
        cursor += r.cao;
        du -= r.cao;
      }
    });
    ctx.textAlign = 'left';
  }

  // Huy hiệu số đời trên đầu mỗi khung (bổ sung 012): tròn đỏ chữ trắng,
  // đường kính 5mm, chỉ số đời; chữ số cao ~3mm (Be Vietnam Pro cap 0,74em
  // × 4,1mm ≈ 3,03mm), đậm 700 — đúng weight printExport đã nạp/kiểm font.
  ctx.textAlign = 'center';
  ctx.textBaseline = 'alphabetic';
  for (const badge of layout.badges) {
    ctx.fillStyle = '#b91c1c';
    ctx.beginPath();
    ctx.arc(badge.cx, badge.cy, badge.r, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    mmFont(700, 4.1, 'Be Vietnam Pro');
    ctx.fillText(String(badge.doi), badge.cx, badge.cy + 1.52);
  }

  // Nhãn đời: toạ độ từ posterLayout (đã tránh chồng ô/line, script kiểm
  // kiem-pha-do kiểm cùng toạ độ này).
  ctx.textAlign = 'center';
  for (const label of layout.labels) {
    const { cx, cy } = label;
    ctx.fillStyle = '#b91c1c';
    ctx.beginPath();
    ctx.arc(cx, cy, label.r, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    mmFont(700, 4.2, 'Be Vietnam Pro');
    ctx.fillText('ĐỜI', cx, cy - 0.5);
    mmFont(800, 7, 'Be Vietnam Pro');
    ctx.fillText(String(label.doi), cx, cy + 6.5);
  }
  ctx.textAlign = 'left';

  // Chân trang trong khung, phía trên viền hoa văn.
  mmFont(600, 5.5, 'Be Vietnam Pro');
  ctx.fillStyle = '#57534e';
  ctx.textAlign = 'center';
  ctx.fillText(
    `Khổ 120×240 cm • ${members.length} người • In ngày ${dateStr}`,
    POSTER_MM.w / 2,
    POSTER_MM.h - 38, // trên viền hoa văn, dưới vùng cây
  );
  ctx.textAlign = 'left';
  // Mã QR (tuỳ chọn): chỉ vẽ ở chỗ trống thật, không đè cây; không có chỗ thì bỏ.
  return qrUrl ? drawQrIfFits(ctx, layout, qrUrl) : null;
}
