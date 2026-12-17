// Kiểm mã QR trên bản in khổ lớn 120×240 cm (không cần trình duyệt):
//  - vị trí/cỡ mã là hàm thuần, không đè ô / đường nối / nhãn của cả hai kiểu bản in;
//  - hết chỗ thì bỏ mã (null) chứ không đè; chỗ bên phải kín thì chuyển sang trái;
//  - bản vẽ: bật thì có ô đen nằm gọn trong khối mã, tắt thì không vẽ thêm gì.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseMembersCsv } from '../src/utils/csv.ts';
import { POSTER_MM, layoutPoster } from '../src/utils/posterLayout.ts';
import { layoutRowPoster } from '../src/utils/posterRowLayout.ts';
import { choosePosterOptions, chooseRowOptions } from '../src/utils/printExport.ts';
import { drawPoster } from '../src/utils/posterDraw.ts';
import { drawRowPoster } from '../src/utils/posterRowDraw.ts';
import {
  QR_CAPTION_MM, QR_CLEARANCE_MM, QR_EDGE, QR_SIZES_MM,
  layoutObstacles, planQrPlacement, qrDarkRuns, qrHostLabel, type QrRect,
} from '../src/utils/printQr.ts';
import { qrSvg } from '../src/utils/qrSvg.ts';

let pass = 0;
const ok = (c: boolean, m: string) => {
  if (!c) throw new Error(`TRƯỢT: ${m}`);
  pass++;
};
const hit = (a: QrRect, b: QrRect) =>
  a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;

const members = parseMembersCsv(readFileSync(join(process.cwd(), 'data/gia-pha-mau.csv'), 'utf8'));

// --- Hàm thuần ---
ok(qrHostLabel('https://gia-pha.example.com/') === 'gia-pha.example.com', 'host từ URL');
ok(qrHostLabel('http://localhost:5173/') === 'localhost:5173', 'host có cổng');
ok(qrHostLabel('không phải url') === 'không phải url', 'URL hỏng dùng nguyên chuỗi');

const url = 'https://gia-pha.example.com/';
const { size, path } = qrSvg(url, { margin: 3 });
const runs = qrDarkRuns(path);
ok(runs.length > 50, 'có nhiều dải ô đen');
ok(runs.every((r) => r.x >= 3 && r.y >= 3 && r.x + r.len <= size - 3 && r.y < size - 3), 'ô đen nằm trong vùng mã (trừ viền)');

// Khổ trống: ưu tiên góc dưới phải, cỡ 9 cm.
const empty = planQrPlacement([]);
ok(!!empty && empty.qr.w === 90 && empty.qr.h === 90, 'cỡ 9 cm khi trống');
ok(!!empty && empty.block.h === 90 + QR_CAPTION_MM, 'khối gồm cả hai dòng chữ');
ok(!!empty && empty.qr.x + empty.qr.w === QR_EDGE.right, 'sát bên phải');
ok(QR_SIZES_MM.every((s) => s >= 80 && s <= 100), 'cỡ trong 8–10 cm');
// Bên phải bị chặn thì sang trái; chặn cả hai cỡ thì bỏ.
const rightBlock: QrRect = { x: QR_EDGE.right - 50, y: 1100, w: 40, h: 40 };
const left = planQrPlacement([rightBlock]);
ok(!!left && left.qr.x === QR_EDGE.left, 'bên phải kín thì đặt bên trái');
const both = planQrPlacement([rightBlock, { x: QR_EDGE.left + 10, y: 1100, w: 40, h: 40 }]);
ok(both === null, 'kín cả hai bên thì bỏ mã');
// Sát (trong 5 mm) cũng tính là đè.
const near: QrRect = { x: empty!.block.x - QR_CLEARANCE_MM + 1, y: 0, w: 1, h: POSTER_MM.h };
ok(planQrPlacement([near])?.qr.x !== empty!.qr.x, 'sát dưới 5 mm thì tránh');

// --- Hai kiểu bản in trên dữ liệu mẫu ---
const layouts = {
  poster: layoutPoster(members, choosePosterOptions(members)),
  row: layoutRowPoster(members, chooseRowOptions(members)),
};
for (const [name, layout] of Object.entries(layouts)) {
  const placement = planQrPlacement(layoutObstacles(layout));
  ok(!!placement, `${name}: có chỗ đặt mã`);
  if (!placement) continue;
  const obs = layoutObstacles(layout);
  ok(!obs.some((o) => hit(placement.block, o)), `${name}: mã không đè cây`);
  ok(placement.block.x >= 0 && placement.block.x + placement.block.w <= POSTER_MM.w, `${name}: nằm trong khổ ngang`);
  ok(placement.block.y + placement.block.h <= POSTER_MM.h - 15, `${name}: nằm trên viền khung`);
  console.log(`  ${name}: mã ${placement.qr.w} mm tại x=${placement.qr.x}, y=${placement.qr.y}`);
}

// --- Vẽ: ctx giả ghi lại lệnh ---
function fakeCtx() {
  const rects: { x: number; y: number; w: number; h: number; fill: string }[] = [];
  let fill = '';
  const ctx = new Proxy({} as Record<string, unknown>, {
    get(t, k) {
      if (k === 'fillRect') return (x: number, y: number, w: number, h: number) => rects.push({ x, y, w, h, fill });
      if (k === 'measureText') return (s: string) => ({ width: s.length * 3 });
      if (k in t) return t[k as string];
      return () => undefined;
    },
    set(t, k, v) {
      if (k === 'fillStyle') fill = String(v);
      t[k as string] = v;
      return true;
    },
  });
  return { ctx, rects };
}
const draws = {
  poster: (c: unknown, q?: string) => drawPoster(c, layouts.poster, members, null, '1/1/2026', undefined, q),
  row: (c: unknown, q?: string) => drawRowPoster(c, layouts.row, members, null, '1/1/2026', undefined, q),
};
for (const [name, draw] of Object.entries(draws)) {
  const off = fakeCtx();
  ok(draw(off.ctx) === null, `${name}: tắt thì không có mã`);
  const on = fakeCtx();
  const placed = draw(on.ctx, url);
  ok(!!placed, `${name}: bật thì vẽ mã`);
  const extra = on.rects.length - off.rects.length;
  ok(extra > 50, `${name}: bật thì có thêm nhiều ô vẽ (${extra})`);
  const added = on.rects.slice(off.rects.length);
  ok(added.every((r) => r.x >= placed!.block.x - 0.01 && r.x + r.w <= placed!.block.x + placed!.block.w + 0.05), `${name}: mọi nét mã nằm trong khối`);
  ok(on.rects.slice(0, off.rects.length).every((r, i) => JSON.stringify(r) === JSON.stringify(off.rects[i])), `${name}: phần còn lại y như khi tắt`);
}

console.log(`test-qr-ban-in: ${pass}/${pass} PASS`);
