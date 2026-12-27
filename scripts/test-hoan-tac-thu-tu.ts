// Test src/utils/hoanTac.ts (Hoàn tác chỉ đảo đúng phần một thao tác đã đổi) và
// planSiblingOrder trong src/utils/genealogyRules.ts (xếp lại thứ tự anh chị em
// có gửi kèm lên máy chủ). Hai ca gốc của đợt rà soát 12/2026:
//   1. Admin sửa A lúc 9:00; trưởng chi sửa B, thêm C; 9:30 Admin bấm Hoàn
//      tác → cả cây về ảnh chụp 9:00: B bị trả về cũ, C bị xóa.
//   2. Điền năm sinh cho một người: máy đó thấy thứ tự anh chị em mới, máy
//      chủ chỉ nhận dòng vừa sửa nên máy khác và bản in thấy thứ tự cũ.
// Và ca của 1/2027: người không rõ năm sinh bị đẩy xuống cuối nhóm mỗi khi
// một anh chị em được ghi, nên con trưởng không rõ năm sinh mất chỗ thứ 1.
// Quy tắc chốt: nhà còn người chưa rõ năm sinh giữ nguyên thứ tự phả, chỉ nhà
// đủ năm sinh mới xếp theo tuổi.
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
// Bố P có 4 con; C4 chưa ghi năm sinh nên đang đứng cuối.
const nha = (): Member[] => [
  person({ id: 'P', doi: 1 }),
  person({ id: 'C1', id_bo: 'P', thu_tu: 1, nam_sinh: '1940' }),
  person({ id: 'C2', id_bo: 'P', thu_tu: 2, nam_sinh: '1950' }),
  person({ id: 'C3', id_bo: 'P', thu_tu: 3, nam_sinh: '1960' }),
  person({ id: 'C4', id_bo: 'P', thu_tu: 4 }),
  // Nhà khác, đủ năm sinh, đang lệch thứ tự tuổi từ trước (không liên quan lần ghi này)
  person({ id: 'Q', doi: 1 }),
  person({ id: 'Q1', id_bo: 'Q', thu_tu: 1, nam_sinh: '1980' }),
  person({ id: 'Q2', id_bo: 'Q', thu_tu: 2, nam_sinh: '1970' }),
];
const truoc = nha();
// Điền năm sinh 1945 cho C4 → cả nhà đủ năm sinh → xếp theo tuổi: C4 lên thứ 2.
const sua = { ...byId(truoc, 'C4')!, nam_sinh: '1945' };
const raw = truoc.map((m) => (m.id === 'C4' ? sua : m));
const plan = planSiblingOrder(truoc, raw, new Set(['C4']), () => true);
ok(thuTu(plan.next, 'C1', 'C4', 'C2', 'C3') === '1,2,3,4', 'màn hình: nhà vừa đủ năm sinh được xếp theo tuổi');
ok(plan.extras.map((m) => m.id).sort().join(',') === 'C2,C3', 'anh chị em bị đổi thứ tự (C2, C3) được gửi kèm; C1 giữ số 1 nên không gửi');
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

// Xóa một người con ở nhà đủ năm sinh: anh chị em được đánh lại số liền nhau và gửi kèm
const nha3 = [
  person({ id: 'P', doi: 1 }),
  person({ id: 'C1', id_bo: 'P', thu_tu: 1, nam_sinh: '1940' }),
  person({ id: 'C2', id_bo: 'P', thu_tu: 2, nam_sinh: '1950' }),
  person({ id: 'C3', id_bo: 'P', thu_tu: 3, nam_sinh: '1960' }),
];
const xoaC1 = planSiblingOrder(nha3, nha3.filter((m) => m.id !== 'C1'), new Set(['C1']), () => true);
ok(thuTu(xoaC1.next, 'C2', 'C3') === '1,2' && xoaC1.extras.map((m) => m.id).join(',') === 'C2,C3', 'xóa anh cả: các em được đánh lại số và gửi kèm');

// Chuyển C3 sang bố Q: nhà mới (đủ năm sinh) xếp theo tuổi; nhà cũ còn C4 chưa rõ năm sinh nên để yên
const chuyen = nha().map((m) => (m.id === 'C3' ? { ...m, id_bo: 'Q', nam_sinh: '1975' } : m));
const pc = planSiblingOrder(nha(), chuyen, new Set(['C3']), () => true);
ok(thuTu(pc.next, 'Q2', 'C3', 'Q1') === '1,2,3', 'chuyển sang bố khác: nhà mới xếp theo tuổi');
ok(pc.extras.map((m) => m.id).sort().join(',') === 'Q1,Q2', 'anh chị em ở nhà mới bị đổi thứ tự được gửi kèm');
ok(thuTu(pc.next, 'C1', 'C2', 'C4') === '1,2,4', 'nhà cũ còn người chưa rõ năm sinh: giữ y số, không dồn số');

// Hai người rõ năm sinh ở nhà ĐỦ năm sinh: đổi chỗ bằng tay vẫn xếp lại theo
// năm sinh, và màn So sánh báo trước điều đó.
const doiTay = nha3.map((m) => (m.id === 'C2' ? { ...m, thu_tu: 3 } : m.id === 'C3' ? { ...m, thu_tu: 2 } : m));
ok(thuTu(planSiblingOrder(nha3, doiTay, new Set(['C2', 'C3']), () => true).next, 'C1', 'C2', 'C3') === '1,2,3',
  'nhà đủ năm sinh: đổi chỗ bằng tay hai người vẫn xếp lại theo năm sinh');
const doiTayBao = siblingOrderChanges(nha3, doiTay, new Set(['C2', 'C3']), () => true);
ok(doiTayBao.map((c) => `${c.id}:${c.current}:${c.from}>${c.to}:${c.namSinh}`).join(',') === 'C2:2:3>2:1950,C3:3:2>3:1960' && doiTayBao.every((c) => c.tenBo === 'P'),
  'màn So sánh báo trước: đúng người, số đang có, số sắp ghi, số app sẽ ghi, năm sinh và tên bố');
// Thêm con mới rõ năm sinh vào nhà đủ năm sinh (số = lớn nhất + 1): chen đúng chỗ theo tuổi.
const themRaw = [...nha3, person({ id: 'C5', id_bo: 'P', thu_tu: 4, nam_sinh: '1945' })];
const them = planSiblingOrder(nha3, themRaw, new Set(['C5']), () => true);
ok(thuTu(them.next, 'C1', 'C5', 'C2', 'C3') === '1,2,3,4', 'thêm con rõ năm sinh vào nhà đủ năm sinh: xếp theo tuổi');
ok(siblingOrderChanges(nha3, themRaw, new Set(['C5']), () => true).map((c) => `${c.id}:${c.current}:${c.from}>${c.to}`).join(',') === 'C5:null:4>2,C2:2:2>3,C3:3:3>4',
  'màn So sánh: người mới thêm (chưa có số trên cây) và các em bị lùi số đều được báo');
ok(siblingOrderChanges(nha3, themRaw, new Set(['C5']), (id) => id === 'C5').length === 0,
  'màn So sánh: nhóm có người không ghi được thì không báo (vì không xếp)');
// Cùng năm sinh giữ thứ tự đang có; năm sinh ghi kèm ngày tháng vẫn đọc được.
const sinhDoi = [
  person({ id: 'S', doi: 1 }),
  person({ id: 'S1', id_bo: 'S', thu_tu: 1, nam_sinh: '1950' }),
  person({ id: 'S2', id_bo: 'S', thu_tu: 2, nam_sinh: '1/2/1950' }),
  person({ id: 'S3', id_bo: 'S', thu_tu: 3, nam_sinh: '1948' }),
];
ok(thuTu(reassignThuTuByAge(sinhDoi), 'S3', 'S1', 'S2') === '1,2,3', 'cùng năm sinh: giữ thứ tự đang có');

// ===================== Nhà còn người chưa rõ năm sinh: giữ thứ tự phả =====================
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
// Hai người em rõ năm sinh mà phả ghi trái tuổi (A 1870 trước B 1860): vẫn giữ
// như phả, vì nhà còn người chưa rõ năm sinh.
const gLech = nhaG().map((m) => (m.id === 'A' ? { ...m, nam_sinh: '1870' } : m.id === 'B' ? { ...m, nam_sinh: '1860' } : m));
const gLechRaw = gLech.map((m) => (m.id === 'B' ? { ...m, ghi_chu: 'x' } : m));
const gLechPlan = planSiblingOrder(gLech, gLechRaw, new Set(['B']), () => true);
ok(thuTu(gLechPlan.next, 'T', 'A', 'B') === '1,2,3' && gLechPlan.extras.length === 0,
  'nhà còn người chưa rõ năm sinh: hai em phả ghi trái tuổi vẫn giữ như phả');
ok(computeEldestSonIds(gLechPlan.next).eldestSonIds.has('T'), 'con trưởng vẫn là người anh cả');
ok(reassignThuTuByAge(gLech) === gLech, 'xếp cả cây (bản chạy thử lúc mở, nạp toàn bộ): nhà đó cũng không bị đụng tới');

// Ca cụ thể đã hỏi 1/2027: 9 người con, 8 người rõ năm sinh, phả ghi X là con
// thứ 2 nhưng không rõ năm sinh. Ghi một ô bất kỳ của một người em (bỏ tích mọi
// ô Thứ tự) KHÔNG làm ai đổi số.
const namChin = [1850, 0, 1856, 1859, 1862, 1865, 1868, 1871, 1874]; // 0 = không rõ
const chinCon = (): Member[] => [
  person({ id: 'N', doi: 1, ho_ten: 'Ông N' }),
  ...namChin.map((y, i) => person({ id: y ? `N${i + 1}` : 'X', id_bo: 'N', thu_tu: i + 1, nam_sinh: y ? String(y) : '' })),
];
const theoPha = '1.N1 2.X 3.N3 4.N4 5.N5 6.N6 7.N7 8.N8 9.N9';
const xem = (rows: Member[], bo: string) => rows.filter((m) => m.id_bo === bo).sort((a, b) => a.thu_tu - b.thu_tu || a.id.localeCompare(b.id)).map((m) => `${m.thu_tu}.${m.id}`).join(' ');
const n0 = chinCon();
const nGhiChu = planSiblingOrder(n0, n0.map((m) => (m.id === 'N7' ? { ...m, ghi_chu: 'ghi thêm' } : m)), new Set(['N7']), () => true);
ok(xem(nGhiChu.next, 'N') === theoPha && nGhiChu.extras.length === 0, '9 người con, con thứ 2 không rõ năm sinh: ghi một ô của người em không làm ai đổi số');
// Cả 9 người là người mới trong tệp, Thứ tự theo phả: ghi đúng như tệp.
const nMoi = planSiblingOrder([n0[0]], n0, new Set(n0.slice(1).map((m) => m.id)), () => true);
ok(xem(nMoi.next, 'N') === theoPha && nMoi.extras.length === 0, 'cả nhà là người mới trong tệp: ghi đúng thứ tự trong tệp');
// Điền một năm sinh trái thứ tự phả cho N4 (1863, sau N5 1862): vẫn giữ như phả.
const nLech = planSiblingOrder(n0, n0.map((m) => (m.id === 'N4' ? { ...m, nam_sinh: '1863' } : m)), new Set(['N4']), () => true);
ok(xem(nLech.next, 'N') === theoPha, 'sửa năm sinh một người em thành trái thứ tự phả: nhà còn người chưa rõ năm sinh nên vẫn giữ như phả');
// Cây đã bị quy tắc cũ đẩy X xuống thứ 9 (8 người kia dồn 1..8).
const nXao = [n0[0], ...n0.slice(1).filter((m) => m.id !== 'X').map((m, i) => ({ ...m, thu_tu: i + 1 })), { ...byId(n0, 'X')!, thu_tu: 9 }];
// Bỏ tích ô Thứ tự của X: app không tự đoán, giữ số đang có.
const nBoTich = planSiblingOrder(nXao, nXao.map((m) => (m.id === 'N7' ? { ...m, ghi_chu: 'ghi thêm' } : m)), new Set(['N7']), () => true);
ok(byId(nBoTich.next, 'X')!.thu_tu === 9 && nBoTich.extras.length === 0, 'cây đã bị xáo, không ghi ô Thứ tự: app không tự đoán, giữ số đang có');
// Chỉ tích ô Thứ tự = 2 của X: X nhận đúng số 2, bảy người đứng sau lùi một số.
const nDatRaw = nXao.map((m) => (m.id === 'X' ? { ...m, thu_tu: 2 } : m));
const nDat = planSiblingOrder(nXao, nDatRaw, new Set(['X']), () => true);
ok(xem(nDat.next, 'N') === theoPha, 'cây đã bị xáo, ghi Thứ tự 2 cho người đó: về đúng thứ tự phả');
ok(nDat.extras.map((m) => m.id).join(',') === 'N3,N4,N5,N6,N7,N8,N9', 'bảy người đứng sau lùi một số và được gửi kèm');
ok(siblingOrderChanges(nXao, nDatRaw, new Set(['X']), () => true).map((c) => `${c.id}:${c.from}>${c.to}`).join(',') === 'N3:2>3,N4:3>4,N5:4>5,N6:5>6,N7:6>7,N8:7>8,N9:8>9',
  'màn So sánh báo trước bảy người bị lùi số');
// Tích mọi ô Thứ tự của cả nhà theo tệp: ghi đúng như tệp, không gửi kèm ai.
const nCaNha = planSiblingOrder(nXao, n0, new Set(n0.slice(1).map((m) => m.id)), () => true);
ok(xem(nCaNha.next, 'N') === theoPha && nCaNha.extras.length === 0, 'cây đã bị xáo, ghi Thứ tự của cả nhà theo tệp: đúng như tệp');
// Trưởng chi không ghi được các anh em phải lùi số: giữ y số đã gõ, không ai bị đụng.
const nChan = planSiblingOrder(nXao, nDatRaw, new Set(['X']), (id) => id === 'X');
ok(byId(nChan.next, 'X')!.thu_tu === 2 && byId(nChan.next, 'N3')!.thu_tu === 2 && nChan.extras.length === 0,
  'người phải lùi số nằm ngoài quyền ghi: không lùi ai, giữ số đã gõ');

// Đặt thứ tự bằng tay ở nhà còn người chưa rõ năm sinh. Mã 'Z2' lớn hơn mọi mã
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
const zPlan = planSiblingOrder(z0, z0.map((m) => (m.id === 'Z2' ? { ...m, thu_tu: 2 } : m)), new Set(['Z2']), () => true);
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
ok(thuTu(zLen.next, 'Z2', 'Y1', 'Y2', 'Y3') === '1,2,3,4' && zLen.extras.length === 0, 'nút mũi tên: giữ đúng chỗ vừa dời');
// Ở nhà này, đổi chỗ bằng tay hai người RÕ năm sinh cũng được giữ (phả thắng năm sinh).
const zDoi = z1.map((m) => (m.id === 'Y2' ? { ...m, thu_tu: 4 } : m.id === 'Y3' ? { ...m, thu_tu: 3 } : m));
const zDoiPlan = planSiblingOrder(z1, zDoi, new Set(['Y2', 'Y3']), () => true);
ok(thuTu(zDoiPlan.next, 'Y1', 'Z2', 'Y3', 'Y2') === '1,2,3,4' && siblingOrderChanges(z1, zDoi, new Set(['Y2', 'Y3']), () => true).length === 0,
  'nhà còn người chưa rõ năm sinh: thứ tự đặt bằng tay cho hai người rõ năm sinh cũng được giữ');
// Điền năm sinh cho người cuối cùng còn thiếu: cả nhà đủ năm sinh, từ đó xếp theo tuổi.
const zDien = planSiblingOrder(z1, z1.map((m) => (m.id === 'Z2' ? { ...m, nam_sinh: '1880' } : m)), new Set(['Z2']), () => true);
ok(thuTu(zDien.next, 'Y1', 'Y2', 'Y3', 'Z2') === '1,2,3,4', 'điền năm sinh cho người cuối cùng còn thiếu: cả nhà xếp theo tuổi');
// Xóa anh cả: các em giữ y số (phả có thể đếm cả người không ghi tên), không dồn số.
const zXoa = planSiblingOrder(z1, z1.filter((m) => m.id !== 'Y1'), new Set(['Y1']), () => true);
ok(thuTu(zXoa.next, 'Z2', 'Y2', 'Y3') === '2,3,4' && zXoa.extras.length === 0, 'xóa một người ở nhà còn người chưa rõ năm sinh: các em giữ y số');
// Thêm con mới (số = lớn nhất + 1), rõ hay không rõ năm sinh: đứng cuối, không ai đổi số.
const zThem = planSiblingOrder(z1, [...z1, person({ id: 'Y5', id_bo: 'Z', thu_tu: 5 })], new Set(['Y5']), () => true);
ok(thuTu(zThem.next, 'Y1', 'Z2', 'Y2', 'Y3', 'Y5') === '1,2,3,4,5' && zThem.extras.length === 0, 'thêm con không rõ năm sinh: đứng cuối, không ai bị đổi số');
const zThemNam = planSiblingOrder(z1, [...z1, person({ id: 'Y6', id_bo: 'Z', thu_tu: 5, nam_sinh: '1858' })], new Set(['Y6']), () => true);
ok(thuTu(zThemNam.next, 'Y1', 'Z2', 'Y2', 'Y3', 'Y6') === '1,2,3,4,5' && zThemNam.extras.length === 0,
  'thêm con rõ năm sinh vào nhà còn người chưa rõ năm sinh: đứng ở số đã ghi, app không tự chen');
// Thêm con mới và ghi luôn Thứ tự 3: người đó nhận số 3, hai người đứng sau lùi.
const zThemSo = planSiblingOrder(z1, [...z1, person({ id: 'Y7', id_bo: 'Z', thu_tu: 3, nam_sinh: '1858' })], new Set(['Y7']), () => true);
ok(thuTu(zThemSo.next, 'Y1', 'Z2', 'Y7', 'Y2', 'Y3') === '1,2,3,4,5', 'thêm con kèm Thứ tự 3: nhận đúng số 3, người đứng sau lùi');

// Không chèn khi làm thế sẽ bịa ra thứ tự hoặc không cho đúng số đã gõ: giữ y số đã gõ.
const chuaXep = [
  person({ id: 'M', doi: 1 }),
  person({ id: 'M1', id_bo: 'M', thu_tu: 1 }),
  person({ id: 'M2', id_bo: 'M', thu_tu: 1 }),
  person({ id: 'M3', id_bo: 'M', thu_tu: 5, nam_sinh: '1900' }),
  person({ id: 'M4', id_bo: 'M', thu_tu: 6, nam_sinh: '1890' }),
];
const chuaXepGhi = planSiblingOrder(chuaXep, chuaXep.map((m) => (m.id === 'M3' ? { ...m, ghi_chu: 'x' } : m)), new Set(['M3']), () => true);
ok(thuTu(chuaXepGhi.next, 'M1', 'M2', 'M3', 'M4') === '1,1,5,6' && chuaXepGhi.extras.length === 0, 'nhà có số trùng, số cách quãng: ghi một ô khác thì giữ nguyên mọi số');
const chuaXepDat = planSiblingOrder(chuaXep, chuaXep.map((m) => (m.id === 'M3' ? { ...m, thu_tu: 1 } : m)), new Set(['M3']), () => true);
ok(thuTu(chuaXepDat.next, 'M1', 'M2', 'M3', 'M4') === '1,1,1,6' && chuaXepDat.extras.length === 0, 'anh chị em còn trùng số với nhau: không chèn (không bịa thứ tự giữa họ)');
const cachQuang = [
  person({ id: 'V', doi: 1 }),
  person({ id: 'V1', id_bo: 'V', thu_tu: 2 }),
  person({ id: 'V2', id_bo: 'V', thu_tu: 3, nam_sinh: '1900' }),
  person({ id: 'V3', id_bo: 'V', thu_tu: 4, nam_sinh: '1905' }),
];
const cachQuangDat = planSiblingOrder(cachQuang, [...cachQuang, person({ id: 'V4', id_bo: 'V', thu_tu: 3 })], new Set(['V4']), () => true);
ok(thuTu(cachQuangDat.next, 'V1', 'V2', 'V3', 'V4') === '2,3,4,3' && cachQuangDat.extras.length === 0, 'số cách quãng nên đánh lại sẽ không cho đúng số đã gõ: giữ y số đã gõ');

console.log(`\n${pass} dat, ${fail} truot`);
if (fail > 0) process.exit(1);
