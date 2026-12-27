// Test "Các cụ cao tuổi" (src/utils/caoTuoi.ts):
//   - đọc năm sinh (kể cả ghi "khoảng", "?"), tuổi âm;
//   - danh sách mừng thọ theo mốc (70, 75…, từ 100 năm nào cũng mừng), lệ 60;
//   - bỏ người đã mất, thiếu năm sinh, quá 110 tuổi (nghi đã mất);
//   - danh sách ghi lời: cụ chưa có lời kể lên đầu, đếm bài kể, ghi âm;
//   - chữ chép gửi Zalo, mô tả sự kiện mừng thọ.
// Chạy: node scripts/run-tests.mjs cao-tuoi
import type { Member } from '../src/types/genealogy';
import {
  chuCauHoi,
  chuMungTho,
  danhSachGhiLoi,
  danhSachMungTho,
  docNamSinh,
  laMocTho,
  moTaDaGhi,
  moTaSuKienMungTho,
  namMungThoMacDinh,
  nghiDaMat,
  nhanMocTho,
  thieuNamSinh,
  tuoiAm,
} from '../src/utils/caoTuoi';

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
  doi: 3,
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

// ---- Năm sinh, tuổi âm ----
ok(docNamSinh('1947')?.nam === 1947 && docNamSinh('1947')?.chuaChac === false, 'năm sinh 1947');
ok(docNamSinh('12/3/1947')?.nam === 1947, 'năm sinh dạng ngày tháng năm');
ok(docNamSinh('khoảng 1940')?.chuaChac === true && docNamSinh('1940?')?.chuaChac === true && docNamSinh('~1940')?.chuaChac === true,
  'năm sinh ghi "khoảng", "?", "~" là chưa chắc');
ok(docNamSinh('') === null && docNamSinh('không rõ') === null && docNamSinh('12/3') === null, 'không có năm thì không đọc');
ok(tuoiAm(1947, 2027) === 81 && tuoiAm(1958, 2027) === 70, 'tuổi âm = năm nay − năm sinh + 1');
ok(nhanMocTho(80) === 'Thọ 80 tuổi (bát tuần)' && nhanMocTho(75) === 'Thọ 75 tuổi' && nhanMocTho(100) === 'Thọ 100 tuổi (bách tuế)',
  'tên mốc thọ');

// ---- Mốc thọ ----
const M70 = { tuTuoi: 70, chiMoc: true };
ok(laMocTho(70, M70) && laMocTho(75, M70) && !laMocTho(71, M70) && !laMocTho(65, M70), 'mốc 70, 75; bỏ 71, 65');
ok(laMocTho(101, M70) && laMocTho(103, M70), 'từ 100 tuổi năm nào cũng mừng');
ok(laMocTho(60, { tuTuoi: 60, chiMoc: true }) && laMocTho(65, { tuTuoi: 60, chiMoc: true }), 'lệ họ mừng từ 60: có 60, 65');
ok(laMocTho(71, { tuTuoi: 70, chiMoc: false }) && !laMocTho(69, { tuTuoi: 70, chiMoc: false }), 'mọi cụ từ 70 khi bỏ "chỉ các mốc"');

// ---- Danh sách mừng thọ năm 2027 ----
const members: Member[] = [
  mem({ id: 'to', doi: 1, trang_thai: 'da_mat', nam_sinh: '1900' }),
  mem({ id: 'cu80', doi: 2, nam_sinh: '1948', id_bo: 'to', ho_ten: 'CỤ TÁM MƯƠI' }),
  mem({ id: 'ba80', doi: 2, vai_tro: 'vo_dau', gioi_tinh: 'Nu', id_chong: 'cu80', nam_sinh: 'khoảng 1948', ho_ten: 'CỤ BÀ' }),
  mem({ id: 'cu70', doi: 3, nam_sinh: '1958', id_bo: 'cu80' }),
  mem({ id: 'gai75', doi: 3, vai_tro: 'con_gai', gioi_tinh: 'Nu', nam_sinh: '1953', id_bo: 'cu80' }),
  mem({ id: 'cu71', doi: 3, nam_sinh: '1957', id_bo: 'cu80' }),
  mem({ id: 'cu102', doi: 2, nam_sinh: '1926', id_bo: 'to' }),
  mem({ id: 'mat80', doi: 2, trang_thai: 'da_mat', nam_sinh: '1948' }),
  mem({ id: 'cu120', doi: 2, nam_sinh: '1907' }),
  mem({ id: 'khongro', doi: 2, nam_sinh: '' }),
  mem({ id: 'chau', doi: 5, nam_sinh: '2000' }),
  mem({ id: 'chauKhongRo', doi: 6, nam_sinh: '' }),
];
const list = danhSachMungTho(members, 2027);
ok(JSON.stringify(list.map((c) => c.member.id)) === JSON.stringify(['cu102', 'ba80', 'cu80', 'gai75', 'cu70']),
  `mừng thọ 2027: già trước, bỏ đã mất, bỏ 71 tuổi, bỏ quá 110 (${list.map((c) => c.member.id).join(',')})`);
ok(list.find((c) => c.member.id === 'ba80')?.namSinh.chuaChac === true, 'giữ dấu năm sinh chưa chắc');
ok(list.find((c) => c.member.id === 'ba80')?.quanHe === 'vợ cụ CỤ TÁM MƯƠI' && list.find((c) => c.member.id === 'gai75')?.quanHe === 'con gái cụ CỤ TÁM MƯƠI',
  'ghi quan hệ: vợ cụ…, con gái cụ…');
ok(danhSachMungTho(members, 2028).every((c) => c.member.id !== 'cu80'), 'năm sau cụ 81 tuổi không ở danh sách mốc');
ok(danhSachMungTho(members, 2027, { tuTuoi: 70, chiMoc: false }).some((c) => c.member.id === 'cu71'), 'bỏ "chỉ các mốc": có cụ 71');
ok(JSON.stringify(thieuNamSinh(members).map((m) => m.id)) === JSON.stringify(['khongro', 'chauKhongRo']), 'người còn sống thiếu năm sinh, đời cao trước');
ok(JSON.stringify(nghiDaMat(members, 2027).map((m) => m.id)) === JSON.stringify(['cu120']), 'quá 110 tuổi mà ghi còn sống: nghi đã mất');
ok(namMungThoMacDinh(new Date(2026, 11, 20)) === 2027 && namMungThoMacDinh(new Date(2027, 2, 1)) === 2027 && namMungThoMacDinh(new Date(2027, 9, 1)) === 2028,
  'năm mặc định: từ tháng 10 tính cho năm tới');

const text = chuMungTho(list, 2027, 'Nguyễn Văn');
ok(text.startsWith('Danh sách các cụ mừng thọ năm 2027 (Đinh Mùi) — họ Nguyễn Văn'), 'chữ chép: tiêu đề có năm can chi, tên họ');
ok(text.includes('3. CỤ TÁM MƯƠI — Thọ 80 tuổi (bát tuần), sinh 1948, con cụ TO'), 'chữ chép: số thứ tự, mốc thọ, năm sinh, con cụ…');
ok(text.includes('2. CỤ BÀ — Thọ 80 tuổi (bát tuần), sinh 1948 (chưa chắc), vợ cụ CỤ TÁM MƯƠI'), 'chữ chép: năm sinh chưa chắc, vợ cụ…');
ok(text.trimEnd().endsWith('(Tuổi tính theo tuổi âm: năm nay trừ năm sinh, cộng 1.)'), 'chữ chép: ghi cách tính tuổi');
ok(chuMungTho([], 2027, '').includes('Chưa có cụ nào'), 'chữ chép khi không có ai');
const moTa = moTaSuKienMungTho(list);
ok(moTa.startsWith('Các cụ mừng thọ:\n1. CU102 — Thọ 102 tuổi') && moTa.length <= 5000, 'mô tả sự kiện mừng thọ');
const nhieu = Array.from({ length: 300 }, (_, i) => ({ ...list[0], member: { ...list[0].member, ho_ten: 'X'.repeat(30) + i } }));
ok(moTaSuKienMungTho(nhieu).length <= 5000, 'mô tả dài quá thì cắt dưới 5000 ký tự');

// ---- Ghi lời các cụ ----
const stories = [
  { member_id: 'cu80', audio_url: 'cu80/audio-1.webm' },
  { member_id: 'cu80', audio_url: '' },
  { member_id: 'cu70', audio_url: '' },
];
const media = [{ member_id: 'ba80', kind: 'audio' as const }, { member_id: 'cu71', kind: 'photo' as const }];
const ghi = danhSachGhiLoi(members, stories, media, 2027, 70);
ok(JSON.stringify(ghi.map((c) => c.member.id)) === JSON.stringify(['cu102', 'gai75', 'cu71', 'ba80', 'cu80', 'cu70']),
  `ghi lời: cụ chưa có gì lên đầu, rồi theo tuổi (${ghi.map((c) => c.member.id).join(',')})`);
const c80 = ghi.find((c) => c.member.id === 'cu80');
ok(c80?.soBai === 2 && c80?.soGhiAm === 1 && moTaDaGhi(c80) === 'Đã có 2 bài kể, 1 ghi âm', 'đếm bài kể và ghi âm của bài');
const b80 = ghi.find((c) => c.member.id === 'ba80');
ok(b80?.soBai === 0 && b80?.soGhiAm === 1 && moTaDaGhi(b80) === 'Đã có 1 ghi âm', 'ghi âm trong kho tư liệu cũng tính');
ok(moTaDaGhi({ soBai: 0, soGhiAm: 0 }) === 'Chưa ghi lời kể nào', 'chưa có gì');
ok(danhSachGhiLoi(members, [], [], 2027, 80).every((c) => c.tuoi >= 80), 'lọc từ 80 tuổi');
const q = chuCauHoi();
ok(q.includes('Gốc gác:') && q.includes('- Cụ muốn dặn con cháu điều gì?') && q.includes('Mẹo:'), 'chữ câu hỏi gợi ý chép gửi Zalo');

console.log(`\n${pass} dat, ${fail} truot`);
if (fail > 0) process.exit(1);
