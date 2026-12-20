// Kiểm bố cục cây (treeLayout): người đời > 1 thiếu / sai mã bố, vợ thiếu /
// sai mã chồng KHÔNG được biến mất — phải nằm trong khu "Chưa nối vào cây"
// cùng vợ và con cháu; cây bình thường giữ nguyên toạ độ như trước.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { buildOrgTreeLayout, diffMemberSets, type OrgTreeLayoutResult } from '../src/utils/treeLayout.ts';
import {
  cardsMatchSpec,
  computeCollapsedIds,
  defaultViewState,
  isCollapsedBySpec,
  presetSpec,
  revealMember,
  type TreeViewSpec,
  type TreeViewState,
} from '../src/utils/treeView.ts';
import { parseMembersCsv } from '../src/utils/csv.ts';
import type { Member } from '../src/types/genealogy.ts';

let pass = 0;
const ok = (c: boolean, m: string) => {
  if (!c) throw new Error(`TRƯỢT: ${m}`);
  pass++;
};

// Tùy chọn "đến Đời N" (vd 4 đời đầu) và trạng thái chỉ có luật chung.
const toDoi = (n: number): TreeViewSpec => ({
  mode: 'range',
  fromDoi: null,
  toDoi: n,
  branchDoi: null,
  openBranchIds: null,
});
const st = (spec: TreeViewSpec, overrides: [string, boolean][] = []): TreeViewState => ({
  spec,
  overrides: new Map(overrides),
});

const mk = (
  id: string,
  doi: number,
  vai_tro: Member['vai_tro'] = 'xuat_dinh',
  id_bo = '',
  id_chong = '',
  thu_tu = 1,
): Member =>
  ({
    id,
    ho_ten: `NGƯỜI ${id}`,
    vai_tro,
    gioi_tinh: vai_tro === 'xuat_dinh' ? 'Nam' : 'Nu',
    doi,
    id_bo,
    id_chong,
    id_me: '',
    thu_tu,
    trang_thai: 'con_song',
    nam_sinh: '',
    ngay_mat: '',
    ngay_gio_am: '',
    ghi_chu: '',
  }) as unknown as Member;

/** Chữ ký bố cục: đổi bất kỳ toạ độ / dây nối nào là đổi chữ ký. */
const signature = (l: OrgTreeLayoutResult): number => {
  let h = 0;
  const add = (s: string) => {
    for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0;
  };
  for (const c of l.cards)
    add(`${c.member.id}:${c.x}:${c.y}:${c.width}:${c.height}:${c.isCollapsed}:${c.descendantCount}|`);
  for (const c of l.connectors) add(`${c.id}:${c.x1}:${c.y1}:${c.x2}:${c.y2}|`);
  return h;
};
const overlaps = (
  a: { x: number; y: number; width: number; height: number },
  b: { x: number; y: number; width: number; height: number },
) => a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;
const noCardOverlap = (l: OrgTreeLayoutResult) => {
  for (let i = 0; i < l.cards.length; i++)
    for (let j = i + 1; j < l.cards.length; j++)
      if (overlaps(l.cards[i], l.cards[j])) return false;
  return true;
};

// --- 1. Cây bình thường (họ Mẫu 44 người) giữ nguyên như trước khi sửa -------
// Số liệu ghi từ bản trước khi thêm khu "Chưa nối vào cây".
// Bộ chạy test đóng gói file này ra thư mục tạm rồi chạy với cwd = gốc repo.
const sample = parseMembersCsv(readFileSync(join(process.cwd(), 'data/gia-pha-mau.csv'), 'utf8'));
{
  const all = buildOrgTreeLayout(sample, new Set());
  ok(sample.length === 44, `dữ liệu mẫu 44 người (đang ${sample.length})`);
  ok(all.unlinkedMembers.length === 0 && all.unlinkedArea === null, 'mẫu: không ai chưa nối, không có khu chưa nối');
  ok(all.cards.length === 30 && all.connectors.length === 51, 'mẫu mở hết: 30 ô, 51 dây');
  ok(all.cardById.size === 44, 'mẫu mở hết: đủ 44 người tra được ô');
  ok(all.bounds.width === 1600 && all.bounds.height === 1918, 'mẫu mở hết: khung 1600×1918');
  ok(signature(all) === 1653847245, `mẫu mở hết: toạ độ không đổi (${signature(all)})`);

  // Cùng tập thu gọn như bản cũ (chỉ suất đinh từ đời 4) thì toạ độ y hệt bản cũ.
  const oldDefault = new Set(sample.filter((m) => m.vai_tro === 'xuat_dinh' && m.doi >= 4).map((m) => m.id));
  const defOld = buildOrgTreeLayout(sample, oldDefault);
  ok(defOld.cards.length === 10 && defOld.connectors.length === 17, 'mẫu, tập thu gọn cũ: 10 ô, 17 dây');
  ok(defOld.bounds.width === 1020 && defOld.bounds.height === 1093, 'mẫu, tập thu gọn cũ: khung 1020×1093');
  ok(signature(defOld) === 2550686405, `mẫu, tập thu gọn cũ: toạ độ không đổi (${signature(defOld)})`);
  // Bản cũ để lọt D5_004 (Đời 5, con nối theo mẹ D4_002) vào chế độ "Đời 1–4";
  // nay con gái có con cũng thu từ đời 4 nên không còn ô nào quá đời 4.
  const def = buildOrgTreeLayout(sample, computeCollapsedIds(sample, st(toDoi(4)), 1));
  ok(def.cards.length === 9 && Math.max(...def.cards.map((c) => c.member.doi)) === 4, 'mẫu Đời 1–4: 9 ô, không ô nào quá đời 4');
  ok(def.cardById.get('D4_002')!.isCollapsed && !def.cardById.has('D5_004'), 'mẫu Đời 1–4: con gái đời 4 có con được thu gọn');
  ok(cardsMatchSpec(def.cards, toDoi(4), 1), 'mẫu Đời 1–4: nhận đúng chế độ');

  const branch = buildOrgTreeLayout(sample, new Set(), 'D2_001');
  ok(branch.cards.length === 26 && branch.connectors.length === 44, 'mẫu xem riêng nhánh D2_001: 26 ô, 44 dây');
  ok(signature(branch) === 1541050981, `mẫu xem riêng nhánh: toạ độ không đổi (${signature(branch)})`);
}

// --- 2. Mã bố trỏ tới người không tồn tại ---------------------------------
const base: Member[] = [
  mk('T', 1),
  mk('TV', 1, 'vo_dau', '', 'T'),
  mk('A', 2, 'xuat_dinh', 'T'),
  mk('B', 2, 'con_gai', 'T', '', 2),
];
{
  const members = [...base, mk('X', 2, 'xuat_dinh', 'KHONG_CO')];
  const l = buildOrgTreeLayout(members, new Set());
  ok(l.cardById.has('X'), 'mã bố sai: X vẫn có ô trên cây');
  ok(l.unlinkedMembers.map((m) => m.id).join() === 'X', 'mã bố sai: X nằm trong danh sách chưa nối');
  ok(l.unlinkedArea !== null && l.unlinkedArea.treeCount === 1 && l.unlinkedArea.peopleCount === 1, 'mã bố sai: khu chưa nối có 1 cây, 1 người');
  ok(l.cards[0].member.id === 'T', 'ô đầu tiên vẫn là Cụ Tổ (để căn khung nhìn)');
  ok(noCardOverlap(l), 'mã bố sai: không ô nào đè nhau');
  const x = l.cardById.get('X')!;
  const mainBottom = Math.max(...['T', 'A', 'B'].map((id) => l.cardById.get(id)!.y + l.cardById.get(id)!.height));
  ok(x.y > mainBottom, 'mã bố sai: ô X nằm dưới cây chính');
  ok(overlaps(x, l.unlinkedArea!) && x.y >= l.unlinkedArea!.y && x.x >= l.unlinkedArea!.x, 'mã bố sai: ô X nằm trong khung khu chưa nối');
  ok(!x.isFounder, 'người chưa nối không vẽ kiểu Cụ Tổ');
}

// --- 3. Đời 3 để trống mã bố, có vợ và con cháu ----------------------------
{
  const members = [
    ...base,
    mk('X', 3, 'xuat_dinh', ''),
    mk('XV', 3, 'vo_dau', '', 'X'),
    mk('X1', 4, 'xuat_dinh', 'X', '', 1),
    mk('X1V', 4, 'vo_dau', '', 'X1'),
    mk('X2', 4, 'con_gai', 'X', '', 2),
    mk('X11', 5, 'xuat_dinh', 'X1'),
  ];
  const l = buildOrgTreeLayout(members, new Set());
  for (const id of ['X', 'XV', 'X1', 'X1V', 'X2', 'X11'])
    ok(l.cardById.has(id), `đời 3 trống mã bố: ${id} tra được ô`);
  ok(l.cardById.get('XV') === l.cardById.get('X'), 'vợ của người chưa nối nằm trong ô chồng');
  ok(l.cardById.get('X')!.wives.map((w) => w.id).join() === 'XV', 'ô X có dòng vợ XV');
  ok(l.cardById.get('X')!.childrenCount === 2 && l.cardById.get('X')!.descendantCount === 4, 'ô X đếm đủ 2 con, 4 con cháu (kể cả dâu)');
  ok(l.unlinkedArea!.treeCount === 1 && l.unlinkedArea!.peopleCount === 6, `khu chưa nối đếm đủ 6 người (${l.unlinkedArea!.peopleCount})`);
  ok(l.unlinkedMembers.map((m) => m.id).join() === 'X', 'chỉ X cần nối lại (vợ con đi theo X)');
  ok(l.connectors.some((c) => c.id === 'cdrop-X-X1') && l.connectors.some((c) => c.id === 'cdrop-X1-X11'), 'có dây nối X → X1 → X11');
  ok(l.cardById.get('X1')!.y > l.cardById.get('X')!.y && l.cardById.get('X11')!.y > l.cardById.get('X1')!.y, 'con cháu xếp dưới cha');
  ok(noCardOverlap(l), 'đời 3 trống mã bố: không ô nào đè nhau');
  const area = l.unlinkedArea!;
  for (const id of ['X', 'X1', 'X2', 'X11']) {
    const c = l.cardById.get(id)!;
    ok(c.x >= area.x && c.x + c.width <= area.x + area.width && c.y >= area.y && c.y + c.height <= area.y + area.height, `ô ${id} nằm trọn trong khung khu chưa nối`);
  }
  ok(area.x >= 0 && area.y >= 0 && area.x + area.width <= l.bounds.width && area.y + area.height <= l.bounds.height, 'khung khu chưa nối nằm trong vùng vẽ');

  // Tùy chọn Đời 1–4: X1 (đời 4) thu lại nhưng vẫn hiện ô + số con cháu.
  const def = buildOrgTreeLayout(members, computeCollapsedIds(members, st(toDoi(4)), 1));
  ok(def.cardById.has('X') && def.cardById.has('X1') && !def.cardById.has('X11'), 'Đời 1–4: X, X1 hiện; X11 (đời 5) thu vào X1');
  ok(def.cardById.get('X1')!.isCollapsed && def.cardById.get('X1')!.descendantCount === 1, 'X1 thu gọn vẫn báo +1 con cháu');
  ok(def.unlinkedArea!.peopleCount === 6, 'thu gọn không làm sai số người trong khu');
  ok(def.unlinkedMembers.map((m) => m.id).join() === 'X', 'thu gọn không biến con cháu thành người chưa nối');

  // Xem riêng một nhánh: chỉ vẽ nhánh đó, danh sách chưa nối vẫn báo.
  const focused = buildOrgTreeLayout(members, new Set(), 'A');
  ok(focused.unlinkedArea === null && !focused.cardById.has('X'), 'xem riêng nhánh A: không vẽ khu chưa nối');
  ok(focused.unlinkedMembers.map((m) => m.id).join() === 'X', 'xem riêng nhánh A: vẫn báo X chưa nối');
  // Xem riêng chính nhánh chưa nối cũng được.
  const focusX = buildOrgTreeLayout(members, new Set(), 'X');
  ok(focusX.cards[0].member.id === 'X' && focusX.cardById.has('X11'), 'xem riêng nhánh X: X làm gốc, đủ con cháu');
}

// --- 4. Vợ thiếu / sai mã chồng ---------------------------------------------
{
  const members = [...base, mk('W1', 2, 'vo_dau', '', ''), mk('W2', 1, 'vo_dau', '', 'KHONG_CO'), mk('W3', 3, 'vo_dau', '', 'B')];
  const l = buildOrgTreeLayout(members, new Set());
  ok(['W1', 'W2', 'W3'].every((id) => l.cardById.has(id)), 'vợ chưa nối chồng (trống / sai / chồng không phải suất đinh) vẫn có ô riêng');
  ok(l.unlinkedMembers.length === 3 && l.unlinkedArea!.treeCount === 3 && l.unlinkedArea!.peopleCount === 3, 'khu chưa nối có 3 ô vợ');
  ok(!l.cardById.get('W2')!.isFounder && l.cardById.get('W2')!.width === l.cardById.get('W1')!.width, 'vợ đời 1 chưa nối không vẽ kiểu Cụ Tổ');
  ok(noCardOverlap(l), 'vợ chưa nối: không ô nào đè nhau');
}

// --- 5. Vòng lặp mã bố -------------------------------------------------------
{
  const members = [...base, mk('C1', 3, 'xuat_dinh', 'C2'), mk('C2', 4, 'xuat_dinh', 'C1'), mk('C2V', 4, 'vo_dau', '', 'C2')];
  const l = buildOrgTreeLayout(members, new Set());
  ok(l.cardById.has('C1') && l.cardById.has('C2') && l.cardById.has('C2V'), 'vòng lặp mã bố: không ai biến mất');
  ok(l.cards.filter((c) => c.member.id === 'C1' || c.member.id === 'C2').length === 2, 'vòng lặp mã bố: mỗi người đúng một ô');
  ok(l.unlinkedMembers.map((m) => m.id).join() === 'C1', 'vòng lặp mã bố: người đời nhỏ nhất làm gốc cần nối lại');
  const collapsed = buildOrgTreeLayout(members, new Set(['C1']));
  ok(collapsed.cardById.has('C1') && !collapsed.cardById.has('C2') && collapsed.unlinkedMembers.length === 1, 'vòng lặp + thu gọn: không sinh thêm gốc giả');
}

// --- 6. Nhiều người chưa nối: xuống hàng, không đè nhau ---------------------
{
  const many = [...base];
  for (let i = 0; i < 40; i++) {
    many.push(mk(`O${i}`, 3, 'xuat_dinh', ''));
    many.push(mk(`O${i}V`, 3, 'vo_dau', '', `O${i}`));
    many.push(mk(`O${i}C`, 4, 'xuat_dinh', `O${i}`));
  }
  const l = buildOrgTreeLayout(many, new Set());
  ok(l.cards.length === 3 + 80 && l.cardById.size === many.length, 'nhiều người chưa nối: đủ ô, đủ người');
  ok(l.unlinkedArea!.treeCount === 40 && l.unlinkedArea!.peopleCount === 120, 'nhiều người chưa nối: 40 cây, 120 người');
  ok(noCardOverlap(l), 'nhiều người chưa nối: không ô nào đè nhau');
  ok(l.unlinkedArea!.width < 2400, `nhiều người chưa nối: khu tự xuống hàng (rộng ${l.unlinkedArea!.width})`);
}

// --- 7. Chưa có Đời 1: người đời nhỏ nhất làm gốc cây chính, không lặp ô ----
{
  const members = [mk('P', 2), mk('PV', 2, 'vo_dau', '', 'P'), mk('P1', 3, 'xuat_dinh', 'P')];
  const l = buildOrgTreeLayout(members, new Set());
  ok(l.cards.length === 2 && l.cards[0].member.id === 'P' && l.unlinkedArea === null, 'chưa có Đời 1: P làm gốc, không lặp trong khu chưa nối');
}

// --- 8. Trạng thái mở/thu và nút được tô sáng --------------------------------
{
  const big: Member[] = [mk('R', 1)];
  const grow = (id: string, doi: number) => {
    if (doi >= 6) return;
    for (let i = 1; i <= 2; i++) {
      big.push(mk(`${id}${i}`, doi + 1, i === 1 ? 'xuat_dinh' : 'con_gai', id, '', i));
      grow(`${id}${i}`, doi + 1);
    }
  };
  grow('R', 1);
  ok(computeCollapsedIds(big, defaultViewState(), 1).size === 0, 'mặc định: hiện đủ mọi đời, không thu ai');
  const four = toDoi(4);
  const def = computeCollapsedIds(big, st(four), 1);
  ok([...def].every((id) => big.find((m) => m.id === id)!.doi >= 4), 'Đời 1–4 chỉ thu từ đời 4 trở xuống');
  ok(def.has('R112') && def.has('R111'), 'Đời 1–4 thu cả con gái đời 4 có con (nối theo mẹ) lẫn suất đinh');
  const lDef = buildOrgTreeLayout(big, def);
  ok(Math.max(...lDef.cards.map((c) => c.member.doi)) === 4, 'Đời 1–4: không ô nào quá đời 4');
  ok(cardsMatchSpec(lDef.cards, four, 1), 'nhận ra đang ở Đời 1–4');
  ok(!cardsMatchSpec(lDef.cards, presetSpec('all'), 1), 'cây đang Đời 1–4 thì không tô "Mở hết"');
  const lAll = buildOrgTreeLayout(big, computeCollapsedIds(big, defaultViewState(), 1));
  ok(lAll.cards.length === big.length, 'mặc định: đủ mọi ô');
  ok(cardsMatchSpec(lAll.cards, presetSpec('all'), 1) && !cardsMatchSpec(lAll.cards, four, 1), 'cây mở hết thì tô "Mở hết"');
  const lTop = buildOrgTreeLayout(big, computeCollapsedIds(big, st(presetSpec('collapsed')), 1));
  ok(lTop.cards.length === 3 && cardsMatchSpec(lTop.cards, presetSpec('collapsed'), 1), 'Thu gọn: còn gốc + 2 con, tô "Thu gọn"');
  const custom = computeCollapsedIds(big, st(presetSpec('all'), [['R11', true]]), 1);
  const lCustom = buildOrgTreeLayout(big, custom);
  ok(!cardsMatchSpec(lCustom.cards, presetSpec('all'), 1) && !cardsMatchSpec(lCustom.cards, presetSpec('collapsed'), 1), 'tự thu một nhánh thì không tô nút nào');
  // Cây 2 đời: Mở hết và Thu gọn trùng nhau — cả hai đều khớp, nút sáng theo cách đang chọn.
  const small = [mk('S', 1), mk('S1', 2, 'xuat_dinh', 'S')];
  const lSmall = buildOrgTreeLayout(small, new Set());
  ok(cardsMatchSpec(lSmall.cards, presetSpec('all'), 1) && cardsMatchSpec(lSmall.cards, presetSpec('collapsed'), 1), 'cây nhỏ: hai cách xem trùng nhau');
  // Xem riêng nhánh gốc đời 3: Thu gọn tính từ đời gốc nhánh.
  const lBranch = buildOrgTreeLayout(big, computeCollapsedIds(big, st(presetSpec('collapsed')), 3), 'R11');
  ok(lBranch.cards.length === 3 && cardsMatchSpec(lBranch.cards, presetSpec('collapsed'), 3), 'xem riêng nhánh: Thu gọn theo đời gốc nhánh');
  ok(isCollapsedBySpec(mk('N', 4), four, 1) && !isCollapsedBySpec(mk('N', 3), four, 1), 'người mới: theo quy tắc Đời 1–4');
  ok(!isCollapsedBySpec(mk('N', 9), presetSpec('all'), 1) && isCollapsedBySpec(mk('N', 2), presetSpec('collapsed'), 1), 'người mới: theo quy tắc Mở hết / Thu gọn');
  ok(!isCollapsedBySpec(mk('N', 9, 'vo_dau'), four, 1), 'vợ không có trạng thái thu gọn riêng');
}

// --- 9. Nhận biết bộ dữ liệu bị thay toàn bộ ---------------------------------
{
  const real = Array.from({ length: 300 }, (_, i) => mk(`R${i}`, 1 + (i % 9)));
  ok(diffMemberSets(sample, real).replaced, 'dữ liệu thật thay dữ liệu mẫu: coi là thay toàn bộ');
  ok(diffMemberSets(sample, real).added.length === 300, 'thay toàn bộ: mọi người đều mới');
  ok(!diffMemberSets(real, [...real]).replaced, 'tải lại đúng bộ cũ: không coi là thay');
  const edited = real.map((m, i) => (i === 7 ? { ...m, ho_ten: 'TÊN MỚI' } : m));
  ok(!diffMemberSets(real, edited).replaced && diffMemberSets(real, edited).added.length === 0, 'sửa một người: không thay, không ai mới');
  const plusOne = [...real, mk('MOI', 5)];
  const d = diffMemberSets(real, plusOne);
  ok(!d.replaced && d.added.map((m) => m.id).join() === 'MOI', 'realtime thêm một người: chỉ người đó là mới');
  ok(!diffMemberSets(real, real.slice(1)).replaced, 'xoá một người: không coi là thay');
  ok(diffMemberSets([], real).replaced, 'từ rỗng sang có dữ liệu: coi là thay toàn bộ');
  ok(!diffMemberSets(real, []).replaced, 'về rỗng: không có gì để thu/mở');
  const grown = [...sample, ...real];
  ok(diffMemberSets(sample, grown).replaced, 'dữ liệu thật lớn gấp nhiều lần mẫu (giữ mã mẫu): vẫn coi là bộ mới');
}

// --- 10. Mở tổ tiên khi tìm một người ---------------------------------------
{
  const members = [
    mk('T', 1),
    mk('A', 2, 'xuat_dinh', 'T'),
    mk('A1', 3, 'xuat_dinh', 'A'),
    mk('A11', 4, 'xuat_dinh', 'A1'),
    mk('A11V', 4, 'vo_dau', '', 'A11'),
    mk('A111', 5, 'xuat_dinh', 'A11'),
  ];
  // Bốn ô tự bấm thu gọn (khác luật Mở hết).
  const start = st(presetSpec('all'), [['T', true], ['A', true], ['A1', true], ['A11', true]]);
  const forWife = revealMember(start, 'A11V', members, 1);
  const wifeSet = computeCollapsedIds(members, forWife, 1);
  ok(!wifeSet.has('T') && !wifeSet.has('A') && !wifeSet.has('A1') && wifeSet.has('A11'), 'tìm vợ: mở hết tổ tiên của chồng, không mở con của chồng');
  ok(buildOrgTreeLayout(members, wifeSet).cardById.has('A11V'), 'tìm vợ: ô gia đình hiện ra sau khi mở tổ tiên');
  const forDeep = revealMember(start, 'A111', members, 1);
  const deepSet = computeCollapsedIds(members, forDeep, 1);
  ok(deepSet.size === 0 && buildOrgTreeLayout(members, deepSet).cardById.has('A111'), 'tìm người đời 5: mở cả 4 đời trên');
  ok(forDeep.overrides.size === 0, 'mở về đúng luật thì bỏ ghi đè');
  ok(start.overrides.size === 4, 'không sửa trạng thái gốc');
  const open = st(presetSpec('all'), [['A11', true]]);
  ok(revealMember(open, 'A11', members, 1) === open, 'không phải mở gì thì trả lại đúng trạng thái cũ (không dựng lại cây)');
  ok(revealMember(open, 'KHONG_CO', members, 1) === open, 'mã không tồn tại: giữ nguyên');
}

console.log(`test-cay-chua-noi: ${pass}/${pass} PASS`);
