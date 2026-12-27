// Test "Kiểm tra trước khi cưới" (src/utils/honNhan.ts):
//   - hai người trên cây: trực hệ, ba đời (đếm đời như Luật HN&GĐ 2014,
//     tổ chung là đời 1), thông gia trực hệ, mẹ kế, lệ họ N đời, bên ngoại;
//   - người ngoài cây: dò tên bố mẹ, ông bà (không dấu, tên khác, thông tin
//     chồng của con gái), năm sinh, quê;
//   - nhắc ghi con cháu bên ngoại.
// Chạy: node scripts/run-tests.mjs hon-nhan
import type { Member } from '../src/types/genealogy';
import {
  chuanLeHo,
  doNguoiNgoai,
  kiemTraHaiNguoi,
  layNam,
  nhacGhiConNgoai,
  noiDuong,
  soTen,
  LE_HO_CA_HO,
  NGUOI_NGOAI_TRONG,
  type NguoiNgoai,
} from '../src/utils/honNhan';

let pass = 0;
let fail = 0;
function check(name: string, cond: boolean, detail?: unknown) {
  if (cond) {
    pass++;
    console.log(`  ✓ ${name}`);
  } else {
    fail++;
    console.log(`  ✗ ${name}`, detail === undefined ? '' : JSON.stringify(detail, null, 1));
  }
}

const mk = (
  id: string,
  ho_ten: string,
  doi: number,
  vai_tro: Member['vai_tro'],
  more: Partial<Member> = {},
): Member =>
  ({
    id,
    ho_ten,
    ten_khac: '',
    vai_tro,
    gioi_tinh: vai_tro === 'xuat_dinh' ? 'Nam' : 'Nu',
    doi,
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

// Cây thử:
//   T (đời 1) + vợ TV
//   ├─ A1 (đời 2) + vợ A1V1 (mẹ B1, B2) + vợ A1V2 (mẹ B3)
//   │   ├─ B1 (đời 3) + vợ B1V ── C1 (đời 4) ── D1 (con gái, đời 5)
//   │   ├─ B2 (con gái, đời 3), đã ghi chồng, chưa ghi con
//   │   └─ B3 (đời 3, con bà hai)
//   ├─ A2 (đời 2) + vợ A2V ── B4 (đời 3, chưa ghi mẹ) ── C4 (đời 4) ── D4 (đời 5)
//   └─ G1 (con gái, đời 2, chồng Trần Văn Rể ở làng Đông)
//       ├─ B5 (nối theo mẹ, đời 3) ── C5 (đời 4)
//       └─ B8 (nối theo mẹ, đời 3, sinh 1970, chưa ghi con)
//   X (đời 3) chưa nối bố mẹ.
const T = mk('T', 'NGUYỄN VĂN TỔ', 1, 'xuat_dinh', { nam_sinh: '1900', trang_thai: 'da_mat' });
const TV = mk('TV', 'ĐỖ THỊ TỔ', 1, 'vo_dau', { id_chong: 'T', trang_thai: 'da_mat' });
const A1 = mk('A1', 'NGUYỄN VĂN CẢ', 2, 'xuat_dinh', {
  id_bo: 'T',
  id_me: 'TV',
  nam_sinh: '1925',
  trang_thai: 'da_mat',
  ngay_mat: '3/3/1960',
});
const A2 = mk('A2', 'NGUYỄN VĂN HAI', 2, 'xuat_dinh', {
  id_bo: 'T',
  id_me: 'TV',
  thu_tu: 2,
  nam_sinh: '1930',
  ten_khac: 'tên thường gọi Nguyễn Văn Út; húy Hai',
});
const G1 = mk('G1', 'NGUYỄN THỊ BA', 2, 'con_gai', {
  id_bo: 'T',
  id_me: 'TV',
  thu_tu: 3,
  nam_sinh: '1935',
  thong_tin_chong: 'Lấy chồng Trần Văn Rể, ở làng Đông',
});
const A1V1 = mk('A1V1', 'LÊ THỊ MỘT', 2, 'vo_dau', { id_chong: 'A1', thu_tu: 1 });
const A1V2 = mk('A1V2', 'PHẠM THỊ HAI', 2, 'vo_dau', { id_chong: 'A1', thu_tu: 2 });
const A2V = mk('A2V', 'VŨ THỊ BA', 2, 'vo_dau', { id_chong: 'A2' });
const B1 = mk('B1', 'NGUYỄN VĂN BẢO', 3, 'xuat_dinh', { id_bo: 'A1', id_me: 'A1V1', nam_sinh: '1955' });
const B2 = mk('B2', 'NGUYỄN THỊ BÍCH', 3, 'con_gai', {
  id_bo: 'A1',
  id_me: 'A1V1',
  thu_tu: 2,
  nam_sinh: '1958',
  thong_tin_chong: 'Chồng Hoàng Văn Xa',
});
const B3 = mk('B3', 'NGUYỄN VĂN BA', 3, 'xuat_dinh', { id_bo: 'A1', id_me: 'A1V2', thu_tu: 3, nam_sinh: '1962' });
const B1V = mk('B1V', 'TRỊNH THỊ DÂU', 3, 'vo_dau', { id_chong: 'B1' });
const B4 = mk('B4', 'NGUYỄN VĂN BỐN', 3, 'xuat_dinh', { id_bo: 'A2', nam_sinh: '1956' });
const B5 = mk('B5', 'TRẦN VĂN NGOẠI', 3, 'xuat_dinh', { id_bo: 'G1', id_me: 'G1', nam_sinh: '1960' });
const B7 = mk('B7', 'NGUYỄN THỊ BẢY', 3, 'con_gai', { id_bo: 'A1', id_me: 'A1V1', thu_tu: 4, nam_sinh: '1965' });
const B9 = mk('B9', 'NGUYỄN THỊ CHÍN', 3, 'con_gai', { id_bo: 'A2', thu_tu: 2, nam_sinh: '1960', ghi_chu: 'Mất sớm.' });
const B8 = mk('B8', 'TRẦN VĂN TÁM', 3, 'xuat_dinh', { id_bo: 'G1', id_me: 'G1', thu_tu: 2, nam_sinh: '1970' });
const C1 = mk('C1', 'NGUYỄN VĂN CHÍNH', 4, 'xuat_dinh', { id_bo: 'B1', id_me: 'B1V', nam_sinh: '1980' });
const C4 = mk('C4', 'NGUYỄN VĂN CƯỜNG', 4, 'xuat_dinh', { id_bo: 'B4', nam_sinh: '1982' });
const C5 = mk('C5', 'TRẦN VĂN CHÁU', 4, 'xuat_dinh', { id_bo: 'B5', nam_sinh: '1985' });
const D1 = mk('D1', 'NGUYỄN THỊ DUNG', 5, 'con_gai', { id_bo: 'C1', nam_sinh: '2015' });
const D4 = mk('D4', 'NGUYỄN VĂN DŨNG', 5, 'xuat_dinh', { id_bo: 'C4', nam_sinh: '2012' });
const X = mk('X', 'NGUYỄN VĂN LẠC', 3, 'xuat_dinh', { nam_sinh: '1950' });

const ALL = [T, TV, A1, A2, G1, A1V1, A1V2, A2V, B1, B2, B3, B1V, B4, B5, B7, B8, B9, C1, C4, C5, D1, D4, X];
const hai = (a: Member, b: Member, le = 0) => kiemTraHaiNguoi(a, b, ALL, le);
const has = (list: string[], s: string) => list.some((x) => x.includes(s));

console.log('Lệ họ');
check('dưới 4 đời là chưa đặt', chuanLeHo(3) === 0 && chuanLeHo('abc') === 0 && chuanLeHo(null) === 0);
check('giữ số đời hợp lệ', chuanLeHo(5) === 5 && chuanLeHo('7') === 7);
check('quá 20 thành 20, từ 99 là cả họ', chuanLeHo(25) === 20 && chuanLeHo(150) === LE_HO_CA_HO);

console.log('Hai người trên cây: theo pháp luật');
{
  const r = hai(T, B1);
  check('ông – cháu nội là trực hệ, cấm', r.muc === 'cam' && has(r.lyDo, 'trực hệ') && has(r.lyDo, 'là ông của'), r);
  const r2 = hai(B1, T);
  check('đảo chiều vẫn trực hệ', r2.muc === 'cam' && has(r2.lyDo, 'NGUYỄN VĂN TỔ là ông của NGUYỄN VĂN BẢO'), r2.lyDo);
  const r3 = hai(A1V1, B2);
  check('mẹ (con dâu) – con gái: trực hệ qua mẹ', r3.muc === 'cam' && has(r3.lyDo, 'là mẹ của'), r3.lyDo);
}
{
  const r = hai(B1, B2);
  check('anh em ruột: đời 2 – đời 2, cấm', r.muc === 'cam' && r.quanHe?.doiA === 2 && r.quanHe?.doiB === 2, r);
  check('lời giải thích nêu anh chị em ruột', has(r.lyDo, 'anh chị em ruột') && has(r.lyDo, 'Điều 3 khoản 18'));
  const r2 = hai(B1, B3);
  check('cùng cha khác mẹ: vẫn đời 2, cấm', r2.muc === 'cam' && r2.quanHe?.tong.id === 'A1', r2.quanHe?.tong.id);
}
{
  const r = hai(B2, B4);
  check('con chú con bác: đời 3 – đời 3, cấm', r.muc === 'cam' && r.quanHe?.doiA === 3 && r.quanHe?.doiB === 3, r);
  check('tổ chung là T, đường lên đúng', r.quanHe?.tong.id === 'T' && noiDuong(r.quanHe!.duongA) === 'NGUYỄN THỊ BÍCH → NGUYỄN VĂN CẢ → NGUYỄN VĂN TỔ', r.quanHe && noiDuong(r.quanHe.duongA));
  check('nêu con chú, con bác…', has(r.lyDo, 'con chú, con bác'));
  const r2 = hai(A2, B2);
  check('chú – cháu: đời 2 – đời 3, cấm', r2.muc === 'cam' && has(r2.lyDo, 'chú, bác, cô, cậu, dì với cháu'), r2.lyDo);
}
{
  const r = hai(B2, C4);
  check('đời 3 – đời 4: ngoài ba đời, có họ xa', r.muc === 'xa' && r.quanHe?.doiB === 4, r);
  check('chưa đặt lệ họ thì nhắc hỏi các cụ', has(r.lyDo, 'chưa đặt lệ riêng'));
  check('lệ 5 đời: phạm lệ họ', hai(B2, C4, 5).muc === 'le_ho');
  check('lệ cả họ: phạm lệ họ', hai(B2, C4, LE_HO_CA_HO).muc === 'le_ho');
  check('tiêu đề lệ 5 đời', hai(B2, C4, 5).tieuDe.includes('5 đời'));
}
{
  const r5 = hai(D1, D4, 5);
  check('đời 5 – đời 5, lệ 5 đời: phạm', r5.muc === 'le_ho' && r5.quanHe?.doiA === 5, r5);
  const r4 = hai(D1, D4, 4);
  check('đời 5 – đời 5, lệ 4 đời: ngoài lệ', r4.muc === 'xa' && has(r4.lyDo, 'ngoài lệ 4 đời'), r4.lyDo);
}
{
  const r = hai(B5, B2);
  check('con cô con cậu (qua con gái): vẫn cấm', r.muc === 'cam' && r.quanHe?.doiA === 3 && r.quanHe?.doiB === 3, r);
  check('đánh dấu đi qua bên ngoại', r.quanHe?.quaBenNgoai === true);
  const r2 = hai(C5, C4, 4);
  check('cháu ngoại đời 4: phạm lệ 4 đời, ghi bên ngoại', r2.muc === 'le_ho' && has(r2.lyDo, 'bên ngoại'), r2.lyDo);
  const r3 = hai(C1, C4);
  check('cùng bên nội thì không đánh dấu bên ngoại', r3.quanHe?.quaBenNgoai === false);
}

console.log('Hai người trên cây: thông gia, mẹ kế');
{
  const r = hai(A1V2, B1);
  check('vợ hai của bố (không phải mẹ đẻ) là mẹ kế: cấm', r.muc === 'cam' && has(r.lyDo, 'mẹ kế'), r.lyDo);
  check('không bị coi là có máu mủ', r.quanHe === null);
  const r2 = hai(B4, A2V);
  check('chưa ghi mẹ đẻ: "mẹ đẻ hoặc mẹ kế", cấm', r2.muc === 'cam' && has(r2.lyDo, 'mẹ đẻ hoặc mẹ kế'), r2.lyDo);
  const r3 = hai(B1V, A1);
  check('con dâu – bố chồng: cấm', r3.muc === 'cam' && has(r3.lyDo, 'cha chồng với con dâu'), r3.lyDo);
  const r4 = hai(B1V, B4);
  check('con dâu – anh họ của chồng: không thấy máu mủ', r4.muc === 'khong_thay', r4);
  check('nhắc dò họ bên đẻ của con dâu', has(r4.ghiChu, 'con dâu trong họ') && has(r4.ghiChu, 'Người ngoài cây'), r4.ghiChu);
  const r5 = hai(A1, A1V1);
  check('đã ghi là vợ chồng thì ghi chú', has(r5.ghiChu, 'là vợ chồng'), r5.ghiChu);
}

console.log('Hai người trên cây: thiếu dữ liệu');
{
  const r = hai(X, B1);
  check('chưa nối bố mẹ: không thấy, ghi chỗ đứt', r.muc === 'khong_thay' && has(r.ghiChu, 'NGUYỄN VĂN LẠC (đời 3) chưa nối bố mẹ'), r);
  const r2 = hai(B1, B1);
  check('chọn trùng một người', r2.tieuDe.includes('cùng một người'));
  const broken = mk('Y', 'NGUYỄN VĂN ĐỨT', 4, 'xuat_dinh', { id_bo: 'MAT_TICH' });
  const r3 = kiemTraHaiNguoi(broken, B1, [...ALL, broken], 0);
  check('nối tới mã không còn: báo đứt', has(r3.ghiChu, 'MAT_TICH'), r3.ghiChu);
}

console.log('Trực hệ luôn được nhận ra, kể cả khi có đường họ gần hơn qua bên kia');
{
  // A là tổ 5 đời trên của B; mẹ B lại là chắt gái của X (bố A), nên qua
  // bên mẹ hai người có tổ chung X gần hơn. Luật cấm trực hệ ở mọi khoảng cách.
  const X0 = mk('TH_X', 'TRỰC HỆ TỔ', 1, 'xuat_dinh');
  const A0 = mk('TH_A', 'TRỰC HỆ A', 2, 'xuat_dinh', { id_bo: 'TH_X', thu_tu: 1 });
  const A1 = mk('TH_A1', 'TRỰC HỆ A1', 3, 'xuat_dinh', { id_bo: 'TH_A' });
  const A2 = mk('TH_A2', 'TRỰC HỆ A2', 4, 'xuat_dinh', { id_bo: 'TH_A1' });
  const A3 = mk('TH_A3', 'TRỰC HỆ A3', 5, 'xuat_dinh', { id_bo: 'TH_A2' });
  const A4 = mk('TH_A4', 'TRỰC HỆ A4', 6, 'xuat_dinh', { id_bo: 'TH_A3' });
  const Y0 = mk('TH_Y', 'TRỰC HỆ Y', 2, 'xuat_dinh', { id_bo: 'TH_X', thu_tu: 2 });
  const Y1 = mk('TH_Y1', 'TRỰC HỆ Y1', 3, 'xuat_dinh', { id_bo: 'TH_Y' });
  const Y2 = mk('TH_Y2', 'TRỰC HỆ Y2', 4, 'con_gai', { id_bo: 'TH_Y1' });
  const B0 = mk('TH_B', 'TRỰC HỆ B', 7, 'xuat_dinh', { id_bo: 'TH_A4', id_me: 'TH_Y2' });
  const list = [X0, A0, A1, A2, A3, A4, Y0, Y1, Y2, B0];
  const r = kiemTraHaiNguoi(A0, B0, list, 0);
  check('tổ 5 đời trên vẫn là trực hệ: cấm', r.muc === 'cam' && has(r.lyDo, 'trực hệ'), r);
  const r2 = kiemTraHaiNguoi(B0, A0, list, 0);
  check('đổi chiều cũng cấm', r2.muc === 'cam' && has(r2.lyDo, 'trực hệ'), r2);
}

console.log('Tên và năm');
check('trùng hẳn', soTen(['nguyen', 'van', 'an'], ['nguyen', 'van', 'an']) === 'dung');
check('thiếu tên đệm là gần giống', soTen(['nguyen', 'van', 'an'], ['nguyen', 'an']) === 'gan');
check('khác tên đệm không tính', soTen(['nguyen', 'van', 'an'], ['nguyen', 'huu', 'an']) === null);
check('một chữ không so', soTen(['an'], ['an']) === null);
check('lấy năm từ ngày mất', layNam('1/1/1852') === 1852 && layNam('khoảng 1900') === 1900);
check('không có năm', layNam('') === null && layNam('12345') === null);

console.log('Người ngoài cây');
const ngoai = (self: Member, p: Partial<NguoiNgoai>, le = 0) => doNguoiNgoai(self, { ...NGUOI_NGOAI_TRONG, ...p }, ALL, le);
{
  const r = ngoai(B1, { bo: 'Nguyễn Văn Hai' });
  const g = r.goiY.find((x) => x.neo.id === 'A2');
  check('bố người ấy trùng tên chú: anh em con chú con bác, cấm', !!g && g.k === 1 && g.ketQua.muc === 'cam' && r.muc === 'cam', r);
  check('ghi rõ vai: bố của người ấy', !!g && g.neoLa.includes('bố của người ấy'));
  const r2 = ngoai(B1, { bo: 'nguyen van ut' });
  check('khớp tên khác (tên thường gọi), không dấu', r2.goiY.some((x) => x.neo.id === 'A2' && x.khop === 'dung'), r2.goiY.map((x) => x.neo.id));
  const r3 = ngoai(B1, { bo: 'Nguyễn Hai' });
  check('thiếu tên đệm: gần giống', r3.goiY.some((x) => x.neo.id === 'A2' && x.khop === 'gan'));
  const r4 = ngoai(B1, { me: 'Nguyễn Văn Hai' });
  check('ô mẹ không khớp đàn ông', r4.goiY.length === 0 && r4.muc === 'khong_thay', r4.goiY.map((x) => x.neo.id));
  const r5 = ngoai(B1, { bo: 'Hai' });
  check('gõ một chữ: nhắc gõ đủ, không dò', r5.soTenDu === 0 && r5.canGoDu.length === 1 && r5.canGoDu[0].startsWith('Bố'), r5);
}
{
  const r = ngoai(B1, { me: 'Nguyen Thi Ba', bo: 'Trần Văn Rể', que: 'Lang Dong' });
  const g = r.goiY.filter((x) => x.neo.id === 'G1');
  check('mẹ là con gái trong họ (gộp tên mẹ và tên chồng bà): một gợi ý', g.length === 1 && g[0].k === 1, r.goiY.map((x) => [x.neo.id, x.k]));
  check('con cô con cậu: cấm', g[0]?.ketQua.muc === 'cam');
  check('có bằng chứng thông tin chồng', !!g[0] && has(g[0].bangChung, 'thông tin chồng của NGUYỄN THỊ BA'), g[0]?.bangChung);
  check('cùng quê', g[0]?.cungQue === true && has(g[0].bangChung, 'Cùng quê'));
  check('đi qua bên ngoại', g[0]?.ketQua.quanHe?.quaBenNgoai === true);
}
{
  const r = ngoai(D1, { ongNgoai: 'Trần Văn Rể' });
  const g = r.goiY.find((x) => x.neo.id === 'G1');
  check('ông ngoại người ấy là chồng con gái trong họ: bà ngoại là G1', !!g && g.k === 2 && g.neoLa.includes('bà ngoại'), r.goiY);
  check('đời 5 – đời 4: có họ xa', g?.ketQua.muc === 'xa' && g.ketQua.quanHe?.doiA === 5 && g.ketQua.quanHe?.doiB === 4, g?.ketQua);
  check('lệ 5 đời thì phạm', ngoai(D1, { ongNgoai: 'Trần Văn Rể' }, 5).muc === 'le_ho');
}
{
  const lech = ngoai(B1, { bo: 'Nguyễn Văn Hai', namSinh: '2005' });
  check('năm sinh lệch (bố hơn 75 tuổi): đánh dấu, không tính vào mức chung', lech.goiY[0]?.namSinh === 'lech' && lech.muc === 'khong_thay', lech);
  const khop = ngoai(B1, { bo: 'Nguyễn Văn Hai', namSinh: '1960' });
  check('năm sinh hợp lý', khop.goiY[0]?.namSinh === 'khop' && khop.muc === 'cam');
  const daMat = ngoai(B1, { bo: 'Nguyễn Văn Cả', namSinh: '1965' });
  const gm = daMat.goiY.find((x) => x.neo.id === 'A1');
  check('bố đã mất từ 1960, người ấy sinh 1965: lệch', gm?.namSinh === 'lech' && has(gm.bangChung, 'mất 3/3/1960'), gm);
}
{
  const r = ngoai(B1, { hoTen: 'Nguyễn Thị Bích' });
  const g = r.goiY.find((x) => x.neo.id === 'B2');
  check('chính người ấy có trên cây: xét như hai người trên cây', !!g && g.k === 0 && g.ketQua.muc === 'cam' && g.neoLa.includes('chính người ấy'), r.goiY);
  const r2 = ngoai(B1, { hoTen: 'Nguyễn Văn Bảo' });
  check('không gợi ý chính mình', !r2.goiY.some((x) => x.neo.id === 'B1'));
}
{
  const r = ngoai(A1, { me: 'Phạm Thị Hai' });
  const g = r.goiY.find((x) => x.neo.id === 'A1V2');
  check('mẹ người ấy là vợ mình: con riêng, cấm', !!g && g.ketQua.muc === 'cam' && has(g.ketQua.lyDo, 'con riêng'), g?.ketQua);
  const r2 = ngoai(B4, { me: 'Lê Thị Một' });
  const g2 = r2.goiY.find((x) => x.neo.id === 'A1V1');
  check('mẹ người ấy là con dâu họ: tính theo chồng bà, con chú con bác, cấm', !!g2 && g2.ketQua.muc === 'cam' && has(g2.ketQua.lyDo, 'Tính theo chồng'), g2?.ketQua);
}

console.log('Nhắc ghi con cháu bên ngoại');
{
  const list = nhacGhiConNgoai(ALL, 2026);
  const ids = list.map((x) => x.member.id);
  check('con gái đã ghi chồng, chưa ghi con: nhắc', ids.includes('B2') && list.find((x) => x.member.id === 'B2')?.loai === 'con_gai', ids);
  check('con gái đã lớn, chưa ghi chồng con: nhắc', ids.includes('B7'));
  check('con gái đã có con: không nhắc', !ids.includes('G1'));
  check('con gái còn nhỏ: không nhắc', !ids.includes('D1'));
  check('ghi chú "mất sớm": không nhắc', !ids.includes('B9'));
  check('con của con gái, đã lớn, chưa ghi con: nhắc ghi đời cháu ngoại', ids.includes('B8') && list.find((x) => x.member.id === 'B8')?.loai === 'chau_ngoai', list);
  check('con của con gái đã có con: không nhắc', !ids.includes('B5'));
  check('con trai bên nội không thuộc danh sách', !ids.includes('X') && !ids.includes('B3'));
  check('xếp theo đời', list.every((x, i) => i === 0 || Number(list[i - 1].member.doi) <= Number(x.member.doi)));
  check('cây trống: không nhắc', nhacGhiConNgoai([], 2026).length === 0);
}

console.log(`\n${pass} đạt, ${fail} trượt`);
if (fail > 0) process.exit(1);
