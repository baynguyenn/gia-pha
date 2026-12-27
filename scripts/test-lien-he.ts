// Test src/utils/lienHe.ts: phạm vi xem SĐT / địa chỉ ở trình duyệt và cách gửi
// hai ô đó lên máy chủ mà không ghi đè mất giá trị người sửa chưa từng thấy.
// Ca gốc (rà soát 12/2026): một nhánh được chuyển vào chi của trưởng chi; màn
// hình còn giữ hai ô trống tải từ lúc nhánh ở ngoài chi; trưởng chi sửa tên một
// người con cháu → hai ô trống được gửi lên, xóa SĐT và địa chỉ thật.
import type { Member } from '../src/types/genealogy';
import {
  clearContacts,
  contactIdsToFetch,
  contactVisibleIds,
  fillUnloadedContact,
  mergeNewlyVisibleContacts,
  type ContactViewer,
} from '../src/utils/lienHe';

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

// Cây: T (tổ) → A (gốc chi A) → A1; T → B (chi B) → B1 → B2; V là vợ của A1.
const cay = (boCuaB: string): Member[] => [
  person({ id: 'T' }),
  person({ id: 'A', id_bo: 'T' }),
  person({ id: 'A1', id_bo: 'A' }),
  person({ id: 'V', id_chong: 'A1', vai_tro: 'vo_dau', gioi_tinh: 'Nu' }),
  person({ id: 'B', id_bo: boCuaB }),
  person({ id: 'B1', id_bo: 'B' }),
  person({ id: 'B2', id_bo: 'B1' }),
];
const ids = (s: Set<string>) => [...s].sort().join(',');
const truongChiA: ContactViewer = { admin: false, active: true, truongChi: true, branchRoots: ['A'], myMemberId: 'A' };

// --- contactVisibleIds ---
ok(ids(contactVisibleIds(cay('T'), { ...truongChiA, admin: true })) === 'A,A1,B,B1,B2,T,V', 'Admin xem được mọi người');
ok(ids(contactVisibleIds(cay('T'), truongChiA)) === 'A,A1,V', 'trưởng chi A: người trong chi và vợ của họ');
ok(ids(contactVisibleIds(cay('A'), truongChiA)) === 'A,A1,B,B1,B2,V', 'B chuyển vào chi A: cả con cháu của B lọt vào phạm vi');
ok(
  ids(contactVisibleIds(cay('T'), { admin: false, active: true, truongChi: false, branchRoots: [], myMemberId: 'B1' })) === 'B1',
  'Thành viên: chỉ chính mình',
);
ok(
  contactVisibleIds(cay('T'), { admin: false, active: true, truongChi: false, branchRoots: [], myMemberId: '' }).size === 0,
  'Thành viên chưa gắn người: không ai',
);
ok(
  contactVisibleIds(cay('T'), { admin: false, active: false, truongChi: true, branchRoots: ['A'], myMemberId: 'A' }).size === 0,
  'tài khoản chưa duyệt / dùng chung: không ai',
);

// --- Ca gốc: B chuyển vào chi A ---
const truoc = contactVisibleIds(cay('T'), truongChiA); // đã tải lúc B còn ngoài chi
const sau = contactVisibleIds(cay('A'), truongChiA);
const canSee = (id: string) => sau.has(id);
const rows = cay('A');
const chuaTai = contactIdsToFetch(rows, { isNew: () => false, canSee, loaded: truoc });
ok(chuaTai.join(',') === 'B,B1,B2', 'người mới lọt vào chi mà chưa tải liên hệ: phải hỏi máy chủ trước khi lưu');
ok(
  contactIdsToFetch(rows, { isNew: (id) => id === 'B2', canSee, loaded: truoc }).join(',') === 'B,B1',
  'người mới thêm (chưa có trên máy chủ) không cần hỏi',
);
ok(contactIdsToFetch(rows, { isNew: () => false, canSee, loaded: sau }).length === 0, 'đã tải đủ thì không hỏi lại');
ok(
  contactIdsToFetch(rows, { isNew: () => false, canSee: () => false, loaded: new Set() }).length === 0,
  'không xem được thì không hỏi (máy chủ giữ nguyên hai ô)',
);

// --- fillUnloadedContact ---
const b2 = rows.find((m) => m.id === 'B2')!;
const gui = fillUnloadedContact(b2, ['0903 111 222', '12 Lê Lợi, Huế']);
ok(gui.so_dien_thoai === '0903 111 222' && gui.dia_chi === '12 Lê Lợi, Huế', 'ô trống trên màn hình: giữ SĐT và địa chỉ của máy chủ');
const goSdt = fillUnloadedContact({ ...b2, so_dien_thoai: '0977 000 111' }, ['0903 111 222', '12 Lê Lợi, Huế']);
ok(goSdt.so_dien_thoai === '0977 000 111' && goSdt.dia_chi === '12 Lê Lợi, Huế', 'ô người sửa vừa gõ: lấy giá trị gõ, ô còn lại giữ máy chủ');
ok(fillUnloadedContact(b2, undefined) === b2, 'máy chủ không có gì: giữ nguyên dòng');

// --- mergeNewlyVisibleContacts ---
const co = new Set(['B', 'B1', 'B2']);
const gan = mergeNewlyVisibleContacts(rows, { B2: ['0903', 'Huế'], A1: ['x', 'y'] }, co);
ok(gan.find((m) => m.id === 'B2')!.so_dien_thoai === '0903' && gan.find((m) => m.id === 'B2')!.dia_chi === 'Huế', 'gắn liên hệ vừa tải');
ok(gan.find((m) => m.id === 'A1')!.so_dien_thoai === '', 'không đụng người ngoài danh sách vừa hỏi');
const dangGo = rows.map((m) => (m.id === 'B1' ? { ...m, so_dien_thoai: 'đang gõ' } : m));
ok(
  mergeNewlyVisibleContacts(dangGo, { B2: ['0903', 'Huế'] }, co).find((m) => m.id === 'B1')!.so_dien_thoai === 'đang gõ',
  'máy chủ không có giá trị: giữ ô đang gõ (người vừa thêm chưa kịp lưu)',
);
ok(mergeNewlyVisibleContacts(rows, {}, co) === rows, 'không đổi gì thì trả lại đúng mảng cũ (không vẽ lại)');

// --- clearContacts ---
const coSo = rows.map((m) => (m.id === 'B1' ? { ...m, so_dien_thoai: '0903', dia_chi: 'Huế' } : m));
const xoa = clearContacts(coSo, new Set(['B1']));
ok(xoa.find((m) => m.id === 'B1')!.so_dien_thoai === '' && xoa.find((m) => m.id === 'B1')!.dia_chi === '', 'ra khỏi phạm vi: bỏ hai ô đang giữ trên máy');
ok(clearContacts(rows, new Set(['B1'])) === rows && clearContacts(coSo, new Set()) === coSo, 'không có gì để bỏ thì trả lại mảng cũ');

console.log(`\n${pass} dat, ${fail} truot`);
if (fail > 0) process.exit(1);
