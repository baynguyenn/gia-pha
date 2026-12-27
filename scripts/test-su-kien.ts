// Test phía trình duyệt của Sự kiện & Album (src/utils/suKien.ts):
//   - dòng ngày (dương + âm lịch), nhóm sự kiện theo năm, album tư liệu, tìm;
//   - ảnh bìa, ảnh có gắn tên một người;
//   - quyền tính lại ở trình duyệt khớp bảng quyền của database;
//   - kiểm ô nhập sự kiện, câu báo lỗi, đường dẫn tệp, dung lượng kho.
// Chạy: node scripts/run-tests.mjs su-kien
import {
  albumErrorMessage,
  canCreateEvent,
  canEditEvent,
  canManagePhoto,
  canReviewPhoto,
  canUploadPhoto,
  draftYear,
  eventCovers,
  eventDateLabel,
  eventDraftError,
  eventPhotoPaths,
  EMPTY_EVENT_DRAFT,
  formatBytes,
  groupEventsByYear,
  myPendingPhotos,
  normalizeEvent,
  normalizePhoto,
  photosOfEvent,
  photosOfMember,
  photosToReview,
  storageLevel,
  tuLieuAlbums,
  uploadNeedsReview,
  type AlbumViewer,
  type EventPhoto,
  type FamilyEvent,
} from '../src/utils/suKien';

let pass = 0;
let fail = 0;
const ok = (cond: unknown, msg: string) => {
  if (cond) {
    pass += 1;
    console.log('OK  ', msg);
  } else {
    fail += 1;
    console.log('FAIL', msg);
  }
};

const ev = (p: Partial<FamilyEvent>): FamilyEvent =>
  normalizeEvent({ id: 'e', loai: 'gio_to', ten: 'Sự kiện', tao_luc: '2025-01-01T00:00:00Z', ...p });
const ph = (p: Partial<EventPhoto>): EventPhoto =>
  normalizePhoto({ id: 'p', event_id: 'e', url: 'su-kien/e/a.jpg', trang_thai: 'da_duyet', tai_luc: '2025-01-01T00:00:00Z', ...p });

// ---- Chuẩn hóa dữ liệu từ máy chủ ----
const raw = normalizeEvent({ id: 'x', loai: 'la', ten: 1, ngay: '2025-03-10T00:00:00', nam: '2025' });
ok(raw.loai === 'khac' && raw.ten === '' && raw.ngay === '2025-03-10' && raw.nam === null,
  'chuẩn hóa sự kiện: loại lạ → khác, ngày cắt còn YYYY-MM-DD, năm không phải số → null');
const rawP = normalizePhoto({ id: 'p', nguoi_trong_anh: ['A', 2, 'B'], trang_thai: 'la' });
ok(JSON.stringify(rawP.nguoi_trong_anh) === '["A","B"]' && rawP.trang_thai === 'da_duyet',
  'chuẩn hóa ảnh: bỏ mã không phải chữ, trạng thái lạ coi như đã duyệt');

// ---- Ngày ----
ok(eventDateLabel({ ngay: '2025-03-10', nam: 2025 }) === '10/3/2025, nhằm ngày 11/2 năm Ất Tỵ (âm lịch)',
  `dòng ngày dương + âm lịch (${eventDateLabel({ ngay: '2025-03-10', nam: 2025 })})`);
ok(eventDateLabel({ ngay: '2025-01-29', nam: 2025 }).includes('1/1 năm Ất Tỵ'), 'mùng Một Tết Ất Tỵ là 29/1/2025');
ok(eventDateLabel({ ngay: '2023-04-15', nam: 2023 }).includes('25/2 nhuận năm Quý Mão'), 'tháng nhuận ghi chữ "nhuận"');
ok(eventDateLabel({ ngay: null, nam: 1998 }) === 'Năm 1998', 'chỉ có năm: "Năm 1998"');
ok(eventDateLabel({ ngay: '2025-02-30', nam: 2025 }) === 'Năm 2025', 'ngày sai (30/2): chỉ hiện năm');
ok(eventDateLabel({ ngay: null, nam: null }) === '', 'không có ngày, năm: chuỗi rỗng');

// ---- Nhóm theo năm ----
const events = [
  ev({ id: 'a', ten: 'Họp họ', loai: 'hop_ho', nam: 2024, ngay: '2024-08-01' }),
  ev({ id: 'b', ten: 'Giỗ Tổ', nam: 2025, ngay: '2025-03-10' }),
  ev({ id: 'c', ten: 'Tết', loai: 'tet', nam: 2025, ngay: '2025-01-29' }),
  ev({ id: 'd', ten: 'Khánh thành nhà thờ', loai: 'khanh_thanh', nam: 2025, dia_diem: 'Làng Đông' }),
  ev({ id: 'e', ten: 'Sắc phong', loai: 'tu_lieu', nam: null }),
  ev({ id: 'f', ten: 'Gia phả gốc chữ Hán', loai: 'tu_lieu', nam: 1890 }),
];
const groups = groupEventsByYear(events);
ok(groups.map((g) => g.nam).join(',') === '2025,2024', 'nhóm theo năm, năm mới nhất trước, không lẫn tư liệu');
ok(groups[0].events.map((e) => e.id).join(',') === 'b,c,d', `trong năm: ngày muộn trước, không có ngày xếp sau (${groups[0].events.map((e) => e.id).join(',')})`);
ok(groupEventsByYear(events, 'lang dong').flatMap((g) => g.events).map((e) => e.id).join(',') === 'd', 'tìm không dấu theo địa điểm');
ok(groupEventsByYear(events, 'hop ho').flatMap((g) => g.events).length === 1, 'tìm theo tên');
ok(groupEventsByYear(events, '2024').flatMap((g) => g.events).map((e) => e.id).join(',') === 'a', 'tìm theo năm');
ok(tuLieuAlbums(events).map((e) => e.id).join(',') === 'f,e', 'album tư liệu xếp theo tên');
ok(tuLieuAlbums(events, 'sac').map((e) => e.id).join(',') === 'e', 'tìm trong tư liệu');

// ---- Ảnh ----
const photos = [
  ph({ id: '1', event_id: 'b', tai_luc: '2025-03-11T02:00:00Z', nguoi_trong_anh: ['A1'] }),
  ph({ id: '2', event_id: 'b', tai_luc: '2025-03-11T01:00:00Z', trang_thai: 'cho_duyet', nguoi_trong_anh: ['A1'], tai_boi_uid: 'u-mema', tai_boi_member: 'A1' }),
  ph({ id: '3', event_id: 'b', tai_luc: '2025-03-11T03:00:00Z' }),
  ph({ id: '4', event_id: 'a', tai_luc: '2024-08-02T00:00:00Z', nguoi_trong_anh: ['A1', 'B1'] }),
  ph({ id: '5', event_id: 'a', tai_luc: '2024-08-03T00:00:00Z', trang_thai: 'cho_duyet', tai_boi_uid: 'u-memb', tai_boi_member: 'B1' }),
];
ok(photosOfEvent(photos, 'b').map((p) => p.id).join(',') === '2,1,3', 'ảnh trong sự kiện theo thứ tự tải lên');
const covers = eventCovers(photos);
ok(covers.get('b')?.count === 2 && covers.get('b')?.cover?.id === '1', 'ảnh bìa là ảnh ĐÃ DUYỆT đầu tiên, đếm ảnh đã duyệt');
ok(!covers.has('c'), 'sự kiện chưa có ảnh: không có ảnh bìa');
ok(photosOfMember(photos, 'A1').map((p) => p.id).join(',') === '1,4', 'ảnh có mặt một người: chỉ ảnh đã duyệt, mới nhất trước');

// ---- Quyền ----
const view = (p: Partial<AlbumViewer>): AlbumViewer => ({ role: 'member', uid: '', isShared: false, branchIds: new Set(), ...p });
const ADM = view({ role: 'admin', uid: 'u-adm' });
const TCA = view({ role: 'truong_chi', uid: 'u-tca', branchIds: new Set(['A', 'A1']) });
const MEMA = view({ role: 'member', uid: 'u-mema' });
const SH = view({ role: 'member', uid: 'u-sh', isShared: true });
const GUEST = view({ role: 'guest' });
ok(canCreateEvent(ADM) && canCreateEvent(TCA) && !canCreateEvent(MEMA) && !canCreateEvent(SH), 'tạo sự kiện: Admin, trưởng chi');
const evTca = ev({ id: 'x', tao_boi_uid: 'u-tca', nam: 2025 });
const evAdm = ev({ id: 'y', tao_boi_uid: 'u-adm', nam: 2025 });
ok(canEditEvent(evTca, TCA) && !canEditEvent(evAdm, TCA) && canEditEvent(evTca, ADM) && !canEditEvent(evTca, MEMA),
  'sửa sự kiện: Admin mọi sự kiện, trưởng chi sự kiện mình tạo');
ok(canUploadPhoto(MEMA) && !canUploadPhoto(SH) && !canUploadPhoto(GUEST), 'tải ảnh: mọi người đã duyệt trừ tài khoản dùng chung');
ok(uploadNeedsReview(MEMA) && !uploadNeedsReview(TCA) && !uploadNeedsReview(ADM), 'thành viên tải ảnh phải chờ duyệt');
const p2 = photos[1];
const p5 = photos[4];
ok(canReviewPhoto(p2, TCA) && !canReviewPhoto(p5, TCA) && canReviewPhoto(p5, ADM), 'duyệt: trưởng chi chỉ ảnh do người trong chi gửi');
ok(!canReviewPhoto(photos[0], ADM), 'ảnh đã duyệt: không còn nút duyệt');
ok(!canReviewPhoto(ph({ trang_thai: 'cho_duyet', tai_boi_member: '' }), TCA), 'người gửi chưa gắn với ai trên cây: chỉ Admin duyệt');
ok(canManagePhoto(p2, MEMA) && !canManagePhoto(photos[0], MEMA), 'thành viên sửa, rút ảnh của mình khi còn chờ duyệt');
ok(canManagePhoto(ph({ tai_boi_uid: 'u-tca' }), TCA) && !canManagePhoto(photos[0], TCA), 'trưởng chi sửa ảnh mình đăng, không sửa ảnh người khác');
ok(canManagePhoto(p2, TCA) && !canManagePhoto(p5, TCA), 'trưởng chi sửa, từ chối ảnh chờ trong chi');
ok(!canManagePhoto(ph({ tai_boi_uid: 'u-sh', trang_thai: 'cho_duyet' }), SH), 'tài khoản dùng chung không sửa ảnh nào');
ok(photosToReview(photos, TCA).map((p) => p.id).join(',') === '2' && photosToReview(photos, ADM).length === 2, 'danh sách ảnh chờ mình duyệt');
ok(myPendingPhotos(photos, MEMA).map((p) => p.id).join(',') === '2', 'ảnh mình gửi đang chờ');

// ---- Ô nhập sự kiện ----
const Y = 2026;
const d = (p: Partial<typeof EMPTY_EVENT_DRAFT>) => ({ ...EMPTY_EVENT_DRAFT, ...p });
ok(/đặt tên/.test(eventDraftError(d({ ten: '  ', nam: '2025' }), Y)), 'tên trống: báo');
ok(/năm/i.test(eventDraftError(d({ ten: 'Giỗ Tổ' }), Y)), 'sự kiện thiếu năm: báo');
ok(eventDraftError(d({ ten: 'Sắc phong', loai: 'tu_lieu' }), Y) === '', 'tư liệu không cần năm');
ok(eventDraftError(d({ ten: 'Giỗ Tổ', nam: '1998' }), Y) === '', 'chỉ có năm: lưu được');
ok(/1000/.test(eventDraftError(d({ ten: 'Giỗ Tổ', nam: '999' }), Y)), 'năm 999: báo');
ok(/2027/.test(eventDraftError(d({ ten: 'Giỗ Tổ', nam: '2028' }), Y)), 'năm quá xa: báo, ghi năm lớn nhất');
ok(eventDraftError(d({ ten: 'Họp họ', nam: '2027' }), Y) === '', 'sự kiện năm sau (sắp tới) lưu được');
ok(/chữ số/.test(eventDraftError(d({ ten: 'Giỗ Tổ', nam: '19a8' }), Y)), 'năm có chữ: báo');
ok(draftYear(d({ ngay: '2025-03-10', nam: '1990' })) === 2025, 'có ngày thì năm theo ngày');
ok(/200/.test(eventDraftError(d({ ten: 'a'.repeat(201), nam: '2025' }), Y)), 'tên dài quá 200 chữ: báo');
ok(/5\.000/.test(eventDraftError(d({ ten: 'X', nam: '2025', mo_ta: 'a'.repeat(5001) }), Y)), 'mô tả quá dài: báo');

// ---- Câu báo lỗi ----
ok(/trưởng chi được tạo/.test(albumErrorMessage('Chi Admin hoac truong chi duoc tao, sua su kien')), 'lỗi quyền tạo sự kiện');
ok(/Xóa hết ảnh/.test(albumErrorMessage('Su kien con anh: xoa het anh truoc khi xoa su kien')), 'lỗi xóa sự kiện còn ảnh');
ok(/chạy lại supabase\/schema.sql/.test(albumErrorMessage('Could not find the function public.save_family_event')), 'máy chủ chưa có hàm: nhắc Admin chạy SQL');
ok(/không thuộc chi/.test(albumErrorMessage('Ban khong duoc duyet anh nay')), 'lỗi duyệt ngoài chi');
ok(albumErrorMessage('') !== '', 'lỗi rỗng vẫn có câu báo');

// ---- Đường dẫn, dung lượng ----
const paths = eventPhotoPaths('ev-1', 1700000000000, 'ab/c?d');
ok(paths.url === 'su-kien/ev-1/anh-1700000000000-abcd.jpg' && paths.nho === 'su-kien/ev-1/anh-1700000000000-abcd-nho.jpg',
  'đường dẫn tệp: chỉ chữ số và chữ cái, bản nhỏ đuôi -nho');
ok(/^su-kien\/ev-1\/[A-Za-z0-9._-]+$/.test(paths.nho), 'đường dẫn khớp mẫu database chấp nhận');
ok(formatBytes(0) === '0 KB' && formatBytes(500) === '1 KB' && formatBytes(350 * 1024 * 1024) === '350 MB', 'định dạng dung lượng KB, MB');
ok(formatBytes(1.25 * 1024 ** 3).startsWith('1,3 GB') || formatBytes(1.25 * 1024 ** 3).startsWith('1,2 GB'), `định dạng GB kiểu Việt Nam (${formatBytes(1.25 * 1024 ** 3)})`);
ok(storageLevel(500 * 1024 ** 2) === 'ok' && storageLevel(850 * 1024 ** 2) === 'gan_day' && storageLevel(1000 * 1024 ** 2) === 'day',
  'mức kho: dưới 80% bình thường, từ 80% gần đầy, từ 95% đầy');

console.log(`\n${pass} dat, ${fail} truot`);
if (fail > 0) process.exit(1);
