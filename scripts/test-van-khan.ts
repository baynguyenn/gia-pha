/**
 * Test văn khấn tự điền (src/utils/vanKhan.ts) và lịch các ngày cúng trong
 * năm (src/utils/ngayCung.ts).
 *
 * Chạy: node scripts/run-tests.mjs van-khan
 */
import { lunarToSolar, solarToLunar } from '../src/utils/lunar';
import { ngayCungSapToi, thanhMinhDate } from '../src/utils/ngayCung';
import {
  canChiNam,
  DOTS,
  fieldsOf,
  fillVanKhan,
  getVanKhan,
  goiYMauGio,
  hoDongHo,
  huyFromTenKhac,
  ngayKhanText,
  titleCaseVi,
  VAN_KHAN_FIELD_INFO,
  VAN_KHAN_TEMPLATES,
  xungHoTheoQuanHe,
  type VanKhanValues,
} from '../src/utils/vanKhan';

let passed = 0;
let failed = 0;
function check(name: string, cond: boolean, detail = ''): void {
  if (cond) {
    passed += 1;
    console.log(`OK   ${name}`);
  } else {
    failed += 1;
    console.log(`FAIL ${name}${detail ? ` — ${detail}` : ''}`);
  }
}
const ymd = (d: Date) => `${d.getDate()}/${d.getMonth() + 1}/${d.getFullYear()}`;

console.log('1) Năm can chi, câu ngày âm lịch');
check(
  'can chi: 2026 Bính Ngọ, 2025 Ất Tỵ, 2024 Giáp Thìn, 1984 Giáp Tý, 2027 Đinh Mùi',
  canChiNam(2026) === 'Bính Ngọ' &&
    canChiNam(2025) === 'Ất Tỵ' &&
    canChiNam(2024) === 'Giáp Thìn' &&
    canChiNam(1984) === 'Giáp Tý' &&
    canChiNam(2027) === 'Đinh Mùi',
);
check(
  'câu ngày: 27/8/2026 = Rằm tháng Bảy năm Bính Ngọ',
  ngayKhanText(new Date(2026, 7, 27)) === 'ngày Rằm tháng Bảy năm Bính Ngọ (tức ngày 27 tháng 8 năm 2026 dương lịch)',
  ngayKhanText(new Date(2026, 7, 27)),
);
check(
  'câu ngày: mùng 5 tháng Giêng, tháng Chạp',
  ngayKhanText(new Date(2026, 1, 21)).startsWith('ngày mùng 5 tháng Giêng năm Bính Ngọ') &&
    ngayKhanText(new Date(2026, 1, 10)).startsWith('ngày 23 tháng Chạp năm Ất Tỵ'),
  `${ngayKhanText(new Date(2026, 1, 21))} | ${ngayKhanText(new Date(2026, 1, 10))}`,
);

console.log('2) Điền bài khấn');
const values: VanKhanValues = {
  xung_ho: 'Hiển khảo',
  ten: 'Mẫu Văn Rằm',
  huy: 'Cả',
  tin_chu: 'Mẫu Văn An',
  dia_chi: 'thôn Đông',
  ho: 'Mẫu',
};
const gio = fillVanKhan(getVanKhan('gio-thuong'), values, new Date(2026, 7, 27));
check(
  'giỗ thường: đủ ngày âm, xưng hô, tên, tên húy, người khấn, nơi ở, dòng họ',
  gio.includes('Hôm nay là ngày Rằm tháng Bảy năm Bính Ngọ') &&
    gio.includes('Nhằm ngày giỗ của Hiển khảo Mẫu Văn Rằm, tên húy là Cả.') &&
    gio.includes('Tín chủ con là Mẫu Văn An, ngụ tại thôn Đông,') &&
    gio.includes('liệt vị Tổ tiên nội ngoại họ Mẫu.'),
  gio,
);
check(
  'mặc định có câu niệm Phật đầu và cuối bài',
  gio.startsWith('Nam mô A Di Đà Phật! (3 lần)') && gio.trimEnd().endsWith('Nam mô A Di Đà Phật! (3 lần)'),
);
const noPhat = fillVanKhan(getVanKhan('gio-thuong'), values, new Date(2026, 7, 27), { niemPhat: false });
check(
  'tắt niệm Phật: bỏ "Nam mô…", "Chư Phật", thay câu lạy Trời đất',
  !noPhat.includes('Nam mô') &&
    !noPhat.includes('Chư Phật') &&
    noPhat.startsWith('Con kính lạy Trời đất bốn phương.') &&
    !/\n{3,}/.test(noPhat),
  noPhat.slice(0, 120),
);
const blank = fillVanKhan(getVanKhan('gio-thuong'), {}, new Date(2026, 7, 27));
check(
  'ô trống in "……" để viết tay; tên húy trống thì bỏ cả cụm',
  blank.includes(`Nhằm ngày giỗ của ${DOTS} ${DOTS}.`) && !blank.includes('tên húy') && blank.includes(`Tín chủ con là ${DOTS}`),
  blank,
);
let allClean = true;
let detail = '';
for (const t of VAN_KHAN_TEMPLATES) {
  for (const niemPhat of [true, false]) {
    const full = fillVanKhan(t, { ...values, dip: 'Thanh minh', noi_mo: 'nghĩa trang thôn', noi_le: 'nhà thờ họ' }, new Date(2026, 3, 5), {
      niemPhat,
    });
    if (/[{}§|]/.test(full) || full.includes(DOTS) || /\n{3,}/.test(full) || full !== full.trim()) {
      allClean = false;
      detail = `${t.id} niemPhat=${niemPhat}`;
    }
  }
}
check(`${VAN_KHAN_TEMPLATES.length} bài: điền đủ thì không sót chỗ điền, ký hiệu hay dòng trống thừa`, allClean, detail);
check(
  'mỗi bài chỉ dùng ô đã khai báo; bài cho người đã mất có ô tên',
  VAN_KHAN_TEMPLATES.every(
    (t) =>
      fieldsOf(t).every((f) => f in VAN_KHAN_FIELD_INFO) &&
      (!t.forMember || fieldsOf(t).includes('ten')) &&
      [...t.body.matchAll(/\{([a-z_]+)\}/g)].every(
        (m) => m[1] in VAN_KHAN_FIELD_INFO || ['ngay', 'nam', 'nam_cu', 'nam_moi'].includes(m[1]),
      ),
  ),
);
check('có ít nhất 12 bài, id không trùng', VAN_KHAN_TEMPLATES.length >= 12 && new Set(VAN_KHAN_TEMPLATES.map((t) => t.id)).size === VAN_KHAN_TEMPLATES.length);
const giaoThua = fillVanKhan(getVanKhan('giao-thua'), values, new Date(2026, 1, 16));
const giaoThuaMung1 = fillVanKhan(getVanKhan('giao-thua'), values, new Date(2026, 1, 17));
check(
  'Giao thừa: đêm 29 tháng Chạp Ất Tỵ (16/2/2026) hay sáng mùng Một đều là "năm Ất Tỵ đã hết, năm Bính Ngọ đã sang"',
  giaoThua.includes('năm Ất Tỵ đã hết, năm Bính Ngọ đã sang') &&
    giaoThuaMung1.includes('năm Ất Tỵ đã hết, năm Bính Ngọ đã sang'),
  giaoThua,
);
check(
  'Tất niên: ngày cuối năm Ất Tỵ, chúc năm mới Bính Ngọ',
  fillVanKhan(getVanKhan('tat-nien'), values, new Date(2026, 1, 16)).includes('ngày cuối năm Ất Tỵ') &&
    fillVanKhan(getVanKhan('tat-nien'), values, new Date(2026, 1, 16)).includes('năm mới Bính Ngọ'),
);

console.log('3) Tự điền từ gia phả');
check('viết hoa tên: "MẪU VĂN RẰM" → "Mẫu Văn Rằm"', titleCaseVi('  MẪU  VĂN RẰM ') === 'Mẫu Văn Rằm', titleCaseVi('MẪU VĂN RẰM'));
check(
  'tên húy lấy từ ô Tên khác',
  huyFromTenKhac('húy Cả; thụy Phúc Hậu') === 'Cả' &&
    huyFromTenKhac('Tên húy: Tý, tự Bình') === 'Tý' &&
    huyFromTenKhac('tự Bình; thường gọi Cả Tư') === '' &&
    huyFromTenKhac('') === '',
  `${huyFromTenKhac('húy Cả; thụy Phúc Hậu')} | ${huyFromTenKhac('Tên húy: Tý, tự Bình')}`,
);
check(
  'dòng họ: từ cài đặt Tên họ, không có thì từ tên Cụ Tổ',
  hoDongHo('NGUYỄN VĂN') === 'Nguyễn' && hoDongHo('', 'MẪU VĂN TỔ') === 'Mẫu' && hoDongHo('', '') === '',
);
check(
  'gợi ý bài theo năm mất: năm âm sau năm mất 1 năm → giỗ đầu, 2 năm → giỗ hết, còn lại → giỗ thường',
  goiYMauGio({ ngay_mat: '12/3/2025' }, new Date(2026, 7, 27)) === 'gio-dau' &&
    goiYMauGio({ ngay_mat: '2024' }, new Date(2026, 7, 27)) === 'gio-het' &&
    goiYMauGio({ ngay_mat: '1990' }, new Date(2026, 7, 27)) === 'gio-thuong' &&
    goiYMauGio({ ngay_mat: '' }, new Date(2026, 7, 27)) === 'gio-thuong',
);
// 20/1/2025 dương lịch là 21/12 năm Giáp Thìn (âm 2024): giỗ đầu 8/2/2026, giỗ hết 28/1/2027.
check(
  'mất trước Tết (tháng 1 dương): tính theo năm âm của ngày mất, không theo năm dương',
  goiYMauGio({ ngay_mat: '20/1/2025' }, new Date(2026, 1, 8)) === 'gio-dau' &&
    goiYMauGio({ ngay_mat: '20/1/2025' }, new Date(2027, 0, 28)) === 'gio-het' &&
    goiYMauGio({ ngay_mat: '2025-01-20' }, new Date(2026, 1, 8)) === 'gio-dau' &&
    goiYMauGio({ ngay_mat: '20/1/2025' }, new Date(2028, 0, 17)) === 'gio-thuong',
  `${goiYMauGio({ ngay_mat: '20/1/2025' }, new Date(2026, 1, 8))} ${goiYMauGio({ ngay_mat: '20/1/2025' }, new Date(2027, 0, 28))}`,
);
const fam = [
  { id: 'ME', id_bo: 'F', id_me: 'M', gioi_tinh: 'Nam' },
  { id: 'F', id_bo: 'G', id_me: 'GM', gioi_tinh: 'Nam' },
  { id: 'M', id_bo: '', id_me: '', gioi_tinh: 'Nu' },
  { id: 'G', id_bo: 'GG', id_me: '', gioi_tinh: 'Nam' },
  { id: 'GM', id_bo: '', id_me: '', gioi_tinh: 'Nu' },
  { id: 'GG', id_bo: 'GGG', id_me: '', gioi_tinh: 'Nam' },
  { id: 'GGG', id_bo: 'G5', id_me: '', gioi_tinh: 'Nam' },
  { id: 'G5', id_bo: '', id_me: '', gioi_tinh: 'Nam' },
  { id: 'U', id_bo: 'G', id_me: '', gioi_tinh: 'Nam' },
];
const xh = (id: string, me = 'ME') => xungHoTheoQuanHe(fam, me, id);
check(
  'xưng hô theo quan hệ trực hệ: cha, mẹ, ông bà nội, cụ, kỵ; bác chú, xa hơn kỵ, chưa đăng nhập → "cụ"',
  xh('F') === 'Hiển khảo' &&
    xh('M') === 'Hiển tỷ' &&
    xh('G') === 'Hiển tổ khảo' &&
    xh('GM') === 'Hiển tổ tỷ' &&
    xh('GG') === 'Hiển tằng tổ khảo' &&
    xh('GGG') === 'Hiển cao tổ khảo' &&
    xh('G5') === 'cụ' &&
    xh('U') === 'cụ' &&
    xh('F', '') === 'cụ',
  ['F', 'M', 'G', 'GM', 'GG', 'GGG', 'G5', 'U'].map((id) => xh(id)).join(', '),
);
// Con của con gái trong họ nối theo mẹ: id_bo là mã của MẸ.
const famNgoai = [
  ...fam,
  { id: 'D', id_bo: 'G', id_me: 'GM', gioi_tinh: 'Nu' }, // con gái của G và GM
  { id: 'CN', id_bo: 'D', id_me: '', gioi_tinh: 'Nam' }, // cháu ngoại, nối theo mẹ D
  { id: 'CN2', id_bo: 'CN', id_me: '', gioi_tinh: 'Nam' }, // con của cháu ngoại
  { id: 'X', id_bo: 'R', id_me: 'D', gioi_tinh: 'Nam' }, // ghi đủ bố R và mẹ D
  { id: 'R', id_bo: '', id_me: '', gioi_tinh: 'Nam' },
];
const xn = (id: string, me: string) => xungHoTheoQuanHe(famNgoai, me, id);
check(
  'cháu ngoại (nối theo mẹ): mẹ → Hiển tỷ, ông bà ngoại → Hiển ngoại tổ…, cụ ngoại trở lên → "cụ", không dùng danh xưng bên nội',
  xn('D', 'CN') === 'Hiển tỷ' &&
    xn('G', 'CN') === 'Hiển ngoại tổ khảo' &&
    xn('GM', 'CN') === 'Hiển ngoại tổ tỷ' &&
    xn('GG', 'CN') === 'cụ' &&
    xn('GGG', 'CN') === 'cụ',
  ['D', 'G', 'GM', 'GG', 'GGG'].map((id) => xn(id, 'CN')).join(', '),
);
check(
  'con của cháu ngoại: cha → Hiển khảo, bà nội (con gái họ) → Hiển tổ tỷ, bố mẹ của bà nội → "cụ"',
  xn('CN', 'CN2') === 'Hiển khảo' && xn('D', 'CN2') === 'Hiển tổ tỷ' && xn('G', 'CN2') === 'cụ' && xn('GM', 'CN2') === 'cụ',
  ['CN', 'D', 'G', 'GM'].map((id) => xn(id, 'CN2')).join(', '),
);
check(
  'mẹ ghi ở id_me là con gái họ: ông bà ngoại vẫn nhận ra',
  xn('R', 'X') === 'Hiển khảo' && xn('D', 'X') === 'Hiển tỷ' && xn('G', 'X') === 'Hiển ngoại tổ khảo' && xn('GM', 'X') === 'Hiển ngoại tổ tỷ',
  ['R', 'D', 'G', 'GM'].map((id) => xn(id, 'X')).join(', '),
);
check('người khấn không có trên cây → "cụ"', xungHoTheoQuanHe(fam, 'KHONG-CO', 'F') === 'cụ');

console.log('4) Lịch các ngày cúng trong năm');
check(
  'Thanh minh: 4/4/2024, 4/4/2025, 5/4/2026, 5/4/2027',
  ymd(thanhMinhDate(2024)) === '4/4/2024' &&
    ymd(thanhMinhDate(2025)) === '4/4/2025' &&
    ymd(thanhMinhDate(2026)) === '5/4/2026' &&
    ymd(thanhMinhDate(2027)) === '5/4/2027',
  [2024, 2025, 2026, 2027].map((y) => ymd(thanhMinhDate(y))).join(' '),
);
const today = new Date(2026, 11, 17);
const list = ngayCungSapToi(today, { gioTo: { id: 'T', ngay_gio_am: '12/3', tenHo: 'Mẫu' } });
check(
  'xếp theo ngày, chỉ từ hôm nay tới một năm sau, đếm ngày đúng',
  list.every((x, i) => i === 0 || x.solarDate >= list[i - 1].solarDate) &&
    list[0].solarDate >= today &&
    list[list.length - 1].daysLeft <= 365 &&
    list.every((x) => x.daysLeft === Math.round((x.solarDate.getTime() - today.getTime()) / 86400000)),
);
check(
  'mọi ngày âm ghi trên dòng khớp với lịch âm của ngày dương (trừ Thanh minh tính theo tiết khí)',
  list
    .filter((x) => !x.key.endsWith('thanh-minh'))
    .every((x) => {
      const l = solarToLunar(x.solarDate.getDate(), x.solarDate.getMonth() + 1, x.solarDate.getFullYear());
      return l.day === x.lunar.day && l.month === x.lunar.month && l.leap === x.lunar.leap;
    }),
);
const tet2027 = lunarToSolar(1, 1, 2027)!;
const byName = (name: string) => list.find((x) => x.name.startsWith(name));
check(
  'Tết Đinh Mùi 6/2/2027; tất niên rồi giao thừa cùng ngày 5/2/2027',
  tet2027.day === 6 &&
    tet2027.month === 2 &&
    ymd(byName('Tết Nguyên đán')!.solarDate) === '6/2/2027' &&
    ymd(byName('Tất niên')!.solarDate) === '5/2/2027' &&
    list.findIndex((x) => x.name.startsWith('Tất niên')) + 1 === list.findIndex((x) => x.name.startsWith('Giao thừa')),
);
check(
  'ông Công ông Táo ngày 23 tháng Chạp; Rằm tháng Giêng chỉ một dòng (không lặp Rằm hằng tháng)',
  byName('Tiễn ông Công')!.lunar.day === 23 &&
    byName('Tiễn ông Công')!.lunar.month === 12 &&
    list.filter((x) => x.lunar.day === 15 && x.lunar.month === 1 && !x.lunar.leap).length === 1,
);
check(
  'có đủ lễ tiết chính và giỗ Tổ họ, mỗi dòng có bài khấn phù hợp (trừ Giỗ Tổ Hùng Vương)',
  ['Rằm tháng Giêng', 'Tết Hàn thực', 'Tiết Thanh minh', 'Tết Đoan Ngọ', 'Rằm tháng Bảy', 'Tết Trung thu', 'Rằm tháng Mười', 'Giỗ Tổ họ Mẫu'].every(
    (n) => byName(n)?.vanKhan,
  ) &&
    byName('Giỗ Tổ họ Mẫu')!.memberId === 'T' &&
    byName('Giỗ Tổ họ Mẫu')!.vanKhan === 'gio-to-ho' &&
    byName('Tiết Thanh minh')!.vanKhan === 'tao-mo' &&
    byName('Giỗ Tổ Hùng Vương')!.vanKhan === undefined,
);
check(
  'Rằm, mùng Một hằng tháng: khoảng 24 dòng trong một năm, gắn bài khấn Rằm, mùng Một',
  (() => {
    const monthly = list.filter((x) => x.kind === 'hang-thang');
    return monthly.length >= 18 && monthly.length <= 26 && monthly.every((x) => x.vanKhan === 'ram-mung-mot');
  })(),
  String(list.filter((x) => x.kind === 'hang-thang').length),
);
const leapYear = ngayCungSapToi(new Date(2025, 5, 1), { days: 120 });
check(
  'năm có tháng nhuận (Ất Tỵ nhuận tháng Sáu): có Rằm, mùng Một tháng Sáu nhuận',
  leapYear.some((x) => x.name === 'Rằm tháng Sáu nhuận') && leapYear.some((x) => x.name === 'Mùng Một tháng Sáu nhuận'),
  leapYear.filter((x) => x.kind === 'hang-thang').map((x) => x.name).join(', '),
);
check('khóa các dòng không trùng', new Set(list.map((x) => x.key)).size === list.length);

console.log(`\nKết quả: ${passed} đạt, ${failed} hỏng`);
if (failed > 0) process.exit(1);
