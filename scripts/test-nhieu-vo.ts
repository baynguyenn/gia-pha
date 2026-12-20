// Test một ông nhiều vợ (src/utils/nhieuVo.ts, computeEldestSonIds):
//   - số ①②③ của các bà: theo thứ tự vợ, thiếu/trùng thì đếm liền;
//   - số mẹ của từng người con;
//   - con trưởng: con trai lớn nhất của vợ cả, vợ cả không có con trai thì
//     sang bà hai; con chưa ghi mẹ xét cùng con vợ cả theo thứ tự con (không
//     bị đẩy xuống, cũng không vượt); bố một vợ như cũ.
// Chạy: node scripts/run-tests.mjs nhieu-vo
import type { Member } from '../src/types/genealogy';
import { computeEldestSonIds } from '../src/utils/genealogyRules';
import { hangMe, soNhieuVo, tenBa, voTheoChong } from '../src/utils/nhieuVo';
import { choCanChoSo, drawPosterSoTron, soTronCuaDong } from '../src/utils/posterDraw';
import type { PosterTextLine } from '../src/utils/posterLayout';

let pass = 0;
let fail = 0;
function check(name: string, got: unknown, want: unknown) {
  if (JSON.stringify(got) === JSON.stringify(want)) {
    pass++;
  } else {
    fail++;
    console.error(`✗ ${name}\n   được: ${JSON.stringify(got)}\n   cần:  ${JSON.stringify(want)}`);
  }
}

const mk = (id: string, vai_tro: Member['vai_tro'], more: Partial<Member> = {}): Member =>
  ({
    id,
    ho_ten: id,
    ten_khac: '',
    vai_tro,
    gioi_tinh: vai_tro === 'xuat_dinh' ? 'Nam' : 'Nu',
    doi: 2,
    id_bo: '',
    id_chong: '',
    id_me: '',
    thu_tu: 1,
    trang_thai: 'con_song',
    nam_sinh: '',
    ngay_mat: '',
    ngay_gio_am: '',
    thong_tin_chong: '',
    ghi_chu: '',
    dia_chi: '',
    noi_cong_tac: '',
    ...more,
  }) as unknown as Member;

// Ông A ba vợ (thứ tự 1, 2, 3, nhập lộn xộn). Con:
//   A_c1 con gái bà cả (thứ 1), A_c2 trai bà hai (thứ 2), A_c3 trai bà cả (thứ 3),
//   A_c4 trai chưa ghi mẹ (thứ 4), A_c5 trai bà ba (thứ 5).
const A = mk('A', 'xuat_dinh', { doi: 1 });
const AV3 = mk('AV3', 'vo_dau', { id_chong: 'A', thu_tu: 3, doi: 1 });
const AV1 = mk('AV1', 'vo_dau', { id_chong: 'A', thu_tu: 1, doi: 1 });
const AV2 = mk('AV2', 'vo_dau', { id_chong: 'A', thu_tu: 2, doi: 1 });
const A_c1 = mk('A_c1', 'con_gai', { id_bo: 'A', id_me: 'AV1', thu_tu: 1 });
const A_c2 = mk('A_c2', 'xuat_dinh', { id_bo: 'A', id_me: 'AV2', thu_tu: 2 });
const A_c3 = mk('A_c3', 'xuat_dinh', { id_bo: 'A', id_me: 'AV1', thu_tu: 3 });
const A_c4 = mk('A_c4', 'xuat_dinh', { id_bo: 'A', thu_tu: 4 });
const A_c5 = mk('A_c5', 'xuat_dinh', { id_bo: 'A', id_me: 'AV3', thu_tu: 5 });
// Con trưởng A_c3 có con trai: đích tôn.
const A_c3_c1 = mk('A_c3_c1', 'xuat_dinh', { doi: 3, id_bo: 'A_c3', thu_tu: 1 });

// Ông B hai vợ, vợ cả chỉ có con gái: con trưởng là con trai bà hai.
const B = mk('B', 'xuat_dinh', { doi: 1, thu_tu: 2 });
const BV1 = mk('BV1', 'vo_dau', { id_chong: 'B', thu_tu: 1, doi: 1 });
const BV2 = mk('BV2', 'vo_dau', { id_chong: 'B', thu_tu: 2, doi: 1 });
const B_c1 = mk('B_c1', 'con_gai', { id_bo: 'B', id_me: 'BV1', thu_tu: 1 });
const B_c2 = mk('B_c2', 'xuat_dinh', { id_bo: 'B', id_me: 'BV2', thu_tu: 2 });

// Ông C hai vợ, thứ tự vợ thiếu (0) và trùng: đếm 1, 2 theo thứ tự trên cây;
// các con chưa ghi mẹ: con trưởng theo thứ tự con như cũ.
const C = mk('C', 'xuat_dinh', { doi: 1, thu_tu: 3 });
const CVa = mk('CVa', 'vo_dau', { id_chong: 'C', thu_tu: 0, doi: 1 });
const CVb = mk('CVb', 'vo_dau', { id_chong: 'C', thu_tu: 0, doi: 1 });
const C_c1 = mk('C_c1', 'xuat_dinh', { id_bo: 'C', thu_tu: 2 });
const C_c2 = mk('C_c2', 'xuat_dinh', { id_bo: 'C', thu_tu: 1 });

// Ông D một vợ: không đánh số; con trưởng là con trai thứ nhỏ nhất.
const D = mk('D', 'xuat_dinh', { doi: 1, thu_tu: 4 });
const DV = mk('DV', 'vo_dau', { id_chong: 'D', doi: 1 });
const D_c1 = mk('D_c1', 'xuat_dinh', { id_bo: 'D', id_me: 'DV', thu_tu: 2 });
const D_c2 = mk('D_c2', 'xuat_dinh', { id_bo: 'D', thu_tu: 1 });

// Ông E hai vợ, một con ghi mẹ là người không phải vợ của E: không có số.
const E = mk('E', 'xuat_dinh', { doi: 1, thu_tu: 5 });
const EV1 = mk('EV1', 'vo_dau', { id_chong: 'E', thu_tu: 1, doi: 1 });
const EV2 = mk('EV2', 'vo_dau', { id_chong: 'E', thu_tu: 2, doi: 1 });
const E_c1 = mk('E_c1', 'xuat_dinh', { id_bo: 'E', id_me: 'DV', thu_tu: 1 });

const members = [
  A, AV3, AV1, AV2, A_c1, A_c2, A_c3, A_c4, A_c5, A_c3_c1,
  B, BV1, BV2, B_c1, B_c2,
  C, CVa, CVb, C_c1, C_c2,
  D, DV, D_c1, D_c2,
  E, EV1, EV2, E_c1,
];

// Các vợ xếp theo thứ tự.
check('vợ của A xếp theo thứ tự', voTheoChong(members).get('A')!.map((w) => w.id), ['AV1', 'AV2', 'AV3']);

const { soVo, soMe } = soNhieuVo(members);
check('số bà của A', ['AV1', 'AV2', 'AV3'].map((id) => soVo.get(id)), [1, 2, 3]);
check('thứ tự vợ thiếu, trùng: đếm 1, 2', ['CVa', 'CVb'].map((id) => soVo.get(id)), [1, 2]);
check('một vợ: không đánh số', soVo.has('DV'), false);
check('số mẹ con A', ['A_c1', 'A_c2', 'A_c3', 'A_c5'].map((id) => soMe.get(id)), [1, 2, 1, 3]);
check('con chưa ghi mẹ: không có số', soMe.has('A_c4'), false);
check('bố một vợ: con không có số', soMe.has('D_c1'), false);
check('mẹ không phải vợ của bố: không có số', soMe.has('E_c1'), false);
check('cháu (bố một vợ): không có số', soMe.has('A_c3_c1'), false);

check('tên bà', [1, 2, 3, 4, 11].map(tenBa), ['bà cả', 'bà hai', 'bà ba', 'bà tư', 'bà 11']);
const wivesA = voTheoChong(members).get('A');
check('hạng mẹ (chưa ghi mẹ: hạng 0)', [A_c3, A_c2, A_c5, A_c4].map((k) => hangMe(k, wivesA)), [0, 1, 2, 0]);
check('hạng mẹ khi bố một vợ', hangMe(D_c1, voTheoChong(members).get('D')), 0);

// Con trưởng theo vợ cả.
const { eldestSonIds, directGrandsonIds } = computeEldestSonIds(members);
check('A: con trưởng là con trai lớn nhất của vợ cả (không phải con bà hai sinh trước)', eldestSonIds.has('A_c3'), true);
check('A: con bà hai không phải con trưởng', eldestSonIds.has('A_c2'), false);
check('A: con chưa ghi mẹ sinh sau không vượt con vợ cả', eldestSonIds.has('A_c4'), false);
check('đích tôn theo con trưởng mới', directGrandsonIds.has('A_c3_c1'), true);
check('B: vợ cả không có con trai thì sang bà hai', eldestSonIds.has('B_c2'), true);
check('C: chưa ghi mẹ ai thì theo thứ tự con', eldestSonIds.has('C_c2'), true);
check('D: một vợ, theo thứ tự con như cũ', [eldestSonIds.has('D_c2'), eldestSonIds.has('D_c1')], [true, false]);

// Hai vợ, con lớn chưa ghi mẹ, con bà hai đã ghi: con lớn giữ sao con trưởng
// (chưa biết là con bà nào thì không đẩy xuống).
const F = mk('F', 'xuat_dinh', { doi: 1 });
const FV1 = mk('FV1', 'vo_dau', { id_chong: 'F', thu_tu: 1, doi: 1 });
const FV2 = mk('FV2', 'vo_dau', { id_chong: 'F', thu_tu: 2, doi: 1 });
const F_c1 = mk('F_c1', 'xuat_dinh', { id_bo: 'F', thu_tu: 1 });
const F_c2 = mk('F_c2', 'xuat_dinh', { id_bo: 'F', id_me: 'FV2', thu_tu: 2 });
check(
  'F: con lớn chưa ghi mẹ vẫn là con trưởng, con bà hai không vượt',
  [...computeEldestSonIds([F, FV1, FV2, F_c1, F_c2]).eldestSonIds],
  ['F_c1'],
);

// Nối theo mẹ (id_bo là con gái trong họ): không xét vợ.
const G = mk('G', 'con_gai', { doi: 2 });
const G_c1 = mk('G_c1', 'xuat_dinh', { doi: 3, id_bo: 'G', id_me: 'G', thu_tu: 2 });
const G_c2 = mk('G_c2', 'xuat_dinh', { doi: 3, id_bo: 'G', id_me: 'G', thu_tu: 1 });
check('nối theo mẹ: theo thứ tự con', computeEldestSonIds([G, G_c1, G_c2]).eldestSonIds.has('G_c2'), true);

// --- Bản in poster 120×240 cm: số tròn chỉ vẽ, không đổi bố cục ---
const dong = (memberId: string, kind: PosterTextLine['kind'], text = 'X'): PosterTextLine => ({
  text, fontMm: 6, kind, memberId, gapBeforeMm: 0,
});
const soIn = {
  soVo: new Map([['V1', 1], ['V2', 2]]),
  soMe: new Map([['C1', 2]]),
};
check(
  'poster: số ở dòng tên đầu của bà và của con, dòng khác không',
  soTronCuaDong(
    [dong('C1', 'main'), dong('C1', 'main'), dong('C1', 'life'), dong('V1', 'wife'), dong('V1', 'wife'), dong('V1', 'life'), dong('V2', 'wife'), dong('X', 'main')],
    soIn,
  ),
  [2, undefined, undefined, 1, undefined, undefined, 2, undefined],
);

{
  // Tên chữ to xuống dòng: dòng đầu kín ô thì số sang dòng tên còn chỗ,
  // không dòng nào đủ chỗ thì dòng rộng chỗ nhất.
  const cho: Record<string, number> = { NGUYEN: 1, 'THI BA': 9, 'VAN HAI': 2, HAI2: 3 };
  const dongs = [
    dong('C1', 'main', 'NGUYEN'), dong('C1', 'main', 'THI BA'), dong('C1', 'life'),
    dong('V2', 'wife', 'NGUYEN'), dong('V2', 'wife', 'HAI2'), dong('V2', 'wife', 'VAN HAI'),
  ];
  check(
    'poster: số sang dòng tên còn chỗ',
    soTronCuaDong(dongs, soIn, (l) => cho[l.text] ?? 0),
    [undefined, 2, undefined, undefined, 2, undefined],
  );
  check('poster: chỗ cần cho số chữ 6 mm', +choCanChoSo(6).toFixed(2), 5.92);
}

// ctx giả: chữ rộng 3 mm mỗi ký tự; ghi lại vòng tròn đã vẽ.
function ctxGia() {
  const arcs: { x: number; r: number }[] = [];
  const ctx = {
    measureText: (t: string) => ({ width: t.length * 3 }),
    arc: (x: number, _y: number, r: number) => arcs.push({ x, r }),
    save() {}, restore() {}, beginPath() {}, fill() {}, stroke() {}, fillText() {},
  };
  return { ctx, arcs };
}
const datFont = () => {};
{
  // Ô rộng 40 mm, chữ 12 mm: số nằm trong ô, trước chữ; chữ vẫn căn giữa.
  const { ctx, arcs } = ctxGia();
  const x = drawPosterSoTron(ctx, 1, 'ABCD', 6, 0.7, 100, 40, 50, '#000', datFont);
  const textTrai = 100 + (40 - 12) / 2;
  check('poster: còn chỗ thì chữ giữ nguyên giữa ô', x, 120);
  check('poster: số nằm trong ô', arcs[0].x - arcs[0].r >= 100, true);
  check('poster: số không đè chữ', arcs[0].x + arcs[0].r <= textTrai, true);
}
{
  // Ô 28 mm, chữ 24 mm (gần kín): tâm số trên viền trái, chữ dịch phải
  // trong phần đệm, không tràn viền phải.
  const { ctx, arcs } = ctxGia();
  const x = drawPosterSoTron(ctx, 3, 'ABCDEFGH', 6, 0.7, 100, 28, 50, '#000', datFont);
  check('poster: dòng kín thì tâm số trên viền trái', arcs[0].x, 100);
  check('poster: số thò ra khe nhỏ hơn khe 3 mm', arcs[0].r < 3, true);
  check('poster: chữ dịch phải nhưng không tràn viền phải', x > 114 && x + 12 <= 128, true);
}
{
  // Tên đời 1–2 chữ 15 mm: số tối đa 5 mm, thò ra khe ≤ 2,5 mm.
  const { ctx, arcs } = ctxGia();
  drawPosterSoTron(ctx, 2, 'ABCDEFGH', 15, 0.7, 100, 26, 50, '#000', datFont);
  check('poster: chữ to thì số vẫn vừa khe 3 mm', arcs[0].r <= 2.5 && arcs[0].x - arcs[0].r > 97, true);
}

console.log(`test-nhieu-vo: ${pass} đạt, ${fail} lỗi`);
if (fail) process.exit(1);
