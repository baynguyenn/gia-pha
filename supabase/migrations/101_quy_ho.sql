-- =====================================================================
-- 101_quy_ho.sql — Sổ quỹ họ, giai đoạn 1 (xem docs/QUY-HO.md):
-- đợt thu (giỗ họ...), danh sách phải thu tự sinh từ cây, trưởng chi
-- ghi thu trong chi, tổng hợp theo chi.
--
-- Chạy SAU 100_tai_khoan_ca_nhan.sql. Chạy lại nhiều lần vẫn an toàn.
-- Chạy lại schema.sql hoặc 100 không làm mất dữ liệu quỹ.
--
-- App chỉ GHI SỔ, không giữ tiền. Mọi đọc / ghi đi qua RPC bên dưới;
-- không ai đọc hay ghi thẳng bảng, để quyền theo chi kiểm ở một chỗ.
--
-- Quyền:
--   admin      : tạo / sửa / chốt / xóa đợt, lập danh sách, ghi thu và
--                hủy phiếu mọi chi.
--   truong_chi : xem danh sách và phiếu trong chi; ghi thu, miễn, sửa số
--                tiền, thêm người trong chi; hủy phiếu do chính mình ghi.
--   member     : xem tổng của cả họ và các dòng của nhà mình (mình, bố,
--                chồng).
-- Phiếu thu không sửa, không xóa: ghi sai thì hủy (có lý do) rồi ghi lại.
-- Mọi thao tác ghi vào quy_nhat_ky.
--
-- Chi của một người = gốc chi gần nhất (đời lớn nhất) trong các gốc của
-- trưởng chi đang hoạt động. Đợt đang mở thì tính theo trưởng chi hiện
-- tại; chốt đợt thì đóng băng chi vào danh sách.
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. Bảng
-- ---------------------------------------------------------------------
create table if not exists public.quy_dot (
  id uuid primary key default gen_random_uuid(),
  ten text not null check (length(trim(ten)) between 1 and 200),
  -- Năm dương lịch của lễ, dùng để tính tuổi.
  nam integer not null check (nam between 1900 and 2200),
  ngay_le text not null default '',
  muc_moi_suat bigint not null default 0
    check (muc_moi_suat between 0 and 1000000000),
  -- 'dinh': mỗi suất đinh đủ tuổi một suất. 'ho': mỗi hộ một suất.
  cach_tinh text not null default 'dinh' check (cach_tinh in ('dinh', 'ho')),
  tuoi_tu integer not null default 18 check (tuoi_tu between 0 and 120),
  -- Từ tuổi này được miễn (bậc lão). 0 = không miễn theo tuổi.
  tuoi_mien integer not null default 0 check (tuoi_mien between 0 and 150),
  han_thu date,
  ghi_chu text not null default '',
  trang_thai text not null default 'mo' check (trang_thai in ('mo', 'da_chot')),
  created_by uuid,
  created_at timestamptz not null default now(),
  chot_boi uuid,
  chot_luc timestamptz,
  updated_at timestamptz not null default now()
);

-- Danh sách phải thu của một đợt. Không trỏ khóa ngoại sang members: người
-- bị xóa khỏi cây vẫn còn dòng (và phiếu) trong sổ.
create table if not exists public.quy_phai_thu (
  dot_id uuid not null references public.quy_dot (id) on delete cascade,
  member_id text not null,
  ho_ten text not null default '',
  doi integer not null default 0,
  nam_sinh text not null default '',
  so_suat integer not null default 1 check (so_suat between 0 and 100),
  so_tien bigint not null default 0 check (so_tien between 0 and 1000000000),
  mien boolean not null default false,
  ly_do_mien text not null default '',
  -- Người đã sửa tay (miễn, số tiền, ghi chú): lập lại danh sách không
  -- tính lại dòng này.
  sua_tay boolean not null default false,
  nguon text not null default 'tu_dong' check (nguon in ('tu_dong', 'them_tay')),
  ghi_chu text not null default '',
  -- Chi đóng băng lúc chốt đợt (đợt đang mở thì tính theo trưởng chi hiện tại).
  chi_goc text not null default '',
  updated_by uuid,
  updated_by_ten text not null default '',
  updated_at timestamptz not null default now(),
  primary key (dot_id, member_id)
);

create table if not exists public.quy_phieu_thu (
  id uuid primary key default gen_random_uuid(),
  so_phieu bigint generated always as identity,
  dot_id uuid not null references public.quy_dot (id) on delete restrict,
  -- Trống = người ngoài cây (chỉ công đức).
  member_id text not null default '',
  ho_ten text not null check (length(trim(ho_ten)) between 1 and 200),
  loai text not null check (loai in ('dinh', 'cong_duc')),
  so_tien bigint not null check (so_tien between 1 and 1000000000),
  hinh_thuc text not null default 'tien_mat'
    check (hinh_thuc in ('tien_mat', 'chuyen_khoan')),
  ngay_thu date not null,
  ghi_chu text not null default '',
  an_danh boolean not null default false,
  -- Chi lúc ghi phiếu (dùng cho phiếu không gắn người trên cây).
  chi_goc text not null default '',
  nguoi_ghi uuid,
  nguoi_ghi_ten text not null default '',
  created_at timestamptz not null default now(),
  huy boolean not null default false,
  huy_ly_do text not null default '',
  huy_boi uuid,
  huy_boi_ten text not null default '',
  huy_luc timestamptz
);
create index if not exists quy_phieu_thu_dot_member_idx
  on public.quy_phieu_thu (dot_id, member_id);

create table if not exists public.quy_nhat_ky (
  id bigint generated always as identity primary key,
  dot_id uuid,
  member_id text not null default '',
  hanh_dong text not null,
  chi_tiet jsonb not null default '{}'::jsonb,
  actor uuid,
  actor_ten text not null default '',
  at timestamptz not null default now()
);
create index if not exists quy_nhat_ky_dot_idx on public.quy_nhat_ky (dot_id, at desc);

-- Không ai đọc / ghi thẳng bảng (Supabase mặc định cấp quyền bảng mới cho
-- anon và authenticated, nên phải thu lại). RLS bật, không có policy.
alter table public.quy_dot enable row level security;
alter table public.quy_phai_thu enable row level security;
alter table public.quy_phieu_thu enable row level security;
alter table public.quy_nhat_ky enable row level security;
revoke all on public.quy_dot, public.quy_phai_thu, public.quy_phieu_thu,
  public.quy_nhat_ky from public, anon, authenticated;
do $$
declare
  v_seq text;
begin
  foreach v_seq in array array[
    pg_get_serial_sequence('public.quy_phieu_thu', 'so_phieu'),
    pg_get_serial_sequence('public.quy_nhat_ky', 'id')]
  loop
    if v_seq is not null then
      execute format('revoke all on sequence %s from public, anon, authenticated', v_seq);
    end if;
  end loop;
end $$;

-- ---------------------------------------------------------------------
-- 2. Phiếu thu không sửa, không xóa (chỉ được hủy một lần)
-- ---------------------------------------------------------------------
create or replace function public.quy_phieu_thu_guard() returns trigger
language plpgsql set search_path = public as $$
declare
  v_huy_cols text[] := array['huy', 'huy_ly_do', 'huy_boi', 'huy_boi_ten', 'huy_luc'];
begin
  if public.is_system_context() then
    if tg_op = 'DELETE' then
      return old;
    end if;
    return new;
  end if;
  if tg_op = 'DELETE' then
    raise exception 'Không xóa được phiếu thu: hãy hủy phiếu';
  end if;
  if old.huy then
    raise exception 'Phiếu đã hủy, không sửa được';
  end if;
  if not new.huy
     or (to_jsonb(new) - v_huy_cols) is distinct from (to_jsonb(old) - v_huy_cols) then
    raise exception 'Phiếu thu không sửa được: hủy phiếu rồi ghi phiếu mới';
  end if;
  return new;
end;
$$;

drop trigger if exists quy_phieu_thu_guard on public.quy_phieu_thu;
create trigger quy_phieu_thu_guard
  before update or delete on public.quy_phieu_thu
  for each row execute function public.quy_phieu_thu_guard();

-- ---------------------------------------------------------------------
-- 3. Hàm nội bộ
-- ---------------------------------------------------------------------
create or replace function public.quy_ten_nguoi_lam() returns text
language sql stable security definer set search_path = public as $$
  select coalesce(
    nullif(public.my_display_name(), ''),
    case when public.is_system_context() then 'Hệ thống'
         else 'Tài khoản dùng chung' end)
$$;

create or replace function public.quy_ghi_nhat_ky(
  p_dot_id uuid, p_member_id text, p_hanh_dong text, p_chi_tiet jsonb)
returns void
language sql security definer set search_path = public as $$
  insert into public.quy_nhat_ky (dot_id, member_id, hanh_dong, chi_tiet, actor, actor_ten)
  values (p_dot_id, coalesce(p_member_id, ''), p_hanh_dong,
          coalesce(p_chi_tiet, '{}'::jsonb), auth.uid(), public.quy_ten_nguoi_lam())
$$;

-- Gốc chi gần nhất của mỗi người: trong các gốc của trưởng chi đang hoạt
-- động có chứa người đó, lấy gốc có đời lớn nhất (chi con nằm trong chi
-- lớn thì thuộc chi con). UNION khử trùng nên dữ liệu vòng không treo.
create or replace function public.quy_chi_goc_map()
returns table (member_id text, root_id text)
language sql stable security definer set search_path = public as $$
  with recursive roots as (
    select distinct r.root_id
      from public.accounts a, unnest(a.branch_roots) as r(root_id)
     where a.role = 'truong_chi' and a.status = 'hoat_dong'
  ),
  d(root_id, id) as (
    select r.root_id, m.id
      from roots r join public.members m on m.id = r.root_id
    union
    select d.root_id, m.id
      from d join public.members m
        on m.id_bo = d.id or m.id_chong = d.id or m.id_me = d.id
  )
  select distinct on (d.id) d.id, d.root_id
    from d join public.members rm on rm.id = d.root_id
   order by d.id, rm.doi desc, d.root_id
$$;

-- Người phải đóng theo quy tắc của đợt (chưa trừ người đã có trong danh sách).
--   Suất đinh còn sống, tuổi >= tuoi_tu (năm sinh không rõ thì vẫn đưa vào
--   để trưởng chi xem lại). Tuổi >= tuoi_mien (nếu đặt) thì miễn.
--   Theo hộ: chỉ chủ hộ = đã có vợ, hoặc bố đã mất / không có trên cây.
create or replace function public.quy_ung_vien(p_dot_id uuid)
returns table (member_id text, ho_ten text, doi integer, nam_sinh text,
               mien boolean, ly_do_mien text)
language sql stable security definer set search_path = public as $$
  with dt as (
    select * from public.quy_dot where id = p_dot_id
  ),
  m as (
    select mm.id, mm.ho_ten, mm.doi, mm.nam_sinh, mm.id_bo,
           substring(mm.nam_sinh from '(\d{4})')::integer as nam_sinh_so
      from public.members mm
     where mm.vai_tro = 'xuat_dinh' and mm.trang_thai = 'con_song'
  ),
  x as (
    select m.*, dt.cach_tinh, dt.tuoi_tu, dt.tuoi_mien,
           case when m.nam_sinh_so is null then null else dt.nam - m.nam_sinh_so end as tuoi
      from m cross join dt
  )
  select x.id, x.ho_ten, x.doi, x.nam_sinh,
         coalesce(x.tuoi_mien > 0 and x.tuoi >= x.tuoi_mien, false),
         case when x.tuoi_mien > 0 and x.tuoi >= x.tuoi_mien
              then format('Từ %s tuổi', x.tuoi_mien) else '' end
    from x
   where (x.tuoi is null or x.tuoi >= x.tuoi_tu)
     and (x.cach_tinh = 'dinh'
          or exists (select 1 from public.members w
                      where w.vai_tro = 'vo_dau' and w.id_chong = x.id)
          or not exists (select 1 from public.members f
                          where f.id = x.id_bo and f.trang_thai = 'con_song'))
$$;

-- Số tiền suất đinh đã đóng (phiếu chưa hủy) của một người trong đợt.
create or replace function public.quy_da_dong(p_dot_id uuid, p_member_id text)
returns bigint
language sql stable security definer set search_path = public as $$
  select coalesce(sum(t.so_tien), 0)::bigint
    from public.quy_phieu_thu t
   where t.dot_id = p_dot_id and t.member_id = p_member_id
     and t.loai = 'dinh' and not t.huy
$$;

-- ---------------------------------------------------------------------
-- 4. Admin: đợt thu và danh sách
-- ---------------------------------------------------------------------

-- Lập / cập nhật danh sách theo cây hiện tại:
--   thêm người mới đủ điều kiện; dòng tự động chưa ai sửa thì tính lại
--   miễn và số tiền; dòng tự động không còn đủ điều kiện (đã mất, bị xóa
--   khỏi cây...) mà chưa đóng đồng nào thì bỏ; dòng đã sửa tay hoặc đã
--   có phiếu thì giữ. Tên, đời, năm sinh luôn cập nhật theo cây.
create or replace function public.quy_lap_danh_sach(p_dot_id uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  d public.quy_dot;
  v_them integer;
  v_bo integer;
  v_cap integer;
  v_ten text := public.quy_ten_nguoi_lam();
begin
  if not public.is_system_context() and public.my_role() <> 'admin' then
    raise exception 'Chỉ Admin lập danh sách phải thu';
  end if;
  select * into d from public.quy_dot where id = p_dot_id for update;
  if not found then
    raise exception 'Không tìm thấy đợt thu';
  end if;
  if d.trang_thai <> 'mo' then
    raise exception 'Đợt thu đã chốt';
  end if;

  delete from public.quy_phai_thu p
   where p.dot_id = p_dot_id and p.nguon = 'tu_dong' and not p.sua_tay
     and not exists (select 1 from public.quy_ung_vien(p_dot_id) u
                      where u.member_id = p.member_id)
     and not exists (select 1 from public.quy_phieu_thu t
                      where t.dot_id = p_dot_id and t.member_id = p.member_id
                        and t.loai = 'dinh' and not t.huy);
  get diagnostics v_bo = row_count;

  update public.quy_phai_thu p
     set ho_ten = m.ho_ten, doi = m.doi, nam_sinh = m.nam_sinh
    from public.members m
   where p.dot_id = p_dot_id and m.id = p.member_id
     and (p.ho_ten, p.doi, p.nam_sinh) is distinct from (m.ho_ten, m.doi, m.nam_sinh);

  update public.quy_phai_thu p
     set mien = u.mien, ly_do_mien = u.ly_do_mien,
         so_tien = p.so_suat * d.muc_moi_suat,
         updated_by = auth.uid(), updated_by_ten = v_ten, updated_at = now()
    from public.quy_ung_vien(p_dot_id) u
   where p.dot_id = p_dot_id and u.member_id = p.member_id and not p.sua_tay
     and (p.mien, p.ly_do_mien, p.so_tien)
         is distinct from (u.mien, u.ly_do_mien, p.so_suat * d.muc_moi_suat);
  get diagnostics v_cap = row_count;

  insert into public.quy_phai_thu (
    dot_id, member_id, ho_ten, doi, nam_sinh, so_suat, so_tien, mien,
    ly_do_mien, nguon, updated_by, updated_by_ten)
  select p_dot_id, u.member_id, u.ho_ten, u.doi, u.nam_sinh, 1, d.muc_moi_suat,
         u.mien, u.ly_do_mien, 'tu_dong', auth.uid(), v_ten
    from public.quy_ung_vien(p_dot_id) u
  on conflict (dot_id, member_id) do nothing;
  get diagnostics v_them = row_count;

  perform public.quy_ghi_nhat_ky(p_dot_id, '', 'lap_danh_sach',
    jsonb_build_object('them', v_them, 'bo', v_bo, 'cap_nhat', v_cap));
  return jsonb_build_object('them', v_them, 'bo', v_bo, 'cap_nhat', v_cap);
end;
$$;

-- Tạo (p_dot không có id) hoặc sửa đợt thu, rồi lập lại danh sách.
-- p_dot: {id?, ten, nam, ngay_le, muc_moi_suat, cach_tinh, tuoi_tu,
--         tuoi_mien, han_thu ('YYYY-MM-DD' hoặc trống), ghi_chu}
create or replace function public.quy_luu_dot(p_dot jsonb) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  v_id uuid := nullif(p_dot ->> 'id', '')::uuid;
  v_ten text := trim(coalesce(p_dot ->> 'ten', ''));
  v_nam integer := nullif(p_dot ->> 'nam', '')::integer;
  v_ngay_le text := trim(coalesce(p_dot ->> 'ngay_le', ''));
  v_muc bigint := coalesce(nullif(p_dot ->> 'muc_moi_suat', '')::bigint, 0);
  v_cach text := coalesce(nullif(p_dot ->> 'cach_tinh', ''), 'dinh');
  v_tuoi_tu integer := coalesce(nullif(p_dot ->> 'tuoi_tu', '')::integer, 18);
  v_tuoi_mien integer := coalesce(nullif(p_dot ->> 'tuoi_mien', '')::integer, 0);
  v_han date := nullif(p_dot ->> 'han_thu', '')::date;
  v_ghi_chu text := trim(coalesce(p_dot ->> 'ghi_chu', ''));
  d public.quy_dot;
begin
  if public.my_role() <> 'admin' then
    raise exception 'Chỉ Admin tạo hoặc sửa đợt thu';
  end if;
  if v_ten = '' or length(v_ten) > 200 then
    raise exception 'Tên đợt thu không hợp lệ';
  end if;
  if v_nam is null or v_nam not between 1900 and 2200 then
    raise exception 'Năm không hợp lệ';
  end if;
  if v_muc not between 0 and 1000000000 then
    raise exception 'Mức đóng không hợp lệ';
  end if;
  if v_cach not in ('dinh', 'ho') then
    raise exception 'Cách tính không hợp lệ';
  end if;
  if v_tuoi_tu not between 0 and 120 or v_tuoi_mien not between 0 and 150
     or (v_tuoi_mien > 0 and v_tuoi_mien <= v_tuoi_tu) then
    raise exception 'Tuổi không hợp lệ';
  end if;
  if length(v_ngay_le) > 100 or length(v_ghi_chu) > 2000 then
    raise exception 'Thông tin quá dài';
  end if;

  if v_id is null then
    insert into public.quy_dot (ten, nam, ngay_le, muc_moi_suat, cach_tinh,
                                tuoi_tu, tuoi_mien, han_thu, ghi_chu, created_by)
    values (v_ten, v_nam, v_ngay_le, v_muc, v_cach, v_tuoi_tu, v_tuoi_mien,
            v_han, v_ghi_chu, auth.uid())
    returning id into v_id;
    perform public.quy_ghi_nhat_ky(v_id, '', 'tao_dot', p_dot - 'id');
  else
    select * into d from public.quy_dot where id = v_id for update;
    if not found then
      raise exception 'Không tìm thấy đợt thu';
    end if;
    if d.trang_thai <> 'mo' then
      raise exception 'Đợt thu đã chốt';
    end if;
    update public.quy_dot
       set ten = v_ten, nam = v_nam, ngay_le = v_ngay_le, muc_moi_suat = v_muc,
           cach_tinh = v_cach, tuoi_tu = v_tuoi_tu, tuoi_mien = v_tuoi_mien,
           han_thu = v_han, ghi_chu = v_ghi_chu, updated_at = now()
     where id = v_id;
    perform public.quy_ghi_nhat_ky(v_id, '', 'sua_dot', jsonb_build_object(
      'truoc', to_jsonb(d) - 'id' - 'created_by' - 'chot_boi',
      'sau', p_dot - 'id'));
  end if;
  perform public.quy_lap_danh_sach(v_id);
  return v_id;
end;
$$;

-- Chốt đợt (p_chot = true): khóa ghi thu, đóng băng chi của từng dòng.
-- Mở lại (p_chot = false): ghi tiếp được.
create or replace function public.quy_chot_dot(p_dot_id uuid, p_chot boolean)
returns void
language plpgsql security definer set search_path = public as $$
declare
  d public.quy_dot;
begin
  if public.my_role() <> 'admin' then
    raise exception 'Chỉ Admin chốt hoặc mở lại đợt thu';
  end if;
  select * into d from public.quy_dot where id = p_dot_id for update;
  if not found then
    raise exception 'Không tìm thấy đợt thu';
  end if;
  if p_chot then
    if d.trang_thai = 'da_chot' then
      return;
    end if;
    update public.quy_phai_thu p
       set chi_goc = coalesce(c.root_id, '')
      from (select p2.member_id, c2.root_id
              from public.quy_phai_thu p2
              left join public.quy_chi_goc_map() c2 on c2.member_id = p2.member_id
             where p2.dot_id = p_dot_id) c
     where p.dot_id = p_dot_id and p.member_id = c.member_id;
    update public.quy_dot
       set trang_thai = 'da_chot', chot_boi = auth.uid(), chot_luc = now(),
           updated_at = now()
     where id = p_dot_id;
    perform public.quy_ghi_nhat_ky(p_dot_id, '', 'chot_dot', '{}'::jsonb);
  else
    if d.trang_thai = 'mo' then
      return;
    end if;
    update public.quy_dot
       set trang_thai = 'mo', chot_boi = null, chot_luc = null, updated_at = now()
     where id = p_dot_id;
    perform public.quy_ghi_nhat_ky(p_dot_id, '', 'mo_lai_dot', '{}'::jsonb);
  end if;
end;
$$;

-- Xóa đợt tạo nhầm: chỉ khi chưa có phiếu thu nào (kể cả phiếu đã hủy).
create or replace function public.quy_xoa_dot(p_dot_id uuid) returns void
language plpgsql security definer set search_path = public as $$
declare
  d public.quy_dot;
begin
  if public.my_role() <> 'admin' then
    raise exception 'Chỉ Admin xóa đợt thu';
  end if;
  select * into d from public.quy_dot where id = p_dot_id for update;
  if not found then
    raise exception 'Không tìm thấy đợt thu';
  end if;
  if exists (select 1 from public.quy_phieu_thu where dot_id = p_dot_id) then
    raise exception 'Đợt thu đã có phiếu thu, không xóa được: hãy chốt đợt';
  end if;
  delete from public.quy_dot where id = p_dot_id;
  perform public.quy_ghi_nhat_ky(p_dot_id, '', 'xoa_dot',
    to_jsonb(d) - 'id' - 'created_by' - 'chot_boi');
end;
$$;

-- ---------------------------------------------------------------------
-- 5. Admin và trưởng chi (trong chi): sửa dòng, thêm / bỏ người
-- ---------------------------------------------------------------------

-- Kiểm đợt đang mở và người trong phạm vi; trả đợt.
create or replace function public.quy_kiem_ghi(p_dot_id uuid, p_member_id text)
returns public.quy_dot
language plpgsql stable security definer set search_path = public as $$
declare
  d public.quy_dot;
begin
  if public.my_role() not in ('admin', 'truong_chi') then
    raise exception 'Chỉ Admin hoặc trưởng chi ghi sổ quỹ';
  end if;
  select * into d from public.quy_dot where id = p_dot_id;
  if not found then
    raise exception 'Không tìm thấy đợt thu';
  end if;
  if d.trang_thai <> 'mo' then
    raise exception 'Đợt thu đã chốt';
  end if;
  if coalesce(p_member_id, '') <> '' and not public.in_my_branch(p_member_id) then
    raise exception 'Ngoài phạm vi chi: %', p_member_id;
  end if;
  return d;
end;
$$;

-- Miễn / bỏ miễn, sửa số tiền phải thu, ghi chú. Dòng thành "đã sửa tay".
create or replace function public.quy_sua_dong(
  p_dot_id uuid, p_member_id text, p_so_tien bigint, p_mien boolean,
  p_ly_do text, p_ghi_chu text)
returns void
language plpgsql security definer set search_path = public as $$
declare
  r public.quy_phai_thu;
  v_da_dong bigint;
  v_ly_do text := trim(coalesce(p_ly_do, ''));
  v_ghi_chu text := trim(coalesce(p_ghi_chu, ''));
begin
  perform public.quy_kiem_ghi(p_dot_id, p_member_id);
  select * into r from public.quy_phai_thu
   where dot_id = p_dot_id and member_id = p_member_id for update;
  if not found then
    raise exception 'Người % chưa có trong danh sách phải thu', p_member_id;
  end if;
  if p_so_tien is null or p_so_tien not between 0 and 1000000000 then
    raise exception 'Số tiền không hợp lệ';
  end if;
  if coalesce(p_mien, false) and v_ly_do = '' then
    raise exception 'Cần ghi lý do miễn';
  end if;
  if length(v_ly_do) > 200 or length(v_ghi_chu) > 500 then
    raise exception 'Thông tin quá dài';
  end if;
  v_da_dong := public.quy_da_dong(p_dot_id, p_member_id);
  if coalesce(p_mien, false) and v_da_dong > 0 then
    raise exception 'Người này đã đóng tiền: hủy phiếu trước khi miễn';
  end if;
  if not coalesce(p_mien, false) and p_so_tien < v_da_dong then
    raise exception 'Số tiền phải thu nhỏ hơn số đã đóng (%)', v_da_dong;
  end if;
  update public.quy_phai_thu
     set so_tien = p_so_tien, mien = coalesce(p_mien, false),
         ly_do_mien = case when coalesce(p_mien, false) then v_ly_do else '' end,
         ghi_chu = v_ghi_chu, sua_tay = true,
         updated_by = auth.uid(), updated_by_ten = public.quy_ten_nguoi_lam(),
         updated_at = now()
   where dot_id = p_dot_id and member_id = p_member_id;
  perform public.quy_ghi_nhat_ky(p_dot_id, p_member_id, 'sua_dong', jsonb_build_object(
    'truoc', jsonb_build_object('so_tien', r.so_tien, 'mien', r.mien,
                                'ly_do_mien', r.ly_do_mien, 'ghi_chu', r.ghi_chu),
    'sau', jsonb_build_object('so_tien', p_so_tien, 'mien', coalesce(p_mien, false),
                              'ly_do_mien', v_ly_do, 'ghi_chu', v_ghi_chu)));
end;
$$;

-- Thêm người trên cây mà quy tắc không tự đưa vào (con gái tự nguyện,
-- người chưa đủ tuổi nhưng đã đi làm...).
create or replace function public.quy_them_nguoi(
  p_dot_id uuid, p_member_id text, p_so_tien bigint, p_ghi_chu text)
returns void
language plpgsql security definer set search_path = public as $$
declare
  m public.members;
begin
  perform public.quy_kiem_ghi(p_dot_id, p_member_id);
  select * into m from public.members where id = p_member_id;
  if not found then
    raise exception 'Không có người % trên cây', p_member_id;
  end if;
  if exists (select 1 from public.quy_phai_thu
              where dot_id = p_dot_id and member_id = p_member_id) then
    raise exception 'Người % đã có trong danh sách', p_member_id;
  end if;
  if p_so_tien is null or p_so_tien not between 0 and 1000000000 then
    raise exception 'Số tiền không hợp lệ';
  end if;
  if length(coalesce(p_ghi_chu, '')) > 500 then
    raise exception 'Thông tin quá dài';
  end if;
  insert into public.quy_phai_thu (
    dot_id, member_id, ho_ten, doi, nam_sinh, so_suat, so_tien, sua_tay,
    nguon, ghi_chu, updated_by, updated_by_ten)
  values (p_dot_id, m.id, m.ho_ten, m.doi, m.nam_sinh, 1, p_so_tien, true,
          'them_tay', trim(coalesce(p_ghi_chu, '')), auth.uid(),
          public.quy_ten_nguoi_lam());
  perform public.quy_ghi_nhat_ky(p_dot_id, p_member_id, 'them_nguoi',
    jsonb_build_object('so_tien', p_so_tien, 'ghi_chu', coalesce(p_ghi_chu, '')));
end;
$$;

-- Bỏ người đã thêm tay (thêm nhầm), khi chưa có phiếu nào của người đó.
create or replace function public.quy_bo_dong(p_dot_id uuid, p_member_id text)
returns void
language plpgsql security definer set search_path = public as $$
declare
  r public.quy_phai_thu;
begin
  perform public.quy_kiem_ghi(p_dot_id, p_member_id);
  select * into r from public.quy_phai_thu
   where dot_id = p_dot_id and member_id = p_member_id for update;
  if not found then
    raise exception 'Người % chưa có trong danh sách phải thu', p_member_id;
  end if;
  if r.nguon <> 'them_tay' then
    raise exception 'Chỉ bỏ được người thêm tay; người theo quy tắc thì đánh dấu miễn';
  end if;
  if exists (select 1 from public.quy_phieu_thu
              where dot_id = p_dot_id and member_id = p_member_id and loai = 'dinh') then
    raise exception 'Người này đã có phiếu thu, không bỏ được';
  end if;
  delete from public.quy_phai_thu where dot_id = p_dot_id and member_id = p_member_id;
  perform public.quy_ghi_nhat_ky(p_dot_id, p_member_id, 'bo_nguoi',
    jsonb_build_object('so_tien', r.so_tien, 'ghi_chu', r.ghi_chu));
end;
$$;

-- ---------------------------------------------------------------------
-- 6. Ghi thu, hủy phiếu
-- ---------------------------------------------------------------------

-- Ghi một lần thu: tiền suất đinh (phải có trong danh sách, không vượt số
-- còn thiếu) và / hoặc công đức. Hai phần thành hai phiếu trong cùng một
-- giao dịch. Công đức của người ngoài cây: p_member_id trống, ghi tên.
create or replace function public.quy_ghi_thu(
  p_dot_id uuid, p_member_id text, p_ho_ten text,
  p_so_tien_dinh bigint, p_so_tien_cong_duc bigint,
  p_hinh_thuc text, p_ngay_thu date, p_ghi_chu text, p_an_danh boolean)
returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_role text := public.my_role();
  v_member text := trim(coalesce(p_member_id, ''));
  v_ten text;
  v_dinh bigint := coalesce(p_so_tien_dinh, 0);
  v_cd bigint := coalesce(p_so_tien_cong_duc, 0);
  v_ghi_chu text := trim(coalesce(p_ghi_chu, ''));
  v_nguoi text := public.quy_ten_nguoi_lam();
  v_chi text;
  v_da_dong bigint;
  r public.quy_phai_thu;
  v_id uuid;
  v_so bigint;
  v_out jsonb := '[]'::jsonb;
begin
  perform public.quy_kiem_ghi(p_dot_id, v_member);
  if v_dinh < 0 or v_cd < 0 or v_dinh + v_cd <= 0 then
    raise exception 'Số tiền phải lớn hơn 0';
  end if;
  if v_dinh > 1000000000 or v_cd > 1000000000 then
    raise exception 'Số tiền quá lớn';
  end if;
  if coalesce(p_hinh_thuc, '') not in ('tien_mat', 'chuyen_khoan') then
    raise exception 'Hình thức không hợp lệ';
  end if;
  if p_ngay_thu is null or p_ngay_thu < date '2000-01-01'
     or p_ngay_thu > current_date + 1 then
    raise exception 'Ngày thu không hợp lệ';
  end if;
  if length(v_ghi_chu) > 500 then
    raise exception 'Ghi chú quá dài';
  end if;

  if v_member <> '' then
    select m.ho_ten into v_ten from public.members m where m.id = v_member;
    if v_ten is null then
      raise exception 'Không có người % trên cây', v_member;
    end if;
    select c.root_id into v_chi from public.quy_chi_goc_map() c
     where c.member_id = v_member;
  else
    if v_dinh > 0 then
      raise exception 'Tiền suất đinh phải ghi cho người trong danh sách';
    end if;
    v_ten := trim(coalesce(p_ho_ten, ''));
    if v_ten = '' or length(v_ten) > 200 then
      raise exception 'Thiếu tên người đóng';
    end if;
    if v_role = 'truong_chi' then
      v_chi := (public.my_branch_roots())[1];
    end if;
  end if;
  v_chi := coalesce(v_chi, '');

  if v_dinh > 0 then
    select * into r from public.quy_phai_thu
     where dot_id = p_dot_id and member_id = v_member for update;
    if not found then
      raise exception 'Người % chưa có trong danh sách phải thu', v_member;
    end if;
    if r.mien then
      raise exception 'Người này được miễn: ghi tiền là công đức';
    end if;
    v_da_dong := public.quy_da_dong(p_dot_id, v_member);
    if v_da_dong + v_dinh > r.so_tien then
      raise exception 'Vượt số phải thu (còn thiếu %): phần dư ghi là công đức',
        greatest(r.so_tien - v_da_dong, 0);
    end if;
    insert into public.quy_phieu_thu (
      dot_id, member_id, ho_ten, loai, so_tien, hinh_thuc, ngay_thu, ghi_chu,
      an_danh, chi_goc, nguoi_ghi, nguoi_ghi_ten)
    values (p_dot_id, v_member, v_ten, 'dinh', v_dinh, p_hinh_thuc, p_ngay_thu,
            v_ghi_chu, false, v_chi, auth.uid(), v_nguoi)
    returning id, so_phieu into v_id, v_so;
    v_out := v_out || jsonb_build_array(jsonb_build_object(
      'id', v_id, 'so_phieu', v_so, 'loai', 'dinh', 'so_tien', v_dinh));
  end if;

  if v_cd > 0 then
    insert into public.quy_phieu_thu (
      dot_id, member_id, ho_ten, loai, so_tien, hinh_thuc, ngay_thu, ghi_chu,
      an_danh, chi_goc, nguoi_ghi, nguoi_ghi_ten)
    values (p_dot_id, v_member, v_ten, 'cong_duc', v_cd, p_hinh_thuc, p_ngay_thu,
            v_ghi_chu, coalesce(p_an_danh, false), v_chi, auth.uid(), v_nguoi)
    returning id, so_phieu into v_id, v_so;
    v_out := v_out || jsonb_build_array(jsonb_build_object(
      'id', v_id, 'so_phieu', v_so, 'loai', 'cong_duc', 'so_tien', v_cd));
  end if;

  perform public.quy_ghi_nhat_ky(p_dot_id, v_member, 'ghi_thu', jsonb_build_object(
    'ho_ten', v_ten, 'phieu', v_out, 'hinh_thuc', p_hinh_thuc,
    'ngay_thu', p_ngay_thu));
  return jsonb_build_object('phieu', v_out);
end;
$$;

-- Hủy phiếu (ghi nhầm). Admin: mọi phiếu. Trưởng chi: phiếu do chính mình
-- ghi, người còn trong chi. Đợt phải đang mở.
create or replace function public.quy_huy_phieu(p_phieu_id uuid, p_ly_do text)
returns void
language plpgsql security definer set search_path = public as $$
declare
  v_role text := public.my_role();
  t public.quy_phieu_thu;
  v_ly_do text := trim(coalesce(p_ly_do, ''));
begin
  select * into t from public.quy_phieu_thu where id = p_phieu_id for update;
  if not found then
    raise exception 'Không tìm thấy phiếu thu';
  end if;
  perform public.quy_kiem_ghi(t.dot_id, '');
  if t.huy then
    raise exception 'Phiếu đã hủy';
  end if;
  if v_ly_do = '' or length(v_ly_do) > 200 then
    raise exception 'Cần ghi lý do hủy';
  end if;
  if v_role = 'truong_chi' then
    if t.nguoi_ghi is distinct from auth.uid() then
      raise exception 'Trưởng chi chỉ hủy phiếu do mình ghi';
    end if;
    if t.member_id <> '' and not public.in_my_branch(t.member_id) then
      raise exception 'Ngoài phạm vi chi: %', t.member_id;
    end if;
  end if;
  update public.quy_phieu_thu
     set huy = true, huy_ly_do = v_ly_do, huy_boi = auth.uid(),
         huy_boi_ten = public.quy_ten_nguoi_lam(), huy_luc = now()
   where id = p_phieu_id;
  perform public.quy_ghi_nhat_ky(t.dot_id, t.member_id, 'huy_phieu', jsonb_build_object(
    'so_phieu', t.so_phieu, 'loai', t.loai, 'so_tien', t.so_tien, 'ly_do', v_ly_do));
end;
$$;

-- ---------------------------------------------------------------------
-- 7. Đọc
-- ---------------------------------------------------------------------

-- Các đợt thu, kèm tổng của cả họ (ai đã được duyệt cũng xem được).
create or replace function public.quy_ds_dot() returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if public.my_role() = '' then
    raise exception 'Chưa đăng nhập hoặc tài khoản chưa được duyệt'
      using errcode = '42501';
  end if;
  return coalesce((
    select jsonb_agg(
             to_jsonb(d) - 'created_by' - 'chot_boi'
             || jsonb_build_object(
                  'phai_thu', coalesce(s.phai_thu, 0),
                  'so_dong', coalesce(s.so_dong, 0),
                  'da_thu', coalesce(t.da_thu, 0),
                  'cong_duc', coalesce(t.cong_duc, 0))
             order by d.nam desc, d.created_at desc)
      from public.quy_dot d
      left join lateral (
        select sum(case when p.mien then 0 else p.so_tien end) as phai_thu,
               count(*) as so_dong
          from public.quy_phai_thu p where p.dot_id = d.id) s on true
      left join lateral (
        select sum(x.so_tien) filter (where x.loai = 'dinh') as da_thu,
               sum(x.so_tien) filter (where x.loai = 'cong_duc') as cong_duc
          from public.quy_phieu_thu x where x.dot_id = d.id and not x.huy) t on true
  ), '[]'::jsonb);
end;
$$;

-- Một đợt thu: tổng cả họ, tổng theo chi, các dòng và phiếu mình được xem.
--   admin      : mọi dòng, mọi phiếu.
--   truong_chi : dòng / phiếu của người trong chi, phiếu do mình ghi.
--   member     : dòng / phiếu của nhà mình (mình, bố, chồng).
create or replace function public.quy_xem_dot(p_dot_id uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  v_role text := public.my_role();
  d public.quy_dot;
  v_self text;
  v_nha text[] := '{}';
  v_branch text[] := '{}';
  v_map jsonb := '{}'::jsonb;
  v_all boolean;
  v_rows jsonb;
  v_phieu jsonb;
  v_tong jsonb;
  v_chi jsonb := '[]'::jsonb;
begin
  if v_role = '' then
    raise exception 'Chưa đăng nhập hoặc tài khoản chưa được duyệt'
      using errcode = '42501';
  end if;
  select * into d from public.quy_dot where id = p_dot_id;
  if not found then
    raise exception 'Không tìm thấy đợt thu';
  end if;
  v_all := v_role = 'admin';
  if v_role = 'truong_chi' then
    select coalesce(array_agg(b.id), '{}') into v_branch
      from public.branch_member_ids(public.my_branch_roots()) as b(id);
  end if;
  select a.member_id into v_self from public.accounts a
   where a.user_id = auth.uid() and a.status = 'hoat_dong';
  -- Nhà mình: mình, bố, chồng, các con.
  if coalesce(v_self, '') <> '' then
    select array_remove(array[m.id, m.id_bo, m.id_chong], '') into v_nha
      from public.members m where m.id = v_self;
    v_nha := coalesce(v_nha, array[v_self]) || coalesce((
      select array_agg(c.id) from public.members c
       where c.id_bo = v_self or c.id_me = v_self), '{}');
  end if;
  if d.trang_thai = 'mo' then
    select coalesce(jsonb_object_agg(c.member_id, c.root_id), '{}'::jsonb)
      into v_map from public.quy_chi_goc_map() c;
  end if;

  -- Dòng phải thu, kèm số đã đóng và chi.
  with paid as (
    select t.member_id,
           coalesce(sum(t.so_tien) filter (where t.loai = 'dinh'), 0) as da_dong,
           coalesce(sum(t.so_tien) filter (where t.loai = 'cong_duc'), 0) as cong_duc,
           max(t.ngay_thu) as ngay_gan_nhat
      from public.quy_phieu_thu t
     where t.dot_id = p_dot_id and not t.huy and t.member_id <> ''
     group by t.member_id
  ),
  r as (
    select p.member_id, p.ho_ten, p.doi, p.nam_sinh, p.so_suat, p.so_tien,
           p.mien, p.ly_do_mien, p.sua_tay, p.nguon, p.ghi_chu,
           p.updated_by_ten, p.updated_at,
           case when d.trang_thai = 'mo' then coalesce(v_map ->> p.member_id, '')
                else p.chi_goc end as chi,
           case when p.mien then 0 else p.so_tien end as phai_thu,
           coalesce(pd.da_dong, 0) as da_dong,
           coalesce(pd.cong_duc, 0) as cong_duc,
           pd.ngay_gan_nhat
      from public.quy_phai_thu p
      left join paid pd on pd.member_id = p.member_id
     where p.dot_id = p_dot_id
  )
  select
    jsonb_build_object(
      'so_dong', count(*),
      'so_mien', count(*) filter (where r.mien),
      'so_du', count(*) filter (where not r.mien and r.phai_thu > 0 and r.da_dong >= r.phai_thu),
      'so_mot_phan', count(*) filter (where not r.mien and r.da_dong > 0 and r.da_dong < r.phai_thu),
      'so_chua', count(*) filter (where not r.mien and r.phai_thu > 0 and r.da_dong = 0),
      'phai_thu', coalesce(sum(r.phai_thu), 0),
      'da_thu', coalesce(sum(r.da_dong), 0),
      'con_thieu', coalesce(sum(greatest(r.phai_thu - r.da_dong, 0)), 0)),
    coalesce(jsonb_agg(to_jsonb(r) order by r.chi, r.doi, r.ho_ten, r.member_id)
               filter (where v_all or r.member_id = any (v_branch)
                             or r.member_id = any (v_nha)), '[]'::jsonb)
    into v_tong, v_rows
    from r;

  -- Phiếu thu.
  with t as (
    select x.*,
           case when x.member_id = '' then x.chi_goc
                when d.trang_thai = 'mo' then coalesce(v_map ->> x.member_id, x.chi_goc)
                else coalesce((select p.chi_goc from public.quy_phai_thu p
                                where p.dot_id = x.dot_id and p.member_id = x.member_id),
                              x.chi_goc) end as chi
      from public.quy_phieu_thu x
     where x.dot_id = p_dot_id
  )
  select
    v_tong || jsonb_build_object(
      'cong_duc', coalesce(sum(t.so_tien) filter (where not t.huy and t.loai = 'cong_duc'), 0),
      'tien_mat', coalesce(sum(t.so_tien) filter (where not t.huy and t.hinh_thuc = 'tien_mat'), 0),
      'chuyen_khoan', coalesce(sum(t.so_tien) filter (where not t.huy and t.hinh_thuc = 'chuyen_khoan'), 0),
      'so_phieu', count(*) filter (where not t.huy)),
    coalesce(jsonb_agg(jsonb_build_object(
        'id', t.id, 'so_phieu', t.so_phieu, 'member_id', t.member_id,
        'ho_ten', t.ho_ten, 'loai', t.loai, 'so_tien', t.so_tien,
        'hinh_thuc', t.hinh_thuc, 'ngay_thu', t.ngay_thu, 'ghi_chu', t.ghi_chu,
        'an_danh', t.an_danh, 'chi', t.chi, 'nguoi_ghi_ten', t.nguoi_ghi_ten,
        'cua_toi', t.nguoi_ghi is not distinct from auth.uid(),
        'created_at', t.created_at, 'huy', t.huy, 'huy_ly_do', t.huy_ly_do,
        'huy_boi_ten', t.huy_boi_ten, 'huy_luc', t.huy_luc)
        order by t.so_phieu desc)
      filter (where v_all
                 or (t.member_id <> '' and t.member_id = any (v_branch))
                 or (t.member_id = '' and t.chi = any (v_branch))
                 or (v_role = 'truong_chi' and t.nguoi_ghi is not distinct from auth.uid())
                 or (t.member_id <> '' and t.member_id = any (v_nha))), '[]'::jsonb)
    into v_tong, v_phieu
    from t;

  -- Tổng theo chi (Admin, trưởng chi).
  if v_role in ('admin', 'truong_chi') then
    with dong as (
      select (e ->> 'chi') as chi, (e ->> 'phai_thu')::bigint as phai_thu,
             (e ->> 'da_dong')::bigint as da_dong, (e ->> 'mien')::boolean as mien
        from jsonb_array_elements(v_rows) e
    ),
    g as (
      select dong.chi,
             count(*) as so_dong,
             count(*) filter (where not dong.mien and dong.phai_thu > 0) as so_can_thu,
             count(*) filter (where not dong.mien and dong.phai_thu > 0
                                and dong.da_dong >= dong.phai_thu) as so_du,
             count(*) filter (where not dong.mien and dong.phai_thu > 0
                                and dong.da_dong = 0) as so_chua,
             sum(dong.phai_thu) as phai_thu, sum(dong.da_dong) as da_thu,
             sum(greatest(dong.phai_thu - dong.da_dong, 0)) as con_thieu
        from dong group by dong.chi
    )
    select coalesce(jsonb_agg(jsonb_build_object(
             'root_id', g.chi,
             'ho_ten', coalesce(m.ho_ten, ''),
             'doi', m.doi,
             'truong_chi', coalesce((
               select string_agg(nullif(trim(a.ho_ten), ''), ', ' order by a.ho_ten)
                 from public.accounts a
                where a.role = 'truong_chi' and a.status = 'hoat_dong'
                  and g.chi = any (a.branch_roots)), ''),
             'so_dong', g.so_dong, 'so_can_thu', g.so_can_thu,
             'so_du', g.so_du, 'so_chua', g.so_chua,
             'phai_thu', g.phai_thu, 'da_thu', g.da_thu, 'con_thieu', g.con_thieu)
             order by (g.chi = ''), m.doi, m.ho_ten, g.chi), '[]'::jsonb)
      into v_chi
      from g left join public.members m on m.id = g.chi;
  end if;

  return jsonb_build_object(
    'dot', to_jsonb(d) - 'created_by' - 'chot_boi',
    'vai_tro', v_role,
    'pham_vi', case v_role when 'admin' then 'tat_ca'
                           when 'truong_chi' then 'chi' else 'nha' end,
    'co_the_ghi', v_role in ('admin', 'truong_chi') and d.trang_thai = 'mo',
    'chi_cua_toi', to_jsonb(public.my_branch_roots()),
    'nha_cua_toi', to_jsonb(v_nha),
    'tong', v_tong,
    'theo_chi', v_chi,
    'dong', v_rows,
    'phieu', v_phieu);
end;
$$;

-- Nhật ký của một đợt. Admin: tất cả. Trưởng chi: việc trong chi, việc
-- mình làm và việc chung của đợt.
create or replace function public.quy_nhat_ky_dot(p_dot_id uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  v_role text := public.my_role();
  v_branch text[] := '{}';
begin
  if v_role not in ('admin', 'truong_chi') then
    raise exception 'Chỉ Admin hoặc trưởng chi xem nhật ký quỹ';
  end if;
  if v_role = 'truong_chi' then
    select coalesce(array_agg(b.id), '{}') into v_branch
      from public.branch_member_ids(public.my_branch_roots()) as b(id);
  end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object(
             'id', n.id, 'member_id', n.member_id, 'hanh_dong', n.hanh_dong,
             'chi_tiet', n.chi_tiet, 'actor_ten', n.actor_ten, 'at', n.at)
             order by n.at desc, n.id desc)
      from (select * from public.quy_nhat_ky k
             where k.dot_id = p_dot_id
               and (v_role = 'admin' or k.member_id = '' or k.member_id = any (v_branch)
                    or k.actor is not distinct from auth.uid())
             order by k.at desc, k.id desc
             limit 500) n
  ), '[]'::jsonb);
end;
$$;

-- ---------------------------------------------------------------------
-- 8. Quyền gọi hàm
-- ---------------------------------------------------------------------
revoke all on function public.quy_phieu_thu_guard() from public, anon, authenticated;
revoke all on function public.quy_ten_nguoi_lam() from public, anon, authenticated;
revoke all on function public.quy_ghi_nhat_ky(uuid, text, text, jsonb) from public, anon, authenticated;
revoke all on function public.quy_chi_goc_map() from public, anon, authenticated;
revoke all on function public.quy_ung_vien(uuid) from public, anon, authenticated;
revoke all on function public.quy_da_dong(uuid, text) from public, anon, authenticated;
revoke all on function public.quy_kiem_ghi(uuid, text) from public, anon, authenticated;

revoke all on function public.quy_lap_danh_sach(uuid) from public, anon;
revoke all on function public.quy_luu_dot(jsonb) from public, anon;
revoke all on function public.quy_chot_dot(uuid, boolean) from public, anon;
revoke all on function public.quy_xoa_dot(uuid) from public, anon;
revoke all on function public.quy_sua_dong(uuid, text, bigint, boolean, text, text) from public, anon;
revoke all on function public.quy_them_nguoi(uuid, text, bigint, text) from public, anon;
revoke all on function public.quy_bo_dong(uuid, text) from public, anon;
revoke all on function public.quy_ghi_thu(uuid, text, text, bigint, bigint, text, date, text, boolean) from public, anon;
revoke all on function public.quy_huy_phieu(uuid, text) from public, anon;
revoke all on function public.quy_ds_dot() from public, anon;
revoke all on function public.quy_xem_dot(uuid) from public, anon;
revoke all on function public.quy_nhat_ky_dot(uuid) from public, anon;

grant execute on function public.quy_lap_danh_sach(uuid) to authenticated;
grant execute on function public.quy_luu_dot(jsonb) to authenticated;
grant execute on function public.quy_chot_dot(uuid, boolean) to authenticated;
grant execute on function public.quy_xoa_dot(uuid) to authenticated;
grant execute on function public.quy_sua_dong(uuid, text, bigint, boolean, text, text) to authenticated;
grant execute on function public.quy_them_nguoi(uuid, text, bigint, text) to authenticated;
grant execute on function public.quy_bo_dong(uuid, text) to authenticated;
grant execute on function public.quy_ghi_thu(uuid, text, text, bigint, bigint, text, date, text, boolean) to authenticated;
grant execute on function public.quy_huy_phieu(uuid, text) to authenticated;
grant execute on function public.quy_ds_dot() to authenticated;
grant execute on function public.quy_xem_dot(uuid) to authenticated;
grant execute on function public.quy_nhat_ky_dot(uuid) to authenticated;
