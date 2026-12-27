// Đưa một bản code lên production (nguyenvandaitoc.com) bằng MỘT lệnh, có
// kiểm an toàn trước:
//
//   node scripts/trien-khai.mjs                 # đưa origin/main lên
//   node scripts/trien-khai.mjs origin/ten-nhanh
//   npm run trien-khai -- origin/ten-nhanh
//
// Các bước:
//   1. Lấy commit cần đưa lên (mặc định origin/main), phải đã đẩy lên GitHub.
//   2. CI (kiem-tra.yml) của đúng commit đó phải xanh.
//   3. So với bản đang chạy (đọc /phien-ban.json trên trang): liệt kê thay
//      đổi; chặn nếu bản mới KHÔNG chứa bản đang chạy (sẽ mất tính năng), và
//      chặn cả khi không biết bản đang chạy (thiếu phien-ban.json, commit
//      không có trên GitHub).
//   4. Database phải đã chạy SQL mới: gọi schema_version() và
//      quy_schema_version() bằng khóa công khai (anon), so với
//      src/schemaVersion.ts của commit đó.
//   5. Hỏi lại, rồi tạo worktree sạch ngoài OneDrive (không gửi .env, dữ
//      liệu thật), vercel link, vercel deploy --prod, chờ trang trả đúng
//      commit, dọn worktree.
//
// Tùy chọn:
//   --dong-y              không hỏi lại (đã xem kỹ tóm tắt)
//   --cho-phep-lui        cho đưa lên bản không chứa bản đang chạy (quay lui),
//                         hoặc khi không biết trang đang chạy commit nào
//   --bo-qua-kiem-database  bỏ bước 4 (chỉ khi chắc chắn database đã đúng)
//
// Cần: git, gh (đã đăng nhập), npx vercel (đã đăng nhập, quyền scope
// baynguyenn). Khóa Supabase lấy từ biến VITE_SUPABASE_URL và
// VITE_SUPABASE_ANON_KEY nếu có; không có thì đọc từ mã trang đang chạy (hai
// giá trị này vốn công khai trong mã trang). Không đọc khóa bí mật nào.
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync, writeFileSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { createInterface } from 'node:readline/promises';
import { fileURLToPath, pathToFileURL } from 'node:url';

export const SITE = (process.env.SITE_URL || 'https://nguyenvandaitoc.com').replace(/\/+$/, '');
const VERCEL_PROJECT = 'gia-pha';
const VERCEL_SCOPE = 'baynguyenn';
const CI_WORKFLOW = 'kiem-tra.yml';

// ---------------------------------------------------------------------
// Hàm thuần (có test: scripts/test-trien-khai.mjs)
// ---------------------------------------------------------------------

/** Đọc SCHEMA_VERSION, QUY_SCHEMA_VERSION từ nội dung src/schemaVersion.ts. */
export function parseSchemaVersions(src) {
  const num = (name) => {
    const m = String(src ?? '').match(new RegExp(`export const ${name}\\s*=\\s*(\\d+)\\s*;`));
    return m ? Number(m[1]) : null;
  };
  return { main: num('SCHEMA_VERSION'), quy: num('QUY_SCHEMA_VERSION') };
}

/**
 * Kết luận CI từ danh sách lượt chạy (`gh run list --json status,conclusion`).
 * 'xanh' khi có ít nhất một lượt xong và đạt; 'dang-chay' khi chưa có lượt
 * đạt nhưng còn lượt đang chạy; 'do' khi các lượt đã xong đều trượt;
 * 'chua-co' khi chưa có lượt nào.
 */
export function ciVerdict(runs) {
  const list = Array.isArray(runs) ? runs : [];
  if (list.some((r) => r.status === 'completed' && r.conclusion === 'success')) return 'xanh';
  if (list.some((r) => r.status !== 'completed')) return 'dang-chay';
  if (list.length > 0) return 'do';
  return 'chua-co';
}

/**
 * Lấy địa chỉ Supabase và khóa công khai (anon/publishable) từ mã JS của
 * trang. Khóa kiểu JWT phải có role = anon (không bao giờ nhận khóa
 * service_role dù có lỡ nằm trong mã).
 */
export function extractSupabaseConfig(jsText) {
  const text = String(jsText ?? '');
  const url = text.match(/https:\/\/[a-z0-9-]+\.supabase\.co/)?.[0] ?? '';
  let key = text.match(/sb_publishable_[A-Za-z0-9_-]{10,}/)?.[0] ?? '';
  if (!key) {
    for (const jwt of text.match(/eyJ[A-Za-z0-9_-]+\.eyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+/g) ?? []) {
      try {
        const payload = JSON.parse(Buffer.from(jwt.split('.')[1], 'base64url').toString('utf8'));
        if (payload?.role === 'anon') {
          key = jwt;
          break;
        }
      } catch {
        // không phải JWT hợp lệ: bỏ qua
      }
    }
  }
  return url && key ? { url, key } : null;
}

/** So phiên bản database với code: lỗi chặn ('' nếu được đi tiếp). */
export function schemaProblem(db, expected) {
  if (expected.main != null && (db.main == null || db.main < expected.main)) {
    return 'Database chưa chạy supabase/schema.sql bản mới. Chạy schema.sql rồi 101_quy_ho.sql trên Supabase (SQL Editor) trước.';
  }
  if (expected.quy != null && (db.quy == null || db.quy < expected.quy)) {
    return 'Database chưa chạy lại supabase/migrations/101_quy_ho.sql. Chạy tệp đó trên Supabase (SQL Editor) trước.';
  }
  return '';
}

/** Database mới hơn code (đang đưa lên bản cũ hơn database)? */
export function schemaIsNewer(db, expected) {
  return (expected.main != null && db.main != null && db.main > expected.main) ||
    (expected.quy != null && db.quy != null && db.quy > expected.quy);
}

// ---------------------------------------------------------------------
// Chạy lệnh
// ---------------------------------------------------------------------

const root = join(dirname(fileURLToPath(import.meta.url)), '..');

function run(cmd, args, opts = {}) {
  const r = spawnSync(cmd, args, {
    cwd: opts.cwd ?? root,
    encoding: 'utf8',
    stdio: opts.inherit ? 'inherit' : ['ignore', 'pipe', 'pipe'],
    // npx trên Windows là tệp .cmd, phải chạy qua shell.
    shell: opts.shell ?? false,
  });
  if (r.error) throw new Error(`Không chạy được ${cmd}: ${r.error.message}`);
  if (r.status !== 0 && !opts.allowFail) {
    throw new Error(`Lệnh lỗi: ${cmd} ${args.join(' ')}\n${(r.stderr || r.stdout || '').trim()}`);
  }
  return { ok: r.status === 0, out: (r.stdout || '').trim(), err: (r.stderr || '').trim() };
}
const git = (args, opts) => run('git', args, opts);
const npx = (args, opts) => run('npx', args, { ...opts, shell: process.platform === 'win32' });

function stop(msg) {
  console.error(`\nDỪNG: ${msg}`);
  process.exit(1);
}

async function fetchText(url) {
  const res = await fetch(url, { headers: { 'cache-control': 'no-cache' } });
  if (!res.ok) throw new Error(`${url} trả mã ${res.status}`);
  return res.text();
}

async function liveVersion() {
  try {
    const j = JSON.parse(await fetchText(`${SITE}/phien-ban.json?t=${Date.now()}`));
    return typeof j?.commit === 'string' && /^[0-9a-f]{40}$/.test(j.commit) ? j : null;
  } catch {
    return null;
  }
}

async function supabaseConfig() {
  const url = (process.env.VITE_SUPABASE_URL || '').trim();
  const key = (process.env.VITE_SUPABASE_ANON_KEY || '').trim();
  if (url && key) return { url: url.replace(/\/+$/, ''), key };
  // Đọc từ mã trang đang chạy (giá trị công khai).
  const html = await fetchText(`${SITE}/`);
  const src = html.match(/<script[^>]+type="module"[^>]+src="([^"]+)"/)?.[1];
  if (!src) return null;
  return extractSupabaseConfig(await fetchText(new URL(src, `${SITE}/`).href));
}

async function rpcNumber(cfg, fn) {
  const headers = { apikey: cfg.key, 'Content-Type': 'application/json' };
  if (cfg.key.startsWith('eyJ')) headers.Authorization = `Bearer ${cfg.key}`;
  try {
    const res = await fetch(`${cfg.url}/rest/v1/rpc/${fn}`, { method: 'POST', headers, body: '{}' });
    if (!res.ok) return null;
    const n = Number(await res.json());
    return Number.isFinite(n) ? n : null;
  } catch {
    return null;
  }
}

async function main() {
  const args = process.argv.slice(2);
  const flags = new Set(args.filter((a) => a.startsWith('--')));
  const known = new Set(['--dong-y', '--cho-phep-lui', '--bo-qua-kiem-database']);
  for (const f of flags) if (!known.has(f)) stop(`Không hiểu tùy chọn ${f}.`);
  const ref = args.find((a) => !a.startsWith('--')) || 'origin/main';

  console.log(`Trang: ${SITE}`);
  git(['fetch', '--quiet', 'origin']);

  // 1. Commit cần đưa lên, phải đã có trên GitHub.
  const sha = git(['rev-parse', '--verify', `${ref}^{commit}`], { allowFail: true }).out;
  if (!/^[0-9a-f]{40}$/.test(sha)) stop(`Không tìm thấy "${ref}". Ví dụ: origin/main hoặc origin/ten-nhanh.`);
  if (!git(['branch', '-r', '--contains', sha]).out) {
    stop('Commit này chưa đẩy lên GitHub nên CI chưa kiểm. Đẩy lên (git push) rồi chạy lại.');
  }
  const subject = git(['log', '-1', '--format=%h %s', sha]).out;
  console.log(`Sẽ đưa lên: ${subject}`);

  // 2. CI phải xanh.
  const runs = JSON.parse(
    run('gh', ['run', 'list', '--commit', sha, '--workflow', CI_WORKFLOW, '--json', 'status,conclusion,url', '--limit', '10']).out ||
      '[]',
  );
  const ci = ciVerdict(runs);
  if (ci === 'chua-co') stop('Chưa có lượt kiểm tra (CI) nào cho commit này trên GitHub.');
  if (ci === 'dang-chay') stop('CI đang chạy. Đợi CI xong (tab Actions) rồi chạy lại.');
  if (ci === 'do') stop(`CI báo lỗi cho commit này: ${runs[0]?.url ?? ''}. Sửa cho xanh rồi mới triển khai.`);
  console.log('CI: xanh.');

  // 3. So với bản đang chạy.
  const live = await liveVersion();
  if (!live) {
    // Không biết trang đang chạy commit nào (lần đầu dùng script, hoặc lần trước
    // triển khai tay không ghi phien-ban.json): không kiểm được có mất thay đổi
    // đang chạy hay không, nên phải xác nhận bằng --cho-phep-lui.
    if (!flags.has('--cho-phep-lui')) {
      stop(
        'Không biết trang đang chạy commit nào (trang chưa có /phien-ban.json, có thể lần trước triển khai tay). ' +
          'Xem bản đang chạy trên Vercel (Deployments), chắc chắn bản định đưa lên chứa bản đó, rồi chạy lại với --cho-phep-lui.',
      );
    }
    console.log('Bản đang chạy: chưa rõ (trang chưa có /phien-ban.json); tiếp tục theo --cho-phep-lui.');
  } else if (live.commit === sha) {
    console.log('Bản đang chạy đã là commit này. Vẫn triển khai lại nếu bạn đồng ý.');
  } else {
    const hasLive = git(['cat-file', '-e', `${live.commit}^{commit}`], { allowFail: true }).ok;
    if (!hasLive) {
      // Đã fetch mà vẫn không có: bản đang chạy được đưa lên từ máy khác với
      // commit chưa đẩy lên GitHub. Đưa bản này lên sẽ mất các thay đổi đó.
      if (!flags.has('--cho-phep-lui')) {
        stop(
          `Bản đang chạy (${live.commit.slice(0, 7)}) không có trên GitHub: có thể đã triển khai từ máy khác mà chưa đẩy code. ` +
            'Đẩy commit đó lên và gộp vào nhánh định đưa lên, hoặc thêm --cho-phep-lui nếu đúng là muốn bỏ nó.',
        );
      }
      console.log(`Bản đang chạy: ${live.commit.slice(0, 7)} (không có trong repo); tiếp tục theo --cho-phep-lui.`);
    } else {
      console.log(`Bản đang chạy: ${git(['log', '-1', '--format=%h %s (%cs)', live.commit]).out}`);
      const isAncestor = git(['merge-base', '--is-ancestor', live.commit, sha], { allowFail: true }).ok;
      if (!isAncestor && !flags.has('--cho-phep-lui')) {
        stop(
          'Bản định đưa lên KHÔNG chứa bản đang chạy: đưa lên sẽ mất các thay đổi đang chạy. ' +
            'Gộp nhánh cho đủ, hoặc thêm --cho-phep-lui nếu đúng là muốn quay lui.',
        );
      }
      const log = git(['log', '--oneline', `${live.commit}..${sha}`]).out;
      console.log(log ? `Thay đổi sẽ lên:\n${log.split('\n').map((l) => `  ${l}`).join('\n')}` : 'Không có commit mới.');
      const sqlChanged = !git(['diff', '--quiet', live.commit, sha, '--', 'supabase/'], { allowFail: true }).ok;
      if (sqlChanged) console.log('Có đổi SQL trong supabase/: database phải chạy bản mới trước (bước sau sẽ kiểm).');
    }
  }

  // 4. Database đã chạy SQL mới chưa.
  const versionSrc = git(['show', `${sha}:src/schemaVersion.ts`], { allowFail: true });
  if (flags.has('--bo-qua-kiem-database')) {
    console.log('Database: bỏ qua bước kiểm (theo tùy chọn).');
  } else if (!versionSrc.ok) {
    console.log('Database: commit này chưa có src/schemaVersion.ts, bỏ qua bước kiểm.');
  } else {
    const expected = parseSchemaVersions(versionSrc.out);
    const cfg = await supabaseConfig().catch(() => null);
    if (!cfg) {
      stop(
        'Không lấy được địa chỉ Supabase để kiểm database. Đặt biến VITE_SUPABASE_URL và ' +
          'VITE_SUPABASE_ANON_KEY (giá trị công khai) rồi chạy lại, hoặc thêm --bo-qua-kiem-database.',
      );
    }
    const db = { main: await rpcNumber(cfg, 'schema_version'), quy: await rpcNumber(cfg, 'quy_schema_version') };
    console.log(`Database: schema ${db.main ?? 'chưa có'} / cần ${expected.main}; quỹ họ ${db.quy ?? 'chưa có'} / cần ${expected.quy}.`);
    const problem = schemaProblem(db, expected);
    if (problem) stop(problem);
    if (schemaIsNewer(db, expected) && !flags.has('--cho-phep-lui')) {
      stop('Database mới hơn bản code này (đang đưa lên bản cũ). Thêm --cho-phep-lui nếu đúng là muốn vậy.');
    }
    console.log('Database: đã đúng phiên bản.');
  }

  // 5. Hỏi lại.
  if (!flags.has('--dong-y')) {
    const rl = createInterface({ input: process.stdin, output: process.stdout });
    const answer = (await rl.question(`\nĐưa ${sha.slice(0, 7)} lên ${SITE}? Gõ "co" để đồng ý: `)).trim().toLowerCase();
    rl.close();
    if (answer !== 'co' && answer !== 'có') stop('Đã hủy, chưa triển khai gì.');
  }

  // 6. Worktree sạch ngoài OneDrive: không gửi .env, dữ liệu thật trong data/.
  const dir = mkdtempSync(join(tmpdir(), 'gia-pha-trien-khai-'));
  rmSync(dir, { recursive: true, force: true });
  git(['worktree', 'add', '--detach', dir, sha]);
  try {
    npx(['vercel', 'link', '--yes', '--project', VERCEL_PROJECT, '--scope', VERCEL_SCOPE], { cwd: dir, inherit: true });
    // vercel link tự tạo .env.local và sửa .gitignore: bỏ cả hai.
    rmSync(join(dir, '.env.local'), { force: true });
    git(['checkout', '--', '.gitignore'], { cwd: dir, allowFail: true });
    for (const f of ['.env', '.env.local', '.env.production', '.env.production.local']) {
      // throw (không gọi stop) để khối finally vẫn dọn worktree.
      if (existsSync(join(dir, f))) throw new Error(`Worktree có tệp ${f}, dừng để không gửi lên Vercel.`);
    }
    // Ghi phiên bản để lần sau script (và người bảo trì) biết trang đang chạy commit nào.
    mkdirSync(join(dir, 'public'), { recursive: true });
    writeFileSync(
      join(dir, 'public', 'phien-ban.json'),
      JSON.stringify({ commit: sha, ref, luc: new Date().toISOString() }, null, 2) + '\n',
    );
    npx(['vercel', 'deploy', '--prod', '--yes', '--scope', VERCEL_SCOPE], { cwd: dir, inherit: true });
  } finally {
    // Dọn worktree. Trên Windows thư mục có thể còn bị khóa vài giây sau khi
    // vercel thoát: thử lại, và không để lỗi dọn dẹp làm hỏng một lần deploy đã xong.
    git(['worktree', 'remove', '--force', dir], { allowFail: true });
    try {
      rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 500 });
    } catch (e) {
      console.warn(`Chưa xóa được thư mục tạm ${dir} (${e instanceof Error ? e.message : e}). Xóa tay sau cũng được.`);
    }
    git(['worktree', 'prune'], { allowFail: true });
  }

  // 7. Chờ trang trả đúng commit.
  for (let i = 0; i < 12; i++) {
    const v = await liveVersion();
    if (v?.commit === sha) {
      console.log(`\nXONG: ${SITE} đang chạy ${subject}.`);
      return;
    }
    await new Promise((r) => setTimeout(r, 5000));
  }
  console.log(`\nĐã triển khai, nhưng ${SITE}/phien-ban.json chưa trả commit mới sau 60 giây. Mở trang kiểm lại.`);
  process.exitCode = 1;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((e) => stop(e instanceof Error ? e.message : String(e)));
}
