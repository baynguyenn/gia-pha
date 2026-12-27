// Test Bảng vàng khuyến học (src/utils/bangVang.ts): nhóm, thứ tự, không lặp
// người, bỏ giá trị rỗng, văn bản chép ra.
import type { Member } from '../src/types/genealogy';
import { bangVangToText, buildBangVang, countBangVang, isEmptyValue } from '../src/utils/bangVang';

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
  ten_khac: '', vai_tro: 'xuat_dinh', gioi_tinh: 'Nam', doi: 2, id_bo: '', id_chong: '', thu_tu: 1,
  trang_thai: 'con_song', nam_sinh: '', ngay_mat: '', ngay_gio_am: '', thong_tin_chong: '',
  nghe_nghiep: '', noi_cong_tac: '', hoc_vi: '', hoc_ham: '', giai_thuong: '', so_dien_thoai: '',
  dia_chi: '', ghi_chu: '', chua_xac_minh: false, id_me: '', xac_nhan: 'chua', xac_nhan_boi: '',
  xac_nhan_luc: null, version: 1, ...p,
});

for (const v of ['', '  ', 'không', 'Không có', '-', '—', '...', 'N/A', 'chưa có']) {
  ok(isEmptyValue(v), `rỗng: "${v}"`);
}
ok(!isEmptyValue('Tiến sĩ') && !isEmptyValue('Giải nhất'), 'giá trị thật không bị bỏ');

const members = [
  person({ id: 'a', ho_ten: 'A GIÁO SƯ', doi: 4, hoc_ham: 'Giáo sư', hoc_vi: 'Tiến sĩ', giai_thuong: 'Huân chương Lao động; Giải nhất toán', nghe_nghiep: 'Giảng viên', noi_cong_tac: 'ĐH Bách khoa' }),
  person({ id: 'b', ho_ten: 'B PHÓ GS', doi: 3, hoc_ham: 'Phó giáo sư' }),
  person({ id: 'c', ho_ten: 'C TIẾN SĨ ĐỜI 5', doi: 5, hoc_vi: 'Tiến sĩ', thu_tu: 2 }),
  person({ id: 'd', ho_ten: 'D TIẾN SĨ ĐỜI 5 SỚM', doi: 5, hoc_vi: 'tiến sĩ', thu_tu: 1 }),
  person({ id: 'e', ho_ten: 'E THẠC SĨ', doi: 4, hoc_vi: 'Thạc sĩ', hoc_ham: 'không' }),
  person({ id: 'f', ho_ten: 'F GIẢI THƯỞNG', doi: 6, giai_thuong: 'Học sinh giỏi quốc gia' }),
  person({ id: 'g', ho_ten: 'G RỖNG', hoc_vi: '-', hoc_ham: 'Không', giai_thuong: '  ' }),
  person({ id: 'h', ho_ten: 'H LIỆT SỸ', giai_thuong: 'Liệt sỹ' }),
  person({ id: 'i', ho_ten: 'I KHÁC', hoc_vi: 'Cử nhân' }),
];
const groups = buildBangVang(members);
const ids = (k: string) => groups.find((g) => g.key === k)?.entries.map((e) => e.member.id).join(',');

ok(groups.map((g) => g.key).join('|') === 'gs|pgs|vi-ts|vi-ths|vi-cn|giai-thuong', 'thứ tự nhóm: học hàm, học vị, giải thưởng');
ok(ids('gs') === 'a' && ids('pgs') === 'b', 'học hàm xếp đúng nhóm');
ok(ids('vi-ts') === 'd,c', 'cùng đời xếp theo thứ tự; Tiến sĩ viết thường vẫn gộp');
ok(ids('giai-thuong') === 'f', 'chỉ có giải thưởng thì vào nhóm cuối');
const all = groups.flatMap((g) => g.entries.map((e) => e.member.id));
ok(new Set(all).size === all.length && countBangVang(groups) === 7, 'không lặp người, đếm đúng');
ok(!all.includes('g') && !all.includes('h'), 'bỏ người chỉ có ô rỗng và liệt sỹ');
ok(groups[0].entries[0].items.join('|') === 'Giáo sư|Tiến sĩ|Huân chương Lao động|Giải nhất toán', 'người nhiều mục: một dòng, đủ mục');
ok(buildBangVang([]).length === 0, 'danh sách rỗng ra không nhóm');

const text = bangVangToText(groups);
ok(text.startsWith('BẢNG VÀNG KHUYẾN HỌC\n\nGIÁO SƯ (1)\n1. A GIÁO SƯ (đời 4) - Giáo sư; Tiến sĩ;'), 'văn bản: tiêu đề, nhóm, số thứ tự');
ok(text.includes('Giảng viên, ĐH Bách khoa'), 'văn bản: có nghề nghiệp và nơi công tác');
ok(text.includes('TIẾN SĨ (2)\n1. D TIẾN SĨ') && !text.includes('G RỖNG'), 'văn bản: đúng thứ tự, không có người rỗng');
ok(bangVangToText([]).includes('Chưa có ai'), 'văn bản khi trống');

// Cách viết khác nhau của cùng một học vị (rà soát 12/2026)
const nhomCua = (hoc_vi: string) => buildBangVang([person({ id: 'z', ho_ten: 'Z', hoc_vi })])[0]?.key;
for (const [v, k] of [
  ['Bác sĩ CKI', 'vi-ck1'],
  ['BS CK1', 'vi-ck1'],
  ['Bác sĩ chuyên khoa I', 'vi-ck1'],
  ['Bác sĩ chuyên khoa cấp 1', 'vi-ck1'],
  ['Bác sĩ CKII', 'vi-ck2'],
  ['BS CK2', 'vi-ck2'],
  ['BS CK II', 'vi-ck2'],
  ['Bác sĩ chuyên khoa II', 'vi-ck2'],
  ['Tiến sỹ', 'vi-ts'],
  ['Tiến sĩ khoa học', 'vi-ts'],
  ['TSKH', 'vi-ts'],
  ['Thạc sỹ', 'vi-ths'],
  ['ThS', 'vi-ths'],
  ['Bác sỹ', 'vi-bs'],
  ['Kĩ sư', 'vi-ks'],
  ['Kỹ sư xây dựng', 'vi-ks'],
  ['Cử nhân luật', 'vi-cn'],
  ['Đại học', 'vi-dh'],
  ['đại học', 'vi-dh'],
  ['Đại học Bách khoa Hà Nội', 'vi-dh'],
  ['Cao đẳng', 'vi-cd'],
  ['Cao đẳng Sư phạm Nghệ An', 'vi-cd'],
  ['Thạc sĩ Đại học Kinh tế', 'vi-ths'],
  ['Cử nhân Đại học Luật', 'vi-cn'],
  ['Kỹ sư Đại học Xây dựng', 'vi-ks'],
  ['Cử nhân Cao đẳng Sư phạm', 'vi-cn'],
  ['Sau đại học', 'vi-sau dai hoc'],
] as const) {
  ok(nhomCua(v) === k, `"${v}" → ${k} (ra ${nhomCua(v)})`);
}
const gop = buildBangVang([
  person({ id: 'p', ho_ten: 'P', hoc_vi: 'Tiến sỹ' }),
  person({ id: 'q', ho_ten: 'Q', hoc_vi: 'Tiến sĩ', thu_tu: 2 }),
]);
ok(gop.length === 1 && gop[0].entries.length === 2, '"Tiến sỹ" và "Tiến sĩ" gộp một nhóm');

// Phả chỉ ghi tên trường: Đại học rồi Cao đẳng, sau Cử nhân, trước học vị không nhận ra
// và trước nhóm giải thưởng. Người Cao đẳng ở đời trên để thứ tự không ăn theo đời.
const truong = buildBangVang([
  person({ id: 'cd1', ho_ten: 'CD1', doi: 3, hoc_vi: 'Cao đẳng' }),
  person({ id: 'cd2', ho_ten: 'CD2', doi: 4, hoc_vi: 'Cao đẳng Sư phạm' }),
  person({ id: 'gt', ho_ten: 'GT', doi: 4, giai_thuong: 'Chiến sĩ thi đua' }),
  person({ id: 'tc', ho_ten: 'TC', doi: 4, hoc_vi: 'Trung cấp' }),
  person({ id: 'dh1', ho_ten: 'DH1', doi: 5, hoc_vi: 'Đại học' }),
  person({ id: 'dh2', ho_ten: 'DH2', doi: 5, hoc_vi: 'Đại học Bách khoa', thu_tu: 2 }),
  person({ id: 'dh3', ho_ten: 'DH3', doi: 6, hoc_vi: 'Cao đẳng Sư phạm; Đại học Sư phạm' }),
  person({ id: 'cn', ho_ten: 'CN', doi: 6, hoc_vi: 'Cử nhân', thu_tu: 2 }),
]);
const nhomTruong = (k: string) => truong.find((g) => g.key === k);
ok(
  truong.map((g) => g.key).join('|') === 'vi-cn|vi-dh|vi-cd|vi-trung cap|giai-thuong',
  `Cử nhân → Đại học → Cao đẳng → học vị khác → giải thưởng (ra ${truong.map((g) => g.key).join('|')})`,
);
ok(nhomTruong('vi-dh')?.title === 'Đại học' && nhomTruong('vi-cd')?.title === 'Cao đẳng', 'tên nhóm: "Đại học", "Cao đẳng"');
ok(truong.at(-1)?.title === 'Giải thưởng và khen thưởng', 'nhóm cuối vẫn là "Giải thưởng và khen thưởng"');
ok(
  nhomTruong('vi-dh')?.entries.map((e) => e.member.id).join(',') === 'dh1,dh2,dh3',
  '"Đại học" và "Đại học <tên trường>" gộp một nhóm; có cả hai bậc thì tính bậc Đại học',
);
ok(nhomTruong('vi-cd')?.entries.map((e) => e.member.id).join(',') === 'cd1,cd2', '"Cao đẳng" và "Cao đẳng <tên trường>" gộp một nhóm');
ok(nhomTruong('vi-dh')?.entries[1].items.join('|') === 'Đại học Bách khoa', 'dòng của người vẫn giữ nguyên tên trường');

console.log(`\n${pass} dat, ${fail} truot`);
if (fail > 0) process.exit(1);
