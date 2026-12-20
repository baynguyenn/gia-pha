// Test logic thuần của scripts/sao-luu-kho-anh.mjs (không cần Supabase).
// Chạy: node scripts/test-sao-luu-kho-anh.mjs
import { mkdtempSync, readFileSync, rmSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { writeFileSync } from 'node:fs';
import { duongDanAnToan, duongDanDich, ghiKetQua, lietKeDeQuy, loaiKhoa, saoLuu, tongCoTep } from './sao-luu-kho-anh.mjs';

let failed = 0;
function check(name, cond) {
  console.log(`${cond ? '✅' : '❌'} ${name}`);
  if (!cond) failed++;
}

for (const ok of ['avatars/abc.jpg', 'a/b/c.mp3', 'x.png']) {
  check(`chấp nhận "${ok}"`, duongDanAnToan(ok));
}
for (const bad of ['../x', '/x', '\\x', 'a/../../b', 'a/..', 'a\\..\\b', 'a\u0000b', 'a\nb', '']) {
  check(`từ chối ${JSON.stringify(bad)}`, !duongDanAnToan(bad));
}
let nem = false;
try {
  duongDanDich('/tmp/dich', 'a/../../b');
} catch {
  nem = true;
}
check('duongDanDich ném lỗi khi thoát ra ngoài', nem);
check('duongDanDich nằm trong thư mục đích', duongDanDich('/tmp/dich', 'a/b.jpg').includes('b.jpg'));

// Loại khóa: JWT giả (chỉ phần giữa có nghĩa) và khóa kiểu mới.
const jwt = (payload) =>
  `eyJhbGciOiJIUzI1NiJ9.${Buffer.from(JSON.stringify(payload)).toString('base64url')}.chu-ky`;
check('loaiKhoa: JWT service_role → service', loaiKhoa(jwt({ role: 'service_role', ref: 'x' })) === 'service');
check('loaiKhoa: JWT anon → cong-khai', loaiKhoa(jwt({ role: 'anon', ref: 'x' })) === 'cong-khai');
check('loaiKhoa: sb_secret_ → service', loaiKhoa('sb_secret_abc123') === 'service');
check('loaiKhoa: sb_publishable_ → cong-khai', loaiKhoa('sb_publishable_abc123') === 'cong-khai');
check('loaiKhoa: dán thừa khoảng trắng vẫn nhận ra', loaiKhoa(`  ${jwt({ role: 'anon' })}\n`) === 'cong-khai');
check('loaiKhoa: chuỗi lạ → khong-ro', loaiKhoa('abc') === 'khong-ro' && loaiKhoa('a.b.c') === 'khong-ro');

// Client giả: cây thư mục lồng nhau, thư mục "nhieu" có 2500 tệp để thử phân trang.
const cay = {
  '': [
    { name: 'avatars', id: null },
    { name: 'nhieu', id: null },
    { name: 'goc.txt', id: 'g', updated_at: 't0', metadata: { size: 3, mimetype: 'text/plain' } },
  ],
  avatars: [
    { name: 'sau', id: null },
    { name: 'a.jpg', id: '1', updated_at: 't1', metadata: { size: 5, mimetype: 'image/jpeg' } },
  ],
  'avatars/sau': [{ name: 'b.png', id: '2', updated_at: 't2', metadata: { size: 7 } }],
  nhieu: Array.from({ length: 2500 }, (_, i) => ({
    name: `f${String(i).padStart(4, '0')}`,
    id: `id${i}`,
    metadata: { size: 1 },
  })),
};
let soLanGoi = 0;
const noiDung = (p) => Buffer.from(`noi-dung-${p}`);
const clientGia = {
  storage: {
    from: () => ({
      list: async (prefix, opts) => {
        soLanGoi++;
        const ds = cay[prefix] ?? [];
        return { data: ds.slice(opts.offset, opts.offset + opts.limit), error: null };
      },
      download: async (p) => ({ data: new Blob([noiDung(p)]), error: null }),
    }),
  },
};
const tep = await lietKeDeQuy(clientGia);
const dsDuong = tep.map((t) => t.path);
check('tìm đủ tệp (3 + 2500)', tep.length === 2503);
check('có tệp ở thư mục lồng nhau', dsDuong.includes('avatars/sau/b.png'));
check('có tệp ở gốc', dsDuong.includes('goc.txt'));
check('có tệp cuối trang 3', dsDuong.includes('nhieu/f2499'));
check('không trả về thư mục', !dsDuong.includes('avatars') && !dsDuong.includes('nhieu'));
check('phân trang: 3 trang cho thư mục 2500 mục (tổng 6 lần gọi)', soLanGoi === 6);
check('giữ mimetype và size', tep.find((t) => t.path === 'avatars/a.jpg').size === 5);

// Lỗi liệt kê thì ném lỗi
let nemLoi = false;
try {
  await lietKeDeQuy({
    storage: { from: () => ({ list: async () => ({ data: null, error: { message: 'hỏng' } }) }) },
  });
} catch {
  nemLoi = true;
}
check('lỗi liệt kê được ném ra', nemLoi);

// Sao lưu thật ra thư mục tạm, với kho nhỏ
const nho = { '': cay[''].slice(2), };
const clientNho = {
  storage: {
    from: () => ({
      list: async (prefix, o) => ({ data: (nho[prefix] ?? []).slice(o.offset, o.offset + o.limit), error: null }),
      download: async (p) => ({ data: new Blob([noiDung(p)]), error: null }),
    }),
  },
};
const tam = mkdtempSync(join(tmpdir(), 'sao-luu-anh-'));
try {
  const r = await saoLuu(clientNho, tam, () => {});
  check('saoLuu: 1 tệp, không lỗi', r.soTep === 1 && r.loi === 0);
  check('saoLuu: ghi tệp', readFileSync(join(tam, 'goc.txt'), 'utf8') === 'noi-dung-goc.txt');
  const ds = JSON.parse(readFileSync(join(tam, 'danh-sach.json'), 'utf8'));
  check('danh-sach.json có sha256', ds.tep[0].sha256?.length === 64);
  check('không có tệp ngoài thư mục đích', !existsSync(join(tam, '..', 'goc.txt')));
} finally {
  rmSync(tam, { recursive: true, force: true });
}

// Ghi kết quả sao lưu vào database (hàm record_backup)
{
  const goi = [];
  const clientRpc = (error) => ({
    rpc: async (fn, args) => {
      goi.push({ fn, args });
      return { error };
    },
  });
  const tam2 = mkdtempSync(join(tmpdir(), 'ghi-kq-'));
  try {
    writeFileSync(join(tam2, 'a.tar.gz'), 'x'.repeat(1500));
    const co = await tongCoTep([join(tam2, 'a.tar.gz'), join(tam2, 'khong-co.gz')]);
    check('tongCoTep: cộng cỡ tệp có thật, bỏ tệp thiếu', co === 1500);
  } finally {
    rmSync(tam2, { recursive: true, force: true });
  }
  const daGhi = await ghiKetQua(clientRpc(null), { loai: 'anh', ketQua: 'ok', dungLuong: 1500.7, ghiChu: 'lần 1' }, () => {});
  check(
    'ghiKetQua: gọi record_backup đúng tham số',
    daGhi &&
      goi[0]?.fn === 'record_backup' &&
      goi[0].args.p_loai === 'anh' &&
      goi[0].args.p_ket_qua === 'ok' &&
      goi[0].args.p_dung_luong === 1500 &&
      goi[0].args.p_ghi_chu === 'lần 1',
  );
  const loiGhi = await ghiKetQua(clientRpc({ message: 'permission denied' }), { loai: 'database', ketQua: 'loi', dungLuong: 0 }, () => {});
  check('ghiKetQua: database từ chối thì trả false, không ném lỗi', loiGhi === false);
  let nemLoai = false;
  try {
    await ghiKetQua(clientRpc(null), { loai: 'video', ketQua: 'ok', dungLuong: 0 }, () => {});
  } catch {
    nemLoai = true;
  }
  check('ghiKetQua: loại lạ thì ném lỗi', nemLoai);
}

if (failed > 0) {
  console.error(`\n${failed} test FAIL`);
  process.exit(1);
}
console.log('\nTất cả test sao lưu kho ảnh PASS');
