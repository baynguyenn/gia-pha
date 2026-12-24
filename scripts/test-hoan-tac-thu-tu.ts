// Test src/utils/hoanTac.ts (Hoàn tác chỉ đảo đúng phần một thao tác đã đổi) và
// planSiblingOrder trong src/utils/genealogyRules.ts (xếp lại thứ tự anh chị em
// có gửi kèm lên máy chủ). Hai ca gốc của đợt rà soát 12/2026:
//   1. Admin sửa A lúc 9:00; trưởng chi sửa B, thêm C; 9:30 Admin bấm Hoàn
//      tác → cả cây về ảnh chụp 9:00: B bị trả về cũ, C bị xóa.
//   2. Điền năm sinh cho một người: máy đó thấy thứ tự anh chị em mới, máy
//      chủ chỉ nhận dòng vừa sửa nên máy khác và bản in thấy thứ tự cũ.
import type { Member } from '../src/types/genealogy';
import { planSiblingOrder, reassignThuTuByAge } from '../src/utils/genealogyRules';
import { undoOpsEmpty, undoOpsFromDiff, undoTarget } from '../src/utils/hoanTac';
import { buildMemberDiff } from '../src/utils/diffCompare';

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

const person = (p: Partial<Member> & Pick<Member, 'id'>): Member => ({
  ho_ten: p.id, ten_khac: '', vai_tro: 'xuat_dinh', gioi_tinh: 'Nam', doi: 2, id_bo: '', id_chong: '', thu_tu: 1,
  trang_thai: 'con_song', nam_sinh: '', ngay_mat: '', ngay_gio_am: '', thong_tin_chong: '',
  nghe_nghiep: '', noi_cong_tac: '', hoc_vi: '', hoc_ham: '', giai_thuong: '', so_dien_thoai: '',
  dia_chi: '', ghi_chu: '', chua_xac_minh: false, id_me: '', xac_nhan: 'chua', xac_nhan_boi: '',
  xac_nhan_luc: null, version: 1, ...p,
});
const byId = (rows: Member[], id: string) => rows.find((m) => m.id === id);
const thuTu = (rows: Member[], ...ids: string[]) => ids.map((id) => byId(rows, id)?.thu_tu).join(',');

// ===================== Hoàn tác =====================
const luc9h: Member[] = [
  person({ id: 'T', doi: 1 }),
  person({ id: 'A', id_bo: 'T', nghe_nghiep: 'Giáo viên' }),
  person({ id: 'B', id_bo: 'T', thu_tu: 2, so_dien_thoai: '0903', nam_sinh: '1960' }),
];
// 9:00 Admin sửa nghề của A
const sauAdmin = luc9h.map((m) => (m.id === 'A' ? { ...m, nghe_nghiep: 'Bác sĩ', version: 2 } : m));
const ops = undoOpsFromDiff(luc9h, sauAdmin);
ok(ops.changed.length === 1 && ops.changed[0].id === 'A' && JSON.stringify(ops.changed[0].old) === '{"nghe_nghiep":"Giáo viên"}',
  'phần chênh lệch: chỉ ô nghề của A, kèm giá trị cũ; version không tính');
ok(ops.added.length === 0 && ops.removed.length === 0 && !undoOpsEmpty(ops), 'không thêm, không xóa ai');
// 9:10–9:25 trưởng chi sửa B và thêm C; A được người khác sửa thêm học vị
const luc930 = [
  ...sauAdmin.map((m) =>
    m.id === 'B' ? { ...m, so_dien_thoai: '0977', nam_sinh: '1962', version: 2 }
    : m.id === 'A' ? { ...m, hoc_vi: 'Tiến sĩ', version: 3 } : m),
  person({ id: 'C', id_bo: 'B', doi: 3 }),
];
const dich = undoTarget(luc930, ops);
ok(byId(dich, 'A')!.nghe_nghiep === 'Giáo viên', 'hoàn tác: nghề của A về giá trị trước thao tác');
ok(byId(dich, 'A')!.hoc_vi === 'Tiến sĩ' && byId(dich, 'A')!.version === 3, 'ô khác của A do người khác sửa sau đó giữ nguyên');
ok(byId(dich, 'B')!.so_dien_thoai === '0977' && byId(dich, 'B')!.nam_sinh === '1962', 'B (người khác sửa) không bị trả về cũ');
ok(!!byId(dich, 'C'), 'C (người khác thêm) không bị xóa');
const diff = buildMemberDiff(luc930, dich, { mode: 'replaceAll' });
ok(diff.cells.length === 1 && diff.cells[0].memberId === 'A' && diff.deletedPeople === 0,
  'màn So sánh chỉ còn đúng một ô của thao tác, không xóa ai');
// So với cách cũ (ảnh chụp cả cây): B bị trả về, C bị xóa
const cu = buildMemberDiff(luc930, luc9h, { mode: 'replaceAll' });
ok(cu.deletedPeople === 1 && cu.cells.some((c) => c.memberId === 'B'), 'cách cũ (ảnh chụp cả cây) đúng là trả B về cũ và xóa C');

// Thao tác thêm người / xóa người
const themD = [...luc9h, person({ id: 'D', id_bo: 'T', thu_tu: 3 })];
const opsThem = undoOpsFromDiff(luc9h, themD);
ok(opsThem.added.join(',') === 'D' && opsThem.changed.length === 0, 'thao tác thêm người: ghi mã người thêm');
ok(!byId(undoTarget([...themD, person({ id: 'E', id_bo: 'A', doi: 3 })], opsThem), 'D') &&
   !!byId(undoTarget([...themD, person({ id: 'E', id_bo: 'A', doi: 3 })], opsThem), 'E'),
  'hoàn tác thêm người: bỏ đúng người đó, người khác thêm sau còn nguyên');
const xoaB = luc9h.filter((m) => m.id !== 'B');
const opsXoa = undoOpsFromDiff(luc9h, xoaB);
ok(opsXoa.removed.length === 1 && opsXoa.removed[0].so_dien_thoai === '0903', 'thao tác xóa: giữ bản trước khi xóa');
ok(byId(undoTarget(xoaB, opsXoa), 'B')!.nam_sinh === '1960', 'hoàn tác xóa: dựng lại người đã xóa');
ok(undoTarget(luc9h, opsXoa).filter((m) => m.id === 'B').length === 1, 'người đã có lại trên cây thì không thêm lần hai');
ok(!byId(undoTarget(sauAdmin.filter((m) => m.id !== 'A'), ops), 'A'), 'người bị sửa nay không còn trên cây: không dựng lại');
ok(undoOpsEmpty(undoOpsFromDiff(luc9h, luc9h.map((m) => ({ ...m, version: m.version + 1 })))), 'chỉ đổi version: không có gì để hoàn tác');

// ===================== Thứ tự anh chị em =====================
// Bố P có 4 con theo thứ tự phả giấy; chỉ C2 biết năm sinh.
const nha = (): Member[] => [
  person({ id: 'P', doi: 1 }),
  person({ id: 'C1', id_bo: 'P', thu_tu: 1 }),
  person({ id: 'C2', id_bo: 'P', thu_tu: 2, nam_sinh: '1950' }),
  person({ id: 'C3', id_bo: 'P', thu_tu: 3 }),
  person({ id: 'C4', id_bo: 'P', thu_tu: 4 }),
  // Nhà khác, đang lệch thứ tự tuổi từ trước (không liên quan lần ghi này)
  person({ id: 'Q', doi: 1 }),
  person({ id: 'Q1', id_bo: 'Q', thu_tu: 1, nam_sinh: '1980' }),
  person({ id: 'Q2', id_bo: 'Q', thu_tu: 2, nam_sinh: '1970' }),
];
const truoc = nha();
// Điền năm sinh 1945 cho C4 → C4 phải lên đầu, C2 thứ hai
const sua = { ...byId(truoc, 'C4')!, nam_sinh: '1945' };
const raw = truoc.map((m) => (m.id === 'C4' ? sua : m));
const plan = planSiblingOrder(truoc, raw, new Set(['C4']), () => true);
ok(thuTu(plan.next, 'C4', 'C2', 'C1', 'C3') === '1,2,3,4', 'màn hình: xếp theo tuổi, người chưa rõ năm sinh giữ thứ tự cũ ở sau');
ok(plan.extras.map((m) => m.id).sort().join(',') === 'C1,C3', 'anh chị em bị đổi thứ tự (C1, C3) được gửi kèm; C2 giữ số 2 nên không gửi');
ok(plan.extras.every((m) => m.version === 1 && m.thu_tu === byId(plan.next, m.id)!.thu_tu), 'dòng gửi kèm mang thu_tu mới và version đang giữ');
ok(thuTu(plan.next, 'Q1', 'Q2') === '1,2', 'nhà không liên quan lần ghi này KHÔNG bị xếp lại (máy chủ không nhận thì màn hình cũng không đổi)');
ok(thuTu(reassignThuTuByAge(raw), 'Q1', 'Q2') === '2,1', '(đối chứng) xếp cả cây như trước sẽ đổi cả nhà Q chỉ trên màn hình');
// Máy chủ sau lần ghi = dòng vừa sửa (thu_tu theo màn hình) + extras: phải bằng màn hình
const guiLen = [byId(plan.next, 'C4')!, ...plan.extras];
const mayChu = truoc.map((m) => guiLen.find((g) => g.id === m.id) ?? m);
ok(JSON.stringify(mayChu.map((m) => [m.id, m.thu_tu])) === JSON.stringify(plan.next.map((m) => [m.id, m.thu_tu])),
  'máy chủ và màn hình cùng thứ tự sau lần ghi');
ok(new Set(mayChu.filter((m) => m.id_bo === 'P').map((m) => m.thu_tu)).size === 4, 'không còn hai anh em trùng thu_tu');

// Trưởng chi chỉ ghi được C4 (gốc chi): anh em ngoài chi không ghi được → giữ nguyên cả nhóm
const chiCoC4 = planSiblingOrder(truoc, raw, new Set(['C4']), (id) => id === 'C4');
ok(thuTu(chiCoC4.next, 'C1', 'C2', 'C3', 'C4') === '1,2,3,4' && chiCoC4.extras.length === 0,
  'có anh chị em không ghi được: không xếp lại nhóm đó (màn hình khớp máy chủ)');
ok(byId(chiCoC4.next, 'C4')!.nam_sinh === '1945', 'ô vừa sửa vẫn được giữ');

// Không đụng tới ai có bố: không xếp gì
const p2 = planSiblingOrder(truoc, truoc.map((m) => (m.id === 'P' ? { ...m, nghe_nghiep: 'x' } : m)), new Set(['P']), () => true);
ok(p2.extras.length === 0 && thuTu(p2.next, 'Q1', 'Q2') === '1,2', 'sửa người không có bố trên cây: không xếp lại ai');

// Xóa một người con: anh chị em được đánh lại số liền nhau và gửi kèm
const nha3 = [
  person({ id: 'P', doi: 1 }),
  person({ id: 'C1', id_bo: 'P', thu_tu: 1, nam_sinh: '1940' }),
  person({ id: 'C2', id_bo: 'P', thu_tu: 2, nam_sinh: '1950' }),
  person({ id: 'C3', id_bo: 'P', thu_tu: 3, nam_sinh: '1960' }),
];
const xoaC1 = planSiblingOrder(nha3, nha3.filter((m) => m.id !== 'C1'), new Set(['C1']), () => true);
ok(thuTu(xoaC1.next, 'C2', 'C3') === '1,2' && xoaC1.extras.map((m) => m.id).join(',') === 'C2,C3', 'xóa anh cả: các em được đánh lại số và gửi kèm');

// Chuyển C3 sang bố Q: cả nhà cũ lẫn nhà mới được xếp lại
const chuyen = nha().map((m) => (m.id === 'C3' ? { ...m, id_bo: 'Q', nam_sinh: '1975' } : m));
const pc = planSiblingOrder(nha(), chuyen, new Set(['C3']), () => true);
ok(thuTu(pc.next, 'Q2', 'C3', 'Q1') === '1,2,3', 'chuyển sang bố khác: nhà mới xếp theo tuổi');
ok(pc.extras.map((m) => m.id).sort().join(',') === 'Q1,Q2', 'anh chị em ở nhà mới bị đổi thứ tự được gửi kèm');

console.log(`\n${pass} dat, ${fail} truot`);
if (fail > 0) process.exit(1);
