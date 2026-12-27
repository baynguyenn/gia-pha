// Test tìm kiếm không dấu (src/utils/search.ts) và ô "Tên khác" (ten_khac):
// tìm theo tên khác, đọc/ghi CSV (tệp cũ 23 cột vẫn nhập được), tra phạm húy
// so cả tên khác, chiều cao ô cây, và mẫu lọc không dấu chạy trên Postgres
// (PGlite cục bộ, không đụng Supabase thật).
import { createRequire } from 'node:module';
import type { Member } from '../src/types/genealogy';
import { CSV_COLUMNS } from '../src/types/genealogy';
import {
  accentInsensitivePattern,
  foldVietnamese,
  matchesQuery,
  queryWords,
  searchPeople,
} from '../src/utils/search';
import { searchMembers } from '../src/utils/branchScope';
import { parseCSVToMembers, serializeMembersCsv } from '../src/utils/csv';
import { altNameWords, findNameMatches, searchBranchRoots } from '../src/utils/printExport';
import { familyCardHeight, LIFE_LINE_H } from '../src/utils/treeLayout';

let pass = 0;
let fail = 0;
const ok = (cond: boolean, msg: string) => {
  if (cond) {
    pass++;
    console.log('OK  ', msg);
  } else {
    fail++;
    console.log('FAIL', msg);
  }
};

const person = (p: Partial<Member> & Pick<Member, 'id' | 'ho_ten'>): Member => ({
  ten_khac: '',
  vai_tro: 'xuat_dinh',
  gioi_tinh: 'Nam',
  doi: 2,
  id_bo: '',
  id_chong: '',
  thu_tu: 1,
  trang_thai: 'da_mat',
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

// --- 1. Bỏ dấu, tách từ -----------------------------------------------------
ok(foldVietnamese('  ĐỖ   Đức  Ánh ') === 'do duc anh', 'bỏ dấu, đ → d, gộp khoảng trắng');
ok(foldVietnamese('Ngư Ưởng Ơn') === 'ngu uong on', 'ư, ơ cũng bỏ dấu');
ok(foldVietnamese('\u00d0Ỗ VĂN \u00d0ỨC \u00f0ạt') === 'do van duc dat', 'Ð/ð (U+00D0/U+00F0, chữ chuyển mã cũ, OCR) → d như Đ');
ok(foldVietnamese('Nguye\u0302\u0303n') === 'nguyen', 'chữ gõ dạng tổ hợp (NFD) cũng bỏ được dấu');
ok(queryWords('  Nguyễn   An ').join('|') === 'nguyen|an', 'tách từ tìm');
ok(queryWords('   ').length === 0 && matchesQuery('', 'x'), 'câu tìm rỗng = không lọc');

// --- 2. Tìm người ---------------------------------------------------------
const people = [
  person({ id: 'D2_001', ho_ten: 'NGUYỄN VĂN AN', ten_khac: 'húy Tý; tự Bình', nam_sinh: '1950' }),
  person({ id: 'D2_002', ho_ten: 'NGUYỄN VĂN ÁN', nam_sinh: '1951' }),
  person({ id: 'D2_003', ho_ten: 'TRẦN THỊ LAN', vai_tro: 'vo_dau', gioi_tinh: 'Nu', id_chong: 'D2_001', ten_khac: 'thường gọi Cả An' }),
  person({ id: 'D3_001', ho_ten: 'MẪU VĂN BÌNH', doi: 3, id_bo: 'D2_001', ghi_chu: 'con ông An' }),
];
const names = (q: string) =>
  searchPeople(people, q, (p) => [p.id, p.nam_sinh, p.ghi_chu]).map((p) => p.id).join(',');
ok(names('nguyen van an') === 'D2_001,D2_002', 'gõ không dấu ra cả AN và ÁN');
ok(names('Nguyễn Văn Án').startsWith('D2_002,'), 'gõ đúng dấu thì người khớp dấu đứng đầu');
ok(names('nguyen an') === 'D2_001,D2_002', 'gõ thiếu chữ đệm vẫn ra');
ok(names('an nguyen') === 'D2_001,D2_002', 'gõ đảo thứ tự từ vẫn ra');
ok(names('an').split(',').slice(0, 2).join(',') === 'D2_001,D2_002', 'khớp trọn chữ ("An") xếp trên khớp giữa chữ ("Lan")');
ok(names('an').split(',').pop() === 'D3_001', 'người chỉ khớp nhờ ghi chú xếp cuối');
ok(names('ty') === 'D2_001', 'tìm theo tên húy trong ô Tên khác');
ok(names('binh') === 'D3_001,D2_001', 'người tên Bình đứng trước người có tên tự Bình');
ok(names('ca an') === 'D2_003', 'tìm theo tên thường gọi nhiều chữ');
ok(names('an 1950') === 'D2_001', 'kết hợp tên + năm sinh');
ok(names('khong co ai') === '', 'không ai khớp thì rỗng');
ok(searchPeople(people, 'nguyen', () => [], 1).length === 1, 'giới hạn số kết quả');
ok(searchMembers(people, 'ty').map((m) => m.id).join() === 'D2_001', 'ô tìm người ở màn Tài khoản tìm cả tên khác');
ok(searchMembers(people, 'd3_001').map((m) => m.id).join() === 'D3_001', 'ô tìm người ở màn Tài khoản vẫn tìm theo mã');
ok(matchesQuery('tran lan', 'TRẦN THỊ LAN') && !matchesQuery('tran binh', 'TRẦN THỊ LAN', ''), 'lọc theo nhiều ô (không dấu)');

// --- 3. CSV ---------------------------------------------------------------
ok(
  CSV_COLUMNS.length === 27 &&
    CSV_COLUMNS[23] === 'ten_khac' &&
    CSV_COLUMNS[24] === 'loai_con' &&
    CSV_COLUMNS[25] === 'id_bo_de' &&
    CSV_COLUMNS[26] === 'loai_vo',
  'CSV 27 cột: ten_khac, rồi loai_con, id_bo_de, loai_vo ở cuối',
);
const csv = serializeMembersCsv(people);
const header = csv.replace(/^\uFEFF/, '').split('\n')[0];
ok(header.endsWith(',id_me,ten_khac,loai_con,id_bo_de,loai_vo'), 'tệp xuất có cột ten_khac, loai_con, id_bo_de, loai_vo ở cuối');
const back = parseCSVToMembers(csv);
ok(
  back.errors.length === 0 && back.hasTenKhacColumn && back.hasLoaiConColumn && back.hasLoaiVoColumn,
  'đọc lại tệp vừa xuất không lỗi',
);
const old26 = csv
  .replace(/^\uFEFF/, '')
  .split('\n')
  .map((line) => line.split(',').slice(0, 26).join(','))
  .join('\n');
const parsed26 = parseCSVToMembers(old26);
ok(parsed26.errors.length === 0 && parsed26.hasLoaiConColumn && !parsed26.hasLoaiVoColumn, 'tệp 26 cột (chưa có loai_vo) vẫn nhập được');
const old24 = csv
  .replace(/^\uFEFF/, '')
  .split('\n')
  .map((line) => line.split(',').slice(0, 24).join(','))
  .join('\n');
const parsed24 = parseCSVToMembers(old24);
ok(
  parsed24.errors.length === 0 && parsed24.hasTenKhacColumn && !parsed24.hasLoaiConColumn,
  'tệp 24 cột (chưa có loai_con) vẫn nhập được',
);
ok(parsed24.members.every((m) => m.loai_con === '' && m.id_bo_de === ''), 'tệp 24 cột: loại con để trống');
ok(back.members[0].ten_khac === 'húy Tý; tự Bình', 'tên khác giữ nguyên (có dấu chấm phẩy)');
const old23 = csv
  .replace(/^\uFEFF/, '')
  .split('\n')
  .map((line) => line.split(',').slice(0, 23).join(','))
  .join('\n');
const parsedOld = parseCSVToMembers(old23);
ok(parsedOld.errors.length === 0 && !parsedOld.hasTenKhacColumn, 'tệp cũ 23 cột (chưa có ten_khac) vẫn nhập được');
ok(parsedOld.members.every((m) => m.ten_khac === ''), 'tệp cũ: tên khác để trống (màn nhập tệp giữ giá trị đang có)');
const missing = parseCSVToMembers('id,ho_ten\nX,Y');
ok(missing.members.length === 0 && /thiếu cột/.test(missing.errors[0] ?? ''), 'thiếu cột bắt buộc thì báo lỗi');

// --- 4. Tra phạm húy so cả tên khác -----------------------------------------
ok(altNameWords('húy Tý; tự Bình').join('|') === 'Tý|Bình', 'bỏ chữ chỉ loại tên (húy, tự)');
ok(altNameWords('Thường gọi: Cả Tư').join('|') === 'Cả|Tư', 'bỏ "thường gọi" và dấu hai chấm');
ok(altNameWords('').length === 0, 'ô trống thì không có chữ nào');
const taboo = (q: string) => findNameMatches(people, q).map((x) => `${x.member.id}${x.fromAltName ? '*' : ''}`).join(',');
ok(taboo('Ty') === 'D2_001*', 'đặt tên "Tý" trùng tên húy của bề trên');
ok(taboo('Huy') === '', 'tên "Huy" không bị báo trùng vì chữ nhãn "húy"');
ok(taboo('Tu') === '', 'tên "Tú" không bị báo trùng vì chữ nhãn "tự"');
ok(taboo('An').split(',').includes('D2_001'), 'trùng tên gọi vẫn báo như cũ');
ok(searchBranchRoots(people, 'ty', 30).map((r) => r.member.id).join() === 'D2_001', 'tìm gốc chi khi in: tìm cả tên khác');

// --- 5. Chiều cao ô cây ---------------------------------------------------
const noYears = person({ id: 'X', ho_ten: 'NGUYỄN VĂN X' });
const withAlt = person({ id: 'Y', ho_ten: 'NGUYỄN VĂN Y', ten_khac: 'húy Tý' });
ok(
  familyCardHeight(withAlt, [], false) - familyCardHeight(noYears, [], false) === LIFE_LINE_H,
  'người có tên khác (không có năm) có thêm đúng một dòng dưới tên',
);
const withYears = person({ id: 'Z', ho_ten: 'NGUYỄN VĂN Z', nam_sinh: '1900' });
ok(
  familyCardHeight({ ...withYears, ten_khac: 'tự Bình' }, [], false) === familyCardHeight(withYears, [], false),
  'đã có dòng năm sinh thì tên khác nằm cùng dòng, ô không cao thêm',
);

// --- 6. Lọc không dấu trên máy chủ (Postgres ~*) ---------------------------
// Test .ts được đóng gói ra thư mục tạm: nạp PGlite theo thư mục dự án.
const requireFromRepo = createRequire(`${process.cwd()}/package.json`);
const { PGlite } = requireFromRepo('@electric-sql/pglite') as typeof import('@electric-sql/pglite');
const db = new PGlite();
await db.exec('create table t (n text)');
for (const n of ['Nguyễn Văn Bảy', 'NGUYỄN VĂN BẢY', 'Trần Thị Bày', 'Đỗ Đức Anh', 'Lê Văn Bá', 'Phạm (Hải)', 'Lê Thị Bông']) {
  await db.query('insert into t values ($1)', [n]);
}
const server = async (q: string) => {
  const words = queryWords(q);
  const where = words.map((_, i) => `n ~* $${i + 1}`).join(' and ');
  const r = await db.query<{ n: string }>(`select n from t where ${where} order by n`, words.map(accentInsensitivePattern));
  return r.rows.map((x) => x.n);
};
ok((await server('bay')).length === 3, 'máy chủ: "bay" khớp Bảy, BẢY, Bày');
ok((await server('nguyen bay')).length === 2, 'máy chủ: nhiều từ = phải khớp đủ');
ok((await server('do duc')).join() === 'Đỗ Đức Anh', 'máy chủ: đ khớp d');
ok((await server('DUC')).join() === 'Đỗ Đức Anh', 'máy chủ: không phân biệt hoa thường');
ok((await server('(hai)')).join() === 'Phạm (Hải)', 'máy chủ: ký tự đặc biệt của regex được thoát');
ok((await server('bong')).join() === 'Lê Thị Bông', 'máy chủ: ô (ô có mũ) khớp o');
await db.close();

console.log(`\n${pass} dat, ${fail} truot`);
if (fail > 0) process.exit(1);
