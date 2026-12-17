// Chạy toàn bộ test thuần (không cần Supabase) — dùng cho `npm test` và CI.
// Test .ts được đóng gói bằng esbuild (có sẵn qua vite) ra thư mục tạm trong
// node_modules/.cache (để file đóng gói vẫn tìm được thư viện trong node_modules) rồi chạy.
// Test cần Postgres chạy trên PGlite (devDependency @electric-sql/pglite):
// test-gan-me-thanh-vien (schema.sql gốc) và test-tai-khoan (migration
// tài khoản cá nhân). Hai test test-save-members, test-xac-nhan-migration
// trỏ tới file migration không có trong repo gốc nên không chạy ở đây.
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const mjsTests = [
  'scripts/test-change-log.mjs',
  'scripts/test-data-rules.mjs',
  'scripts/test-seed-mau.mjs',
  'scripts/test-xung-ho.mjs',
  'scripts/test-gan-me-thanh-vien.mjs',
  'scripts/test-tai-khoan.mjs',
  'scripts/test-quy-ho.mjs',
];
const tsTests = [
  'scripts/test-diff-compare.ts',
  'scripts/test-xac-nhan-016.ts',
  'scripts/test-xac-nhan-gio.ts',
  'scripts/test-chon-con-me.ts',
  'scripts/test-ghi-chu-vo.ts',
  'scripts/test-account-client.ts',
  'scripts/test-in-pham-vi.ts',
  'scripts/test-pham-vi-chi.ts',
  'scripts/test-tim-kiem-rieng-tu-liet-sy.ts',
  'scripts/test-quy-ho-client.ts',
  'scripts/test-vietqr-saoke.ts',
];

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
