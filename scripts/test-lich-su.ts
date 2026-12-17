/**
 * Test phần xử lý bài "Lịch sử dòng họ" phía trình duyệt (src/utils/lichSu.ts):
 * tách tiêu đề / đoạn / gạch đầu dòng, chuẩn hóa, lưu ở bản chạy thử, câu báo lỗi.
 *
 * Chạy: node scripts/run-tests.mjs lich-su
 */
import {
  LICH_SU_GOI_Y,
  LICH_SU_MAX,
  LICH_SU_SO_BAN,
  LOCAL_HISTORY_KEY,
  describeSaved,
  historyErrorMessage,
  loadLocalHistory,
  loadLocalVersions,
  normalizeHistory,
  parseHistory,
  saveLocalHistory,
} from '../src/utils/lichSu';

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
const show = (v: unknown): string => JSON.stringify(v);

// 1. Tách khối
let blocks = parseHistory('# Nguồn gốc\nCụ tổ về đây năm 1780.\nDựng nhà ở xóm Đông.\n\nĐoạn hai.');
check(
  'tiêu đề + đoạn nhiều dòng + đoạn mới sau dòng trống',
  show(blocks) ===
    show([
      { kind: 'heading', text: 'Nguồn gốc' },
      { kind: 'paragraph', lines: ['Cụ tổ về đây năm 1780.', 'Dựng nhà ở xóm Đông.'] },
      { kind: 'paragraph', lines: ['Đoạn hai.'] },
    ]),
  show(blocks),
);

blocks = parseHistory('Mở đầu:\n- Một\n* Hai\n• Ba\nKết.');
check(
  'gạch đầu dòng bằng -, *, • gom thành một danh sách, chữ sau danh sách là đoạn mới',
  show(blocks) ===
    show([
      { kind: 'paragraph', lines: ['Mở đầu:'] },
      { kind: 'list', items: ['Một', 'Hai', 'Ba'] },
      { kind: 'paragraph', lines: ['Kết.'] },
    ]),
  show(blocks),
);

blocks = parseHistory('## Tiêu đề phụ\n#\n   \n-không cách\n- có cách');
check(
  '"##" vẫn là tiêu đề; "#" trống bị bỏ; "-" dính chữ không phải gạch đầu dòng',
  show(blocks) ===
    show([
      { kind: 'heading', text: 'Tiêu đề phụ' },
      { kind: 'paragraph', lines: ['-không cách'] },
      { kind: 'list', items: ['có cách'] },
    ]),
  show(blocks),
);

blocks = parseHistory('<script>alert(1)</script>\n# <b>đậm</b>');
check(
  'thẻ HTML giữ nguyên là chữ (React tự thoát ký tự khi hiển thị)',
  blocks[0].kind === 'paragraph' && blocks[0].lines[0] === '<script>alert(1)</script>' && blocks[1].kind === 'heading',
);

check('bài trống: không có khối nào', parseHistory('  \r\n \n').length === 0);
check('xuống dòng Windows (\\r\\n) đọc như \\n', parseHistory('a\r\nb')[0]?.kind === 'paragraph');

const tpl = parseHistory(LICH_SU_GOI_Y);
check('dàn ý gợi ý có 6 mục tiêu đề', tpl.filter((b) => b.kind === 'heading').length === 6, show(tpl));
check('dàn ý gợi ý ngắn hơn giới hạn', LICH_SU_GOI_Y.length < LICH_SU_MAX);

// 2. Chuẩn hóa giống máy chủ
check('bỏ khoảng trắng cuối bài, đổi \\r\\n', normalizeHistory('a\r\nb  \n\n') === 'a\nb');
check('giữ khoảng trắng đầu bài', normalizeHistory('  a') === '  a');

// 3. Bản chạy thử
const mem = new Map<string, string>();
const storage = {
  getItem: (k: string) => mem.get(k) ?? null,
  setItem: (k: string, v: string) => void mem.set(k, v),
};
check('chưa lưu gì: bài trống', loadLocalHistory(storage).noi_dung === '' && loadLocalVersions(storage).length === 0);
saveLocalHistory(storage, '   ', 'Bạn');
check('lưu bài trống khi chưa có bài: không thêm bản', loadLocalVersions(storage).length === 0);
const first = saveLocalHistory(storage, 'Bài một\r\n', 'Bạn', new Date('2026-12-18T02:00:00Z'));
check('lưu được, chuẩn hóa nội dung', first.noi_dung === 'Bài một' && first.luu_boi === 'Bạn' && first.id === 1);
saveLocalHistory(storage, 'Bài một  ', 'Bạn');
check('lưu y nguyên: không thêm bản', loadLocalVersions(storage).length === 1);
for (let i = 2; i <= 40; i += 1) saveLocalHistory(storage, `Bài ${i}`, 'Bạn');
const local = loadLocalVersions(storage);
check(`chỉ giữ ${LICH_SU_SO_BAN} bản, mới nhất trước`, local.length === LICH_SU_SO_BAN && local[0].noi_dung === 'Bài 40', show(local.length));
check('bài đang dùng là bản mới nhất', loadLocalHistory(storage).noi_dung === 'Bài 40');
let threw = '';
try {
  saveLocalHistory(storage, 'x'.repeat(LICH_SU_MAX + 1), 'Bạn');
} catch (e) {
  threw = e instanceof Error ? e.message : String(e);
}
check('bài quá dài bị từ chối ở bản chạy thử', /dài quá/.test(threw), threw);
mem.set(LOCAL_HISTORY_KEY, '{hỏng');
check('dữ liệu trong trình duyệt hỏng: coi như chưa có bài', loadLocalHistory(storage).noi_dung === '');

// 4. Câu báo lỗi
check('lỗi quyền sửa → câu tiếng Việt', historyErrorMessage('Chi Admin duoc sua lich su dong ho').startsWith('Chỉ Admin'));
check('lỗi dài quá → nêu giới hạn', /30\.000|30,000/.test(historyErrorMessage('Lich su dong ho dai qua 30000 ky tu')));
check(
  'máy chủ chưa có hàm → nhắc chạy lại schema.sql',
  /schema\.sql/.test(historyErrorMessage('Could not find the function public.family_history without parameters in the schema cache')),
);
check('mất mạng → báo kiểm tra mạng', /mạng/.test(historyErrorMessage('TypeError: Failed to fetch')));

// 5. Dòng "Cập nhật"
check(
  'dòng cập nhật có tên và ngày',
  describeSaved({ luu_boi: 'Trưởng họ', luu_luc: '2026-12-18T02:00:00Z' }) === 'Trưởng họ, 18/12/2026',
  describeSaved({ luu_boi: 'Trưởng họ', luu_luc: '2026-12-18T02:00:00Z' }),
);
check('ngày hỏng: chỉ còn tên', describeSaved({ luu_boi: 'A', luu_luc: 'không phải ngày' }) === 'A');

console.log(`\n${passed} đạt, ${failed} trượt`);
if (failed > 0) process.exit(1);
