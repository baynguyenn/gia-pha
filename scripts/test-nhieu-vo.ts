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

console.log(`test-nhieu-vo: ${pass} đạt, ${fail} lỗi`);
if (fail) process.exit(1);
