// Canh .github/workflows/sao-luu.yml: bản sao lưu chứa dữ liệu cá nhân của cả
// họ, mà mục Artifacts của kho mã công khai thì ai có tài khoản GitHub cũng tải
// được. Test này chặn mọi sửa đổi làm bản rõ lọt lên Artifacts:
//   1. mỗi bước upload-artifact chỉ nhận tệp *.gpg;
//   2. mỗi việc kiểm mật khẩu mã hóa TRƯỚC khi tạo bản rõ, và mã hóa trước khi tải lên;
//   3. khối lệnh mã hóa trong workflow chạy được thật (có gpg thì thử vòng kín).
// Chạy: node scripts/test-sao-luu-ma-hoa.mjs
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const yml = readFileSync(join(root, '.github/workflows/sao-luu.yml'), 'utf8');

let failed = 0;
function check(name, cond) {
  console.log(`${cond ? '✅' : '❌'} ${name}`);
  if (!cond) failed++;
}

// Tách thô từng việc và từng bước (đủ cho tệp này: mỗi bước mở đầu bằng "      - ").
const viTriJob = [...yml.matchAll(/^ {2}([a-z0-9-]+):\s*$/gm)].filter((m) => m.index > yml.indexOf('\njobs:'));
const jobs = viTriJob.map((m, i) => ({
  ten: m[1],
  than: yml.slice(m.index, i + 1 < viTriJob.length ? viTriJob[i + 1].index : yml.length),
}));
check('workflow có hai việc sao-luu và sao-luu-anh', jobs.map((j) => j.ten).join(',') === 'sao-luu,sao-luu-anh');

/** Lấy khối `run: |` của một bước, bỏ thụt đầu dòng. */
function khoiRun(buoc) {
  const m = /^( +)run: \|\n/m.exec(buoc);
  if (!m) return '';
  const thut = m[1].length + 2;
  const dong = buoc.slice(m.index + m[0].length).split('\n');
  const out = [];
  for (const d of dong) {
    if (d.trim() !== '' && d.length - d.trimStart().length < thut) break;
    out.push(d.slice(thut));
  }
  return out.join('\n');
}

const khoiMaHoa = [];
for (const job of jobs) {
  const buoc = job.than.split(/\n(?= {6}- )/).slice(1);
  const viTri = (re) => buoc.findIndex((b) => re.test(b));
  const taiLen = buoc.filter((b) => /uses: actions\/upload-artifact@/.test(b));
  check(`${job.ten}: có đúng một bước tải lên Artifacts`, taiLen.length === 1);
  for (const b of taiLen) {
    const path = /^\s+path:\s*(.+)$/m.exec(b)?.[1].trim() ?? '';
    check(`${job.ten}: bước tải lên chỉ nhận tệp .gpg (path: ${path})`, /\.gpg$/.test(path) && !path.includes('\n'));
    check(`${job.ten}: không có tệp thì báo lỗi`, /if-no-files-found: error/.test(b));
  }
  const iKiem = viTri(/name: Kiểm tra đã đặt secret SAO_LUU_MAT_KHAU/);
  const iBanRo = viTri(/pg_dump|sao-luu-kho-anh\.mjs sao-luu-anh/);
  const iMaHoa = viTri(/gpg --batch[^\n]*--passphrase-fd 3/);
  const iTai = viTri(/uses: actions\/upload-artifact@/);
  check(`${job.ten}: kiểm mật khẩu mã hóa trước khi tạo bản rõ`, iKiem >= 0 && iBanRo > iKiem);
  check(`${job.ten}: mã hóa sau khi tạo bản rõ, trước khi tải lên`, iMaHoa > iBanRo && iTai > iMaHoa);
  const mh = iMaHoa >= 0 ? buoc[iMaHoa] : '';
  check(`${job.ten}: mã hóa AES-256, giải mã thử rồi xóa bản rõ`, /--cipher-algo AES256/.test(mh) && /--decrypt/.test(mh) && /\| cmp - "\$f"/.test(mh) && /rm -f "\$f"/.test(mh));
  check(`${job.ten}: mật khẩu chỉ vào gpg qua fd, không nằm trên dòng lệnh`, !/--passphrase[ =]["$]/.test(mh) && /3<<<"\$SAO_LUU_MAT_KHAU"/.test(mh));
  const kiem = iKiem >= 0 ? buoc[iKiem] : '';
  check(`${job.ten}: từ chối mật khẩu ngắn hơn 20 ký tự`, /\$\{#SAO_LUU_MAT_KHAU\}" -lt 20/.test(kiem) && /exit 1/.test(kiem));
  khoiMaHoa.push({ job: job.ten, kiem: khoiRun(kiem), maHoa: khoiRun(mh) });
}
check('mật khẩu mã hóa không đặt ở env mức việc (chỉ ở bước cần)', !/^ {4}env:\n(?: {6}.*\n)*? {6}SAO_LUU_MAT_KHAU/m.test(yml));

// Chạy thật khối lệnh của workflow trên tệp giả (máy không có gpg thì bỏ qua).
const coGpg = spawnSync('gpg', ['--version'], { encoding: 'utf8' }).status === 0;
if (!coGpg) {
  console.log('ℹ️  Máy này không có gpg: bỏ qua phần chạy thử mã hóa.');
} else {
  const tam = mkdtempSync(join(tmpdir(), 'gia-pha-ma-hoa-'));
  try {
    const MK = 'mat-khau-thu-nghiem-0123456789-abc';
    const chay = (lenh, cwd, mk) =>
      spawnSync('bash', ['-c', lenh], {
        cwd,
        encoding: 'utf8',
        env: { ...process.env, GNUPGHOME: join(tam, 'gnupg'), SAO_LUU_MAT_KHAU: mk },
      });
    mkdirSync(join(tam, 'gnupg'), { mode: 0o700 });
    for (const k of khoiMaHoa) {
      const thuMuc = k.job === 'sao-luu' ? 'sao-luu' : 'dong-goi';
      const tep = k.job === 'sao-luu' ? 'gia-pha-2027-01-01-day-du.sql.gz' : 'gia-pha-anh-2027-01-01.tar.gz';
      const cwd = join(tam, k.job);
      mkdirSync(join(cwd, thuMuc), { recursive: true });
      const goc = Buffer.from('dữ liệu giả của bản sao lưu\n'.repeat(400));
      writeFileSync(join(cwd, thuMuc, tep), goc);

      check(`${k.job}: bước kiểm từ chối khi chưa đặt mật khẩu`, chay(k.kiem, cwd, '').status === 1);
      check(`${k.job}: bước kiểm từ chối mật khẩu ngắn`, chay(k.kiem, cwd, 'ngan-qua').status === 1);
      check(`${k.job}: bước kiểm từ chối mật khẩu có xuống dòng`, chay(k.kiem, cwd, `${MK}\nthem`).status === 1);
      check(`${k.job}: bước kiểm nhận mật khẩu đủ dài`, chay(k.kiem, cwd, MK).status === 0);

      const r = chay(k.maHoa, cwd, MK);
      const con = readdirSync(join(cwd, thuMuc));
      check(`${k.job}: mã hóa chạy xong, chỉ còn tệp .gpg`, r.status === 0 && con.length === 1 && con[0] === `${tep}.gpg`);
      const maHoa = readFileSync(join(cwd, thuMuc, `${tep}.gpg`));
      check(`${k.job}: tệp .gpg không chứa nội dung gốc`, !maHoa.includes(Buffer.from('dữ liệu giả')));
      // Giải mã đúng như hướng dẫn trong docs/TRIEN-KHAI.md (mục G, Bước 4)
      const giai = spawnSync(
        'gpg',
        ['--batch', '--quiet', '--pinentry-mode', 'loopback', '--passphrase-fd', '0', '--decrypt', join(cwd, thuMuc, `${tep}.gpg`)],
        { input: `${MK}\n`, env: { ...process.env, GNUPGHOME: join(tam, 'gnupg') } },
      );
      check(`${k.job}: giải mã bằng mật khẩu đúng ra lại bản gốc`, giai.status === 0 && Buffer.compare(giai.stdout, goc) === 0);
      const sai = spawnSync(
        'gpg',
        ['--batch', '--quiet', '--pinentry-mode', 'loopback', '--passphrase-fd', '0', '--decrypt', join(cwd, thuMuc, `${tep}.gpg`)],
        { input: 'mat-khau-sai-hoan-toan-0000\n', env: { ...process.env, GNUPGHOME: join(tam, 'gnupg') } },
      );
      check(`${k.job}: mật khẩu sai thì không giải mã được`, sai.status !== 0 && sai.stdout.length === 0);
    }
  } finally {
    spawnSync('gpgconf', ['--kill', 'all'], { env: { ...process.env, GNUPGHOME: join(tam, 'gnupg') } });
    rmSync(tam, { recursive: true, force: true });
  }
}

if (failed > 0) {
  console.error(`\n${failed} test FAIL`);
  process.exit(1);
}
console.log('\nTất cả test mã hóa bản sao lưu PASS');
