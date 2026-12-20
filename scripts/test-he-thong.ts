// Test phía trình duyệt của màn Tình trạng hệ thống (src/utils/heThong.ts):
//   - đọc kết quả system_status() (kể cả thiếu, sai kiểu);
//   - đánh giá việc cần lo: một Admin, Admin lâu không vào, sao lưu hỏng,
//     dừng, chưa có; kho ảnh sắp đầy; database chưa chạy bản mới;
//   - chữ ngày giờ, "bao lâu trước".
// Chạy: node scripts/run-tests.mjs he-thong
import {
  ADMIN_VANG_NGAY,
  SAO_LUU_QUA_HAN_NGAY,
  baoLauTruoc,
  cachDangNhap,
  danhGiaHeThong,
  ngayGio,
  normalizeSystemStatus,
  soNgayTu,
  soViecCanLo,
  tenAdmin,
  type SystemStatus,
} from '../src/utils/heThong';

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

const NOW = new Date('2026-12-21T03:00:00Z');
const daysAgo = (n: number) => new Date(NOW.getTime() - n * 86_400_000).toISOString();

const raw = (p: Record<string, unknown> = {}) => ({
  phien_ban: 20261221,
  luc: NOW.toISOString(),
  admins: [
    { ho_ten: ' Trưởng họ ', email: 'a@ho.vn', ten_dang_nhap: '', member_id: 'T', lan_cuoi: daysAgo(1), la_toi: true },
    { ho_ten: '', email: 'tk.pho@ho.vn', ten_dang_nhap: 'pho', member_id: '', lan_cuoi: daysAgo(3), la_toi: false },
  ],
  tai_khoan: { truong_chi: 3, thanh_vien: 20, dung_chung: 1, cho_duyet: 2, khoa: 0 },
  sao_luu: {
    database: { gan_nhat: { luc: daysAgo(2), ket_qua: 'ok', dung_luong: 50_000, ghi_chu: '' }, lan_duoc: { luc: daysAgo(2), dung_luong: 50_000 } },
    anh: { gan_nhat: { luc: daysAgo(2), ket_qua: 'ok', dung_luong: 9_000_000, ghi_chu: '' }, lan_duoc: { luc: daysAgo(2), dung_luong: 9_000_000 } },
  },
  kho: { so_tep: 120, dung_luong: 100 * 1024 ** 2 },
  loi_7_ngay: 0,
  so_nguoi: 312,
  ...p,
});
const st = (p: Record<string, unknown> = {}): SystemStatus => normalizeSystemStatus(raw(p));
const eval_ = (s: SystemStatus, appVersion = 20261221) => danhGiaHeThong(s, { now: NOW, appVersion });

// ---- Đọc dữ liệu ----
const s0 = st();
ok(s0.admins.length === 2 && s0.admins[0].hoTen === 'Trưởng họ' && s0.admins[0].laToi && !s0.admins[1].laToi, 'đọc danh sách Admin, bỏ khoảng trắng tên');
ok(s0.taiKhoan.truongChi === 3 && s0.soNguoi === 312 && s0.kho.soTep === 120, 'đọc số tài khoản, số người, kho');
ok(s0.saoLuu.database.ganNhat?.ketQua === 'ok' && s0.saoLuu.anh.lanDuoc?.dungLuong === 9_000_000, 'đọc lần sao lưu');
const empty = normalizeSystemStatus(null);
ok(empty.admins.length === 0 && empty.saoLuu.database.ganNhat === null && empty.kho.dungLuong === 0, 'dữ liệu rỗng không làm hỏng');
const weird = normalizeSystemStatus({ admins: 'x', sao_luu: { database: { gan_nhat: { luc: '', ket_qua: 'ok' } } }, kho: { dung_luong: 'abc' } });
ok(weird.admins.length === 0 && weird.saoLuu.database.ganNhat === null && weird.kho.dungLuong === 0, 'dữ liệu sai kiểu không làm hỏng');
ok(tenAdmin(s0.admins[1]) === 'pho' && cachDangNhap(s0.admins[1]) === 'tên đăng nhập "pho"' && cachDangNhap(s0.admins[0]) === 'email a@ho.vn',
  'tên Admin, cách đăng nhập (tên đăng nhập trước email kỹ thuật)');

// ---- Mọi thứ ổn ----
let v = eval_(s0);
ok(soViecCanLo(v) === 0 && v.every((x) => x.mucDo === 'tot'), `mọi thứ ổn: không có việc cần lo (${v.map((x) => x.tieuDe).join(' | ')})`);
ok(v.some((x) => x.tieuDe === 'Có 2 Admin'), 'ghi số Admin');

// ---- Một Admin ----
v = eval_(st({ admins: [raw().admins[0]] }));
ok(v[0].mucDo === 'canh_bao' && /một Admin/.test(v[0].tieuDe) && soViecCanLo(v) === 1, 'một Admin: cảnh báo, đứng đầu danh sách');

// ---- Admin lâu không vào ----
const lau = raw().admins.map((a, i) => (i === 1 ? { ...a, lan_cuoi: daysAgo(ADMIN_VANG_NGAY + 20) } : a));
v = eval_(st({ admins: lau }));
ok(v.some((x) => x.mucDo === 'luu_y' && /pho đã 6 tháng trước chưa vào/.test(x.tieuDe)) && soViecCanLo(v) === 0,
  'Admin khác lâu không vào: lưu ý (không tính là việc gấp)');
const toiLau = raw().admins.map((a, i) => (i === 0 ? { ...a, lan_cuoi: daysAgo(400) } : a));
v = eval_(st({ admins: toiLau }));
ok(!v.some((x) => x.mucDo === 'luu_y'), 'không nhắc chính mình lâu không vào');

// ---- Sao lưu ----
v = eval_(st({ sao_luu: {} }));
ok(v.filter((x) => x.mucDo === 'canh_bao' && /chưa thấy lần nào/.test(x.tieuDe)).length === 2, 'chưa có sao lưu nào: cảnh báo cả hai loại');
v = eval_(
  st({
    sao_luu: {
      ...raw().sao_luu,
      database: { gan_nhat: { luc: daysAgo(1), ket_qua: 'loi', dung_luong: 0, ghi_chu: 'x' }, lan_duoc: { luc: daysAgo(8), dung_luong: 1 } },
    },
  }),
);
ok(v[0].mucDo === 'loi' && /hỏng/.test(v[0].tieuDe) && /Lần được gần nhất/.test(v[0].chiTiet), 'lần sao lưu gần nhất hỏng: báo lỗi, kèm lần được gần nhất');
v = eval_(
  st({
    sao_luu: {
      ...raw().sao_luu,
      anh: {
        gan_nhat: { luc: daysAgo(SAO_LUU_QUA_HAN_NGAY + 5), ket_qua: 'ok', dung_luong: 1, ghi_chu: '' },
        lan_duoc: { luc: daysAgo(SAO_LUU_QUA_HAN_NGAY + 5), dung_luong: 1 },
      },
    },
  }),
);
ok(v.some((x) => x.mucDo === 'canh_bao' && /15 ngày chưa chạy/.test(x.tieuDe)), 'sao lưu lâu không chạy: cảnh báo đã dừng');

// ---- Kho ảnh, lỗi, phiên bản ----
v = eval_(st({ kho: { so_tep: 5000, dung_luong: 900 * 1024 ** 2 } }));
ok(v.some((x) => x.mucDo === 'canh_bao' && /sắp đầy/.test(x.tieuDe)), 'kho 900 MB: cảnh báo sắp đầy');
v = eval_(st({ kho: { so_tep: 5000, dung_luong: 1000 * 1024 ** 2 } }));
ok(v.some((x) => x.mucDo === 'loi' && /gần đầy/.test(x.tieuDe)), 'kho 1000 MB: báo lỗi gần đầy');
v = eval_(st({ loi_7_ngay: 4 }));
ok(v.some((x) => x.mucDo === 'luu_y' && /4 lỗi giao diện/.test(x.tieuDe)) && soViecCanLo(v) === 0, 'có lỗi giao diện: lưu ý');
v = eval_(st({ phien_ban: 20261220 }), 20261221);
ok(v[0].mucDo === 'loi' && /chưa chạy bản SQL mới/.test(v[0].tieuDe), 'database cũ hơn app: báo lỗi đầu tiên');

// ---- Ngày giờ ----
ok(soNgayTu(daysAgo(3), NOW) === 3 && soNgayTu(null, NOW) === null && soNgayTu('abc', NOW) === null, 'đếm số ngày');
ok(baoLauTruoc(daysAgo(0), NOW) === 'hôm nay' && baoLauTruoc(daysAgo(1), NOW) === 'hôm qua' && baoLauTruoc(daysAgo(12), NOW) === '12 ngày trước',
  'bao lâu trước: hôm nay, hôm qua, N ngày');
ok(baoLauTruoc(daysAgo(95), NOW) === '3 tháng trước' && baoLauTruoc(daysAgo(800), NOW) === '2 năm trước' && baoLauTruoc(null, NOW) === 'chưa rõ',
  'bao lâu trước: tháng, năm, chưa rõ');
ok(/^\d{2}\/\d{2}\/\d{4} lúc \d{2}:\d{2}$/.test(ngayGio(NOW.toISOString())) && ngayGio('') === '', 'ngày giờ dạng dd/mm/yyyy lúc hh:mm');

console.log(`\n${pass} dat, ${fail} truot`);
if (fail > 0) process.exit(1);
