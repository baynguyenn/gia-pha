// Test "Sách gia phả" khổ A4 (src/utils/sachGiaPha.ts):
//   - đánh số mục theo đời, trong đời theo thứ tự đi cây (anh em cạnh nhau);
//   - vợ ghi trong mục của chồng, con gái ghi chồng, con nối theo mẹ;
//   - số tham chiếu bố/mẹ, con; nhãn con trưởng, liệt sĩ, con gái;
//   - sách một chi chỉ có người trong chi;
//   - không có số điện thoại, địa chỉ; bỏ ghi chú cảnh báo OCR;
//   - lịch giỗ (vợ trỏ về số mục của chồng), mộ phần, bảng vàng.
// Chạy: node scripts/run-tests.mjs sach-gia-pha
import type { Member } from '../src/types/genealogy';
import type { MemberGrave } from '../src/utils/moPhan';
import { chuDoiSong, chuNgayGio, dungSach, soMuc } from '../src/utils/sachGiaPha';

let pass = 0;
let fail = 0;
const ok = (cond: unknown, msg: string) => {
  if (cond) {
    pass += 1;
    console.log('OK  ', msg);
  } else {
    fail += 1;
    console.log('FAIL', msg);
  }
};

const mem = (p: Partial<Member> & { id: string }): Member => ({
  ho_ten: p.id.toUpperCase(),
  ten_khac: '',
  vai_tro: 'xuat_dinh',
  gioi_tinh: 'Nam',
  doi: 1,
  id_bo: '',
  id_chong: '',
  thu_tu: 1,
  trang_thai: 'con_song',
  nam_sinh: '',
  ngay_mat: '',
  ngay_gio_am: '',
  thong_tin_chong: '',
  nghe_nghiep: '',
  noi_cong_tac: '',
  hoc_vi: '',
  hoc_ham: '',
  giai_thuong: '',
  so_dien_thoai: '',
  dia_chi: '',
  ghi_chu: '',
  chua_xac_minh: false,
  id_me: '',
  xac_nhan: 'chua',
  xac_nhan_boi: '',
  xac_nhan_luc: null,
  version: 1,
  ...p,
});

// Cây mẫu:
// Đời 1: TO (vợ VO_TO)
// Đời 2: A (thứ 1), B (thứ 2), C (con gái, thứ 3)
// Đời 3: A1, A2 (con A); B1 (con B); C1 (con C, nối theo mẹ)
const members: Member[] = [
  mem({ id: 'to', ho_ten: 'NGUYỄN VĂN TỔ', doi: 1, trang_thai: 'da_mat', nam_sinh: '1800', ngay_mat: '1870', ngay_gio_am: '15/7' }),
  mem({ id: 'vo_to', ho_ten: 'LÊ THỊ BÀ', vai_tro: 'vo_dau', gioi_tinh: 'Nữ', doi: 1, id_chong: 'to', trang_thai: 'da_mat', ngay_gio_am: '2/1' }),
  mem({ id: 'b', ho_ten: 'NGUYỄN VĂN BÉ', doi: 2, id_bo: 'to', id_me: 'vo_to', thu_tu: 2, giai_thuong: 'Liệt sĩ', trang_thai: 'da_mat', ngay_gio_am: '27/7' }),
  mem({ id: 'a', ho_ten: 'NGUYỄN VĂN ANH', doi: 2, id_bo: 'to', id_me: 'vo_to', thu_tu: 1, hoc_vi: 'Tiến sĩ', so_dien_thoai: '0912345678', dia_chi: 'Số 1 phố Bí Mật' }),
  mem({ id: 'c', ho_ten: 'NGUYỄN THỊ CÚC', vai_tro: 'con_gai', gioi_tinh: 'Nữ', doi: 2, id_bo: 'to', id_me: 'vo_to', thu_tu: 3, thong_tin_chong: 'Trần Văn Rể' }),
  mem({ id: 'a2', ho_ten: 'NGUYỄN VĂN AN HAI', doi: 3, id_bo: 'a', thu_tu: 2, ghi_chu: 'Ảnh gốc mờ, cần kiểm tra' }),
  mem({ id: 'a1', ho_ten: 'NGUYỄN VĂN AN MỘT', doi: 3, id_bo: 'a', thu_tu: 1, ghi_chu: 'Trưởng họ đời thứ ba' }),
  mem({ id: 'b1', ho_ten: 'NGUYỄN VĂN BÌNH', doi: 3, id_bo: 'b', thu_tu: 1 }),
  mem({ id: 'c1', ho_ten: 'TRẦN VĂN CẢNH', doi: 3, id_bo: 'c', thu_tu: 1 }),
  mem({ id: 'vo_a', ho_ten: 'PHẠM THỊ DÂU', vai_tro: 'vo_dau', gioi_tinh: 'Nữ', doi: 2, id_chong: 'a', nam_sinh: '1950' }),
];

const graves = new Map<string, MemberGrave>([
  ['to', { member_id: 'to', noi_an_tang: 'Nghĩa trang làng', vi_tri: '21.0, 105.8', ghi_chu: 'Hàng đầu', anh: [], updated_by: '', updated_at: '' }],
  ['vo_to', { member_id: 'vo_to', noi_an_tang: 'Nghĩa trang làng', vi_tri: '', ghi_chu: '', anh: [], updated_by: '', updated_at: '' }],
]);

const sach = dungSach(members, { rootId: null, graves });
const tatCa = sach.phaKy.flatMap((d) => d.muc);
const theoId = new Map(tatCa.map((m) => [m.id, m]));
const so = (id: string) => theoId.get(id)?.so;

// ---- Đánh số, phạm vi ----
ok(sach.laCaHo && sach.phamVi === 'Cả họ' && sach.soNguoi === members.length, 'sách cả họ đếm đủ người (cả vợ)');
ok(sach.doiTu === 1 && sach.doiDen === 3, 'từ đời 1 đến đời 3');
ok(tatCa.length === 8 && !theoId.has('vo_to') && !theoId.has('vo_a'), 'chỉ người huyết thống có mục riêng, vợ thì không');
ok(sach.phaKy.map((d) => d.muc.length).join(',') === '1,3,4', 'mỗi đời một nhóm mục');
ok(so('to') === 1 && so('a') === 2 && so('b') === 3 && so('c') === 4, 'đời 2 đánh số theo thứ tự anh em');
ok(so('a1') === 5 && so('a2') === 6 && so('b1') === 7 && so('c1') === 8, 'đời 3 theo thứ tự đi cây: con A trước, rồi con B, con C');
ok(tatCa.every((m, i) => m.so === i + 1), 'số mục liền nhau, không trùng');

// ---- Nội dung một mục ----
const to = theoId.get('to')!;
ok(to.cha === null && to.thuTu === '', 'cụ tổ không có dòng "con của"');
ok(to.voChong.length === 1 && to.voChong[0].ten === 'LÊ THỊ BÀ' && to.nhanVoChong === 'Vợ', 'vợ ghi trong mục của chồng');
ok(to.voChong[0].mo === 'Nghĩa trang làng', 'mộ của vợ ghi trong mục của chồng');
ok(to.con.map((c) => c.so).join(',') === '2,3,4', 'mục bố liệt kê số mục các con');
ok(to.doiSong === 'Sinh 1800, mất 1870, giỗ ngày 15 tháng Bảy âm lịch.', 'đời sống ghép đủ sinh, mất, giỗ');
ok(to.mo === 'Nghĩa trang làng. Hàng đầu', 'mộ ghi nơi an táng và ghi chú');
ok(!JSON.stringify(sach).includes('21.0, 105.8'), 'không in tọa độ mộ');

const a = theoId.get('a')!;
ok(a.cha?.so === 1 && a.me === 'LÊ THỊ BÀ' && a.thuTu === 'Con thứ 1', 'mục con ghi bố (có số), mẹ, thứ tự');
ok(a.nhan.includes('Con trưởng') || a.nhan.includes('Đích tôn'), 'con trai trưởng có nhãn');
ok(a.thongTin.includes('Học vị: Tiến sĩ'), 'có học vị');
ok(a.voChong[0]?.ten === 'PHẠM THỊ DÂU' && a.voChong[0].doiSong === 'Sinh 1950.', 'vợ còn sống ghi năm sinh');
ok(theoId.get('b')!.nhan.includes('Liệt sĩ'), 'nhãn liệt sĩ');

const c = theoId.get('c')!;
ok(c.nhan.includes('Con gái') && c.nhanVoChong === 'Chồng' && c.voChong[0]?.ten === 'Trần Văn Rể', 'con gái ghi chồng');
const c1 = theoId.get('c1')!;
ok(c1.cha?.so === 4 && c1.chaLaMe === true, 'con nối theo mẹ trỏ về mục của mẹ');

ok(theoId.get('a1')!.ghiChu === 'Trưởng họ đời thứ ba', 'ghi chú thường được in');
ok(theoId.get('a2')!.ghiChu === '', 'ghi chú cảnh báo OCR ("mờ", "kiểm tra") không in');

// ---- Không lộ thông tin riêng ----
const json = JSON.stringify(sach);
ok(!json.includes('0912345678') && !json.includes('Bí Mật'), 'không có số điện thoại, địa chỉ');

// ---- Sơ đồ ----
ok(sach.soDo.map((r) => r.so).join(',') === '1,2,5,6,3,7,4,8', 'sơ đồ đi theo cây (con ngay dưới cha)');
ok(sach.soDo.map((r) => r.capDo).join(',') === '0,1,2,2,1,2,1,2', 'sơ đồ thụt lề theo đời');
ok(sach.soDo[0].vo === 'LÊ THỊ BÀ' && sach.soDo[0].nam === '1800–1870', 'sơ đồ có vợ và năm sinh–mất');

// ---- Lịch giỗ ----
ok(sach.lichGio.map((t) => t.thang).join(',') === '1,7', 'lịch giỗ theo tháng âm');
const giengs = sach.lichGio[0].dong;
ok(giengs[0].ten === 'LÊ THỊ BÀ' && giengs[0].phu === 'vợ ông NGUYỄN VĂN TỔ' && giengs[0].so === 1, 'giỗ vợ trỏ về số mục của chồng');
ok(sach.lichGio[1].dong.map((d) => d.ngay).join(',') === '15,27' && sach.lichGio[1].tenThang === 'Tháng Bảy', 'trong tháng xếp theo ngày');
ok(sach.khongRoNgayGio === 0, 'không ai thiếu ngày giỗ');

// ---- Mộ phần, bảng vàng ----
ok(sach.moPhan.length === 1 && sach.moPhan[0].noi === 'Nghĩa trang làng' && sach.moPhan[0].dong.every((d) => d.so === 1),
  'mộ phần gom theo nơi; vợ trỏ về số mục của chồng');
ok(sach.bangVang.some((g) => g.dong.some((d) => d.so === 2 && d.muc.includes('Tiến sĩ'))), 'bảng vàng có số mục');

// ---- Sách một chi ----
const chiA = dungSach(members, { rootId: 'a', graves });
const idsA = chiA.phaKy.flatMap((d) => d.muc.map((m) => m.id));
ok(!chiA.laCaHo && chiA.phamVi === 'Chi NGUYỄN VĂN ANH (Đời 2)', 'tên phạm vi một chi');
ok(idsA.join(',') === 'a,a1,a2' && chiA.soNguoi === 4, 'sách chi A chỉ có A, con A và vợ A');
const aTrongChi = chiA.phaKy[0].muc[0];
ok(aTrongChi.so === 1 && aTrongChi.cha?.so === null && aTrongChi.cha?.ten === 'NGUYỄN VĂN TỔ', 'gốc chi ghi tên bố nhưng không có số (ngoài sách)');
ok(chiA.lichGio.length === 0 && chiA.moPhan.length === 0, 'chi A không có giỗ, mộ của người ngoài chi');

// ---- Chữ ----
ok(chuNgayGio('15/7') === 'ngày 15 tháng Bảy âm lịch' && chuNgayGio('rằm tháng bảy') !== '', 'ngày giỗ đọc được');
ok(chuNgayGio('') === '', 'không có ngày giỗ thì để trống');
ok(chuDoiSong(mem({ id: 'x', trang_thai: 'da_mat' })) === 'Đã mất.', 'đã mất không rõ năm');
ok(chuDoiSong(mem({ id: 'y' })) === '', 'còn sống không rõ năm sinh thì để trống');
ok(soMuc(12) === '[12]' && soMuc(null) === '', 'số mục trong ngoặc vuông');

// ---- Cây trống ----
const rong = dungSach([], { rootId: null, graves: new Map() });
ok(rong.phaKy.length === 0 && rong.doiTu === 0 && rong.soNguoi === 0, 'cây trống không lỗi');

console.log(`\n${pass} đạt, ${fail} trượt`);
if (fail > 0) process.exit(1);
