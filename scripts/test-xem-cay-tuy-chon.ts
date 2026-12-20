// Kiểm phần "Tùy chọn" xem cây: khoảng đời (Từ Đời X đến Đời Y), chọn nhánh
// mở / không mở, ô tự bấm mở/thu, tìm người khi đang ẩn đời trên, và ghi nhớ
// lựa chọn trên máy (utils/treeView.ts + buildOrgTreeLayout(…, fromDoi)).
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { buildOrgTreeLayout } from '../src/utils/treeLayout.ts';
import {
  cardsMatchSpec,
  computeCollapsedIds,
  defaultViewState,
  describeSpec,
  effectiveFromDoi,
  listBranchOptions,
  loadTreeView,
  normalizeSpec,
  presetSpec,
  revealMember,
  saveTreeView,
  subtreeDoiRange,
  toggleMemberCollapse,
  TREE_VIEW_STORAGE_KEY,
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

const mk = (
  id: string,
  doi: number,
  id_bo = '',
  thu_tu = 1,
  vai_tro: Member['vai_tro'] = 'xuat_dinh',
  id_chong = '',
): Member =>
  ({
    id,
    ho_ten: `NGƯỜI ${id}`,
    ten_khac: '',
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

const range = (p: Partial<TreeViewSpec>): TreeViewSpec => ({
  mode: 'range',
  fromDoi: null,
  toDoi: null,
  branchDoi: null,
  openBranchIds: null,
  ...p,
});
const state = (spec: TreeViewSpec): TreeViewState => ({ spec, overrides: new Map() });

// Cây mẫu 6 đời:
//            T (1)
//        A (2)      B (2)
//      A1  A2 (3)   B1 (3)
//      A11 (4) A21 (4)  B11, B12 (4)
//      A111 (5)          B111 (5)
//                         B1111 (6)
const tree: Member[] = [
  mk('T', 1),
  mk('TV', 1, '', 1, 'vo_dau', 'T'),
  mk('A', 2, 'T', 1),
  mk('B', 2, 'T', 2),
  mk('A1', 3, 'A', 1),
  mk('A2', 3, 'A', 2),
  mk('B1', 3, 'B', 1),
  mk('A11', 4, 'A1', 1),
  mk('A21', 4, 'A2', 1),
  mk('B11', 4, 'B1', 1),
  mk('B12', 4, 'B1', 2),
  mk('A111', 5, 'A11', 1),
  mk('B111', 5, 'B11', 1),
  mk('B1111', 6, 'B111', 1),
];

// --- 1. Luật chung: mặc định hiện hết; nút Mở hết / Thu gọn -------------------
{
  ok(defaultViewState().spec.mode === 'all', 'mặc định là Mở hết');
  ok(computeCollapsedIds(tree, defaultViewState(), 1).size === 0, 'mặc định: không thu ai');
  ok(buildOrgTreeLayout(tree, computeCollapsedIds(tree, defaultViewState(), 1)).cards.length === 13, 'mặc định: đủ 13 ô');
  const top = computeCollapsedIds(tree, state(presetSpec('collapsed')), 1);
  ok(top.has('A') && top.has('B') && !top.has('T'), 'Thu gọn: thu từ Đời 2');
  const four = computeCollapsedIds(tree, state(range({ toDoi: 4 })), 1);
  ok([...four].every((id) => tree.find((m) => m.id === id)!.doi >= 4) && four.has('A11') && four.has('B11'), '4 đời đầu (Tùy chọn): thu từ Đời 4');
  ok(!four.has('TV') && !top.has('TV'), 'vợ không bao giờ nằm trong tập thu gọn');
}

// --- 2. Khoảng đời "đến Đời Y" ---------------------------------------------
{
  const c = computeCollapsedIds(tree, state(range({ toDoi: 3 })), 1);
  const l = buildOrgTreeLayout(tree, c);
  const maxDoi = Math.max(...l.cards.map((x) => x.member.doi));
  ok(maxDoi === 3, 'đến Đời 3: không ô nào quá Đời 3');
  ok(l.cardById.get('A1')!.isCollapsed && l.cardById.get('B1')!.isCollapsed, 'đến Đời 3: ô Đời 3 có con thì thu gọn');
  const all = computeCollapsedIds(tree, state(range({ toDoi: null })), 1);
  ok(buildOrgTreeLayout(tree, all).cards.length === 13, 'đến hết: hiện đủ 13 ô');
}

// --- 3. Chọn nhánh ----------------------------------------------------------
{
  const opts = listBranchOptions(tree, null, 2);
  ok(opts.map((o) => o.id).join(',') === 'A,B', 'nhánh Đời 2: A rồi B, theo thứ tự trên cây');
  ok(opts[0].childrenCount === 2 && opts[0].descendantCount === 5, 'nhánh A: 2 con, 5 con cháu');
  ok(opts[1].parentName === 'NGƯỜI T', 'nhánh có tên bố để phân biệt');
  const l4 = listBranchOptions(tree, null, 4);
  ok(l4.map((o) => o.id).join(',') === 'A11,B11', 'Đời 4: chỉ người có con (A11, B11), bỏ A21, B12');

  // Chỉ mở nhánh B, đến hết.
  const spec = range({ branchDoi: 2, openBranchIds: ['B'] });
  const c = computeCollapsedIds(tree, state(spec), 1);
  const l = buildOrgTreeLayout(tree, c);
  ok(l.cardById.has('A') && l.cardById.get('A')!.isCollapsed, 'nhánh A không chọn: vẫn hiện ô A, thu gọn');
  ok(!l.cardById.has('A1'), 'nhánh A không chọn: con cháu A ẩn');
  ok(l.cardById.has('B1111'), 'nhánh B chọn: mở tới đời cuối');
  ok(cardsMatchSpec(l.cards, spec, 1), 'ô vẽ ra khớp đúng tùy chọn');
}

// --- 4. "Từ Đời X": ẩn đời trên, gốc mới theo thứ tự cây + nhãn nhóm ---------
{
  const spec = range({ fromDoi: 3, toDoi: null });
  ok(effectiveFromDoi(spec, 1) === 3, 'từ Đời 3 khi gốc là Đời 1: có ẩn');
  ok(effectiveFromDoi(spec, 3) === null && effectiveFromDoi(spec, 5) === null, 'từ Đời 3 khi gốc ≥ Đời 3: không ẩn gì');
  const c = computeCollapsedIds(tree, state(spec), 1);
  const l = buildOrgTreeLayout(tree, c, null, false, undefined, undefined, 3);
  ok(!l.cardById.has('T') && !l.cardById.has('A') && !l.cardById.has('B'), 'từ Đời 3: Đời 1–2 không hiện');
  const rootIds = l.cards.filter((x) => x.member.doi === 3).map((x) => x.member.id);
  ok(rootIds.join(',') === 'A1,A2,B1', 'hàng gốc Đời 3 theo thứ tự trên cây');
  const ys = new Set(l.cards.filter((x) => x.member.doi === 3).map((x) => x.y));
  ok(ys.size === 1, 'hàng gốc cùng một hàng');
  ok(l.cardById.get('A1')!.x < l.cardById.get('A2')!.x && l.cardById.get('A2')!.x < l.cardById.get('B1')!.x, 'trái sang phải đúng thứ tự');
  ok(l.rootGroups.length === 2, 'hai nhóm: con của A, con của B');
  ok(l.rootGroups[0].parent.id === 'A' && l.rootGroups[0].count === 2, 'nhóm 1: con của A (2 người)');
  ok(l.rootGroups[1].parent.id === 'B' && l.rootGroups[1].count === 1, 'nhóm 2: con của B (1 người)');
  const a1 = l.cardById.get('A1')!;
  const a2 = l.cardById.get('A2')!;
  const b1 = l.cardById.get('B1')!;
  const gapSibling = a2.x - (a1.x + a1.width);
  ok(b1.x - (a2.x + a2.width) > gapSibling, 'khác nhà cách xa hơn anh em ruột');
  ok(l.rootGroups.every((g) => g.y + g.height <= a1.y), 'nhãn nằm trên hàng gốc');
  ok(l.rootGroups.every((g) => g.y >= 60 && g.x >= 60), 'nhãn nằm trong vùng vẽ (đã dời theo lề)');
  const hiddenLinks = ['pdrop-T', 'pdrop-A', 'pdrop-B', 'cdrop-A-A1', 'cdrop-B-B1'];
  ok(!l.connectors.some((k) => hiddenLinks.includes(k.id)), 'không còn dây nối lên bố đang ẩn');
  ok(l.connectors.some((k) => k.id === 'cdrop-A1-A11'), 'dây nối từ Đời 3 xuống vẫn còn');
  ok(l.cardById.has('B1111'), 'từ Đời 3 đến hết: vẫn tới đời cuối');

  const plain = buildOrgTreeLayout(tree, c);
  ok(plain.rootGroups.length === 0, 'vẽ từ gốc: không có nhãn nhóm');
  const noHide = buildOrgTreeLayout(tree, c, null, false, undefined, undefined, 1);
  ok(noHide.rootGroups.length === 0 && noHide.cardById.has('T'), 'từ Đời 1: vẽ như thường');
  const tooDeep = buildOrgTreeLayout(tree, new Set(), null, false, undefined, undefined, 9);
  ok(tooDeep.cardById.has('T'), 'từ đời không ai có: vẽ như thường (không để trống cây)');
}

// --- 5. "Từ Đời X" + nhánh ở đời bị ẩn: nhánh không chọn ẩn hẳn ------------
{
  const spec = range({ fromDoi: 3, toDoi: null, branchDoi: 2, openBranchIds: ['B'] });
  const c = computeCollapsedIds(tree, state(spec), 1);
  const l = buildOrgTreeLayout(tree, c, null, false, undefined, undefined, 3);
  ok(!l.cardById.has('A1') && !l.cardById.has('A2'), 'nhánh A không chọn (Đời 2 đang ẩn): không hiện');
  ok(l.cards.filter((x) => x.member.doi === 3).map((x) => x.member.id).join(',') === 'B1', 'chỉ còn con của B');

  // Nhánh ở Đời 4, từ Đời 3: nhánh không chọn vẫn hiện ô đầu nhánh, thu gọn.
  const spec2 = range({ fromDoi: 3, toDoi: null, branchDoi: 4, openBranchIds: ['B11'] });
  const l2 = buildOrgTreeLayout(tree, computeCollapsedIds(tree, state(spec2), 1), null, false, undefined, undefined, 3);
  ok(l2.cardById.get('A11')!.isCollapsed && !l2.cardById.has('A111'), 'A11 không chọn: hiện ô, ẩn con');
  ok(l2.cardById.has('B1111'), 'B11 chọn: mở tới đời cuối');
}

// --- 6. Chuẩn hoá: tùy chọn trùng nút có sẵn thì về nút đó --------------------
{
  const n4 = normalizeSpec(range({ toDoi: 4 }), 1);
  ok(n4.mode === 'range' && n4.toDoi === 4, 'Đời 1–4 là một tùy chọn (không còn nút riêng)');
  ok(normalizeSpec(range({ toDoi: null }), 1).mode === 'all', 'đến hết → Mở hết');
  ok(normalizeSpec(range({ toDoi: 2 }), 1).mode === 'collapsed', 'Đời 1–2 → Thu gọn');
  ok(normalizeSpec(range({ fromDoi: 1, toDoi: null }), 1).mode === 'all', 'từ Đời 1 coi như từ gốc');
  ok(normalizeSpec(range({ toDoi: 6 }), 5).mode === 'collapsed', 'nhánh gốc Đời 5: đến Đời 6 → Thu gọn');
  const allOpen = normalizeSpec(range({ toDoi: 5, branchDoi: 2, openBranchIds: ['A', 'B'] }), 1, ['A', 'B']);
  ok(allOpen.mode === 'range' && allOpen.openBranchIds === null, 'chọn đủ mọi nhánh = không lọc nhánh');
  const outside = normalizeSpec(range({ toDoi: 3, branchDoi: 3, openBranchIds: ['A1'] }), 1);
  ok(outside.openBranchIds === null && outside.branchDoi === null, 'nhánh ở đời cuối (không đổi gì) bị bỏ');
  const keep = normalizeSpec(range({ fromDoi: 3, toDoi: 5, branchDoi: 2, openBranchIds: ['B'] }), 1, ['A', 'B']);
  ok(keep.mode === 'range' && keep.fromDoi === 3 && keep.toDoi === 5 && keep.openBranchIds?.join() === 'B', 'tùy chọn thật giữ nguyên');
  const swapped = normalizeSpec(range({ fromDoi: 4, toDoi: 2 }), 1);
  ok(swapped.mode === 'range' && swapped.toDoi === 4, '“đến” nhỏ hơn “từ” thì kéo lên bằng “từ”');
}

// --- 7. Tự bấm mở/thu một ô --------------------------------------------------
{
  let st = defaultViewState();
  const a11 = tree.find((m) => m.id === 'A11')!;
  st = toggleMemberCollapse(st, a11, false, 1); // mặc định A11 đang mở → thu
  ok(st.overrides.get('A11') === true, 'thu ô khác luật Mở hết: ghi đè');
  ok(computeCollapsedIds(tree, st, 1).has('A11'), 'ô A11 thu lại');
  st = toggleMemberCollapse(st, a11, true, 1); // mở lại → trùng luật
  ok(st.overrides.size === 0, 'mở lại về đúng luật: bỏ ghi đè (nút lại sáng)');
  let st4 = state(range({ toDoi: 4 }));
  st4 = toggleMemberCollapse(st4, a11, true, 1); // Đời 1–4: A11 đang thu → mở
  ok(st4.overrides.get('A11') === false && !computeCollapsedIds(tree, st4, 1).has('A11'), 'Đời 1–4: mở riêng A11');
}

// --- 8. Tìm người khi đang ẩn đời trên / nhánh không chọn ---------------------
{
  const spec = range({ fromDoi: 4, toDoi: null, branchDoi: 2, openBranchIds: ['B'] });
  const st = state(spec);
  // A1 ở Đời 3 (đang ẩn) và thuộc nhánh A không chọn.
  const next = revealMember(st, 'A1', tree, 1);
  ok(next.spec.fromDoi === 3, 'người cần tìm ở Đời 3: hạ "Từ Đời" xuống 3');
  ok(next.overrides.get('A') === false, 'mở ô đầu nhánh A để tới được A1');
  const l = buildOrgTreeLayout(
    tree,
    computeCollapsedIds(tree, next, 1),
    null,
    false,
    undefined,
    undefined,
    effectiveFromDoi(next.spec, 1),
  );
  ok(l.cardById.has('A1'), 'sau khi tìm: A1 hiện trên cây');
  const same = revealMember(state(presetSpec('all')), 'B1111', tree, 1);
  ok(same.overrides.size === 0 && same.spec.mode === 'all', 'đang mở hết: không đổi gì');
  const wife = revealMember(defaultViewState(), 'TV', tree, 1);
  ok(wife.overrides.size === 0, 'tìm vợ Cụ Tổ: không cần mở gì');
  const deep = revealMember(state(range({ toDoi: 4 })), 'B1111', tree, 1);
  ok(deep.overrides.get('B11') === false && deep.overrides.get('B111') === false, 'Đời 1–4, tìm Đời 6: mở Đời 4 và 5');
  ok(revealMember(defaultViewState(), 'B1111', tree, 1).overrides.size === 0, 'mặc định (hiện hết): tìm ai cũng không phải mở gì');
}

// --- 9. Xem riêng một nhánh: dải đời, nhánh tính trong nhánh đó ----------------
{
  ok(JSON.stringify(subtreeDoiRange(tree, null)) === '{"minDoi":1,"maxDoi":6}', 'cả họ: Đời 1–6');
  ok(JSON.stringify(subtreeDoiRange(tree, 'A')) === '{"minDoi":2,"maxDoi":5}', 'nhánh A: Đời 2–5');
  ok(listBranchOptions(tree, 'B', 3).map((o) => o.id).join(',') === 'B1', 'nhánh B, Đời 3: chỉ B1');
  ok(listBranchOptions(tree, 'TV', 2).length === 2, 'xem riêng từ vợ = xem từ chồng');
}

// --- 10. Nhãn nút --------------------------------------------------------------
{
  ok(describeSpec(presetSpec('all'), 1, 6) === 'Đời 1–6', 'nhãn Mở hết');
  ok(describeSpec(range({ toDoi: 4 }), 1, 6) === 'Đời 1–4', 'nhãn Đời 1–4');
  ok(describeSpec(range({ fromDoi: 3, toDoi: 5 }), 1, 6) === 'Đời 3–5', 'nhãn Đời 3–5');
  ok(describeSpec(range({ fromDoi: 3 }), 1, 6) === 'Đời 3–6', 'đến hết: ghi đời cuối');
  ok(describeSpec(range({ toDoi: 5, branchDoi: 2, openBranchIds: ['B'] }), 1, 6, 2) === 'Đời 1–5 · 1/2 nhánh', 'nhãn có số nhánh');
  ok(describeSpec(range({ fromDoi: 6, toDoi: 6 }), 1, 6) === 'Đời 6', 'một đời');
}

// --- 11. Ghi nhớ trên máy ---------------------------------------------------------
{
  const mem = new Map<string, string>();
  const storage = {
    getItem: (k: string) => mem.get(k) ?? null,
    setItem: (k: string, v: string) => void mem.set(k, v),
    removeItem: (k: string) => void mem.delete(k),
    clear: () => mem.clear(),
    key: () => null,
    length: 0,
  } as unknown as Storage;

  ok(loadTreeView('xem', null, storage) === null, 'chưa lưu gì: null');
  const st: TreeViewState = {
    spec: range({ fromDoi: 3, toDoi: 5, branchDoi: 2, openBranchIds: ['B'] }),
    overrides: new Map([['A11', false]]),
  };
  saveTreeView('xem', null, st, storage);
  const back = loadTreeView('xem', null, storage)!;
  ok(JSON.stringify(back.spec) === JSON.stringify(st.spec), 'lưu rồi đọc lại: đúng tùy chọn');
  ok(back.overrides.get('A11') === false && back.overrides.size === 1, 'lưu rồi đọc lại: đúng ô tự bấm');
  ok(loadTreeView('sua', null, storage) === null, 'tab Sửa nhớ riêng');
  ok(loadTreeView('xem', 'A', storage) === null, 'mỗi gốc nhánh nhớ riêng');
  saveTreeView('xem', 'A', state(presetSpec('all')), storage);
  ok(loadTreeView('xem', 'A', storage)!.spec.mode === 'all', 'gốc nhánh A: nhớ Mở hết');
  ok(loadTreeView('xem', null, storage)!.spec.mode === 'range', 'cả họ: vẫn giữ tùy chọn cũ');

  // Dữ liệu hỏng / sửa tay: bỏ qua, không làm vỡ app.
  mem.set(TREE_VIEW_STORAGE_KEY, '{"xem:*":{"spec":{"mode":"la"},"overrides":[]}}');
  ok(loadTreeView('xem', null, storage) === null, 'chế độ lạ: bỏ qua');
  mem.set(TREE_VIEW_STORAGE_KEY, '{"xem:*":{"spec":{"mode":"default"},"overrides":[]}}');
  ok(loadTreeView('xem', null, storage) === null, 'chế độ Đời 1–4 cũ: bỏ, về mặc định hiện hết');
  mem.set(TREE_VIEW_STORAGE_KEY, 'không phải JSON');
  ok(loadTreeView('xem', null, storage) === null, 'không phải JSON: bỏ qua');
  mem.set(TREE_VIEW_STORAGE_KEY, '{"xem:*":{"spec":{"mode":"range","fromDoi":"3"},"overrides":[]}}');
  ok(loadTreeView('xem', null, storage) === null, 'đời không phải số: bỏ qua');
  mem.set(TREE_VIEW_STORAGE_KEY, '{"xem:*":{"spec":{"mode":"all"},"overrides":[["X",1],["Y",true]]}}');
  const partial = loadTreeView('xem', null, storage)!;
  ok(partial.spec.mode === 'all' && partial.overrides.size === 1 && partial.overrides.get('Y') === true, 'ô tự bấm hỏng: bỏ riêng ô đó');

  // Giữ tối đa 12 mục gần nhất.
  mem.clear();
  for (let i = 0; i < 15; i++) saveTreeView('xem', `R${i}`, defaultViewState(), storage);
  const saved = JSON.parse(mem.get(TREE_VIEW_STORAGE_KEY)!);
  ok(Object.keys(saved).length === 12, 'giữ tối đa 12 mục');

  const throwing = {
    getItem: () => {
      throw new Error('chặn');
    },
    setItem: () => {
      throw new Error('đầy');
    },
  } as unknown as Storage;
  ok(loadTreeView('xem', null, throwing) === null, 'trình duyệt chặn bộ nhớ: không lỗi');
  saveTreeView('xem', null, defaultViewState(), throwing);
  ok(true, 'lưu khi bộ nhớ đầy: không lỗi');
}

// --- 12. Dữ liệu mẫu họ Mẫu (44 người): từ Đời 5, không chồng ô ------------------
{
  const sample = parseMembersCsv(readFileSync(join(process.cwd(), 'data/gia-pha-mau.csv'), 'utf8'));
  const members = sample;
  const { maxDoi } = subtreeDoiRange(members, null);
  const spec = range({ fromDoi: 5, toDoi: null });
  const l = buildOrgTreeLayout(
    members,
    computeCollapsedIds(members, state(spec), 1),
    null,
    false,
    undefined,
    undefined,
    5,
  );
  const mainCards = l.unlinkedArea ? l.cards.filter((c) => c.y < l.unlinkedArea!.y) : l.cards;
  ok(mainCards.length > 0 && mainCards.every((c) => c.member.doi >= 5), 'mẫu từ Đời 5: cây chính không còn ô đời trên');
  ok(l.rootGroups.length > 0, 'mẫu từ Đời 5: có nhãn nhóm');
  ok(l.cards.some((c) => c.member.doi === maxDoi), 'mẫu từ Đời 5: tới đời cuối');
  let overlap = false;
  for (let i = 0; i < l.cards.length; i++)
    for (let j = i + 1; j < l.cards.length; j++) {
      const a = l.cards[i];
      const b = l.cards[j];
      if (a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height) overlap = true;
    }
  ok(!overlap, 'mẫu từ Đời 5: không ô nào chồng lên nhau');
  for (let i = 0; i < l.rootGroups.length; i++)
    for (let j = i + 1; j < l.rootGroups.length; j++) {
      const a = l.rootGroups[i];
      const b = l.rootGroups[j];
      ok(a.x + a.width <= b.x || b.x + b.width <= a.x, 'nhãn nhóm không chồng nhau');
    }
}

console.log(`test-xem-cay-tuy-chon: ${pass}/${pass} PASS`);
