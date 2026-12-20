// Test phía trình duyệt của đợt 20/12/2026:
//   - src/utils/tinHo.ts: quyền đăng, duyệt, sửa tin (giống database), tin
//     mới, mốc sau ngày mất (âm lịch, 49 ngày, 100 ngày, giỗ đầu), tin chép Zalo;
//   - src/utils/chuanBi.ts: số mâm, quyền báo số người, việc mẫu, chép phân công;
//   - src/utils/moPhan.ts: đường dẫn ảnh mộ (cùng mẫu database nhận);
//   - src/utils/tocUoc.ts: tách "Điều N.", đếm điều, lưu bản trên máy.
// Chạy: node scripts/run-tests.mjs tin-ho
import {
  canManageNews,
  canPostNews,
  canReviewNews,
  latestShownIso,
  mocTangLe,
  newsDraftError,
  newsErrorMessage,
  newsGoesDirect,
  newsShareText,
  newsToReview,
  sortNews,
  suggestTitle,
  toFamilyNews,
  unseenNews,
  EMPTY_NEWS_DRAFT,
  type FamilyNews,
  type NewsViewer,
} from '../src/utils/tinHo';
import {
  assignmentText,
  canManageRsvp,
  canRecordForOthers,
  canRsvp,
  eventPrepOpen,
  inviteText,
  missingTemplateTasks,
  myRsvp,
  prepErrorMessage,
  rsvpCountError,
  rsvpTotals,
  soMam,
  toEventRsvp,
  toEventTask,
  VIEC_MAU,
} from '../src/utils/chuanBi';
import { normalizeEvent } from '../src/utils/suKien';
import { graveErrorMessage, graveHasContent, gravePhotoPath, toMemberGrave } from '../src/utils/moPhan';
import {
  LOCAL_RULES_KEY,
  TOC_UOC_MAU,
  demDieu,
  laChuong,
  loadLocalRulesVersions,
  saveLocalRules,
  tachDieu,
  tocUocErrorMessage,
} from '../src/utils/tocUoc';

let pass = 0;
let fail = 0;
function check(name: string, cond: boolean, detail = '') {
  if (cond) {
    pass++;
    console.log(`OK   ${name}`);
  } else {
    fail++;
    console.log(`SAI  ${name}${detail ? `\n     ${detail}` : ''}`);
  }
}

const viewer = (p: Partial<NewsViewer>): NewsViewer => ({
  role: 'member',
  uid: 'u-mem',
  isShared: false,
  branchIds: new Set<string>(),
  ...p,
});
const admin = viewer({ role: 'admin', uid: 'u-adm' });
const tca = viewer({ role: 'truong_chi', uid: 'u-tca', branchIds: new Set(['A1', 'A2']) });
const mem = viewer({ role: 'member', uid: 'u-mem' });
const shared = viewer({ role: 'member', uid: 'u-sh', isShared: true });
const guest = viewer({ role: 'guest', uid: '' });

const news = (p: Partial<FamilyNews>): FamilyNews =>
  toFamilyNews({
    id: 'n',
    loai: 'hieu',
    tieu_de: 'Tin',
    trang_thai: 'da_duyet',
    dang_boi_uid: 'u-x',
    dang_luc: '2026-12-01T00:00:00.000000+00:00',
    ...p,
  } as Record<string, unknown>);

// ---- Chuẩn hóa ----
const raw = toFamilyNews({ id: 'x', loai: 'la', trang_thai: 'gi', ngay: '', sua_luc: null });
check('tin: loại lạ thành "khác", trạng thái lạ thành đã duyệt, ngày rỗng thành null', raw.loai === 'khac' && raw.trang_thai === 'da_duyet' && raw.ngay === null);

// ---- Quyền đăng, duyệt (giống save_family_news, approve_family_news) ----
check('đăng tin: thành viên, trưởng chi, Admin được; dùng chung, khách không', canPostNews(mem) && canPostNews(tca) && canPostNews(admin) && !canPostNews(shared) && !canPostNews(guest));
check('Admin đăng: hiện ngay', newsGoesDirect(admin, 'B9'));
check('trưởng chi đăng về người trong chi hoặc không gắn người: hiện ngay', newsGoesDirect(tca, 'A1') && newsGoesDirect(tca, ''));
check('trưởng chi đăng về người chi khác: chờ duyệt', !newsGoesDirect(tca, 'B9'));
check('thành viên đăng: luôn chờ duyệt', !newsGoesDirect(mem, ''));

const pendingA = news({ id: 'p1', trang_thai: 'cho_duyet', member_id: 'A1', dang_boi_uid: 'u-mem', dang_boi_member: 'Z9' });
const pendingSenderA = news({ id: 'p2', trang_thai: 'cho_duyet', member_id: '', dang_boi_uid: 'u-o', dang_boi_member: 'A2' });
const pendingB = news({ id: 'p3', trang_thai: 'cho_duyet', member_id: 'B1', dang_boi_uid: 'u-o', dang_boi_member: 'B2' });
check('trưởng chi duyệt tin về người trong chi', canReviewNews(pendingA, tca));
check('trưởng chi duyệt tin do người trong chi gửi', canReviewNews(pendingSenderA, tca));
check('trưởng chi không duyệt tin chi khác', !canReviewNews(pendingB, tca));
check('Admin duyệt mọi tin chờ; tin đã duyệt thì không duyệt nữa', canReviewNews(pendingB, admin) && !canReviewNews(news({}), admin));
check('tài khoản dùng chung không duyệt', !canReviewNews(pendingB, viewer({ role: 'admin', isShared: true })));
const pendingOwn = news({ id: 'p4', trang_thai: 'cho_duyet', member_id: 'B1', dang_boi_uid: 'u-tca', dang_boi_member: 'A1' });
check('trưởng chi không tự duyệt tin mình gửi về người chi khác; Admin duyệt được', !canReviewNews(pendingOwn, tca) && canReviewNews(pendingOwn, admin));
check('danh sách chờ mình duyệt', newsToReview([pendingA, pendingSenderA, pendingB], tca).length === 2);

// ---- Sửa, xóa (giống can_manage_news) ----
check('thành viên sửa tin mình khi còn chờ duyệt', canManageNews(pendingA, mem));
check('thành viên không sửa tin mình đã được duyệt', !canManageNews(news({ dang_boi_uid: 'u-mem' }), mem));
check('trưởng chi sửa tin mình đã hiện', canManageNews(news({ dang_boi_uid: 'u-tca', member_id: 'B1' }), tca));
check('trưởng chi sửa tin về người trong chi (người khác đăng)', canManageNews(news({ member_id: 'A2' }), tca));
check('trưởng chi không sửa tin chi khác', !canManageNews(news({ member_id: 'B1', dang_boi_member: 'B2' }), tca));
check('Admin sửa mọi tin; khách không', canManageNews(pendingB, admin) && !canManageNews(pendingB, guest));

// ---- Sắp xếp, tin mới ----
const older = news({ id: 'o', dang_luc: '2026-11-01T00:00:00+00:00' });
const newer = news({ id: 'w', dang_luc: '2026-12-10T08:00:00.123456+00:00' });
check('tin chờ mình duyệt lên đầu, rồi mới trước cũ sau', sortNews([older, newer, pendingA], tca).map((n) => n.id).join(',') === 'p1,w,o');
const now = Date.parse('2026-12-20T00:00:00Z');
check('chưa mở lần nào: chỉ báo tin 30 ngày gần đây', unseenNews([older, newer], '', 'u-mem', now).map((n) => n.id).join(',') === 'w');
check('đã xem tới 5/12: chỉ tin sau đó là mới', unseenNews([older, newer], '2026-12-05T00:00:00.000Z', 'u-mem', now).length === 1);
check('tin chính mình đăng không tính là mới', unseenNews([news({ dang_boi_uid: 'u-mem', dang_luc: '2026-12-19T00:00:00Z' })], '', 'u-mem', now).length === 0);
check('tin chờ duyệt không tính là mới', unseenNews([pendingB], '', 'u-mem', now).length === 0);
const approvedLate = news({ id: 'l', dang_luc: '2026-12-01T00:00:00Z', duyet_luc: '2026-12-18T00:00:00Z' });
check('tin gửi từ trước nhưng mới được duyệt: tính là mới', unseenNews([approvedLate], '2026-12-10T00:00:00.000Z', 'u-mem', now).length === 1);
const seen = latestShownIso([older, newer, approvedLate, pendingB], '');
check('mốc đã xem = tin hiện muộn nhất', seen === '2026-12-18T00:00:00.000Z', seen);
check('đánh dấu đã xem xong thì hết tin mới (kể cả giờ micro giây)', unseenNews([older, newer, approvedLate], latestShownIso([newer], ''), 'u-mem', now).length === 1 &&
  unseenNews([newer], latestShownIso([newer], ''), 'u-mem', now).length === 0);

// ---- Kiểm trước khi gửi ----
const d = { ...EMPTY_NEWS_DRAFT, tieu_de: 'Tin buồn', ngay: '2026-12-20' };
check('tin hợp lệ', newsDraftError(d, '2026-12-20') === '');
check('thiếu tiêu đề', newsDraftError({ ...d, tieu_de: '  ' }, '2026-12-20').includes('tiêu đề'));
check('ngày mất sau hôm nay bị chặn', newsDraftError({ ...d, ngay: '2026-12-21' }, '2026-12-20').includes('sau hôm nay'));
check('ngày cưới sắp tới thì được', newsDraftError({ ...d, loai: 'cuoi', ngay: '2027-03-01' }, '2026-12-20') === '');
check('ngày quá một năm tới bị chặn', newsDraftError({ ...d, loai: 'cuoi', ngay: '2028-01-01' }, '2026-12-20') !== '');
check('ngày trước 1900 bị chặn', newsDraftError({ ...d, ngay: '1899-12-31' }, '2026-12-20') !== '');
check('tiêu đề gợi ý theo giới tính', suggestTitle('hieu', { ho_ten: 'Nguyễn Thị B', gioi_tinh: 'Nu' }) === 'Tin buồn: Bà Nguyễn Thị B từ trần' &&
  suggestTitle('hieu', { ho_ten: 'Nguyễn Văn A', gioi_tinh: 'Nam' }).startsWith('Tin buồn: Ông'));
check('lỗi tự duyệt tin ra tiếng Việt', newsErrorMessage('Khong tu duyet tin minh gui').includes('không tự duyệt'));
check('lỗi database ra tiếng Việt', newsErrorMessage('Ban da gui 20 tin dang cho duyet, hay doi').includes('20 tin') &&
  newsErrorMessage('relation "public.family_news" does not exist').includes('schema.sql'));

// ---- Mốc sau ngày mất ----
const m1 = mocTangLe('2026-12-20');
check('20/12/2026 là 12/11 năm Bính Ngọ', m1?.gioAm === '12/11' && m1.amLichText === 'ngày 12 tháng Mười Một năm Bính Ngọ', JSON.stringify(m1));
check('49 ngày, 100 ngày tính cả ngày mất', m1?.ngay49.day === 6 && m1.ngay49.month === 2 && m1.ngay49.year === 2027 &&
  m1.ngay100.day === 29 && m1.ngay100.month === 3);
check('giỗ đầu 12/11 Đinh Mùi = 9/12/2027', m1?.gioDau?.day === 9 && m1.gioDau.month === 12 && m1.gioDau.year === 2027);
const m2 = mocTangLe('2023-04-15');
check('mất tháng nhuận: ghi "(nhuận)", giỗ làm vào tháng thường', m2?.amLich.leap === true && m2.gioAm === '25/2' &&
  m2.gioDau?.day === 3 && m2.gioDau.month === 4 && m2.gioDau.year === 2024);
const m3 = mocTangLe('2024-02-09');
check('mất 30 tháng Chạp, năm sau tháng Chạp thiếu: giỗ đầu lùi về 29', m3?.gioAm === '30/12' && m3.gioDau?.day === 28 && m3.gioDau.month === 1 && m3.gioDau.year === 2025);
check('ngày sai thì không tính', mocTangLe('2026-02-30') === null && mocTangLe('') === null);

const share = newsShareText(
  { loai: 'hieu', tieu_de: 'Tin buồn: Ông A từ trần', noi_dung: 'Hưởng thọ 86 tuổi.', ngay: '2026-12-20', thoi_gian: 'Đưa tang 7 giờ', dia_diem: 'Nhà riêng' },
  'Nguyễn',
);
check('tin buồn chép Zalo: đầu tin, ngày âm, lễ tang, lời kính báo', share.startsWith('TIN BUỒN\n') &&
  share.includes('Mất ngày 20/12/2026 (tức ngày 12 tháng Mười Một năm Bính Ngọ).') &&
  share.includes('Lễ tang: Đưa tang 7 giờ') && share.endsWith('Họ Nguyễn kính báo.'), share);
const vui = newsShareText({ loai: 'cuoi', tieu_de: 'Mừng đám cưới', noi_dung: '', ngay: '2027-01-10', thoi_gian: '', dia_diem: '' }, '');
check('tin cưới chép Zalo', vui.startsWith('TIN VUI: ĐÁM CƯỚI') && vui.includes('Ngày cưới: 10/01/2027.') && vui.endsWith('Cả họ xin chung vui.'), vui);

// ---- Chuẩn bị sự kiện ----
check('số mâm: 20 lớn + 4 trẻ, 6 người/mâm = ceil(22/6) = 4', soMam(20, 4, 6) === 4);
check('số mâm: chưa ai báo = 0; vừa đủ không làm tròn thêm', soMam(0, 0, 6) === 0 && soMam(12, 0, 6) === 2 && soMam(13, 0, 6) === 3);
check('số mâm: số người/mâm lạ thì kẹp 2–20', soMam(10, 0, 1) === 5 && soMam(40, 0, 99) === 2);
const ev = (p: Record<string, unknown>) => normalizeEvent({ id: 'e1', loai: 'gio_to', ten: 'Giỗ Tổ 2027', ...p });
check('sự kiện: số người/mâm mặc định 6, giữ giá trị hợp lệ', ev({}).nguoi_moi_mam === 6 && ev({ nguoi_moi_mam: 10 }).nguoi_moi_mam === 10 && ev({ nguoi_moi_mam: 50 }).nguoi_moi_mam === 6);
check('chuẩn bị: sự kiện sắp tới thì có', eventPrepOpen(ev({ ngay: '2027-03-10', nam: 2027 }), '2026-12-20'));
check('chuẩn bị: qua 7 ngày vẫn còn, qua 8 ngày thì ẩn', eventPrepOpen(ev({ ngay: '2026-12-13' }), '2026-12-20') && !eventPrepOpen(ev({ ngay: '2026-12-12' }), '2026-12-20'));
check('chuẩn bị: album tư liệu không có', !eventPrepOpen(ev({ loai: 'tu_lieu', ngay: '2027-01-01' }), '2026-12-20'));
check('chuẩn bị: chỉ có năm, năm chưa qua thì có', eventPrepOpen(ev({ nam: 2026 }), '2026-12-20') && !eventPrepOpen(ev({ nam: 2025 }), '2026-12-20'));

const r = (p: Record<string, unknown>) => toEventRsvp({ id: 'r', event_id: 'e1', ten: 'Nhà A', nguoi_lon: 2, tre_em: 1, ...p });
const rows = [r({ id: 'r1', user_id: 'u-mem' }), r({ id: 'r2', user_id: null, ghi_boi_uid: 'u-tca', member_id: 'B1', nguoi_lon: 5, tre_em: 0 }), r({ id: 'r3', user_id: 'u-o', member_id: 'A1', nguoi_lon: 3 })];
const tot = rsvpTotals(rows);
check('tổng số người', tot.nha === 3 && tot.lon === 10 && tot.tre === 2);
check('dòng của mình', myRsvp(rows, 'u-mem')?.id === 'r1' && myRsvp(rows, '') === undefined);
check('quyền báo: dùng chung, khách không báo; chỉ Admin, trưởng chi ghi hộ', canRsvp(mem) && !canRsvp(shared) && !canRsvp(guest) && canRecordForOthers(tca) && !canRecordForOthers(mem));
check('sửa dòng: thành viên chỉ dòng mình', canManageRsvp(rows[0], mem) && !canManageRsvp(rows[2], mem));
check('sửa dòng: trưởng chi sửa dòng mình ghi hộ và nhà trong chi, không sửa nhà chi khác', canManageRsvp(rows[1], tca) && canManageRsvp(rows[2], tca) &&
  !canManageRsvp(r({ user_id: 'u-o', member_id: 'B5' }), tca));
check('số người: ít nhất 1 khi ghi hộ, 0 được khi báo không về', rsvpCountError(0, 0, false) !== '' && rsvpCountError(0, 0, true) === '' && rsvpCountError(501, 0, true) !== '' && rsvpCountError(1.5, 0, true) !== '');
check('việc mẫu: bỏ việc đã có (so không dấu)', missingTemplateTasks([toEventTask({ viec: 'quet don, sua sang nha tho ho' })]).length === VIEC_MAU.length - 1);
const tasks = [toEventTask({ id: 't2', thu_tu: 2, viec: 'Làm cỗ', phu_trach: 'Chi Hai' }), toEventTask({ id: 't1', thu_tu: 1, viec: 'Sắm lễ', xong: true })];
const asg = assignmentText(ev({ ngay: '2027-03-10', nam: 2027, dia_diem: 'Nhà thờ họ' }), tasks, tot);
check('bảng phân công: đúng thứ tự, có số mâm, việc chưa có người', asg.includes('1. Sắm lễ: (chưa có người) ✓') && asg.includes('2. Làm cỗ: Chi Hai') &&
  asg.includes('Dự kiến 2 mâm (6 người một mâm)') && asg.startsWith('GIỖ TỔ'), asg);
check('lời mời có tên họ và cách báo', inviteText(ev({}), 'Nguyễn').startsWith('Kính mời con cháu họ Nguyễn') && inviteText(ev({}), '').includes('Sự kiện & Album'));
check('lỗi chuẩn bị ra tiếng Việt', prepErrorMessage('Tai khoan dung chung khong bao so nguoi duoc, nho truong chi ghi ho').includes('ghi hộ') &&
  prepErrorMessage('Could not find the function public.rsvp_family_event in the schema cache').includes('schema.sql'));

// ---- Ảnh mộ ----
const path = gravePhotoPath('P123', Date.parse('2026-12-20T00:00:00Z'), 0.5);
check('đường dẫn ảnh mộ đúng mẫu database nhận', /^P123\/mo-[A-Za-z0-9._-]+$/.test(path) && path.endsWith('.jpg'), path);
check('hai ảnh cùng lúc khác tên', gravePhotoPath('P1', 1, 0.1) !== gravePhotoPath('P1', 1, 0.2));
const g = toMemberGrave({ member_id: 'P1', noi_an_tang: 'Nghĩa trang', anh: ['P1/mo-a.jpg', 3, ''] });
check('mộ từ database cũ (chưa có cột ảnh) vẫn đọc được', toMemberGrave({ member_id: 'P1' }).anh.length === 0 && g.anh.join() === 'P1/mo-a.jpg');
check('mộ chỉ có ảnh vẫn là có thông tin', graveHasContent({ noi_an_tang: '', vi_tri: '', ghi_chu: '', anh: ['x'] }) &&
  !graveHasContent({ noi_an_tang: ' ', vi_tri: '', ghi_chu: '', anh: [] }));
check('lỗi ảnh mộ ra tiếng Việt', graveErrorMessage('Moi mo toi da 6 anh').includes('tối đa 6') && graveErrorMessage('Could not find the function public.set_grave_photos').includes('schema.sql'));

// ---- Tộc ước ----
check('tách "Điều 3." và "Điều 10a:"', tachDieu('Điều 3. Con cháu')?.dau === 'Điều 3.' && tachDieu('Điều 10a: Bổ sung')?.con === 'Bổ sung' && tachDieu('Chương I') === null);
check('dòng "Chương II. Hôn nhân" là tiêu đề chương; "Chương trình" thì không', laChuong('Chương II. Hôn nhân') && laChuong('chương 3: Quỹ họ') && !laChuong('Chương trình họp họ') && !laChuong('Chương dài'));
check('đếm điều trong bản mẫu = 10', demDieu(TOC_UOC_MAU) === 10, String(demDieu(TOC_UOC_MAU)));
check('bản mẫu có điều về hôn nhân trong họ', /Điều 9\..*kết hôn/i.test(TOC_UOC_MAU));
const store = new Map<string, string>();
const mem2 = { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v) };
const v1 = saveLocalRules(mem2, 'Điều 1. A\r\n', 'Họp họ 2026', 'Admin', new Date('2026-12-20T00:00:00Z'));
const v1b = saveLocalRules(mem2, 'Điều 1. A', 'Họp họ 2026', 'Admin');
saveLocalRules(mem2, 'Điều 1. B', '', 'Admin');
check('lưu tộc ước trên máy: không tạo bản trùng, bản mới lên đầu', v1.id === 1 && v1b.id === 1 && loadLocalRulesVersions(mem2).length === 2 && loadLocalRulesVersions(mem2)[0].noi_dung === 'Điều 1. B');
store.set(LOCAL_RULES_KEY, 'hỏng');
check('dữ liệu trên máy hỏng thì coi như chưa có', loadLocalRulesVersions(mem2).length === 0);
let threw = '';
try {
  saveLocalRules(mem2, 'x'.repeat(20001), '', 'Admin');
} catch (e) {
  threw = e instanceof Error ? e.message : '';
}
check('tộc ước quá dài bị chặn', threw !== '' && threw === tocUocErrorMessage('dai qua'));

console.log(`\n${pass} đạt, ${fail} trượt`);
if (fail > 0) process.exit(1);
