// Test chức năng xưng hô trên họ GIẢ 30 người, 57 trường hợp (không dùng dữ liệu thật).
// Chạy (Node 22+): node --experimental-strip-types scripts/test-xung-ho.mjs   (thêm --json để ra JSON)
// Kết quả mong đợi: "Đúng 57/57". Đổi tên gọi trong src/utils/kinshipNames.ts thì sửa cột mong đợi tương ứng.
import { calculateVietnameseKinship } from '../src/utils/kinship.ts';

const base = {
  doi: 1, id_bo: '', id_chong: '', thu_tu: 1, trang_thai: 'con_song', nam_sinh: '', ngay_mat: '',
  ngay_gio_am: '', thong_tin_chong: '', nghe_nghiep: '', noi_cong_tac: '', hoc_vi: '', hoc_ham: '',
  giai_thuong: '', so_dien_thoai: '', dia_chi: '', ghi_chu: '', chua_xac_minh: false, id_me: '', version: 1,
};
const M = (id, ho_ten, vai_tro, gioi_tinh, doi, extra = {}) => ({ ...base, id, ho_ten, vai_tro, gioi_tinh, doi, ...extra });

// Họ giả "HỌ THỬ". Đời 1: cụ tổ T1 + cụ bà. Đời 2: A (trưởng), Bg (gái, thứ 2), C (thứ 3, 2 vợ), Dg (gái út).
export const members = [
  M('T1', 'CỤ TỔ', 'xuat_dinh', 'Nam', 1, { trang_thai: 'da_mat' }),
  M('T1_V1', 'CỤ BÀ', 'vo_dau', 'Nu', 1, { id_chong: 'T1', trang_thai: 'da_mat' }),
  M('A', 'ÔNG A (trưởng)', 'xuat_dinh', 'Nam', 2, { id_bo: 'T1', id_me: 'T1_V1', thu_tu: 1 }),
  M('A_V1', 'BÀ A (vợ A)', 'vo_dau', 'Nu', 2, { id_chong: 'A' }),
  M('Bg', 'BÀ B (con gái thứ 2)', 'con_gai', 'Nu', 2, { id_bo: 'T1', id_me: 'T1_V1', thu_tu: 2 }),
  M('C', 'ÔNG C (thứ 3)', 'xuat_dinh', 'Nam', 2, { id_bo: 'T1', id_me: 'T1_V1', thu_tu: 3 }),
  M('C_V1', 'BÀ C1 (vợ cả C)', 'vo_dau', 'Nu', 2, { id_chong: 'C', thu_tu: 1 }),
  M('C_V2', 'BÀ C2 (vợ hai C)', 'vo_dau', 'Nu', 2, { id_chong: 'C', thu_tu: 2 }),
  M('C_V3', 'BÀ C3 (vợ ba C)', 'vo_dau', 'Nu', 2, { id_chong: 'C', thu_tu: 3 }),
  M('Dg', 'BÀ D (con gái út)', 'con_gai', 'Nu', 2, { id_bo: 'T1', id_me: 'T1_V1', thu_tu: 4 }),
  // Đời 3
  M('A1', 'A1 (con trưởng A)', 'xuat_dinh', 'Nam', 3, { id_bo: 'A', id_me: 'A_V1', thu_tu: 1 }),
  M('A1_V1', 'VỢ A1', 'vo_dau', 'Nu', 3, { id_chong: 'A1' }),
  M('A2', 'A2 (con gái A)', 'con_gai', 'Nu', 3, { id_bo: 'A', id_me: 'A_V1', thu_tu: 2 }),
  M('A3', 'A3 (con thứ A)', 'xuat_dinh', 'Nam', 3, { id_bo: 'A', id_me: 'A_V1', thu_tu: 3 }),
  M('C1', 'C1 (con vợ cả C)', 'xuat_dinh', 'Nam', 3, { id_bo: 'C', id_me: 'C_V1', thu_tu: 1 }),
  M('C2', 'C2 (con vợ hai C)', 'xuat_dinh', 'Nam', 3, { id_bo: 'C', id_me: 'C_V2', thu_tu: 2 }),
  M('C3', 'C3 (thiếu id_me)', 'xuat_dinh', 'Nam', 3, { id_bo: 'C', id_me: '', thu_tu: 3 }),
  M('C4', 'C4 (thiếu thứ tự, mặc định 1)', 'xuat_dinh', 'Nam', 3, { id_bo: 'C', id_me: 'C_V1', thu_tu: 1 }),
  M('C5', 'C5 (thiếu giới tính)', 'xuat_dinh', '', 3, { id_bo: 'C', id_me: 'C_V1', thu_tu: 5 }),
  M('C6', 'C6 (con vợ ba C)', 'xuat_dinh', 'Nam', 3, { id_bo: 'C', id_me: 'C_V3', thu_tu: 6 }),
  M('Dg1', 'Dg1 (con bà D, nối theo mẹ)', 'xuat_dinh', 'Nam', 3, { id_bo: 'Dg', thu_tu: 1 }),
  M('Bg1', 'Bg1 (con bà B, nối theo mẹ)', 'xuat_dinh', 'Nam', 3, { id_bo: 'Bg', thu_tu: 1 }),
  M('X1', 'X1 (đứt đường dẫn)', 'xuat_dinh', 'Nam', 3, { id_bo: 'KHONG_CO', thu_tu: 1 }),
  // Đời 4, 5
  M('A11', 'A11 (con A1)', 'xuat_dinh', 'Nam', 4, { id_bo: 'A1', id_me: 'A1_V1', thu_tu: 1 }),
  M('C11', 'C11 (con C1)', 'xuat_dinh', 'Nam', 4, { id_bo: 'C1', thu_tu: 1 }),
  M('A111', 'A111 (con A11)', 'xuat_dinh', 'Nam', 5, { id_bo: 'A11', thu_tu: 1 }),
  M('A1111', 'A1111 (con A111)', 'xuat_dinh', 'Nam', 6, { id_bo: 'A111', thu_tu: 1 }),
  // Con gái nằm cao trên đường: bên nội/ngoại xét theo người cùng đời với người được gọi.
  M('A21', 'A21 (con A2, nối theo mẹ)', 'xuat_dinh', 'Nam', 4, { id_bo: 'A2', id_me: 'A2', thu_tu: 1 }),
  M('Bg11', 'Bg11 (con Bg1)', 'xuat_dinh', 'Nam', 4, { id_bo: 'Bg1', thu_tu: 1 }),
];

// [mã, nhóm, A, B, A gọi B (chấp nhận), B gọi A (chấp nhận)]. Cách gọi miền Bắc theo bảng tra
// "Bảng xưng hô họ hàng miền Bắc cho app gia phả" (cột Họ mình gọi, bảng mẫu miền Bắc).
const cases = [
  ['X01', 'Trực hệ', 'A1', 'A', ['Bố'], ['Con trai', 'Con']],
  ['X02', 'Trực hệ', 'A1', 'A_V1', ['Mẹ'], ['Con trai', 'Con']],
  ['X03', 'Trực hệ', 'A_V1', 'A2', ['Con gái', 'Con'], ['Mẹ']],
  ['X04', 'Trực hệ', 'A1', 'T1', ['Ông nội'], ['Cháu nội', 'Cháu nội (trai)']],
  ['X05', 'Trực hệ', 'A1', 'T1_V1', ['Bà nội'], ['Cháu nội', 'Cháu nội (trai)']],
  ['X06', 'Trực hệ', 'A11', 'T1', ['Cụ', 'Cụ ông', 'Cụ nội'], ['Chắt', 'Chắt nội']],
  ['X07', 'Trực hệ', 'A111', 'T1', ['Kỵ', 'Cụ kỵ', 'Kỵ ông'], ['Chút', 'Chút nội']],
  ['X08', 'Vợ chồng', 'A1', 'A1_V1', ['Vợ'], ['Chồng']],
  ['X09', 'Dâu', 'A1_V1', 'A', ['Bố chồng', 'Bố'], ['Con dâu']],
  ['X10', 'Dâu', 'A1_V1', 'A_V1', ['Mẹ chồng', 'Mẹ'], ['Con dâu']],
  ['X11', 'Anh chị em ruột', 'A1', 'A3', ['Em trai', 'Em'], ['Anh trai', 'Anh']],
  ['X12', 'Anh chị em ruột', 'A1', 'A2', ['Em gái', 'Em'], ['Anh trai', 'Anh']],
  ['X13', 'Anh chị em ruột', 'A3', 'A2', ['Chị gái', 'Chị'], ['Em trai', 'Em']],
  ['X14', 'Dâu', 'A1_V1', 'A3', ['Chú', 'Em chồng'], ['Chị dâu']],
  ['X15', 'Chú bác cô', 'C1', 'A', ['Bác', 'Bác (trai)'], ['Cháu', 'Cháu (trai)']],
  ['X16', 'Chú bác cô', 'A1', 'C', ['Chú'], ['Cháu', 'Cháu (trai)']],
  ['X17', 'Chú bác cô', 'A1', 'Bg', ['Cô'], ['Cháu', 'Cháu (trai)']],
  ['X18', 'Chú bác cô', 'C1', 'Bg', ['Cô'], ['Cháu', 'Cháu (trai)']],
  ['X19', 'Chú bác cô', 'A1', 'C_V1', ['Thím'], ['Cháu', 'Cháu (trai)']],
  ['X20', 'Chú bác cô', 'C1', 'A_V1', ['Bác', 'Bác (gái)', 'Bác gái'], ['Cháu', 'Cháu (trai)']],
  ['X21', 'Chú bác cô', 'A11', 'A3', ['Chú'], ['Cháu', 'Cháu (trai)']],
  ['X22', 'Họ (cùng đời)', 'A1', 'C1', ['Em họ', 'Em'], ['Anh họ', 'Anh']],
  ['X23', 'Họ (cùng đời)', 'A2', 'C1', ['Em họ', 'Em'], ['Chị họ', 'Chị']],
  ['X24', 'Họ (cùng đời)', 'A11', 'C11', ['Em họ', 'Em'], ['Anh họ', 'Anh']],
  ['X25', 'Họ (lệch đời)', 'A11', 'C1', ['Chú', 'Chú họ'], ['Cháu', 'Cháu họ']],
  ['X26', 'Họ (lệch đời)', 'A11', 'C', ['Ông chú', 'Ông trẻ'], ['Cháu', 'Cháu họ']],
  ['X27', 'Họ (lệch đời)', 'C11', 'A', ['Ông bác', 'Ông'], ['Cháu', 'Cháu họ']],
  ['X28', 'Nhiều vợ', 'C2', 'C_V2', ['Mẹ'], ['Con trai', 'Con']],
  ['X29', 'Nhiều vợ', 'C2', 'C_V1', ['Mẹ cả', 'Bác', 'Mẹ'], ['Con', 'Con trai']],
  ['X30', 'Nhiều vợ', 'C1', 'C2', ['Em trai', 'Em'], ['Anh trai', 'Anh']],
  ['X31', 'Dâu với dâu', 'C_V1', 'A_V1', ['Chị dâu', 'Chị'], ['Em dâu', 'Em']],
  ['X32', 'Bên ngoại', 'Bg1', 'Bg', ['Mẹ'], ['Con trai', 'Con']],
  ['X33', 'Bên ngoại', 'Bg1', 'T1', ['Ông ngoại'], ['Cháu ngoại']],
  ['X34', 'Bên ngoại', 'Bg1', 'A', ['Bác', 'Bác (trai)'], ['Cháu', 'Cháu (trai)']],
  ['X35', 'Bên ngoại', 'Bg1', 'C', ['Cậu'], ['Cháu', 'Cháu (trai)']],
  ['X36', 'Bên ngoại', 'Bg1', 'Dg', ['Dì'], ['Cháu', 'Cháu (trai)']],
  ['X37', 'Bên ngoại', 'Bg1', 'A1', ['Anh họ', 'Anh'], ['Em họ', 'Em']],
  ['X38', 'Thiếu dữ liệu', 'C3', 'C_V1', ['Mẹ', 'Chưa rõ'], ['Con', 'Con trai', 'Chưa rõ']],
  ['X39', 'Thiếu dữ liệu', 'C1', 'C4', ['Chưa rõ thứ tự', 'Anh/Em'], ['Chưa rõ thứ tự', 'Anh/Em']],
  ['X40', 'Thiếu dữ liệu', 'C1', 'C5', ['Em', 'Em (chưa rõ giới tính)'], ['Anh trai', 'Anh']],
  ['X41', 'Thiếu dữ liệu', 'A1', 'X1', ['Không xác định được'], ['Không xác định được']],
  ['X42', 'Chính mình', 'A1', 'A1', ['Chính mình'], ['Chính mình']],
  ['X43', 'Nhiều vợ', 'C1', 'C_V2', ['Mẹ hai / Dì'], ['Con', 'Con trai']],
  ['X44', 'Bên ngoại', 'Bg1', 'C_V1', ['Mợ'], ['Cháu', 'Cháu (trai)']],
  ['X45', 'Bên ngoại', 'Dg1', 'Bg', ['Già'], ['Cháu', 'Cháu (trai)']],
  ['X46', 'Bên ngoại', 'Dg1', 'A', ['Bác'], ['Cháu', 'Cháu (trai)']],
  ['X47', 'Trực hệ', 'A1111', 'T1', ['Tổ đời 1'], ['Chít']],
  ['X48', 'Nhiều vợ', 'C6', 'C_V2', ['Mẹ hai'], ['Con', 'Con trai']],
  ['X49', 'Nhiều vợ', 'C1', 'C_V3', ['Mẹ ba / Dì'], ['Con', 'Con trai']],
  // Mẹ là con gái trong họ: em trai, em gái của ông ngoại là ông chú, bà cô (mẹ gọi chú, cô).
  ['X50', 'Bên ngoại', 'A21', 'C', ['Ông chú', 'Ông trẻ'], ['Cháu', 'Cháu họ']],
  ['X51', 'Bên ngoại', 'A21', 'Bg', ['Bà cô'], ['Cháu', 'Cháu họ']],
  ['X52', 'Bên ngoại', 'A21', 'C_V1', ['Bà thím'], ['Cháu', 'Cháu họ']],
  ['X53', 'Bên ngoại', 'A21', 'A2', ['Mẹ'], ['Con trai', 'Con']],
  ['X54', 'Bên ngoại', 'A21', 'A', ['Ông ngoại'], ['Cháu ngoại']],
  // Bố là con của con gái trong họ: anh em họ của bố vẫn là bác, chú (không phải cậu).
  ['X55', 'Bên ngoại', 'Bg11', 'C1', ['Chú', 'Chú họ'], ['Cháu', 'Cháu họ']],
  ['X56', 'Bên ngoại', 'Bg11', 'A1', ['Bác', 'Bác (trai)'], ['Cháu', 'Cháu họ']],
  ['X57', 'Bên ngoại', 'Bg1', 'C', ['Cậu'], ['Cháu', 'Cháu (trai)']],
];

const norm = (s) => String(s ?? '').trim().toLocaleLowerCase('vi-VN');
const byId = new Map(members.map((m) => [m.id, m]));
const rows = [];
let pass = 0;
for (const [code, group, a, b, expAB, expBA] of cases) {
  const r = calculateVietnameseKinship(byId.get(a), byId.get(b), members);
  const okAB = expAB.some((e) => norm(e) === norm(r?.aCallsB));
  const okBA = expBA.some((e) => norm(e) === norm(r?.bCallsA));
  const ok = okAB && okBA;
  if (ok) pass++;
  rows.push({ code, group, A: byId.get(a).ho_ten, B: byId.get(b).ho_ten, expAB: expAB[0], gotAB: r?.aCallsB, expBA: expBA[0], gotBA: r?.bCallsA, ok });
}
if (process.argv.includes('--json')) {
  console.log(JSON.stringify({ pass, total: cases.length, rows }, null, 1));
} else {
  for (const r of rows) {
    console.log(`${r.ok ? 'ĐÚNG' : 'SAI '} ${r.code} [${r.group}] ${r.A} → ${r.B}: được "${r.gotAB}" (cần "${r.expAB}") | ngược lại: được "${r.gotBA}" (cần "${r.expBA}")`);
  }
  console.log(`\nĐúng ${pass}/${cases.length}`);
}
// npm test chỉ coi là lỗi khi mã thoát khác 0.
if (pass !== cases.length) process.exit(1);
