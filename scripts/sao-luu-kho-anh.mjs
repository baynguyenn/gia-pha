// Sao lưu / khôi phục kho ảnh và ghi âm (Supabase Storage, kho gia-pha-media).
// Sao lưu:   node scripts/sao-luu-kho-anh.mjs [thư-mục-ra]        (mặc định: sao-luu-anh)
// Khôi phục: node scripts/sao-luu-kho-anh.mjs --khoi-phuc <thư-mục>
// Ghi kết quả vào database (để Admin xem trong app, mục Tình trạng hệ thống):
//            node scripts/sao-luu-kho-anh.mjs --ghi-ket-qua <ok|loi> <loai> [tệp...]
//            loai: database hoặc anh; cỡ = tổng cỡ các tệp có thật trong danh sách.
// Cần biến môi trường SUPABASE_URL và SUPABASE_SERVICE_ROLE_KEY (không bao giờ in khóa ra log).
import { createHash } from 'node:crypto';
import { mkdir, readFile, stat, writeFile } from 'node:fs/promises';
import { dirname, join, resolve, sep } from 'node:path';
import { pathToFileURL } from 'node:url';

export const TEN_KHO = 'gia-pha-media';

/**
 * Loại khóa Supabase, đoán từ hình dạng (không gọi mạng, không in khóa).
 * Khóa công khai (anon / sb_publishable_) vẫn liệt kê được kho nhưng RLS giấu
 * hết tệp, nên bản sao lưu ra rỗng mà không báo lỗi: phải chặn từ đầu.
 * @returns {'service' | 'cong-khai' | 'khong-ro'}
 */
export function loaiKhoa(khoa) {
  const k = String(khoa ?? '').trim();
  if (k.startsWith('sb_secret_')) return 'service';
  if (k.startsWith('sb_publishable_')) return 'cong-khai';
  const phan = k.split('.');
  if (phan.length === 3) {
    try {
      const role = JSON.parse(Buffer.from(phan[1], 'base64url').toString('utf8'))?.role;
      if (role === 'service_role') return 'service';
      if (role === 'anon' || role === 'authenticated') return 'cong-khai';
    } catch {
      // không đọc được phần giữa của JWT: để 'khong-ro'
    }
  }
  return 'khong-ro';
}
const TRANG = 1000;
const SO_LAN_THU = 3;

// Đường dẫn đối tượng hợp lệ: không rỗng, không có "..", không bắt đầu bằng / hay \,
// không có ký tự điều khiển.
export function duongDanAnToan(p) {
  if (typeof p !== 'string' || p.length === 0) return false;
  if (p.startsWith('/') || p.startsWith('\\')) return false;
  // eslint-disable-next-line no-control-regex
  if (/[\u0000-\u001f\u007f]/.test(p)) return false;
  if (p.split(/[\\/]/).some((phan) => phan === '..')) return false;
  return true;
}

// Trả về đường dẫn tuyệt đối trong thư mục đích, hoặc ném lỗi nếu không an toàn.
export function duongDanDich(thuMuc, p) {
  if (!duongDanAnToan(p)) throw new Error(`Đường dẫn không an toàn: ${JSON.stringify(p)}`);
  const goc = resolve(thuMuc);
  const dich = resolve(goc, ...p.split('/'));
  if (!dich.startsWith(goc + sep)) {
    throw new Error(`Đường dẫn nằm ngoài thư mục đích: ${JSON.stringify(p)}`);
  }
  return dich;
}

// Liệt kê đệ quy toàn bộ kho. Trả về mảng { path, size, updated_at, mimetype }.
export async function lietKeDeQuy(client, kho = TEN_KHO, prefix = '') {
  const ketQua = [];
  const bucket = client.storage.from(kho);
  let offset = 0;
  for (;;) {
    const { data, error } = await bucket.list(prefix, {
      limit: TRANG,
      offset,
      sortBy: { column: 'name', order: 'asc' },
    });
    if (error) throw new Error(`Không liệt kê được "${prefix}": ${error.message}`);
    const muc = data ?? [];
    for (const m of muc) {
      const duong = prefix ? `${prefix}/${m.name}` : m.name;
      if (m.id === null) {
        ketQua.push(...(await lietKeDeQuy(client, kho, duong)));
      } else {
        ketQua.push({
          path: duong,
          size: m.metadata?.size ?? null,
          updated_at: m.updated_at ?? null,
          mimetype: m.metadata?.mimetype ?? null,
        });
      }
    }
    if (muc.length < TRANG) break;
    offset += TRANG;
  }
  return ketQua;
}

async function thuLai(viec) {
  let loiCuoi;
  for (let i = 1; i <= SO_LAN_THU; i++) {
    try {
      return await viec();
    } catch (e) {
      loiCuoi = e;
      if (i < SO_LAN_THU) await new Promise((r) => setTimeout(r, 500 * i));
    }
  }
  throw loiCuoi;
}

export async function saoLuu(client, thuMucRa, nhat = console.log) {
  const danhSach = await lietKeDeQuy(client);
  const bucket = client.storage.from(TEN_KHO);
  const daLuu = [];
  let loi = 0;
  let tongByte = 0;
  for (const t of danhSach) {
    try {
      const dich = duongDanDich(thuMucRa, t.path);
      const buf = await thuLai(async () => {
        const { data, error } = await bucket.download(t.path);
        if (error) throw new Error(error.message);
        return Buffer.from(await data.arrayBuffer());
      });
      await mkdir(dirname(dich), { recursive: true });
      await writeFile(dich, buf);
      tongByte += buf.length;
      daLuu.push({
        path: t.path,
        size: buf.length,
        sha256: createHash('sha256').update(buf).digest('hex'),
        updated_at: t.updated_at,
        mimetype: t.mimetype,
      });
    } catch (e) {
      loi++;
      nhat(`LỖI tệp ${t.path}: ${e.message}`);
    }
  }
  await mkdir(resolve(thuMucRa), { recursive: true });
  await writeFile(
    join(resolve(thuMucRa), 'danh-sach.json'),
    JSON.stringify({ kho: TEN_KHO, tao_luc: new Date().toISOString(), tep: daLuu }, null, 2),
  );
  nhat(`Đã sao lưu ${daLuu.length} tệp, tổng ${(tongByte / 1048576).toFixed(2)} MB, lỗi ${loi}.`);
  return { soTep: daLuu.length, tongByte, loi };
}

export async function khoiPhuc(client, thuMuc, nhat = console.log) {
  const goc = resolve(thuMuc);
  const ds = JSON.parse(await readFile(join(goc, 'danh-sach.json'), 'utf8'));
  const bucket = client.storage.from(TEN_KHO);
  let tai = 0;
  let boQua = 0;
  let loi = 0;
  for (const t of ds.tep ?? []) {
    try {
      const nguon = duongDanDich(goc, t.path);
      const buf = await readFile(nguon);
      const sha = createHash('sha256').update(buf).digest('hex');
      if (t.sha256 && sha !== t.sha256) throw new Error('sha256 không khớp, tệp sao lưu bị hỏng');
      const { error } = await thuLai(async () => {
        const r = await bucket.upload(t.path, buf, {
          upsert: false,
          contentType: t.mimetype || undefined,
        });
        // Tệp đã có: không phải lỗi, không thử lại.
        if (r.error && !/already exists|Duplicate/i.test(r.error.message)) {
          throw new Error(r.error.message);
        }
        return r;
      });
      if (error) {
        boQua++;
      } else {
        tai++;
      }
    } catch (e) {
      loi++;
      nhat(`LỖI tệp ${t.path}: ${e.message}`);
    }
  }
  nhat(`Khôi phục xong: tải lên ${tai}, bỏ qua (đã có) ${boQua}, lỗi ${loi}.`);
  return { tai, boQua, loi };
}

/** Tổng cỡ (byte) các tệp có thật trong danh sách; tệp thiếu tính 0. */
export async function tongCoTep(tep) {
  let tong = 0;
  for (const t of tep) {
    try {
      const s = await stat(t);
      if (s.isFile()) tong += s.size;
    } catch {
      // tệp không có (bước trước hỏng): bỏ qua
    }
  }
  return tong;
}

/**
 * Ghi một dòng nhật ký sao lưu (hàm record_backup trong database). Lỗi ghi
 * không làm hỏng lần sao lưu: chỉ báo ra log.
 */
export async function ghiKetQua(client, { loai, ketQua, dungLuong, ghiChu }, nhat = console.log) {
  if (!['database', 'anh'].includes(loai)) throw new Error(`Loại sao lưu lạ: ${loai}`);
  if (!['ok', 'loi'].includes(ketQua)) throw new Error(`Kết quả lạ: ${ketQua}`);
  const { error } = await client.rpc('record_backup', {
    p_loai: loai,
    p_ket_qua: ketQua,
    p_dung_luong: Math.max(0, Math.trunc(dungLuong || 0)),
    p_ghi_chu: ghiChu ?? '',
  });
  if (error) {
    nhat(`Chưa ghi được kết quả sao lưu vào database: ${error.message}`);
    return false;
  }
  nhat(`Đã ghi kết quả sao lưu ${loai}: ${ketQua}.`);
  return true;
}

/**
 * Client Supabase tối thiểu, chỉ dùng fetch có sẵn của Node: đúng các hàm mà
 * script này cần, cùng cách gọi và cách trả { data, error } như supabase-js.
 * KHÔNG import thư viện ngoài: workflow sao lưu cố ý không chạy npm ci để khóa
 * service_role không lọt vào script cài đặt của các gói.
 */
export function taoClient(url, khoa) {
  const goc = url.trim().replace(/\/+$/, '');
  const k = khoa.trim();
  const goi = async (duong, { method = 'POST', headers = {}, body, doc = 'json' } = {}) => {
    try {
      const r = await fetch(`${goc}${duong}`, {
        method,
        headers: { apikey: k, Authorization: `Bearer ${k}`, ...headers },
        body,
        signal: AbortSignal.timeout(120_000),
      });
      if (!r.ok) {
        const chu = await r.text();
        let loi = chu.slice(0, 300);
        try {
          const j = JSON.parse(chu);
          loi = j.message || j.error || loi;
        } catch {
          // không phải JSON: giữ nguyên chữ
        }
        return { data: null, error: { message: `${loi || r.statusText} (HTTP ${r.status})` } };
      }
      if (doc === 'blob') return { data: await r.blob(), error: null };
      const chu = await r.text();
      return { data: chu ? JSON.parse(chu) : null, error: null };
    } catch (e) {
      return { data: null, error: { message: e.cause?.message || e.message } };
    }
  };
  const json = (o) => ({ headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(o) });
  const maHoa = (p) => p.split('/').map(encodeURIComponent).join('/');
  return {
    storage: {
      from: (kho) => ({
        list: (prefix, tuyChon) => goi(`/storage/v1/object/list/${kho}`, json({ prefix, ...tuyChon })),
        download: (p) => goi(`/storage/v1/object/${kho}/${maHoa(p)}`, { method: 'GET', doc: 'blob' }),
        upload: (p, buf, { upsert = false, contentType } = {}) =>
          goi(`/storage/v1/object/${kho}/${maHoa(p)}`, {
            headers: { 'Content-Type': contentType || 'application/octet-stream', 'x-upsert': String(upsert) },
            body: buf,
          }),
      }),
    },
    rpc: (ham, thamSo) => goi(`/rest/v1/rpc/${ham}`, json(thamSo)),
  };
}

async function main() {
  const url = process.env.SUPABASE_URL;
  const khoa = process.env.SUPABASE_SERVICE_ROLE_KEY;
  const thieu = [];
  if (!url) thieu.push('SUPABASE_URL');
  if (!khoa) thieu.push('SUPABASE_SERVICE_ROLE_KEY');
  if (thieu.length) {
    console.error(`Thiếu biến môi trường: ${thieu.join(', ')}.`);
    process.exit(1);
  }
  const loai = loaiKhoa(khoa);
  if (loai === 'cong-khai') {
    console.error(
      'SUPABASE_SERVICE_ROLE_KEY đang là khóa công khai (anon / publishable): khóa này không thấy tệp nào nên bản sao lưu sẽ rỗng. ' +
        'Dán khóa service_role (Project Settings → API Keys → Legacy API keys) hoặc khóa sb_secret_.',
    );
    process.exit(1);
  }
  if (loai === 'khong-ro') {
    console.warn('Cảnh báo: không nhận ra loại khóa SUPABASE_SERVICE_ROLE_KEY; nếu bản sao lưu rỗng bất thường, hãy kiểm lại khóa.');
  }
  const client = taoClient(url, khoa);
  const args = process.argv.slice(2);
  try {
    if (args[0] === '--ghi-ket-qua') {
      const [, ketQua, loai, ...tep] = args;
      const runId = process.env.GITHUB_RUN_ID;
      const ghi = await ghiKetQua(client, {
        loai,
        ketQua,
        dungLuong: await tongCoTep(tep),
        ghiChu: runId ? `GitHub Actions, lần chạy ${runId}` : 'Chạy tay',
      });
      process.exit(ghi ? 0 : 1);
    }
    if (args[0] === '--khoi-phuc') {
      if (!args[1]) {
        console.error('Cách dùng: node scripts/sao-luu-kho-anh.mjs --khoi-phuc <thư-mục>');
        process.exit(1);
      }
      const r = await khoiPhuc(client, args[1]);
      process.exit(r.loi > 0 ? 1 : 0);
    }
    const r = await saoLuu(client, args[0] ?? 'sao-luu-anh');
    process.exit(r.loi > 0 ? 1 : 0);
  } catch (e) {
    console.error(`Lỗi: ${e.message}`);
    process.exit(1);
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  await main();
}
