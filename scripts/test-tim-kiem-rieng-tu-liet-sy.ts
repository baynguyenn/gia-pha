// Test 3 lỗi sửa ngày 17/12/2026:
// 1. Tìm không dấu (src/utils/textSearch.ts) dùng cho mọi ô tìm.
// 2. Quyền xem SĐT/địa chỉ (canViewPrivateFields trong src/utils/branchScope.ts)
//    và các chỗ giao diện phải dùng nó.
// 3. Nhận diện liệt sỹ dùng chung (isMartyr trong src/utils/dataRules.mjs).
import { readFileSync } from 'node:fs';
import { foldVietnamese, matchesSearch, matchesWords, searchWords } from '../src/utils/textSearch';
import { canViewPrivateFields, foldVietnamese as foldFromBranchScope } from '../src/utils/branchScope';
import { computeDataStats, isMartyr } from '../src/utils/dataRules.mjs';
import { parseMembersCsv } from '../src/utils/csv';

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

// ---- 1. Tìm không dấu ------------------------------------------------------
ok(foldVietnamese('NGUYỄN VĂN ĐỨC') === 'nguyen van duc', 'bo dau, chu thuong, d/D');
ok(foldFromBranchScope === foldVietnamese, 'branchScope dung chung ham bo dau');
ok(searchWords('  Văn   Thọ ').join('|') === 'van|tho', 'tach tu da bo dau');
ok(searchWords('   ').length === 0, 'khong go gi thi khong co tu');
ok(matchesSearch('nguyen van tho', 'NGUYỄN VĂN THỌ'), 'go khong dau ra ten co dau');
ok(matchesSearch('Nguyễn Thọ', 'NGUYỄN VĂN THỌ'), 'go co dau, bo tu giua van ra');
ok(matchesSearch('tho nguyen', 'NGUYỄN VĂN THỌ'), 'thu tu tu khong quan trong');
ok(!matchesSearch('nguyen van binh', 'NGUYỄN VĂN THỌ'), 'thieu mot tu thi khong ra');
ok(matchesSearch('an', 'NGUYỄN VĂN THỌ'), 'tu go la mot phan cua tu (an trong van) van khop nhu cu');
ok(matchesSearch('', 'bat ky'), 'o tim rong thi khop het');
ok(matchesSearch('d6_002', 'MẪU VĂN THỌ', 'D6_002'), 'tim theo ma');
ok(matchesSearch('13/1', 'X', '13/1'), 'tim theo ngay gio');
ok(matchesSearch('tho 1911', 'MẪU VĂN THỌ', '1911'), 'tu nam o cac o khac nhau van khop');
ok(matchesWords('mau van tho', []), 'khong co tu thi khop');

// Các ô tìm trong giao diện không còn so khớp có dấu kiểu cũ.
const searchFiles = [
  'src/App.tsx',
  'src/components/KinshipModal.tsx',
  'src/components/ConfirmationListModal.tsx',
  'src/components/ConfirmationPage.tsx',
  'src/components/LunarCalendarModal.tsx',
  'src/components/AdminBranchEditorTab.tsx',
];
for (const f of searchFiles) {
  const src = readFileSync(f, 'utf8');
  ok(!/toLocaleLowerCase\('vi-VN'\)\.includes\(/.test(src), `${f}: khong con tim co dau kieu cu`);
}

// ---- 2. Quyền xem SĐT / địa chỉ -------------------------------------------
const none = new Set<string>();
const branch = new Set(['A', 'A1', 'A2']);
ok(canViewPrivateFields({ isAdmin: true, branchIds: none, linkedMemberId: '' }, 'X'), 'Admin xem moi nguoi');
ok(canViewPrivateFields({ isAdmin: false, branchIds: branch, linkedMemberId: '' }, 'A1'), 'truong chi xem nguoi trong chi');
ok(!canViewPrivateFields({ isAdmin: false, branchIds: branch, linkedMemberId: '' }, 'B1'), 'truong chi khong xem ngoai chi');
ok(canViewPrivateFields({ isAdmin: false, branchIds: none, linkedMemberId: 'B1' }, 'B1'), 'thanh vien xem chinh minh');
ok(!canViewPrivateFields({ isAdmin: false, branchIds: none, linkedMemberId: 'B1' }, 'B2'), 'thanh vien khong xem nguoi khac');
ok(!canViewPrivateFields({ isAdmin: false, branchIds: none, linkedMemberId: '' }, 'B1'), 'chua gan nguoi thi khong xem ai');
ok(!canViewPrivateFields({ isAdmin: false, branchIds: none, linkedMemberId: '' }, ''), 'ma rong khong khop tai khoan chua gan');

const drawer = readFileSync('src/components/MemberDetailDrawer.tsx', 'utf8');
ok(/\{canViewPrivate && \(\s*<>\s*<InfoItem label="Địa chỉ"/.test(drawer), 'the chi tiet: dia chi, SDT nam trong dieu kien canViewPrivate');
ok(/hiddenFields=\{canViewPrivate \? undefined : PRIVATE_FIELDS\}/.test(drawer), 'the chi tiet: lich su sua an SDT/dia chi');
const app = readFileSync('src/App.tsx', 'utf8');
ok(/canViewPrivate=\{selectedMember \? store\.canViewPrivate\(selectedMember\.id\) : false\}/.test(app), 'App truyen quyen xem cho the chi tiet');
ok(/hidePrivateFields=\{\s*proposalState\.member \? !store\.canViewPrivate\(proposalState\.member\.id\) : true\s*\}/.test(app), 'form de xuat an SDT/dia chi khi khong duoc xem');
ok(/canViewPrivate\(it\.m\.id\) \? ` \$\{it\.address\}` : ''/.test(app), 'tim kiem: dia chi chi tim duoc khi duoc xem');
const proposal = readFileSync('src/components/ProposalModal.tsx', 'utf8');
ok(/hidePrivateFields && mode === 'edit'/.test(proposal), 'them nguoi moi van nhap duoc SDT/dia chi');

// Phía database (migration 100 mục 11): app đọc members qua list_members(),
// không gửi đè SĐT / địa chỉ mình không biết, giữ giá trị khi có bản tin
// realtime, và nạp dữ liệu mẫu qua save_members thay vì upsert thẳng bảng.
const store = readFileSync('src/hooks/useGenealogyStore.ts', 'utf8');
ok(/supabase\.rpc\('list_members'/.test(store), 'store doc members qua list_members');
ok((store.match(/from\('members'\)\.select\('\*'\)/g) ?? []).length === 1,
  "store chi con mot cho doc thang 'select *' (lui ve khi chua chay migration)");
ok(/expected !== null && privateHiddenIdsRef\.current\.has\(m\.id\)/.test(store),
  'luu nguoi da co ma khong biet SDT thi khong gui hai cot nay');
ok(/so_dien_thoai: prev\[idx\]\.so_dien_thoai, dia_chi: prev\[idx\]\.dia_chi/.test(store),
  'ban tin realtime khong kem SDT thi giu gia tri dang co');
ok(/seedBundledCsvToSupabase[\s\S]{0,1200}select\('id, version'\)[\s\S]{0,600}expected,\s*\)/.test(store),
  'nap du lieu mau qua save_members (kem version may chu)');
const mig = readFileSync('supabase/migrations/100_tai_khoan_ca_nhan.sql', 'utf8');
ok(/revoke select on public\.members from authenticated/.test(mig) && /function public\.list_members/.test(mig),
  'migration thu quyen doc cot va co list_members');

// ---- 3. Liệt sỹ --------------------------------------------------------------
const martyr = (ghi_chu: string, giai_thuong = '') => isMartyr({ ghi_chu, giai_thuong });
ok(martyr('LIỆT SỸ (dữ liệu giả) — con vợ hai, không có con'), 'chu hoa trong ghi chu (kieu cu)');
ok(martyr('', 'Liệt sỹ'), 'o danh hieu, chu thuong');
ok(martyr('', 'LIỆT SĨ'), 'viet "si" chu i');
ok(martyr('liet sy'), 'khong dau');
ok(martyr('Được công nhận liệt sỹ năm 1975'), '"cong nhan liet sy" van tinh');
ok(martyr('Không có con. Liệt sỹ năm 1968'), 'tu quan he o cau truoc khong tinh');
ok(martyr('Mộ liệt sỹ tại nghĩa trang huyện'), '"mo liet sy" van tinh');
ok(!martyr('Vợ liệt sỹ Nguyễn Văn A'), 'vo liet sy khong tinh');
ok(!martyr('Là con của liệt sỹ'), 'con cua liet sy khong tinh');
ok(!martyr('', 'Gia đình liệt sỹ'), 'gia dinh liet sy khong tinh');
ok(!martyr('Thân nhân liệt sỹ'), 'than nhan liet sy khong tinh');
ok(!martyr('Bị bại liệt sinh năm 1990'), '"liet sinh" khong tinh');
ok(!martyr(''), 'trong thi khong tinh');
ok(martyr('Vợ liệt sỹ A, bản thân cũng là liệt sỹ'), 'mot lan nhac la chinh nguoi do thi tinh');

// Mọi chỗ đếm/lọc/in dùng chung một hàm, không còn so chuỗi riêng.
for (const f of ['src/App.tsx', 'src/components/StatisticsModal.tsx', 'src/utils/printExport.ts']) {
  const src = readFileSync(f, 'utf8');
  ok(!src.includes("'LIỆT SỸ'") && !src.includes("'LIỆT SĨ'"), `${f}: khong con so chuoi LIET SY rieng`);
  ok(/import \{ isMartyr \} from '[./]+(utils\/)?dataRules\.mjs'/.test(src), `${f}: dung isMartyr chung`);
}

const sample = parseMembersCsv(readFileSync('data/gia-pha-mau.csv', 'utf8'));
ok(computeDataStats(sample).martyrs === sample.filter(isMartyr).length, 'R8 dem liet sy bang cung ham');
ok(sample.filter(isMartyr).length >= 1, 'du lieu mau co it nhat mot liet sy');

console.log(`\n${pass} dat, ${fail} truot`);
process.exit(fail ? 1 : 0);
