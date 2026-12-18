// Diễn tập "Khôi phục" theo docs/TRIEN-KHAI.md mục G, bước 5, trên PGlite
// (không đụng Supabase thật). Lỗi audit CROSS-02: chạy schema.sql + 101 ở
// project mới đã chèn sẵn dòng quy_cai_dat id=1, nên bản "chi-du-lieu" đụng
// khóa chính và cả giao dịch nạp bị hủy.
//
// Test đọc đúng lệnh psql trong tài liệu, chạy các câu -c theo thứ tự trong
// MỘT giao dịch, rồi nạp dữ liệu mọi bảng public (trừ accounts, như
// sao-luu.yml bỏ) chép từ một database nguồn, giống bản pg_dump --data-only.
// Sửa lệnh trong tài liệu hoặc thêm dòng mặc định vào SQL mà quên bước dọn
// thì test này đỏ.
// Chạy: node scripts/test-khoi-phuc.mjs
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createDb } from './pg-harness.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const sql101 = readFileSync(join(root, 'supabase/migrations/101_quy_ho.sql'), 'utf8');
const doc = readFileSync(join(root, 'docs/TRIEN-KHAI.md'), 'utf8');

// Lệnh nạp bản chỉ-dữ-liệu trong tài liệu: lấy các câu -c "…" theo thứ tự.
const cmdLine = doc.split(/\r?\n/).find((l) => /psql .*--single-transaction.*chi-du-lieu\.sql/.test(l)) ?? '';
const preSql = [...cmdLine.matchAll(/-c "([^"]+)"/g)].map((m) => m[1]);

const src = await createDb();
const { ok, finish } = src;
ok(cmdLine !== '' && /ON_ERROR_STOP=1/.test(cmdLine), 'tai lieu co lenh psql nap ban chi-du-lieu (mot giao dich, dung khi loi)');
ok(preSql.some((s) => /session_replication_role\s*=\s*replica/i.test(s)), 'lenh tat trigger/khoa ngoai khi nap: ' + JSON.stringify(preSql));

// ---- Database nguồn: project đang chạy, có dữ liệu ----
await src.db.exec(sql101);
await src.sys('select 1'); // ngữ cảnh SQL Editor (không JWT)
await src.db.exec(`
insert into public.members (id, ho_ten, vai_tro, gioi_tinh, doi, id_bo, so_dien_thoai) values
 ('D1_001', 'CỤ TỔ', 'xuat_dinh', 'Nam', 1, '', ''),
 ('D2_001', 'CON TRƯỞNG', 'xuat_dinh', 'Nam', 2, 'D1_001', '0901');
insert into public.pending_requests (req_id, ts, target_id, type, note, by, changes)
 values ('P1', 1, 'D2_001', 'CAP_NHAT_MOI', '', 'Cháu', '{"nghe_nghiep":{"old":"","new":"Kỹ sư"}}');
update public.quy_cai_dat set so_du_dau = 5000000, so_tai_khoan = '0123456789', chu_tai_khoan = 'QUY HO' where id = 1;`);

const tables = async (db) => (await db.query(
  `select table_name as t from information_schema.tables
    where table_schema = 'public' and table_type = 'BASE TABLE' order by 1`)).rows.map((r) => r.t);
const count = async (db, t) => (await db.query(`select count(*)::int as n from public."${t}"`)).rows[0].n;
// Cột ghi được (bỏ cột sinh tự động), giống danh sách cột trong COPY của pg_dump.
const cols = async (db, t) => (await db.query(
  `select column_name as c from information_schema.columns
    where table_schema = 'public' and table_name = $1 and is_generated = 'NEVER'
    order by ordinal_position`, [t])).rows.map((r) => r.c);

const dump = [];
for (const t of await tables(src.db)) {
  if (t === 'accounts') continue;
  const n = await count(src.db, t);
  if (n === 0) continue;
  const c = await cols(src.db, t);
  const list = c.map((x) => `"${x}"`).join(', ');
  const json = (await src.db.query(`select coalesce(json_agg(r), '[]'::json) as j from (select ${list} from public."${t}") r`)).rows[0].j;
  dump.push({ t, n, list, json: JSON.stringify(json) });
}
ok(dump.some((d) => d.t === 'members') && dump.some((d) => d.t === 'quy_cai_dat'),
  'ban sao luu gia lap co members va quy_cai_dat: ' + dump.map((d) => `${d.t}=${d.n}`).join(', '));

// Nạp vào project mới vừa chạy schema.sql + 101, đúng thứ tự trong tài liệu.
async function restore(pre) {
  const dst = await createDb();
  await dst.db.exec(sql101);
  const seeded = [];
  for (const t of await tables(dst.db)) if ((await count(dst.db, t)) > 0) seeded.push(t);
  try {
    await dst.db.exec('begin');
    for (const s of pre) await dst.db.exec(s);
    for (const d of dump) {
      await dst.db.query(
        `insert into public."${d.t}" (${d.list}) overriding system value
         select ${d.list} from json_populate_recordset(null::public."${d.t}", $1::json)`, [d.json]);
    }
    await dst.db.exec('commit');
  } catch (e) {
    await dst.db.exec('rollback');
    return { error: e.message, seeded };
  }
  const counts = {};
  for (const d of dump) counts[d.t] = await count(dst.db, d.t);
  const coTo = (await dst.db.query(`select ho_ten from public.members where id = 'D1_001'`)).rows[0];
  const quy = (await dst.db.query(`select so_du_dau, so_tai_khoan from public.quy_cai_dat`)).rows;
  return { counts, coTo, quy, seeded };
}

// Không có bước dọn: tái hiện đúng lỗi audit tìm ra.
const thieu = await restore(preSql.filter((s) => /session_replication_role/i.test(s)));
ok(/duplicate key|quy_cai_dat_pkey/.test(thieu.error ?? ''), 'thieu buoc don quy_cai_dat thi nap that bai: ' + (thieu.error ?? 'khong loi'));

// Đúng lệnh trong tài liệu.
const r = await restore(preSql);
ok(!r.error, 'nap theo dung lenh trong tai lieu: ' + (r.error ?? 'thanh cong'));
if (!r.error) {
  ok(dump.every((d) => r.counts[d.t] === d.n), 'du so dong moi bang: ' + JSON.stringify(r.counts));
  ok(r.coTo?.ho_ten === 'CỤ TỔ', 'du lieu nguoi giu nguyen');
  ok(r.quy.length === 1 && Number(r.quy[0].so_du_dau) === 5000000 && r.quy[0].so_tai_khoan === '0123456789',
    'cai dat quy lay theo ban sao luu, khong con dong mac dinh: ' + JSON.stringify(r.quy));
}
// Mọi bảng mà schema.sql + 101 chèn sẵn dòng phải được dọn trong lệnh.
const clearedAll = r.seeded.every((t) => preSql.some((s) => new RegExp(`delete\\s+from\\s+public\\.${t}\\b`, 'i').test(s)));
ok(clearedAll, 'bang co dong mac dinh sau khi cai moi deu duoc don truoc khi nap: ' + JSON.stringify(r.seeded));

finish();
