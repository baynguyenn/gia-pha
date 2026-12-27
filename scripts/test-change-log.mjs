// Test logic thuần của nhật ký sửa (src/utils/changeLog.ts).
// Chạy: node scripts/test-change-log.mjs
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { transformSync } from 'esbuild';

const here = dirname(fileURLToPath(import.meta.url));
const src = readFileSync(join(here, '../src/utils/changeLog.ts'), 'utf8');
const typesSrc = readFileSync(join(here, '../src/types/genealogy.ts'), 'utf8');
const cellSrc = readFileSync(join(here, '../src/utils/csvCell.ts'), 'utf8');
const loaiConSrc = readFileSync(join(here, '../src/utils/loaiCon.ts'), 'utf8');
const nhieuVoSrc = readFileSync(join(here, '../src/utils/nhieuVo.ts'), 'utf8');

// Transpile các file TS thành JS và nạp qua data URL (changeLog import labels từ types).
// Dùng esbuild: TypeScript 7 (bản viết bằng Go) không còn API JavaScript transpileModule.
function transpile(code) {
  return transformSync(code, { loader: 'ts', format: 'esm', target: 'es2022' }).code;
}
const typesUrl =
  'data:text/javascript;base64,' + Buffer.from(transpile(typesSrc)).toString('base64');
const cellUrl =
  'data:text/javascript;base64,' + Buffer.from(transpile(cellSrc)).toString('base64');
const loaiConUrl =
  'data:text/javascript;base64,' + Buffer.from(transpile(loaiConSrc)).toString('base64');
const nhieuVoUrl =
  'data:text/javascript;base64,' + Buffer.from(transpile(nhieuVoSrc)).toString('base64');
const changeLogJs = transpile(src)
  .replace(/from\s+['"]\.\.\/types\/genealogy['"]/, `from '${typesUrl}'`)
  .replace(/from\s+['"]\.\/csvCell['"]/, `from '${cellUrl}'`)
  .replace(/from\s+['"]\.\/loaiCon['"]/, `from '${loaiConUrl}'`)
  .replace(/from\s+['"]\.\/nhieuVo['"]/, `from '${nhieuVoUrl}'`);
const cell = await import(cellUrl);
const cl = await import(
  'data:text/javascript;base64,' + Buffer.from(changeLogJs).toString('base64')
);

let failed = 0;
function check(name, cond) {
  console.log(`${cond ? '✅' : '❌'} ${name}`);
  if (!cond) failed++;
}

// Ô CSV: chặn công thức khi mở bằng Excel, nhập lại vẫn ra đúng chữ cũ
for (const raw of ['=1+1', '@SUM(A1)', '-cmd|x', '+abc', "'đã có nháy", "'=2", '\tTab']) {
  const guarded = cell.csvGuard(raw);
  check(`ô "${raw.trim()}" được thêm dấu nháy`, guarded === `'${raw}`);
  check(`ô "${raw.trim()}" nhập lại ra đúng chữ cũ`, cell.csvUnguard(guarded) === raw);
}
for (const raw of ['Nguyễn Văn An', '+84 912 345 678', '-5', '0912345678', '1950', '']) {
  check(`ô "${raw}" giữ nguyên`, cell.csvGuard(raw) === raw && cell.csvUnguard(raw) === raw);
}
check('ô có dấu phẩy được bọc nháy kép', cell.csvEscape('a, b') === '"a, b"');
check('ô có nháy kép được nhân đôi', cell.csvEscape('nói "a"') === '"nói ""a"""');
check('số giữ nguyên', cell.csvEscape(7) === '7');
check('công thức có dấu phẩy: vừa chặn vừa bọc', cell.csvEscape('=A1,B1') === `"'=A1,B1"`);

// batch_id: uuid, không trùng
const ids = new Set(Array.from({ length: 500 }, () => cl.newBatchId()));
check('batch_id sinh 500 uuid không trùng', ids.size === 500);
check(
  'batch_id đúng dạng uuid',
  /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test([...ids][0]),
);

// Khóa lưu khi thiếu confirmed_by / editorName
check('thiếu cả hai ô -> khóa lưu', !cl.canSaveWithChangeContext('', ''));
check('thiếu Người xác nhận -> khóa lưu', !cl.canSaveWithChangeContext('Admin Mẫu', '  '));
check('thiếu Bạn là ai -> khóa lưu', !cl.canSaveWithChangeContext('', 'Cụ X xác nhận'));
check('đủ hai ô -> cho lưu', cl.canSaveWithChangeContext('Admin Mẫu', 'Cụ X xác nhận'));
check(
  'câu nhắc nêu rõ ô thiếu',
  cl.changeContextLockReason('Admin Mẫu', '').includes('Người xác nhận / nguồn'),
);

// Ngữ cảnh -> 5 cột last_*
const ctx = cl.makeChangeContext({
  changedBy: ' Admin Mẫu ',
  source: 'approve_request',
  confirmedBy: 'Chị Y — ghi chú',
  requestId: 'REQ_1',
});
const cols = cl.changeContextColumns(ctx);
check('changed_by được trim', cols.last_changed_by === 'Admin Mẫu');
check('source chép đúng', cols.last_change_source === 'approve_request');
check('confirmed_by vào last_change_note', cols.last_change_note === 'Chị Y — ghi chú');
check('request_id vào last_request_id', cols.last_request_id === 'REQ_1');
check('batch_id tự sinh khi không truyền', cols.last_batch_id.length === 36);

// Nhận diện lỗi chưa migration (suy giảm nhẹ nhàng)
check(
  'lỗi thiếu cột last_* nhận diện được',
  cl.isMissingChangeContextColumnError({
    code: 'PGRST204',
    message: "Could not find the 'last_changed_by' column of 'members' in the schema cache",
  }),
);
check(
  'lỗi khác không bị nhận nhầm là thiếu cột nhật ký',
  !cl.isMissingChangeContextColumnError({ code: '23505', message: 'duplicate key' }),
);
check(
  'lỗi thiếu bảng member_changes nhận diện được',
  cl.isMissingMemberChangesTableError({
    code: 'PGRST205',
    message: "Could not find the table 'public.member_changes' in the schema cache",
  }),
);

// Xuất CSV nhật ký: header + escape + BOM
const csv = cl.serializeMemberChangesCsv([
  {
    id: '1', member_id: 'D6_001', field: 'ho_ten', old_value: 'MẪU VĂN A',
    new_value: 'MẪU VĂN B, "Bé"', changed_by: 'Admin Mẫu', source: 'admin_direct',
    request_id: null, confirmed_by: 'Cụ X', batch_id: 'b1',
    created_at: '2026-12-12T01:00:00Z',
  },
]);
check('CSV nhật ký có BOM', csv.startsWith('\uFEFF'));
check(
  'CSV nhật ký đúng header',
  csv.split('\n')[0].replace('\uFEFF', '') ===
    'thoi_gian,member_id,field,old_value,new_value,changed_by,source,request_id,confirmed_by,batch_id',
);
check('CSV nhật ký escape dấu phẩy/ngoặc kép', csv.includes('"MẪU VĂN B, ""Bé"""'));

// Nhãn nguồn tiếng Việt
check('nhãn nguồn admin_direct', cl.changeSourceLabel('admin_direct') === 'Admin sửa trực tiếp');
check('nhãn nguồn import_csv', cl.changeSourceLabel('import_csv') === 'Nhập CSV');
check('nhãn nguồn undo', cl.changeSourceLabel('undo') === 'Hoàn tác');

// Giá trị loại con hiện bằng chữ (con nuôi, thừa tự, con riêng)
check('loại con: trống là "Con đẻ"', cl.formatChangeValue('loai_con', '') === 'Con đẻ');
check('loại con: thua_tu là "Con thừa tự"', cl.formatChangeValue('loai_con', 'thua_tu') === 'Con thừa tự');
check('loại vợ: le là "Vợ lẽ (vợ thứ)"', cl.formatChangeValue('loai_vo', 'le') === 'Vợ lẽ (vợ thứ)');
check('bố đẻ: không lộ mã người', cl.formatChangeValue('id_bo_de', 'D2_001') === '(đã nối người thân)');

if (failed > 0) {
  console.error(`\n${failed} test FAIL`);
  process.exit(1);
}
console.log('\nTất cả test logic nhật ký sửa PASS');
