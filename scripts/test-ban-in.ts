// Kiểm phần in khổ 120×240 cm (không cần trình duyệt):
//  - đếm liệt sỹ dùng chung một luật (utils/danhHieu);
//  - đo nhanh bản hàng ngang: cây quá rộng dừng sớm nhưng kết luận VỪA /
//    KHÔNG VỪA và bề ngang cần phải y như xếp đầy đủ;
//  - lời báo "cây không vừa khổ" nói đúng chiều bị vượt, bằng lời thường,
//    kèm việc người dùng làm được, không lộ tên phương án nội bộ.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { isLietSy } from '../src/utils/danhHieu.ts';
import { parseMembersCsv } from '../src/utils/csv.ts';
import { measurePoster } from '../src/utils/posterLayout.ts';
import { layoutRowPoster, measureRowPoster } from '../src/utils/posterRowLayout.ts';
import {
  chooseRowOptions,
  choosePosterOptions,
  hardPrintPlanInfo,
  isMartyr,
  posterPlanInfo,
} from '../src/utils/printExport.ts';
import type { Member } from '../src/types/genealogy.ts';

let pass = 0;
const ok = (c: boolean, m: string) => {
  if (!c) throw new Error(`TRƯỢT: ${m}`);
  pass++;
};

let seq = 0;
const mk = (
  id: string,
  doi: number,
  vai_tro: Member['vai_tro'] = 'xuat_dinh',
  id_bo = '',
  id_chong = '',
  thu_tu = 1,
): Member =>
  ({
    id,
    ho_ten: `NGUYỄN ${vai_tro === 'xuat_dinh' ? 'VĂN' : 'THỊ'} ${['AN', 'BÌNH', 'CƯỜNG', 'DŨNG', 'HẠNH'][seq++ % 5]}`,
    vai_tro,
    gioi_tinh: vai_tro === 'xuat_dinh' ? 'Nam' : 'Nu',
    doi,
    id_bo,
    id_chong,
    id_me: '',
    thu_tu,
    trang_thai: 'con_song',
    nam_sinh: String(1700 + doi * 25),
    ngay_mat: '',
    ngay_gio_am: '',
    giai_thuong: '',
    ghi_chu: '',
  }) as unknown as Member;

/** Một dòng độc đinh `gens` đời, mỗi ông một vợ: cây hẹp nhưng nhiều đời. */
function chain(gens: number): Member[] {
  const out: Member[] = [];
  for (let d = 1; d <= gens; d++) {
    out.push(mk(`C${d}`, d, 'xuat_dinh', d > 1 ? `C${d - 1}` : ''));
    out.push(mk(`C${d}v`, d, 'vo_dau', '', `C${d}`));
  }
  return out;
}

/** Cụ Tổ có `kids` con trai, mỗi con một vợ: cây ít đời nhưng rất rộng. */
function wide(kids: number): Member[] {
  const out: Member[] = [mk('T', 1), mk('Tv', 1, 'vo_dau', '', 'T')];
  for (let i = 1; i <= kids; i++) {
    out.push(mk(`K${i}`, 2, 'xuat_dinh', 'T', '', i));
    out.push(mk(`K${i}v`, 2, 'vo_dau', '', `K${i}`));
  }
  return out;
}

/** Cây đều: mỗi ông `kids` con trai, `gens` đời — vừa rộng vừa cao. */
function full(gens: number, kids: number): Member[] {
  const out: Member[] = [];
  const grow = (id: string, doi: number, bo: string, thu: number) => {
    out.push(mk(id, doi, 'xuat_dinh', bo, '', thu));
    out.push(mk(`${id}v`, doi, 'vo_dau', '', id));
    if (doi < gens) for (let i = 1; i <= kids; i++) grow(`${id}${i}`, doi + 1, id, i);
  };
  grow('T', 1, '', 1);
  return out;
}

const errorOf = (fn: () => unknown): string => {
  try {
    fn();
  } catch (e) {
    return e instanceof Error ? e.message : String(e);
  }
  return '';
};

// --- 1. Liệt sỹ -------------------------------------------------------------
const p = (giai_thuong: string, ghi_chu: string) => ({ giai_thuong, ghi_chu });
ok(isLietSy(p('', 'LIỆT SỸ chống Pháp')), 'ghi chú chữ hoa "LIỆT SỸ"');
ok(isLietSy(p('', 'Liệt sĩ, hy sinh 1968')), 'ghi chú "Liệt sĩ" (i ngắn, chữ thường)');
ok(isLietSy(p('Liệt sỹ', '')), 'ô danh hiệu "Liệt sỹ"');
ok(isLietSy(p('Huân chương; liệt  sĩ', '')), 'hai dấu cách vẫn nhận');
ok(isLietSy(p('', 'LIỆT SỸ'.normalize('NFD'))), 'chữ gõ dạng tổ hợp dấu (NFD) vẫn nhận');
ok(!isLietSy(p('', '')), 'trống thì không phải');
ok(!isLietSy(p('Chiến sĩ thi đua', 'Bị liệt nửa người')), '"chiến sĩ" / "liệt" riêng lẻ không tính');
ok(!isLietSy({ giai_thuong: undefined, ghi_chu: null } as unknown as Member), 'thiếu cột không lỗi');
ok(isMartyr({ giai_thuong: 'LIỆT SĨ', ghi_chu: '' } as Member), 'bản in dùng cùng luật (isMartyr)');

// --- 2. Dữ liệu mẫu: phương án in không đổi ----------------------------------
const sample = parseMembersCsv(readFileSync(join(process.cwd(), 'data/gia-pha-mau.csv'), 'utf8'));
ok(sample.length === 44, `mẫu có 44 người (${sample.length})`);
const sampleRow = measureRowPoster(sample);
ok(sampleRow.chosenKey === 'semi', `mẫu: bản hàng ngang chọn phương án đầu (${sampleRow.chosenKey})`);
ok(sampleRow.rows.every((r) => !r.widthOnly), 'mẫu: không dòng nào phải dừng sớm');
ok(measurePoster(sample).chosenKey !== null, 'mẫu: phả đồ trực quan vừa khổ');
ok(chooseRowOptions(sample).stretch === true, 'mẫu: chooseRowOptions trả phương án dãn kín khổ');
const sampleLayout = layoutRowPoster(sample, chooseRowOptions(sample));
ok(sampleLayout.fits && sampleLayout.boxes.length > 0 && !sampleLayout.widthOnly, 'mẫu: bố cục in đầy đủ ô');
const info = hardPrintPlanInfo(sample);
ok(info === hardPrintPlanInfo(sample), 'dòng thông tin ổn định khi gọi lại (đo một lần)');
ok(/đường nối cắt nhau/.test(info) && !/line/i.test(info), `dòng thông tin Admin nói "đường nối", không "line": ${info}`);
ok(/cm/.test(posterPlanInfo(sample)), 'dòng thông tin phả đồ có đơn vị cm');

// --- 3. Đo nhanh: cây quá rộng dừng sớm, kết luận y như xếp đầy đủ -----------
const big = full(7, 3); // 1093 ông + 1093 bà, đời 7 có 729 nhà
ok(big.length === 2186, `cây đều 7 đời × 3 con: ${big.length} người`);
const t0 = performance.now();
const bigRow = measureRowPoster(big);
const quickMs = performance.now() - t0;
ok(bigRow.chosen === null && bigRow.chosenKey === null, 'cây 2186 người: bản hàng ngang không vừa');
ok(bigRow.rows.length === 4 && bigRow.rows.every((r) => r.widthOnly && !r.fits), 'cả 4 phương án dừng sớm ở bề ngang');
ok(bigRow.rows.every((r) => r.needWcm > r.haveWcm), 'dừng sớm chỉ khi bề ngang thật sự vượt');
ok(bigRow.rows.every((r) => r.maxRowCount === 729), 'ghi đúng số ô của hàng đông nhất');
console.log(`  (đo nhanh 2186 người: ${quickMs.toFixed(0)} ms)`);

const mid = full(6, 3); // 728 người — xếp đầy đủ để đối chiếu
const midQuick = measureRowPoster(mid);
const midFull = layoutRowPoster(mid, { font: 'semi' });
const midSemi = midQuick.rows.find((r) => r.key === 'semi')!;
ok(!midFull.widthOnly && midFull.boxes.length > 0, 'không bật đo nhanh thì vẫn xếp đủ ô dù không vừa');
ok(midSemi.widthOnly && !midFull.fits, 'đo nhanh và xếp đầy đủ cùng kết luận KHÔNG VỪA');
ok(Math.abs(midSemi.needWcm * 10 - midFull.needW) < 0.001, `bề ngang cần giống nhau (${midSemi.needWcm * 10} / ${midFull.needW})`);
ok(midSemi.needHcm * 10 <= midFull.needH + 0.001, 'chiều cao đo nhanh là mức tối thiểu (≤ chiều cao thật)');

// --- 4. Lời báo không vừa khổ ------------------------------------------------
const plain = (msg: string, what: string) => {
  ok(msg.startsWith('Cây quá lớn so với khổ 120×240 cm'), `${what}: mở đầu bằng lời thường — ${msg}`);
  ok(/Theo chi/.test(msg) && /Theo đời/.test(msg), `${what}: chỉ cách in theo chi / theo đời`);
  ok(!/Barlow|Be Vietnam|nới mục|semi|cond|\bline\b/i.test(msg), `${what}: không lộ tên phương án nội bộ — ${msg}`);
};

// 4a. Quá rộng (3 đời… thật ra 2 đời, 400 con): phải nói bề ngang.
const wideTree = wide(400);
const wideRowMsg = errorOf(() => chooseRowOptions(wideTree));
plain(wideRowMsg, 'hàng ngang, cây rộng');
ok(/hàng đông người nhất vẫn cần rộng khoảng [\d,]+ cm/.test(wideRowMsg), `nêu bề ngang cần: ${wideRowMsg}`);
ok(/802 người, 2 đời/.test(wideRowMsg), 'nêu số người và số đời');
const widePosterMsg = errorOf(() => choosePosterOptions(wideTree));
plain(widePosterMsg, 'phả đồ, cây rộng');
ok(/cần rộng khoảng [\d,]+ cm/.test(widePosterMsg), `phả đồ nêu bề ngang cần: ${widePosterMsg}`);

// 4b. Quá cao (15 đời độc đinh): bề ngang vừa, phải nói chiều cao — lỗi cũ chỉ
// liệt kê bề ngang "cần 16cm/216cm" nên người đọc không hiểu vì sao không vừa.
const tallTree = chain(15);
const tallPoster = measurePoster(tallTree);
ok(tallPoster.chosenKey === null, '15 đời độc đinh: phả đồ không vừa');
ok(tallPoster.alternatives.every((a) => a.needWcm <= a.haveWcm), '…và lý do KHÔNG phải bề ngang');
const tallPosterMsg = errorOf(() => choosePosterOptions(tallTree));
plain(tallPosterMsg, 'phả đồ, cây cao');
ok(/cây có 15 đời nên cần cao khoảng [\d,]+ cm/.test(tallPosterMsg), `nêu chiều cao cần: ${tallPosterMsg}`);
ok(/bề ngang thì vừa/.test(tallPosterMsg) && !/cần rộng/.test(tallPosterMsg), 'không đổ cho bề ngang');
const tallRowMsg = errorOf(() => chooseRowOptions(tallTree));
plain(tallRowMsg, 'hàng ngang, cây cao');
ok(/cây có 15 đời nên cần cao/.test(tallRowMsg), `hàng ngang nêu chiều cao: ${tallRowMsg}`);

// 4c. Bản kia vừa thì chỉ sang bản kia.
let hinted = 0;
for (const gens of [9, 10, 11, 12]) {
  const t = chain(gens);
  const posterFits = measurePoster(t).chosenKey !== null;
  const rowFits = measureRowPoster(t).chosen !== null;
  if (!posterFits && rowFits) {
    const msg = errorOf(() => choosePosterOptions(t));
    plain(msg, `phả đồ ${gens} đời`);
    ok(/Bản “Xuất bản in gia phả” thì vừa với phạm vi này/.test(msg), `${gens} đời: chỉ sang bản hàng ngang — ${msg}`);
    ok(errorOf(() => chooseRowOptions(t)) === '', `${gens} đời: bản hàng ngang không báo lỗi`);
    hinted++;
  }
  if (!posterFits && !rowFits) {
    ok(!/thì vừa với phạm vi này/.test(errorOf(() => choosePosterOptions(t))), `${gens} đời: cả hai không vừa thì không chỉ sang bản kia`);
  }
}
ok(hinted > 0, 'có ít nhất một cây mà phả đồ không vừa nhưng bản hàng ngang vừa');

console.log(`test-ban-in: ${pass}/${pass} PASS`);
