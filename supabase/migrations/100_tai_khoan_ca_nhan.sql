-- =====================================================================
-- 100_tai_khoan_ca_nhan.sql — Tài khoản cá nhân, vai trò trưởng chi,
-- phạm vi chi (xem docs/THIET-KE-MO-RONG.md, mục 2–4).
--
-- Chạy SAU supabase/schema.sql trong SQL Editor của Supabase. Chạy lại
-- nhiều lần vẫn an toàn. Nếu chạy lại schema.sql (ví dụ khi cập nhật bản
-- gốc) thì PHẢI chạy lại file này, vì schema.sql đặt lại
-- current_role_name() và save_members() về bản chỉ có Admin, và cấp lại
-- quyền đọc cột số điện thoại, địa chỉ cho mọi người (mục 11).
--
-- Vai trò:
--   chờ duyệt  : đăng nhập được nhưng không đọc/ghi dữ liệu gia phả.
--   member     : đọc cả cây, gửi đề xuất, xác nhận "thông tin đúng".
--   truong_chi : như member + sửa trực tiếp và duyệt đề xuất trong chi.
--   admin      : toàn quyền.
-- Chi = người gốc + con cháu (id_bo, id_me) + vợ/chồng (id_chong).
--
-- Tạo Admin đầu tiên (chạy trong SQL Editor sau khi người đó đã đăng nhập
-- app một lần):   select public.bootstrap_admin('email@cua-ban');
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. Bảng accounts: mỗi người đăng nhập một hàng
-- ---------------------------------------------------------------------
create table if not exists public.accounts (
  user_id uuid primary key references auth.users (id) on delete cascade,
  email text not null default '',
  ho_ten text not null default '',
  gioi_thieu text not null default '',
  so_dien_thoai text not null default '',
  member_id text not null default '',
  role text not null default 'member'
    check (role in ('member', 'truong_chi', 'admin')),
  branch_roots text[] not null default '{}',
  status text not null default 'cho_duyet'
    check (status in ('cho_duyet', 'hoat_dong', 'khoa')),
  approved_by uuid,
  approved_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
-- Một người trên cây chỉ gắn với một tài khoản.
create unique index if not exists accounts_member_id_uniq
  on public.accounts (member_id) where member_id <> '';
create index if not exists accounts_status_idx on public.accounts (status);

-- Chỉ mục cho phép duyệt cây theo quan hệ (tính phạm vi chi).
create index if not exists members_id_bo_idx on public.members (id_bo);
create index if not exists members_id_chong_idx on public.members (id_chong);
create index if not exists members_id_me_idx on public.members (id_me);

-- ---------------------------------------------------------------------
-- 2. Hàm vai trò và phạm vi chi
-- ---------------------------------------------------------------------

-- Lệnh chạy không qua API (SQL Editor, cron nội bộ) hoặc bằng khóa
-- service_role: không có người dùng, không áp cổng phạm vi.
create or replace function public.is_system_context() returns boolean
language sql stable set search_path = public as $$
  select coalesce(auth.jwt(), '{}'::jsonb) = '{}'::jsonb
      or coalesce(auth.jwt() ->> 'role', '') = 'service_role'
$$;

-- Vai trò thật: 'admin' | 'truong_chi' | 'member' | '' (chưa duyệt/khóa).
-- Tài khoản dùng chung kiểu cũ (gán app_metadata.role, không có hàng
-- accounts) vẫn chạy để chuyển dần; xóa chúng trong Supabase Auth khi
-- cả họ đã dùng tài khoản riêng.
create or replace function public.my_role() returns text
language plpgsql stable security definer set search_path = public as $$
declare
  v_role text;
  v_status text;
begin
  if auth.uid() is not null then
    select a.role, a.status into v_role, v_status
      from public.accounts a where a.user_id = auth.uid();
    if found then
      return case when v_status = 'hoat_dong' then v_role else '' end;
    end if;
  end if;
  v_role := coalesce(auth.jwt() -> 'app_metadata' ->> 'role', '');
  return case when v_role in ('admin', 'member') then v_role else '' end;
end;
$$;

-- Giữ tên hàm cũ cho mọi policy/RPC của schema.sql: trưởng chi đi như
-- 'member'; quyền thêm của trưởng chi kiểm riêng bằng in_my_branch().
create or replace function public.current_role_name() returns text
language sql stable security definer set search_path = public as $$
  select case public.my_role()
           when 'admin' then 'admin'
           when 'truong_chi' then 'member'
           when 'member' then 'member'
           else '' end
$$;

create or replace function public.my_display_name() returns text
language sql stable security definer set search_path = public as $$
  select coalesce(
    (select coalesce(nullif(trim(a.ho_ten), ''), a.email)
       from public.accounts a where a.user_id = auth.uid()),
    '')
$$;

create or replace function public.my_branch_roots() returns text[]
language sql stable security definer set search_path = public as $$
  select coalesce(
    (select a.branch_roots from public.accounts a
      where a.user_id = auth.uid() and a.status = 'hoat_dong'
        and a.role = 'truong_chi'),
    '{}'::text[])
$$;

-- Mọi id thuộc các chi có gốc p_roots (gồm cả người gốc).
create or replace function public.branch_member_ids(p_roots text[])
returns setof text
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_system_context() and public.my_role() = '' then
    return;
  end if;
  return query
    with recursive d(id) as (
      select m.id from public.members m
       where m.id = any (coalesce(p_roots, '{}'::text[]))
      union
      select m.id from public.members m
        join d on m.id_bo = d.id or m.id_chong = d.id or m.id_me = d.id
    )
    select d.id from d;
end;
$$;

create or replace function public.in_my_branch(p_member_id text) returns boolean
language plpgsql stable security definer set search_path = public as $$
declare
  v_role text := public.my_role();
begin
  if v_role = 'admin' then
    return true;
  end if;
  if v_role <> 'truong_chi' or coalesce(p_member_id, '') = '' then
    return false;
  end if;
  return exists (
    select 1 from public.branch_member_ids(public.my_branch_roots()) as b(id)
     where b.id = p_member_id);
end;
$$;

-- Đề xuất thuộc chi của mình: người được sửa nằm trong chi; với người
-- mới (chưa có trên cây) thì bố / chồng / mẹ đề xuất phải trong chi.
create or replace function public.request_in_my_branch(p_target_id text, p_changes jsonb)
returns boolean
language plpgsql stable security definer set search_path = public as $$
declare
  v_role text := public.my_role();
begin
  if v_role = 'admin' then
    return true;
  end if;
  if v_role <> 'truong_chi' then
    return false;
  end if;
  if exists (select 1 from public.members m where m.id = p_target_id) then
    return public.in_my_branch(p_target_id);
  end if;
  return public.in_my_branch(coalesce(p_changes -> 'id_bo' ->> 'new', ''))
      or public.in_my_branch(coalesce(p_changes -> 'id_chong' ->> 'new', ''))
      or public.in_my_branch(coalesce(p_changes -> 'id_me' ->> 'new', ''));
end;
$$;

-- ---------------------------------------------------------------------
-- 3. Tạo hàng accounts khi có người đăng nhập lần đầu
-- ---------------------------------------------------------------------
create or replace function public.handle_new_auth_user() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.accounts (user_id, email, ho_ten)
  values (
    new.id,
    coalesce(new.email, ''),
    left(coalesce(new.raw_user_meta_data ->> 'full_name',
                  new.raw_user_meta_data ->> 'name', ''), 120))
  on conflict (user_id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created_account on auth.users;
create trigger on_auth_user_created_account
  after insert on auth.users
  for each row execute function public.handle_new_auth_user();

-- ---------------------------------------------------------------------
-- 4. RLS bảng accounts + RPC quản lý tài khoản (không ghi thẳng bảng)
-- ---------------------------------------------------------------------
alter table public.accounts enable row level security;
do $$
declare r record;
begin
  for r in select policyname from pg_policies
            where schemaname = 'public' and tablename = 'accounts'
  loop
    execute format('drop policy if exists %I on public.accounts', r.policyname);
  end loop;
end $$;

create policy acc_read_self on public.accounts for select to authenticated
  using (user_id = auth.uid());
create policy acc_read_admin on public.accounts for select to authenticated
  using (public.my_role() = 'admin');
-- Trưởng chi thấy người đang xin vào (để nhận ra con cháu chi mình) và
-- tài khoản đã gắn với người trong chi.
create policy acc_read_truong_chi on public.accounts for select to authenticated
  using (public.my_role() = 'truong_chi'
         and (status = 'cho_duyet' or public.in_my_branch(member_id)));

revoke all on public.accounts from anon, public;
revoke insert, update, delete on public.accounts from authenticated;
grant select on public.accounts to authenticated;

-- Thông tin tài khoản đang đăng nhập (app gọi khi mở).
create or replace function public.my_account() returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  a public.accounts;
begin
  select * into a from public.accounts where user_id = auth.uid();
  if not found then
    return jsonb_build_object(
      'user_id', auth.uid(), 'status', 'khong_co_tai_khoan',
      'effective_role', public.my_role());
  end if;
  return to_jsonb(a) || jsonb_build_object('effective_role', public.my_role());
end;
$$;

-- Người dùng tự điền lời giới thiệu. Họ tên chỉ tự đổi được khi còn chờ
-- duyệt: sau đó tên hiện trong nhật ký sửa, tự đổi được thì mạo danh được.
create or replace function public.update_my_intro(
  p_ho_ten text, p_gioi_thieu text, p_so_dien_thoai text)
returns void
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then
    raise exception 'Chua dang nhap';
  end if;
  if coalesce(trim(p_ho_ten), '') = '' then
    raise exception 'Thieu ho ten';
  end if;
  if length(trim(p_ho_ten)) > 120 or length(coalesce(p_gioi_thieu, '')) > 1000
     or length(coalesce(p_so_dien_thoai, '')) > 30 then
    raise exception 'Thong tin qua dai';
  end if;
  update public.accounts
     set ho_ten = case when status = 'cho_duyet' then trim(p_ho_ten) else ho_ten end,
         gioi_thieu = coalesce(trim(p_gioi_thieu), ''),
         so_dien_thoai = coalesce(trim(p_so_dien_thoai), ''),
         updated_at = now()
   where user_id = auth.uid() and status <> 'khoa';
  if not found then
    raise exception 'Khong tim thay tai khoan hoac tai khoan da bi khoa';
  end if;
end;
$$;

-- Duyệt người xin vào và gắn với một người trên cây.
-- Admin: gắn bất kỳ ai (p_member_id trống = chưa gắn).
-- Trưởng chi: chỉ người trong chi mình, chỉ tài khoản vai trò member.
create or replace function public.approve_account(p_user_id uuid, p_member_id text)
returns void
language plpgsql security definer set search_path = public as $$
declare
  v_role text := public.my_role();
  a public.accounts;
begin
  if v_role not in ('admin', 'truong_chi') then
    raise exception 'Khong co quyen duyet tai khoan';
  end if;
  select * into a from public.accounts where user_id = p_user_id for update;
  if not found then
    raise exception 'Khong tim thay tai khoan';
  end if;
  if a.status = 'khoa' and v_role <> 'admin' then
    raise exception 'Tai khoan da bi khoa, chi Admin mo lai';
  end if;
  -- Tên này hiện trong nhật ký sửa; thiếu thì nhật ký lộ email.
  if trim(a.ho_ten) = '' then
    raise exception 'Tai khoan chua co ho ten: nguoi xin vao can dien loi gioi thieu';
  end if;
  if coalesce(p_member_id, '') <> ''
     and not exists (select 1 from public.members where id = p_member_id) then
    raise exception 'Khong co nguoi % tren cay', p_member_id;
  end if;
  if v_role = 'truong_chi' then
    if a.role <> 'member' then
      raise exception 'Truong chi chi duyet tai khoan Thanh vien';
    end if;
    if coalesce(p_member_id, '') = '' or not public.in_my_branch(p_member_id) then
      raise exception 'Ngoai pham vi chi: %', coalesce(p_member_id, '');
    end if;
    -- Không kéo tài khoản đang gắn ở chi khác sang chi mình.
    if a.member_id <> '' and not public.in_my_branch(a.member_id) then
      raise exception 'Ngoai pham vi chi: tai khoan dang gan voi %', a.member_id;
    end if;
  end if;
  if coalesce(p_member_id, '') <> '' and exists (
       select 1 from public.accounts
        where member_id = p_member_id and user_id <> p_user_id) then
    raise exception 'Nguoi % da gan voi tai khoan khac', p_member_id;
  end if;
  update public.accounts
     set member_id = coalesce(p_member_id, ''),
         status = 'hoat_dong',
         approved_by = auth.uid(),
         approved_at = now(),
         updated_at = now()
   where user_id = p_user_id;
end;
$$;

-- Còn ít nhất một Admin đang hoạt động ngoài tài khoản p_user_id?
create or replace function public.other_active_admin_exists(p_user_id uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.accounts
                  where role = 'admin' and status = 'hoat_dong'
                    and user_id <> p_user_id)
$$;

-- Admin đặt vai trò và các gốc chi (cho trưởng chi).
create or replace function public.set_account_role(
  p_user_id uuid, p_role text, p_branch_roots text[])
returns void
language plpgsql security definer set search_path = public as $$
declare
  a public.accounts;
  v_roots text[] := coalesce(p_branch_roots, '{}'::text[]);
  v_missing text;
begin
  if public.my_role() <> 'admin' then
    raise exception 'Chi Admin dat vai tro';
  end if;
  if p_role not in ('member', 'truong_chi', 'admin') then
    raise exception 'Vai tro khong hop le: %', p_role;
  end if;
  select * into a from public.accounts where user_id = p_user_id for update;
  if not found then
    raise exception 'Khong tim thay tai khoan';
  end if;
  if p_role = 'truong_chi' then
    if cardinality(v_roots) = 0 then
      raise exception 'Truong chi phai co it nhat mot nguoi goc';
    end if;
    select r into v_missing from unnest(v_roots) as r
     where not exists (select 1 from public.members m where m.id = r) limit 1;
    if v_missing is not null then
      raise exception 'Khong co nguoi % tren cay', v_missing;
    end if;
  else
    v_roots := '{}'::text[];
  end if;
  if a.role = 'admin' and a.status = 'hoat_dong' and p_role <> 'admin'
     and not public.other_active_admin_exists(p_user_id) then
    raise exception 'Phai con it nhat mot Admin';
  end if;
  update public.accounts
     set role = p_role, branch_roots = v_roots, updated_at = now()
   where user_id = p_user_id;
end;
$$;

-- Khóa / mở khóa. Admin: mọi tài khoản. Trưởng chi: tài khoản Thành viên
-- đã gắn với người trong chi mình.
create or replace function public.set_account_status(p_user_id uuid, p_status text)
returns void
language plpgsql security definer set search_path = public as $$
declare
  v_role text := public.my_role();
  a public.accounts;
begin
  if p_status not in ('hoat_dong', 'khoa') then
    raise exception 'Trang thai khong hop le: %', p_status;
  end if;
  select * into a from public.accounts where user_id = p_user_id for update;
  if not found then
    raise exception 'Khong tim thay tai khoan';
  end if;
  if v_role = 'truong_chi' then
    if a.role <> 'member' or a.status = 'cho_duyet'
       or not public.in_my_branch(a.member_id) then
      raise exception 'Ngoai pham vi chi';
    end if;
  elsif v_role <> 'admin' then
    raise exception 'Khong co quyen';
  end if;
  if a.role = 'admin' and a.status = 'hoat_dong' and p_status <> 'hoat_dong'
     and not public.other_active_admin_exists(p_user_id) then
    raise exception 'Phai con it nhat mot Admin';
  end if;
  update public.accounts
     set status = p_status, updated_at = now()
   where user_id = p_user_id;
end;
$$;

-- Tạo Admin đầu tiên. Chỉ chạy được từ SQL Editor / service_role.
create or replace function public.bootstrap_admin(p_email text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_system_context() then
    raise exception 'Chi chay tu SQL Editor';
  end if;
  update public.accounts
     set role = 'admin', status = 'hoat_dong', branch_roots = '{}',
         approved_at = now(), updated_at = now()
   where lower(email) = lower(trim(p_email));
  if not found then
    raise exception 'Chua co tai khoan email %: dang nhap app mot lan truoc', p_email;
  end if;
end;
$$;

-- ---------------------------------------------------------------------
-- 5. Cổng phạm vi trên members (chạy trước trigger nhật ký)
-- ---------------------------------------------------------------------
-- Mọi đường ghi (save_members, confirm_member, set_child_mother, ghi
-- thẳng bảng) đều qua đây, nên quyền không phụ thuộc code trình duyệt.
create or replace function public.members_scope_guard() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  v_role text;
  v_name text;
  v_allowed text[] := array[
    'xac_nhan', 'xac_nhan_boi', 'xac_nhan_luc',
    'last_changed_by', 'last_change_source', 'last_change_note',
    'last_batch_id', 'last_request_id', 'version', 'updated_at'];
begin
  if public.is_system_context() then
    if tg_op = 'DELETE' then
      return old;
    end if;
    return new;
  end if;
  v_role := public.my_role();
  if v_role = '' then
    raise exception 'Chua dang nhap hoac tai khoan chua duoc duyet';
  end if;

  if tg_op = 'DELETE' then
    if v_role = 'admin' then
      return old;
    end if;
    raise exception 'Chi Admin duoc xoa nguoi';
  end if;

  -- Người sửa lấy theo tài khoản đăng nhập, không theo tên tự gõ.
  v_name := public.my_display_name();
  if v_name <> '' then
    new.last_changed_by := v_name;
  end if;

  if v_role = 'admin' then
    return new;
  end if;

  -- Chỉ đổi các cột xác nhận ("Thông tin đúng"): Thành viên và trưởng chi
  -- đều làm được với bất kỳ ai trên cây, như bản gốc.
  if tg_op = 'UPDATE'
     and (to_jsonb(new) - v_allowed) is not distinct from (to_jsonb(old) - v_allowed) then
    return new;
  end if;

  if v_role = 'truong_chi' then
    if tg_op = 'INSERT' then
      if new.id_bo = '' and new.id_chong = '' and new.id_me = '' then
        raise exception 'Ngoai pham vi chi: nguoi moi % phai gan bo, me hoac chong trong chi', new.id;
      end if;
      if (new.id_bo <> '' and not public.in_my_branch(new.id_bo))
         or (new.id_chong <> '' and not public.in_my_branch(new.id_chong))
         or (new.id_me <> '' and not public.in_my_branch(new.id_me)) then
        raise exception 'Ngoai pham vi chi: nguoi moi % gan vao nguoi ngoai chi', new.id;
      end if;
      return new;
    end if;
    -- UPDATE
    if new.id <> old.id then
      raise exception 'Khong doi ma nguoi';
    end if;
    if not public.in_my_branch(old.id) then
      raise exception 'Ngoai pham vi chi: %', old.id;
    end if;
    -- Bỏ trống id_bo = tách người (và cả nhánh dưới) khỏi cây: chỉ Admin.
    if old.id_bo <> '' and new.id_bo = '' then
      raise exception 'Chi Admin duoc tach nguoi khoi cay: %', new.id;
    end if;
    -- Liên kết nào đổi thì phải trỏ vào trong chi (gốc chi giữ nguyên
    -- id_bo trỏ ra ngoài vẫn sửa được thông tin khác).
    if (new.id_bo is distinct from old.id_bo and new.id_bo <> ''
          and not public.in_my_branch(new.id_bo))
       or (new.id_chong is distinct from old.id_chong and new.id_chong <> ''
          and not public.in_my_branch(new.id_chong))
       or (new.id_me is distinct from old.id_me and new.id_me <> ''
          and not public.in_my_branch(new.id_me)) then
      raise exception 'Ngoai pham vi chi: % gan vao nguoi ngoai chi', new.id;
    end if;
    return new;
  end if;

  -- Thành viên: mọi thay đổi dữ liệu gia phả phải gửi đề xuất.
  raise exception 'Thanh vien chi gui de xuat, khong sua truc tiep';
end;
$$;

drop trigger if exists members_scope_guard on public.members;
create trigger members_scope_guard
  before insert or update or delete on public.members
  for each row execute function public.members_scope_guard();

-- ---------------------------------------------------------------------
-- 6. Cho trưởng chi gọi save_members (cổng phạm vi ở mục 5 kiểm từng dòng)
-- ---------------------------------------------------------------------
-- Vá đúng một điều kiện trong thân hàm hiện có thay vì chép lại ~300 dòng,
-- để bản cập nhật save_members của upstream vẫn dùng được. Không vá được
-- (upstream đổi điều kiện) thì dừng ngay để người cài biết.
do $$
declare
  v_src text;
  v_old text := 'public.current_role_name() <> ''admin''';
  v_new text := 'public.my_role() not in (''admin'', ''truong_chi'')';
begin
  select p.prosrc into v_src from pg_proc p
   where p.oid = 'public.save_members(jsonb)'::regprocedure;
  if position(v_old in v_src) > 0 then
    v_src := replace(v_src, v_old, v_new);
    execute format(
      'create or replace function public.save_members(rows jsonb) returns jsonb '
      'language plpgsql security definer set search_path = public as %L', v_src);
  end if;
  select p.prosrc into v_src from pg_proc p
   where p.oid = 'public.save_members(jsonb)'::regprocedure;
  if position(v_new in v_src) = 0 then
    raise exception 'Khong va duoc save_members: kiem tra lai dieu kien vai tro trong schema.sql';
  end if;
end $$;
revoke all on function public.save_members(jsonb) from public, anon;
grant execute on function public.save_members(jsonb) to authenticated;

-- ---------------------------------------------------------------------
-- 7. pending_requests: người gửi theo tài khoản, trưởng chi duyệt trong chi
-- ---------------------------------------------------------------------
alter table public.pending_requests add column if not exists requested_by uuid;
alter table public.pending_requests add column if not exists decided_by uuid;
alter table public.pending_requests add column if not exists decided_at timestamptz;
create index if not exists pending_requests_requested_by_idx
  on public.pending_requests (requested_by);

create or replace function public.pending_requests_guard() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  v_role text;
  v_name text;
  v_meta text[] := array['status', 'decided_by', 'decided_at'];
begin
  if public.is_system_context() then
    return new;
  end if;
  v_role := public.my_role();

  if tg_op = 'INSERT' then
    new.requested_by := auth.uid();
    v_name := public.my_display_name();
    if v_name <> '' then
      new.by := v_name;
    end if;
    if v_role <> 'admin' then
      new.status := 'PENDING';
      new.decided_by := null;
      new.decided_at := null;
    end if;
    return new;
  end if;

  -- UPDATE
  if new.status is distinct from old.status then
    new.decided_by := auth.uid();
    new.decided_at := now();
  else
    new.decided_by := old.decided_by;
    new.decided_at := old.decided_at;
  end if;
  if v_role = 'admin' then
    return new;
  end if;
  if old.status <> 'PENDING' or new.status not in ('APPROVED', 'REJECTED') then
    raise exception 'Chi duyet hoac tu choi de xuat dang cho';
  end if;
  if (to_jsonb(new) - v_meta) is distinct from (to_jsonb(old) - v_meta) then
    raise exception 'Truong chi chi doi trang thai de xuat';
  end if;
  return new;
end;
$$;

drop trigger if exists pending_requests_guard on public.pending_requests;
create trigger pending_requests_guard
  before insert or update on public.pending_requests
  for each row execute function public.pending_requests_guard();

drop policy if exists pr_read_own on public.pending_requests;
create policy pr_read_own on public.pending_requests for select to authenticated
  using (requested_by = auth.uid() and public.current_role_name() in ('admin', 'member'));
drop policy if exists pr_branch_read on public.pending_requests;
create policy pr_branch_read on public.pending_requests for select to authenticated
  using (public.my_role() = 'truong_chi'
         and public.request_in_my_branch(target_id, changes));
drop policy if exists pr_branch_decide on public.pending_requests;
create policy pr_branch_decide on public.pending_requests for update to authenticated
  using (public.my_role() = 'truong_chi'
         and public.request_in_my_branch(target_id, changes))
  with check (public.my_role() = 'truong_chi'
              and public.request_in_my_branch(target_id, changes));

-- ---------------------------------------------------------------------
-- 8. Nhật ký sửa: ghi tài khoản thật bên cạnh tên hiển thị
-- ---------------------------------------------------------------------
alter table public.member_changes add column if not exists actor_user_id uuid;
alter table public.member_changes alter column actor_user_id set default auth.uid();

-- ---------------------------------------------------------------------
-- 9. Realtime cho accounts (màn chờ duyệt tự mở khi được duyệt)
-- ---------------------------------------------------------------------
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
     and not exists (select 1 from pg_publication_tables
                      where pubname = 'supabase_realtime'
                        and schemaname = 'public' and tablename = 'accounts') then
    alter publication supabase_realtime add table public.accounts;
  end if;
end $$;

-- ---------------------------------------------------------------------
-- 10. Quyền gọi hàm
-- ---------------------------------------------------------------------
revoke all on function public.is_system_context() from public, anon;
revoke all on function public.my_role() from public, anon;
revoke all on function public.current_role_name() from public, anon;
revoke all on function public.my_display_name() from public, anon;
revoke all on function public.my_branch_roots() from public, anon;
revoke all on function public.branch_member_ids(text[]) from public, anon;
revoke all on function public.in_my_branch(text) from public, anon;
revoke all on function public.request_in_my_branch(text, jsonb) from public, anon;
revoke all on function public.my_account() from public, anon;
revoke all on function public.update_my_intro(text, text, text) from public, anon;
revoke all on function public.approve_account(uuid, text) from public, anon;
revoke all on function public.other_active_admin_exists(uuid) from public, anon, authenticated;
revoke all on function public.set_account_role(uuid, text, text[]) from public, anon;
revoke all on function public.set_account_status(uuid, text) from public, anon;
revoke all on function public.bootstrap_admin(text) from public, anon, authenticated;
revoke all on function public.handle_new_auth_user() from public, anon, authenticated;
revoke all on function public.members_scope_guard() from public, anon, authenticated;
revoke all on function public.pending_requests_guard() from public, anon, authenticated;

grant execute on function public.is_system_context() to authenticated;
grant execute on function public.my_role() to authenticated;
grant execute on function public.current_role_name() to authenticated;
grant execute on function public.my_display_name() to authenticated;
grant execute on function public.my_branch_roots() to authenticated;
grant execute on function public.branch_member_ids(text[]) to authenticated;
grant execute on function public.in_my_branch(text) to authenticated;
grant execute on function public.request_in_my_branch(text, jsonb) to authenticated;
grant execute on function public.my_account() to authenticated;
grant execute on function public.update_my_intro(text, text, text) to authenticated;
grant execute on function public.approve_account(uuid, text) to authenticated;
grant execute on function public.set_account_role(uuid, text, text[]) to authenticated;
grant execute on function public.set_account_status(uuid, text) to authenticated;

-- ---------------------------------------------------------------------
-- 11. Số điện thoại, địa chỉ: chỉ chính người đó, trưởng chi, Admin đọc
-- ---------------------------------------------------------------------
-- Luật Bảo vệ dữ liệu cá nhân. RLS chỉ lọc theo hàng, không che được từng
-- cột, nên làm bốn việc:
--   a) Thu quyền ĐỌC hai cột so_dien_thoai, dia_chi của authenticated
--      (vẫn ghi được; RLS và cổng phạm vi mục 5 quyết định ai ghi). Gọi
--      thẳng API "select *" trên members sẽ bị từ chối.
--   b) list_members(): trả mọi người như "select *", riêng hai cột trên
--      chỉ có với người mình được xem. App đọc qua hàm này.
--   c) Nhật ký sửa: dòng ghi SĐT / địa chỉ chỉ người được xem mới đọc được.
--   d) save_members: dòng gửi lên không có cột SĐT / địa chỉ thì giữ giá
--      trị đang có, không ghi đè thành rỗng (app không biết SĐT của người
--      mình không được xem).
-- Realtime: Supabase chỉ gửi các cột người nhận có quyền đọc, nên bản tin
-- thay đổi members không kèm hai cột này; app tự đọc lại qua list_members.

-- Người đang đăng nhập được xem SĐT / địa chỉ của p_member_id không.
create or replace function public.can_view_private(p_member_id text) returns boolean
language plpgsql stable security definer set search_path = public as $$
begin
  if coalesce(p_member_id, '') = '' then
    return false;
  end if;
  if public.is_system_context() or public.current_role_name() = 'admin' then
    return true;
  end if;
  if exists (select 1 from public.accounts a
              where a.user_id = auth.uid() and a.status = 'hoat_dong'
                and a.member_id = p_member_id) then
    return true;
  end if;
  return public.in_my_branch(p_member_id);
end;
$$;

-- Đọc members cho app (mảng JSON, mỗi phần tử như một hàng "select *").
-- p_ids rỗng = cả cây; có p_ids thì chỉ những người đó (app đọc lại sau
-- bản tin realtime). Trả một giá trị JSON nên không bị giới hạn số hàng
-- tối đa của API.
create or replace function public.list_members(p_ids text[] default null)
returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  v_all boolean;
  v_self text;
  v_branch text[] := '{}';
begin
  if not public.is_system_context()
     and public.current_role_name() not in ('admin', 'member') then
    raise exception 'Chua dang nhap hoac tai khoan chua duoc duyet'
      using errcode = '42501';
  end if;
  v_all := public.is_system_context() or public.current_role_name() = 'admin';
  if not v_all then
    select a.member_id into v_self from public.accounts a
     where a.user_id = auth.uid() and a.status = 'hoat_dong';
    if public.my_role() = 'truong_chi' then
      select coalesce(array_agg(b.id), '{}') into v_branch
        from public.branch_member_ids(public.my_branch_roots()) as b(id);
    end if;
  end if;
  v_self := coalesce(v_self, '');
  return coalesce((
    select jsonb_agg(
             case when v_all or (v_self <> '' and m.id = v_self) or m.id = any (v_branch)
                  then to_jsonb(m)
                  else to_jsonb(m) - 'so_dien_thoai' - 'dia_chi' end
             order by m.doi, m.thu_tu, m.id)
      from public.members m
     where p_ids is null or m.id = any (p_ids)
  ), '[]'::jsonb);
end;
$$;

-- a) Quyền đọc theo cột: mọi cột trừ hai cột riêng tư (tính theo bảng thật
-- lúc chạy, nên cột mới thêm sau này cũng được đọc).
revoke select on public.members from authenticated;
do $$
declare
  v_cols text;
begin
  select string_agg(quote_ident(c.column_name), ', ' order by c.ordinal_position)
    into v_cols
    from information_schema.columns c
   where c.table_schema = 'public' and c.table_name = 'members'
     and c.column_name not in ('so_dien_thoai', 'dia_chi');
  execute format('grant select (%s) on public.members to authenticated', v_cols);
end $$;

-- c) Nhật ký sửa: dòng SĐT / địa chỉ chỉ người được xem mới đọc được
-- (CASE để hàm kiểm quyền chỉ chạy với đúng các dòng đó).
drop policy if exists mch_read on public.member_changes;
create policy mch_read on public.member_changes for select to authenticated
  using (public.current_role_name() in ('admin', 'member')
         and case when field in ('so_dien_thoai', 'dia_chi')
                  then public.can_view_private(member_id)
                  else true end);

-- d) save_members giữ SĐT / địa chỉ khi dòng gửi lên không có cột đó. Vá
-- đúng hai dòng gán trong thân hàm, như mục 6; không vá được thì dừng.
do $$
declare
  v_src text;
  v_col text;
  v_old text;
  v_new text;
begin
  foreach v_col in array array['so_dien_thoai', 'dia_chi'] loop
    v_old := format('%1$s = coalesce(r ->> %2$L, %3$L)', v_col, v_col, '');
    v_new := format('%1$s = case when r ? %2$L then coalesce(r ->> %2$L, %3$L) else %1$s end',
                    v_col, v_col, '');
    select p.prosrc into v_src from pg_proc p
     where p.oid = 'public.save_members(jsonb)'::regprocedure;
    if position(v_old in v_src) > 0 then
      v_src := replace(v_src, v_old, v_new);
      execute format(
        'create or replace function public.save_members(rows jsonb) returns jsonb '
        'language plpgsql security definer set search_path = public as %L', v_src);
    end if;
    select p.prosrc into v_src from pg_proc p
     where p.oid = 'public.save_members(jsonb)'::regprocedure;
    if position(v_new in v_src) = 0 then
      raise exception 'Khong va duoc save_members (giu %): kiem tra lai schema.sql', v_col;
    end if;
  end loop;
end $$;
revoke all on function public.save_members(jsonb) from public, anon;
grant execute on function public.save_members(jsonb) to authenticated;

revoke all on function public.can_view_private(text) from public, anon;
revoke all on function public.list_members(text[]) from public, anon;
grant execute on function public.can_view_private(text) to authenticated;
grant execute on function public.list_members(text[]) to authenticated;
