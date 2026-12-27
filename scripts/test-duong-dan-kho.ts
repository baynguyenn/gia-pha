// Test đổi link ký của kho ảnh về đường dẫn trong kho (src/utils/media.ts).
// Lưu lại bài kể có ghi âm cũ phải ghi đường dẫn "<mã người>/audio-…", không
// ghi link ký: link ký hết hạn, và policy của trưởng chi chỉ nhận đường dẫn.
// Chạy: node scripts/run-tests.mjs duong-dan-kho
import { storagePathFromUrl } from '../src/utils/mediaPath';

let pass = 0;
let fail = 0;
function check(name: string, cond: boolean, detail?: unknown) {
  if (cond) {
    pass++;
    console.log(`  ✓ ${name}`);
  } else {
    fail++;
    console.log(`  ✗ ${name}`, detail ?? '');
  }
}

const signed =
  'https://abc.supabase.co/storage/v1/object/sign/gia-pha-media/M12/audio-1700000000000-x1y2z3.webm?token=eyJhbGciOi';
check('link ký → đường dẫn trong kho', storagePathFromUrl(signed) === 'M12/audio-1700000000000-x1y2z3.webm', storagePathFromUrl(signed));
check(
  'link công khai kiểu cũ → đường dẫn',
  storagePathFromUrl('https://abc.supabase.co/storage/v1/object/public/gia-pha-media/avatars/M1/a.jpg') === 'avatars/M1/a.jpg',
);
check('đã là đường dẫn thì giữ nguyên', storagePathFromUrl('M12/audio-1.webm') === 'M12/audio-1.webm');
check('mã hóa %20 được giải', storagePathFromUrl('https://abc.supabase.co/storage/v1/object/sign/gia-pha-media/M%2012/a.webm?t=1') === 'M 12/a.webm');
check('link ngoài kho: không đổi được', storagePathFromUrl('https://example.com/a.webm') === null);
check('chuỗi rỗng', storagePathFromUrl('') === null);

console.log(`\n${pass} đạt, ${fail} trượt`);
if (fail > 0) process.exit(1);
