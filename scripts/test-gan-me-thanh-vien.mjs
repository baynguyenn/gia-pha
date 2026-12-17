// Test RPC set_child_mother (gán / gỡ mẹ cho con của chồng một người vợ)
// trên Postgres cục bộ bằng PGlite — KHÔNG đụng Supabase thật.
// Admin và trưởng chi (trong chi) ghi được; Thành viên phải gửi đề xuất.
// Chạy: node scripts/test-gan-me-thanh-vien.mjs
import { createDb } from './pg-harness.mjs';

const { db, as, ok, finish } = await createDb();
await db.exec(`
insert into public.members(id, ho_ten, vai_tro, gioi_tinh, doi, id_bo, id_chong) values
 ('B','BỐ','xuat_dinh','Nam',5,'',''),
 ('V1','VỢ CẢ','vo_dau','Nữ',5,'','B'),
 ('V2','VỢ HAI','vo_dau','Nữ',5,'','B'),
 ('C1','CON 1','xuat_dinh','Nam',6,'B',''),
 ('C2','CON 2','xuat_dinh','Nam',6,'B',''),
 ('X','NGƯỜI KHÁC','xuat_dinh','Nam',6,'Z','');
update public.members set xac_nhan='da_xac_nhan', xac_nhan_boi='Thành viên xác nhận – A' where id='C2';`);

// Tài khoản kiểu cũ (vai trò ở app_metadata) đủ để kiểm hàm này.
const mem = { role: 'authenticated', app_metadata: { role: 'member' } };
const adm = { role: 'authenticated', app_metadata: { role: 'admin' } };
const none = { role: 'authenticated', app_metadata: {} };
const call = (m, ch, ten = 'Nguyễn Văn A', note = 'Xác nhận thông tin — test') =>
  `select * from public.set_child_mother('${m}','${JSON.stringify(ch)}'::jsonb,'${ten}','${note}','b1')`;
const row = async (id) => (await db.query(
  `select id_me,version,xac_nhan,xac_nhan_boi,last_changed_by,last_change_source from public.members where id='${id}'`)).rows[0];

let x = await as(adm, call('V1', [{ id: 'C1', assign: true, version: 1 }, { id: 'C2', assign: true, version: 1 }]));
ok(!x.e && x.rows.length === 2, 'admin gan 2 con cho V1: ' + (x.e || x.rows.length + ' dong'));
const c1 = await row('C1');
const c2 = await row('C2');
ok(c1.id_me === 'V1' && c1.version === 2 && c1.last_change_source === 'admin_direct' && c1.last_changed_by === 'Nguyễn Văn A',
  'C1 id_me=V1, version 2, ghi ten va nguon');
ok(c2.xac_nhan === 'chua' && c2.xac_nhan_boi.startsWith('Bỏ tích xanh'), 'C2 dang tich xanh -> bo tich');
const log = (await db.query(
  `select field,old_value,new_value,changed_by,source from public.member_changes where member_id='C1' and field='id_me'`)).rows;
ok(log.length === 1 && log[0].new_value === 'V1' && log[0].changed_by === 'Nguyễn Văn A' && log[0].source === 'admin_direct',
  'nhat ky id_me C1: ' + JSON.stringify(log));

x = await as(adm, call('V2', [{ id: 'C1', assign: true, version: 1 }]));
ok(x.e && /vua doi/.test(x.e), 'lech version bi chan: ' + x.e);
x = await as(adm, call('V2', [{ id: 'C1', assign: true, version: 2 }, { id: 'C2', assign: true, version: 1 }]));
ok(x.e && /vua doi/.test(x.e) && (await row('C1')).id_me === 'V1', 'mot dong sai -> khong dong nao ghi');
x = await as(adm, call('V2', [{ id: 'C1', assign: false, version: 2 }]));
ok(x.e && /khong dang gan/.test(x.e), 'go me khong phai me hien tai bi chan');
x = await as(adm, call('V1', [{ id: 'X', assign: true, version: 1 }]));
ok(x.e && /khong phai con/.test(x.e), 'con nguoi khac bi chan');
x = await as(adm, call('C1', [{ id: 'C2', assign: true, version: 2 }]));
ok(x.e && /khong phai vo/.test(x.e), 'me khong phai vo bi chan');
x = await as(adm, call('V1', [{ id: 'C1', assign: false, version: 2 }], '  '));
ok(x.e && /Thieu ten/.test(x.e), 'thieu ten bi chan');
x = await as(none, call('V1', [{ id: 'C1', assign: false, version: 2 }]));
ok(x.e && /Chua dang nhap/.test(x.e), 'khong vai tro bi chan');
x = await as(null, call('V1', [{ id: 'C1', assign: false, version: 2 }]));
ok(!!x.e, 'anon khong goi duoc: ' + x.e);
x = await as(adm, call('V1', [{ id: 'C1', assign: 'yes', version: 2 }]));
ok(x.e && /Thieu lua chon/.test(x.e), 'assign khong phai boolean bi chan');
x = await as(adm, call('V1', [{ id: 'C1', assign: false, version: 2 }, { id: 'C1', assign: false, version: 2 }]));
ok(x.e && /lap lai/.test(x.e), 'lap nguoi con bi chan');
x = await as(adm, call('V1', []));
ok(x.e && /Khong co thay doi/.test(x.e), 'mang rong bi chan');
x = await as(adm, call('V2', [{ id: 'C1', assign: true, version: 2 }]));
ok(!x.e && (await row('C1')).id_me === 'V2', 'chuyen C1 sang V2');
x = await as(adm, call('V2', [{ id: 'C1', assign: false, version: 3 }]));
ok(!x.e && (await row('C1')).id_me === '', 'go me V2 cua C1');

// Thành viên: không ghi được bằng đường nào, phải gửi đề xuất.
x = await as(mem, call('V1', [{ id: 'C1', assign: true, version: 4 }]));
ok(x.e && /chi gui de xuat/.test(x.e) && (await row('C1')).id_me === '', 'thanh vien gan me phai qua de xuat: ' + x.e);
x = await as(mem, `update public.members set id_me='V2' where id='C1' returning id`);
ok(x.e || x.rows.length === 0, 'thanh vien khong ghi thang bang members');
x = await as(mem, `select * from public.save_members('[{"id":"C1","ho_ten":"CON 1","doi":6,"id_me":"V2","expected_version":4}]'::jsonb)`);
ok(x.e && /Chi Admin/.test(x.e), 'thanh vien khong goi duoc save_members');
finish();
