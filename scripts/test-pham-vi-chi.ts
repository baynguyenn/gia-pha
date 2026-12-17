// Test src/utils/branchScope.ts (phạm vi chi phía trình duyệt, phải khớp
// branch_member_ids / request_in_my_branch ở migration 100) và các hàm
// tài khoản mới trong src/lib/account.ts.
import type { Member } from '../src/types/genealogy';
import {
  branchMemberIds,
  foldVietnamese,
  memberLabel,
  requestInBranch,
  searchMembers,
} from '../src/utils/branchScope';
import { friendlyPermissionError, normalizeAccountRow } from '../src/lib/account';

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

const mk = (p: Partial<Member> & { id: string; ho_ten: string; doi: number }): Member =>
  ({
    vai_tro: 'xuat_dinh',
    gioi_tinh: 'Nam',
    id_bo: '',
    id_chong: '',
    id_me: '',
    thu_tu: 1,
    trang_thai: 'con_song',
    nam_sinh: '',
    ngay_mat: '',
    ngay_gio_am: '',
    thong_tin_chong: '',
    nghe_nghiep: '',
    noi_cong_tac: '',
    hoc_vi: '',
    hoc_ham: '',
    giai_thuong: '',
    so_dien_thoai: '',
    dia_chi: '',
    ghi_chu: '',
    chua_xac_minh: false,
    xac_nhan: 'chua',
    xac_nhan_boi: '',
    xac_nhan_luc: null,
    version: 1,
    ...p,
  }) as Member;

// Cùng cây với scripts/test-tai-khoan.mjs, thêm một con nối theo mẹ.
const tree: Member[] = [
  mk({ id: 'T', ho_ten: 'Nguyễn Văn Tổ', doi: 1 }),
  mk({ id: 'A', ho_ten: 'Nguyễn Văn Anh', doi: 2, id_bo: 'T' }),
  mk({ id: 'A_V', ho_ten: 'Lê Thị Vợ', doi: 2, vai_tro: 'vo_dau', gioi_tinh: 'Nu', id_chong: 'A' }),
  mk({ id: 'A1', ho_ten: 'Nguyễn Văn Đức', doi: 3, id_bo: 'A', id_me: 'A_V' }),
  mk({ id: 'A1_V', ho_ten: 'Trần Thị Dâu', doi: 3, vai_tro: 'vo_dau', gioi_tinh: 'Nu', id_chong: 'A1' }),
  mk({ id: 'A11', ho_ten: 'Nguyễn Văn Cháu', doi: 4, id_bo: 'A1' }),
  mk({ id: 'A2', ho_ten: 'Nguyễn Thị Hoa', doi: 3, vai_tro: 'con_gai', gioi_tinh: 'Nu', id_bo: 'A' }),
  mk({ id: 'A2_C', ho_ten: 'Phạm Văn Ngoại', doi: 4, id_me: 'A2' }),
  mk({ id: 'B', ho_ten: 'Nguyễn Văn Bình', doi: 2, id_bo: 'T' }),
  mk({ id: 'B1', ho_ten: 'Nguyễn Văn Đức', doi: 3, id_bo: 'B' }),
];
const ids = new Set(tree.map((m) => m.id));
const sorted = (s: Set<string>) => [...s].sort().join(',');

const branchA = branchMemberIds(tree, ['A']);
ok(sorted(branchA) === 'A,A1,A11,A1_V,A2,A2_C,A_V', 'chi A: con chau, dau, con noi theo me');
ok(!branchA.has('T') && !branchA.has('B') && !branchA.has('B1'), 'chi A khong lan sang to va chi B');
ok(branchMemberIds(tree, ['T']).size === tree.length, 'goc T = ca cay');
ok(sorted(branchMemberIds(tree, ['A1', 'B'])) === 'A1,A11,A1_V,B,B1', 'nhieu goc chi');
ok(branchMemberIds(tree, []).size === 0, 'khong co goc = rong');
ok(branchMemberIds(tree, ['KHONG_CO']).size === 0, 'goc khong co tren cay = rong');

// Vòng lặp dữ liệu lỗi không làm treo.
const loop = [mk({ id: 'X', ho_ten: 'X', doi: 1, id_bo: 'Y' }), mk({ id: 'Y', ho_ten: 'Y', doi: 1, id_bo: 'X' })];
ok(sorted(branchMemberIds(loop, ['X'])) === 'X,Y', 'du lieu vong khong treo');

// Đề xuất trong chi
const req = (target_id: string, changes: Record<string, { old: string; new: string }> = {}) => ({ target_id, changes });
ok(requestInBranch(req('A11'), ids, branchA), 'sua nguoi trong chi');
ok(!requestInBranch(req('B1'), ids, branchA), 'sua nguoi ngoai chi');
ok(requestInBranch(req('NEW1', { id_bo: { old: '', new: 'A1' } }), ids, branchA), 'them con cho nguoi trong chi');
ok(requestInBranch(req('NEW2', { id_chong: { old: '', new: 'A11' } }), ids, branchA), 'them vo cho nguoi trong chi');
ok(requestInBranch(req('NEW3', { id_me: { old: '', new: 'A2' } }), ids, branchA), 'them con noi theo me trong chi');
ok(!requestInBranch(req('NEW4', { id_bo: { old: '', new: 'B' } }), ids, branchA), 'them con cho nguoi ngoai chi');
ok(!requestInBranch(req('NEW5'), ids, branchA), 'nguoi moi khong co bo/me/chong');
// Người đã có trên cây mà đề xuất đổi bố sang trong chi: theo người được sửa.
ok(!requestInBranch(req('B1', { id_bo: { old: 'B', new: 'A' } }), ids, branchA), 'doi bo nguoi ngoai chi van la ngoai chi');

// Tìm tên không dấu
ok(foldVietnamese('Nguyễn Văn Đức') === 'nguyen van duc', 'bo dau tieng Viet');
ok(searchMembers(tree, 'van duc').map((m) => m.id).join(',') === 'A1,B1', 'tim khong dau ra 2 nguoi trung ten');
ok(searchMembers(tree, 'a11').map((m) => m.id).join(',') === 'A11', 'tim theo ma');
ok(searchMembers(tree, '   ').length === 0, 'chuoi rong khong tra ket qua');
ok(searchMembers(tree, 'nguyen', 3).length === 3, 'gioi han so ket qua');
const byId = new Map(tree.map((m) => [m.id, m]));
ok(memberLabel(byId.get('A1') as Member, byId).includes('con Nguyễn Văn Anh'), 'nhan co ten bo');
ok(memberLabel(byId.get('A_V') as Member, byId).includes('vợ Nguyễn Văn Anh'), 'nhan dau co ten chong');

// Lỗi phân quyền
ok(friendlyPermissionError('Ngoai pham vi chi: B1') === 'Người này nằm ngoài chi bạn quản lý.', 'loi ngoai chi');
ok(/đang gắn với A11 ở chi khác/.test(friendlyPermissionError('Ngoai pham vi chi: tai khoan dang gan voi A11')), 'loi keo tai khoan chi khac');
ok(/^A1 đã gắn với một tài khoản khác/.test(friendlyPermissionError('Nguoi A1 da gan voi tai khoan khac')), 'loi trung nguoi');
ok(/^Nguyễn Văn Anh đã gắn/.test(friendlyPermissionError('Nguoi A1 da gan voi tai khoan khac', () => 'Nguyễn Văn Anh')), 'loi trung nguoi hien ten thay ma');
ok(/ít nhất một Admin/.test(friendlyPermissionError('Phai con it nhat mot Admin')), 'loi Admin cuoi');
ok(/Chỉ Admin được xóa/.test(friendlyPermissionError('Chi Admin duoc xoa nguoi')), 'loi xoa');
ok(/không có quyền/.test(friendlyPermissionError('new row violates row-level security policy')), 'loi RLS');
ok(friendlyPermissionError('loi la') === 'loi la', 'loi la giu nguyen');

// Dòng accounts
const row = normalizeAccountRow({
  user_id: 'u1',
  email: 'a@b.vn',
  ho_ten: 'A',
  role: 'truong_chi',
  branch_roots: ['A'],
  status: 'hoat_dong',
  created_at: '2026-12-16T00:00:00Z',
  approved_at: null,
});
ok(row.role === 'truong_chi' && row.status === 'hoat_dong' && row.approved_at === '' && row.created_at !== '', 'chuan hoa dong accounts');
ok(normalizeAccountRow({ status: 'la' }).status === 'cho_duyet', 'trang thai la ve cho duyet');

console.log(`\n${pass} dat, ${fail} truot`);
process.exit(fail ? 1 : 0);
