-- =====================================================================
-- 101_quy_ho.sql — Sổ quỹ họ (xem docs/QUY-HO.md):
--   GĐ1: đợt thu (giỗ họ...), danh sách phải thu tự sinh từ cây, trưởng
--        chi ghi thu trong chi, tổng hợp theo chi.
--   GĐ2: phiếu chi, tồn quỹ chuyển năm sau, báo cáo công khai, bảng vàng
--        công đức, thủ quỹ.
--   GĐ3: tài khoản ngân hàng của họ, mã chuyển khoản từng người (VietQR),
--        ghi thu hàng loạt từ sao kê.
--   GĐ4: thành viên tự báo "đã chuyển", trưởng chi / thủ quỹ xác nhận.
--
-- Chạy SAU supabase/schema.sql. Chạy lại nhiều lần vẫn an toàn.
-- Chạy lại schema.sql không làm mất dữ liệu quỹ (chạy lại 101 sau nó).
--
-- App chỉ GHI SỔ, không giữ tiền. Mọi đọc / ghi đi qua RPC bên dưới;
-- không ai đọc hay ghi thẳng bảng, để quyền theo chi kiểm ở một chỗ.
--
-- Quyền:
--   admin      : tạo / sửa / chốt / xóa đợt, lập danh sách, công bố báo
--                cáo, cài đặt tài khoản ngân hàng, chọn thủ quỹ; mọi việc
--                của thủ quỹ.
--   thủ quỹ    : (tài khoản bất kỳ được Admin chọn, bảng quy_thu_quy) xem
--                và ghi thu mọi chi, ghi / hủy phiếu chi, ghi từ sao kê,
--                xác nhận báo đóng, hủy mọi phiếu.
--   truong_chi : xem danh sách và phiếu trong chi; ghi thu, miễn, sửa số
--                tiền, thêm người trong chi; hủy phiếu do chính mình ghi;
--                xác nhận báo đóng trong chi; xem báo cáo thu chi.
--   member     : xem tổng của cả họ và các dòng của nhà mình (mình, bố,
--                chồng, con); báo "đã chuyển" cho nhà mình; xem báo cáo
--                khi Admin đã công bố.
-- Phiếu thu, phiếu chi không sửa, không xóa: ghi sai thì hủy (có lý do)
-- rồi ghi lại. Mọi thao tác ghi vào quy_nhat_ky.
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

-- Giai đoạn 2–4: cột thêm vào bảng cũ (database đã chạy bản trước vẫn nâng được).
-- ma_ck: đầu nội dung chuyển khoản của đợt (VD GH27); nội dung đầy đủ của
-- từng người là "<ma_ck> <ma 4 chữ số>". cong_bo: thành viên xem được báo cáo.
alter table public.quy_dot add column if not exists ma_ck text not null default '';
alter table public.quy_dot add column if not exists cong_bo boolean not null default false;
alter table public.quy_dot add column if not exists cong_bo_luc timestamptz;
-- Tồn quỹ đầu kỳ ĐÓNG BĂNG lúc chốt đợt (null = đợt đang mở, tồn đầu tính
-- theo sổ hiện tại). Trước 1/2027 tồn đầu của đợt đã chốt vẫn tính lại mỗi
-- lần xem: thủ quỹ ghi chi vào một đợt trước còn mở, hay Admin sửa số dư
-- đầu, là báo cáo "Đã chốt sổ" đã công bố đổi số mà nhật ký đợt đó không ghi gì.
alter table public.quy_dot add column if not exists ton_dau_chot bigint;
alter table public.quy_phai_thu add column if not exists ma integer;
-- Khóa dòng sao kê đã ghi (chống ghi trùng khi dán lại sao kê).
alter table public.quy_phieu_thu add column if not exists sao_ke_key text not null default '';
create unique index if not exists quy_dot_ma_ck_uniq on public.quy_dot (ma_ck) where ma_ck <> '';
create unique index if not exists quy_phai_thu_ma_uniq
  on public.quy_phai_thu (dot_id, ma) where ma is not null;
create unique index if not exists quy_phieu_thu_sao_ke_uniq
  on public.quy_phieu_thu (dot_id, sao_ke_key, loai) where sao_ke_key <> '' and not huy;

-- Phiếu chi (mua lễ, làm cỗ...). Không sửa, không xóa: chỉ hủy.
create table if not exists public.quy_phieu_chi (
  id uuid primary key default gen_random_uuid(),
  so_phieu bigint generated always as identity,
  dot_id uuid not null references public.quy_dot (id) on delete restrict,
  hang_muc text not null default 'khac'
    check (hang_muc in ('le_vat', 'an_uong', 'thue_muon', 'tu_bo', 'hieu_hy', 'khuyen_hoc', 'khac')),
  noi_dung text not null check (length(trim(noi_dung)) between 1 and 300),
  so_tien bigint not null check (so_tien between 1 and 1000000000),
  hinh_thuc text not null default 'tien_mat'
    check (hinh_thuc in ('tien_mat', 'chuyen_khoan')),
  ngay_chi date not null,
  nguoi_nhan text not null default '',
  ghi_chu text not null default '',
  nguoi_ghi uuid,
  nguoi_ghi_ten text not null default '',
  created_at timestamptz not null default now(),
  huy boolean not null default false,
  huy_ly_do text not null default '',
  huy_boi uuid,
  huy_boi_ten text not null default '',
  huy_luc timestamptz
);
create index if not exists quy_phieu_chi_dot_idx on public.quy_phieu_chi (dot_id);

-- Cài đặt chung của quỹ (một dòng): số dư trước khi dùng app, tài khoản
-- ngân hàng nhận chuyển khoản.
create table if not exists public.quy_cai_dat (
  id integer primary key default 1 check (id = 1),
  so_du_dau bigint not null default 0
    check (so_du_dau between -1000000000000 and 1000000000000),
  ngay_so_du_dau date,
  ghi_chu_so_du text not null default '',
  ngan_hang_bin text not null default '' check (ngan_hang_bin ~ '^([0-9]{6})?$'),
  ngan_hang_ten text not null default '',
  so_tai_khoan text not null default '' check (so_tai_khoan ~ '^[0-9A-Z]{0,19}$'),
  chu_tai_khoan text not null default '',
  updated_by uuid,
  updated_by_ten text not null default '',
  updated_at timestamptz not null default now()
);
insert into public.quy_cai_dat (id) values (1) on conflict (id) do nothing;

-- Thủ quỹ: tài khoản được Admin chọn, làm mọi việc tiền nong của quỹ.
create table if not exists public.quy_thu_quy (
  user_id uuid primary key references public.accounts (user_id) on delete cascade,
  dat_boi_ten text not null default '',
  dat_luc timestamptz not null default now()
);

-- Thành viên báo "đã chuyển / đã đưa tiền" cho người trong nhà mình;
-- trưởng chi / thủ quỹ xác nhận thành phiếu thu hoặc từ chối.
create table if not exists public.quy_bao_dong (
  id uuid primary key default gen_random_uuid(),
  dot_id uuid not null references public.quy_dot (id) on delete cascade,
  member_id text not null,
  ho_ten text not null default '',
  so_tien bigint not null check (so_tien between 1 and 1000000000),
  hinh_thuc text not null default 'chuyen_khoan'
    check (hinh_thuc in ('tien_mat', 'chuyen_khoan')),
  ngay date not null,
  ghi_chu text not null default '',
  nguoi_bao uuid,
  nguoi_bao_ten text not null default '',
  created_at timestamptz not null default now(),
  trang_thai text not null default 'cho'
    check (trang_thai in ('cho', 'da_ghi', 'tu_choi', 'rut')),
  phieu_ids uuid[] not null default '{}',
  ly_do text not null default '',
  xu_ly_boi uuid,
  xu_ly_boi_ten text not null default '',
  xu_ly_luc timestamptz
);
create index if not exists quy_bao_dong_dot_idx on public.quy_bao_dong (dot_id, trang_thai);

-- Không ai đọc / ghi thẳng bảng (Supabase mặc định cấp quyền bảng mới cho
-- anon và authenticated, nên phải thu lại). RLS bật, không có policy.
alter table public.quy_dot enable row level security;
alter table public.quy_phai_thu enable row level security;
alter table public.quy_phieu_thu enable row level security;
alter table public.quy_nhat_ky enable row level security;
alter table public.quy_phieu_chi enable row level security;
alter table public.quy_cai_dat enable row level security;
alter table public.quy_thu_quy enable row level security;
alter table public.quy_bao_dong enable row level security;
revoke all on public.quy_dot, public.quy_phai_thu, public.quy_phieu_thu,
  public.quy_nhat_ky, public.quy_phieu_chi, public.quy_cai_dat, public.quy_thu_quy,
  public.quy_bao_dong from public, anon, authenticated;
do $$
declare
  v_seq text;
begin
  foreach v_seq in array array[
    pg_get_serial_sequence('public.quy_phieu_thu', 'so_phieu'),
    pg_get_serial_sequence('public.quy_phieu_chi', 'so_phieu'),
    pg_get_serial_sequence('public.quy_nhat_ky', 'id')]
  loop
    if v_seq is not null then
      execute format('revoke all on sequence %s from public, anon, authenticated', v_seq);
    end if;
  end loop;
end $$;

-- ---------------------------------------------------------------------
-- 2. Phiếu thu, phiếu chi không sửa, không xóa (chỉ được hủy một lần)
-- ---------------------------------------------------------------------
create or replace function public.quy_phieu_thu_guard() returns trigger
language plpgsql set search_path = public as $$
declare
  v_huy_cols text[] := array['huy', 'huy_ly_do', 'huy_boi', 'huy_boi_ten', 'huy_luc'];
  v_loai text := case tg_table_name when 'quy_phieu_chi' then 'phiếu chi' else 'phiếu thu' end;
begin
  if public.is_system_context() then
    if tg_op = 'DELETE' then
      return old;
    end if;
    return new;
  end if;
  if tg_op = 'DELETE' then
    raise exception 'Không xóa được %: hãy hủy phiếu', v_loai;
  end if;
  if old.huy then
    raise exception 'Phiếu đã hủy, không sửa được';
  end if;
  if not new.huy
     or (to_jsonb(new) - v_huy_cols) is distinct from (to_jsonb(old) - v_huy_cols) then
    raise exception '% không sửa được: hủy phiếu rồi ghi phiếu mới',
      upper(left(v_loai, 1)) || substr(v_loai, 2);
  end if;
  return new;
end;
$$;

drop trigger if exists quy_phieu_thu_guard on public.quy_phieu_thu;
create trigger quy_phieu_thu_guard
  before update or delete on public.quy_phieu_thu
  for each row execute function public.quy_phieu_thu_guard();
drop trigger if exists quy_phieu_chi_guard on public.quy_phieu_chi;
create trigger quy_phieu_chi_guard
  before update or delete on public.quy_phieu_chi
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

-- Thủ quỹ đang hoạt động. Tài khoản dùng chung (nhiều người biết mật khẩu)
-- không bao giờ là thủ quỹ, kể cả khi được chuyển thành dùng chung sau khi
-- đã được chọn.
create or replace function public.quy_la_thu_quy() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.quy_thu_quy t
      join public.accounts a on a.user_id = t.user_id
     where t.user_id = auth.uid() and a.status = 'hoat_dong' and not a.dung_chung)
$$;

-- Người quản lý tiền của cả họ: Admin hoặc thủ quỹ.
create or replace function public.quy_quan_ly() returns boolean
language sql stable security definer set search_path = public as $$
  select public.my_role() = 'admin' or public.quy_la_thu_quy()
$$;

-- Nhà mình của người đang đăng nhập: mình, bố, chồng, các con.
create or replace function public.quy_nha_cua_toi() returns text[]
language plpgsql stable security definer set search_path = public as $$
declare
  v_self text;
  v_nha text[];
begin
  select a.member_id into v_self from public.accounts a
   where a.user_id = auth.uid() and a.status = 'hoat_dong';
  if coalesce(v_self, '') = '' then
    return '{}';
  end if;
  select array_remove(array[m.id, m.id_bo, m.id_chong], '') into v_nha
    from public.members m where m.id = v_self;
  return coalesce(v_nha, array[v_self]) || coalesce((
    select array_agg(c.id) from public.members c
     where c.id_bo = v_self or c.id_me = v_self), '{}');
end;
$$;

-- Mã chuyển khoản chưa dùng cho đợt năm p_nam: GH27, GH27B, GH27C...
create or replace function public.quy_ma_ck_moi(p_nam integer, p_tru uuid default null)
returns text
language plpgsql stable security definer set search_path = public as $$
declare
  v_goc text := 'GH' || lpad((p_nam % 100)::text, 2, '0');
  v_ma text := v_goc;
  i integer := 0;
begin
  while exists (select 1 from public.quy_dot where ma_ck = v_ma and id is distinct from p_tru) loop
    i := i + 1;
    if i > 24 then
      raise exception 'Không tạo được mã chuyển khoản cho năm %', p_nam;
    end if;
    v_ma := v_goc || chr(65 + i);
  end loop;
  return v_ma;
end;
$$;

-- Các dòng phải thu của một đợt, kèm số đã đóng, công đức và chi.
-- p_map {member_id: gốc chi} dùng khi đợt đang mở; đợt đã chốt lấy chi
-- đóng băng.
create or replace function public.quy_dong_dot(p_dot_id uuid, p_map jsonb)
returns table (member_id text, ho_ten text, doi integer, nam_sinh text, so_suat integer,
               so_tien bigint, mien boolean, ly_do_mien text, sua_tay boolean, nguon text,
               ghi_chu text, updated_by_ten text, updated_at timestamptz, ma integer,
               chi text, phai_thu bigint, da_dong bigint, cong_duc bigint,
               ngay_gan_nhat date)
language sql stable security definer set search_path = public as $$
  with paid as (
    select t.member_id,
           coalesce(sum(t.so_tien) filter (where t.loai = 'dinh'), 0)::bigint as da_dong,
           coalesce(sum(t.so_tien) filter (where t.loai = 'cong_duc'), 0)::bigint as cong_duc,
           max(t.ngay_thu) as ngay_gan_nhat
      from public.quy_phieu_thu t
     where t.dot_id = p_dot_id and not t.huy and t.member_id <> ''
     group by t.member_id
  )
  select p.member_id, p.ho_ten, p.doi, p.nam_sinh, p.so_suat, p.so_tien,
         p.mien, p.ly_do_mien, p.sua_tay, p.nguon, p.ghi_chu,
         p.updated_by_ten, p.updated_at, p.ma,
         case when d.trang_thai = 'mo' then coalesce(p_map ->> p.member_id, '')
              else p.chi_goc end,
         case when p.mien then 0::bigint else p.so_tien end,
         coalesce(pd.da_dong, 0)::bigint,
         coalesce(pd.cong_duc, 0)::bigint,
         pd.ngay_gan_nhat
    from public.quy_phai_thu p
    join public.quy_dot d on d.id = p.dot_id
    left join paid pd on pd.member_id = p.member_id
   where p.dot_id = p_dot_id
$$;

-- ---------------------------------------------------------------------
-- 4. Admin: đợt thu và danh sách
-- ---------------------------------------------------------------------

-- Lập / cập nhật danh sách theo cây hiện tại:
--   thêm người mới đủ điều kiện; dòng tự động chưa ai sửa thì tính lại
--   miễn và số tiền; dòng tự động không còn đủ điều kiện (đã mất, bị xóa
--   khỏi cây...) mà chưa đóng đồng nào thì bỏ; dòng đã sửa tay hoặc đã
--   có phiếu thì giữ. Tên, đời, năm sinh luôn cập nhật theo cây.
--   Dòng đã có phiếu mà tính lại sẽ thành miễn / phải thu ít hơn số đã đóng
--   thì giữ nguyên (đếm ở 'giu').
create or replace function public.quy_lap_danh_sach(p_dot_id uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  d public.quy_dot;
  v_them integer;
  v_bo integer;
  v_cap integer;
  v_giu integer;
  v_ma integer;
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

  -- Người ĐÃ ĐÓNG tiền mà tính lại sẽ thành miễn, hoặc số phải thu mới nhỏ hơn
  -- số đã đóng (Admin hạ mức đóng, đặt tuổi miễn sau khi đã thu): GIỮ NGUYÊN
  -- dòng đó, đếm vào 'giu' để báo Admin (hủy phiếu hoặc sửa tay từng dòng),
  -- cùng điều kiện với quy_sua_dong. Trước 1/2027 dòng bị tính lại, sinh ra
  -- "miễn mà đã đóng 300.000 đ" và các nơi cộng "còn thiếu" ra số khác nhau.
  select count(*) into v_giu
    from public.quy_phai_thu p
    join public.quy_ung_vien(p_dot_id) u on u.member_id = p.member_id
   where p.dot_id = p_dot_id and not p.sua_tay
     and (p.mien, p.ly_do_mien, p.so_tien)
         is distinct from (u.mien, u.ly_do_mien, p.so_suat * d.muc_moi_suat)
     and public.quy_da_dong(p_dot_id, p.member_id) > 0
     and (u.mien or p.so_suat * d.muc_moi_suat < public.quy_da_dong(p_dot_id, p.member_id));

  update public.quy_phai_thu p
     set mien = u.mien, ly_do_mien = u.ly_do_mien,
         so_tien = p.so_suat * d.muc_moi_suat,
         updated_by = auth.uid(), updated_by_ten = v_ten, updated_at = now()
    from public.quy_ung_vien(p_dot_id) u
   where p.dot_id = p_dot_id and u.member_id = p.member_id and not p.sua_tay
     and (p.mien, p.ly_do_mien, p.so_tien)
         is distinct from (u.mien, u.ly_do_mien, p.so_suat * d.muc_moi_suat)
     and not (public.quy_da_dong(p_dot_id, p.member_id) > 0
              and (u.mien or p.so_suat * d.muc_moi_suat < public.quy_da_dong(p_dot_id, p.member_id)));
  get diagnostics v_cap = row_count;

  -- Người mới nhận mã chuyển khoản tiếp theo (mã cũ không đổi).
  select coalesce(max(p.ma), 0) into v_ma from public.quy_phai_thu p where p.dot_id = p_dot_id;
  insert into public.quy_phai_thu (
    dot_id, member_id, ho_ten, doi, nam_sinh, so_suat, so_tien, mien,
    ly_do_mien, nguon, ma, updated_by, updated_by_ten)
  select p_dot_id, u.member_id, u.ho_ten, u.doi, u.nam_sinh, 1, d.muc_moi_suat,
         u.mien, u.ly_do_mien, 'tu_dong',
         v_ma + row_number() over (order by u.doi, u.ho_ten, u.member_id),
         auth.uid(), v_ten
    from public.quy_ung_vien(p_dot_id) u
   where not exists (select 1 from public.quy_phai_thu p
                      where p.dot_id = p_dot_id and p.member_id = u.member_id)
  on conflict (dot_id, member_id) do nothing;
  get diagnostics v_them = row_count;

  perform public.quy_ghi_nhat_ky(p_dot_id, '', 'lap_danh_sach',
    jsonb_build_object('them', v_them, 'bo', v_bo, 'cap_nhat', v_cap, 'giu', v_giu));
  return jsonb_build_object('them', v_them, 'bo', v_bo, 'cap_nhat', v_cap, 'giu', v_giu);
end;
$$;

-- Tạo (p_dot không có id) hoặc sửa đợt thu, rồi lập lại danh sách.
-- p_dot: {id?, ten, nam, ngay_le, muc_moi_suat, cach_tinh, tuoi_tu,
--         tuoi_mien, han_thu ('YYYY-MM-DD' hoặc trống), ghi_chu,
--         ma_ck (trống = tự đặt GH + 2 số cuối của năm)}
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
  v_ma_ck text := upper(trim(coalesce(p_dot ->> 'ma_ck', '')));
  d public.quy_dot;
begin
  if public.my_role() <> 'admin' then
    raise exception 'Chỉ Admin tạo hoặc sửa đợt thu';
  end if;
  if v_ma_ck <> '' and v_ma_ck !~ '^[A-Z][A-Z0-9]{1,7}$' then
    raise exception 'Mã chuyển khoản phải 2–8 chữ hoặc số không dấu, bắt đầu bằng chữ (ví dụ GH27)';
  end if;
  if v_ma_ck <> '' and exists (select 1 from public.quy_dot x
                                where x.ma_ck = v_ma_ck and x.id is distinct from v_id) then
    raise exception 'Mã chuyển khoản % đã dùng cho đợt khác', v_ma_ck;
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
                                tuoi_tu, tuoi_mien, han_thu, ghi_chu, ma_ck, created_by)
    values (v_ten, v_nam, v_ngay_le, v_muc, v_cach, v_tuoi_tu, v_tuoi_mien,
            v_han, v_ghi_chu, coalesce(nullif(v_ma_ck, ''), public.quy_ma_ck_moi(v_nam)),
            auth.uid())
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
           han_thu = v_han, ghi_chu = v_ghi_chu,
           ma_ck = coalesce(nullif(v_ma_ck, ''), nullif(d.ma_ck, ''),
                            public.quy_ma_ck_moi(v_nam, v_id)),
           updated_at = now()
     where id = v_id;
    perform public.quy_ghi_nhat_ky(v_id, '', 'sua_dot', jsonb_build_object(
      'truoc', to_jsonb(d) - 'id' - 'created_by' - 'chot_boi',
      'sau', p_dot - 'id'));
  end if;
  perform public.quy_lap_danh_sach(v_id);
  return v_id;
end;
$$;

-- Tồn đầu của một đợt TÍNH THEO SỔ HIỆN TẠI = số dư trước khi dùng app + thu −
-- chi của các đợt xếp trước (theo năm, rồi lúc tạo). Hàm nội bộ.
create or replace function public.quy_ton_dau_tinh(p_dot_id uuid) returns bigint
language sql stable security definer set search_path = public as $$
  select coalesce((select c.so_du_dau from public.quy_cai_dat c where c.id = 1), 0)
       + coalesce((
           select sum(coalesce(th.thu, 0) - coalesce(ch.chi, 0))
             from public.quy_dot d
             join public.quy_dot d2
               on (d2.nam, d2.created_at, d2.id) < (d.nam, d.created_at, d.id)
             left join lateral (
               select sum(x.so_tien) as thu from public.quy_phieu_thu x
                where x.dot_id = d2.id and not x.huy) th on true
             left join lateral (
               select sum(y.so_tien) as chi from public.quy_phieu_chi y
                where y.dot_id = d2.id and not y.huy) ch on true
            where d.id = p_dot_id), 0)::bigint
$$;

-- Chốt đợt (p_chot = true): khóa ghi thu, đóng băng chi của từng dòng và tồn
-- quỹ đầu kỳ (ton_dau_chot). Mở lại thì tồn đầu lại tính theo sổ hiện tại.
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
           ton_dau_chot = public.quy_ton_dau_tinh(p_dot_id),
           updated_at = now()
     where id = p_dot_id;
    perform public.quy_ghi_nhat_ky(p_dot_id, '', 'chot_dot',
      jsonb_build_object('ton_dau', public.quy_ton_dau_tinh(p_dot_id)));
  else
    if d.trang_thai = 'mo' then
      return;
    end if;
    update public.quy_dot
       set trang_thai = 'mo', chot_boi = null, chot_luc = null,
           ton_dau_chot = null, updated_at = now()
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
  if exists (select 1 from public.quy_phieu_thu where dot_id = p_dot_id)
     or exists (select 1 from public.quy_phieu_chi where dot_id = p_dot_id) then
    raise exception 'Đợt thu đã có phiếu thu hoặc phiếu chi, không xóa được: hãy chốt đợt';
  end if;
  delete from public.quy_dot where id = p_dot_id;
  perform public.quy_ghi_nhat_ky(p_dot_id, '', 'xoa_dot',
    to_jsonb(d) - 'id' - 'created_by' - 'chot_boi');
end;
$$;

-- ---------------------------------------------------------------------
-- 5. Admin và trưởng chi (trong chi): sửa dòng, thêm / bỏ người
-- ---------------------------------------------------------------------

-- Kiểm đợt đang mở và người trong phạm vi (Admin, thủ quỹ: mọi người;
-- trưởng chi: trong chi); trả đợt.
create or replace function public.quy_kiem_ghi(p_dot_id uuid, p_member_id text)
returns public.quy_dot
language plpgsql stable security definer set search_path = public as $$
declare
  d public.quy_dot;
  v_ql boolean := public.quy_quan_ly();
begin
  if not v_ql and public.my_role() <> 'truong_chi' then
    raise exception 'Chỉ Admin, thủ quỹ hoặc trưởng chi ghi sổ quỹ';
  end if;
  select * into d from public.quy_dot where id = p_dot_id;
  if not found then
    raise exception 'Không tìm thấy đợt thu';
  end if;
  if d.trang_thai <> 'mo' then
    raise exception 'Đợt thu đã chốt';
  end if;
  if coalesce(p_member_id, '') <> '' and not v_ql
     and not public.in_my_branch(p_member_id) then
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
  -- Khóa đợt để cấp mã chuyển khoản không trùng khi hai người cùng thêm.
  perform 1 from public.quy_dot where id = p_dot_id for update;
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
    nguon, ghi_chu, ma, updated_by, updated_by_ten)
  values (p_dot_id, m.id, m.ho_ten, m.doi, m.nam_sinh, 1, p_so_tien, true,
          'them_tay', trim(coalesce(p_ghi_chu, '')),
          (select coalesce(max(x.ma), 0) + 1 from public.quy_phai_thu x where x.dot_id = p_dot_id),
          auth.uid(), public.quy_ten_nguoi_lam());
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
-- p_sao_ke_key: khóa dòng sao kê (ghi từ sao kê), trống nếu ghi tay.
-- Hàm nội bộ: gọi qua quy_ghi_thu, quy_ghi_sao_ke, quy_xu_ly_bao.
create or replace function public.quy_ghi_thu_nb(
  p_dot_id uuid, p_member_id text, p_ho_ten text,
  p_so_tien_dinh bigint, p_so_tien_cong_duc bigint,
  p_hinh_thuc text, p_ngay_thu date, p_ghi_chu text, p_an_danh boolean,
  p_sao_ke_key text)
returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_key text := left(trim(coalesce(p_sao_ke_key, '')), 300);
  v_trung bigint;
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
  if v_key <> '' then
    select t.so_phieu into v_trung from public.quy_phieu_thu t
     where t.dot_id = p_dot_id and t.sao_ke_key = v_key and not t.huy
     order by t.so_phieu limit 1;
    if v_trung is not null then
      raise exception 'Dòng sao kê này đã ghi rồi (phiếu #%)', v_trung;
    end if;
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
      an_danh, chi_goc, sao_ke_key, nguoi_ghi, nguoi_ghi_ten)
    values (p_dot_id, v_member, v_ten, 'dinh', v_dinh, p_hinh_thuc, p_ngay_thu,
            v_ghi_chu, false, v_chi, v_key, auth.uid(), v_nguoi)
    returning id, so_phieu into v_id, v_so;
    v_out := v_out || jsonb_build_array(jsonb_build_object(
      'id', v_id, 'so_phieu', v_so, 'loai', 'dinh', 'so_tien', v_dinh));
  end if;

  if v_cd > 0 then
    insert into public.quy_phieu_thu (
      dot_id, member_id, ho_ten, loai, so_tien, hinh_thuc, ngay_thu, ghi_chu,
      an_danh, chi_goc, sao_ke_key, nguoi_ghi, nguoi_ghi_ten)
    values (p_dot_id, v_member, v_ten, 'cong_duc', v_cd, p_hinh_thuc, p_ngay_thu,
            v_ghi_chu, coalesce(p_an_danh, false), v_chi, v_key, auth.uid(), v_nguoi)
    returning id, so_phieu into v_id, v_so;
    v_out := v_out || jsonb_build_array(jsonb_build_object(
      'id', v_id, 'so_phieu', v_so, 'loai', 'cong_duc', 'so_tien', v_cd));
  end if;

  perform public.quy_ghi_nhat_ky(p_dot_id, v_member, 'ghi_thu', jsonb_build_object(
    'ho_ten', v_ten, 'phieu', v_out, 'hinh_thuc', p_hinh_thuc,
    'ngay_thu', p_ngay_thu, 'sao_ke', v_key <> '',
    'an_danh', v_cd > 0 and coalesce(p_an_danh, false), 'chi', v_chi));
  return jsonb_build_object('phieu', v_out);
end;
$$;

create or replace function public.quy_ghi_thu(
  p_dot_id uuid, p_member_id text, p_ho_ten text,
  p_so_tien_dinh bigint, p_so_tien_cong_duc bigint,
  p_hinh_thuc text, p_ngay_thu date, p_ghi_chu text, p_an_danh boolean)
returns jsonb
language sql security definer set search_path = public as $$
  select public.quy_ghi_thu_nb(p_dot_id, p_member_id, p_ho_ten, p_so_tien_dinh,
    p_so_tien_cong_duc, p_hinh_thuc, p_ngay_thu, p_ghi_chu, p_an_danh, '')
$$;

-- Hủy phiếu (ghi nhầm). Admin, thủ quỹ: mọi phiếu. Trưởng chi: phiếu do
-- chính mình ghi, người còn trong chi. Đợt phải đang mở. Lần báo đóng đã
-- xác nhận bằng phiếu này (mọi phiếu của nó đã hủy) quay lại chờ xác nhận.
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
  if not public.quy_quan_ly() then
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
  update public.quy_bao_dong b
     set trang_thai = 'cho', phieu_ids = '{}', xu_ly_boi = null, xu_ly_boi_ten = '',
         xu_ly_luc = null
   where b.trang_thai = 'da_ghi' and p_phieu_id = any (b.phieu_ids)
     and not exists (select 1 from public.quy_phieu_thu x
                      where x.id = any (b.phieu_ids) and not x.huy);
  perform public.quy_ghi_nhat_ky(t.dot_id, t.member_id, 'huy_phieu', jsonb_build_object(
    'so_phieu', t.so_phieu, 'loai', t.loai, 'so_tien', t.so_tien, 'ly_do', v_ly_do));
end;
$$;

-- ---------------------------------------------------------------------
-- 6b. Phiếu chi, công bố báo cáo (giai đoạn 2)
-- ---------------------------------------------------------------------

-- Ghi phiếu chi (Admin, thủ quỹ; đợt đang mở).
create or replace function public.quy_ghi_chi(
  p_dot_id uuid, p_hang_muc text, p_noi_dung text, p_so_tien bigint,
  p_hinh_thuc text, p_ngay_chi date, p_nguoi_nhan text, p_ghi_chu text)
returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  d public.quy_dot;
  v_noi_dung text := trim(coalesce(p_noi_dung, ''));
  v_nguoi_nhan text := trim(coalesce(p_nguoi_nhan, ''));
  v_ghi_chu text := trim(coalesce(p_ghi_chu, ''));
  v_id uuid;
  v_so bigint;
begin
  if not public.quy_quan_ly() then
    raise exception 'Chỉ Admin hoặc thủ quỹ ghi phiếu chi';
  end if;
  select * into d from public.quy_dot where id = p_dot_id;
  if not found then
    raise exception 'Không tìm thấy đợt thu';
  end if;
  if d.trang_thai <> 'mo' then
    raise exception 'Đợt thu đã chốt';
  end if;
  if coalesce(p_hang_muc, '') not in ('le_vat', 'an_uong', 'thue_muon', 'tu_bo', 'hieu_hy', 'khuyen_hoc', 'khac') then
    raise exception 'Hạng mục chi không hợp lệ';
  end if;
  if v_noi_dung = '' or length(v_noi_dung) > 300 then
    raise exception 'Cần ghi nội dung chi (tối đa 300 ký tự)';
  end if;
  if p_so_tien is null or p_so_tien not between 1 and 1000000000 then
    raise exception 'Số tiền không hợp lệ';
  end if;
  if coalesce(p_hinh_thuc, '') not in ('tien_mat', 'chuyen_khoan') then
    raise exception 'Hình thức không hợp lệ';
  end if;
  if p_ngay_chi is null or p_ngay_chi < date '2000-01-01' or p_ngay_chi > current_date + 1 then
    raise exception 'Ngày chi không hợp lệ';
  end if;
  if length(v_nguoi_nhan) > 200 or length(v_ghi_chu) > 500 then
    raise exception 'Thông tin quá dài';
  end if;
  insert into public.quy_phieu_chi (
    dot_id, hang_muc, noi_dung, so_tien, hinh_thuc, ngay_chi, nguoi_nhan, ghi_chu,
    nguoi_ghi, nguoi_ghi_ten)
  values (p_dot_id, p_hang_muc, v_noi_dung, p_so_tien, p_hinh_thuc, p_ngay_chi,
          v_nguoi_nhan, v_ghi_chu, auth.uid(), public.quy_ten_nguoi_lam())
  returning id, so_phieu into v_id, v_so;
  perform public.quy_ghi_nhat_ky(p_dot_id, '', 'ghi_chi', jsonb_build_object(
    'so_phieu', v_so, 'hang_muc', p_hang_muc, 'noi_dung', v_noi_dung, 'so_tien', p_so_tien));
  return jsonb_build_object('id', v_id, 'so_phieu', v_so);
end;
$$;

-- Hủy phiếu chi (Admin, thủ quỹ; đợt đang mở; bắt buộc lý do).
create or replace function public.quy_huy_chi(p_phieu_id uuid, p_ly_do text)
returns void
language plpgsql security definer set search_path = public as $$
declare
  c public.quy_phieu_chi;
  v_ly_do text := trim(coalesce(p_ly_do, ''));
begin
  if not public.quy_quan_ly() then
    raise exception 'Chỉ Admin hoặc thủ quỹ hủy phiếu chi';
  end if;
  select * into c from public.quy_phieu_chi where id = p_phieu_id for update;
  if not found then
    raise exception 'Không tìm thấy phiếu chi';
  end if;
  if (select trang_thai from public.quy_dot where id = c.dot_id) <> 'mo' then
    raise exception 'Đợt thu đã chốt';
  end if;
  if c.huy then
    raise exception 'Phiếu đã hủy';
  end if;
  if v_ly_do = '' or length(v_ly_do) > 200 then
    raise exception 'Cần ghi lý do hủy';
  end if;
  update public.quy_phieu_chi
     set huy = true, huy_ly_do = v_ly_do, huy_boi = auth.uid(),
         huy_boi_ten = public.quy_ten_nguoi_lam(), huy_luc = now()
   where id = p_phieu_id;
  perform public.quy_ghi_nhat_ky(c.dot_id, '', 'huy_chi', jsonb_build_object(
    'so_phieu', c.so_phieu, 'so_tien', c.so_tien, 'noi_dung', c.noi_dung, 'ly_do', v_ly_do));
end;
$$;

-- Công bố (hoặc thôi công bố) báo cáo thu chi, bảng vàng cho mọi thành viên.
-- Làm được cả khi đợt đã chốt.
create or replace function public.quy_cong_bo(p_dot_id uuid, p_cong_bo boolean)
returns void
language plpgsql security definer set search_path = public as $$
begin
  if public.my_role() <> 'admin' then
    raise exception 'Chỉ Admin công bố báo cáo';
  end if;
  update public.quy_dot
     set cong_bo = coalesce(p_cong_bo, false),
         cong_bo_luc = case when coalesce(p_cong_bo, false) then now() end,
         updated_at = now()
   where id = p_dot_id;
  if not found then
    raise exception 'Không tìm thấy đợt thu';
  end if;
  perform public.quy_ghi_nhat_ky(p_dot_id, '',
    case when coalesce(p_cong_bo, false) then 'cong_bo' else 'thoi_cong_bo' end, '{}'::jsonb);
end;
$$;

-- ---------------------------------------------------------------------
-- 6c. Cài đặt quỹ, thủ quỹ
-- ---------------------------------------------------------------------

-- Tài khoản ngân hàng, số dư đầu, tên thủ quỹ (ai đã được duyệt cũng xem).
create or replace function public.quy_lay_cai_dat() returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if public.my_role() = '' then
    raise exception 'Chưa đăng nhập hoặc tài khoản chưa được duyệt'
      using errcode = '42501';
  end if;
  return coalesce((select to_jsonb(c) - 'id' - 'updated_by'
                     from public.quy_cai_dat c where c.id = 1), '{}'::jsonb)
    || jsonb_build_object(
         'la_thu_quy', public.quy_la_thu_quy(),
         'quan_ly', public.quy_quan_ly(),
         'thu_quy', coalesce((
           select jsonb_agg(coalesce(nullif(trim(a.ho_ten), ''), nullif(m.ho_ten, ''), 'Thủ quỹ')
                            order by a.ho_ten)
             from public.quy_thu_quy t
             join public.accounts a on a.user_id = t.user_id and a.status = 'hoat_dong'
             left join public.members m on m.id = a.member_id), '[]'::jsonb));
end;
$$;

-- Admin lưu cài đặt. p_cai_dat: {ngan_hang_bin, ngan_hang_ten, so_tai_khoan,
-- chu_tai_khoan, so_du_dau, ngay_so_du_dau ('YYYY-MM-DD'/trống), ghi_chu_so_du}
create or replace function public.quy_luu_cai_dat(p_cai_dat jsonb) returns void
language plpgsql security definer set search_path = public as $$
declare
  c public.quy_cai_dat;
  v_bin text := trim(coalesce(p_cai_dat ->> 'ngan_hang_bin', ''));
  v_ten_nh text := trim(coalesce(p_cai_dat ->> 'ngan_hang_ten', ''));
  v_stk text := upper(regexp_replace(coalesce(p_cai_dat ->> 'so_tai_khoan', ''), '\s', '', 'g'));
  v_chu text := trim(coalesce(p_cai_dat ->> 'chu_tai_khoan', ''));
  v_so_du bigint := coalesce(nullif(p_cai_dat ->> 'so_du_dau', '')::bigint, 0);
  v_ngay date := nullif(p_cai_dat ->> 'ngay_so_du_dau', '')::date;
  v_ghi_chu text := trim(coalesce(p_cai_dat ->> 'ghi_chu_so_du', ''));
begin
  if public.my_role() <> 'admin' then
    raise exception 'Chỉ Admin sửa cài đặt quỹ';
  end if;
  if v_bin !~ '^([0-9]{6})?$' then
    raise exception 'Mã ngân hàng (BIN) phải đúng 6 chữ số';
  end if;
  if v_stk !~ '^[0-9A-Z]{0,19}$' then
    raise exception 'Số tài khoản chỉ gồm chữ và số, tối đa 19 ký tự';
  end if;
  if (v_bin = '') <> (v_stk = '') then
    raise exception 'Cần cả ngân hàng và số tài khoản (hoặc bỏ trống cả hai)';
  end if;
  if length(v_ten_nh) > 100 or length(v_chu) > 100 or length(v_ghi_chu) > 500 then
    raise exception 'Thông tin quá dài';
  end if;
  if v_so_du not between -1000000000000 and 1000000000000 then
    raise exception 'Số dư đầu không hợp lệ';
  end if;
  select * into c from public.quy_cai_dat where id = 1 for update;
  update public.quy_cai_dat
     set ngan_hang_bin = v_bin, ngan_hang_ten = v_ten_nh, so_tai_khoan = v_stk,
         chu_tai_khoan = v_chu, so_du_dau = v_so_du, ngay_so_du_dau = v_ngay,
         ghi_chu_so_du = v_ghi_chu, updated_by = auth.uid(),
         updated_by_ten = public.quy_ten_nguoi_lam(), updated_at = now()
   where id = 1;
  perform public.quy_ghi_nhat_ky(null, '', 'luu_cai_dat', jsonb_build_object(
    'truoc', to_jsonb(c) - 'id' - 'updated_by' - 'updated_by_ten' - 'updated_at',
    'sau', p_cai_dat));
end;
$$;

-- Admin: các tài khoản đang hoạt động (trừ tài khoản dùng chung), để chọn thủ quỹ.
create or replace function public.quy_ds_tai_khoan() returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if public.my_role() <> 'admin' then
    raise exception 'Chỉ Admin xem danh sách tài khoản';
  end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object(
             'user_id', a.user_id, 'ho_ten', a.ho_ten, 'email', a.email,
             'ten_dang_nhap', a.ten_dang_nhap, 'role', a.role,
             'member_ho_ten', coalesce(m.ho_ten, ''), 'la_thu_quy', t.user_id is not null)
             order by (t.user_id is null), a.ho_ten, a.email)
      from public.accounts a
      left join public.members m on m.id = a.member_id
      left join public.quy_thu_quy t on t.user_id = a.user_id
     where a.status = 'hoat_dong' and not a.dung_chung), '[]'::jsonb);
end;
$$;

-- Admin chọn / bỏ thủ quỹ.
create or replace function public.quy_dat_thu_quy(p_user_id uuid, p_bat boolean)
returns void
language plpgsql security definer set search_path = public as $$
declare
  a public.accounts;
begin
  if public.my_role() <> 'admin' then
    raise exception 'Chỉ Admin chọn thủ quỹ';
  end if;
  select * into a from public.accounts where user_id = p_user_id;
  if not found then
    raise exception 'Không tìm thấy tài khoản';
  end if;
  if coalesce(p_bat, false) then
    if a.status <> 'hoat_dong' then
      raise exception 'Tài khoản chưa hoạt động, không làm thủ quỹ được';
    end if;
    if a.dung_chung then
      raise exception 'Tài khoản dùng chung không làm thủ quỹ được';
    end if;
    insert into public.quy_thu_quy (user_id, dat_boi_ten)
    values (p_user_id, public.quy_ten_nguoi_lam())
    on conflict (user_id) do nothing;
  else
    delete from public.quy_thu_quy where user_id = p_user_id;
  end if;
  perform public.quy_ghi_nhat_ky(null, '',
    case when coalesce(p_bat, false) then 'dat_thu_quy' else 'bo_thu_quy' end,
    jsonb_build_object('ho_ten', a.ho_ten));
end;
$$;

-- ---------------------------------------------------------------------
-- 6d. Ghi thu hàng loạt từ sao kê (giai đoạn 3)
-- ---------------------------------------------------------------------

-- p_dong: [{member_id, dinh, cong_duc, ngay ('YYYY-MM-DD'), noi_dung, khoa}]
-- Mỗi dòng ghi riêng (chuyển khoản); dòng lỗi không làm hỏng dòng khác.
-- Trả {ghi: số dòng đã ghi, loi: [{i (thứ tự, từ 1), loi}]}.
create or replace function public.quy_ghi_sao_ke(p_dot_id uuid, p_dong jsonb)
returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  e jsonb;
  i integer := 0;
  v_ghi integer := 0;
  v_loi jsonb := '[]'::jsonb;
begin
  if not public.quy_quan_ly() then
    raise exception 'Chỉ Admin hoặc thủ quỹ ghi từ sao kê';
  end if;
  if jsonb_typeof(p_dong) is distinct from 'array' or jsonb_array_length(p_dong) > 500 then
    raise exception 'Danh sách dòng sao kê không hợp lệ (tối đa 500 dòng một lần)';
  end if;
  for e in select x from jsonb_array_elements(p_dong) as t(x) loop
    i := i + 1;
    begin
      if trim(coalesce(e ->> 'khoa', '')) = '' then
        raise exception 'Thiếu khóa dòng sao kê';
      end if;
      if trim(coalesce(e ->> 'member_id', '')) = '' then
        raise exception 'Chưa chọn người';
      end if;
      perform public.quy_ghi_thu_nb(
        p_dot_id, e ->> 'member_id', '',
        coalesce(nullif(e ->> 'dinh', '')::bigint, 0),
        coalesce(nullif(e ->> 'cong_duc', '')::bigint, 0),
        'chuyen_khoan', nullif(e ->> 'ngay', '')::date,
        left('Sao kê: ' || trim(coalesce(e ->> 'noi_dung', '')), 500), false,
        e ->> 'khoa');
      v_ghi := v_ghi + 1;
    exception when others then
      v_loi := v_loi || jsonb_build_array(jsonb_build_object('i', i, 'loi', sqlerrm));
    end;
  end loop;
  perform public.quy_ghi_nhat_ky(p_dot_id, '', 'ghi_sao_ke',
    jsonb_build_object('ghi', v_ghi, 'loi', jsonb_array_length(v_loi)));
  return jsonb_build_object('ghi', v_ghi, 'loi', v_loi);
end;
$$;

-- ---------------------------------------------------------------------
-- 6e. Thành viên tự báo đã đóng (giai đoạn 4)
-- ---------------------------------------------------------------------

-- Báo "đã chuyển khoản / đã đưa tiền" cho một người trong nhà mình.
create or replace function public.quy_bao_dong(
  p_dot_id uuid, p_member_id text, p_so_tien bigint, p_hinh_thuc text,
  p_ngay date, p_ghi_chu text)
returns uuid
language plpgsql security definer set search_path = public as $$
declare
  d public.quy_dot;
  v_ten text;
  v_ghi_chu text := trim(coalesce(p_ghi_chu, ''));
  v_id uuid;
begin
  if public.my_role() = '' then
    raise exception 'Chưa đăng nhập hoặc tài khoản chưa được duyệt'
      using errcode = '42501';
  end if;
  select * into d from public.quy_dot where id = p_dot_id;
  if not found then
    raise exception 'Không tìm thấy đợt thu';
  end if;
  if d.trang_thai <> 'mo' then
    raise exception 'Đợt thu đã chốt';
  end if;
  if not (coalesce(p_member_id, '') = any (public.quy_nha_cua_toi())) then
    raise exception 'Chỉ báo được cho người trong gia đình mình';
  end if;
  select m.ho_ten into v_ten from public.members m where m.id = p_member_id;
  if v_ten is null then
    raise exception 'Không có người % trên cây', p_member_id;
  end if;
  if p_so_tien is null or p_so_tien not between 1 and 1000000000 then
    raise exception 'Số tiền không hợp lệ';
  end if;
  if coalesce(p_hinh_thuc, '') not in ('tien_mat', 'chuyen_khoan') then
    raise exception 'Hình thức không hợp lệ';
  end if;
  if p_ngay is null or p_ngay < date '2000-01-01' or p_ngay > current_date + 1 then
    raise exception 'Ngày không hợp lệ';
  end if;
  if length(v_ghi_chu) > 500 then
    raise exception 'Ghi chú quá dài';
  end if;
  if (select count(*) from public.quy_bao_dong b
       where b.dot_id = p_dot_id and b.nguoi_bao = auth.uid() and b.trang_thai = 'cho') >= 10 then
    raise exception 'Bạn đang có 10 lần báo chờ xác nhận: chờ trưởng chi xác nhận trước';
  end if;
  insert into public.quy_bao_dong (
    dot_id, member_id, ho_ten, so_tien, hinh_thuc, ngay, ghi_chu, nguoi_bao, nguoi_bao_ten)
  values (p_dot_id, p_member_id, v_ten, p_so_tien, p_hinh_thuc, p_ngay, v_ghi_chu,
          auth.uid(), public.quy_ten_nguoi_lam())
  returning id into v_id;
  perform public.quy_ghi_nhat_ky(p_dot_id, p_member_id, 'bao_dong', jsonb_build_object(
    'so_tien', p_so_tien, 'hinh_thuc', p_hinh_thuc, 'ngay', p_ngay));
  return v_id;
end;
$$;

-- Người báo rút lại lần báo chưa xử lý.
create or replace function public.quy_rut_bao(p_bao_id uuid) returns void
language plpgsql security definer set search_path = public as $$
declare
  b public.quy_bao_dong;
begin
  select * into b from public.quy_bao_dong where id = p_bao_id for update;
  if not found or b.nguoi_bao is distinct from auth.uid() then
    raise exception 'Không tìm thấy lần báo của bạn';
  end if;
  if b.trang_thai <> 'cho' then
    raise exception 'Lần báo này đã được xử lý';
  end if;
  update public.quy_bao_dong set trang_thai = 'rut' where id = p_bao_id;
  perform public.quy_ghi_nhat_ky(b.dot_id, b.member_id, 'rut_bao',
    jsonb_build_object('so_tien', b.so_tien));
end;
$$;

-- Trưởng chi (trong chi), Admin, thủ quỹ xử lý lần báo:
--   'ghi'     : ghi phiếu thu (p_so_tien_dinh + p_so_tien_cong_duc, ngày p_ngay
--               hoặc ngày báo), hình thức theo lần báo.
--   'da_co'   : đã có phiếu p_phieu_id của người đó (ghi tay / từ sao kê).
--   'tu_choi' : không thấy tiền, cần p_ly_do.
create or replace function public.quy_xu_ly_bao(
  p_bao_id uuid, p_hanh_dong text, p_so_tien_dinh bigint, p_so_tien_cong_duc bigint,
  p_ngay date, p_phieu_id uuid, p_ly_do text)
returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  b public.quy_bao_dong;
  v_kq jsonb := '{}'::jsonb;
  v_ids uuid[] := '{}';
  v_ly_do text := trim(coalesce(p_ly_do, ''));
begin
  select * into b from public.quy_bao_dong where id = p_bao_id for update;
  if not found then
    raise exception 'Không tìm thấy lần báo';
  end if;
  perform public.quy_kiem_ghi(b.dot_id, b.member_id);
  if b.trang_thai <> 'cho' then
    raise exception 'Lần báo này đã được xử lý';
  end if;
  if p_hanh_dong = 'ghi' then
    v_kq := public.quy_ghi_thu_nb(
      b.dot_id, b.member_id, '', coalesce(p_so_tien_dinh, 0), coalesce(p_so_tien_cong_duc, 0),
      b.hinh_thuc, coalesce(p_ngay, b.ngay),
      left('Tự báo' || case when b.ghi_chu <> '' then ': ' || b.ghi_chu else '' end, 500),
      false, '');
    select coalesce(array_agg((x ->> 'id')::uuid), '{}') into v_ids
      from jsonb_array_elements(v_kq -> 'phieu') as t(x);
  elsif p_hanh_dong = 'da_co' then
    if not exists (select 1 from public.quy_phieu_thu x
                    where x.id = p_phieu_id and x.dot_id = b.dot_id
                      and x.member_id = b.member_id and not x.huy) then
      raise exception 'Chọn một phiếu chưa hủy của chính người này';
    end if;
    v_ids := array[p_phieu_id];
  elsif p_hanh_dong = 'tu_choi' then
    if v_ly_do = '' or length(v_ly_do) > 200 then
      raise exception 'Cần ghi lý do từ chối';
    end if;
  else
    raise exception 'Thao tác không hợp lệ';
  end if;
  update public.quy_bao_dong
     set trang_thai = case when p_hanh_dong = 'tu_choi' then 'tu_choi' else 'da_ghi' end,
         phieu_ids = v_ids, ly_do = v_ly_do, xu_ly_boi = auth.uid(),
         xu_ly_boi_ten = public.quy_ten_nguoi_lam(), xu_ly_luc = now()
   where id = p_bao_id;
  perform public.quy_ghi_nhat_ky(b.dot_id, b.member_id,
    case when p_hanh_dong = 'tu_choi' then 'tu_choi_bao' else 'xac_nhan_bao' end,
    jsonb_build_object('so_tien', b.so_tien, 'cach', p_hanh_dong, 'ly_do', v_ly_do));
  return jsonb_build_object('phieu', coalesce(v_kq -> 'phieu', '[]'::jsonb));
end;
$$;

-- ---------------------------------------------------------------------
-- 7. Đọc
-- ---------------------------------------------------------------------

-- Các đợt thu, kèm tổng của cả họ (ai đã được duyệt cũng xem được).
create or replace function public.quy_ds_dot() returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  v_xem boolean := public.quy_quan_ly() or public.my_role() = 'truong_chi';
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
                  'cong_duc', coalesce(t.cong_duc, 0),
                  -- Tổng chi: người quản lý, trưởng chi; thành viên khi đã công bố.
                  'tong_chi', case when v_xem or d.cong_bo then coalesce(c.tong_chi, 0) end)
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
      left join lateral (
        select sum(y.so_tien) as tong_chi
          from public.quy_phieu_chi y where y.dot_id = d.id and not y.huy) c on true
  ), '[]'::jsonb);
end;
$$;

-- Một đợt thu: tổng cả họ, tổng theo chi, các dòng, phiếu, lần báo mình
-- được xem; báo cáo thu chi và bảng vàng khi được xem báo cáo.
--   Admin, thủ quỹ : mọi thứ.
--   truong_chi     : dòng / phiếu / lần báo của người trong chi, phiếu do
--                    mình ghi; báo cáo thu chi.
--   member         : dòng / phiếu / lần báo của nhà mình (mình, bố, chồng,
--                    con); báo cáo thu chi khi Admin đã công bố.
-- Bảng vàng: người ẩn danh hiện "Người hảo tâm" (tên thật chỉ người quản lý thấy).
create or replace function public.quy_xem_dot(p_dot_id uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  v_role text := public.my_role();
  v_ql boolean := public.quy_quan_ly();
  d public.quy_dot;
  v_nha text[] := public.quy_nha_cua_toi();
  v_branch text[] := '{}';
  v_map jsonb := '{}'::jsonb;
  v_all boolean;
  v_bc boolean;
  v_rows jsonb;
  v_phieu jsonb;
  v_tong jsonb;
  v_chi jsonb := '[]'::jsonb;
  v_bc_chi jsonb;
  v_quy jsonb;
  v_phieu_chi jsonb;
  v_bang_vang jsonb;
  v_bao jsonb;
  v_ton_dau bigint;
  v_ton_dau_tinh bigint;
begin
  if v_role = '' then
    raise exception 'Chưa đăng nhập hoặc tài khoản chưa được duyệt'
      using errcode = '42501';
  end if;
  select * into d from public.quy_dot where id = p_dot_id;
  if not found then
    raise exception 'Không tìm thấy đợt thu';
  end if;
  v_all := v_ql;
  v_bc := v_ql or v_role = 'truong_chi' or d.cong_bo;
  if v_role = 'truong_chi' and not v_ql then
    select coalesce(array_agg(b.id), '{}') into v_branch
      from public.branch_member_ids(public.my_branch_roots()) as b(id);
  end if;
  if d.trang_thai = 'mo' then
    select coalesce(jsonb_object_agg(c.member_id, c.root_id), '{}'::jsonb)
      into v_map from public.quy_chi_goc_map() c;
  end if;

  -- Dòng phải thu, kèm số đã đóng và chi. Công đức ẩn danh: chỉ Admin, thủ
  -- quỹ và nhà người đó thấy cộng vào dòng của người đó.
  with an as (
    select t.member_id, sum(t.so_tien)::bigint as so_tien
      from public.quy_phieu_thu t
     where t.dot_id = p_dot_id and not t.huy and t.loai = 'cong_duc'
       and t.an_danh and t.member_id <> ''
     group by t.member_id
  ),
  r as (
    select q.*, coalesce(an.so_tien, 0)::bigint as cd_an
      from public.quy_dong_dot(p_dot_id, v_map) q
      left join an on an.member_id = q.member_id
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
    coalesce(jsonb_agg(
               (to_jsonb(r) - 'cd_an')
               || case when v_ql or r.member_id = any (v_nha) then '{}'::jsonb
                       else jsonb_build_object('cong_duc', r.cong_duc - r.cd_an) end
               order by r.chi, r.doi, r.ho_ten, r.member_id)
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
                              x.chi_goc) end as chi,
           (x.an_danh and not v_ql and x.nguoi_ghi is distinct from auth.uid()
            and not (x.member_id <> '' and x.member_id = any (v_nha))) as an_che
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
        'id', t.id, 'so_phieu', t.so_phieu,
        'member_id', case when t.an_che then '' else t.member_id end,
        'ho_ten', case when t.an_che then 'Người hảo tâm' else t.ho_ten end,
        'loai', t.loai, 'so_tien', t.so_tien,
        'hinh_thuc', t.hinh_thuc, 'ngay_thu', t.ngay_thu,
        'ghi_chu', case when t.an_che then '' else t.ghi_chu end,
        'an_danh', t.an_danh, 'chi', t.chi, 'nguoi_ghi_ten', t.nguoi_ghi_ten,
        'cua_toi', t.nguoi_ghi is not distinct from auth.uid(),
        'tu_sao_ke', t.sao_ke_key <> '',
        'sao_ke_key', case when v_ql then t.sao_ke_key else '' end,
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

  -- Tổng theo chi của các dòng mình thấy (Admin, thủ quỹ, trưởng chi).
  if v_ql or v_role = 'truong_chi' then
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

  -- Báo cáo thu chi, bảng vàng (giai đoạn 2).
  if v_bc then
    -- Tiền suất theo từng chi của cả họ (chỉ số tổng, không có tên người).
    with r as (select * from public.quy_dong_dot(p_dot_id, v_map)),
    g as (
      select r.chi,
             count(*) filter (where not r.mien and r.phai_thu > 0) as so_can_thu,
             count(*) filter (where not r.mien and r.phai_thu > 0
                                and r.da_dong >= r.phai_thu) as so_du,
             sum(r.phai_thu) as phai_thu, sum(r.da_dong) as da_thu,
             sum(greatest(r.phai_thu - r.da_dong, 0)) as con_thieu
        from r group by r.chi
    )
    select coalesce(jsonb_agg(jsonb_build_object(
             'root_id', g.chi, 'ho_ten', coalesce(m.ho_ten, ''), 'doi', m.doi,
             'so_can_thu', g.so_can_thu, 'so_du', g.so_du, 'phai_thu', g.phai_thu,
             'da_thu', g.da_thu, 'con_thieu', g.con_thieu)
             order by (g.chi = ''), m.doi, m.ho_ten, g.chi), '[]'::jsonb)
      into v_bc_chi
      from g left join public.members m on m.id = g.chi;

    -- Tồn đầu: đợt đã chốt lấy số đóng băng lúc chốt; đợt đang mở tính theo sổ
    -- hiện tại (số dư trước khi dùng app + thu − chi của các đợt trước).
    -- ton_dau_lech = sổ hiện tại − số đã chốt: khác 0 nghĩa là sau khi chốt có
    -- người sửa đợt trước hoặc số dư đầu; app hiện ghi chú, không tự đổi số.
    v_ton_dau_tinh := public.quy_ton_dau_tinh(p_dot_id);
    v_ton_dau := case when d.trang_thai = 'da_chot' and d.ton_dau_chot is not null
                      then d.ton_dau_chot else v_ton_dau_tinh end;

    with thu as (select * from public.quy_phieu_thu x where x.dot_id = p_dot_id and not x.huy),
         chi as (select * from public.quy_phieu_chi y where y.dot_id = p_dot_id and not y.huy)
    select jsonb_build_object(
      'ton_dau', v_ton_dau,
      'ton_dau_lech', v_ton_dau_tinh - v_ton_dau,
      'thu_dinh', (select coalesce(sum(thu.so_tien), 0) from thu where thu.loai = 'dinh'),
      'thu_cong_duc', (select coalesce(sum(thu.so_tien), 0) from thu where thu.loai = 'cong_duc'),
      'tong_thu', (select coalesce(sum(thu.so_tien), 0) from thu),
      'thu_tien_mat', (select coalesce(sum(thu.so_tien), 0) from thu where thu.hinh_thuc = 'tien_mat'),
      'thu_chuyen_khoan', (select coalesce(sum(thu.so_tien), 0) from thu where thu.hinh_thuc = 'chuyen_khoan'),
      'tong_chi', (select coalesce(sum(chi.so_tien), 0) from chi),
      'chi_tien_mat', (select coalesce(sum(chi.so_tien), 0) from chi where chi.hinh_thuc = 'tien_mat'),
      'chi_chuyen_khoan', (select coalesce(sum(chi.so_tien), 0) from chi where chi.hinh_thuc = 'chuyen_khoan'),
      'so_nguoi_cong_duc', (select count(distinct case when thu.member_id <> '' then thu.member_id
                                                       else 'ngoai:' || lower(trim(thu.ho_ten)) end)
                              from thu where thu.loai = 'cong_duc'),
      'theo_hang_muc', (select coalesce(jsonb_agg(jsonb_build_object(
                                  'hang_muc', h.hang_muc, 'so_tien', h.so_tien, 'so_phieu', h.so_phieu)
                                  order by h.so_tien desc), '[]'::jsonb)
                          from (select chi.hang_muc, sum(chi.so_tien) as so_tien, count(*) as so_phieu
                                  from chi group by chi.hang_muc) h))
      into v_quy;
    v_quy := v_quy || jsonb_build_object('ton_cuoi',
      v_ton_dau + (v_quy ->> 'tong_thu')::bigint - (v_quy ->> 'tong_chi')::bigint);

    -- Phiếu chi (thành viên không thấy phiếu đã hủy).
    select coalesce(jsonb_agg(jsonb_build_object(
             'id', y.id, 'so_phieu', y.so_phieu, 'hang_muc', y.hang_muc,
             'noi_dung', y.noi_dung, 'so_tien', y.so_tien, 'hinh_thuc', y.hinh_thuc,
             'ngay_chi', y.ngay_chi, 'nguoi_nhan', y.nguoi_nhan, 'ghi_chu', y.ghi_chu,
             'nguoi_ghi_ten', y.nguoi_ghi_ten, 'created_at', y.created_at,
             'huy', y.huy, 'huy_ly_do', y.huy_ly_do, 'huy_boi_ten', y.huy_boi_ten,
             'huy_luc', y.huy_luc)
             order by y.ngay_chi desc, y.so_phieu desc)
             filter (where v_ql or v_role = 'truong_chi' or not y.huy), '[]'::jsonb)
      into v_phieu_chi
      from public.quy_phieu_chi y where y.dot_id = p_dot_id;

    -- Bảng vàng công đức: gộp theo người (người ngoài cây gộp theo tên);
    -- mỗi phiếu ẩn danh là một dòng "Người hảo tâm".
    with cd as (
      select x.* from public.quy_phieu_thu x
       where x.dot_id = p_dot_id and not x.huy and x.loai = 'cong_duc'
    ),
    b as (
      select min(cd.member_id) as member_id, min(cd.ho_ten) as ten,
             sum(cd.so_tien) as so_tien, count(*) as so_lan,
             false as an_danh, '' as ten_that
        from cd where not cd.an_danh
       group by case when cd.member_id <> '' then cd.member_id
                     else 'ngoai:' || lower(trim(cd.ho_ten)) end
      union all
      select '', 'Người hảo tâm', cd.so_tien, 1, true,
             case when v_ql then cd.ho_ten else '' end
        from cd where cd.an_danh
    )
    select coalesce(jsonb_agg(jsonb_build_object(
             'member_id', b.member_id, 'ten', b.ten, 'so_tien', b.so_tien,
             'so_lan', b.so_lan, 'an_danh', b.an_danh, 'ten_that', b.ten_that)
             order by b.so_tien desc, b.an_danh, b.ten), '[]'::jsonb)
      into v_bang_vang
      from b;
  end if;

  -- Lần báo đóng (giai đoạn 4).
  select coalesce(jsonb_agg(jsonb_build_object(
           'id', b.id, 'member_id', b.member_id, 'ho_ten', b.ho_ten,
           'so_tien', b.so_tien, 'hinh_thuc', b.hinh_thuc, 'ngay', b.ngay,
           'ghi_chu', b.ghi_chu, 'nguoi_bao_ten', b.nguoi_bao_ten,
           'cua_toi', b.nguoi_bao is not distinct from auth.uid(),
           'created_at', b.created_at, 'trang_thai', b.trang_thai,
           'phieu_ids', to_jsonb(b.phieu_ids), 'ly_do', b.ly_do,
           'xu_ly_boi_ten', b.xu_ly_boi_ten, 'xu_ly_luc', b.xu_ly_luc)
           order by (b.trang_thai <> 'cho'), b.created_at desc)
           filter (where (v_all or b.member_id = any (v_branch) or b.member_id = any (v_nha)
                          or b.nguoi_bao is not distinct from auth.uid())
                     and (b.trang_thai <> 'rut' or b.nguoi_bao is not distinct from auth.uid())),
           '[]'::jsonb)
    into v_bao
    from public.quy_bao_dong b where b.dot_id = p_dot_id;

  return jsonb_build_object(
    'dot', to_jsonb(d) - 'created_by' - 'chot_boi',
    'vai_tro', v_role,
    'quan_ly', v_ql,
    'la_thu_quy', public.quy_la_thu_quy(),
    'pham_vi', case when v_ql then 'tat_ca'
                    when v_role = 'truong_chi' then 'chi' else 'nha' end,
    'co_the_ghi', (v_ql or v_role = 'truong_chi') and d.trang_thai = 'mo',
    'xem_bao_cao', v_bc,
    'chi_cua_toi', to_jsonb(public.my_branch_roots()),
    'nha_cua_toi', to_jsonb(v_nha),
    'tong', v_tong,
    'theo_chi', v_chi,
    'dong', v_rows,
    'phieu', v_phieu,
    'quy', v_quy,
    'bao_cao_chi', v_bc_chi,
    'phieu_chi', v_phieu_chi,
    'bang_vang', v_bang_vang,
    'bao', v_bao);
end;
$$;

-- Nhật ký của một đợt. Admin, thủ quỹ: tất cả. Trưởng chi: việc trong
-- chi, việc mình làm và việc chung của đợt.
create or replace function public.quy_nhat_ky_dot(p_dot_id uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  v_role text := public.my_role();
  v_ql boolean := public.quy_quan_ly();
  v_branch text[] := '{}';
  v_out jsonb := '[]'::jsonb;
  k public.quy_nhat_ky;
  v_member text;
  v_ct jsonb;
  v_giu jsonb;
  v_an jsonb;
begin
  if not v_ql and v_role <> 'truong_chi' then
    raise exception 'Chỉ Admin, thủ quỹ hoặc trưởng chi xem nhật ký quỹ';
  end if;
  if not v_ql then
    select coalesce(array_agg(b.id), '{}') into v_branch
      from public.branch_member_ids(public.my_branch_roots()) as b(id);
  end if;
  -- Trưởng chi: việc của chi mình, việc mình làm, việc chung của đợt; phiếu
  -- thu của người ngoài cây chỉ khi phiếu thuộc chi mình (trước đây thấy
  -- tên người ngoài cây ghi ở mọi chi, kể cả người ẩn danh).
  for k in
    select n.* from public.quy_nhat_ky n
     where n.dot_id = p_dot_id
       and (v_ql or n.actor is not distinct from auth.uid()
            or (n.member_id <> '' and n.member_id = any (v_branch))
            or (n.member_id = '' and n.hanh_dong <> 'ghi_thu')
            or (n.member_id = '' and n.hanh_dong = 'ghi_thu'
                and (coalesce(n.chi_tiet ->> 'chi', '') = any (v_branch)
                     or exists (
                       select 1 from public.quy_phieu_thu x
                        where x.dot_id = n.dot_id and x.chi_goc = any (v_branch)
                          and x.id::text in (
                            select e ->> 'id' from jsonb_array_elements(
                              case when jsonb_typeof(n.chi_tiet -> 'phieu') = 'array'
                                   then n.chi_tiet -> 'phieu' else '[]'::jsonb end) e)))))
     order by n.at desc, n.id desc
     limit 500
  loop
    v_member := k.member_id;
    v_ct := k.chi_tiet;
    -- Phiếu công đức ẩn danh: chỉ Admin, thủ quỹ và người ghi thấy là của ai.
    if not v_ql and k.actor is distinct from auth.uid() then
      if k.hanh_dong = 'ghi_thu' and jsonb_typeof(v_ct -> 'phieu') = 'array' then
        select coalesce(jsonb_agg(e) filter (where not coalesce(x.an_danh, false)), '[]'::jsonb),
               coalesce(jsonb_agg(e) filter (where coalesce(x.an_danh, false)), '[]'::jsonb)
          into v_giu, v_an
          from jsonb_array_elements(v_ct -> 'phieu') e
          left join public.quy_phieu_thu x on x.id::text = e ->> 'id';
        if jsonb_array_length(v_an) > 0 then
          if jsonb_array_length(v_giu) > 0 then
            v_ct := v_ct || jsonb_build_object('phieu', v_giu);
          else
            v_member := '';
            v_ct := v_ct || jsonb_build_object('ho_ten', 'Người hảo tâm');
          end if;
        end if;
      elsif k.hanh_dong = 'huy_phieu' and exists (
              select 1 from public.quy_phieu_thu x
               where x.dot_id = k.dot_id and x.an_danh
                 and x.so_phieu::text = coalesce(v_ct ->> 'so_phieu', '')) then
        v_member := '';
      end if;
    end if;
    v_out := v_out || jsonb_build_array(jsonb_build_object(
      'id', k.id, 'member_id', v_member, 'hanh_dong', k.hanh_dong,
      'chi_tiet', v_ct, 'actor_ten', k.actor_ten, 'at', k.at));
  end loop;
  return v_out;
end;
$$;

-- ---------------------------------------------------------------------
-- 8. Nâng dữ liệu cũ (trước giai đoạn 2): mã chuyển khoản cho đợt và dòng
-- ---------------------------------------------------------------------
do $$
declare
  r record;
begin
  for r in select id, nam from public.quy_dot where ma_ck = '' order by created_at, id loop
    update public.quy_dot set ma_ck = public.quy_ma_ck_moi(r.nam, r.id) where id = r.id;
  end loop;
end $$;
with x as (
  select p.dot_id, p.member_id,
         coalesce((select max(p2.ma) from public.quy_phai_thu p2 where p2.dot_id = p.dot_id), 0)
         + row_number() over (partition by p.dot_id order by p.doi, p.ho_ten, p.member_id) as so
    from public.quy_phai_thu p
   where p.ma is null
)
update public.quy_phai_thu p set ma = x.so
  from x where p.dot_id = x.dot_id and p.member_id = x.member_id;
do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'quy_dot_ma_ck_dang') then
    alter table public.quy_dot add constraint quy_dot_ma_ck_dang
      check (ma_ck ~ '^([A-Z][A-Z0-9]{1,7})?$');
  end if;
end $$;

-- ---------------------------------------------------------------------
-- 9. Quyền gọi hàm
-- ---------------------------------------------------------------------
revoke all on function public.quy_phieu_thu_guard() from public, anon, authenticated;
revoke all on function public.quy_ten_nguoi_lam() from public, anon, authenticated;
revoke all on function public.quy_ghi_nhat_ky(uuid, text, text, jsonb) from public, anon, authenticated;
revoke all on function public.quy_chi_goc_map() from public, anon, authenticated;
revoke all on function public.quy_ung_vien(uuid) from public, anon, authenticated;
revoke all on function public.quy_da_dong(uuid, text) from public, anon, authenticated;
revoke all on function public.quy_kiem_ghi(uuid, text) from public, anon, authenticated;
revoke all on function public.quy_la_thu_quy() from public, anon, authenticated;
revoke all on function public.quy_quan_ly() from public, anon, authenticated;
revoke all on function public.quy_nha_cua_toi() from public, anon, authenticated;
revoke all on function public.quy_ma_ck_moi(integer, uuid) from public, anon, authenticated;
revoke all on function public.quy_ton_dau_tinh(uuid) from public, anon, authenticated;
revoke all on function public.quy_dong_dot(uuid, jsonb) from public, anon, authenticated;
revoke all on function public.quy_ghi_thu_nb(uuid, text, text, bigint, bigint, text, date, text, boolean, text) from public, anon, authenticated;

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
revoke all on function public.quy_ghi_chi(uuid, text, text, bigint, text, date, text, text) from public, anon;
revoke all on function public.quy_huy_chi(uuid, text) from public, anon;
revoke all on function public.quy_cong_bo(uuid, boolean) from public, anon;
revoke all on function public.quy_lay_cai_dat() from public, anon;
revoke all on function public.quy_luu_cai_dat(jsonb) from public, anon;
revoke all on function public.quy_ds_tai_khoan() from public, anon;
revoke all on function public.quy_dat_thu_quy(uuid, boolean) from public, anon;
revoke all on function public.quy_ghi_sao_ke(uuid, jsonb) from public, anon;
revoke all on function public.quy_bao_dong(uuid, text, bigint, text, date, text) from public, anon;
revoke all on function public.quy_rut_bao(uuid) from public, anon;
revoke all on function public.quy_xu_ly_bao(uuid, text, bigint, bigint, date, uuid, text) from public, anon;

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
grant execute on function public.quy_ghi_chi(uuid, text, text, bigint, text, date, text, text) to authenticated;
grant execute on function public.quy_huy_chi(uuid, text) to authenticated;
grant execute on function public.quy_cong_bo(uuid, boolean) to authenticated;
grant execute on function public.quy_lay_cai_dat() to authenticated;
grant execute on function public.quy_luu_cai_dat(jsonb) to authenticated;
grant execute on function public.quy_ds_tai_khoan() to authenticated;
grant execute on function public.quy_dat_thu_quy(uuid, boolean) to authenticated;
grant execute on function public.quy_ghi_sao_ke(uuid, jsonb) to authenticated;
grant execute on function public.quy_bao_dong(uuid, text, bigint, text, date, text) to authenticated;
grant execute on function public.quy_rut_bao(uuid) to authenticated;
grant execute on function public.quy_xu_ly_bao(uuid, text, bigint, bigint, date, uuid, text) to authenticated;

-- Đợt đã chốt từ trước bản 1/2027 chưa có tồn đầu đóng băng: lấy số đang hiện
-- lúc chạy tệp này (chạy lại không đổi gì: chỉ điền dòng còn trống).
update public.quy_dot
   set ton_dau_chot = public.quy_ton_dau_tinh(id)
 where trang_thai = 'da_chot' and ton_dau_chot is null;

-- quy_schema_version: số phiên bản của tệp này (năm tháng ngày). App và
-- scripts/trien-khai.mjs so với QUY_SCHEMA_VERSION trong src/schemaVersion.ts.
-- Sửa tệp này thì tăng số ở cả hai nơi. (Chạy lại riêng schema.sql không
-- còn làm các hàm quy_* mất quyền gọi: schema.sql chừa chúng ra.)
create or replace function public.quy_schema_version() returns integer
language sql immutable as $$ select 20270102 $$;
revoke all on function public.quy_schema_version() from public;
grant execute on function public.quy_schema_version() to anon, authenticated;
