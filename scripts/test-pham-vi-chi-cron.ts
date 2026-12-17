/**
 * Test hàm thuần api/_branch.ts (tính chi cho Cron nhắc giỗ trưởng chi):
 * phải cho kết quả giống hàm SQL branch_member_ids.
 *
 * Chạy: node scripts/run-tests.mjs pham-vi-chi-cron
 */
import { branchMemberIds, type BranchLink } from '../api/_branch';

let passed = 0;
let failed = 0;
function check(name: string, cond: boolean, detail = ''): void {
  if (cond) {
    passed += 1;
    console.log(`OK   ${name}`);
  } else {
    failed += 1;
    console.log(`FAIL ${name}${detail ? ` — ${detail}` : ''}`);
  }
}
const ids = (set: Set<string>): string => JSON.stringify([...set].sort());

const tree: BranchLink[] = [
  { id: 'R1' },
  { id: 'A', id_bo: 'R1' },
  { id: 'A_vo', id_chong: 'A' }, // vợ của A (nối qua id_chong)
  { id: 'A_con', id_bo: 'A', id_me: 'A_vo' },
  { id: 'A_chau_me', id_me: 'A_vo' }, // con chỉ ghi theo mẹ
  { id: 'A_chau_me_con', id_bo: 'A_chau_me' },
  { id: 'R2' },
  { id: 'B', id_bo: 'R2' },
  { id: 'B_vo', id_chong: 'B' },
  { id: 'X', id_bo: null, id_chong: null, id_me: null },
];

check('gốc + con + vợ + con theo mẹ + cháu', ids(branchMemberIds(tree, ['R1'])) === ids(new Set(['R1', 'A', 'A_vo', 'A_con', 'A_chau_me', 'A_chau_me_con'])));
check('chi khác không lẫn sang', !branchMemberIds(tree, ['R1']).has('B') && !branchMemberIds(tree, ['R2']).has('A'));
check('nhiều gốc: hợp của các chi', ids(branchMemberIds(tree, ['R2', 'A_vo'])) === ids(new Set(['R2', 'B', 'B_vo', 'A_vo', 'A_con', 'A_chau_me', 'A_chau_me_con'])));
check('gốc không có trong cây thì không tính (như SQL)', branchMemberIds(tree, ['KHONG_CO']).size === 0);
check('danh sách gốc rỗng thì chi rỗng', branchMemberIds(tree, []).size === 0);
check('người không nối với ai chỉ thuộc chi khi là gốc', ids(branchMemberIds(tree, ['X'])) === ids(new Set(['X'])));

const loop: BranchLink[] = [
  { id: 'P', id_bo: 'Q' },
  { id: 'Q', id_bo: 'P' },
  { id: 'S', id_bo: 'S', id_me: 'P' },
  { id: 'T', id_chong: 'S' },
];
check('vòng lặp (cha ↔ con, tự trỏ chính mình) không treo, mỗi người một lần', ids(branchMemberIds(loop, ['P'])) === ids(new Set(['P', 'Q', 'S', 'T'])));

const long: BranchLink[] = [{ id: 'N0' }];
for (let i = 1; i < 5000; i += 1) long.push({ id: `N${i}`, id_bo: `N${i - 1}` });
check('chuỗi 5.000 đời vẫn xong (không đệ quy sâu)', branchMemberIds(long, ['N0']).size === 5000);

console.log(`Kết quả: ${passed} đạt, ${failed} hỏng`);
if (failed > 0) process.exit(1);
