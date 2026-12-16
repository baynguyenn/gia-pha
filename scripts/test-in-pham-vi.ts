import {
  filterMembersForScope,
  listGenerations,
  scopedExportFileName,
  searchBranchRoots,
} from '../src/utils/printExport.ts';
let pass = 0;
const ok = (c: boolean, m: string) => { if (!c) throw new Error(m); pass++; };
const mk = (id: string, ho_ten: string, doi: number, id_bo = '', vai_tro = 'chong', thu_tu = 1, id_chong = '') =>
  ({ id, ho_ten, doi, id_bo, vai_tro, thu_tu, id_chong }) as any;
const ms = [
  mk('A', 'MẪU VĂN TỔ', 1),
  mk('B', 'MẪU VĂN ĐỨC', 2, 'A'),
  mk('C', 'MẪU VĂN ĐỨC', 2, 'A', 'chong', 2),
  mk('B1', 'MẪU VĂN AN', 3, 'B'),
  mk('C1', 'MẪU VĂN BÌNH', 3, 'C'),
  mk('B1V', 'NGUYỄN THỊ HOA', 3, '', 'vo_dau', 1, 'B1'),
];
const r = searchBranchRoots(ms, 'duc');
ok(r.length === 2 && r.every((x) => x.fatherName === 'MẪU VĂN TỔ'), 'tim khong dau + ten bo');
ok(searchBranchRoots(ms, '').length === 3, 'rong = het (A,B,C co con)');
ok(searchBranchRoots(ms, 'hoa').length === 0, 'vo khong lam goc chi');
ok(searchBranchRoots(ms, '', 1).length === 1, 'gioi han');
const g = listGenerations(ms);
ok(g.length === 3 && g[0].doi === 1 && g[2].count === 3, 'danh sach doi');
const br = { kind: 'branch', branchRootId: 'B' } as const;
ok(filterMembersForScope(ms, br).map((m) => m.id).sort().join() === 'B,B1,B1V', 'loc theo chi gom vo');
ok(filterMembersForScope(ms, { kind: 'oneGen', doi: 3 }).length === 3, 'loc mot doi');
ok(scopedExportFileName('x-120x240.png', { kind: 'poster' }, ms) === 'x-120x240.png', 'ca cay giu ten');
const fn = scopedExportFileName('x-120x240.png', { kind: 'oneGen', doi: 3 }, ms);
ok(fn === 'x-120x240-chi-doi-3-kho-120-240.png', 'ten file mot doi: ' + fn);
console.log(`test-in-pham-vi: ${pass}/${pass} PASS`);
