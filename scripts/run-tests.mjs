// Chạy toàn bộ test thuần (không cần Supabase) — dùng cho `npm test` và CI.
// Tự tìm mọi file scripts/test-*.mjs và scripts/test-*.ts: thêm test mới
// chỉ cần đặt tên đúng mẫu, không phải khai báo ở đây.
// Test .ts được đóng gói bằng esbuild (có sẵn qua vite) ra thư mục tạm trong
// node_modules/.cache (để tệp đóng gói vẫn tìm được thư viện trong node_modules) rồi chạy.
// Test cần Postgres chạy trên PGlite (devDependency @electric-sql/pglite),
// không đụng Supabase thật.
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
// Chạy riêng một số test: node scripts/run-tests.mjs am-lich tai-khoan
const only = process.argv.slice(2);
const wanted = (name) => only.length === 0 || only.some((o) => name.includes(o));
const all = readdirSync(join(root, 'scripts'))
  .filter((f) => /^test-.*\.(mjs|ts)$/.test(f) && wanted(f))
  .sort();
const mjsTests = all.filter((f) => f.endsWith('.mjs')).map((f) => `scripts/${f}`);
const tsTests = all.filter((f) => f.endsWith('.ts')).map((f) => `scripts/${f}`);
if (all.length === 0) {
  console.error('Không tìm thấy test nào khớp.');
  process.exit(1);
}

const cacheDir = join(root, 'node_modules', '.cache');
mkdirSync(cacheDir, { recursive: true });
const out = mkdtempSync(join(cacheDir, 'gia-pha-test-'));
let failed = 0;

function run(file, label) {
  console.log(`\n=== ${label} ===`);
  const r = spawnSync(process.execPath, [file], { cwd: root, stdio: 'inherit' });
  if (r.status !== 0) {
    failed += 1;
    console.error(`LỖI: ${label} (mã thoát ${r.status})`);
  }
}

try {
  for (const t of mjsTests) run(join(root, t), t);
  for (const t of tsTests) {
    const outfile = join(out, t.replace(/[\\/]/g, '_').replace(/\.ts$/, '.mjs'));
    await build({
      entryPoints: [join(root, t)],
      bundle: true,
      platform: 'node',
      format: 'esm',
      outfile,
      packages: 'external',
      logLevel: 'error',
    });
    run(outfile, t);
  }
} finally {
  rmSync(out, { recursive: true, force: true });
}

if (failed > 0) {
  console.error(`\n${failed} test lỗi.`);
  process.exit(1);
}
console.log('\nTất cả test đạt.');
