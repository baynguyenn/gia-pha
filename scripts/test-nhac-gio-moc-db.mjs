// Test bảng gio_reminder_log có cột moc (nhắc giỗ nhiều mốc qua email) trong
// supabase/schema.sql trên Postgres cục bộ (PGlite) — KHÔNG đụng Supabase thật:
//   - một lần giỗ ghi được nhiều mốc (7, 3, 1, 0), cùng mốc thì trùng khóa;
//   - database cũ (khóa member_id, gio_date) chạy lại schema.sql thì có cột
//     moc, dòng cũ giữ nguyên với moc = -1, khóa chính đổi sang 3 cột;
//   - chạy lại schema.sql lần nữa vẫn đúng; người dùng app không đọc được bảng;
//   - dòng cài đặt mới mặc định nhắc lần đầu trước 7 ngày.
// Chạy: node scripts/test-nhac-gio-moc-db.mjs
import { createDb, readSchema } from './pg-harness.mjs';

const { db, sys, as, who, ok, finish } = await createDb();

const pkCols = async () =>
  (
    await sys(`
      select array_agg(a.attname::text order by a.attname) as cols
      from pg_constraint c
      join pg_attribute a on a.attrelid = c.conrelid and a.attnum = any (c.conkey)
      where c.conrelid = 'public.gio_reminder_log'::regclass and c.contype = 'p'`)
  ).rows[0].cols ?? [];
const insertLog = async (memberId, gioDate, moc) => {
  try {
    await db.query(`insert into public.gio_reminder_log (member_id, gio_date, moc) values ($1, $2, $3)`, [
      memberId,
      gioDate,
      moc,
    ]);
    return null;
  } catch (err) {
    return err;
  }
};

// 1. Database mới: khóa chính gồm moc, một lần giỗ ghi được nhiều mốc.
ok(JSON.stringify(await pkCols()) === JSON.stringify(['gio_date', 'member_id', 'moc']), 'database mới: khóa chính (member_id, gio_date, moc)');
let errs = [];
for (const moc of [7, 3, 1, 0]) errs.push(await insertLog('Z1', '2026-08-27', moc));
ok(errs.every((e) => e === null), `một lần giỗ ghi được 4 mốc 7, 3, 1, 0${errs.find(Boolean) ? ' — ' + errs.find(Boolean).message : ''}`);
const dup = await insertLog('Z1', '2026-08-27', 3);
ok(dup !== null && /duplicate|unique/i.test(dup.message), 'cùng một mốc ghi hai lần thì trùng khóa (không nhắc trùng)');
await db.query(
  `insert into public.gio_reminder_log (member_id, gio_date, moc) values ('Z1', '2026-08-27', 3)
   on conflict (member_id, gio_date, moc) do nothing`,
);
ok(true, 'ghi kiểu on_conflict (member_id, gio_date, moc) do nothing chạy được (khớp hàm /api/remind-gio)');

// 2. Người dùng app (đã đăng nhập) không đọc được nhật ký.
const ADM_ID = '00000000-0000-0000-0000-0000000000c1';
await db.exec(`
insert into public.members (id, ho_ten, vai_tro, gioi_tinh, doi, id_bo) values ('T', 'CỤ TỔ', 'xuat_dinh', 'Nam', 1, '');
insert into auth.users (id, email, raw_user_meta_data) values ('${ADM_ID}', 'admin@ho.vn', '{"full_name":"Trưởng họ"}');
select public.bootstrap_admin('admin@ho.vn');`);
const x = await as(who(ADM_ID), `select * from public.gio_reminder_log`);
ok(Boolean(x.e) || x.rows.length === 0, 'kể cả Admin trong app cũng không đọc được bảng nhật ký (chỉ khóa service)');

// 3. Database cũ: bảng nhật ký khóa (member_id, gio_date), chưa có cột moc.
await db.exec(`
drop table public.gio_reminder_log;
create table public.gio_reminder_log (
  member_id text not null,
  gio_date date not null,
  sent_at timestamptz not null default now(),
  primary key (member_id, gio_date)
);
insert into public.gio_reminder_log (member_id, gio_date) values ('OLD', '2026-09-01');`);
await db.exec(readSchema());
const oldRow = (await sys(`select member_id, gio_date::text as d, moc from public.gio_reminder_log`)).rows;
ok(
  oldRow.length === 1 && oldRow[0].member_id === 'OLD' && oldRow[0].d === '2026-09-01' && oldRow[0].moc === -1,
  `nâng cấp: dòng cũ giữ nguyên, moc = -1 (${JSON.stringify(oldRow)})`,
);
ok(JSON.stringify(await pkCols()) === JSON.stringify(['gio_date', 'member_id', 'moc']), 'nâng cấp: khóa chính đổi sang (member_id, gio_date, moc)');
errs = [await insertLog('OLD', '2026-09-01', 3), await insertLog('OLD', '2026-09-01', 1)];
ok(errs.every((e) => e === null), 'nâng cấp xong: lần giỗ cũ ghi thêm được các mốc mới');

// 4. Chạy lại schema.sql lần nữa: không lỗi, không mất dòng.
await db.exec(readSchema());
const n = (await sys(`select count(*)::int as n from public.gio_reminder_log`)).rows[0].n;
ok(n === 3 && JSON.stringify(await pkCols()) === JSON.stringify(['gio_date', 'member_id', 'moc']), 'chạy lại schema.sql: giữ đủ 3 dòng, khóa chính không đổi');

// 5. Cài đặt nhắc giỗ: dòng mới mặc định nhắc lần đầu trước 7 ngày; dòng đã lưu không bị đổi.
await db.exec(`delete from public.app_settings; insert into public.app_settings (id) values ('default');`);
let days = (await sys(`select reminder_days_before as d from public.app_settings where id = 'default'`)).rows[0].d;
ok(days === 7, `dòng cài đặt mới: nhắc lần đầu trước 7 ngày (thấy ${days})`);
await db.exec(`update public.app_settings set reminder_days_before = 3 where id = 'default';`);
await db.exec(readSchema());
days = (await sys(`select reminder_days_before as d from public.app_settings where id = 'default'`)).rows[0].d;
ok(days === 3, `chạy lại schema.sql không đổi số ngày Admin đã lưu (thấy ${days})`);

finish();
