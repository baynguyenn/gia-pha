// Test con nuôi, con thừa tự, con riêng (src/utils/loaiCon.ts và nơi dùng):
//   - tiện ích: chuẩn loại con, bố mẹ đẻ, bố mẹ nuôi, câu mô tả;
//   - con trưởng: con đẻ trước, rồi thừa tự, rồi con nuôi; con riêng không tính;
//   - kiểm tra dữ liệu R10 (và R2, R6, R7 liên quan);
//   - Trước khi cưới: máu mủ theo bố mẹ đẻ, cấm cha mẹ nuôi – con nuôi, cha
//     dượng – con riêng, và "theo cây" khi chỉ là người trong họ qua nuôi dưỡng.
// Chạy: node scripts/run-tests.mjs loai-con
import type { Member } from '../src/types/genealogy';
import { computeEldestSonIds } from '../src/utils/genealogyRules';
import { checkDataRules } from '../src/utils/dataRules.mjs';
import { kiemTraHaiNguoi } from '../src/utils/honNhan';
import { dungSach } from '../src/utils/sachGiaPha';
import { formatChangeValue } from '../src/utils/changeLog';
import { CONFIRMED_DATA_FIELDS } from '../src/utils/confirmation';
import {
  boMeDeIds,
  boMeNuoiDuong,
  chuanLoaiCon,
  conDaChoDi,
  hangLoaiCon,
  moTaLoaiCon,
} from '../src/utils/loaiCon';

let pass = 0;
let fail = 0;
function check(name: string, cond: boolean, detail?: unknown) {
  if (cond) {
    pass++;
  } else {
    fail++;
    console.error(`✗ ${name}`, detail === undefined ? '' : JSON.stringify(detail, null, 1));
  }
}

const mk = (id: string, vai_tro: Member['vai_tro'], doi: number, more: Partial<Member> = {}): Member =>
  ({
    id,
    ho_ten: id,
    ten_khac: '',
    vai_tro,
    gioi_tinh: vai_tro === 'xuat_dinh' ? 'Nam' : 'Nu',
    doi,
    id_bo: '',
    id_chong: '',
    id_me: '',
    loai_con: '',
    id_bo_de: '',
    loai_vo: '',
    thu_tu: 1,
    trang_thai: 'da_mat',
    nam_sinh: '',
    ngay_mat: '',
    ngay_gio_am: '',
    thong_tin_chong: '',
    ghi_chu: '',
    dia_chi: '',
    noi_cong_tac: '',
    chua_xac_minh: false,
    version: 1,
    ...more,
  }) as Member;

// --- Tiện ích ---
check('chuẩn loại con: lạ thành con đẻ', chuanLoaiCon('xyz') === '' && chuanLoaiCon(undefined) === '');
check('chuẩn loại con: giữ đúng loại', chuanLoaiCon(' thua_tu ') === 'thua_tu');
check('hạng: đẻ 0, thừa tự 1, nuôi 2, con riêng không xét', [
  hangLoaiCon({ loai_con: '' }),
  hangLoaiCon({ loai_con: 'thua_tu' }),
  hangLoaiCon({ loai_con: 'nuoi' }),
  hangLoaiCon({ loai_con: 'rieng' }),
].join() === '0,1,2,');
const X0 = mk('X', 'xuat_dinh', 3, { id_bo: 'B', id_me: 'BV', loai_con: 'thua_tu', id_bo_de: 'A' });
check('bố mẹ đẻ của con thừa tự: bố đẻ', boMeDeIds(X0).join() === 'A');
check('bố mẹ nuôi của con thừa tự: bố, mẹ nuôi', boMeNuoiDuong(X0).map((p) => `${p.vai}:${p.id}`).join() === 'bo_nuoi:B,me_nuoi:BV');
const R0 = mk('R', 'xuat_dinh', 3, { id_bo: 'B', id_me: 'BV', loai_con: 'rieng' });
check('con riêng: máu theo mẹ, bố là cha dượng', boMeDeIds(R0).join() === 'BV' && boMeNuoiDuong(R0)[0].vai === 'cha_duong');
check('con đẻ: bố mẹ đẻ là id_bo, id_me', boMeDeIds(mk('C', 'xuat_dinh', 3, { id_bo: 'B', id_me: 'BV' })).join() === 'B,BV');
{
  const byId = new Map([mk('A', 'xuat_dinh', 2), mk('B', 'xuat_dinh', 2)].map((m) => [m.id, m]));
  check('mô tả thừa tự', moTaLoaiCon(X0, byId) === 'con thừa tự của ông B (con đẻ ông A)', moTaLoaiCon(X0, byId));
  check('mô tả con riêng', moTaLoaiCon(R0, byId) === 'con riêng của vợ, cha dượng là ông B', moTaLoaiCon(R0, byId));
  check('mô tả con đẻ: rỗng', moTaLoaiCon(mk('C', 'xuat_dinh', 3, { id_bo: 'B' }), byId) === '');
  check('con đã cho đi theo bố đẻ', conDaChoDi([X0, R0]).get('A')?.[0].id === 'X' && !conDaChoDi([X0, R0]).has('B'));
}

// --- Con trưởng ---
{
  const B = mk('B', 'xuat_dinh', 2);
  const tt = mk('B_tt', 'xuat_dinh', 3, { id_bo: 'B', loai_con: 'thua_tu', id_bo_de: 'A', thu_tu: 1 });
  const nuoi = mk('B_nuoi', 'xuat_dinh', 3, { id_bo: 'B', loai_con: 'nuoi', thu_tu: 2 });
  const de = mk('B_de', 'xuat_dinh', 3, { id_bo: 'B', thu_tu: 3 });
  const rieng = mk('B_rieng', 'xuat_dinh', 3, { id_bo: 'B', loai_con: 'rieng', thu_tu: 1 });
  check('con đẻ (dù thứ 3) là con trưởng trước thừa tự, con nuôi', [...computeEldestSonIds([B, tt, nuoi, de]).eldestSonIds].join() === 'B_de');
  check('không có con đẻ: con thừa tự là con trưởng', [...computeEldestSonIds([B, nuoi, tt]).eldestSonIds].join() === 'B_tt');
  check('chỉ có con nuôi: con nuôi là con trưởng', [...computeEldestSonIds([B, nuoi]).eldestSonIds].join() === 'B_nuoi');
  check('con riêng của vợ không tính con trưởng', computeEldestSonIds([B, rieng]).eldestSonIds.size === 0);
  check('có con riêng lớn hơn: con nuôi vẫn là con trưởng', [...computeEldestSonIds([B, rieng, nuoi]).eldestSonIds].join() === 'B_nuoi');
  const T = mk('T', 'xuat_dinh', 1);
  const B2 = mk('B', 'xuat_dinh', 2, { id_bo: 'T' });
  const g = mk('G', 'xuat_dinh', 4, { id_bo: 'B_tt' });
  const r = computeEldestSonIds([T, B2, tt, g]);
  check('đích tôn tính qua con thừa tự', r.directGrandsonIds.has('B_tt') && r.directGrandsonIds.has('G'));
}

// --- Kiểm tra dữ liệu R10 ---
{
  const base = [
    mk('T', 'xuat_dinh', 1),
    mk('A', 'xuat_dinh', 2, { id_bo: 'T', nam_sinh: '1900', ngay_mat: '1950' }),
    mk('B', 'xuat_dinh', 2, { id_bo: 'T', nam_sinh: '1902', ngay_mat: '1940' }),
    mk('BV', 'vo_dau', 2, { id_chong: 'B' }),
  ];
  const issuesOf = (x: Member) =>
    checkDataRules([...base, x], { nowYear: 2026 }).issues.filter((i) => i.memberId === x.id);
  const codes = (x: Member) => issuesOf(x).map((i) => `${i.rule}:${i.level}`).join();
  check('thừa tự đủ thông tin: không lỗi', codes(mk('X', 'xuat_dinh', 3, { id_bo: 'B', loai_con: 'thua_tu', id_bo_de: 'A' })) === '');
  check('loại lạ: R10 chặn', codes(mk('X', 'xuat_dinh', 3, { id_bo: 'B', loai_con: 'abc' as never })) === 'R10:block');
  check('con đẻ mà ghi bố đẻ: R10', codes(mk('X', 'xuat_dinh', 3, { id_bo: 'B', id_bo_de: 'A' })) === 'R10:block');
  check('con riêng ghi bố đẻ: R10', codes(mk('X', 'xuat_dinh', 3, { id_bo: 'B', loai_con: 'rieng', id_bo_de: 'A' })) === 'R10:block');
  check('bố đẻ trùng bố nuôi: R10', codes(mk('X', 'xuat_dinh', 3, { id_bo: 'B', loai_con: 'nuoi', id_bo_de: 'B' })) === 'R10:block');
  check('bố đẻ không còn: R2', codes(mk('X', 'xuat_dinh', 3, { id_bo: 'B', loai_con: 'nuoi', id_bo_de: 'KHONG' })) === 'R2:block');
  check('bố đẻ là con dâu: R2', codes(mk('X', 'xuat_dinh', 3, { id_bo: 'B', loai_con: 'nuoi', id_bo_de: 'BV' })) === 'R2:block');
  check('vợ ghi loại con: R10', codes(mk('V', 'vo_dau', 2, { id_chong: 'A', loai_con: 'nuoi' })) === 'R10:block');
  check('thừa tự chưa ghi bố đẻ: nhắc (không chặn)', codes(mk('X', 'xuat_dinh', 3, { id_bo: 'B', loai_con: 'thua_tu' })) === 'R10:warn');
  check('con nuôi không ghi bố đẻ: không nhắc', codes(mk('X', 'xuat_dinh', 3, { id_bo: 'B', loai_con: 'nuoi' })) === '');
  // R6: con thừa tự sinh 1945, sau khi bố nuôi B mất (1940): không báo vì bố đẻ A còn sống.
  check(
    'R6 tính theo bố đẻ: sinh sau khi bố nuôi mất không báo',
    codes(mk('X', 'xuat_dinh', 3, { id_bo: 'B', loai_con: 'thua_tu', id_bo_de: 'A', nam_sinh: '1945' })) === '',
  );
  check('R6 vẫn báo với con đẻ sinh sau khi bố mất', codes(mk('X', 'xuat_dinh', 3, { id_bo: 'B', nam_sinh: '1945' })) === 'R6:warn');
  // Vòng lặp: bố đẻ là cháu của chính người này.
  const X = mk('X', 'xuat_dinh', 3, { id_bo: 'B', loai_con: 'nuoi', id_bo_de: 'XC' });
  const XC = mk('XC', 'xuat_dinh', 4, { id_bo: 'X' });
  const loop = checkDataRules([...base, X, XC], { nowYear: 2026 }).issues.filter((i) => i.memberId === 'X');
  check('bố đẻ là con của chính mình: R7', loop.some((i) => i.rule === 'R7'), loop);
}

// --- Trước khi cưới ---
// T có hai con trai A, B. A có con trai X (cho B làm con thừa tự) và con gái
// AG. B có vợ BV (vợ cả) và BV2; con gái đẻ BY (mẹ BV); con nuôi N (người
// ngoài, chưa ghi mẹ nuôi); BV2 có con riêng R (với chồng trước) và con gái
// đẻ với B là BZ.
{
  const T = mk('T', 'xuat_dinh', 1);
  const A = mk('A', 'xuat_dinh', 2, { id_bo: 'T' });
  const B = mk('B', 'xuat_dinh', 2, { id_bo: 'T' });
  const BV = mk('BV', 'vo_dau', 2, { id_chong: 'B', thu_tu: 1 });
  const BV2 = mk('BV2', 'vo_dau', 2, { id_chong: 'B', thu_tu: 2 });
  const X = mk('X', 'xuat_dinh', 3, { id_bo: 'B', loai_con: 'thua_tu', id_bo_de: 'A', id_me: 'BV' });
  const AG = mk('AG', 'con_gai', 3, { id_bo: 'A' });
  const BY = mk('BY', 'con_gai', 3, { id_bo: 'B', id_me: 'BV' });
  const N = mk('N', 'xuat_dinh', 3, { id_bo: 'B', loai_con: 'nuoi' });
  const R = mk('R', 'xuat_dinh', 3, { id_bo: 'B', id_me: 'BV2', loai_con: 'rieng' });
  const BZ = mk('BZ', 'con_gai', 3, { id_bo: 'B', id_me: 'BV2' });
  const all = [T, A, B, BV, BV2, X, AG, BY, N, R, BZ];

  let kq = kiemTraHaiNguoi(X, AG, all, 0);
  check('thừa tự với em gái ruột bên đẻ: cấm (trực hệ ba đời theo máu)', kq.muc === 'cam' && kq.quanHe?.tong.id === 'A', kq);
  kq = kiemTraHaiNguoi(X, BY, all, 0);
  check('thừa tự với con gái bố nuôi: cấm (anh chị em con chú bác theo máu)', kq.muc === 'cam' && kq.quanHe?.tong.id === 'T', kq);
  kq = kiemTraHaiNguoi(X, B, all, 0);
  check('thừa tự với bố nuôi: cấm (cha nuôi – con nuôi)', kq.muc === 'cam' && kq.lyDo.some((l) => l.includes('cha, mẹ nuôi')), kq.lyDo);

  kq = kiemTraHaiNguoi(N, BY, all, 0);
  check(
    'con nuôi (người ngoài) với con gái đẻ của bố nuôi: luật không cấm, nêu "theo cây"',
    kq.muc === 'xa' && kq.quanHe?.theoCay === true && kq.lyDo.some((l) => l.startsWith('Theo cây gia phả')) &&
      kq.tieuDe.startsWith('Người trong họ theo cây'),
    kq,
  );
  kq = kiemTraHaiNguoi(N, BY, all, 5);
  check('con nuôi với con gái bố nuôi, họ đặt lệ 5 đời: trong lệ họ', kq.muc === 'le_ho', kq);
  kq = kiemTraHaiNguoi(N, B, all, 0);
  check('con nuôi với bố nuôi: cấm', kq.muc === 'cam', kq.lyDo);
  kq = kiemTraHaiNguoi(N, BV, all, 0);
  check(
    'con nuôi chưa ghi mẹ nuôi, với vợ bố nuôi: cấm (mẹ nuôi hoặc mẹ kế)',
    kq.muc === 'cam' && kq.lyDo.some((l) => l.includes('chưa ghi ai là mẹ nuôi')),
    kq.lyDo,
  );
  kq = kiemTraHaiNguoi(N, AG, all, 0);
  check('con nuôi với con gái nhà chú (theo cây ba đời): luật không cấm', kq.muc === 'xa', kq);

  kq = kiemTraHaiNguoi(R, B, all, 0);
  check('con riêng với cha dượng: cấm', kq.muc === 'cam' && kq.lyDo.some((l) => l.includes('cha dượng')), kq.lyDo);
  kq = kiemTraHaiNguoi(R, BZ, all, 0);
  check('con riêng với em cùng mẹ khác cha: cấm (cùng mẹ)', kq.muc === 'cam' && kq.quanHe?.tong.id === 'BV2', kq);
  kq = kiemTraHaiNguoi(R, BY, all, 0);
  check('con riêng với con gái vợ cả của cha dượng: không cùng máu, theo cây', kq.muc === 'xa' && kq.quanHe?.theoCay === true, kq);
}

// --- Sách gia phả: câu "con của" theo loại con ---
{
  const T = mk('T', 'xuat_dinh', 1);
  const A = mk('A', 'xuat_dinh', 2, { id_bo: 'T', thu_tu: 1 });
  const B = mk('B', 'xuat_dinh', 2, { id_bo: 'T', thu_tu: 2 });
  const BV = mk('BV', 'vo_dau', 2, { id_chong: 'B' });
  const X = mk('X', 'xuat_dinh', 3, { id_bo: 'B', id_me: 'BV', loai_con: 'thua_tu', id_bo_de: 'A' });
  const R = mk('R', 'con_gai', 3, { id_bo: 'B', id_me: 'BV', loai_con: 'rieng', thu_tu: 2 });
  const sach = dungSach([T, A, B, BV, X, R], { rootId: null, graves: new Map() });
  const muc = new Map(sach.phaKy.flatMap((d) => d.muc).map((m) => [m.id, m]));
  check('sách: con thừa tự có loại con và bố đẻ', muc.get('X')?.loaiCon === 'thua_tu' && muc.get('X')?.boDe?.ten === 'A', muc.get('X'));
  check('sách: bố đẻ liệt kê con đã làm con nhà khác', muc.get('A')?.conChoDi.map((c) => `${c.ten}:${c.ghi}`).join() === 'X:con thừa tự', muc.get('A')?.conChoDi);
  check(
    'sách: danh sách con của bố nuôi ghi loại con',
    muc.get('B')?.con.map((c) => `${c.ten}:${c.ghi ?? ''}`).join() === 'X:con thừa tự,R:con riêng của vợ',
    muc.get('B')?.con,
  );
  check('sách: con riêng không có bố đẻ', muc.get('R')?.loaiCon === 'rieng' && muc.get('R')?.boDe === null);
}

// --- Lịch sử thay đổi, bỏ tích xác nhận ---
check('lịch sử: loại con hiện chữ', formatChangeValue('loai_con', 'nuoi') === 'Con nuôi');
check(
  'sửa loại con, bố đẻ thì bỏ tích đã xác nhận',
  (CONFIRMED_DATA_FIELDS as readonly string[]).includes('loai_con') && (CONFIRMED_DATA_FIELDS as readonly string[]).includes('id_bo_de'),
);

// --- Vợ kế, vợ lẽ ---
{
  const T = mk('T', 'xuat_dinh', 1);
  const B = mk('B', 'xuat_dinh', 2, { id_bo: 'T' });
  const BV = mk('BV', 'vo_dau', 2, { id_chong: 'B', thu_tu: 1 });
  const issues = (x: Member) =>
    checkDataRules([T, B, BV, x], { nowYear: 2026 })
      .issues.filter((i) => i.memberId === x.id)
      .map((i) => `${i.rule}:${i.level}`)
      .join();
  check('vợ lẽ hợp lệ: không lỗi', issues(mk('BL', 'vo_dau', 2, { id_chong: 'B', thu_tu: 2, loai_vo: 'le' })) === '');
  check('loại vợ lạ: R10 chặn', issues(mk('BL', 'vo_dau', 2, { id_chong: 'B', thu_tu: 2, loai_vo: 'xyz' as never })) === 'R10:block');
  check('suất đinh ghi vợ kế: R10 chặn', issues(mk('X', 'xuat_dinh', 3, { id_bo: 'B', loai_vo: 'ke' })) === 'R10:block');

  const BL = mk('BL', 'vo_dau', 2, { id_chong: 'B', thu_tu: 2, loai_vo: 'le' });
  const BK = mk('BK', 'vo_dau', 2, { id_chong: 'B', thu_tu: 3, loai_vo: 'ke' });
  const Y = mk('Y', 'xuat_dinh', 3, { id_bo: 'B', id_me: 'BV' });
  const sach = dungSach([T, B, BV, BL, BK, Y], { rootId: null, graves: new Map() });
  const mB = sach.phaKy.flatMap((d) => d.muc).find((m) => m.id === 'B');
  check(
    'sách: vợ ghi loại vợ kế, vợ lẽ',
    mB?.voChong.map((v) => v.loai ?? '').join() === ',vợ lẽ,vợ kế',
    mB?.voChong,
  );
  const kq = kiemTraHaiNguoi(Y, BL, [T, B, BV, BL, BK, Y], 0);
  check(
    'Trước khi cưới: vợ lẽ của bố tính như mẹ kế, cấm',
    kq.muc === 'cam' && kq.lyDo.some((l) => l.includes('vợ lẽ của bố')),
    kq.lyDo,
  );
  check('lịch sử: loại vợ hiện chữ', formatChangeValue('loai_vo', 'ke') === 'Vợ kế');
  check('sửa loại vợ thì bỏ tích đã xác nhận', (CONFIRMED_DATA_FIELDS as readonly string[]).includes('loai_vo'));
}

console.log(`test-loai-con: ${pass} đạt, ${fail} lỗi`);
if (fail) process.exit(1);
