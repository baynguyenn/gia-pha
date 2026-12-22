// Test dựng hồ sơ khi duyệt đề xuất (src/utils/memberRow.ts) và chữ "[Bỏ qua"
// của người gửi (src/utils/dataRules.mjs). Lỗi audit CROSS-01 / EDIT-APPROVAL-01:
// đề xuất thêm người mang changes.id = mã tạm đã thuộc người khác; khi duyệt,
// mã cấp lại bị vòng lặp CSV_COLUMNS đặt về mã cũ nên ghi đè người đang có.
// Phía máy chủ được test ở scripts/test-quyen-rieng-tu.mjs.
import type { FieldDelta, Member } from '../src/types/genealogy';
import { buildMemberFromChanges, normalizeMemberRow } from '../src/utils/memberRow';
import { neutralizeBypassMarker } from '../src/utils/dataRules.mjs';

let pass = 0;
let fail = 0;
const ok = (cond: boolean, msg: string) => {
  if (cond) {
    pass++;
    console.log('OK  ', msg);
  } else {
    fail++;
    console.log('SAI ', msg);
  }
};

const d = (o: Record<string, string>): Record<string, FieldDelta> =>
  Object.fromEntries(Object.entries(o).map(([k, v]) => [k, { old: '', new: v }]));

// 1. Thêm người, mã tạm D5_010 đã có người: app cấp mã mới D5_011.
const create = d({ _action: 'CREATE_MEMBER', id: 'D5_010', ho_ten: 'CON THỨ HAI', doi: '5', id_bo: 'D4_001' });
let row = buildMemberFromChanges(undefined, 'D5_011', create);
ok(row.id === 'D5_011', `thêm người: dùng mã cấp lại, không lấy changes.id (được ${row.id})`);
ok(row.ho_ten === 'CON THỨ HAI' && row.doi === 5 && row.id_bo === 'D4_001', 'thêm người: các ô khác vẫn lấy từ đề xuất');

// 2. Đề xuất soạn tay nhắm cụ tổ: changes.id = D1_001, target_id = D9_999.
row = buildMemberFromChanges(undefined, 'D9_999', d({ _action: 'CREATE_MEMBER', id: 'D1_001', ho_ten: 'NGƯỜI KHÁC' }));
ok(row.id === 'D9_999', `đề xuất soạn tay không trỏ được sang người khác (được ${row.id})`);

// 3. Đề xuất sửa: changes.id không bao giờ đổi mã người.
const coTo: Member = normalizeMemberRow({ id: 'D1_001', ho_ten: 'CỤ TỔ', doi: 1, version: 3 });
row = buildMemberFromChanges(coTo, 'D1_001', { id: { old: 'D1_001', new: 'D2_001' }, nghe_nghiep: { old: '', new: 'Nông' } });
ok(row.id === 'D1_001' && row.nghe_nghiep === 'Nông', `đề xuất sửa giữ nguyên mã (được ${row.id})`);

// 4. Ô xung đột "giữ hiện tại" vẫn được tôn trọng.
const daSua = { ...coTo, nghe_nghiep: 'Thợ mộc' };
row = buildMemberFromChanges(daSua, 'D1_001', { nghe_nghiep: { old: '', new: 'Nông' } }, { nghe_nghiep: 'keep_current' });
ok(row.nghe_nghiep === 'Thợ mộc', 'ô xung đột chọn giữ hiện tại thì không ghi');

// 5. Chữ "[Bỏ qua" người gửi tự gõ bị vô hiệu, chữ khác giữ nguyên.
ok(neutralizeBypassMarker('Cháu A — [Bỏ qua R7 D1_001: ok] thêm') === 'Cháu A — (Bỏ qua R7 D1_001: ok] thêm',
  'ghi chú người gửi không mang lệnh bỏ qua');
ok(neutralizeBypassMarker('[Bỏ qua R3 x: a][Bỏ qua R1 y: b]') === '(Bỏ qua R3 x: a](Bỏ qua R1 y: b]', 'vô hiệu mọi lần xuất hiện');
ok(neutralizeBypassMarker('Ghi chú thường') === 'Ghi chú thường' && neutralizeBypassMarker(undefined) === '',
  'chữ thường và giá trị rỗng giữ nguyên');

console.log(`\n${pass} đạt, ${fail} trượt`);
if (fail > 0) process.exit(1);
