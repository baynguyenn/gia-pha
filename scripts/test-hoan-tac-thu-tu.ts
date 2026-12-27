// Test src/utils/hoanTac.ts (Hoàn tác chỉ đảo đúng phần một thao tác đã đổi) và
// planSiblingOrder trong src/utils/genealogyRules.ts (xếp lại thứ tự anh chị em
// có gửi kèm lên máy chủ). Hai ca gốc của đợt rà soát 12/2026:
//   1. Admin sửa A lúc 9:00; trưởng chi sửa B, thêm C; 9:30 Admin bấm Hoàn
//      tác → cả cây về ảnh chụp 9:00: B bị trả về cũ, C bị xóa.
//   2. Điền năm sinh cho một người: máy đó thấy thứ tự anh chị em mới, máy
//      chủ chỉ nhận dòng vừa sửa nên máy khác và bản in thấy thứ tự cũ.
// Và ca của 1/2027: người không rõ năm sinh bị đẩy xuống cuối nhóm mỗi khi
// một anh chị em được ghi, nên con trưởng không rõ năm sinh mất chỗ thứ 1.
import type { Member } from '../src/types/genealogy';
import { computeEldestSonIds, planSiblingOrder, reassignThuTuByAge, siblingOrderChanges } from '../src/utils/genealogyRules';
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
// Điền năm sinh 1945 cho C4 → C4 lớn hơn C2 (1950) nên hai người đổi chỗ cho
// nhau (số 2 và số 4); C1, C3 chưa rõ năm sinh đứng yên ở số 1 và số 3.
const sua = { ...byId(truoc, 'C4')!, nam_sinh: '1945' };
const raw = truoc.map((m) => (m.id === 'C4' ? sua : m));
const plan = planSiblingOrder(truoc, raw, new Set(['C4']), () => true);
ok(thuTu(plan.next, 'C1', 'C4', 'C3', 'C2') === '1,2,3,4', 'màn hình: người rõ năm sinh xếp theo tuổi, người chưa rõ năm sinh giữ đúng số đang có');
ok(plan.extras.map((m) => m.id).sort().join(',') === 'C2', 'anh chị em bị đổi thứ tự (C2) được gửi kèm; C1, C3 giữ số nên không gửi');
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

// ===================== Người không rõ năm sinh giữ chỗ =====================
// Ông G có 3 con trai: T (trưởng, không rõ năm sinh), A 1860, B 1870. T có con trai TT.
const nhaG = (): Member[] => [
  person({ id: 'G', doi: 1 }),
  person({ id: 'T', id_bo: 'G', thu_tu: 1 }),
  person({ id: 'A', id_bo: 'G', thu_tu: 2, nam_sinh: '1860' }),
  person({ id: 'B', id_bo: 'G', thu_tu: 3, nam_sinh: '1870' }),
  person({ id: 'TT', id_bo: 'T', doi: 3 }),
];
const g0 = nhaG();
// Sửa ngày giỗ của người em B: không ai đổi số, không gửi kèm ai.
const gRaw = g0.map((m) => (m.id === 'B' ? { ...m, ngay_gio_am: '12/3' } : m));
const gPlan = planSiblingOrder(g0, gRaw, new Set(['B']), () => true);
ok(thuTu(gPlan.next, 'T', 'A', 'B') === '1,2,3' && gPlan.extras.length === 0,
  'con trưởng không rõ năm sinh giữ thứ 1 khi sửa ngày giỗ một người em (không ai bị đổi số)');
const gDau = computeEldestSonIds(gPlan.next);
ok(gDau.eldestSonIds.has('T') && !gDau.eldestSonIds.has('A'), 'dấu con trưởng vẫn ở người anh cả, không chuyển sang người em');
ok(gDau.directGrandsonIds.has('TT'), 'đích tôn vẫn là con trai của người con trưởng');
ok(siblingOrderChanges(g0, gRaw, new Set(['B']), () => true).length === 0, 'màn So sánh: không có ai để báo xếp lại');
// Cả khi hai người em đang lệch tuổi (A 1870 đứng trước B 1860): hai em đổi
// chỗ cho nhau, anh cả vẫn thứ 1.
const gLech = nhaG().map((m) => (m.id === 'A' ? { ...m, nam_sinh: '1870' } : m.id === 'B' ? { ...m, nam_sinh: '1860' } : m));
const gLechRaw = gLech.map((m) => (m.id === 'B' ? { ...m, ghi_chu: 'x' } : m));
const gLechPlan = planSiblingOrder(gLech, gLechRaw, new Set(['B']), () => true);
ok(thuTu(gLechPlan.next, 'T', 'B', 'A') === '1,2,3', 'hai người em lệch tuổi đổi chỗ cho nhau, con trưởng không rõ năm sinh vẫn thứ 1');
ok(computeEldestSonIds(gLechPlan.next).eldestSonIds.has('T'), 'con trưởng vẫn là người anh cả sau khi các em được xếp lại');
ok(gLechPlan.extras.map((m) => m.id).join(',') === 'A', 'chỉ người em bị đổi số (A) được gửi kèm');
// Xếp cả cây (bản chạy thử lúc mở, nạp toàn bộ) cũng theo quy tắc đó.
ok(thuTu(reassignThuTuByAge(gLech), 'T', 'B', 'A') === '1,2,3', 'xếp cả cây: con trưởng không rõ năm sinh vẫn thứ 1');

// Phả ghi H2 là con thứ 2 nhưng không rõ năm sinh; H3 1870 đang đứng trước H4 1862.
const nhaH = (): Member[] => [
  person({ id: 'H', doi: 1, ho_ten: 'Ông H' }),
  person({ id: 'H1', id_bo: 'H', thu_tu: 1, nam_sinh: '1856' }),
  person({ id: 'H2', id_bo: 'H', thu_tu: 2 }),
  person({ id: 'H3', id_bo: 'H', thu_tu: 3, nam_sinh: '1870' }),
  person({ id: 'H4', id_bo: 'H', thu_tu: 4, nam_sinh: '1862' }),
];
const h0 = nhaH();
const hRaw = h0.map((m) => (m.id === 'H4' ? { ...m, ghi_chu: 'ghi thêm' } : m));
const hPlan = planSiblingOrder(h0, hRaw, new Set(['H4']), () => true);
ok(thuTu(hPlan.next, 'H1', 'H2', 'H4', 'H3') === '1,2,3,4', 'con thứ 2 không rõ năm sinh giữ chỗ; hai em rõ năm sinh xếp lại theo tuổi sau lưng');
ok(hPlan.extras.map((m) => m.id).join(',') === 'H3', 'người bị đổi số ngoài dòng vừa sửa (H3) được gửi kèm');
// Màn So sánh báo trước cả người gửi kèm lẫn dòng đang duyệt bị app đổi số.
const hBao = siblingOrderChanges(h0, hRaw, new Set(['H4']), () => true);
ok(JSON.stringify(hBao.map((c) => [c.id, c.current, c.from, c.to, c.namSinh])) === '[["H4",4,4,3,"1862"],["H3",3,3,4,"1870"]]' && hBao.every((c) => c.tenBo === 'Ông H'),
  'màn So sánh: báo đúng người, số đang có, số mới, năm sinh và tên bố');
ok(siblingOrderChanges(h0, hRaw, new Set(['H4']), (id) => id === 'H4').length === 0,
  'màn So sánh: nhóm có người không ghi được thì không báo (vì không xếp)');
// Trường hợp biên đã chốt 1/2027: người không rõ năm sinh nằm giữa hai người
// phải đổi chỗ thì vẫn giữ số của mình, hai người kia đổi chỗ qua hai bên.
const bien = [
  person({ id: 'K', doi: 1 }),
  person({ id: 'K1', id_bo: 'K', thu_tu: 1, nam_sinh: '1870' }),
  person({ id: 'K2', id_bo: 'K', thu_tu: 2 }),
  person({ id: 'K3', id_bo: 'K', thu_tu: 3, nam_sinh: '1860' }),
];
ok(thuTu(reassignThuTuByAge(bien), 'K3', 'K2', 'K1') === '1,2,3', 'trường hợp biên: người không rõ năm sinh giữ số 2, hai người hai bên đổi chỗ');
// Cùng năm sinh giữ thứ tự đang có; năm sinh ghi kèm ngày tháng vẫn đọc được.
const sinhDoi = [
  person({ id: 'S', doi: 1 }),
  person({ id: 'S1', id_bo: 'S', thu_tu: 1, nam_sinh: '1950' }),
  person({ id: 'S2', id_bo: 'S', thu_tu: 2, nam_sinh: '1/2/1950' }),
  person({ id: 'S3', id_bo: 'S', thu_tu: 3, nam_sinh: '1948' }),
];
ok(thuTu(reassignThuTuByAge(sinhDoi), 'S3', 'S1', 'S2') === '1,2,3', 'cùng năm sinh: giữ thứ tự đang có');

// Đặt thứ tự bằng tay cho người không rõ năm sinh. Mã 'Z2' lớn hơn mọi mã
// khác để chắc người vừa đặt số thắng nhờ quy tắc, không phải nhờ mã.
const nhaZ = (): Member[] => [
  person({ id: 'Z', doi: 1 }),
  person({ id: 'Y1', id_bo: 'Z', thu_tu: 1, nam_sinh: '1856' }),
  person({ id: 'Y2', id_bo: 'Z', thu_tu: 2, nam_sinh: '1862' }),
  person({ id: 'Y3', id_bo: 'Z', thu_tu: 3, nam_sinh: '1870' }),
  person({ id: 'Z2', id_bo: 'Z', thu_tu: 4 }),
];
const z0 = nhaZ();
// Phả ghi Z2 là con thứ 2: gõ số 2 vào ô Thứ tự.
const zRaw = z0.map((m) => (m.id === 'Z2' ? { ...m, thu_tu: 2 } : m));
const zPlan = planSiblingOrder(z0, zRaw, new Set(['Z2']), () => true);
ok(thuTu(zPlan.next, 'Y1', 'Z2', 'Y2', 'Y3') === '1,2,3,4', 'gõ số 2 cho người không rõ năm sinh: người đó nhận đúng số 2, các em lùi xuống');
ok(zPlan.extras.map((m) => m.id).sort().join(',') === 'Y2,Y3', 'các em bị lùi số được gửi kèm');
// Lần ghi kế tiếp (sửa ghi chú một người em) không ghi đè số vừa đặt.
const z1 = zPlan.next;
const zSau = planSiblingOrder(z1, z1.map((m) => (m.id === 'Y3' ? { ...m, ghi_chu: 'x' } : m)), new Set(['Y3']), () => true);
ok(thuTu(zSau.next, 'Y1', 'Z2', 'Y2', 'Y3') === '1,2,3,4' && zSau.extras.length === 0, 'lần ghi kế tiếp giữ nguyên số đã đặt bằng tay');
// Dời xuống: đang thứ 2, gõ số 3 → đứng sau người đang giữ số 3.
const zXuong = planSiblingOrder(z1, z1.map((m) => (m.id === 'Z2' ? { ...m, thu_tu: 3 } : m)), new Set(['Z2']), () => true);
ok(thuTu(zXuong.next, 'Y1', 'Y2', 'Z2', 'Y3') === '1,2,3,4', 'gõ số lớn hơn (dời xuống): nhận đúng số 3');
// Nút mũi tên (đổi chỗ hai người, đánh lại 1..n): dời người không rõ năm sinh lên đầu.
const zMuiTen = z1.map((m) => (m.id === 'Z2' ? { ...m, thu_tu: 1 } : m.id === 'Y1' ? { ...m, thu_tu: 2 } : m));
const zLen = planSiblingOrder(z1, zMuiTen, new Set(['Y1', 'Z2', 'Y2', 'Y3']), () => true);
ok(thuTu(zLen.next, 'Z2', 'Y1', 'Y2', 'Y3') === '1,2,3,4', 'nút mũi tên dời người không rõ năm sinh: giữ đúng chỗ vừa dời');
// Hai người rõ năm sinh thì năm sinh quyết định: đổi chỗ bằng tay bị xếp lại.
const zDoi = z1.map((m) => (m.id === 'Y2' ? { ...m, thu_tu: 4 } : m.id === 'Y3' ? { ...m, thu_tu: 3 } : m));
const zDoiPlan = planSiblingOrder(z1, zDoi, new Set(['Y2', 'Y3']), () => true);
ok(thuTu(zDoiPlan.next, 'Y1', 'Z2', 'Y2', 'Y3') === '1,2,3,4', 'hai người rõ năm sinh: đổi chỗ bằng tay vẫn xếp lại theo năm sinh');
ok(siblingOrderChanges(z1, zDoi, new Set(['Y2', 'Y3']), () => true).map((c) => `${c.id}:${c.current}:${c.from}>${c.to}`).join(',') === 'Y2:3:4>3,Y3:4:3>4',
  'màn So sánh báo trước: số sắp ghi (khác số đang có) sẽ bị app xếp lại theo năm sinh');
// Điền năm sinh cho người không rõ năm sinh: từ đó người ấy xếp theo tuổi.
const zDien = planSiblingOrder(z1, z1.map((m) => (m.id === 'Z2' ? { ...m, nam_sinh: '1880' } : m)), new Set(['Z2']), () => true);
ok(thuTu(zDien.next, 'Y1', 'Y2', 'Y3', 'Z2') === '1,2,3,4', 'điền năm sinh cho người đó: từ nay xếp theo tuổi như mọi người');
// Xóa người đứng trước: người không rõ năm sinh giữ thứ tự tương đối, số liền nhau.
const zXoa = planSiblingOrder(z1, z1.filter((m) => m.id !== 'Y1'), new Set(['Y1']), () => true);
ok(thuTu(zXoa.next, 'Z2', 'Y2', 'Y3') === '1,2,3', 'xóa anh cả: các em dồn số, giữ nguyên thứ tự với nhau');
// Thêm con mới không rõ năm sinh (số = lớn nhất + 1): đứng cuối, không ai đổi số.
const zThem = planSiblingOrder(z1, [...z1, person({ id: 'Y5', id_bo: 'Z', thu_tu: 5 })], new Set(['Y5']), () => true);
ok(thuTu(zThem.next, 'Y1', 'Z2', 'Y2', 'Y3', 'Y5') === '1,2,3,4,5' && zThem.extras.length === 0, 'thêm con không rõ năm sinh: đứng cuối, không ai bị đổi số');
// Thêm con mới rõ năm sinh 1858: chen vào giữa những người rõ năm sinh, Z2 vẫn thứ 2.
const zThemNam = planSiblingOrder(z1, [...z1, person({ id: 'Y6', id_bo: 'Z', thu_tu: 5, nam_sinh: '1858' })], new Set(['Y6']), () => true);
ok(thuTu(zThemNam.next, 'Y1', 'Z2', 'Y6', 'Y2', 'Y3') === '1,2,3,4,5', 'thêm con rõ năm sinh: xếp theo tuổi vào các chỗ còn lại, người không rõ năm sinh vẫn thứ 2');
const zThemBao = siblingOrderChanges(z1, [...z1, person({ id: 'Y6', id_bo: 'Z', thu_tu: 5, nam_sinh: '1858' })], new Set(['Y6']), () => true);
ok(zThemBao.map((c) => `${c.id}:${c.current}:${c.from}>${c.to}`).join(',') === 'Y6:null:5>3,Y2:3:3>4,Y3:4:4>5',
  'màn So sánh: người mới thêm (chưa có số trên cây) và các em bị lùi số đều được báo');

// Nhóm chỉ có 1 người rõ năm sinh: không đụng tới, kể cả số đang trùng.
const motNam = [
  person({ id: 'M', doi: 1 }),
  person({ id: 'M1', id_bo: 'M', thu_tu: 1 }),
  person({ id: 'M2', id_bo: 'M', thu_tu: 1 }),
  person({ id: 'M3', id_bo: 'M', thu_tu: 5, nam_sinh: '1900' }),
];
const motNamPlan = planSiblingOrder(motNam, motNam.map((m) => (m.id === 'M3' ? { ...m, ghi_chu: 'x' } : m)), new Set(['M3']), () => true);
ok(thuTu(motNamPlan.next, 'M1', 'M2', 'M3') === '1,1,5' && motNamPlan.extras.length === 0, 'nhóm chỉ có 1 năm sinh: giữ nguyên mọi số như phả');

console.log(`\n${pass} dat, ${fail} truot`);
if (fail > 0) process.exit(1);
