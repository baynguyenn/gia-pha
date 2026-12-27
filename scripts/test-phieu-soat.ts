// Test phần tính của Phiếu soát. Chạy: node scripts/run-tests.mjs phieu-soat
import assert from 'node:assert/strict';
import { demGopYMoi, docTepCauHoi, gopYTheoCau, loiGopY, loiPhieuSoat, mocMoiNhat, toGopY } from '../src/utils/phieuSoat';

const ds = docTepCauHoi('\uFEFF' + JSON.stringify([{ ma: 'a', cau_hoi: ' Câu 1 ', goi_y: ['x', '', 3] }, { ma: 'b', cau_hoi: 'Câu 2', thu_tu: 9 }]));
assert.equal(ds[0].cau_hoi, 'Câu 1');
assert.deepEqual(ds[0].goi_y, ['x']);
assert.deepEqual(ds.map((d) => d.thu_tu), [1, 9]);
assert.throws(() => docTepCauHoi('abc'), /JSON/);
assert.throws(() => docTepCauHoi('[]'), /không có câu hỏi/);
assert.throws(() => docTepCauHoi('[{"cau_hoi":"x"}]'), /thiếu mã/);
assert.throws(() => docTepCauHoi('[{"ma":"a","cau_hoi":"x"},{"ma":"a","cau_hoi":"y"}]'), /bị lặp/);
assert.throws(() => docTepCauHoi('[{"ma":"a"}]'), /Câu thứ 1/);

const g = (id: string, q: string, uid: string, luc: string, chung = false) =>
  toGopY({ id, question_id: q, noi_dung: 'x', ten: 'T', boi_uid: uid, luc, dung_chung: chung });
const list = [g('2', 'q', 'u2', '2026-12-22T02:00:00Z'), g('1', 'q', 'u1', '2026-12-22T01:00:00Z'), g('3', 'r', 'u1', '2026-12-23T01:00:00Z', true)];
assert.deepEqual(gopYTheoCau(list).get('q')?.map((x) => x.id), ['1', '2']);
assert.equal(demGopYMoi(list, '', 'u1'), 2, 'không đếm góp ý của mình, vẫn đếm tài khoản dùng chung');
assert.equal(demGopYMoi(list, mocMoiNhat(list, ''), 'u9'), 0);
assert.equal(mocMoiNhat([], 'moc'), 'moc');
assert.ok(loiGopY(' ', 'Bảy') && loiGopY('ý', ' ') && !loiGopY('ý', 'Bảy'));
assert.match(loiPhieuSoat('Cau hoi nay da chot'), /đã được chốt/);
assert.match(loiPhieuSoat('Could not find the function public.add_clan_answer in the schema cache'), /schema\.sql/);
console.log('✓ phieu-soat: đạt');
