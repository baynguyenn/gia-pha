// Test các hàm thuần của scripts/trien-khai.mjs (không gọi git, gh, Vercel
// hay mạng). Chạy: node scripts/test-trien-khai.mjs
import { readFileSync } from 'node:fs';
import {
  ciVerdict,
  extractSupabaseConfig,
  parseSchemaVersions,
  schemaIsNewer,
  schemaProblem,
} from './trien-khai.mjs';

let pass = 0;
let fail = 0;
const ok = (cond, msg) => {
  if (cond) { pass++; console.log('OK  ', msg); } else { fail++; console.log('FAIL', msg); }
};

// Đọc đúng hai số trong src/schemaVersion.ts thật.
const real = parseSchemaVersions(readFileSync(new URL('../src/schemaVersion.ts', import.meta.url), 'utf8'));
ok(real.main > 20260000 && real.quy > 20260000, `đọc được src/schemaVersion.ts (${real.main}, ${real.quy})`);
ok(parseSchemaVersions('').main === null, 'tệp rỗng thì không có số');

ok(ciVerdict([{ status: 'completed', conclusion: 'success' }]) === 'xanh', 'CI đạt');
ok(ciVerdict([{ status: 'completed', conclusion: 'failure' }, { status: 'completed', conclusion: 'success' }]) === 'xanh',
  'chạy lại đạt sau một lần trượt thì vẫn xanh');
ok(ciVerdict([{ status: 'in_progress', conclusion: '' }]) === 'dang-chay', 'CI đang chạy');
ok(ciVerdict([{ status: 'completed', conclusion: 'failure' }]) === 'do', 'CI trượt');
ok(ciVerdict([]) === 'chua-co' && ciVerdict(null) === 'chua-co', 'chưa có lượt CI');

const jwt = (payload) =>
  `eyJhbGciOiJIUzI1NiJ9.${Buffer.from(JSON.stringify(payload)).toString('base64url')}.c2lnbmF0dXJlX2dpYQ`;
const anon = jwt({ role: 'anon', ref: 'abc' });
const service = jwt({ role: 'service_role', ref: 'abc' });
let cfg = extractSupabaseConfig(`var a="https://abcdefgh.supabase.co",b="${anon}";`);
ok(cfg?.url === 'https://abcdefgh.supabase.co' && cfg?.key === anon, 'lấy địa chỉ và khóa anon từ mã trang');
cfg = extractSupabaseConfig(`var a="https://abcdefgh.supabase.co",b="${service}";`);
ok(cfg === null, 'không bao giờ nhận khóa service_role');
cfg = extractSupabaseConfig(`x="${service}";y="https://abcdefgh.supabase.co";z="${anon}"`);
ok(cfg?.key === anon, 'có cả hai khóa thì chọn khóa anon');
cfg = extractSupabaseConfig('u="https://abcdefgh.supabase.co";k="sb_publishable_AbCdEf123456_xyz"');
ok(cfg?.key === 'sb_publishable_AbCdEf123456_xyz', 'nhận khóa publishable kiểu mới');
ok(extractSupabaseConfig('không có gì') === null, 'không có cấu hình thì trả null');

const exp = { main: 20261217, quy: 20261217 };
ok(schemaProblem({ main: 20261217, quy: 20261217 }, exp) === '', 'database đúng phiên bản: đi tiếp');
ok(schemaProblem({ main: null, quy: 20261217 }, exp).includes('schema.sql'), 'chưa có schema_version(): chặn');
ok(schemaProblem({ main: 20261101, quy: 20261217 }, exp).includes('schema.sql'), 'database cũ: chặn');
ok(schemaProblem({ main: 20261217, quy: null }, exp).includes('101_quy_ho.sql'), 'quên chạy 101: chặn, nhắc 101');
ok(schemaProblem({ main: null, quy: null }, { main: null, quy: null }) === '', 'code cũ chưa có số: không chặn');
ok(schemaIsNewer({ main: 20270101, quy: 20261217 }, exp), 'database mới hơn code: nhận ra');
ok(!schemaIsNewer({ main: 20261217, quy: 20261217 }, exp), 'bằng nhau: không coi là mới hơn');

console.log(`\n${pass} dat, ${fail} truot`);
if (fail > 0) process.exit(1);
