// Test nhập CSV (src/utils/csv.ts + scripts/validate-csv.mjs): lệch cột, ngoặc
// không đóng, giá trị lạ, dấu phân cách ; và tab, mã hoá, xuất rồi nhập lại.
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { Member } from '../src/types/genealogy';
import { CSV_COLUMNS } from '../src/types/genealogy';
import {
  checkCsvEncoding,
  detectCsvDelimiter,
  parseCSVToMembers,
  serializeMembersCsv,
} from '../src/utils/csv';

let fail = 0;
const ok = (cond: boolean, msg: string) => {
  if (!cond) fail++;
  console.log(cond ? 'OK  ' : 'FAIL', msg);
};

const HEADER = CSV_COLUMNS.join(',');
const row = (over: Record<string, string> = {}, sep = ',') =>
  CSV_COLUMNS.map((c) => {
    const base: Record<string, string> = {
      id: 'A1', ho_ten: 'Nguyễn Văn A', vai_tro: 'xuat_dinh', gioi_tinh: 'Nam', doi: '1',
      thu_tu: '1', trang_thai: 'con_song',
    };
    const v = over[c] ?? base[c] ?? '';
    return /[",;\t\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v;
  }).join(sep);
const file = (...lines: string[]) => [HEADER, ...lines].join('\n');

// Xuất rồi nhập lại
const m = (id: string, over: Partial<Member> = {}): Member => ({
  id, ho_ten: 'Nguyễn "Văn", B; C', ten_khac: 'Hiệu: X', vai_tro: 'xuat_dinh', gioi_tinh: 'Nam', doi: 2,
  id_bo: '', id_chong: '', thu_tu: 3, trang_thai: 'da_mat', nam_sinh: '1900', ngay_mat: '1970',
  ngay_gio_am: '', thong_tin_chong: '', nghe_nghiep: '', noi_cong_tac: '', hoc_vi: '', hoc_ham: '',
  giai_thuong: '', so_dien_thoai: '0912345678', dia_chi: 'Hà Nội, Việt Nam', ghi_chu: 'dòng 1\ndòng 2',
  chua_xac_minh: true, id_me: '', xac_nhan: 'chua', xac_nhan_boi: '', xac_nhan_luc: null, version: 1, ...over,
});
const exported = serializeMembersCsv([m('X1'), m('X2', { vai_tro: 'vo_dau', gioi_tinh: 'Nu', id_chong: 'X1', chua_xac_minh: false })]);
const back = parseCSVToMembers(exported);
ok(back.errors.length === 0 && back.members.length === 2, 'xuất rồi nhập lại: không lỗi, đủ 2 người');
ok(back.members[0].dia_chi === 'Hà Nội, Việt Nam' && back.members[0].ghi_chu === 'dòng 1\ndòng 2' && back.members[0].chua_xac_minh === true, 'xuất rồi nhập lại: giữ dấu phẩy, xuống dòng trong ô');

// 1. Lệch cột
let r = parseCSVToMembers(file(row({ dia_chi: 'Hà Nội, Việt Nam' }).replace('"Hà Nội, Việt Nam"', 'Hà Nội, Việt Nam')));
ok(r.errors.length === 1 && new RegExp(`Dòng 2 có \\d+ ô, cần ${CSV_COLUMNS.length}`).test(r.errors[0]) && r.members.length === 0, 'dấu phẩy chưa bọc ngoặc: báo lệch cột');
r = parseCSVToMembers(file(row(), '', row({ id: 'A2' })));
ok(r.errors.length === 0 && r.members.length === 2, 'dòng trống hoàn toàn bị bỏ qua');

// 2. Ngoặc không đóng
r = parseCSVToMembers(file(row({ id: 'A1' }), row({ id: 'A2', ghi_chu: 'x' }).replace('x', '"mở mà không đóng'), row({ id: 'A3' })));
ok(r.members.length === 0 && /Dòng 3.*ngoặc kép/.test(r.errors[0]), 'ngoặc kép không đóng: lỗi nêu số dòng');

// 3. Giá trị lạ
const bad: [string, string][] = [
  ['trang_thai', 'Da mat'], ['vai_tro', 'Xuat_dinh'], ['gioi_tinh', 'Nữ'], ['chua_xac_minh', 'co'],
  ['doi', 'Đời 3'], ['doi', '-3'], ['doi', '0'], ['doi', '101'], ['doi', '99999999999999999999'],
  ['thu_tu', '1e9'], ['thu_tu', '1001'], ['thu_tu', '2.5'],
];
for (const [col, val] of bad) {
  r = parseCSVToMembers(file(row({ [col]: val })));
  ok(r.members.length === 0 && r.errors.length === 1 && r.errors[0].includes(`cột ${col}`) && r.errors[0].includes(`"${val}"`), `giá trị sai ${col}="${val}" bị báo`);
}
r = parseCSVToMembers(file(row({ vai_tro: '', gioi_tinh: '', trang_thai: '', doi: '', thu_tu: '', chua_xac_minh: '' }), row({ id: 'A2', chua_xac_minh: 'TRUE', doi: '100', thu_tu: '1000' })));
ok(r.errors.length === 0 && r.members.length === 2 && r.members[1].chua_xac_minh === true, 'ô rỗng và biên hợp lệ vẫn nhận');

// 4. Dấu phân cách
const semi = [HEADER.replace(/,/g, ';'), row({ dia_chi: 'Hà Nội, Việt Nam' }, ';')].join('\r\n');
r = parseCSVToMembers('\uFEFF' + semi);
ok(detectCsvDelimiter(semi) === ';' && r.errors.length === 0 && r.members[0].dia_chi === 'Hà Nội, Việt Nam', 'tệp dấu ; nhập được');
const tab = [HEADER.replace(/,/g, '\t'), row({}, '\t')].join('\n');
r = parseCSVToMembers(tab);
ok(r.errors.length === 0 && r.members.length === 1, 'tệp tab nhập được');
r = parseCSVToMembers('abc\ndef');
ok(r.members.length === 0 && /dấu phân cách/.test(r.errors[0]), 'không dò được dấu phân cách: báo rõ');

// 5. Mã hoá
ok(checkCsvEncoding('Nguy\uFFFDn') !== null && /UTF-8/.test(checkCsvEncoding('a\uFFFDb') ?? ''), 'chuỗi có U+FFFD bị chặn');
ok(checkCsvEncoding('Nguyễn') === null, 'chuỗi UTF-8 sạch qua kiểm mã hoá');

// validate-csv.mjs
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'csv-nhap-'));
const runValidate = (name: string, data: string | Buffer) => {
  const p = path.join(dir, name);
  fs.writeFileSync(p, data);
  return spawnSync(process.execPath, ['scripts/validate-csv.mjs', p], { encoding: 'utf8' });
};
try {
  let v = runValidate('ok.csv', fs.readFileSync('data/gia-pha-mau.csv'));
  ok(v.status === 0, 'validate: tệp mẫu đạt');
  v = runValidate('lech.csv', file(row({ dia_chi: 'a, b' }).replace('"a, b"', 'a, b')));
  ok(v.status !== 0 && /có \d+ ô, cần/.test(v.stderr), 'validate: lệch cột thoát mã khác 0');
  v = runValidate('trangthai.csv', file(row({ trang_thai: 'Da mat' })));
  ok(v.status !== 0 && /trang_thai/.test(v.stderr), 'validate: trang_thai sai thoát mã khác 0');
  v = runValidate('ngoac.csv', file(row({ ghi_chu: '"x' }).replace('""x"', '"x')));
  ok(v.status !== 0, 'validate: ngoặc không đóng thoát mã khác 0');
  v = runValidate('ansi.csv', Buffer.concat([Buffer.from(HEADER + '\n'), Buffer.from([0x4e, 0x67, 0x75, 0x79, 0xea, 0x6e])]));
  ok(v.status !== 0 && /UTF-8/.test(v.stderr), 'validate: tệp không UTF-8 thoát mã khác 0');
  v = runValidate('semi2.csv', [HEADER.replace(/,/g, ';'), row({}, ';')].join('\n'));
  ok(!/dấu phân cách|có \d+ ô/.test(v.stderr), 'validate: tệp dấu ; được tách đúng cột');
} finally {
  fs.rmSync(dir, { recursive: true, force: true });
}

if (fail > 0) {
  console.log(`\n${fail} ca sai`);
  process.exit(1);
}
console.log('\nTất cả đạt');
