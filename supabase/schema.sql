-- =====================================================================
-- Gia phả dòng tộc — cài đặt database Supabase (MỘT tệp duy nhất)
--
-- Cách dùng: Supabase Dashboard → SQL Editor → New query → dán TOÀN BỘ
-- tệp này → Run. Chạy lại bao nhiêu lần cũng được: tệp không xóa dữ liệu,
-- chỉ tạo phần còn thiếu và đặt lại hàm, trigger, quyền về đúng bản này.
-- Mỗi lần cập nhật app có đổi tệp này thì chạy lại một lần.
--
-- Tạo Admin đầu tiên (sau khi người đó đã đăng nhập app một lần):
--     select public.bootstrap_admin('email@cua-ban');
--
-- Vai trò (bảng accounts, mỗi người đăng nhập một hàng):
--   chờ duyệt  : đăng nhập được nhưng không đọc/ghi dữ liệu gia phả.
--   member     : đọc cả cây, gửi đề xuất, bấm "Xác nhận thông tin đúng".
--   truong_chi : như member + sửa trực tiếp và duyệt đề xuất trong chi.
--   admin      : toàn quyền.
--   Tài khoản dùng chung (accounts.dung_chung): một tài khoản Thành viên
--     nhiều người cùng dùng bằng một mật khẩu; chỉ xem cây và GỬI ĐỀ XUẤT,
--     không sửa, không xác nhận, không xem SĐT/địa chỉ, không đọc lại các
--     đề xuất đã gửi (nhiều người chung một tài khoản).
--   Tài khoản Admin cấp sẵn (provision_account): duyệt ngay, đăng nhập
--     bằng email / Google, hoặc bằng tên đăng nhập + mật khẩu
--     (accounts.ten_dang_nhap).
-- Chi = người gốc + con cháu (id_bo, id_me) + vợ/chồng (id_chong).
--
-- Riêng tư: cột so_dien_thoai và dia_chi của bảng members KHÔNG đọc thẳng
-- được từ app. App đọc qua hàm member_contacts(): Admin thấy tất cả,
-- trưởng chi thấy trong chi, Thành viên chỉ thấy của chính mình.
--
-- Mục lục
--   1. Bảng và chỉ mục            5. RPC dữ liệu gia phả
--   2. Hàm vai trò, phạm vi chi   6. Quyền bảng + RLS
--   3. Trigger                    7. Kho file (Storage)
--   4. RPC tài khoản              8. Realtime
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. BẢNG VÀ CHỈ MỤC
-- ---------------------------------------------------------------------

-- 1.1 members: 27 cột dữ liệu (đúng thứ tự CSV) + xác nhận + ngữ cảnh
-- nhật ký + version.
create table if not exists public.members (
  id text primary key,
  ho_ten text not null default '',
  vai_tro text not null default 'xuat_dinh',
  gioi_tinh text not null default 'Nam',
  doi integer not null default 1,
  id_bo text not null default '',
  id_chong text not null default '',
  thu_tu integer not null default 1,
  trang_thai text not null default 'con_song',
  nam_sinh text not null default '',
  ngay_mat text not null default '',
  ngay_gio_am text not null default '',
  thong_tin_chong text not null default '',
  nghe_nghiep text not null default '',
  noi_cong_tac text not null default '',
  hoc_vi text not null default '',
  hoc_ham text not null default '',
  giai_thuong text not null default '',
  so_dien_thoai text not null default '',
  dia_chi text not null default '',
  ghi_chu text not null default '',
  chua_xac_minh boolean not null default false,
  id_me text not null default '',
  -- Tên khác: húy, tự, thụy, hiệu, tên thường gọi… (ghi tự do)
  ten_khac text not null default '',
  -- Loại con: '' con đẻ; 'nuoi' con nuôi; 'thua_tu' con thừa tự (nối dõi);
  -- 'rieng' con riêng của vợ. Con nuôi, thừa tự: id_bo / id_me là bố mẹ
  -- nuôi (nhánh trên cây), id_bo_de là bố (mẹ) đẻ nếu có trên cây.
  -- Con riêng của vợ: id_bo là cha dượng, id_me là mẹ đẻ.
  loai_con text not null default ''
    check (loai_con in ('', 'nuoi', 'thua_tu', 'rieng')),
  id_bo_de text not null default '',
  -- Loại vợ (chỉ vợ / con dâu): '' chưa ghi (bà cả, hoặc không rõ); 'ke' vợ
  -- kế (lấy sau khi bà trước mất / đã thôi, vẫn là chính thất); 'le' vợ lẽ
  -- (vợ thứ, lấy khi bà cả còn). Con vợ lẽ xét con trưởng sau con chính thất.
  loai_vo text not null default ''
    check (loai_vo in ('', 'ke', 'le')),
  -- Xác nhận cả họ: chua / cho_duyet / da_xac_nhan / tranh_chap
  xac_nhan text not null default 'chua'
    check (xac_nhan in ('chua', 'cho_duyet', 'da_xac_nhan', 'tranh_chap')),
  xac_nhan_boi text not null default '',
  xac_nhan_luc timestamptz,
  -- Ngữ cảnh nhật ký sửa (app khai báo mỗi lần ghi, trigger chép sang
  -- member_changes)
  last_changed_by text not null default '',
  last_change_source text not null default '',
  last_change_note text not null default '',
  last_batch_id text not null default '',
  last_request_id text not null default '',
  version integer not null default 1,
  updated_at timestamptz not null default now()
);

-- Database dựng từ bản rất cũ chưa có cột mẹ: thêm cột và điền một lần
-- (bố đúng một vợ thì mẹ là vợ đó; con nối theo mẹ con_gai thì mẹ là
-- người đó). Chỉ chạy đúng lúc thêm cột: chạy lại tệp này KHÔNG điền lại,
-- để không ghi đè chỗ Admin cố ý để trống "mẹ chưa rõ".
do $$
begin
  if not exists (select 1 from information_schema.columns
                  where table_schema = 'public' and table_name = 'members'
                    and column_name = 'id_me') then
    alter table public.members add column id_me text not null default '';
    update public.members child
       set id_me = child.id_bo
      from public.members parent
     where child.id_me = ''
       and child.vai_tro <> 'vo_dau'
       and parent.id = child.id_bo
       and parent.vai_tro = 'con_gai';
    update public.members child
       set id_me = wife.id
      from public.members father
      join public.members wife
        on wife.vai_tro = 'vo_dau' and wife.id_chong = father.id
     where child.id_me = ''
       and child.vai_tro <> 'vo_dau'
       and father.id = child.id_bo
       and father.vai_tro = 'xuat_dinh'
       and (select count(*) from public.members w
             where w.vai_tro = 'vo_dau' and w.id_chong = father.id) = 1;
  end if;
end $$;

-- Database dựng từ bản cũ: bổ sung các cột thêm về sau.
alter table public.members add column if not exists last_changed_by text not null default '';
alter table public.members add column if not exists last_change_source text not null default '';
alter table public.members add column if not exists last_change_note text not null default '';
alter table public.members add column if not exists last_batch_id text not null default '';
alter table public.members add column if not exists last_request_id text not null default '';
alter table public.members add column if not exists xac_nhan text not null default 'chua'
  check (xac_nhan in ('chua', 'cho_duyet', 'da_xac_nhan', 'tranh_chap'));
alter table public.members add column if not exists xac_nhan_boi text not null default '';
alter table public.members add column if not exists xac_nhan_luc timestamptz;
alter table public.members add column if not exists ten_khac text not null default '';
alter table public.members add column if not exists loai_con text not null default ''
  check (loai_con in ('', 'nuoi', 'thua_tu', 'rieng'));
alter table public.members add column if not exists id_bo_de text not null default '';
alter table public.members add column if not exists loai_vo text not null default ''
  check (loai_vo in ('', 'ke', 'le'));

-- Duyệt cây theo quan hệ (tính phạm vi chi, kiểm người còn trỏ tới).
create index if not exists members_id_bo_idx on public.members (id_bo);
create index if not exists members_id_chong_idx on public.members (id_chong);
create index if not exists members_id_me_idx on public.members (id_me);
create index if not exists members_id_bo_de_idx on public.members (id_bo_de);

-- 1.2 pending_requests: đề xuất chờ duyệt (changes = { ô: { old, new } }).
create table if not exists public.pending_requests (
  req_id text primary key,
  ts bigint not null,
  target_id text not null default '',
  base_version integer not null default 1,
  type text not null default '',
  note text not null default '',
  by text not null default '',
  changes jsonb not null default '{}'::jsonb,
  status text not null default 'PENDING',
  created_at timestamptz not null default now()
);
alter table public.pending_requests add column if not exists requested_by uuid;
alter table public.pending_requests add column if not exists decided_by uuid;
alter table public.pending_requests add column if not exists decided_at timestamptz;
create index if not exists pending_requests_requested_by_idx
  on public.pending_requests (requested_by);
create index if not exists pending_requests_status_idx
  on public.pending_requests (status, target_id);

-- 1.3 app_settings: một hàng id = 'default' (nhắc giỗ, tên họ, câu đối).
-- Chỉ Admin đọc/ghi bảng; mọi vai trò lấy tên họ + câu đối qua family_info().
create table if not exists public.app_settings (
  id text primary key,
  reminder_email text not null default '',
  reminder_days_before integer not null default 7,
  updated_at timestamptz not null default now()
);
alter table public.app_settings add column if not exists reminder_email text not null default '';
alter table public.app_settings add column if not exists reminder_days_before integer not null default 7;
-- Mặc định nhắc lần đầu trước 7 ngày (rồi 3, 1 ngày và sáng ngày giỗ).
-- Chỉ đổi giá trị mặc định cho dòng mới, không đổi cài đặt Admin đã lưu.
alter table public.app_settings alter column reminder_days_before set default 7;
alter table public.app_settings add column if not exists ten_ho text not null default '';
alter table public.app_settings add column if not exists cau_doi_trai text not null default '';
alter table public.app_settings add column if not exists cau_doi_phai text not null default '';
-- Lệ họ: không kết hôn trong phạm vi N đời (0 = họ chưa đặt, chỉ xét luật
-- ba đời; 4–20 đời; 99 = cả họ). Dùng ở "Kiểm tra trước khi cưới".
alter table public.app_settings add column if not exists le_ho_doi integer not null default 0
  check (le_ho_doi in (0, 99) or le_ho_doi between 4 and 20);
-- Bản rất cũ lưu mật khẩu dạng chữ ở đây: bỏ hẳn.
alter table public.app_settings drop column if exists member;
alter table public.app_settings drop column if exists admin;

-- 1.4 print_editions: mỗi lần tải ảnh in lưu một "ấn bản".
create table if not exists public.print_editions (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  scope_kind text not null default '',
  scope_label text not null default '',
  people_count integer not null default 0,
  file_name text not null default '',
  note text not null default ''
);

-- 1.5 member_media: ảnh đại diện / ảnh tư liệu / ghi âm. Cột url lưu
-- đường dẫn file trong kho gia-pha-media (không lưu link ngoài).
create table if not exists public.member_media (
  id uuid primary key default gen_random_uuid(),
  member_id text not null,
  kind text not null default 'photo' check (kind in ('avatar', 'photo', 'audio')),
  url text not null default '',
  caption text not null default '',
  created_at timestamptz not null default now()
);
create index if not exists member_media_member_idx on public.member_media (member_id, kind);

-- 1.6 member_stories: ký ức & lời kể kèm ghi âm.
create table if not exists public.member_stories (
  id uuid primary key default gen_random_uuid(),
  member_id text not null,
  title text not null default '',
  content text not null default '',
  audio_url text not null default '',
  created_at timestamptz not null default now()
);
create index if not exists member_stories_member_idx on public.member_stories (member_id);

-- 1.7 member_changes: nhật ký sửa (trigger ghi, app chỉ đọc).
create table if not exists public.member_changes (
  id uuid primary key default gen_random_uuid(),
  member_id text not null,
  field text not null,
  old_value text,
  new_value text,
  changed_by text not null default '',
  source text not null,
  request_id text,
  confirmed_by text not null default '',
  batch_id text,
  created_at timestamptz not null default now()
);
-- Tài khoản thật đã ghi, bên cạnh tên hiển thị.
alter table public.member_changes add column if not exists actor_user_id uuid;
alter table public.member_changes alter column actor_user_id set default auth.uid();
create index if not exists member_changes_member_created_idx
  on public.member_changes (member_id, created_at desc);
create index if not exists member_changes_created_idx
  on public.member_changes (created_at desc);

-- 1.8 member_confirmations: lượt xác nhận "Đúng/Sai" (tên tự khai).
create table if not exists public.member_confirmations (
  id uuid primary key default gen_random_uuid(),
  member_id text not null,
  by_name text not null,
  relation text not null default '',
  verdict text not null check (verdict in ('dung', 'sai')),
  note text not null default '',
  created_at timestamptz not null default now()
);
create index if not exists member_confirmations_member_idx
  on public.member_confirmations (member_id, created_at);
-- Tài khoản ghi lượt xác nhận (máy chủ đặt; tên hiển thị vẫn là tên tự khai).
alter table public.member_confirmations add column if not exists created_by uuid;
create index if not exists member_confirmations_created_by_idx
  on public.member_confirmations (created_by, created_at);

-- 1.9 exports: lịch sử xuất file.
create table if not exists public.exports (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  file_name text not null default '',
  people_count integer not null default 0,
  changes_count integer not null default 0,
  exported_by text not null default ''
);
alter table public.exports add column if not exists note text not null default '';
create index if not exists exports_created_idx on public.exports (created_at desc);

-- 1.10 accounts: mỗi người đăng nhập một hàng.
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
-- Tài khoản dùng chung cho con cháu đóng góp (chỉ gửi đề xuất).
alter table public.accounts add column if not exists dung_chung boolean not null default false;
-- Một người trên cây chỉ gắn với một tài khoản.
create unique index if not exists accounts_member_id_uniq
  on public.accounts (member_id) where member_id <> '';
create index if not exists accounts_status_idx on public.accounts (status);
-- Cả họ chỉ có tối đa một tài khoản dùng chung.
create unique index if not exists accounts_dung_chung_uniq
  on public.accounts ((true)) where dung_chung;
-- Tài khoản Admin cấp sẵn để đăng nhập bằng TÊN ĐĂNG NHẬP + mật khẩu, không
-- cần email. Supabase Auth bắt buộc mỗi người dùng có email, nên tài khoản
-- này mang một email kỹ thuật dạng tk.<tên>@<tên miền> (cột email) do
-- /api/provision-account đặt; người dùng chỉ gõ tên. '' = đăng nhập bằng
-- email hoặc Google như thường.
alter table public.accounts add column if not exists ten_dang_nhap text not null default '';
create unique index if not exists accounts_ten_dang_nhap_uniq
  on public.accounts (ten_dang_nhap) where ten_dang_nhap <> '';
-- Trưởng chi tự bật "nhận email nhắc giỗ của chi mình" (hàm
-- set_my_gio_reminder); /api/remind-gio gửi mỗi ngày cho người đã bật.
alter table public.accounts add column if not exists nhan_nhac_gio boolean not null default false;

-- 1.11 gio_reminder_log: email nhắc giỗ đã gửi (hàm /api/remind-gio dùng
-- để không gửi trùng và gửi bù khi lỡ một ngày). Chỉ khóa service đọc/ghi.
-- moc = mốc nhắc (số ngày còn lại: lần đầu, 7, 3, 1, 0 = sáng ngày giỗ);
-- -1 = dòng ghi trước khi có cột này (bản cũ mỗi lần giỗ nhắc một lần).
create table if not exists public.gio_reminder_log (
  member_id text not null,
  gio_date date not null,
  moc integer not null default -1,
  sent_at timestamptz not null default now(),
  primary key (member_id, gio_date, moc)
);
alter table public.gio_reminder_log add column if not exists moc integer not null default -1;
-- Bảng cũ có khóa chính (member_id, gio_date) → đổi sang (member_id, gio_date, moc)
-- để mỗi lần giỗ ghi được nhiều mốc. Chạy lại nhiều lần vẫn đúng.
do $$
declare
  pk_name text;
  pk_cols text[];
begin
  select c.conname, array_agg(a.attname::text order by a.attnum)
    into pk_name, pk_cols
  from pg_constraint c
  join pg_attribute a on a.attrelid = c.conrelid and a.attnum = any (c.conkey)
  where c.conrelid = 'public.gio_reminder_log'::regclass and c.contype = 'p'
  group by c.conname;
  if pk_name is null then
    alter table public.gio_reminder_log add primary key (member_id, gio_date, moc);
  elsif not ('moc' = any (pk_cols)) then
    execute format('alter table public.gio_reminder_log drop constraint %I', pk_name);
    alter table public.gio_reminder_log add primary key (member_id, gio_date, moc);
  end if;
end $$;

-- 1.11b gio_reminder_log_chi: email nhắc giỗ đã gửi cho từng trưởng chi (khóa
-- theo người nhận để mỗi trưởng chi được nhắc đủ các mốc, không gửi trùng).
-- Chỉ khóa service đọc/ghi.
create table if not exists public.gio_reminder_log_chi (
  user_id uuid not null references auth.users (id) on delete cascade,
  member_id text not null,
  gio_date date not null,
  moc integer not null,
  sent_at timestamptz not null default now(),
  primary key (user_id, member_id, gio_date, moc)
);

-- 1.12 member_graves: mộ phần, mỗi người tối đa một dòng. Ghi qua hàm
-- save_member_grave (Admin, trưởng chi trong chi); mọi người đã duyệt đọc.
-- vi_tri: '' | 'vĩ độ, kinh độ' | đường dẫn Google Maps (hàm kiểm).
create table if not exists public.member_graves (
  member_id text primary key,
  noi_an_tang text not null default '',
  vi_tri text not null default '',
  ghi_chu text not null default '',
  updated_by text not null default '',
  updated_at timestamptz not null default now()
);
-- anh: ảnh chụp mộ (đường dẫn trong kho: <mã người>/mo-<tên tệp>), tối đa 6
-- ảnh, để đi tảo mộ nhận đúng mộ. Ghi qua set_grave_photos().
alter table public.member_graves add column if not exists anh text[] not null default '{}';

-- 1.13 client_errors: lỗi giao diện trên máy người dùng, để Admin biết mà
-- sửa (người lớn tuổi ít khi báo lỗi). Ghi qua hàm log_client_error (có
-- giới hạn số dòng), chỉ Admin đọc, tự xóa dòng cũ hơn 90 ngày.
create table if not exists public.client_errors (
  id bigint generated always as identity primary key,
  created_at timestamptz not null default now(),
  user_id uuid,
  ten text not null default '',
  thong_bao text not null default '',
  chi_tiet text not null default '',
  trang text not null default '',
  trinh_duyet text not null default ''
);
create index if not exists client_errors_created_idx on public.client_errors (created_at desc);
create index if not exists client_errors_user_idx on public.client_errors (user_id, created_at desc);

-- 1.14 family_history: bài "Lịch sử dòng họ" (nguồn gốc, quê gốc, nhà thờ
-- họ, các chi, lệ họ). Admin viết, mọi người đã duyệt đọc. Mỗi lần lưu thêm
-- một dòng; dòng mới nhất là bản đang dùng, giữ 30 bản gần nhất để lỡ xóa
-- nhầm còn lấy lại được. Không cấp quyền bảng: đọc, ghi qua family_history(),
-- family_history_versions(), save_family_history().
create table if not exists public.family_history (
  id bigint generated always as identity primary key,
  noi_dung text not null default '',
  luu_boi text not null default '',
  luu_luc timestamptz not null default now()
);

-- 1.15 family_events: sự kiện của họ (giỗ Tổ, họp họ, Tết, khánh thành,
-- tảo mộ, mừng thọ, cưới hỏi…) và album "Tư liệu dòng họ" (loai 'tu_lieu':
-- gia phả gốc, sắc phong, văn bia, ảnh nhà thờ họ). Mọi người đã duyệt đọc
-- thẳng bảng; ghi qua save_family_event(), delete_family_event().
-- ngay: ngày dương lịch nếu biết. nam: năm diễn ra (sự kiện bắt buộc có,
-- tư liệu để trống được); có ngay thì nam lấy theo ngay.
-- tao_boi_uid: tài khoản tạo (trưởng chi chỉ sửa, xóa sự kiện mình tạo).
create table if not exists public.family_events (
  id uuid primary key default gen_random_uuid(),
  loai text not null default 'khac',
  ten text not null default '',
  ngay date,
  nam integer,
  dia_diem text not null default '',
  mo_ta text not null default '',
  tao_boi text not null default '',
  tao_boi_uid uuid,
  tao_luc timestamptz not null default now(),
  sua_boi text not null default '',
  sua_luc timestamptz not null default now()
);
create index if not exists family_events_nam_idx on public.family_events (nam desc, ngay desc);
-- Số người một mâm cỗ (phần Chuẩn bị của sự kiện sắp tới); đặt qua
-- set_event_meal_size().
alter table public.family_events add column if not exists nguoi_moi_mam smallint not null default 6
  check (nguoi_moi_mam between 2 and 20);

-- 1.16 event_photos: ảnh trong một sự kiện hoặc album tư liệu. url, url_nho:
-- đường dẫn trong kho gia-pha-media (su-kien/<mã sự kiện>/<tên tệp>); url_nho
-- là bản nhỏ để xem dạng lưới. nguoi_trong_anh: mã những người có trong ảnh.
-- trang_thai 'cho_duyet': Thành viên gửi, chờ Admin hoặc trưởng chi của người
-- gửi (tai_boi_member) duyệt; Admin, trưởng chi tải lên là 'da_duyet' ngay.
-- Ghi qua add_event_photo(), update_event_photo(), approve_event_photo(),
-- delete_event_photo().
create table if not exists public.event_photos (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references public.family_events (id) on delete cascade,
  url text not null,
  url_nho text not null default '',
  chu_thich text not null default '',
  nguoi_trong_anh text[] not null default '{}',
  trang_thai text not null default 'da_duyet' check (trang_thai in ('da_duyet', 'cho_duyet')),
  tai_boi text not null default '',
  tai_boi_uid uuid,
  tai_boi_member text not null default '',
  tai_luc timestamptz not null default now(),
  duyet_boi text not null default '',
  duyet_luc timestamptz
);
create index if not exists event_photos_event_idx on public.event_photos (event_id, tai_luc);
create unique index if not exists event_photos_url_idx on public.event_photos (url);
create index if not exists event_photos_url_nho_idx on public.event_photos (url_nho)
  where url_nho <> '';
create index if not exists event_photos_cho_duyet_idx on public.event_photos (tai_boi_member)
  where trang_thai = 'cho_duyet';

-- 1.17 backup_log: mỗi lần sao lưu hằng tuần (.github/workflows/sao-luu.yml)
-- ghi một dòng, để Admin thấy trong app lần sao lưu gần nhất là khi nào, được
-- hay hỏng. loai 'database' (pg_dump) hoặc 'anh' (kho ảnh và ghi âm). Ghi qua
-- record_backup() bằng chuỗi kết nối database hoặc khóa service; người dùng
-- app không đọc, không ghi thẳng (Admin xem qua system_status()).
create table if not exists public.backup_log (
  id bigint generated always as identity primary key,
  loai text not null check (loai in ('database', 'anh')),
  ket_qua text not null check (ket_qua in ('ok', 'loi')),
  dung_luong bigint not null default 0,
  ghi_chu text not null default '',
  luc timestamptz not null default now()
);
create index if not exists backup_log_loai_idx on public.backup_log (loai, luc desc);

-- 1.18 family_news: tin hiếu hỷ của họ. loai 'hieu' (tin buồn), 'sinh' (sinh
-- con), 'cuoi' (cưới hỏi), 'do_dat' (đỗ đạt, khen thưởng), 'khac'.
-- member_id: người được nói tới (người mất, bố hoặc mẹ của cháu mới sinh,
-- người cưới, người đỗ đạt), '' nếu không gắn. ngay: ngày mất, ngày sinh,
-- ngày cưới… thoi_gian, dia_diem: giờ và nơi lễ (tang lễ, lễ cưới).
-- trang_thai 'cho_duyet': Thành viên gửi, chờ Admin hoặc trưởng chi duyệt.
-- Mọi người đã duyệt đọc tin đã duyệt; ghi qua save_family_news(),
-- approve_family_news(), delete_family_news().
create table if not exists public.family_news (
  id uuid primary key default gen_random_uuid(),
  loai text not null check (loai in ('hieu', 'sinh', 'cuoi', 'do_dat', 'khac')),
  tieu_de text not null default '',
  noi_dung text not null default '',
  member_id text not null default '',
  ngay date,
  thoi_gian text not null default '',
  dia_diem text not null default '',
  trang_thai text not null default 'da_duyet' check (trang_thai in ('da_duyet', 'cho_duyet')),
  dang_boi text not null default '',
  dang_boi_uid uuid,
  dang_boi_member text not null default '',
  dang_luc timestamptz not null default now(),
  sua_luc timestamptz not null default now(),
  duyet_boi text not null default '',
  duyet_luc timestamptz
);
create index if not exists family_news_dang_luc_idx on public.family_news (dang_luc desc);

-- 1.19 event_rsvp: các nhà báo số người về dự một sự kiện (giỗ Tổ, họp
-- họ…). user_id: tài khoản tự báo (mỗi tài khoản một dòng mỗi sự kiện);
-- null khi Admin hoặc trưởng chi ghi hộ nhà không dùng app. member_id: người
-- trên cây đại diện nhà đó (để biết chi). Ghi qua rsvp_family_event(),
-- save_event_rsvp(), delete_event_rsvp().
create table if not exists public.event_rsvp (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references public.family_events (id) on delete cascade,
  user_id uuid,
  ten text not null default '',
  member_id text not null default '',
  nguoi_lon integer not null default 0 check (nguoi_lon between 0 and 500),
  tre_em integer not null default 0 check (tre_em between 0 and 500),
  ghi_chu text not null default '',
  ghi_boi text not null default '',
  ghi_boi_uid uuid,
  luc timestamptz not null default now()
);
create unique index if not exists event_rsvp_user_idx on public.event_rsvp (event_id, user_id)
  where user_id is not null;
create index if not exists event_rsvp_event_idx on public.event_rsvp (event_id);

-- 1.20 event_tasks: phân công việc cho một sự kiện (ai lo cỗ, ai đọc văn
-- tế…). Admin, trưởng chi ghi qua save_event_task(), delete_event_task().
create table if not exists public.event_tasks (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references public.family_events (id) on delete cascade,
  thu_tu integer not null default 0,
  viec text not null default '',
  phu_trach text not null default '',
  ghi_chu text not null default '',
  xong boolean not null default false,
  sua_boi text not null default '',
  sua_luc timestamptz not null default now()
);
create index if not exists event_tasks_event_idx on public.event_tasks (event_id, thu_tu);

-- 1.21 clan_rules: Tộc ước (lệ họ thành văn: từng điều, ngày thông qua ở
-- buổi họp họ). Giống family_history: mỗi lần lưu thêm một dòng, dòng mới
-- nhất là bản đang dùng, giữ 30 bản. Không cấp quyền bảng: đọc, ghi qua
-- clan_rules(), clan_rules_versions(), save_clan_rules().
create table if not exists public.clan_rules (
  id bigint generated always as identity primary key,
  noi_dung text not null default '',
  thong_qua text not null default '',
  luu_boi text not null default '',
  luu_luc timestamptz not null default now()
);

-- 1.21b gift_lists: danh sách thắp hương, mừng, công đức của một dịp (khánh
-- thành nhà thờ họ…), chép theo sổ giấy để lưu niệm. KHÔNG dính tới sổ quỹ
-- (101_quy_ho.sql). dong: mảng các dòng theo đúng thứ tự sổ, mỗi dòng
-- {ten, dia_chi, so_tien, hien_vat, ghi_chu}. phien_ban tăng mỗi lần lưu, để
-- hai máy cùng sửa không đè mất của nhau. Không cấp quyền bảng: đọc, ghi qua
-- gift_lists(), save_gift_list(), delete_gift_list() (mục 5.19).
create table if not exists public.gift_lists (
  id uuid primary key default gen_random_uuid(),
  tieu_de text not null check (char_length(tieu_de) between 1 and 200),
  ngay date,
  ghi_chu text not null default '' check (char_length(ghi_chu) <= 2000),
  dong jsonb not null default '[]'::jsonb check (jsonb_typeof(dong) = 'array'),
  phien_ban integer not null default 1,
  luu_boi text not null default '',
  tao_luc timestamptz not null default now(),
  luu_luc timestamptz not null default now()
);

-- 1.22 memorial_incense: thắp hương tưởng niệm người đã khuất. Mỗi tài
-- khoản thắp cho một người tối đa một nén mỗi ngày (ngày giờ Việt Nam), kèm
-- lời tưởng nhớ ngắn (tối đa 200 ký tự, có thể trống). Không cấp quyền bảng:
-- đọc, ghi qua memorial_incense(), light_incense(), clear_incense_message().
create table if not exists public.memorial_incense (
  id uuid primary key default gen_random_uuid(),
  member_id text not null,
  ngay date not null,
  loi text not null default '' check (char_length(loi) <= 200),
  boi text not null default '',
  boi_uid uuid not null,
  boi_member text not null default '',
  luc timestamptz not null default now(),
  unique (member_id, boi_uid, ngay)
);
create index if not exists memorial_incense_member_idx on public.memorial_incense (member_id, luc desc);

-- 1.23 clan_questions, clan_answers: Phiếu soát gia phả. Admin đặt câu hỏi về
-- chỗ phả ghi mâu thuẫn hoặc thiếu; mọi tài khoản đã duyệt (kể cả tài khoản
-- dùng chung) đọc và góp ý. Góp ý KHÔNG tự sửa cây: Admin đọc, sửa trên cây
-- rồi chốt câu hỏi kèm kết luận. ma: mã để nhập lại tệp không bị trùng câu.
-- goi_y: các câu trả lời chọn nhanh. Đọc thẳng bảng, ghi qua hàm mục 5.18.
create table if not exists public.clan_questions (
  id uuid primary key default gen_random_uuid(),
  ma text not null unique,
  nhom text not null default '' check (char_length(nhom) <= 100),
  cau_hoi text not null check (char_length(cau_hoi) between 1 and 300),
  chi_tiet text not null default '' check (char_length(chi_tiet) <= 2000),
  dang_ghi text not null default '' check (char_length(dang_ghi) <= 500),
  goi_y text[] not null default '{}',
  member_ids text[] not null default '{}',
  thu_tu integer not null default 0,
  trang_thai text not null default 'dang_hoi' check (trang_thai in ('dang_hoi', 'da_chot')),
  ket_luan text not null default '' check (char_length(ket_luan) <= 1000),
  chot_boi text not null default '',
  chot_luc timestamptz,
  tao_luc timestamptz not null default now(),
  sua_luc timestamptz not null default now()
);
create table if not exists public.clan_answers (
  id uuid primary key default gen_random_uuid(),
  question_id uuid not null references public.clan_questions (id) on delete cascade,
  noi_dung text not null check (char_length(noi_dung) between 1 and 2000),
  nguon text not null default '' check (char_length(nguon) <= 300),
  ten text not null,
  boi_uid uuid not null,
  dung_chung boolean not null default false,
  luc timestamptz not null default now()
);
create index if not exists clan_answers_question_idx on public.clan_answers (question_id, luc);

-- ---------------------------------------------------------------------
-- 2. HÀM VAI TRÒ VÀ PHẠM VI CHI
-- ---------------------------------------------------------------------

-- Lệnh chạy không qua API (SQL Editor, cron nội bộ) hoặc bằng khóa
-- service_role: không có người dùng, không áp cổng phạm vi.
create or replace function public.is_system_context() returns boolean
language sql stable set search_path = public as $$
  select coalesce(auth.jwt(), '{}'::jsonb) = '{}'::jsonb
      or coalesce(auth.jwt() ->> 'role', '') = 'service_role'
$$;

-- Vai trò thật: 'admin' | 'truong_chi' | 'member' | '' (chưa duyệt/khóa).
-- Tài khoản tạo trước khi có bảng accounts (không có hàng accounts, vai
-- trò gán ở app_metadata.role) vẫn chạy để chuyển dần sang tài khoản mới.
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

-- Vai trò gộp cho policy: trưởng chi đi như 'member'; quyền thêm của
-- trưởng chi kiểm riêng bằng in_my_branch().
create or replace function public.current_role_name() returns text
language sql stable security definer set search_path = public as $$
  select case public.my_role()
           when 'admin' then 'admin'
           when 'truong_chi' then 'member'
           when 'member' then 'member'
           else '' end
$$;

-- Đang dùng tài khoản dùng chung (đang hoạt động)?
create or replace function public.is_shared_account() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce(
    (select a.dung_chung from public.accounts a
      where a.user_id = auth.uid() and a.status = 'hoat_dong'),
    false)
$$;

-- Tên ghi vào nhật ký, tin, sự kiện… theo tài khoản đang đăng nhập. Tài
-- khoản chưa có họ tên thì ghi theo vai trò — KHÔNG ghi email (trước đây
-- email lộ ra cho mọi người xem nhật ký, kể cả tài khoản dùng chung).
-- '' khi chưa có hàng accounts (tài khoản kiểu cũ).
create or replace function public.my_display_name() returns text
language sql stable security definer set search_path = public as $$
  select coalesce(
    (select coalesce(nullif(trim(a.ho_ten), ''),
                     case when a.role = 'admin' then 'Admin'
                          when a.role = 'truong_chi' then 'Trưởng chi'
                          else 'Thành viên' end)
       from public.accounts a where a.user_id = auth.uid()),
    '')
$$;

-- Người trên cây gắn với tài khoản đang đăng nhập ('' nếu chưa gắn, chưa
-- duyệt, hoặc là tài khoản dùng chung).
create or replace function public.my_member_id() returns text
language sql stable security definer set search_path = public as $$
  select coalesce(
    (select a.member_id from public.accounts a
      where a.user_id = auth.uid() and a.status = 'hoat_dong'
        and not a.dung_chung),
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

-- Mọi id trong (các) chi của trưởng chi đang đăng nhập. Dùng trong policy
-- dạng "cột in (select my_branch_ids())" để cả câu truy vấn chỉ tính phạm
-- vi chi một lần thay vì một lần cho mỗi dòng.
create or replace function public.my_branch_ids() returns setof text
language sql stable security definer set search_path = public as $$
  select b.id from public.branch_member_ids(public.my_branch_roots()) as b(id)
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

-- Được xem SĐT / địa chỉ của người này: Admin mọi người, trưởng chi
-- trong chi, Thành viên chỉ chính mình. Tài khoản dùng chung: không ai.
create or replace function public.can_see_contact(p_member_id text) returns boolean
language plpgsql stable security definer set search_path = public as $$
declare
  v_role text := public.my_role();
begin
  if v_role = 'admin' then
    return true;
  end if;
  if v_role = '' or coalesce(p_member_id, '') = '' or public.is_shared_account() then
    return false;
  end if;
  if p_member_id = public.my_member_id() then
    return true;
  end if;
  return v_role = 'truong_chi' and public.in_my_branch(p_member_id);
end;
$$;

-- ---------------------------------------------------------------------
-- 3. TRIGGER
-- ---------------------------------------------------------------------

-- 3.1 Tạo hàng accounts (chờ duyệt) khi có người đăng nhập lần đầu.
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

-- 3.2 Cổng phạm vi trên members (chạy trước trigger nhật ký). Mọi đường
-- ghi (save_members, confirm_member, set_child_mother, ghi thẳng bảng) đều
-- qua đây, nên quyền không phụ thuộc code trình duyệt.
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
  if public.is_shared_account() then
    raise exception 'Tai khoan dung chung chi gui de xuat';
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
  -- đều làm được với bất kỳ ai trên cây, nhưng CHỈ qua confirm_member() (hàm
  -- đó tự dựng chữ "ai xác nhận" và đặt cờ gia_pha.xac_nhan_rpc). Không có cờ
  -- thì không đi lối tắt này: trước đây trưởng chi gọi save_members cho người
  -- ngoài chi, gửi kèm số điện thoại / địa chỉ đoán thử, đoán đúng thì "chỉ
  -- đổi cột xác nhận" nên lọt qua (dò được dữ liệu cá nhân), và ghi được chữ
  -- "Admin xác nhận" giả.
  if tg_op = 'UPDATE'
     and coalesce(current_setting('gia_pha.xac_nhan_rpc', true), '') = '1'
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
      -- Mã mới mà đã có người trỏ tới (liên kết mồ côi sót lại) thì tạo ra
      -- là kéo cả nhánh đó vào chi mình: chỉ Admin được nối.
      if exists (select 1 from public.members m
                  where m.id_bo = new.id or m.id_me = new.id or m.id_chong = new.id
                     or m.id_bo_de = new.id) then
        raise exception 'Ma % dang duoc nguoi khac tro toi: chi Admin tao duoc', new.id;
      end if;
      -- Người mới do trưởng chi thêm luôn bắt đầu "chưa xác nhận" (không tự
      -- ghi được "Admin xác nhận").
      new.xac_nhan := 'chua';
      new.xac_nhan_boi := '';
      new.xac_nhan_luc := null;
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
    -- Cột xác nhận khi trưởng chi sửa trực tiếp: chỉ được giữ nguyên hoặc bỏ
    -- tích (sửa người đã xác nhận thì app tự bỏ tích); chữ "ai xác nhận" do
    -- máy chủ ghi. Xác nhận thì đi qua confirm_member().
    if new.xac_nhan is distinct from old.xac_nhan then
      if new.xac_nhan <> 'chua' then
        raise exception 'Truong chi chi xac nhan qua nut Thong tin dung: %', new.id;
      end if;
      new.xac_nhan_boi := 'Bỏ tích xanh – đã sửa sau xác nhận';
      new.xac_nhan_luc := now();
    else
      new.xac_nhan_boi := old.xac_nhan_boi;
      new.xac_nhan_luc := old.xac_nhan_luc;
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

-- 3.3 Không xóa người khi còn người khác trỏ tới (con theo id_bo/id_me,
-- vợ theo id_chong, con nuôi/thừa tự theo id_bo_de): xóa thì các liên kết đó thành mồ côi, cây đứt nhánh,
-- và mã bị bỏ trống có thể bị tạo lại để chiếm nhánh. Trigger AFTER chạy
-- sau khi cả câu lệnh xóa xong, nên xóa cả nhánh trong MỘT lệnh vẫn được.
-- Xóa người thì gỡ luôn liên kết tài khoản và gốc chi đang trỏ vào người đó.
-- và dọn ảnh, bài kể, mộ phần, lượt xác nhận của người đó; che SĐT / địa chỉ
-- trong nhật ký sửa và đề xuất sửa của người đó.
create or replace function public.members_delete_guard() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  v_dep text;
begin
  select m.id into v_dep from public.members m
   where m.id_bo = old.id or m.id_me = old.id or m.id_chong = old.id
      or m.id_bo_de = old.id
   limit 1;
  if v_dep is not null then
    raise exception 'Con nguoi tro toi %: % (chuyen hoac xoa ho truoc)', old.id, v_dep;
  end if;
  update public.accounts set member_id = '', updated_at = now()
   where member_id = old.id;
  update public.accounts
     set branch_roots = array_remove(branch_roots, old.id), updated_at = now()
   where old.id = any (branch_roots);
  -- App cấp lại mã còn trống cho người thêm sau (D<đời>_<số>, <chồng>_V<n>):
  -- ảnh, bài kể, mộ phần, lượt xác nhận của người đã xóa không để lại cho
  -- người mới mang cùng mã thừa hưởng; tin về người đó bỏ gắn người.
  -- Nhật ký sửa (member_changes) và sổ quỹ giữ nguyên.
  delete from public.member_media where member_id = old.id;
  delete from public.member_stories where member_id = old.id;
  delete from public.member_graves where member_id = old.id;
  delete from public.member_confirmations where member_id = old.id;
  update public.family_news set member_id = '' where member_id = old.id;
  update public.clan_questions set member_ids = array_remove(member_ids, old.id)
   where old.id = any (member_ids);
  -- SĐT / địa chỉ của người đã xóa còn nằm trong nhật ký sửa và trong các đề
  -- xuất sửa. Mã được cấp lại thì trưởng chi của người MỚI (và tài khoản gắn
  -- với người mới) đọc được chúng theo policy mch_read / pr_branch_read. Giữ
  -- dòng nhật ký (ai, lúc nào) nhưng che giá trị; đề xuất sửa bỏ hai ô đó.
  update public.member_changes
     set old_value = case when coalesce(old_value, '') = '' then old_value else '(đã ẩn khi xóa người)' end,
         new_value = case when coalesce(new_value, '') = '' then new_value else '(đã ẩn khi xóa người)' end
   where member_id = old.id and field in ('so_dien_thoai', 'dia_chi');
  -- Đề xuất sửa đang chờ của người đã xóa không còn ai để sửa: từ chối luôn,
  -- để không bị duyệt nhầm vào người mới mang cùng mã.
  update public.pending_requests
     set changes = changes - 'so_dien_thoai' - 'dia_chi',
         status = case when status = 'PENDING' then 'REJECTED' else status end
   where target_id = old.id
     and coalesce(changes #>> '{_action,new}', '') <> 'CREATE_MEMBER';
  return null;
end;
$$;

drop trigger if exists members_delete_guard on public.members;
create trigger members_delete_guard
  after delete on public.members
  for each row execute function public.members_delete_guard();

-- 3.4 Nhật ký sửa: mỗi ô đổi ghi một dòng member_changes (kể cả Admin).
-- security definer: chạy bằng quyền chủ hàm nên ghi được vào member_changes
-- dù người dùng không có quyền ghi bảng đó.
create or replace function public.log_member_change()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  ctx_changed_by text;
  ctx_source text;
  ctx_confirmed_by text;
  ctx_batch_id text;
  ctx_request_id text;
begin
  if tg_op = 'DELETE' then
    -- Xóa: ngữ cảnh lấy từ dòng cũ (app cập nhật 5 cột last_* ngay trước
    -- khi xóa để dòng cũ mang đúng ai/nguồn/xác nhận của lần xóa).
    insert into public.member_changes
      (member_id, field, old_value, new_value, changed_by, source, request_id, confirmed_by, batch_id)
    values (
      old.id, '*', old.ho_ten, null,
      coalesce(old.last_changed_by, ''),
      coalesce(nullif(old.last_change_source, ''), 'delete'),
      nullif(old.last_request_id, ''),
      coalesce(old.last_change_note, ''),
      nullif(old.last_batch_id, '')
    );
    return old;
  end if;

  ctx_changed_by := coalesce(new.last_changed_by, '');
  ctx_confirmed_by := coalesce(new.last_change_note, '');
  ctx_batch_id := nullif(new.last_batch_id, '');
  ctx_request_id := nullif(new.last_request_id, '');

  if tg_op = 'INSERT' then
    ctx_source := coalesce(nullif(new.last_change_source, ''), 'create');
    insert into public.member_changes
      (member_id, field, old_value, new_value, changed_by, source, request_id, confirmed_by, batch_id)
    values (
      new.id, '*', null, new.ho_ten,
      ctx_changed_by, ctx_source, ctx_request_id, ctx_confirmed_by, ctx_batch_id
    );
    return new;
  end if;

  -- UPDATE: so từng cột trong 27 cột dữ liệu (bỏ qua version, updated_at
  -- và 5 cột ngữ cảnh last_*). Mỗi cột đổi ghi 1 dòng old/new dạng text;
  -- chua_xac_minh ghi '1' khi true, '' khi false (nhất quán với CSV).
  ctx_source := coalesce(nullif(new.last_change_source, ''), 'admin_direct');

  if old.id is distinct from new.id then
    insert into public.member_changes (member_id, field, old_value, new_value, changed_by, source, request_id, confirmed_by, batch_id)
    values (new.id, 'id', old.id, new.id, ctx_changed_by, ctx_source, ctx_request_id, ctx_confirmed_by, ctx_batch_id);
  end if;
  if old.ho_ten is distinct from new.ho_ten then
    insert into public.member_changes (member_id, field, old_value, new_value, changed_by, source, request_id, confirmed_by, batch_id)
    values (new.id, 'ho_ten', old.ho_ten, new.ho_ten, ctx_changed_by, ctx_source, ctx_request_id, ctx_confirmed_by, ctx_batch_id);
  end if;
  if old.vai_tro is distinct from new.vai_tro then
    insert into public.member_changes (member_id, field, old_value, new_value, changed_by, source, request_id, confirmed_by, batch_id)
    values (new.id, 'vai_tro', old.vai_tro, new.vai_tro, ctx_changed_by, ctx_source, ctx_request_id, ctx_confirmed_by, ctx_batch_id);
  end if;
  if old.gioi_tinh is distinct from new.gioi_tinh then
    insert into public.member_changes (member_id, field, old_value, new_value, changed_by, source, request_id, confirmed_by, batch_id)
    values (new.id, 'gioi_tinh', old.gioi_tinh, new.gioi_tinh, ctx_changed_by, ctx_source, ctx_request_id, ctx_confirmed_by, ctx_batch_id);
  end if;
  if old.doi is distinct from new.doi then
    insert into public.member_changes (member_id, field, old_value, new_value, changed_by, source, request_id, confirmed_by, batch_id)
    values (new.id, 'doi', old.doi::text, new.doi::text, ctx_changed_by, ctx_source, ctx_request_id, ctx_confirmed_by, ctx_batch_id);
  end if;
  if old.id_bo is distinct from new.id_bo then
    insert into public.member_changes (member_id, field, old_value, new_value, changed_by, source, request_id, confirmed_by, batch_id)
    values (new.id, 'id_bo', old.id_bo, new.id_bo, ctx_changed_by, ctx_source, ctx_request_id, ctx_confirmed_by, ctx_batch_id);
  end if;
  if old.id_chong is distinct from new.id_chong then
    insert into public.member_changes (member_id, field, old_value, new_value, changed_by, source, request_id, confirmed_by, batch_id)
    values (new.id, 'id_chong', old.id_chong, new.id_chong, ctx_changed_by, ctx_source, ctx_request_id, ctx_confirmed_by, ctx_batch_id);
  end if;
  if old.thu_tu is distinct from new.thu_tu then
    insert into public.member_changes (member_id, field, old_value, new_value, changed_by, source, request_id, confirmed_by, batch_id)
    values (new.id, 'thu_tu', old.thu_tu::text, new.thu_tu::text, ctx_changed_by, ctx_source, ctx_request_id, ctx_confirmed_by, ctx_batch_id);
  end if;
  if old.trang_thai is distinct from new.trang_thai then
    insert into public.member_changes (member_id, field, old_value, new_value, changed_by, source, request_id, confirmed_by, batch_id)
    values (new.id, 'trang_thai', old.trang_thai, new.trang_thai, ctx_changed_by, ctx_source, ctx_request_id, ctx_confirmed_by, ctx_batch_id);
  end if;
  if old.nam_sinh is distinct from new.nam_sinh then
    insert into public.member_changes (member_id, field, old_value, new_value, changed_by, source, request_id, confirmed_by, batch_id)
    values (new.id, 'nam_sinh', old.nam_sinh, new.nam_sinh, ctx_changed_by, ctx_source, ctx_request_id, ctx_confirmed_by, ctx_batch_id);
  end if;
  if old.ngay_mat is distinct from new.ngay_mat then
    insert into public.member_changes (member_id, field, old_value, new_value, changed_by, source, request_id, confirmed_by, batch_id)
    values (new.id, 'ngay_mat', old.ngay_mat, new.ngay_mat, ctx_changed_by, ctx_source, ctx_request_id, ctx_confirmed_by, ctx_batch_id);
  end if;
  if old.ngay_gio_am is distinct from new.ngay_gio_am then
    insert into public.member_changes (member_id, field, old_value, new_value, changed_by, source, request_id, confirmed_by, batch_id)
    values (new.id, 'ngay_gio_am', old.ngay_gio_am, new.ngay_gio_am, ctx_changed_by, ctx_source, ctx_request_id, ctx_confirmed_by, ctx_batch_id);
  end if;
  if old.thong_tin_chong is distinct from new.thong_tin_chong then
    insert into public.member_changes (member_id, field, old_value, new_value, changed_by, source, request_id, confirmed_by, batch_id)
    values (new.id, 'thong_tin_chong', old.thong_tin_chong, new.thong_tin_chong, ctx_changed_by, ctx_source, ctx_request_id, ctx_confirmed_by, ctx_batch_id);
  end if;
  if old.nghe_nghiep is distinct from new.nghe_nghiep then
    insert into public.member_changes (member_id, field, old_value, new_value, changed_by, source, request_id, confirmed_by, batch_id)
    values (new.id, 'nghe_nghiep', old.nghe_nghiep, new.nghe_nghiep, ctx_changed_by, ctx_source, ctx_request_id, ctx_confirmed_by, ctx_batch_id);
  end if;
  if old.noi_cong_tac is distinct from new.noi_cong_tac then
    insert into public.member_changes (member_id, field, old_value, new_value, changed_by, source, request_id, confirmed_by, batch_id)
    values (new.id, 'noi_cong_tac', old.noi_cong_tac, new.noi_cong_tac, ctx_changed_by, ctx_source, ctx_request_id, ctx_confirmed_by, ctx_batch_id);
  end if;
  if old.hoc_vi is distinct from new.hoc_vi then
    insert into public.member_changes (member_id, field, old_value, new_value, changed_by, source, request_id, confirmed_by, batch_id)
    values (new.id, 'hoc_vi', old.hoc_vi, new.hoc_vi, ctx_changed_by, ctx_source, ctx_request_id, ctx_confirmed_by, ctx_batch_id);
  end if;
  if old.hoc_ham is distinct from new.hoc_ham then
    insert into public.member_changes (member_id, field, old_value, new_value, changed_by, source, request_id, confirmed_by, batch_id)
    values (new.id, 'hoc_ham', old.hoc_ham, new.hoc_ham, ctx_changed_by, ctx_source, ctx_request_id, ctx_confirmed_by, ctx_batch_id);
  end if;
  if old.giai_thuong is distinct from new.giai_thuong then
    insert into public.member_changes (member_id, field, old_value, new_value, changed_by, source, request_id, confirmed_by, batch_id)
    values (new.id, 'giai_thuong', old.giai_thuong, new.giai_thuong, ctx_changed_by, ctx_source, ctx_request_id, ctx_confirmed_by, ctx_batch_id);
  end if;
  if old.so_dien_thoai is distinct from new.so_dien_thoai then
    insert into public.member_changes (member_id, field, old_value, new_value, changed_by, source, request_id, confirmed_by, batch_id)
    values (new.id, 'so_dien_thoai', old.so_dien_thoai, new.so_dien_thoai, ctx_changed_by, ctx_source, ctx_request_id, ctx_confirmed_by, ctx_batch_id);
  end if;
  if old.dia_chi is distinct from new.dia_chi then
    insert into public.member_changes (member_id, field, old_value, new_value, changed_by, source, request_id, confirmed_by, batch_id)
    values (new.id, 'dia_chi', old.dia_chi, new.dia_chi, ctx_changed_by, ctx_source, ctx_request_id, ctx_confirmed_by, ctx_batch_id);
  end if;
  if old.ghi_chu is distinct from new.ghi_chu then
    insert into public.member_changes (member_id, field, old_value, new_value, changed_by, source, request_id, confirmed_by, batch_id)
    values (new.id, 'ghi_chu', old.ghi_chu, new.ghi_chu, ctx_changed_by, ctx_source, ctx_request_id, ctx_confirmed_by, ctx_batch_id);
  end if;
  if old.chua_xac_minh is distinct from new.chua_xac_minh then
    insert into public.member_changes (member_id, field, old_value, new_value, changed_by, source, request_id, confirmed_by, batch_id)
    values (new.id, 'chua_xac_minh',
      case when old.chua_xac_minh then '1' else '' end,
      case when new.chua_xac_minh then '1' else '' end,
      ctx_changed_by, ctx_source, ctx_request_id, ctx_confirmed_by, ctx_batch_id);
  end if;
  if old.id_me is distinct from new.id_me then
    insert into public.member_changes (member_id, field, old_value, new_value, changed_by, source, request_id, confirmed_by, batch_id)
    values (new.id, 'id_me', old.id_me, new.id_me, ctx_changed_by, ctx_source, ctx_request_id, ctx_confirmed_by, ctx_batch_id);
  end if;
  if old.ten_khac is distinct from new.ten_khac then
    insert into public.member_changes (member_id, field, old_value, new_value, changed_by, source, request_id, confirmed_by, batch_id)
    values (new.id, 'ten_khac', old.ten_khac, new.ten_khac, ctx_changed_by, ctx_source, ctx_request_id, ctx_confirmed_by, ctx_batch_id);
  end if;
  if old.loai_con is distinct from new.loai_con then
    insert into public.member_changes (member_id, field, old_value, new_value, changed_by, source, request_id, confirmed_by, batch_id)
    values (new.id, 'loai_con', old.loai_con, new.loai_con, ctx_changed_by, ctx_source, ctx_request_id, ctx_confirmed_by, ctx_batch_id);
  end if;
  if old.id_bo_de is distinct from new.id_bo_de then
    insert into public.member_changes (member_id, field, old_value, new_value, changed_by, source, request_id, confirmed_by, batch_id)
    values (new.id, 'id_bo_de', old.id_bo_de, new.id_bo_de, ctx_changed_by, ctx_source, ctx_request_id, ctx_confirmed_by, ctx_batch_id);
  end if;
  if old.loai_vo is distinct from new.loai_vo then
    insert into public.member_changes (member_id, field, old_value, new_value, changed_by, source, request_id, confirmed_by, batch_id)
    values (new.id, 'loai_vo', old.loai_vo, new.loai_vo, ctx_changed_by, ctx_source, ctx_request_id, ctx_confirmed_by, ctx_batch_id);
  end if;

  -- Mục 4: theo dõi thêm 3 cột xác nhận cả họ.
  if old.xac_nhan is distinct from new.xac_nhan then
    insert into public.member_changes (member_id, field, old_value, new_value, changed_by, source, request_id, confirmed_by, batch_id)
    values (new.id, 'xac_nhan', old.xac_nhan, new.xac_nhan, ctx_changed_by, ctx_source, ctx_request_id, ctx_confirmed_by, ctx_batch_id);
  end if;
  if old.xac_nhan_boi is distinct from new.xac_nhan_boi then
    insert into public.member_changes (member_id, field, old_value, new_value, changed_by, source, request_id, confirmed_by, batch_id)
    values (new.id, 'xac_nhan_boi', old.xac_nhan_boi, new.xac_nhan_boi, ctx_changed_by, ctx_source, ctx_request_id, ctx_confirmed_by, ctx_batch_id);
  end if;
  if old.xac_nhan_luc is distinct from new.xac_nhan_luc then
    insert into public.member_changes (member_id, field, old_value, new_value, changed_by, source, request_id, confirmed_by, batch_id)
    values (new.id, 'xac_nhan_luc', old.xac_nhan_luc::text, new.xac_nhan_luc::text, ctx_changed_by, ctx_source, ctx_request_id, ctx_confirmed_by, ctx_batch_id);
  end if;

  -- Mục 4 xuất bản cuối: Admin ghi lý do cho người chưa xác nhận bằng
  -- cách cập nhật riêng 5 cột ngữ cảnh (source='xac_nhan', ghi chú bắt
  -- đầu '[Xuất bản cuối]', batch mới). Không cột dữ liệu nào đổi nên
  -- ghi 1 dòng nhật ký field='xac_nhan' (old = new = trạng thái hiện
  -- tại) để lý do nằm trong member_changes kèm người xuất/thời gian.
  if ctx_source = 'xac_nhan'
     and ctx_confirmed_by like '[Xuất bản cuối]%'
     and old.last_batch_id is distinct from new.last_batch_id then
    insert into public.member_changes (member_id, field, old_value, new_value, changed_by, source, request_id, confirmed_by, batch_id)
    values (new.id, 'xac_nhan', old.xac_nhan, new.xac_nhan, ctx_changed_by, ctx_source, ctx_request_id, ctx_confirmed_by, ctx_batch_id);
  end if;

  return new;
end;
$$;

drop trigger if exists members_log_change on public.members;
create trigger members_log_change
  after insert or update or delete on public.members
  for each row execute function public.log_member_change();

-- 3.5 pending_requests: người gửi lấy theo tài khoản; trưởng chi chỉ đổi
-- trạng thái; tài khoản dùng chung phải khai họ tên từng lần gửi.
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
    -- Đề xuất chỉ nhắm đúng người ở target_id: mã trong changes khác
    -- target_id thì khi duyệt sẽ ghi đè một người khác (CROSS-01).
    if jsonb_typeof(coalesce(new.changes, '{}'::jsonb)) <> 'object' then
      raise exception 'De xuat khong hop le';
    end if;
    if new.changes ? 'id'
       and coalesce(new.changes #>> '{id,new}', '') <> coalesce(new.target_id, '') then
      raise exception 'Ma trong de xuat khong khop nguoi duoc de xuat';
    end if;
    if new.changes ? '_action'
       and coalesce(new.changes #>> '{_action,new}', '') <> 'CREATE_MEMBER' then
      raise exception 'Loai de xuat khong hop le';
    end if;
    if public.is_shared_account() then
      -- Nhiều người chung một tài khoản: giữ tên tự khai, đánh dấu nguồn.
      v_name := regexp_replace(trim(coalesce(new."by", '')), '\s+', ' ', 'g');
      if v_name = '' then
        raise exception 'Thieu ho ten nguoi gui';
      end if;
      new."by" := left(v_name, 80) || ' (tài khoản dùng chung)';
    else
      v_name := public.my_display_name();
      if v_name <> '' then
        new."by" := v_name;
      end if;
    end if;
    -- Họ tên / ghi chú người gửi được chép vào last_change_note khi duyệt:
    -- không để chúng mang lệnh "[Bỏ qua R…" vốn chỉ dành cho Admin.
    new.note := replace(coalesce(new.note, ''), '[Bỏ qua', '(Bỏ qua');
    new."by" := replace(coalesce(new."by", ''), '[Bỏ qua', '(Bỏ qua');
    -- Thứ tự đề xuất (approve_request xử lý đề xuất sửa cùng một người theo
    -- ts) lấy theo giờ máy chủ: trước đây máy gửi tự đặt ts âm là chặn được
    -- mọi đề xuất khác của người đó.
    -- Gửi liền nhau trong cùng một mili giây vẫn giữ đúng thứ tự gửi.
    new.ts := greatest(
      floor(extract(epoch from clock_timestamp()) * 1000)::bigint,
      coalesce((select max(p.ts) + 1 from public.pending_requests p
                 where p.target_id = new.target_id and p.status = 'PENDING'), 0));
    new.created_at := now();
    if v_role <> 'admin' then
      -- Mỗi tài khoản tối đa 300 đề xuất đang chờ (mật khẩu lỡ lộ thì hàng
      -- chờ cũng không bị nhồi vô hạn). Khóa theo tài khoản để nhiều lệnh
      -- gửi cùng lúc không vượt được giới hạn.
      perform pg_advisory_xact_lock(hashtext('pending_requests:' || coalesce(auth.uid()::text, '')));
      if (select count(*) from public.pending_requests p
           where p.requested_by = auth.uid() and p.status = 'PENDING') >= 300 then
        raise exception 'Hang cho de xuat da day';
      end if;
      new.status := 'PENDING';
      new.decided_by := null;
      new.decided_at := null;
      -- Mọi cột chữ đều có giới hạn. Trước 1/2027 các cột type, target_id,
      -- req_id không giới hạn: một tài khoản (kể cả tài khoản dùng chung)
      -- nhồi được 300 dòng, mỗi dòng vài MB, vào bảng mà mọi máy tải về.
      if length(coalesce(new.note, '')) > 2000 or length(new.changes::text) > 20000
         or length(coalesce(new."by", '')) > 200
         or length(coalesce(new.type, '')) > 60
         or length(coalesce(new.target_id, '')) > 200
         or length(coalesce(new.req_id, '')) > 200 then
        raise exception 'De xuat qua dai';
      end if;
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

-- 3.6 Lượt xác nhận "Đúng/Sai": máy chủ đặt người ghi và giờ ghi, giới hạn
-- độ dài, chỉ nhận người có trên cây, mỗi tài khoản tối đa 200 lượt / ngày
-- (trước đây ghi được tên, ghi chú dài tùy ý, người không có, giờ tùy ý).
create or replace function public.member_confirmations_guard() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if public.is_system_context() then
    return new;
  end if;
  new.created_by := auth.uid();
  new.created_at := now();
  new.by_name := regexp_replace(trim(coalesce(new.by_name, '')), '\s+', ' ', 'g');
  new.relation := trim(coalesce(new.relation, ''));
  new.note := trim(coalesce(new.note, ''));
  if new.by_name = '' then
    raise exception 'Thieu ten nguoi xac nhan';
  end if;
  if char_length(new.by_name) > 120 or char_length(new.relation) > 120
     or char_length(new.note) > 1000 then
    raise exception 'Luot xac nhan qua dai';
  end if;
  if not exists (select 1 from public.members m where m.id = new.member_id) then
    raise exception 'Khong co nguoi nay tren cay';
  end if;
  if public.my_role() <> 'admin' then
    perform pg_advisory_xact_lock(hashtext('member_confirmations:' || coalesce(auth.uid()::text, '')));
    if (select count(*) from public.member_confirmations c
         where c.created_by = auth.uid()
           and c.created_at > now() - interval '1 day') >= 200 then
      raise exception 'Da ghi qua nhieu luot xac nhan trong ngay';
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists member_confirmations_guard on public.member_confirmations;
create trigger member_confirmations_guard
  before insert on public.member_confirmations
  for each row execute function public.member_confirmations_guard();

-- ---------------------------------------------------------------------
-- 4. RPC TÀI KHOẢN (app không ghi thẳng bảng accounts)
-- ---------------------------------------------------------------------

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
  if exists (select 1 from public.accounts
              where user_id = auth.uid() and dung_chung) then
    raise exception 'Tai khoan dung chung khong sua thong tin tai khoan';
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

-- Trưởng chi tự bật / tắt nhận email nhắc giỗ của chi mình (Cron
-- /api/remind-gio gửi). Chỉ trưởng chi đang hoạt động, có email thật (tài
-- khoản đăng nhập bằng tên mang email kỹ thuật, không nhận được thư) và đã
-- được giao ít nhất một gốc chi mới bật được.
create or replace function public.set_my_gio_reminder(p_on boolean)
returns boolean
language plpgsql security definer set search_path = public as $$
declare
  a public.accounts;
  v_on boolean := coalesce(p_on, false);
begin
  if auth.uid() is null then
    raise exception 'Chua dang nhap';
  end if;
  select * into a from public.accounts where user_id = auth.uid();
  if not found or a.role <> 'truong_chi' or a.status <> 'hoat_dong' then
    raise exception 'Chi truong chi dang hoat dong moi nhan email nhac gio';
  end if;
  if a.ten_dang_nhap <> '' then
    raise exception 'Tai khoan dang nhap bang ten khong co email nhan thu';
  end if;
  if btrim(coalesce(a.email, '')) = '' then
    raise exception 'Tai khoan chua co email nhan thu';
  end if;
  if v_on and coalesce(array_length(a.branch_roots, 1), 0) = 0 then
    raise exception 'Truong chi chua duoc giao chi nao';
  end if;
  update public.accounts
     set nhan_nhac_gio = v_on, updated_at = now()
   where user_id = auth.uid();
  return v_on;
end;
$$;

-- Duyệt người xin vào và gắn với một người trên cây.
-- Admin: gắn bất kỳ ai (p_member_id trống = chưa gắn).
-- Trưởng chi: chỉ tài khoản Thành viên ĐANG CHỜ DUYỆT hoặc đã gắn với
-- người trong chi mình, và chỉ gắn vào người trong chi mình.
-- Chủ email đã xác nhận email của tài khoản này chưa (đăng nhập bằng mã email,
-- bấm link, hoặc Google). Người lạ gọi thẳng địa chỉ đăng ký của Supabase với
-- email của NGƯỜI KHÁC và mật khẩu của mình thì cũng sinh ra một tài khoản chờ
-- duyệt mang đúng email đó, nhưng chưa xác nhận: tài khoản như vậy không được
-- duyệt, không được cấp quyền. Đọc qua to_jsonb vì bảng auth.users do Supabase
-- quản lý; thiếu cột (bản thử cục bộ) thì coi như đã xác nhận.
create or replace function public.auth_email_confirmed(p_user_id uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce(
    (select not (to_jsonb(u) ? 'email_confirmed_at')
            or (to_jsonb(u) ->> 'email_confirmed_at') is not null
       from auth.users u where u.id = p_user_id), false)
$$;

-- Lúc duyệt một tài khoản TỰ ĐĂNG KÝ (không phải tài khoản tên đăng nhập do
-- Admin cấp): bỏ mật khẩu và các phiên đăng nhập bằng mật khẩu của nó. App chỉ
-- cho tự đăng ký bằng mã email hoặc Google, nên mật khẩu trên tài khoản như
-- vậy, nếu có, là của người đã đăng ký trước bằng email của người khác; chủ
-- email xác nhận xong thì mật khẩu ấy vẫn đăng nhập được. Phiên của chính chủ
-- (mã email, Google) giữ nguyên. Token đang cầm còn hạn tối đa 1 giờ.
-- Đụng tới bảng của Supabase Auth nên lỗi ở đây KHÔNG chặn việc duyệt: chỉ
-- ghi cảnh báo vào log database.
create or replace function public.drop_self_signup_password(p_user_id uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  begin
    update auth.users set encrypted_password = null
     where id = p_user_id and coalesce(encrypted_password, '') <> '';
  exception when others then
    raise warning 'Khong bo duoc mat khau cu cua tai khoan %: %', p_user_id, sqlerrm;
  end;
  begin
    delete from auth.sessions s
     where s.user_id = p_user_id
       and exists (select 1 from auth.mfa_amr_claims c
                    where c.session_id = s.id
                      and c.authentication_method in ('password', 'email/signup'));
  exception when others then
    raise warning 'Khong xoa duoc phien dang nhap bang mat khau cua tai khoan %: %', p_user_id, sqlerrm;
  end;
end;
$$;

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
  if a.dung_chung then
    raise exception 'Tai khoan dung chung khong gan voi nguoi tren cay';
  end if;
  if a.status = 'khoa' and v_role <> 'admin' then
    raise exception 'Tai khoan da bi khoa, chi Admin mo lai';
  end if;
  -- Tên này hiện trong nhật ký sửa; thiếu thì nhật ký lộ email.
  if trim(a.ho_ten) = '' then
    raise exception 'Tai khoan chua co ho ten: nguoi xin vao can dien loi gioi thieu';
  end if;
  -- Chưa ai chứng minh mình cầm email này (xem auth_email_confirmed).
  if a.status = 'cho_duyet' and not public.auth_email_confirmed(p_user_id) then
    raise exception 'Email cua tai khoan nay chua duoc xac nhan: chu email can dang nhap bang ma email hoac Google truoc';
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
    -- Tài khoản Admin đã duyệt nhưng chưa gắn ai không thuộc chi nào:
    -- trưởng chi không tự gắn về chi mình (rồi khóa được).
    if a.status <> 'cho_duyet' and a.member_id = '' then
      raise exception 'Tai khoan da duoc Admin duyet, chi Admin gan nguoi';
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
  if a.status = 'cho_duyet' and a.ten_dang_nhap = '' then
    perform public.drop_self_signup_password(p_user_id);
  end if;
end;
$$;

-- Admin điền hộ họ tên cho người xin vào chưa tự điền, rồi duyệt luôn. Chỉ
-- Admin, chỉ tài khoản đang chờ duyệt và còn trống họ tên: tên người đó đã
-- tự điền thì không ghi đè. Duyệt lỗi thì họ tên cũng không lưu.
create or replace function public.approve_account_with_name(
  p_user_id uuid, p_ho_ten text, p_member_id text)
returns void
language plpgsql security definer set search_path = public as $$
declare
  a public.accounts;
  v_ten text := trim(coalesce(p_ho_ten, ''));
begin
  if public.my_role() is distinct from 'admin' then
    raise exception 'Chi Admin dien ho ten ho nguoi xin vao';
  end if;
  if v_ten = '' then
    raise exception 'Thieu ho ten';
  end if;
  if length(v_ten) > 120 then
    raise exception 'Thong tin qua dai';
  end if;
  select * into a from public.accounts where user_id = p_user_id for update;
  if not found then
    raise exception 'Khong tim thay tai khoan';
  end if;
  if a.status <> 'cho_duyet' or trim(a.ho_ten) <> '' then
    raise exception 'Tai khoan da co ho ten hoac da duoc xu ly';
  end if;
  update public.accounts set ho_ten = v_ten where user_id = p_user_id;
  perform public.approve_account(p_user_id, p_member_id);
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
  if a.dung_chung and p_role <> 'member' then
    raise exception 'Tai khoan dung chung chi co vai tro Thanh vien';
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

-- Khóa / mở khóa. Admin: mọi tài khoản. Trưởng chi: chỉ KHÓA tài khoản
-- Thành viên đang hoạt động đã gắn với người trong chi mình; mở khóa là
-- việc của Admin (khớp với approve_account).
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
    if p_status <> 'khoa' then
      raise exception 'Chi Admin mo khoa tai khoan';
    end if;
    if a.role <> 'member' or a.status <> 'hoat_dong' or a.dung_chung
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
  -- Đưa thẳng tài khoản đang chờ sang hoạt động cũng là duyệt: cùng điều
  -- kiện với approve_account (xem auth_email_confirmed).
  if a.status = 'cho_duyet' and p_status = 'hoat_dong'
     and not public.auth_email_confirmed(p_user_id) then
    raise exception 'Email cua tai khoan nay chua duoc xac nhan: chu email can dang nhap bang ma email hoac Google truoc';
  end if;
  update public.accounts
     set status = p_status, updated_at = now()
   where user_id = p_user_id;
  if a.status = 'cho_duyet' and p_status = 'hoat_dong'
     and a.ten_dang_nhap = '' and not a.dung_chung then
    perform public.drop_self_signup_password(p_user_id);
  end if;
end;
$$;

-- Admin bật / tắt "tài khoản dùng chung" cho một tài khoản đăng nhập bằng
-- mật khẩu (app tạo qua /api/shared-account, hoặc Admin tự tạo trong
-- Supabase → Authentication → Users). Gọi được từ app (Admin) và từ khóa
-- service (hàm /api/shared-account, sau khi đã kiểm người gọi là Admin).
-- Bật: vai trò Thành viên, không gắn với ai trên cây, hoạt động ngay.
-- Tắt: bỏ cờ dùng chung và KHÓA tài khoản (không biến thành Thành viên
-- thường một cách âm thầm).
create or replace function public.set_account_shared(p_user_id uuid, p_shared boolean)
returns void
language plpgsql security definer set search_path = public as $$
declare
  a public.accounts;
begin
  if not public.is_system_context() and public.my_role() <> 'admin' then
    raise exception 'Chi Admin dat tai khoan dung chung';
  end if;
  select * into a from public.accounts where user_id = p_user_id for update;
  if not found then
    raise exception 'Khong tim thay tai khoan';
  end if;
  if coalesce(p_shared, false) then
    if p_user_id = auth.uid() then
      raise exception 'Khong dat chinh tai khoan cua minh lam tai khoan dung chung';
    end if;
    if a.role = 'admin' and a.status = 'hoat_dong' then
      raise exception 'Khong dat tai khoan Admin lam tai khoan dung chung';
    end if;
    if exists (select 1 from public.accounts
                where dung_chung and user_id <> p_user_id) then
      raise exception 'Da co tai khoan dung chung khac: tat tai khoan do truoc';
    end if;
    update public.accounts
       set dung_chung = true,
           role = 'member',
           branch_roots = '{}',
           member_id = '',
           ho_ten = 'Tài khoản dùng chung',
           status = 'hoat_dong',
           approved_by = auth.uid(),
           approved_at = now(),
           updated_at = now()
     where user_id = p_user_id;
  else
    -- Tắt = khóa tài khoản dùng chung đó. Tài khoản thường thì không đụng
    -- (trước đây gọi nhầm là khóa luôn cả tài khoản Admin / thành viên).
    if not a.dung_chung then
      raise exception 'Tai khoan nay khong phai tai khoan dung chung';
    end if;
    update public.accounts
       set dung_chung = false, status = 'khoa', updated_at = now()
     where user_id = p_user_id;
  end if;
end;
$$;

-- Email đăng nhập của tài khoản dùng chung đang bật ('' nếu chưa có).
-- Người CHƯA đăng nhập gọi được: màn đăng nhập chỉ hỏi mật khẩu, app tự
-- điền email này. Chỉ lộ đúng một địa chỉ email kỹ thuật, không lộ gì khác.
create or replace function public.shared_login_email() returns text
language sql stable security definer set search_path = public as $$
  select coalesce(
    (select a.email from public.accounts a
      where a.dung_chung and a.status = 'hoat_dong' limit 1),
    '')
$$;

-- Tên đăng nhập hợp lệ: 3 đến 30 ký tự gồm chữ thường không dấu, số, dấu
-- chấm, gạch dưới, gạch ngang; bắt đầu bằng chữ hoặc số. Giống
-- LOGIN_NAME_RE trong src/lib/account.ts và api/provision-account.ts.
create or replace function public.valid_login_name(p_name text) returns boolean
language sql immutable set search_path = public as $$
  select coalesce(p_name, '') ~ '^[a-z0-9][a-z0-9._-]{2,29}$'
$$;

-- Admin cấp sẵn tài khoản: tài khoản vừa tạo (hoặc người đang chờ duyệt có
-- đúng email đó) được duyệt ngay, kèm họ tên, người trên cây, vai trò, và
-- tên đăng nhập nếu đăng nhập bằng tên. CHỈ khóa service gọi được: hàm
-- /api/provision-account kiểm người gọi là Admin, tạo người dùng đăng nhập,
-- rồi gọi hàm này với p_by là Admin đó.
create or replace function public.provision_account(
  p_by uuid, p_user_id uuid, p_ho_ten text, p_member_id text,
  p_role text, p_branch_roots text[], p_ten_dang_nhap text)
returns void
language plpgsql security definer set search_path = public as $$
declare
  a public.accounts;
  v_ten text := lower(trim(coalesce(p_ten_dang_nhap, '')));
  v_member text := trim(coalesce(p_member_id, ''));
  v_roots text[] := coalesce(p_branch_roots, '{}'::text[]);
  v_missing text;
begin
  if not public.is_system_context() then
    raise exception 'Chi may chu cap tai khoan';
  end if;
  -- Admin kiểu cũ (chưa có hàng accounts) vẫn cấp được, như các RPC khác.
  if exists (select 1 from public.accounts
              where user_id = p_by and not (role = 'admin' and status = 'hoat_dong')) then
    raise exception 'Khong co quyen';
  end if;
  select * into a from public.accounts where user_id = p_user_id for update;
  if not found then
    raise exception 'Khong tim thay tai khoan';
  end if;
  if a.dung_chung then
    raise exception 'Tai khoan dung chung khong gan voi nguoi tren cay';
  end if;
  if a.status <> 'cho_duyet' then
    raise exception 'Tai khoan da duoc duyet truoc do';
  end if;
  -- Hàng chờ duyệt do người tự đăng ký để lại mà email chưa xác nhận: không
  -- cấp quyền cho nó (api/provision-account.ts xóa hàng đó rồi tạo mới).
  if not public.auth_email_confirmed(p_user_id) then
    raise exception 'Email cua tai khoan nay chua duoc xac nhan';
  end if;
  if coalesce(trim(p_ho_ten), '') = '' then
    raise exception 'Thieu ho ten';
  end if;
  if length(trim(p_ho_ten)) > 120 then
    raise exception 'Thong tin qua dai';
  end if;
  if coalesce(p_role, '') not in ('member', 'truong_chi', 'admin') then
    raise exception 'Vai tro khong hop le: %', p_role;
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
  if v_member <> '' then
    if not exists (select 1 from public.members where id = v_member) then
      raise exception 'Khong co nguoi % tren cay', v_member;
    end if;
    if exists (select 1 from public.accounts
                where member_id = v_member and user_id <> p_user_id) then
      raise exception 'Nguoi % da gan voi tai khoan khac', v_member;
    end if;
  end if;
  if v_ten <> '' then
    if not public.valid_login_name(v_ten) then
      raise exception 'Ten dang nhap khong hop le';
    end if;
    if exists (select 1 from public.accounts
                where ten_dang_nhap = v_ten and user_id <> p_user_id) then
      raise exception 'Ten dang nhap da dung: %', v_ten;
    end if;
  end if;
  update public.accounts
     set ho_ten = trim(p_ho_ten),
         member_id = v_member,
         role = p_role,
         branch_roots = v_roots,
         ten_dang_nhap = v_ten,
         status = 'hoat_dong',
         approved_by = p_by,
         approved_at = now(),
         updated_at = now()
   where user_id = p_user_id;
  -- Cấp theo email: tài khoản đăng nhập bằng mã email / Google, không có mật
  -- khẩu. Hàng này có thể do người khác đăng ký trước: bỏ mật khẩu cũ nếu có.
  -- Tài khoản tên đăng nhập thì mật khẩu là của Admin vừa đặt: giữ.
  if v_ten = '' then
    perform public.drop_self_signup_password(p_user_id);
  end if;
end;
$$;

-- Email kỹ thuật của tài khoản đăng nhập bằng tên. Màn đăng nhập gọi trước
-- khi đăng nhập nên người CHƯA đăng nhập gọi được. Tên chưa có vẫn trả về
-- một email cùng dạng (tk.<tên>@<tên miền>): không dò được tên nào đang
-- có, đăng nhập bằng tên đó chỉ báo sai tên hoặc mật khẩu.
create or replace function public.login_name_email(p_name text) returns text
language sql stable security definer set search_path = public as $$
  with t as (select lower(trim(coalesce(p_name, ''))) as ten)
  select case
    when not public.valid_login_name(t.ten) then ''
    else coalesce(
      (select a.email from public.accounts a
        where a.ten_dang_nhap = t.ten and not a.dung_chung limit 1),
      'tk.' || t.ten || '@' || coalesce(
        (select split_part(a.email, '@', 2) from public.accounts a
          where a.ten_dang_nhap <> '' order by a.created_at desc limit 1),
        'khong-co-tai-khoan.invalid'))
  end
  from t
$$;

-- Màn đăng nhập có hiện ô "Tên đăng nhập" không: chỉ khi đã có ít nhất
-- một tài khoản tên đăng nhập đang hoạt động.
create or replace function public.login_names_enabled() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.accounts
                  where ten_dang_nhap <> '' and status = 'hoat_dong')
$$;

-- Tạo Admin đầu tiên. Chỉ chạy được từ SQL Editor / service_role.
create or replace function public.bootstrap_admin(p_email text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_system_context() then
    raise exception 'Chi chay tu SQL Editor';
  end if;
  -- Email chưa xác nhận = chưa ai chứng minh mình cầm email này (có thể người
  -- lạ đã đăng ký trước bằng email của Admin). Mật khẩu ở đây KHÔNG bỏ: lối
  -- "Admin đăng nhập bằng mật khẩu" (VITE_ADMIN_EMAIL) dùng mật khẩu đặt trong
  -- Supabase.
  if exists (select 1 from public.accounts a
              where lower(a.email) = lower(trim(p_email))
                and not public.auth_email_confirmed(a.user_id)) then
    raise exception 'Email % chua duoc xac nhan: dang nhap app bang Google hoac ma email truoc', p_email;
  end if;
  update public.accounts
     set role = 'admin', status = 'hoat_dong', branch_roots = '{}',
         dung_chung = false, approved_at = now(), updated_at = now()
   where lower(email) = lower(trim(p_email));
  if not found then
    raise exception 'Chua co tai khoan email %: dang nhap app mot lan truoc', p_email;
  end if;
end;
$$;

-- ---------------------------------------------------------------------
-- 5. RPC DỮ LIỆU GIA PHẢ
-- ---------------------------------------------------------------------

-- 5.1 save_members: lưu nhiều người, khóa theo version từng dòng.
-- Mỗi phần tử của rows là một người + expected_version (null = người mới).
-- Kết quả: mảng { id, ok, new_version | reason, ... } theo đúng thứ tự.
--   reason: data_rule (vi phạm R1/R2/R3/R7/R10, kèm rule + message), exists
--   (người mới nhưng mã đã có), version_conflict, missing.
-- TẤT CẢ HOẶC KHÔNG: có dòng ok = false thì KHÔNG dòng nào được ghi; các
-- dòng ok = true khi đó mang thêm rolled_back = true.
-- Admin và trưởng chi gọi được; cổng phạm vi (3.2) kiểm từng dòng ghi.
-- Chỉ ADMIN bỏ qua được quy tắc dữ liệu, bằng ghi chú có tiền tố
-- "[Bỏ qua R3 <id>: lý do]" (lý do nằm lại trong nhật ký).
-- SĐT / địa chỉ: dòng CẬP NHẬT không gửi hai khóa này thì giữ nguyên giá
-- trị đang có (người sửa không được xem thì không vô tình xóa mất).
create or replace function public.save_members(rows jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  r jsonb;
  r_id text;
  r_expected_version integer;
  v_new_version integer;
  v_current_version integer;
  v_ord bigint;
  v_doi integer;
  v_vai_tro text;
  v_id_bo text;
  v_id_chong text;
  v_id_me text;
  v_loai_con text;
  v_id_bo_de text;
  v_loai_vo text;
  v_note text;
  v_rule text;
  v_msg text;
  ref_vai_tro text;
  ref_doi integer;
  v_ref jsonb;
  v_seen text[];
  v_cur text;
  v_next text;
  v_guard integer;
  v_is_admin boolean := public.my_role() = 'admin';
  v_index jsonb;
  v_dups text[];
  v_preexisting boolean;
  results jsonb := '[]'::jsonb;
begin
  if public.my_role() not in ('admin', 'truong_chi') then
    raise exception 'Chi Admin hoac truong chi duoc luu';
  end if;
  -- rows null / không phải mảng -> không có gì để lưu.
  if rows is null or jsonb_typeof(rows) <> 'array' then
    return results;
  end if;
  if jsonb_array_length(rows) > 5000 then
    raise exception 'Qua nhieu dong trong mot lan luu';
  end if;

  -- Chỉ mục các dòng trong đợt ghi theo id (lần xuất hiện đầu tiên), để
  -- tra bố / chồng / mẹ trong chính đợt ghi mà không quét lại cả mảng cho
  -- từng dòng (nhập CSV hơn nghìn người vẫn nhanh).
  select coalesce(jsonb_object_agg(
           e.value ->> 'id',
           jsonb_build_object(
             'vai_tro', coalesce(e.value ->> 'vai_tro', 'xuat_dinh'),
             'doi', coalesce(nullif(e.value ->> 'doi', '')::integer, 1),
             'id_bo', coalesce(e.value ->> 'id_bo', ''))
           order by e.ord desc), '{}'::jsonb)
    into v_index
    from jsonb_array_elements(rows) with ordinality as e(value, ord)
   where coalesce(e.value ->> 'id', '') <> '';
  select coalesce(array_agg(d.id), '{}'::text[]) into v_dups
    from (select e.value ->> 'id' as id
            from jsonb_array_elements(rows) as e(value)
           where coalesce(e.value ->> 'id', '') <> ''
           group by 1 having count(*) > 1) d;

  -- TẤT CẢ HOẶC KHÔNG: khối begin ... exception dưới đây là một điểm lưu.
  -- Một dòng không ghi được thì các dòng đã ghi trong lần gọi này được hoàn
  -- lại; kết quả vẫn trả đủ từng dòng (dòng lẽ ra ghi được mang thêm
  -- rolled_back = true) để app báo đúng người, đúng lý do. Trước 1/2027 hàm
  -- ghi các dòng còn lại rồi báo lỗi: app nói "chưa lưu" trong khi một phần
  -- đã nằm trong database.
  begin
  for r, v_ord in
    select elem.value, elem.ord
    from jsonb_array_elements(rows) with ordinality as elem(value, ord)
    order by elem.ord
  loop
    r_id := coalesce(r ->> 'id', '');
    r_expected_version := nullif(r ->> 'expected_version', '')::integer;
    v_new_version := null;
    v_current_version := null;

    -- Kiểm tra R1/R2/R3/R7 phía máy chủ. Vi phạm -> không ghi dòng này,
    -- trả reason='data_rule' kèm rule + message.
    v_doi := coalesce(nullif(r ->> 'doi', '')::integer, 1);
    v_vai_tro := coalesce(r ->> 'vai_tro', 'xuat_dinh');
    v_id_bo := coalesce(r ->> 'id_bo', '');
    v_id_chong := coalesce(r ->> 'id_chong', '');
    v_id_me := coalesce(r ->> 'id_me', '');
    -- App bản cũ không gửi hai khóa này: không kiểm, giữ giá trị đang có.
    v_loai_con := case when r ? 'loai_con' then coalesce(r ->> 'loai_con', '') end;
    v_id_bo_de := case when r ? 'id_bo_de' then coalesce(r ->> 'id_bo_de', '') end;
    v_loai_vo := case when r ? 'loai_vo' then coalesce(r ->> 'loai_vo', '') end;
    v_note := coalesce(r ->> 'last_change_note', '');
    v_rule := null;
    v_msg := null;

    -- R1: thiếu id / trùng id trong cùng đợt ghi.
    if r_id = '' then
      v_rule := 'R1'; v_msg := 'Thiếu id.';
    elsif r_id = any (v_dups) then
      v_rule := 'R1'; v_msg := 'Trùng id "' || r_id || '" trong cùng đợt ghi.';
    elsif v_id_bo = r_id then
      v_rule := 'R7'; v_msg := 'Tự làm bố/mẹ của chính mình (vòng lặp bố-con).';
    end if;

    -- R2/R3: chồng (vợ) hoặc bố (con). Tra người tham chiếu trong đợt
    -- ghi trước (nhập CSV thêm cả bố lẫn con), không có mới tra bảng.
    if v_rule is null and v_vai_tro = 'vo_dau' then
      if v_id_chong = '' then
        v_rule := 'R2'; v_msg := 'Vợ/con dâu chưa gắn id_chong.';
      else
        v_ref := v_index -> v_id_chong;
        if v_ref is not null then
          ref_vai_tro := v_ref ->> 'vai_tro';
          ref_doi := (v_ref ->> 'doi')::integer;
        else
          select vai_tro, doi into ref_vai_tro, ref_doi
            from public.members where id = v_id_chong;
        end if;
        if ref_vai_tro is null then
          v_rule := 'R2'; v_msg := 'id_chong "' || v_id_chong || '" không tồn tại.';
        elsif ref_vai_tro <> 'xuat_dinh' then
          v_rule := 'R2'; v_msg := 'Chồng "' || v_id_chong || '" không phải xuat_dinh.';
        elsif ref_doi <> v_doi then
          v_rule := 'R3'; v_msg := 'Đời vợ (' || v_doi || ') lệch đời chồng (' || ref_doi || ').';
        end if;
      end if;
    elsif v_rule is null and v_doi > 1 then
      if v_id_bo = '' then
        v_rule := 'R2'; v_msg := 'Đời ' || v_doi || ' chưa gắn id_bo.';
      else
        v_ref := v_index -> v_id_bo;
        if v_ref is not null then
          ref_vai_tro := v_ref ->> 'vai_tro';
          ref_doi := (v_ref ->> 'doi')::integer;
        else
          select vai_tro, doi into ref_vai_tro, ref_doi
            from public.members where id = v_id_bo;
        end if;
        if ref_vai_tro is null then
          v_rule := 'R2'; v_msg := 'id_bo "' || v_id_bo || '" không tồn tại.';
        elsif ref_vai_tro = 'vo_dau' then
          v_rule := 'R2'; v_msg := 'Bố "' || v_id_bo || '" là vo_dau, sai vai trò.';
        elsif ref_doi <> v_doi - 1 then
          -- bố con_gai = nối theo mẹ: hợp lệ, vẫn kiểm đời.
          v_rule := 'R3';
          v_msg := 'Đời con (' || v_doi || ') khác đời bố/mẹ + 1 (' || (ref_doi + 1) || ').';
        end if;
      end if;
    end if;

    -- R2/R3: mẹ (id_me). Mẹ không phải vợ của bố chỉ cảnh báo phía app,
    -- máy chủ không chặn.
    if v_rule is null and v_id_me <> '' then
      if v_id_me = r_id then
        v_rule := 'R2'; v_msg := 'id_me trỏ về chính mình.';
      else
        v_ref := v_index -> v_id_me;
        if v_ref is not null then
          ref_vai_tro := v_ref ->> 'vai_tro';
          ref_doi := (v_ref ->> 'doi')::integer;
        else
          select vai_tro, doi into ref_vai_tro, ref_doi
            from public.members where id = v_id_me;
        end if;
        if ref_vai_tro is null then
          v_rule := 'R2'; v_msg := 'id_me "' || v_id_me || '" không tồn tại.';
        elsif ref_vai_tro = 'vo_dau' or (ref_vai_tro = 'con_gai' and v_id_bo = v_id_me) then
          if ref_doi <> v_doi - 1 then
            v_rule := 'R3';
            v_msg := 'Đời con (' || v_doi || ') khác đời mẹ + 1 (' || (ref_doi + 1) || ').';
          end if;
        else
          v_rule := 'R2';
          v_msg := 'Mẹ "' || v_id_me || '" phải là vo_dau hoặc mẹ con_gai nối theo mẹ.';
        end if;
      end if;
    end if;

    -- R10: loại con (con nuôi, thừa tự, con riêng) và bố đẻ (id_bo_de).
    if v_rule is null and v_loai_con is not null then
      if v_loai_con not in ('', 'nuoi', 'thua_tu', 'rieng') then
        v_rule := 'R10'; v_msg := 'Loại con "' || v_loai_con || '" không hợp lệ.';
      elsif v_loai_con <> '' and v_vai_tro = 'vo_dau' then
        v_rule := 'R10'; v_msg := 'Vợ / con dâu không ghi loại con.';
      elsif v_loai_con <> '' and v_id_bo = '' then
        v_rule := 'R10'; v_msg := 'Con nuôi, thừa tự, con riêng phải nối bố (mẹ) nuôi dưỡng.';
      end if;
    end if;
    if v_rule is null and coalesce(v_id_bo_de, '') <> '' then
      if coalesce(v_loai_con, '') not in ('nuoi', 'thua_tu') then
        v_rule := 'R10'; v_msg := 'Chỉ con nuôi, con thừa tự mới ghi bố đẻ.';
      elsif v_id_bo_de = r_id then
        v_rule := 'R2'; v_msg := 'Bố đẻ trỏ về chính mình.';
      elsif v_id_bo_de = v_id_bo then
        v_rule := 'R10'; v_msg := 'Bố đẻ trùng bố nuôi: là con đẻ thì bỏ loại con.';
      else
        v_ref := v_index -> v_id_bo_de;
        if v_ref is not null then
          ref_vai_tro := v_ref ->> 'vai_tro';
        else
          ref_vai_tro := null;
          select vai_tro into ref_vai_tro
            from public.members where id = v_id_bo_de;
        end if;
        if ref_vai_tro is null then
          v_rule := 'R2'; v_msg := 'Bố đẻ "' || v_id_bo_de || '" không tồn tại.';
        elsif ref_vai_tro = 'vo_dau' then
          v_rule := 'R2'; v_msg := 'Bố đẻ "' || v_id_bo_de || '" là vo_dau, sai vai trò.';
        end if;
      end if;
    end if;

    -- R10 (tiếp): loại vợ chỉ ghi cho vợ / con dâu.
    if v_rule is null and v_loai_vo is not null then
      if v_loai_vo not in ('', 'ke', 'le') then
        v_rule := 'R10'; v_msg := 'Loại vợ "' || v_loai_vo || '" không hợp lệ.';
      elsif v_loai_vo <> '' and v_vai_tro <> 'vo_dau' then
        v_rule := 'R10'; v_msg := 'Chỉ vợ / con dâu mới ghi vợ kế, vợ lẽ.';
      end if;
    end if;

    -- R7: vòng lặp bố-con (đi theo id_bo trong đợt ghi + bảng).
    if v_rule is null and v_id_bo <> '' then
      v_seen := array[r_id];
      v_cur := v_id_bo;
      v_guard := 0;
      while v_cur <> '' and v_guard < 200 loop
        v_guard := v_guard + 1;
        if v_cur = any(v_seen) then
          v_rule := 'R7';
          v_msg := 'Vòng lặp bố-con qua "' || v_cur || '".';
          exit;
        end if;
        v_seen := v_seen || v_cur;
        v_ref := v_index -> v_cur;
        if v_ref is not null then
          v_next := v_ref ->> 'id_bo';
        else
          select coalesce(id_bo, '') into v_next
            from public.members where id = v_cur;
        end if;
        v_cur := coalesce(v_next, '');
        v_next := null;
      end loop;
    end if;

    -- Vi phạm CÓ SẴN không khóa lần ghi này: dòng đang có trong database, lần
    -- ghi không đổi cột nào mà các quy tắc xét (vai trò, đời, bố, chồng, mẹ,
    -- loại con, bố đẻ, loại vợ), và người được trỏ tới cũng không đổi vai trò /
    -- đời / bố trong đợt ghi. Lỗi như vậy không do lần ghi này gây ra, nên vẫn
    -- sửa được ngày giỗ, ghi chú... của người đó, khớp với cổng phía trình
    -- duyệt (newBlockingIssues chỉ tính lỗi MỚI). Trước 1/2027 máy chủ chặn
    -- luôn, trình duyệt lại không hiện ô lý do: người thiếu bố, lệch đời từ
    -- trước không sửa được ô nào. R1 (thiếu / trùng mã) thì luôn chặn.
    v_preexisting := false;
    if v_rule is not null and v_rule <> 'R1' and r_expected_version is not null then
      select true into v_preexisting
        from public.members m
       where m.id = r_id
         and m.vai_tro = v_vai_tro and m.doi = v_doi
         and m.id_bo = v_id_bo and m.id_chong = v_id_chong and m.id_me = v_id_me
         and (v_loai_con is null or m.loai_con = v_loai_con)
         and (v_id_bo_de is null or m.id_bo_de = v_id_bo_de)
         and (v_loai_vo is null or m.loai_vo = v_loai_vo)
         and not exists (
           select 1
             from unnest(array[v_id_bo, v_id_chong, v_id_me, coalesce(v_id_bo_de, '')]) as t(ref_id)
            where t.ref_id <> '' and v_index ? t.ref_id
              and not exists (
                select 1 from public.members p
                 where p.id = t.ref_id
                   and p.vai_tro = v_index -> t.ref_id ->> 'vai_tro'
                   and p.doi = (v_index -> t.ref_id ->> 'doi')::integer
                   and p.id_bo = v_index -> t.ref_id ->> 'id_bo'));
      v_preexisting := coalesce(v_preexisting, false);
    end if;

    if v_rule is not null
       and not v_preexisting
       and not (v_is_admin and v_note like '%[Bỏ qua ' || v_rule || ' %') then
      results := results || jsonb_build_object(
        'id', r_id, 'ok', false, 'reason', 'data_rule',
        'rule', v_rule, 'message', v_msg);
      continue;
    end if;

    if r_expected_version is null then
      -- Người mới: trùng id thì ON CONFLICT bỏ qua, không ghi đè.
      insert into public.members (
        id, ho_ten, vai_tro, gioi_tinh, doi, id_bo, id_chong, thu_tu,
        trang_thai, nam_sinh, ngay_mat, ngay_gio_am, thong_tin_chong,
        nghe_nghiep, noi_cong_tac, hoc_vi, hoc_ham, giai_thuong,
        so_dien_thoai, dia_chi, ghi_chu, chua_xac_minh, id_me, ten_khac,
        loai_con, id_bo_de, loai_vo,
        xac_nhan, xac_nhan_boi, xac_nhan_luc,
        last_changed_by, last_change_source, last_change_note,
        last_batch_id, last_request_id,
        version, updated_at
      ) values (
        r_id,
        coalesce(r ->> 'ho_ten', ''),
        coalesce(r ->> 'vai_tro', 'xuat_dinh'),
        coalesce(r ->> 'gioi_tinh', 'Nam'),
        coalesce(nullif(r ->> 'doi', '')::integer, 1),
        coalesce(r ->> 'id_bo', ''),
        coalesce(r ->> 'id_chong', ''),
        coalesce(nullif(r ->> 'thu_tu', '')::integer, 1),
        coalesce(r ->> 'trang_thai', 'con_song'),
        coalesce(r ->> 'nam_sinh', ''),
        coalesce(r ->> 'ngay_mat', ''),
        coalesce(r ->> 'ngay_gio_am', ''),
        coalesce(r ->> 'thong_tin_chong', ''),
        coalesce(r ->> 'nghe_nghiep', ''),
        coalesce(r ->> 'noi_cong_tac', ''),
        coalesce(r ->> 'hoc_vi', ''),
        coalesce(r ->> 'hoc_ham', ''),
        coalesce(r ->> 'giai_thuong', ''),
        coalesce(r ->> 'so_dien_thoai', ''),
        coalesce(r ->> 'dia_chi', ''),
        coalesce(r ->> 'ghi_chu', ''),
        coalesce(lower(r ->> 'chua_xac_minh') in ('true', 't', '1', 'yes'), false),
        coalesce(r ->> 'id_me', ''),
        coalesce(r ->> 'ten_khac', ''),
        coalesce(v_loai_con, ''),
        coalesce(v_id_bo_de, ''),
        coalesce(v_loai_vo, ''),
        case when coalesce(r ->> 'xac_nhan', 'chua') in ('chua', 'cho_duyet', 'da_xac_nhan', 'tranh_chap')
             then coalesce(r ->> 'xac_nhan', 'chua') else 'chua' end,
        coalesce(r ->> 'xac_nhan_boi', ''),
        nullif(r ->> 'xac_nhan_luc', '')::timestamptz,
        coalesce(r ->> 'last_changed_by', ''),
        coalesce(r ->> 'last_change_source', ''),
        coalesce(r ->> 'last_change_note', ''),
        coalesce(r ->> 'last_batch_id', ''),
        coalesce(r ->> 'last_request_id', ''),
        1, now()
      )
      on conflict (id) do nothing
      returning version into v_new_version;

      if v_new_version is not null then
        results := results || jsonb_build_object(
          'id', r_id, 'ok', true, 'new_version', v_new_version);
      else
        results := results || jsonb_build_object(
          'id', r_id, 'ok', false, 'reason', 'exists');
      end if;
    else
      -- Người đã có: chỉ cập nhật khi version còn khớp bản app đã đọc.
      update public.members set
        id = r_id,
        ho_ten = coalesce(r ->> 'ho_ten', ''),
        vai_tro = coalesce(r ->> 'vai_tro', 'xuat_dinh'),
        gioi_tinh = coalesce(r ->> 'gioi_tinh', 'Nam'),
        doi = coalesce(nullif(r ->> 'doi', '')::integer, 1),
        id_bo = coalesce(r ->> 'id_bo', ''),
        id_chong = coalesce(r ->> 'id_chong', ''),
        thu_tu = coalesce(nullif(r ->> 'thu_tu', '')::integer, 1),
        trang_thai = coalesce(r ->> 'trang_thai', 'con_song'),
        nam_sinh = coalesce(r ->> 'nam_sinh', ''),
        ngay_mat = coalesce(r ->> 'ngay_mat', ''),
        ngay_gio_am = coalesce(r ->> 'ngay_gio_am', ''),
        thong_tin_chong = coalesce(r ->> 'thong_tin_chong', ''),
        nghe_nghiep = coalesce(r ->> 'nghe_nghiep', ''),
        noi_cong_tac = coalesce(r ->> 'noi_cong_tac', ''),
        hoc_vi = coalesce(r ->> 'hoc_vi', ''),
        hoc_ham = coalesce(r ->> 'hoc_ham', ''),
        giai_thuong = coalesce(r ->> 'giai_thuong', ''),
        so_dien_thoai = case when r ? 'so_dien_thoai'
          then coalesce(r ->> 'so_dien_thoai', '') else so_dien_thoai end,
        dia_chi = case when r ? 'dia_chi'
          then coalesce(r ->> 'dia_chi', '') else dia_chi end,
        ghi_chu = coalesce(r ->> 'ghi_chu', ''),
        chua_xac_minh = coalesce(lower(r ->> 'chua_xac_minh') in ('true', 't', '1', 'yes'), false),
        id_me = coalesce(r ->> 'id_me', ''),
        -- App bản cũ (chưa biết cột này) không gửi ten_khac: giữ nguyên.
        ten_khac = case when r ? 'ten_khac'
          then coalesce(r ->> 'ten_khac', '') else ten_khac end,
        -- Tương tự: loại con và bố đẻ (thêm 12/2026).
        loai_con = coalesce(v_loai_con, loai_con),
        id_bo_de = coalesce(v_id_bo_de, id_bo_de),
        loai_vo = coalesce(v_loai_vo, loai_vo),
        -- Không gửi 3 cột xác nhận thì giữ nguyên giá trị đang có.
        xac_nhan = case
          when r ? 'xac_nhan' and coalesce(r ->> 'xac_nhan', 'chua') in ('chua', 'cho_duyet', 'da_xac_nhan', 'tranh_chap')
            then r ->> 'xac_nhan'
          when r ? 'xac_nhan' then 'chua'
          else xac_nhan end,
        xac_nhan_boi = case when r ? 'xac_nhan_boi' then coalesce(r ->> 'xac_nhan_boi', '') else xac_nhan_boi end,
        xac_nhan_luc = case when r ? 'xac_nhan_luc' then nullif(r ->> 'xac_nhan_luc', '')::timestamptz else xac_nhan_luc end,
        last_changed_by = coalesce(r ->> 'last_changed_by', ''),
        last_change_source = coalesce(r ->> 'last_change_source', ''),
        last_change_note = coalesce(r ->> 'last_change_note', ''),
        last_batch_id = coalesce(r ->> 'last_batch_id', ''),
        last_request_id = coalesce(r ->> 'last_request_id', ''),
        version = version + 1,
        updated_at = now()
      where id = r_id and version = r_expected_version
      returning version into v_new_version;

      if v_new_version is not null then
        results := results || jsonb_build_object(
          'id', r_id, 'ok', true, 'new_version', v_new_version);
      else
        select version into v_current_version
        from public.members where id = r_id;
        if v_current_version is not null then
          results := results || jsonb_build_object(
            'id', r_id, 'ok', false, 'reason', 'version_conflict',
            'current_version', v_current_version);
        else
          results := results || jsonb_build_object(
            'id', r_id, 'ok', false, 'reason', 'missing');
        end if;
      end if;
    end if;
  end loop;

  if exists (select 1 from jsonb_array_elements(results) e
              where coalesce((e ->> 'ok')::boolean, false) is not true) then
    raise exception 'GP_ROLLBACK_ROWS';
  end if;
  exception when raise_exception then
    -- Lỗi khác (cổng phạm vi chi, trigger...) thì ném tiếp như cũ.
    if sqlerrm <> 'GP_ROLLBACK_ROWS' then
      raise;
    end if;
    -- Các lệnh ghi trong khối đã được hoàn lại; biến results vẫn còn.
    select coalesce(jsonb_agg(
             case when coalesce((e.value ->> 'ok')::boolean, false)
                  then e.value || jsonb_build_object('rolled_back', true)
                  else e.value end
             order by e.ord), '[]'::jsonb)
      into results
      from jsonb_array_elements(results) with ordinality as e(value, ord);
  end;

  return results;
end;
$$;

-- 5.2 approve_request: duyệt một đề xuất TRONG MỘT GIAO DỊCH. App dựng
-- sẵn các dòng members sau khi gộp đề xuất (p_rows, cùng dạng save_members);
-- hàm khóa đề xuất, ghi các dòng, rồi mới đổi trạng thái. Một dòng không
-- ghi được thì không dòng nào được ghi và đề xuất vẫn "chờ".
-- Kết quả: { ok: true, results } hoặc { ok: false, reason, ... } với
--   reason: already_decided (người khác đã xử lý), earlier_pending (còn
--   đề xuất gửi trước cho cùng người), rows_failed (kèm results).
create or replace function public.approve_request(p_req_id text, p_rows jsonb)
returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_role text := public.my_role();
  v_req public.pending_requests;
  v_results jsonb := '[]'::jsonb;
begin
  if v_role not in ('admin', 'truong_chi') then
    raise exception 'Khong co quyen duyet de xuat';
  end if;
  select * into v_req from public.pending_requests
   where req_id = p_req_id for update;
  if not found then
    raise exception 'Khong tim thay de xuat';
  end if;
  if v_req.status <> 'PENDING' then
    return jsonb_build_object('ok', false, 'reason', 'already_decided',
                              'status', v_req.status);
  end if;
  if v_role = 'truong_chi'
     and not public.request_in_my_branch(v_req.target_id, v_req.changes) then
    raise exception 'Ngoai pham vi chi: %', v_req.target_id;
  end if;
  -- Đề xuất SỬA cho cùng một người phải xử lý theo thứ tự gửi. Đề xuất
  -- THÊM NGƯỜI MỚI không bị ràng buộc này: mã trong đề xuất chỉ là mã tạm
  -- do máy người gửi đặt, hai người gửi cùng lúc có thể trùng mã tạm.
  if coalesce(v_req.changes #>> '{_action,new}', '') <> 'CREATE_MEMBER'
     and exists (select 1 from public.pending_requests p
              where p.status = 'PENDING' and p.target_id = v_req.target_id
                and p.ts < v_req.ts
                and coalesce(p.changes #>> '{_action,new}', '') <> 'CREATE_MEMBER') then
    return jsonb_build_object('ok', false, 'reason', 'earlier_pending');
  end if;
  if p_rows is null or jsonb_typeof(p_rows) <> 'array'
     or jsonb_array_length(p_rows) = 0 then
    raise exception 'Khong co dong nao de ghi';
  end if;
  -- Dòng ghi phải khớp đề xuất (CROSS-01). Thêm người: đúng MỘT dòng là
  -- người mới (expected_version null), nên trùng mã thì save_members báo
  -- 'exists' chứ không ghi đè. Sửa: phải có dòng của chính người được đề
  -- xuất (các dòng khác là ghi chú phối ngẫu đi kèm).
  if coalesce(v_req.changes #>> '{_action,new}', '') = 'CREATE_MEMBER' then
    -- Đúng MỘT người mới. Các dòng khác (nếu có) phải là người ĐANG CÓ, ghi
    -- theo khóa phiên bản: app gửi kèm anh chị em bị đổi thứ tự (thu_tu) do
    -- người mới chen vào theo năm sinh.
    if (select count(*) from jsonb_array_elements(p_rows) e
         where coalesce(e ->> 'expected_version', '') = '') <> 1 then
      raise exception 'De xuat them nguoi chi duoc them dung mot nguoi moi';
    end if;
    -- Dòng đi kèm chỉ được là ANH CHỊ EM của người mới (cùng bố, cả trong
    -- database lẫn trong dòng gửi lên): không mượn lần duyệt thêm người để
    -- sửa người khác dưới tên người gửi đề xuất.
    if exists (
      select 1 from jsonb_array_elements(p_rows) e
       where coalesce(e ->> 'expected_version', '') <> ''
         and not exists (
           select 1
             from public.members m,
                  jsonb_array_elements(p_rows) n
            where coalesce(n ->> 'expected_version', '') = ''
              and coalesce(n ->> 'id_bo', '') <> ''
              and m.id = e ->> 'id'
              and m.id_bo = n ->> 'id_bo'
              and coalesce(e ->> 'id_bo', '') = m.id_bo)) then
      raise exception 'Dong kem theo de xuat them nguoi phai la anh chi em cua nguoi moi';
    end if;
  elsif not exists (select 1 from jsonb_array_elements(p_rows) e
                     where e ->> 'id' = v_req.target_id
                       and coalesce(e ->> 'expected_version', '') <> '') then
    raise exception 'Dong ghi khong khop nguoi duoc de xuat: %', v_req.target_id;
  end if;

  begin
    v_results := public.save_members(p_rows);
    if exists (select 1 from jsonb_array_elements(v_results) e
                where coalesce((e ->> 'ok')::boolean, false) is not true) then
      raise exception 'GP_ROLLBACK_ROWS';
    end if;
    update public.pending_requests set status = 'APPROVED'
     where req_id = p_req_id;
  exception when raise_exception then
    -- Khối này đã được hoàn lại; v_results vẫn giữ kết quả từng dòng.
    if sqlerrm = 'GP_ROLLBACK_ROWS' then
      return jsonb_build_object('ok', false, 'reason', 'rows_failed',
                                'results', v_results);
    end if;
    raise;
  end;
  return jsonb_build_object('ok', true, 'results', v_results);
end;
$$;

-- 5.3 member_contacts: SĐT / địa chỉ mà người đang đăng nhập được xem.
-- Trả về MỘT giá trị json { "<id>": ["<sdt>", "<địa chỉ>"], ... } (chỉ
-- người có ít nhất một ô khác trống), để không bị trần 1.000 dòng của API.
-- p_ids = null: tất cả trong phạm vi được xem.
create or replace function public.member_contacts(p_ids text[] default null)
returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  v_role text := public.my_role();
  v_self text := public.my_member_id();
  v_out jsonb;
begin
  if v_role = '' or public.is_shared_account() then
    return '{}'::jsonb;
  end if;
  select coalesce(jsonb_object_agg(m.id, jsonb_build_array(m.so_dien_thoai, m.dia_chi)), '{}'::jsonb)
    into v_out
    from public.members m
   where (m.so_dien_thoai <> '' or m.dia_chi <> '')
     and (p_ids is null or m.id = any (p_ids))
     and (v_role = 'admin'
          or (v_self <> '' and m.id = v_self)
          or (v_role = 'truong_chi'
              and m.id in (select public.my_branch_ids())));
  return v_out;
end;
$$;

-- 5.4 family_info: tên họ, câu đối, lệ họ cho mọi người đã được duyệt
-- (bảng app_settings chỉ Admin đọc vì có email nhận nhắc giỗ).
create or replace function public.family_info() returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  v_out jsonb;
begin
  if public.current_role_name() not in ('admin', 'member') then
    return null;
  end if;
  select jsonb_build_object(
           'ten_ho', s.ten_ho,
           'cau_doi_trai', s.cau_doi_trai,
           'cau_doi_phai', s.cau_doi_phai,
           'le_ho_doi', s.le_ho_doi)
    into v_out
    from public.app_settings s where s.id = 'default';
  return v_out;
end;
$$;

-- 5.5 set_member_avatar: Thành viên đổi ảnh đại diện (Admin ghi thẳng
-- bảng member_media). Chỉ nhận đường dẫn file ĐÃ TẢI LÊN kho của đúng
-- người đó (avatars/<mã người>/<tên file>): không nhận link ngoài, vì
-- máy của mọi người xem sẽ tự gọi tới địa chỉ đó. Tên người tải lấy theo
-- tài khoản; tài khoản kiểu cũ không có tên thì dùng tên tự gõ.
create or replace function public.set_member_avatar(
  p_member_id text, p_avatar_url text, p_ten_nguoi_tai text)
returns void
language plpgsql security definer set search_path = public as $$
declare
  v_old text;
  v_role text := public.current_role_name();
  v_url text := trim(coalesce(p_avatar_url, ''));
  v_name text;
begin
  if v_role not in ('admin', 'member') then
    raise exception 'Chua dang nhap';
  end if;
  if public.is_shared_account() then
    raise exception 'Tai khoan dung chung chi gui de xuat';
  end if;
  v_name := public.my_display_name();
  if v_name = '' then
    v_name := left(trim(coalesce(p_ten_nguoi_tai, '')), 120);
  end if;
  if v_name = '' then
    raise exception 'Phai dien ten nguoi tai anh';
  end if;
  if v_url = '' then
    raise exception 'Anh dai dien khong duoc de trong';
  end if;
  if not exists (select 1 from public.members where id = p_member_id) then
    raise exception 'Khong co nguoi nay';
  end if;
  if v_url !~ '^avatars/[^/]+/[A-Za-z0-9._-]+$'
     or split_part(v_url, '/', 2) <> p_member_id
     or not exists (select 1 from storage.objects o
                     where o.bucket_id = 'gia-pha-media' and o.name = v_url) then
    raise exception 'Anh dai dien phai la file da tai len kho anh cua nguoi nay';
  end if;
  select url into v_old from public.member_media
   where member_media.member_id = p_member_id and kind = 'avatar'
   order by created_at desc limit 1;
  delete from public.member_media
   where member_media.member_id = p_member_id and kind = 'avatar';
  insert into public.member_media(member_id, kind, url, caption)
  values (p_member_id, 'avatar', v_url, '');
  insert into public.member_changes(member_id, field, old_value, new_value, changed_by, source)
  values (p_member_id, 'avatar_url', v_old, v_url, v_name, 'avatar-' || v_role);
end;
$$;

-- 5.6 confirm_member: nút "Xác nhận thông tin đúng". Chỉ đổi 3 cột
-- xac_nhan (+ version, updated_at, ngữ cảnh nhật ký), khóa theo version.
-- Gỡ xác nhận (về 'chua') chỉ Admin. Tên người xác nhận lấy theo TÀI
-- KHOẢN đăng nhập (không mạo danh được); chỉ tài khoản kiểu cũ không có
-- tên mới dùng tên tự gõ, và phải đúng tiền tố theo vai trò.
-- Tài khoản dùng chung không xác nhận (chỉ gửi đề xuất).
create or replace function public.confirm_member(
  p_id text,
  p_xac_nhan text,
  p_boi text,
  p_version integer,
  p_changed_by text,
  p_confirmed_by text
)
returns table (version integer, xac_nhan_luc timestamptz)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_role text := public.current_role_name();
  v_name text := public.my_display_name();
  v_boi text := trim(coalesce(p_boi, ''));
  v_version integer;
  v_luc timestamptz;
begin
  if v_role not in ('admin', 'member') then
    raise exception 'Chua dang nhap';
  end if;
  if public.is_shared_account() then
    raise exception 'Tai khoan dung chung chi gui de xuat';
  end if;
  if p_xac_nhan not in ('da_xac_nhan', 'chua') then
    raise exception 'Trang thai xac nhan khong hop le';
  end if;
  if p_xac_nhan = 'chua' and v_role <> 'admin' then
    raise exception 'Chi Admin duoc go xac nhan';
  end if;
  if v_name <> '' then
    v_boi := case
               when p_xac_nhan = 'chua' then 'Admin gỡ xác nhận – '
               when v_role = 'admin' then 'Admin xác nhận – '
               else 'Thành viên xác nhận – '
             end || v_name;
  else
    if v_boi = '' then
      raise exception 'Thieu ten nguoi xac nhan';
    end if;
    if p_xac_nhan = 'da_xac_nhan' and v_role = 'member'
       and v_boi not like 'Thành viên xác nhận – %' then
      raise exception 'Chuoi nguoi xac nhan khong dung vai tro Thanh vien';
    end if;
    if p_xac_nhan = 'da_xac_nhan' and v_role = 'admin'
       and v_boi not like 'Admin xác nhận – %' then
      raise exception 'Chuoi nguoi xac nhan khong dung vai tro Admin';
    end if;
    if p_xac_nhan = 'chua'
       and v_boi not like 'Admin gỡ xác nhận – %' then
      raise exception 'Chuoi nguoi go xac nhan khong hop le';
    end if;
  end if;

  -- Cờ cho members_scope_guard: lần ghi này chỉ đổi cột xác nhận, chữ "ai
  -- xác nhận" do hàm này dựng. Tắt ngay sau lệnh ghi.
  perform set_config('gia_pha.xac_nhan_rpc', '1', true);
  update public.members
     set xac_nhan = p_xac_nhan,
         xac_nhan_boi = v_boi,
         xac_nhan_luc = now(),
         version = coalesce(members.version, 1) + 1,
         updated_at = now(),
         last_changed_by = coalesce(p_changed_by, ''),
         last_change_source = 'xac_nhan',
         last_change_note = case
           when v_name <> '' then v_boi
           else coalesce(nullif(p_confirmed_by, ''), v_boi) end,
         last_batch_id = '',
         last_request_id = ''
   where members.id = p_id
     and coalesce(members.version, 1) = coalesce(p_version, 1)
  returning members.version, members.xac_nhan_luc into v_version, v_luc;
  perform set_config('gia_pha.xac_nhan_rpc', '', true);

  -- Không trả hàng: lệch version (dữ liệu vừa đổi) hoặc không có người
  -- này — app đọc lại bản mới rồi thử lại một lần.
  if v_version is null then
    return;
  end if;
  version := v_version;
  xac_nhan_luc := v_luc;
  return next;
end;
$$;

-- 5.7 set_child_mother: gán / gỡ mẹ cho các con của chồng một người vợ.
-- Chỉ đổi cột id_me (+ version, updated_at, ngữ cảnh nhật ký, và bỏ tích
-- xanh nếu người con đang "đã xác nhận"), tất cả trong một giao dịch: một
-- dòng sai thì không dòng nào được ghi. Cổng phạm vi (3.2) quyết định ai
-- ghi được: Admin, trưởng chi trong chi; Thành viên phải gửi đề xuất.
create or replace function public.set_child_mother(
  p_mother_id text,
  p_changes jsonb,
  p_ten text,
  p_note text,
  p_batch_id text
)
returns table (id text, version integer, id_me text, xac_nhan text,
               xac_nhan_boi text, xac_nhan_luc timestamptz)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_role text := public.current_role_name();
  v_ten text := regexp_replace(trim(coalesce(p_ten, '')), '\s+', ' ', 'g');
  v_note text := left(trim(coalesce(p_note, '')), 1000);
  v_source text;
  v_mother public.members%rowtype;
  v_child public.members%rowtype;
  v_item jsonb;
  v_child_id text;
  v_assign boolean;
  v_version integer;
  v_new_me text;
  v_untick boolean;
  v_now timestamptz := now();
begin
  if v_role not in ('admin', 'member') then
    raise exception 'Chua dang nhap';
  end if;
  if v_ten = '' then
    raise exception 'Thieu ten nguoi xac nhan';
  end if;
  if length(v_ten) > 120 then
    raise exception 'Ten nguoi xac nhan qua dai';
  end if;
  if jsonb_typeof(p_changes) <> 'array' or jsonb_array_length(p_changes) = 0 then
    raise exception 'Khong co thay doi gan con';
  end if;
  if jsonb_array_length(p_changes) > 60 then
    raise exception 'Qua nhieu thay doi trong mot lan';
  end if;
  if (select count(distinct e ->> 'id') from jsonb_array_elements(p_changes) e)
     <> jsonb_array_length(p_changes) then
    raise exception 'Mot nguoi con bi lap lai';
  end if;

  select * into v_mother from public.members m where m.id = p_mother_id;
  if not found then
    raise exception 'Khong co nguoi me nay';
  end if;
  if v_mother.vai_tro <> 'vo_dau' or coalesce(v_mother.id_chong, '') = '' then
    raise exception 'Nguoi nay khong phai vo co chong trong gia pha';
  end if;

  v_source := case when v_role = 'admin' then 'admin_direct' else 'member_confirm' end;
  if v_note = '' then
    v_note := 'Gán mẹ ' || v_mother.ho_ten || ' — người xác nhận: ' || v_ten;
  end if;

  for v_item in select value from jsonb_array_elements(p_changes) loop
    v_child_id := v_item ->> 'id';
    if jsonb_typeof(v_item -> 'assign') <> 'boolean' then
      raise exception 'Thieu lua chon gan/go cho %', coalesce(v_child_id, '?');
    end if;
    v_assign := (v_item ->> 'assign')::boolean;
    v_version := coalesce((v_item ->> 'version')::integer, 1);

    select * into v_child from public.members m where m.id = v_child_id for update;
    if not found then
      raise exception 'Khong co nguoi con %', coalesce(v_child_id, '?');
    end if;
    if coalesce(v_child.id_bo, '') <> v_mother.id_chong then
      raise exception '% khong phai con cua chong nguoi me nay', v_child.ho_ten;
    end if;
    if coalesce(v_child.version, 1) <> v_version then
      raise exception 'Du lieu vua doi tren may khac (%)', v_child.ho_ten;
    end if;
    if v_assign then
      v_new_me := v_mother.id;
    else
      if v_child.id_me <> v_mother.id then
        raise exception '% khong dang gan me nay nen khong go duoc', v_child.ho_ten;
      end if;
      v_new_me := '';
    end if;
    if v_child.id_me = v_new_me then
      continue;
    end if;
    v_untick := v_child.xac_nhan = 'da_xac_nhan';

    update public.members c
       set id_me = v_new_me,
           xac_nhan = case when v_untick then 'chua' else c.xac_nhan end,
           xac_nhan_boi = case when v_untick
                               then 'Bỏ tích xanh – đã sửa sau xác nhận'
                               else c.xac_nhan_boi end,
           xac_nhan_luc = case when v_untick then v_now else c.xac_nhan_luc end,
           version = coalesce(c.version, 1) + 1,
           updated_at = v_now,
           last_changed_by = v_ten,
           last_change_source = v_source,
           last_change_note = case when v_untick
                                   then v_note || ' — Bỏ tích xanh: đã sửa sau xác nhận'
                                   else v_note end,
           last_batch_id = left(coalesce(p_batch_id, ''), 80),
           last_request_id = ''
     where c.id = v_child.id;

    id := v_child.id;
    select c.version, c.id_me, c.xac_nhan, c.xac_nhan_boi, c.xac_nhan_luc
      into version, id_me, xac_nhan, xac_nhan_boi, xac_nhan_luc
      from public.members c where c.id = v_child.id;
    return next;
  end loop;
end;
$$;

-- 5.8 save_member_grave: lưu mộ phần của một người (Admin; trưởng chi với
-- người trong chi). Ba ô đều trống (và không còn ảnh mộ) thì xóa dòng. Mỗi ô đổi ghi một dòng
-- nhật ký sửa (field mo_noi_an_tang / mo_vi_tri / mo_ghi_chu).
-- Vị trí chỉ nhận tọa độ hoặc đường dẫn Google Maps: mọi người trong họ sẽ
-- bấm vào đường dẫn này, nên không nhận địa chỉ trang lạ.
create or replace function public.save_member_grave(
  p_member_id text, p_noi_an_tang text, p_vi_tri text, p_ghi_chu text)
returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_role text := public.my_role();
  v_name text;
  v_noi text := left(trim(coalesce(p_noi_an_tang, '')), 300);
  v_vi_tri text := trim(coalesce(p_vi_tri, ''));
  v_ghi text := left(trim(coalesce(p_ghi_chu, '')), 1000);
  v_lat numeric;
  v_lng numeric;
  v_old public.member_graves%rowtype;
  v_out jsonb;
begin
  if v_role not in ('admin', 'truong_chi') then
    raise exception 'Chi Admin hoac truong chi duoc sua mo phan';
  end if;
  if not exists (select 1 from public.members where id = p_member_id) then
    raise exception 'Khong co nguoi nay';
  end if;
  if v_role = 'truong_chi' and not public.in_my_branch(p_member_id) then
    raise exception 'Nguoi nay khong thuoc chi cua ban';
  end if;
  if v_vi_tri <> '' then
    if v_vi_tri ~ '^-?[0-9]{1,2}(\.[0-9]+)?\s*,\s*-?[0-9]{1,3}(\.[0-9]+)?$' then
      v_lat := trim(split_part(v_vi_tri, ',', 1))::numeric;
      v_lng := trim(split_part(v_vi_tri, ',', 2))::numeric;
      if abs(v_lat) > 90 or abs(v_lng) > 180 then
        raise exception 'Toa do mo phan khong hop le';
      end if;
      v_vi_tri := v_lat::text || ', ' || v_lng::text;
    elsif length(v_vi_tri) > 500
       or v_vi_tri !~ '^https://(maps\.app\.goo\.gl/|goo\.gl/maps/|(www\.)?google\.com(\.vn)?/maps|maps\.google\.com(\.vn)?/)[^[:space:]<>"]*$' then
      raise exception 'Vi tri mo phan phai la toa do (vi do, kinh do) hoac duong dan Google Maps';
    end if;
  end if;
  v_name := public.my_display_name();
  if v_name = '' then
    v_name := case v_role when 'admin' then 'Admin' else 'Trưởng chi' end;
  end if;

  select * into v_old from public.member_graves g where g.member_id = p_member_id;
  if not found then
    v_old.noi_an_tang := '';
    v_old.vi_tri := '';
    v_old.ghi_chu := '';
  end if;

  if v_noi = '' and v_vi_tri = '' and v_ghi = '' and cardinality(coalesce(v_old.anh, '{}'::text[])) = 0 then
    delete from public.member_graves g where g.member_id = p_member_id;
    v_out := null;
  else
    insert into public.member_graves as g (member_id, noi_an_tang, vi_tri, ghi_chu, updated_by, updated_at)
    values (p_member_id, v_noi, v_vi_tri, v_ghi, v_name, now())
    on conflict (member_id) do update
      set noi_an_tang = excluded.noi_an_tang,
          vi_tri = excluded.vi_tri,
          ghi_chu = excluded.ghi_chu,
          updated_by = excluded.updated_by,
          updated_at = excluded.updated_at
    returning to_jsonb(g) into v_out;
  end if;

  insert into public.member_changes(member_id, field, old_value, new_value, changed_by, source)
  select p_member_id, f.field, f.old_value, f.new_value, v_name, 'mo_phan-' || v_role
    from (values ('mo_noi_an_tang', v_old.noi_an_tang, v_noi),
                 ('mo_vi_tri', v_old.vi_tri, v_vi_tri),
                 ('mo_ghi_chu', v_old.ghi_chu, v_ghi)) as f(field, old_value, new_value)
   where f.old_value is distinct from f.new_value;
  return v_out;
end;
$$;

-- 5.9 log_client_error: máy người dùng gửi một lỗi giao diện. Chỉ tài
-- khoản đã đăng nhập (kể cả chờ duyệt). Mỗi tài khoản tối đa 30 dòng mỗi
-- ngày, cả bảng tối đa 5000 dòng, dòng cũ hơn 90 ngày tự xóa. Bỏ phần
-- ?… và #… của địa chỉ trang (có thể chứa mã đăng nhập).
create or replace function public.log_client_error(
  p_thong_bao text, p_chi_tiet text, p_trang text, p_trinh_duyet text)
returns void
language plpgsql security definer set search_path = public as $$
declare
  v_uid uuid := auth.uid();
  v_msg text := left(trim(coalesce(p_thong_bao, '')), 500);
begin
  if v_uid is null or v_msg = '' then
    return;
  end if;
  if (select count(*) from public.client_errors e
       where e.user_id = v_uid and e.created_at > now() - interval '1 day') >= 30 then
    return;
  end if;
  delete from public.client_errors e where e.created_at < now() - interval '90 days';
  if (select count(*) from public.client_errors) >= 5000 then
    return;
  end if;
  insert into public.client_errors(user_id, ten, thong_bao, chi_tiet, trang, trinh_duyet)
  values (v_uid,
          left(public.my_display_name(), 120),
          v_msg,
          left(coalesce(p_chi_tiet, ''), 4000),
          left(regexp_replace(coalesce(p_trang, ''), '[?#].*$', ''), 300),
          left(coalesce(p_trinh_duyet, ''), 300));
end;
$$;

-- 5.10a Lịch sử dòng họ (bảng family_history).
-- Bản đang dùng: mọi người đã duyệt (Admin, trưởng chi, thành viên) đọc.
create or replace function public.family_history() returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  v_out jsonb;
begin
  if public.current_role_name() not in ('admin', 'member') then
    return null;
  end if;
  select jsonb_build_object('id', h.id, 'noi_dung', h.noi_dung,
                            'luu_boi', h.luu_boi, 'luu_luc', h.luu_luc)
    into v_out
    from public.family_history h
   order by h.id desc
   limit 1;
  return coalesce(v_out, jsonb_build_object('id', null, 'noi_dung', '',
                                            'luu_boi', '', 'luu_luc', null));
end;
$$;

-- Các bản đã lưu (mới nhất trước), để Admin lấy lại bản cũ.
create or replace function public.family_history_versions() returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if public.my_role() <> 'admin' then
    raise exception 'Chi Admin xem duoc cac ban da luu cua lich su dong ho';
  end if;
  return coalesce(
    (select jsonb_agg(jsonb_build_object('id', h.id, 'noi_dung', h.noi_dung,
                                         'luu_boi', h.luu_boi, 'luu_luc', h.luu_luc)
                      order by h.id desc)
       from public.family_history h),
    '[]'::jsonb);
end;
$$;

-- Admin lưu bài mới: thêm một bản, giữ 30 bản gần nhất. Nội dung giống hệt
-- bản đang dùng thì không thêm. Tối đa 30.000 ký tự.
create or replace function public.save_family_history(p_noi_dung text) returns jsonb
language plpgsql volatile security definer set search_path = public as $$
declare
  v_text text := regexp_replace(replace(coalesce(p_noi_dung, ''), E'\r\n', E'\n'), '\s+$', '');
  v_last record;
  v_row public.family_history;
begin
  if public.my_role() <> 'admin' then
    raise exception 'Chi Admin duoc sua lich su dong ho';
  end if;
  if char_length(v_text) > 30000 then
    raise exception 'Lich su dong ho dai qua 30000 ky tu';
  end if;
  select h.noi_dung into v_last from public.family_history h order by h.id desc limit 1;
  if (found and v_last.noi_dung = v_text) or (not found and v_text = '') then
    return public.family_history();
  end if;
  insert into public.family_history (noi_dung, luu_boi)
  values (v_text, coalesce(nullif(public.my_display_name(), ''), 'Admin'))
  returning * into v_row;
  delete from public.family_history h
   where h.id not in (select h2.id from public.family_history h2 order by h2.id desc limit 30);
  return jsonb_build_object('id', v_row.id, 'noi_dung', v_row.noi_dung,
                            'luu_boi', v_row.luu_boi, 'luu_luc', v_row.luu_luc);
end;
$$;

-- 5.11 Sự kiện & Album (bảng family_events, event_photos).
-- Quyền:
--   tạo sự kiện      : Admin, trưởng chi.
--   sửa, xóa sự kiện : Admin; trưởng chi với sự kiện mình tạo (xóa khi đã
--                      hết ảnh, vì ảnh của người khác chỉ Admin xóa).
--   tải ảnh          : Admin, trưởng chi (hiện ngay); Thành viên (chờ duyệt);
--                      tài khoản dùng chung không tải.
--   duyệt ảnh chờ    : Admin; trưởng chi khi người gửi thuộc chi mình.
--   sửa, xóa một ảnh : Admin; người tải (Thành viên chỉ khi ảnh còn chờ
--                      duyệt); người được duyệt (khi ảnh còn chờ duyệt).
create or replace function public.event_types() returns text[]
language sql immutable as $$
  select array['gio_to', 'hop_ho', 'tet', 'khanh_thanh', 'tao_mo', 'mung_tho',
               'cuoi_hoi', 'khac', 'tu_lieu']
$$;

-- Có sự kiện mang mã này (dùng trong policy kho ảnh: chỉ tải vào thư mục
-- của sự kiện có thật).
create or replace function public.family_event_exists(p_id text) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.family_events e where e.id::text = coalesce(p_id, ''))
$$;

-- Có người mang mã này trên cây (policy kho ảnh: ảnh đại diện chỉ tải vào
-- avatars/<mã người có thật>/).
create or replace function public.member_id_exists(p_id text) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.members m where m.id = coalesce(p_id, ''))
$$;

-- Được duyệt ảnh do người này gửi (p_member_id = người trên cây gắn với tài
-- khoản gửi): Admin mọi ảnh; trưởng chi khi người gửi thuộc chi mình.
create or replace function public.can_review_event_photo(p_member_id text) returns boolean
language plpgsql stable security definer set search_path = public as $$
declare
  v_role text := public.my_role();
begin
  if v_role = 'admin' then
    return true;
  end if;
  return v_role = 'truong_chi'
     and coalesce(p_member_id, '') <> ''
     and public.in_my_branch(p_member_id);
end;
$$;

-- Được sửa chú thích, gắn tên, xóa ảnh này (xem bảng quyền ở trên).
create or replace function public.can_manage_event_photo(p_id uuid) returns boolean
language plpgsql stable security definer set search_path = public as $$
declare
  v_role text := public.my_role();
  v_photo public.event_photos%rowtype;
begin
  if v_role = '' or public.is_shared_account() then
    return false;
  end if;
  select * into v_photo from public.event_photos p where p.id = p_id;
  if not found then
    return false;
  end if;
  if v_role = 'admin' then
    return true;
  end if;
  if v_photo.tai_boi_uid = auth.uid()
     and (v_role = 'truong_chi' or v_photo.trang_thai = 'cho_duyet') then
    return true;
  end if;
  return v_photo.trang_thai = 'cho_duyet'
     and public.can_review_event_photo(v_photo.tai_boi_member);
end;
$$;

-- Được xóa tệp này trong thư mục su-kien/ của kho ảnh (policy kho ảnh). Tệp
-- đang gắn với ảnh: phải được sửa MỌI ảnh dùng tệp đó (can_manage_event_photo),
-- để ảnh chờ duyệt không kéo theo tệp của ảnh đã duyệt. Tệp chưa gắn với ảnh
-- nào (tải lên rồi lưu hỏng): chỉ người đã tải nó.
create or replace function public.can_delete_event_file(p_name text) returns boolean
language plpgsql stable security definer set search_path = public as $$
declare
  v_n integer;
  v_all boolean;
  v_obj jsonb;
begin
  if public.current_role_name() not in ('admin', 'member') or public.is_shared_account() then
    return false;
  end if;
  if public.my_role() = 'admin' then
    return true;
  end if;
  select count(*), coalesce(bool_and(public.can_manage_event_photo(p.id)), false)
    into v_n, v_all
    from public.event_photos p
   where p.url = p_name or (p.url_nho <> '' and p.url_nho = p_name);
  if v_n > 0 then
    return v_all;
  end if;
  -- Đọc qua to_jsonb: bản Storage mới có cột owner_id, bản cũ chỉ có owner.
  select to_jsonb(o) into v_obj from storage.objects o
   where o.bucket_id = 'gia-pha-media' and o.name = p_name;
  return v_obj is not null
     and auth.uid() is not null
     and coalesce(v_obj ->> 'owner_id', v_obj ->> 'owner', '') = auth.uid()::text;
end;
$$;

-- Tên tệp này đang được một ảnh trong album dùng (ảnh lớn hoặc ảnh nhỏ).
-- Policy tải lên của kho ảnh từ chối tên đang dùng: trước 1/2027 người gửi
-- xóa tệp lớn lúc ảnh còn chờ, đợi duyệt xong rồi tải tệp KHÁC vào đúng đường
-- dẫn cũ, thế là nội dung chưa ai duyệt hiện ra dưới ảnh đã duyệt.
create or replace function public.event_file_registered(p_name text) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.event_photos p
                  where p.url = p_name or (p.url_nho <> '' and p.url_nho = p_name))
$$;

-- Được đọc (liệt kê, lấy link ký) tệp này trong thư mục su-kien/ của kho ảnh:
-- tệp của một ảnh mà người gọi đọc được dòng event_photos (cùng điều kiện với
-- policy ep_read), hoặc tệp chưa gắn ảnh nào do chính người gọi tải lên.
-- Trước 1/2027 mọi tài khoản đã duyệt (kể cả tài khoản dùng chung) liệt kê và
-- mở được tệp của ảnh ĐANG CHỜ DUYỆT của người khác.
-- p_owner: chủ tệp, policy đọc từ chính dòng storage.objects đang xét (hàm
-- không tự tra bảng đó: lúc tải lên, dòng mới chưa hiện ra với hàm STABLE).
create or replace function public.can_read_event_file(p_name text, p_owner text) returns boolean
language plpgsql stable security definer set search_path = public as $$
declare
  v_role text := public.my_role();
  v_n integer;
  v_ok boolean;
begin
  if public.current_role_name() not in ('admin', 'member') then
    return false;
  end if;
  if v_role = 'admin' then
    return true;
  end if;
  select count(*),
         coalesce(bool_or(
           p.trang_thai = 'da_duyet'
           or (p.tai_boi_uid = auth.uid() and not public.is_shared_account())
           or (v_role = 'truong_chi' and p.tai_boi_member <> ''
               and public.in_my_branch(p.tai_boi_member))), false)
    into v_n, v_ok
    from public.event_photos p
   where p.url = p_name or (p.url_nho <> '' and p.url_nho = p_name);
  if v_n > 0 then
    return v_ok;
  end if;
  return auth.uid() is not null
     and not public.is_shared_account()
     and coalesce(p_owner, '') = auth.uid()::text;
end;
$$;

-- Hạn mức tải lên kho ảnh của một tài khoản không phải Admin: trong 24 giờ
-- gần nhất tối đa 600 tệp và 300 MB (một album 200 ảnh đã nén kèm ảnh nhỏ
-- khoảng 400 tệp, 100 MB). Trước 1/2027 không có hạn mức: một tài khoản tải
-- thẳng vào kho bao nhiêu tệp cũng được, đủ làm đầy 1 GB của gói miễn phí.
-- Policy tải lên của avatars/ và su-kien/ gọi hàm này.
create or replace function public.media_upload_quota_ok() returns boolean
language plpgsql stable security definer set search_path = public as $$
declare
  v_n bigint;
  v_bytes bigint;
begin
  if auth.uid() is null then
    return false;
  end if;
  if public.my_role() = 'admin' then
    return true;
  end if;
  -- Đọc qua to_jsonb: bảng storage.objects mỗi bản Storage một khác.
  select count(*), coalesce(sum(coalesce(nullif(x.j -> 'metadata' ->> 'size', ''), '0')::bigint), 0)
    into v_n, v_bytes
    from storage.objects o
   cross join lateral (select to_jsonb(o) as j) x
   where o.bucket_id = 'gia-pha-media'
     and coalesce(x.j ->> 'owner_id', x.j ->> 'owner', '') = auth.uid()::text
     and coalesce((x.j ->> 'created_at')::timestamptz, now()) > now() - interval '24 hours';
  return v_n < 600 and v_bytes < 300 * 1024 * 1024;
end;
$$;

-- Tạo (p_id null) hoặc sửa một sự kiện. Trả về dòng đã lưu.
create or replace function public.save_family_event(
  p_id uuid, p_loai text, p_ten text, p_ngay date, p_nam integer,
  p_dia_diem text, p_mo_ta text)
returns jsonb
language plpgsql volatile security definer set search_path = public as $$
declare
  v_role text := public.my_role();
  v_loai text := coalesce(p_loai, '');
  v_ten text := trim(coalesce(p_ten, ''));
  v_dia_diem text := trim(coalesce(p_dia_diem, ''));
  v_mo_ta text := regexp_replace(replace(coalesce(p_mo_ta, ''), E'\r\n', E'\n'), '\s+$', '');
  v_nam integer := p_nam;
  v_name text;
  v_row public.family_events%rowtype;
begin
  if v_role not in ('admin', 'truong_chi') or public.is_shared_account() then
    raise exception 'Chi Admin hoac truong chi duoc tao, sua su kien';
  end if;
  if not (v_loai = any (public.event_types())) then
    raise exception 'Loai su kien khong hop le';
  end if;
  if v_ten = '' then
    raise exception 'Phai dat ten su kien';
  end if;
  if char_length(v_ten) > 200 then
    raise exception 'Ten su kien dai qua 200 ky tu';
  end if;
  if char_length(v_dia_diem) > 300 then
    raise exception 'Dia diem dai qua 300 ky tu';
  end if;
  if char_length(v_mo_ta) > 5000 then
    raise exception 'Mo ta dai qua 5000 ky tu';
  end if;
  if p_ngay is not null then
    v_nam := extract(year from p_ngay)::integer;
  end if;
  if v_nam is not null
     and (v_nam < 1000 or v_nam > extract(year from now())::integer + 1) then
    raise exception 'Nam su kien khong hop le';
  end if;
  if v_nam is null and v_loai <> 'tu_lieu' then
    raise exception 'Phai ghi nam dien ra su kien';
  end if;
  v_name := coalesce(nullif(public.my_display_name(), ''),
                     case v_role when 'admin' then 'Admin' else 'Trưởng chi' end);

  if p_id is null then
    insert into public.family_events as e
      (loai, ten, ngay, nam, dia_diem, mo_ta, tao_boi, tao_boi_uid, sua_boi)
    values (v_loai, v_ten, p_ngay, v_nam, v_dia_diem, v_mo_ta, v_name, auth.uid(), v_name)
    returning * into v_row;
  else
    select * into v_row from public.family_events e where e.id = p_id for update;
    if not found then
      raise exception 'Khong co su kien nay';
    end if;
    if v_role <> 'admin' and v_row.tao_boi_uid is distinct from auth.uid() then
      raise exception 'Chi Admin hoac nguoi tao duoc sua su kien nay';
    end if;
    update public.family_events e
       set loai = v_loai, ten = v_ten, ngay = p_ngay, nam = v_nam,
           dia_diem = v_dia_diem, mo_ta = v_mo_ta, sua_boi = v_name, sua_luc = now()
     where e.id = p_id
    returning * into v_row;
  end if;
  return to_jsonb(v_row);
end;
$$;

-- Xóa một sự kiện và mọi ảnh của nó. Trả về các đường dẫn tệp để máy Admin
-- xóa tiếp trong kho ảnh. Trưởng chi chỉ xóa sự kiện mình tạo, khi đã hết ảnh.
create or replace function public.delete_family_event(p_id uuid) returns jsonb
language plpgsql volatile security definer set search_path = public as $$
declare
  v_role text := public.my_role();
  v_row public.family_events%rowtype;
  v_files jsonb;
begin
  if v_role not in ('admin', 'truong_chi') or public.is_shared_account() then
    raise exception 'Chi Admin hoac truong chi duoc xoa su kien';
  end if;
  select * into v_row from public.family_events e where e.id = p_id for update;
  if not found then
    raise exception 'Khong co su kien nay';
  end if;
  if v_role <> 'admin' then
    if v_row.tao_boi_uid is distinct from auth.uid() then
      raise exception 'Chi Admin hoac nguoi tao duoc xoa su kien nay';
    end if;
    if exists (select 1 from public.event_photos p where p.event_id = p_id) then
      raise exception 'Su kien con anh: xoa het anh truoc khi xoa su kien';
    end if;
  end if;
  select coalesce(jsonb_agg(f.path), '[]'::jsonb) into v_files
    from (select p.url as path from public.event_photos p where p.event_id = p_id
          union all
          select p.url_nho from public.event_photos p
           where p.event_id = p_id and p.url_nho <> '') f;
  delete from public.family_events e where e.id = p_id;
  return v_files;
end;
$$;

-- Đường dẫn tệp hợp lệ của một sự kiện: su-kien/<mã sự kiện>/<tên tệp>, và
-- tệp đã có trong kho (không nhận link ngoài: máy mọi người xem sẽ tự gọi
-- tới địa chỉ đó).
create or replace function public.valid_event_file(p_event_id uuid, p_path text) returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce(p_path, '') ~ ('^su-kien/' || p_event_id::text || '/[A-Za-z0-9._-]+$')
     and exists (select 1 from storage.objects o
                  where o.bucket_id = 'gia-pha-media' and o.name = p_path)
$$;

-- Bỏ mã trùng, mã không có trên cây; tối đa 100 người một ảnh.
create or replace function public.clean_event_people(p_ids text[]) returns text[]
language sql stable security definer set search_path = public as $$
  select coalesce(array_agg(x.id order by x.pos), '{}'::text[])
    from (select t.id, min(t.pos) as pos
            from unnest(coalesce(p_ids, '{}'::text[])) with ordinality as t(id, pos)
           where exists (select 1 from public.members m where m.id = t.id)
           group by t.id) x
$$;

-- Thêm một ảnh (tệp đã tải lên kho). Admin, trưởng chi: hiện ngay; Thành
-- viên: chờ duyệt (tối đa 200 ảnh đang chờ mỗi tài khoản).
create or replace function public.add_event_photo(
  p_event_id uuid, p_url text, p_url_nho text, p_chu_thich text, p_nguoi text[])
returns jsonb
language plpgsql volatile security definer set search_path = public as $$
declare
  v_role text := public.my_role();
  v_url text := trim(coalesce(p_url, ''));
  v_nho text := trim(coalesce(p_url_nho, ''));
  v_chu_thich text := trim(coalesce(p_chu_thich, ''));
  v_nguoi text[] := public.clean_event_people(p_nguoi);
  v_name text;
  v_direct boolean := v_role in ('admin', 'truong_chi');
  v_row public.event_photos%rowtype;
begin
  if v_role not in ('admin', 'truong_chi', 'member') then
    raise exception 'Chua dang nhap';
  end if;
  if public.is_shared_account() then
    raise exception 'Tai khoan dung chung khong tai anh len duoc';
  end if;
  if not exists (select 1 from public.family_events e where e.id = p_event_id) then
    raise exception 'Khong co su kien nay';
  end if;
  if not public.valid_event_file(p_event_id, v_url)
     or (v_nho <> '' and not public.valid_event_file(p_event_id, v_nho)) then
    raise exception 'Anh phai la file da tai len kho anh cua su kien nay';
  end if;
  if exists (select 1 from public.event_photos p where p.url = v_url or p.url_nho = v_url) then
    raise exception 'Anh nay da co trong album';
  end if;
  -- Bản nhỏ cũng phải là tệp riêng của ảnh này: không mượn tệp của ảnh khác
  -- (xóa ảnh chờ duyệt sẽ xóa luôn tệp của ảnh kia).
  if v_nho <> '' and (v_nho = v_url or exists (
       select 1 from public.event_photos p where p.url = v_nho or p.url_nho = v_nho)) then
    raise exception 'Anh nho nay da co trong album';
  end if;
  if char_length(v_chu_thich) > 500 then
    raise exception 'Chu thich dai qua 500 ky tu';
  end if;
  if cardinality(v_nguoi) > 100 then
    raise exception 'Mot anh gan toi da 100 nguoi';
  end if;
  if not v_direct
     and (select count(*) from public.event_photos p
           where p.tai_boi_uid = auth.uid() and p.trang_thai = 'cho_duyet') >= 200 then
    raise exception 'Ban da gui 200 anh dang cho duyet, hay doi duyet bot roi gui tiep';
  end if;
  v_name := coalesce(nullif(public.my_display_name(), ''),
                     case v_role when 'admin' then 'Admin'
                                 when 'truong_chi' then 'Trưởng chi'
                                 else 'Thành viên' end);
  insert into public.event_photos as p
    (event_id, url, url_nho, chu_thich, nguoi_trong_anh, trang_thai,
     tai_boi, tai_boi_uid, tai_boi_member, duyet_boi, duyet_luc)
  values (p_event_id, v_url, v_nho, v_chu_thich, v_nguoi,
          case when v_direct then 'da_duyet' else 'cho_duyet' end,
          v_name, auth.uid(), public.my_member_id(),
          case when v_direct then v_name else '' end,
          case when v_direct then now() end)
  returning * into v_row;
  return to_jsonb(v_row);
end;
$$;

-- Sửa chú thích và những người có trong ảnh.
create or replace function public.update_event_photo(
  p_id uuid, p_chu_thich text, p_nguoi text[])
returns jsonb
language plpgsql volatile security definer set search_path = public as $$
declare
  v_chu_thich text := trim(coalesce(p_chu_thich, ''));
  v_nguoi text[] := public.clean_event_people(p_nguoi);
  v_row public.event_photos%rowtype;
begin
  if not public.can_manage_event_photo(p_id) then
    raise exception 'Ban khong duoc sua anh nay';
  end if;
  if char_length(v_chu_thich) > 500 then
    raise exception 'Chu thich dai qua 500 ky tu';
  end if;
  if cardinality(v_nguoi) > 100 then
    raise exception 'Mot anh gan toi da 100 nguoi';
  end if;
  update public.event_photos p
     set chu_thich = v_chu_thich, nguoi_trong_anh = v_nguoi
   where p.id = p_id
  returning * into v_row;
  return to_jsonb(v_row);
end;
$$;

-- Duyệt một ảnh đang chờ.
create or replace function public.approve_event_photo(p_id uuid) returns jsonb
language plpgsql volatile security definer set search_path = public as $$
declare
  v_row public.event_photos%rowtype;
begin
  if public.is_shared_account() then
    raise exception 'Tai khoan dung chung khong duyet anh';
  end if;
  select * into v_row from public.event_photos p where p.id = p_id for update;
  if not found then
    raise exception 'Khong co anh nay';
  end if;
  if v_row.trang_thai <> 'cho_duyet' then
    raise exception 'Anh nay da duoc duyet';
  end if;
  if not public.can_review_event_photo(v_row.tai_boi_member) then
    raise exception 'Ban khong duoc duyet anh nay';
  end if;
  -- Tệp phải còn trong kho lúc duyệt: người gửi xóa được tệp của ảnh đang
  -- chờ, mà màn xem ảnh lấy ảnh nhỏ khi thiếu ảnh lớn nên người duyệt không
  -- thấy gì lạ. Thiếu tệp thì không duyệt (từ chối ảnh, nhờ người gửi tải lại).
  if not public.valid_event_file(v_row.event_id, v_row.url)
     or (v_row.url_nho <> '' and not public.valid_event_file(v_row.event_id, v_row.url_nho)) then
    raise exception 'Tep cua anh nay khong con trong kho, hay tu choi anh va nho nguoi gui tai lai';
  end if;
  update public.event_photos p
     set trang_thai = 'da_duyet',
         duyet_boi = coalesce(nullif(public.my_display_name(), ''),
                              case public.my_role() when 'admin' then 'Admin' else 'Trưởng chi' end),
         duyet_luc = now()
   where p.id = p_id
  returning * into v_row;
  return to_jsonb(v_row);
end;
$$;

-- Xóa một ảnh (từ chối ảnh chờ duyệt cũng là xóa). Máy người xóa phải xóa
-- tệp trong kho TRƯỚC khi gọi hàm này: policy kho ảnh chỉ cho xóa tệp khi
-- ảnh còn đó. Trả về đường dẫn tệp (để Admin dọn nốt nếu còn).
create or replace function public.delete_event_photo(p_id uuid) returns jsonb
language plpgsql volatile security definer set search_path = public as $$
declare
  v_row public.event_photos%rowtype;
begin
  if not public.can_manage_event_photo(p_id) then
    raise exception 'Ban khong duoc xoa anh nay';
  end if;
  delete from public.event_photos p where p.id = p_id returning * into v_row;
  return jsonb_build_object('url', v_row.url, 'url_nho', v_row.url_nho);
end;
$$;

-- Dung lượng kho ảnh (mọi tệp: ảnh đại diện, tư liệu, ghi âm, ảnh sự kiện),
-- để Admin biết khi gần hết chỗ. Đọc cỡ tệp qua to_jsonb vì bảng
-- storage.objects mỗi bản Storage một khác.
create or replace function public.media_storage_usage() returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  v_files bigint;
  v_bytes bigint;
begin
  if public.my_role() <> 'admin' then
    raise exception 'Chi Admin xem duoc dung luong kho anh';
  end if;
  select count(*), coalesce(sum(coalesce(nullif(to_jsonb(o) -> 'metadata' ->> 'size', ''), '0')::bigint), 0)
    into v_files, v_bytes
    from storage.objects o
   where o.bucket_id = 'gia-pha-media';
  return jsonb_build_object('so_tep', v_files, 'dung_luong', v_bytes);
end;
$$;

-- 5.12 Bàn giao và tình trạng hệ thống.
-- record_backup: bước cuối của .github/workflows/sao-luu.yml gọi (psql với
-- SUPABASE_DB_URL, hoặc khóa service). Người dùng app không gọi được. Giữ
-- 100 dòng gần nhất cho mỗi loại.
create or replace function public.record_backup(
  p_loai text, p_ket_qua text, p_dung_luong bigint default 0, p_ghi_chu text default ''
) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_system_context() then
    raise exception 'Chi may sao luu ghi duoc nhat ky sao luu';
  end if;
  if coalesce(p_loai, '') not in ('database', 'anh') or coalesce(p_ket_qua, '') not in ('ok', 'loi') then
    raise exception 'Loai hoac ket qua sao luu khong hop le';
  end if;
  insert into public.backup_log(loai, ket_qua, dung_luong, ghi_chu)
  values (p_loai, p_ket_qua, greatest(coalesce(p_dung_luong, 0), 0), left(coalesce(p_ghi_chu, ''), 500));
  delete from public.backup_log b
   where b.loai = p_loai
     and b.id not in (select k.id from public.backup_log k where k.loai = p_loai
                       order by k.luc desc, k.id desc limit 100);
end;
$$;

-- system_status: màn "Tình trạng hệ thống" của Admin. Các Admin đang hoạt
-- động (lần đăng nhập cuối), số tài khoản, lần sao lưu gần nhất và lần được
-- gần nhất của từng loại, dung lượng kho ảnh, số lỗi giao diện 7 ngày qua.
create or replace function public.system_status() returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  v_admins jsonb;
  v_counts jsonb;
  v_backup jsonb;
begin
  if public.my_role() <> 'admin' then
    raise exception 'Chi Admin xem duoc tinh trang he thong';
  end if;
  select coalesce(jsonb_agg(jsonb_build_object(
           'ho_ten', trim(a.ho_ten),
           'email', a.email,
           'ten_dang_nhap', a.ten_dang_nhap,
           'member_id', a.member_id,
           'lan_cuoi', to_jsonb(u) ->> 'last_sign_in_at',
           'la_toi', a.user_id = auth.uid())
           order by a.created_at), '[]'::jsonb)
    into v_admins
    from public.accounts a
    left join auth.users u on u.id = a.user_id
   where a.role = 'admin' and a.status = 'hoat_dong';
  select jsonb_build_object(
           'truong_chi', count(*) filter (where a.role = 'truong_chi' and a.status = 'hoat_dong'),
           'thanh_vien', count(*) filter (where a.role = 'member' and a.status = 'hoat_dong' and not a.dung_chung),
           'dung_chung', count(*) filter (where a.dung_chung and a.status = 'hoat_dong'),
           'cho_duyet', count(*) filter (where a.status = 'cho_duyet'),
           'khoa', count(*) filter (where a.status = 'khoa'))
    into v_counts
    from public.accounts a;
  select jsonb_object_agg(l.loai, jsonb_build_object(
           'gan_nhat', (select jsonb_build_object('luc', b.luc, 'ket_qua', b.ket_qua,
                                                  'dung_luong', b.dung_luong, 'ghi_chu', b.ghi_chu)
                          from public.backup_log b where b.loai = l.loai
                         order by b.luc desc, b.id desc limit 1),
           'lan_duoc', (select jsonb_build_object('luc', b.luc, 'dung_luong', b.dung_luong)
                          from public.backup_log b where b.loai = l.loai and b.ket_qua = 'ok'
                         order by b.luc desc, b.id desc limit 1)))
    into v_backup
    from (values ('database'), ('anh')) as l(loai);
  return jsonb_build_object(
    'phien_ban', public.schema_version(),
    'luc', now(),
    'admins', v_admins,
    'tai_khoan', v_counts,
    'sao_luu', v_backup,
    'kho', public.media_storage_usage(),
    'loi_7_ngay', (select count(*) from public.client_errors e
                    where e.created_at > now() - interval '7 days'),
    'so_nguoi', (select count(*) from public.members));
end;
$$;

-- 5.13 Tin hiếu hỷ (bảng family_news).
-- Quyền:
--   đăng tin   : Admin; trưởng chi (tin về người trong chi hoặc không gắn
--                người thì hiện ngay, người chi khác thì chờ duyệt); Thành
--                viên (chờ duyệt, tối đa 20 tin đang chờ); tài khoản dùng
--                chung không đăng.
--   duyệt tin  : Admin; trưởng chi khi người được nói tới hoặc người gửi
--                thuộc chi mình.
--   sửa, xóa   : Admin; người duyệt được (như trên); người đăng (Thành viên
--                chỉ khi tin còn chờ duyệt).
create or replace function public.news_types() returns text[]
language sql immutable as $$
  select array['hieu', 'sinh', 'cuoi', 'do_dat', 'khac']
$$;

create or replace function public.can_review_news(p_member_id text, p_sender_member text) returns boolean
language plpgsql stable security definer set search_path = public as $$
declare
  v_role text := public.my_role();
begin
  if v_role = 'admin' then
    return true;
  end if;
  return v_role = 'truong_chi'
     and ((coalesce(p_member_id, '') <> '' and public.in_my_branch(p_member_id))
          or (coalesce(p_sender_member, '') <> '' and public.in_my_branch(p_sender_member)));
end;
$$;

create or replace function public.can_manage_news(p_id uuid) returns boolean
language plpgsql stable security definer set search_path = public as $$
declare
  v_role text := public.my_role();
  v_row public.family_news%rowtype;
begin
  if v_role = '' or public.is_shared_account() then
    return false;
  end if;
  select * into v_row from public.family_news n where n.id = p_id;
  if not found then
    return false;
  end if;
  if v_role = 'admin' then
    return true;
  end if;
  if v_row.dang_boi_uid = auth.uid()
     and (v_role = 'truong_chi' or v_row.trang_thai = 'cho_duyet') then
    return true;
  end if;
  return public.can_review_news(v_row.member_id, v_row.dang_boi_member);
end;
$$;

-- Đăng (p_id null) hoặc sửa một tin. Trả về dòng đã lưu.
create or replace function public.save_family_news(
  p_id uuid, p_loai text, p_tieu_de text, p_noi_dung text, p_member_id text,
  p_ngay date, p_thoi_gian text, p_dia_diem text)
returns jsonb
language plpgsql volatile security definer set search_path = public as $$
declare
  v_role text := public.my_role();
  v_loai text := coalesce(p_loai, '');
  v_tieu_de text := trim(coalesce(p_tieu_de, ''));
  v_noi_dung text := regexp_replace(replace(coalesce(p_noi_dung, ''), E'\r\n', E'\n'), '\s+$', '');
  v_member text := trim(coalesce(p_member_id, ''));
  v_thoi_gian text := trim(coalesce(p_thoi_gian, ''));
  v_dia_diem text := trim(coalesce(p_dia_diem, ''));
  v_name text;
  v_direct boolean;
  v_old public.family_news%rowtype;
  v_row public.family_news%rowtype;
begin
  if v_role not in ('admin', 'truong_chi', 'member') then
    raise exception 'Chua dang nhap';
  end if;
  if public.is_shared_account() then
    raise exception 'Tai khoan dung chung khong dang tin duoc';
  end if;
  if not (v_loai = any (public.news_types())) then
    raise exception 'Loai tin khong hop le';
  end if;
  if v_tieu_de = '' then
    raise exception 'Phai co tieu de tin';
  end if;
  if char_length(v_tieu_de) > 200 then
    raise exception 'Tieu de dai qua 200 ky tu';
  end if;
  if char_length(v_noi_dung) > 3000 then
    raise exception 'Noi dung tin dai qua 3000 ky tu';
  end if;
  if char_length(v_thoi_gian) > 300 or char_length(v_dia_diem) > 300 then
    raise exception 'Thoi gian, dia diem dai qua 300 ky tu';
  end if;
  if v_member <> '' and not exists (select 1 from public.members m where m.id = v_member) then
    raise exception 'Khong co nguoi nay tren cay';
  end if;
  if p_ngay is not null
     and (p_ngay < date '1900-01-01' or p_ngay > (now() + interval '1 year')::date) then
    raise exception 'Ngay cua tin khong hop le';
  end if;
  v_name := coalesce(nullif(public.my_display_name(), ''),
                     case v_role when 'admin' then 'Admin'
                                 when 'truong_chi' then 'Trưởng chi'
                                 else 'Thành viên' end);
  v_direct := v_role = 'admin'
           or (v_role = 'truong_chi' and (v_member = '' or public.in_my_branch(v_member)));

  if p_id is null then
    if not v_direct
       and (select count(*) from public.family_news n
             where n.dang_boi_uid = auth.uid() and n.trang_thai = 'cho_duyet') >= 20 then
      raise exception 'Ban da gui 20 tin dang cho duyet, hay doi duyet bot roi gui tiep';
    end if;
    insert into public.family_news as n
      (loai, tieu_de, noi_dung, member_id, ngay, thoi_gian, dia_diem, trang_thai,
       dang_boi, dang_boi_uid, dang_boi_member, duyet_boi, duyet_luc)
    values (v_loai, v_tieu_de, v_noi_dung, v_member, p_ngay, v_thoi_gian, v_dia_diem,
            case when v_direct then 'da_duyet' else 'cho_duyet' end,
            v_name, auth.uid(), public.my_member_id(),
            case when v_direct then v_name else '' end,
            case when v_direct then now() end)
    returning * into v_row;
  else
    if not public.can_manage_news(p_id) then
      raise exception 'Ban khong duoc sua tin nay';
    end if;
    select * into v_old from public.family_news n where n.id = p_id for update;
    -- Trưởng chi không chuyển tin đã hiện sang nói về người chi khác. Giữ
    -- nguyên người được nói tới thì sửa được (tin mình đăng, tin người trong
    -- chi gửi về người chi khác).
    if v_role = 'truong_chi' and v_member <> '' and v_member is distinct from v_old.member_id
       and not public.in_my_branch(v_member)
       and not (v_old.trang_thai = 'cho_duyet' and v_old.dang_boi_uid = auth.uid()) then
      raise exception 'Nguoi nay khong thuoc chi cua ban';
    end if;
    update public.family_news n
       set loai = v_loai, tieu_de = v_tieu_de, noi_dung = v_noi_dung, member_id = v_member,
           ngay = p_ngay, thoi_gian = v_thoi_gian, dia_diem = v_dia_diem, sua_luc = now()
     where n.id = p_id
    returning * into v_row;
  end if;
  return to_jsonb(v_row);
end;
$$;

create or replace function public.approve_family_news(p_id uuid) returns jsonb
language plpgsql volatile security definer set search_path = public as $$
declare
  v_row public.family_news%rowtype;
begin
  if public.is_shared_account() then
    raise exception 'Tai khoan dung chung khong duyet tin';
  end if;
  select * into v_row from public.family_news n where n.id = p_id for update;
  if not found then
    raise exception 'Khong co tin nay';
  end if;
  if v_row.trang_thai <> 'cho_duyet' then
    raise exception 'Tin nay da duoc duyet';
  end if;
  if not public.can_review_news(v_row.member_id, v_row.dang_boi_member) then
    raise exception 'Ban khong duoc duyet tin nay';
  end if;
  -- Trưởng chi đăng tin về người chi khác thì tin chờ duyệt; người gửi là
  -- người trong chi mình nên can_review_news vẫn đúng — không tự duyệt tin
  -- của chính mình (để Admin hoặc trưởng chi bên kia duyệt).
  if v_row.dang_boi_uid = auth.uid() and public.my_role() <> 'admin' then
    raise exception 'Khong tu duyet tin minh gui';
  end if;
  update public.family_news n
     set trang_thai = 'da_duyet',
         duyet_boi = coalesce(nullif(public.my_display_name(), ''),
                              case public.my_role() when 'admin' then 'Admin' else 'Trưởng chi' end),
         duyet_luc = now()
   where n.id = p_id
  returning * into v_row;
  return to_jsonb(v_row);
end;
$$;

create or replace function public.delete_family_news(p_id uuid) returns void
language plpgsql volatile security definer set search_path = public as $$
begin
  if not public.can_manage_news(p_id) then
    raise exception 'Ban khong duoc xoa tin nay';
  end if;
  delete from public.family_news n where n.id = p_id;
end;
$$;

-- 5.14 Chuẩn bị sự kiện (bảng event_rsvp, event_tasks; cột
-- family_events.nguoi_moi_mam). Mọi sự kiện trừ album tư liệu.
--   tự báo số người : mọi tài khoản đã duyệt trừ tài khoản dùng chung.
--   ghi hộ, sửa, xóa: Admin; trưởng chi với dòng mình ghi, hoặc nhà thuộc
--                     chi mình. Người tự báo sửa, xóa dòng của mình.
--   phân công việc  : Admin, trưởng chi.
create or replace function public.event_accepts_prep(p_event_id uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.family_events e
                  where e.id = p_event_id and e.loai <> 'tu_lieu')
$$;

create or replace function public.can_manage_rsvp(p_id uuid) returns boolean
language plpgsql stable security definer set search_path = public as $$
declare
  v_role text := public.my_role();
  v_row public.event_rsvp%rowtype;
begin
  if v_role = '' or public.is_shared_account() then
    return false;
  end if;
  select * into v_row from public.event_rsvp r where r.id = p_id;
  if not found then
    return false;
  end if;
  if v_role = 'admin' or v_row.user_id = auth.uid() then
    return true;
  end if;
  return v_role = 'truong_chi'
     and (v_row.ghi_boi_uid = auth.uid()
          or (v_row.member_id <> '' and public.in_my_branch(v_row.member_id)));
end;
$$;

-- Tự báo nhà mình về dự. Người lớn và trẻ em đều 0 là báo không về (xóa dòng).
create or replace function public.rsvp_family_event(
  p_event_id uuid, p_ten text, p_nguoi_lon integer, p_tre_em integer, p_ghi_chu text)
returns jsonb
language plpgsql volatile security definer set search_path = public as $$
declare
  v_role text := public.my_role();
  v_ten text := trim(coalesce(p_ten, ''));
  v_ghi text := trim(coalesce(p_ghi_chu, ''));
  v_lon integer := coalesce(p_nguoi_lon, 0);
  v_tre integer := coalesce(p_tre_em, 0);
  v_name text;
  v_row public.event_rsvp%rowtype;
begin
  if v_role not in ('admin', 'truong_chi', 'member') then
    raise exception 'Chua dang nhap';
  end if;
  if public.is_shared_account() then
    raise exception 'Tai khoan dung chung khong bao so nguoi duoc, nho truong chi ghi ho';
  end if;
  if not public.event_accepts_prep(p_event_id) then
    raise exception 'Su kien nay khong nhan bao so nguoi';
  end if;
  if v_lon < 0 or v_lon > 500 or v_tre < 0 or v_tre > 500 then
    raise exception 'So nguoi khong hop le';
  end if;
  if char_length(v_ten) > 120 or char_length(v_ghi) > 300 then
    raise exception 'Ten hoac ghi chu dai qua';
  end if;
  v_name := coalesce(nullif(public.my_display_name(), ''), 'Thành viên');
  if v_ten = '' then
    v_ten := v_name;
  end if;
  if v_lon = 0 and v_tre = 0 then
    delete from public.event_rsvp r where r.event_id = p_event_id and r.user_id = auth.uid();
    return null;
  end if;
  insert into public.event_rsvp as r
    (event_id, user_id, ten, member_id, nguoi_lon, tre_em, ghi_chu, ghi_boi, ghi_boi_uid)
  values (p_event_id, auth.uid(), v_ten, public.my_member_id(), v_lon, v_tre, v_ghi, v_name, auth.uid())
  on conflict (event_id, user_id) where user_id is not null do update
    set ten = excluded.ten, member_id = excluded.member_id,
        nguoi_lon = excluded.nguoi_lon, tre_em = excluded.tre_em, ghi_chu = excluded.ghi_chu,
        ghi_boi = excluded.ghi_boi, ghi_boi_uid = excluded.ghi_boi_uid, luc = now()
  returning * into v_row;
  return to_jsonb(v_row);
end;
$$;

-- Admin, trưởng chi ghi hộ (p_id null) hoặc sửa một dòng báo số người.
create or replace function public.save_event_rsvp(
  p_id uuid, p_event_id uuid, p_ten text, p_member_id text,
  p_nguoi_lon integer, p_tre_em integer, p_ghi_chu text)
returns jsonb
language plpgsql volatile security definer set search_path = public as $$
declare
  v_role text := public.my_role();
  v_ten text := trim(coalesce(p_ten, ''));
  v_member text := trim(coalesce(p_member_id, ''));
  v_ghi text := trim(coalesce(p_ghi_chu, ''));
  v_lon integer := coalesce(p_nguoi_lon, 0);
  v_tre integer := coalesce(p_tre_em, 0);
  v_name text;
  v_row public.event_rsvp%rowtype;
begin
  if p_id is null then
    if v_role not in ('admin', 'truong_chi') or public.is_shared_account() then
      raise exception 'Chi Admin hoac truong chi ghi ho so nguoi';
    end if;
    if not public.event_accepts_prep(p_event_id) then
      raise exception 'Su kien nay khong nhan bao so nguoi';
    end if;
  elsif not public.can_manage_rsvp(p_id) then
    raise exception 'Ban khong duoc sua dong nay';
  end if;
  if v_ten = '' then
    raise exception 'Phai ghi ten nha bao so nguoi';
  end if;
  if char_length(v_ten) > 120 or char_length(v_ghi) > 300 then
    raise exception 'Ten hoac ghi chu dai qua';
  end if;
  if v_lon < 0 or v_lon > 500 or v_tre < 0 or v_tre > 500 or v_lon + v_tre = 0 then
    raise exception 'So nguoi khong hop le';
  end if;
  if v_member <> '' and not exists (select 1 from public.members m where m.id = v_member) then
    raise exception 'Khong co nguoi nay tren cay';
  end if;
  if v_role = 'truong_chi' and v_member <> '' and not public.in_my_branch(v_member) then
    raise exception 'Nguoi nay khong thuoc chi cua ban';
  end if;
  v_name := coalesce(nullif(public.my_display_name(), ''),
                     case v_role when 'admin' then 'Admin' when 'truong_chi' then 'Trưởng chi' else 'Thành viên' end);
  if p_id is null then
    if (select count(*) from public.event_rsvp r where r.event_id = p_event_id) >= 1000 then
      raise exception 'Su kien da co 1000 dong bao so nguoi';
    end if;
    insert into public.event_rsvp as r
      (event_id, user_id, ten, member_id, nguoi_lon, tre_em, ghi_chu, ghi_boi, ghi_boi_uid)
    values (p_event_id, null, v_ten, v_member, v_lon, v_tre, v_ghi, v_name, auth.uid())
    returning * into v_row;
  else
    update public.event_rsvp r
       set ten = v_ten,
           member_id = case when r.user_id is null then v_member else r.member_id end,
           nguoi_lon = v_lon, tre_em = v_tre, ghi_chu = v_ghi,
           ghi_boi = v_name, ghi_boi_uid = case when r.user_id is null then auth.uid() else r.ghi_boi_uid end,
           luc = now()
     where r.id = p_id
    returning * into v_row;
  end if;
  return to_jsonb(v_row);
end;
$$;

create or replace function public.delete_event_rsvp(p_id uuid) returns void
language plpgsql volatile security definer set search_path = public as $$
begin
  if not public.can_manage_rsvp(p_id) then
    raise exception 'Ban khong duoc xoa dong nay';
  end if;
  delete from public.event_rsvp r where r.id = p_id;
end;
$$;

-- Thêm (p_id null) hoặc sửa một việc cần làm. Tối đa 100 việc mỗi sự kiện.
create or replace function public.save_event_task(
  p_id uuid, p_event_id uuid, p_viec text, p_phu_trach text, p_ghi_chu text, p_xong boolean)
returns jsonb
language plpgsql volatile security definer set search_path = public as $$
declare
  v_role text := public.my_role();
  v_viec text := trim(coalesce(p_viec, ''));
  v_phu_trach text := trim(coalesce(p_phu_trach, ''));
  v_ghi text := trim(coalesce(p_ghi_chu, ''));
  v_name text;
  v_row public.event_tasks%rowtype;
begin
  if v_role not in ('admin', 'truong_chi') or public.is_shared_account() then
    raise exception 'Chi Admin hoac truong chi duoc phan cong viec';
  end if;
  if v_viec = '' then
    raise exception 'Phai ghi ten viec';
  end if;
  if char_length(v_viec) > 200 or char_length(v_phu_trach) > 200 or char_length(v_ghi) > 500 then
    raise exception 'Ten viec, nguoi phu trach hoac ghi chu dai qua';
  end if;
  v_name := coalesce(nullif(public.my_display_name(), ''),
                     case v_role when 'admin' then 'Admin' else 'Trưởng chi' end);
  if p_id is null then
    if not public.event_accepts_prep(p_event_id) then
      raise exception 'Su kien nay khong nhan phan cong';
    end if;
    if (select count(*) from public.event_tasks t where t.event_id = p_event_id) >= 100 then
      raise exception 'Moi su kien toi da 100 viec';
    end if;
    insert into public.event_tasks as t (event_id, thu_tu, viec, phu_trach, ghi_chu, xong, sua_boi)
    values (p_event_id,
            coalesce((select max(t2.thu_tu) from public.event_tasks t2 where t2.event_id = p_event_id), 0) + 1,
            v_viec, v_phu_trach, v_ghi, coalesce(p_xong, false), v_name)
    returning * into v_row;
  else
    update public.event_tasks t
       set viec = v_viec, phu_trach = v_phu_trach, ghi_chu = v_ghi,
           xong = coalesce(p_xong, false), sua_boi = v_name, sua_luc = now()
     where t.id = p_id
    returning * into v_row;
    if not found then
      raise exception 'Khong co viec nay';
    end if;
  end if;
  return to_jsonb(v_row);
end;
$$;

create or replace function public.delete_event_task(p_id uuid) returns void
language plpgsql volatile security definer set search_path = public as $$
begin
  if public.my_role() not in ('admin', 'truong_chi') or public.is_shared_account() then
    raise exception 'Chi Admin hoac truong chi duoc phan cong viec';
  end if;
  delete from public.event_tasks t where t.id = p_id;
end;
$$;

create or replace function public.set_event_meal_size(p_event_id uuid, p_nguoi integer) returns jsonb
language plpgsql volatile security definer set search_path = public as $$
declare
  v_row public.family_events%rowtype;
begin
  if public.my_role() not in ('admin', 'truong_chi') or public.is_shared_account() then
    raise exception 'Chi Admin hoac truong chi doi so nguoi mot mam';
  end if;
  if p_nguoi is null or p_nguoi < 2 or p_nguoi > 20 then
    raise exception 'So nguoi mot mam phai tu 2 den 20';
  end if;
  update public.family_events e set nguoi_moi_mam = p_nguoi
   where e.id = p_event_id and e.loai <> 'tu_lieu'
  returning * into v_row;
  if not found then
    raise exception 'Khong co su kien nay';
  end if;
  return to_jsonb(v_row);
end;
$$;

-- 5.15 Ảnh mộ phần (cột member_graves.anh). Admin; trưởng chi với người trong
-- chi. Tệp tải lên kho trước (<mã người>/mo-<tên tệp>), rồi gọi hàm này với
-- cả danh sách ảnh muốn giữ (tối đa 6). Ảnh mới phải có trong kho; ảnh bỏ ra
-- thì máy người sửa xóa tệp SAU khi hàm chạy xong.
create or replace function public.set_grave_photos(p_member_id text, p_anh text[]) returns jsonb
language plpgsql volatile security definer set search_path = public as $$
declare
  v_role text := public.my_role();
  v_id text := coalesce(p_member_id, '');
  v_prefix text := coalesce(p_member_id, '') || '/mo-';
  v_anh text[];
  v_old text[];
  v_exists boolean;
  v_name text;
  v_out jsonb;
begin
  if v_role not in ('admin', 'truong_chi') then
    raise exception 'Chi Admin hoac truong chi duoc sua anh mo';
  end if;
  if not exists (select 1 from public.members where id = v_id) then
    raise exception 'Khong co nguoi nay';
  end if;
  if v_role = 'truong_chi' and not public.in_my_branch(v_id) then
    raise exception 'Nguoi nay khong thuoc chi cua ban';
  end if;
  select coalesce(array_agg(x.p order by x.pos), '{}'::text[]) into v_anh
    from (select t.p, min(t.pos) as pos
            from unnest(coalesce(p_anh, '{}'::text[])) with ordinality as t(p, pos)
           where coalesce(t.p, '') <> ''
           group by t.p) x;
  if cardinality(v_anh) > 6 then
    raise exception 'Moi mo toi da 6 anh';
  end if;
  select exists (select 1 from public.member_graves g where g.member_id = v_id) into v_exists;
  select g.anh into v_old from public.member_graves g where g.member_id = v_id;
  v_old := coalesce(v_old, '{}'::text[]);
  if exists (select 1 from unnest(v_anh) a
              where left(a, length(v_prefix)) <> v_prefix
                 or substr(a, length(v_prefix) + 1) !~ '^[A-Za-z0-9._-]+$'
                 or (not (a = any (v_old))
                     and not exists (select 1 from storage.objects o
                                      where o.bucket_id = 'gia-pha-media' and o.name = a))) then
    raise exception 'Anh mo phai la file da tai len kho anh cua nguoi nay';
  end if;
  v_name := coalesce(nullif(public.my_display_name(), ''),
                     case v_role when 'admin' then 'Admin' else 'Trưởng chi' end);
  if not v_exists then
    if cardinality(v_anh) = 0 then
      return null;
    end if;
    insert into public.member_graves as g (member_id, anh, updated_by, updated_at)
    values (v_id, v_anh, v_name, now())
    returning to_jsonb(g) into v_out;
  else
    update public.member_graves g
       set anh = v_anh, updated_by = v_name, updated_at = now()
     where g.member_id = v_id
    returning to_jsonb(g) into v_out;
    if cardinality(v_anh) = 0 and v_out ->> 'noi_an_tang' = '' and v_out ->> 'vi_tri' = ''
       and v_out ->> 'ghi_chu' = '' then
      delete from public.member_graves g where g.member_id = v_id;
      v_out := null;
    end if;
  end if;
  if v_old is distinct from v_anh then
    insert into public.member_changes(member_id, field, old_value, new_value, changed_by, source)
    values (v_id, 'mo_anh', cardinality(v_old) || ' ảnh', cardinality(v_anh) || ' ảnh',
            v_name, 'mo_phan-' || v_role);
  end if;
  return v_out;
end;
$$;

-- 5.16 Tộc ước (bảng clan_rules). Mọi người đã duyệt đọc; Admin sửa.
create or replace function public.clan_rules() returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  v_out jsonb;
begin
  if public.current_role_name() not in ('admin', 'member') then
    return null;
  end if;
  select jsonb_build_object('id', r.id, 'noi_dung', r.noi_dung, 'thong_qua', r.thong_qua,
                            'luu_boi', r.luu_boi, 'luu_luc', r.luu_luc)
    into v_out
    from public.clan_rules r
   order by r.id desc
   limit 1;
  return coalesce(v_out, jsonb_build_object('id', null, 'noi_dung', '', 'thong_qua', '',
                                            'luu_boi', '', 'luu_luc', null));
end;
$$;

create or replace function public.clan_rules_versions() returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if public.my_role() <> 'admin' then
    raise exception 'Chi Admin xem duoc cac ban da luu cua toc uoc';
  end if;
  return coalesce(
    (select jsonb_agg(jsonb_build_object('id', r.id, 'noi_dung', r.noi_dung, 'thong_qua', r.thong_qua,
                                         'luu_boi', r.luu_boi, 'luu_luc', r.luu_luc)
                      order by r.id desc)
       from public.clan_rules r),
    '[]'::jsonb);
end;
$$;

-- Admin lưu tộc ước: thêm một bản, giữ 30 bản. Tối đa 20.000 ký tự; dòng
-- "thông qua" (họp họ ngày nào) tối đa 300 ký tự.
create or replace function public.save_clan_rules(p_noi_dung text, p_thong_qua text) returns jsonb
language plpgsql volatile security definer set search_path = public as $$
declare
  v_text text := regexp_replace(replace(coalesce(p_noi_dung, ''), E'\r\n', E'\n'), '\s+$', '');
  v_tq text := trim(coalesce(p_thong_qua, ''));
  v_last record;
  v_row public.clan_rules;
begin
  if public.my_role() <> 'admin' then
    raise exception 'Chi Admin duoc sua toc uoc';
  end if;
  if char_length(v_text) > 20000 then
    raise exception 'Toc uoc dai qua 20000 ky tu';
  end if;
  if char_length(v_tq) > 300 then
    raise exception 'Dong thong qua dai qua 300 ky tu';
  end if;
  select r.noi_dung, r.thong_qua into v_last from public.clan_rules r order by r.id desc limit 1;
  if (found and v_last.noi_dung = v_text and v_last.thong_qua = v_tq)
     or (not found and v_text = '' and v_tq = '') then
    return public.clan_rules();
  end if;
  insert into public.clan_rules (noi_dung, thong_qua, luu_boi)
  values (v_text, v_tq, coalesce(nullif(public.my_display_name(), ''), 'Admin'))
  returning * into v_row;
  delete from public.clan_rules r
   where r.id not in (select r2.id from public.clan_rules r2 order by r2.id desc limit 30);
  return jsonb_build_object('id', v_row.id, 'noi_dung', v_row.noi_dung, 'thong_qua', v_row.thong_qua,
                            'luu_boi', v_row.luu_boi, 'luu_luc', v_row.luu_luc);
end;
$$;

-- 5.17 Thắp hương tưởng niệm (bảng memorial_incense).
--   xem        : mọi người đã duyệt (số nén hương, 30 lời tưởng nhớ mới nhất).
--   thắp hương : Admin, trưởng chi, Thành viên, trừ tài khoản dùng chung;
--                chỉ cho người đã mất trên cây; mỗi người một nén mỗi ngày
--                (thắp lại trong ngày thì sửa lời), tối đa 100 nén mỗi ngày.
--   xóa lời    : người viết; Admin; trưởng chi với người đã mất trong chi.
--                Chỉ xóa lời, nén hương vẫn tính.
create or replace function public.incense_today() returns date
language sql stable set search_path = public as $$
  select ((now() at time zone 'UTC') + interval '7 hours')::date
$$;

create or replace function public.memorial_incense(p_member_id text) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  v_role text := public.my_role();
  v_id text := trim(coalesce(p_member_id, ''));
  v_today date := public.incense_today();
  v_shared boolean := public.is_shared_account();
  v_mod boolean;
  v_mine public.memorial_incense%rowtype;
begin
  if public.current_role_name() not in ('admin', 'member') then
    return null;
  end if;
  v_mod := v_role = 'admin' or (v_role = 'truong_chi' and public.in_my_branch(v_id));
  select * into v_mine from public.memorial_incense i
   where i.member_id = v_id and i.boi_uid = auth.uid() and i.ngay = v_today;
  return jsonb_build_object(
    'tong', (select count(*) from public.memorial_incense i where i.member_id = v_id),
    'hom_nay', (select count(*) from public.memorial_incense i
                 where i.member_id = v_id and i.ngay = v_today),
    'da_thap', v_mine.id is not null,
    'loi_cua_toi', coalesce(v_mine.loi, ''),
    'loi', coalesce(
      (select jsonb_agg(jsonb_build_object(
                'id', x.id, 'loi', x.loi, 'boi', x.boi, 'luc', x.luc,
                'xoa_duoc', v_mod or (x.boi_uid = auth.uid() and not v_shared))
              order by x.luc desc)
         from (select * from public.memorial_incense i
                where i.member_id = v_id and i.loi <> ''
                order by i.luc desc limit 30) x),
      '[]'::jsonb));
end;
$$;

-- Thắp một nén hương (kèm lời, có thể trống). Trả về như memorial_incense().
create or replace function public.light_incense(p_member_id text, p_loi text) returns jsonb
language plpgsql volatile security definer set search_path = public as $$
declare
  v_role text := public.my_role();
  v_id text := trim(coalesce(p_member_id, ''));
  v_loi text := trim(regexp_replace(coalesce(p_loi, ''), '\s+', ' ', 'g'));
  v_today date := public.incense_today();
begin
  if v_role not in ('admin', 'truong_chi', 'member') then
    raise exception 'Chua dang nhap';
  end if;
  if public.is_shared_account() then
    raise exception 'Tai khoan dung chung khong thap huong duoc';
  end if;
  if not exists (select 1 from public.members m where m.id = v_id and m.trang_thai = 'da_mat') then
    raise exception 'Chi thap huong cho nguoi da khuat tren cay';
  end if;
  if char_length(v_loi) > 200 then
    raise exception 'Loi tuong nho dai qua 200 ky tu';
  end if;
  if exists (select 1 from public.memorial_incense i
              where i.member_id = v_id and i.boi_uid = auth.uid() and i.ngay = v_today) then
    if v_loi <> '' then
      update public.memorial_incense i set loi = v_loi
       where i.member_id = v_id and i.boi_uid = auth.uid() and i.ngay = v_today;
    end if;
  else
    if (select count(*) from public.memorial_incense i
         where i.boi_uid = auth.uid() and i.ngay = v_today) >= 100 then
      raise exception 'Hom nay ban da thap 100 nen huong, mai thap tiep';
    end if;
    insert into public.memorial_incense (member_id, ngay, loi, boi, boi_uid, boi_member)
    values (v_id, v_today, v_loi,
            coalesce(nullif(public.my_display_name(), ''), 'Con cháu'),
            auth.uid(), public.my_member_id())
    on conflict (member_id, boi_uid, ngay) do nothing;
  end if;
  return public.memorial_incense(v_id);
end;
$$;

-- Xóa lời tưởng nhớ (nén hương vẫn tính). Trả về như memorial_incense().
create or replace function public.clear_incense_message(p_id uuid) returns jsonb
language plpgsql volatile security definer set search_path = public as $$
declare
  v_role text := public.my_role();
  v_row public.memorial_incense%rowtype;
begin
  select * into v_row from public.memorial_incense i where i.id = p_id;
  if not found then
    raise exception 'Khong co loi tuong nho nay';
  end if;
  if not (v_role = 'admin'
          or (v_role = 'truong_chi' and public.in_my_branch(v_row.member_id))
          or (v_role in ('truong_chi', 'member') and v_row.boi_uid = auth.uid()
              and not public.is_shared_account())) then
    raise exception 'Ban khong duoc xoa loi nay';
  end if;
  update public.memorial_incense i set loi = '' where i.id = p_id;
  return public.memorial_incense(v_row.member_id);
end;
$$;

-- 5.18 Phiếu soát gia phả (bảng clan_questions, clan_answers).
--   đặt, sửa, chốt, xóa câu hỏi: Admin.
--   góp ý: mọi tài khoản đã duyệt; tài khoản dùng chung phải gõ tên.
--   xóa góp ý: Admin; người gửi (trừ tài khoản dùng chung).

-- Thêm hoặc sửa nhiều câu một lần (theo ma; ma trống thì tạo câu mới). Không
-- đụng tới trạng thái, kết luận và các góp ý đã có. Trả về số câu đã lưu.
create or replace function public.save_clan_questions(p_rows jsonb) returns integer
language plpgsql volatile security definer set search_path = public as $$
declare
  r jsonb;
  v_n integer := 0;
  v_ma text;
  v_cau text;
  v_goi_y text[];
  v_ids text[];
begin
  if public.my_role() <> 'admin' or public.is_shared_account() then
    raise exception 'Chi Admin dat cau hoi';
  end if;
  if jsonb_typeof(p_rows) is distinct from 'array' then
    raise exception 'Tep cau hoi khong dung dang';
  end if;
  if jsonb_array_length(p_rows) > 300 then
    raise exception 'Moi lan luu toi da 300 cau hoi';
  end if;
  for r in select value from jsonb_array_elements(p_rows) loop
    v_ma := trim(coalesce(r ->> 'ma', ''));
    v_cau := trim(coalesce(r ->> 'cau_hoi', ''));
    if v_cau = '' then
      raise exception 'Phai co cau hoi';
    end if;
    if char_length(v_cau) > 300 or char_length(coalesce(r ->> 'chi_tiet', '')) > 2000
       or char_length(coalesce(r ->> 'dang_ghi', '')) > 500
       or char_length(coalesce(r ->> 'nhom', '')) > 100 or char_length(v_ma) > 60 then
      raise exception 'Cau hoi dai qua muc cho phep: %', left(v_cau, 60);
    end if;
    v_goi_y := array(select trim(x) from jsonb_array_elements_text(
                       case when jsonb_typeof(r -> 'goi_y') = 'array' then r -> 'goi_y' else '[]'::jsonb end) x
                      where trim(x) <> '');
    v_ids := array(select distinct trim(x) from jsonb_array_elements_text(
                     case when jsonb_typeof(r -> 'member_ids') = 'array' then r -> 'member_ids' else '[]'::jsonb end) x
                    where trim(x) <> '');
    if cardinality(v_goi_y) > 8 or exists (select 1 from unnest(v_goi_y) g where char_length(g) > 200) then
      raise exception 'Toi da 8 goi y, moi goi y 200 ky tu: %', left(v_cau, 60);
    end if;
    if cardinality(v_ids) > 30 then
      raise exception 'Moi cau hoi gan toi da 30 nguoi: %', left(v_cau, 60);
    end if;
    if exists (select 1 from unnest(v_ids) i
                where not exists (select 1 from public.members m where m.id = i)) then
      raise exception 'Co nguoi khong con tren cay o cau: %', left(v_cau, 60);
    end if;
    insert into public.clan_questions as q
      (ma, nhom, cau_hoi, chi_tiet, dang_ghi, goi_y, member_ids, thu_tu)
    values (coalesce(nullif(v_ma, ''), gen_random_uuid()::text), trim(coalesce(r ->> 'nhom', '')), v_cau,
            trim(coalesce(r ->> 'chi_tiet', '')), trim(coalesce(r ->> 'dang_ghi', '')), v_goi_y, v_ids,
            case when coalesce(r ->> 'thu_tu', '') ~ '^\d{1,6}$' then (r ->> 'thu_tu')::integer
                 else (select coalesce(max(thu_tu), 0) + 1 from public.clan_questions) end)
    on conflict (ma) do update
      set nhom = excluded.nhom, cau_hoi = excluded.cau_hoi, chi_tiet = excluded.chi_tiet,
          dang_ghi = excluded.dang_ghi, goi_y = excluded.goi_y, member_ids = excluded.member_ids,
          thu_tu = excluded.thu_tu, sua_luc = now();
    v_n := v_n + 1;
  end loop;
  return v_n;
end;
$$;

-- Chốt câu hỏi kèm kết luận (p_chot = true) hoặc mở lại để hỏi tiếp.
create or replace function public.close_clan_question(p_id uuid, p_chot boolean, p_ket_luan text) returns void
language plpgsql volatile security definer set search_path = public as $$
declare
  v_kl text := trim(coalesce(p_ket_luan, ''));
begin
  if public.my_role() <> 'admin' or public.is_shared_account() then
    raise exception 'Chi Admin chot cau hoi';
  end if;
  if p_chot and v_kl = '' then
    raise exception 'Phai ghi ket luan';
  end if;
  if char_length(v_kl) > 1000 then
    raise exception 'Ket luan dai qua 1000 ky tu';
  end if;
  update public.clan_questions q
     set trang_thai = case when p_chot then 'da_chot' else 'dang_hoi' end,
         ket_luan = case when p_chot then v_kl else '' end,
         chot_boi = case when p_chot then coalesce(nullif(public.my_display_name(), ''), 'Admin') else '' end,
         chot_luc = case when p_chot then now() end,
         sua_luc = now()
   where q.id = p_id;
  if not found then
    raise exception 'Khong co cau hoi nay';
  end if;
end;
$$;

create or replace function public.delete_clan_question(p_id uuid) returns void
language plpgsql volatile security definer set search_path = public as $$
begin
  if public.my_role() <> 'admin' or public.is_shared_account() then
    raise exception 'Chi Admin xoa cau hoi';
  end if;
  delete from public.clan_questions q where q.id = p_id;
end;
$$;

create or replace function public.add_clan_answer(p_question_id uuid, p_noi_dung text, p_nguon text, p_ten text)
returns jsonb
language plpgsql volatile security definer set search_path = public as $$
declare
  v_shared boolean := public.is_shared_account();
  v_nd text := trim(replace(coalesce(p_noi_dung, ''), E'\r\n', E'\n'));
  v_nguon text := trim(coalesce(p_nguon, ''));
  v_ten text := trim(regexp_replace(coalesce(p_ten, ''), '\s+', ' ', 'g'));
  v_tt text;
  v_row public.clan_answers%rowtype;
begin
  if public.my_role() not in ('admin', 'truong_chi', 'member') then
    raise exception 'Chua dang nhap';
  end if;
  -- Khóa dòng câu hỏi: không góp ý lọt vào lúc Admin đang chốt, xóa.
  select q.trang_thai into v_tt from public.clan_questions q where q.id = p_question_id for update;
  if not found then
    raise exception 'Khong co cau hoi nay';
  end if;
  if v_tt = 'da_chot' then
    raise exception 'Cau hoi nay da chot';
  end if;
  if v_nd = '' then
    raise exception 'Phai ghi noi dung gop y';
  end if;
  if char_length(v_nd) > 2000 or char_length(v_nguon) > 300 then
    raise exception 'Gop y dai qua muc cho phep';
  end if;
  -- Tài khoản riêng: tên theo tài khoản, không gõ tên người khác.
  if not v_shared then
    v_ten := coalesce(nullif(public.my_display_name(), ''), nullif(v_ten, ''), 'Thành viên');
  end if;
  if char_length(v_ten) < 2 or char_length(v_ten) > 80 then
    raise exception 'Phai ghi ho ten nguoi gop y';
  end if;
  if (select count(*) from public.clan_answers a where a.question_id = p_question_id) >= 200 then
    raise exception 'Cau hoi nay da du 200 gop y';
  end if;
  -- Tài khoản dùng chung có nhiều người dùng cùng lúc nên mức cao hơn.
  if (select count(*) from public.clan_answers a
       where a.boi_uid = auth.uid() and a.luc > now() - interval '1 hour')
     >= (case when v_shared then 200 else 60 end) then
    raise exception 'Gui qua nhieu gop y trong mot gio';
  end if;
  insert into public.clan_answers (question_id, noi_dung, nguon, ten, boi_uid, dung_chung)
  values (p_question_id, v_nd, v_nguon, v_ten, auth.uid(), v_shared)
  returning * into v_row;
  return to_jsonb(v_row);
end;
$$;

create or replace function public.delete_clan_answer(p_id uuid) returns void
language plpgsql volatile security definer set search_path = public as $$
declare
  v_role text := public.my_role();
begin
  if public.is_shared_account() or v_role = '' or not exists (
       select 1 from public.clan_answers a
        where a.id = p_id and (v_role = 'admin' or a.boi_uid = auth.uid())) then
    raise exception 'Ban khong duoc xoa gop y nay';
  end if;
  delete from public.clan_answers a where a.id = p_id;
end;
$$;

-- 5.19 Danh sách thắp hương, mừng, công đức (bảng gift_lists). Mọi người đã
-- duyệt đọc; Admin sửa.
create or replace function public.gift_lists() returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if public.current_role_name() not in ('admin', 'member') then
    return null;
  end if;
  return coalesce(
    (select jsonb_agg(jsonb_build_object(
              'id', g.id, 'tieu_de', g.tieu_de, 'ngay', g.ngay, 'ghi_chu', g.ghi_chu,
              'dong', g.dong, 'phien_ban', g.phien_ban,
              'luu_boi', g.luu_boi, 'luu_luc', g.luu_luc)
            order by g.ngay desc nulls last, g.tao_luc desc)
       from public.gift_lists g),
    '[]'::jsonb);
end;
$$;

-- Lưu cả danh sách (p_id null = tạo mới). p_phien_ban: phiên bản lúc mở ra
-- sửa; khác bản trên máy chủ thì từ chối. Trả về như gift_lists().
create or replace function public.save_gift_list(
  p_id uuid, p_phien_ban integer, p_tieu_de text, p_ngay date, p_ghi_chu text, p_dong jsonb
) returns jsonb
language plpgsql volatile security definer set search_path = public as $$
declare
  v_tieu_de text := trim(coalesce(p_tieu_de, ''));
  v_ghi_chu text := trim(coalesce(p_ghi_chu, ''));
  v_boi text;
  v_phien_ban integer;
  v_dong jsonb := '[]'::jsonb;
  r record;
  v_tien numeric;
begin
  if public.my_role() <> 'admin' then
    raise exception 'Chi Admin duoc sua danh sach thap huong';
  end if;
  if v_tieu_de = '' or char_length(v_tieu_de) > 200 then
    raise exception 'Ten danh sach phai co tu 1 den 200 ky tu';
  end if;
  if char_length(v_ghi_chu) > 2000 then
    raise exception 'Ghi chu danh sach dai qua 2000 ky tu';
  end if;
  if p_dong is null or jsonb_typeof(p_dong) <> 'array' then
    raise exception 'Danh sach khong dung dang';
  end if;
  if jsonb_array_length(p_dong) > 2000 then
    raise exception 'Danh sach qua 2000 dong';
  end if;
  for r in select t.d, t.stt from jsonb_array_elements(p_dong) with ordinality as t(d, stt) order by t.stt loop
    if jsonb_typeof(r.d) <> 'object' or trim(coalesce(r.d ->> 'ten', '')) = '' then
      raise exception 'Dong % chua co ten', r.stt;
    end if;
    if char_length(r.d ->> 'ten') > 200
       or char_length(coalesce(r.d ->> 'dia_chi', '')) > 200
       or char_length(coalesce(r.d ->> 'hien_vat', '')) > 300
       or char_length(coalesce(r.d ->> 'ghi_chu', '')) > 300 then
      raise exception 'Dong % co o chu dai qua', r.stt;
    end if;
    if coalesce(r.d ->> 'so_tien', '0') !~ '^[0-9]{1,12}$' then
      raise exception 'Dong % so tien khong dung', r.stt;
    end if;
    v_tien := coalesce(r.d ->> 'so_tien', '0')::numeric;
    v_dong := v_dong || jsonb_build_array(jsonb_build_object(
      'ten', trim(r.d ->> 'ten'),
      'dia_chi', trim(coalesce(r.d ->> 'dia_chi', '')),
      'so_tien', v_tien,
      'hien_vat', trim(coalesce(r.d ->> 'hien_vat', '')),
      'ghi_chu', trim(coalesce(r.d ->> 'ghi_chu', ''))));
  end loop;
  v_boi := coalesce(nullif(public.my_display_name(), ''), 'Admin');
  if p_id is null then
    insert into public.gift_lists (tieu_de, ngay, ghi_chu, dong, luu_boi)
    values (v_tieu_de, p_ngay, v_ghi_chu, v_dong, v_boi);
  else
    select g.phien_ban into v_phien_ban from public.gift_lists g where g.id = p_id for update;
    if not found then
      raise exception 'Khong tim thay danh sach thap huong';
    end if;
    if v_phien_ban is distinct from p_phien_ban then
      raise exception 'Danh sach vua duoc nguoi khac sua';
    end if;
    update public.gift_lists g
       set tieu_de = v_tieu_de, ngay = p_ngay, ghi_chu = v_ghi_chu, dong = v_dong,
           phien_ban = g.phien_ban + 1, luu_boi = v_boi, luu_luc = now()
     where g.id = p_id;
  end if;
  return public.gift_lists();
end;
$$;

create or replace function public.delete_gift_list(p_id uuid) returns jsonb
language plpgsql volatile security definer set search_path = public as $$
begin
  if public.my_role() <> 'admin' then
    raise exception 'Chi Admin duoc xoa danh sach thap huong';
  end if;
  delete from public.gift_lists g where g.id = p_id;
  if not found then
    raise exception 'Khong tim thay danh sach thap huong';
  end if;
  return public.gift_lists();
end;
$$;

-- 5.10 schema_version: số phiên bản của tệp này (năm tháng ngày). App và
-- scripts/trien-khai.mjs so với SCHEMA_VERSION trong src/schemaVersion.ts
-- để biết database đã chạy bản SQL mới chưa. Sửa tệp này thì tăng số ở cả
-- hai nơi (test kiểm hai số khớp nhau).
create or replace function public.schema_version() returns integer
language sql immutable as $$ select 20270103 $$;

-- ---------------------------------------------------------------------
-- 6. QUYỀN BẢNG + RLS
-- ---------------------------------------------------------------------
-- Chưa đăng nhập (anon): không đọc, không ghi bảng nào; chỉ gọi được
-- shared_login_email(), login_name_email(), login_names_enabled(),
-- schema_version().
-- Đã đăng nhập: quyền theo policy bên dưới.
-- Trong policy, hàm vai trò bọc trong (select ...) để Postgres tính một
-- lần cho cả câu truy vấn thay vì một lần cho mỗi dòng.

-- Gỡ mọi policy cũ trên các bảng ứng dụng rồi tạo lại.
do $$
declare r record;
begin
  for r in
    select policyname, tablename from pg_policies
    where schemaname = 'public'
      and tablename in ('members', 'pending_requests', 'app_settings', 'print_editions',
                        'member_media', 'member_stories', 'member_changes', 'exports',
                        'member_confirmations', 'accounts', 'gio_reminder_log', 'gio_reminder_log_chi',
                        'member_graves', 'client_errors', 'family_history',
                        'family_events', 'event_photos', 'backup_log', 'family_news',
                        'event_rsvp', 'event_tasks', 'clan_rules', 'memorial_incense',
                        'clan_questions', 'clan_answers', 'gift_lists')
  loop
    execute format('drop policy if exists %I on public.%I', r.policyname, r.tablename);
  end loop;
end $$;

revoke all on all tables in schema public from anon;
revoke all on all tables in schema public from authenticated;
-- Thu quyền gọi mọi hàm rồi cấp lại từng hàm ở dưới — TRỪ các hàm quy_* của
-- 101_quy_ho.sql: tệp đó tự cấp quyền; trước đây chạy lại riêng schema.sql
-- là Quỹ họ mất quyền gọi cho đến khi chạy lại 101.
do $$
declare
  f regprocedure;
begin
  for f in
    select p.oid::regprocedure
      from pg_proc p
      join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'public'
       and p.prokind in ('f', 'a', 'w')
       and p.proname not like 'quy\_%'
  loop
    execute format('revoke execute on function %s from anon, public, authenticated', f);
  end loop;
end $$;
alter default privileges in schema public revoke all on tables from anon;
alter default privileges in schema public revoke execute on functions from anon, public;

-- members: đọc mọi cột TRỪ so_dien_thoai và dia_chi (đọc qua
-- member_contacts()). Thêm cột mới vào bảng thì nhớ thêm vào danh sách này.
grant insert, update, delete on public.members to authenticated;
grant select (
  id, ho_ten, vai_tro, gioi_tinh, doi, id_bo, id_chong, thu_tu, trang_thai,
  nam_sinh, ngay_mat, ngay_gio_am, thong_tin_chong, nghe_nghiep, noi_cong_tac,
  hoc_vi, hoc_ham, giai_thuong, ghi_chu, chua_xac_minh, id_me, ten_khac,
  loai_con, id_bo_de, loai_vo,
  xac_nhan, xac_nhan_boi, xac_nhan_luc,
  last_changed_by, last_change_source, last_change_note, last_batch_id,
  last_request_id, version, updated_at
) on public.members to authenticated;
grant select, insert, update, delete on public.pending_requests to authenticated;
grant select, insert, update, delete on public.app_settings to authenticated;
grant select, insert, update, delete on public.print_editions to authenticated;
grant select, insert, update, delete on public.member_media to authenticated;
grant select, insert, update, delete on public.member_stories to authenticated;
grant select, insert, update, delete on public.member_confirmations to authenticated;
grant select, insert on public.exports to authenticated;
-- Nhật ký sửa và bảng tài khoản: app chỉ đọc (ghi qua trigger / RPC).
grant select on public.member_changes to authenticated;
grant select on public.accounts to authenticated;
-- Mộ phần: đọc thẳng bảng, ghi qua save_member_grave().
grant select on public.member_graves to authenticated;
-- Lỗi trên máy người dùng: Admin đọc và xóa, ghi qua log_client_error().
grant select, delete on public.client_errors to authenticated;
-- Sự kiện & Album: đọc thẳng bảng, ghi qua các hàm ở mục 5.11.
grant select on public.family_events to authenticated;
grant select on public.event_photos to authenticated;
-- Tin họ, báo số người, phân công: đọc thẳng bảng, ghi qua hàm (mục 5.13, 5.14).
grant select on public.family_news to authenticated;
grant select on public.event_rsvp to authenticated;
grant select on public.event_tasks to authenticated;
-- Phiếu soát: đọc thẳng bảng, ghi qua hàm (mục 5.18).
grant select on public.clan_questions to authenticated;
grant select on public.clan_answers to authenticated;
-- gio_reminder_log, gio_reminder_log_chi, backup_log: không cấp gì cho người dùng app; chỉ khóa service dùng.
-- Khóa service (các hàm /api/* trên Vercel) cần đọc/ghi mọi bảng.
do $$
begin
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    grant all on all tables in schema public to service_role;
    grant execute on all functions in schema public to service_role;
  end if;
end $$;

alter table public.members enable row level security;
create policy members_read on public.members for select to authenticated
  using ((select public.current_role_name()) in ('admin', 'member'));
create policy members_admin_write on public.members for all to authenticated
  using ((select public.current_role_name()) = 'admin')
  with check ((select public.current_role_name()) = 'admin');

alter table public.pending_requests enable row level security;
create policy pr_insert on public.pending_requests for insert to authenticated
  with check ((select public.current_role_name()) in ('admin', 'member'));
create policy pr_admin on public.pending_requests for all to authenticated
  using ((select public.current_role_name()) = 'admin')
  with check ((select public.current_role_name()) = 'admin');
-- Người gửi đọc lại đề xuất của mình; tài khoản dùng chung thì không (ai
-- có mật khẩu chung cũng đọc được đề xuất của người khác gửi cùng tài khoản).
create policy pr_read_own on public.pending_requests for select to authenticated
  using (requested_by = (select auth.uid())
         and (select public.current_role_name()) in ('admin', 'member')
         and not (select public.is_shared_account()));
-- Trưởng chi đọc và duyệt đề xuất trong chi (cùng điều kiện với hàm
-- request_in_my_branch, viết dạng tập hợp để tính phạm vi chi một lần).
create policy pr_branch_read on public.pending_requests for select to authenticated
  using ((select public.my_role()) = 'truong_chi'
         and (target_id in (select public.my_branch_ids())
              or (not exists (select 1 from public.members m
                               where m.id = pending_requests.target_id)
                  and (coalesce(changes -> 'id_bo' ->> 'new', '') in (select public.my_branch_ids())
                       or coalesce(changes -> 'id_chong' ->> 'new', '') in (select public.my_branch_ids())
                       or coalesce(changes -> 'id_me' ->> 'new', '') in (select public.my_branch_ids())))));
create policy pr_branch_decide on public.pending_requests for update to authenticated
  using ((select public.my_role()) = 'truong_chi'
         and (target_id in (select public.my_branch_ids())
              or (not exists (select 1 from public.members m
                               where m.id = pending_requests.target_id)
                  and (coalesce(changes -> 'id_bo' ->> 'new', '') in (select public.my_branch_ids())
                       or coalesce(changes -> 'id_chong' ->> 'new', '') in (select public.my_branch_ids())
                       or coalesce(changes -> 'id_me' ->> 'new', '') in (select public.my_branch_ids())))))
  with check ((select public.my_role()) = 'truong_chi'
              and public.request_in_my_branch(target_id, changes));

alter table public.member_confirmations enable row level security;
create policy mc_insert on public.member_confirmations for insert to authenticated
  with check ((select public.current_role_name()) in ('admin', 'member')
              and not (select public.is_shared_account()));
create policy mc_read on public.member_confirmations for select to authenticated
  using ((select public.current_role_name()) in ('admin', 'member'));
create policy mc_admin on public.member_confirmations for all to authenticated
  using ((select public.current_role_name()) = 'admin')
  with check ((select public.current_role_name()) = 'admin');

-- Nhật ký sửa: dòng ghi SĐT / địa chỉ (giá trị cũ và mới) chỉ người được
-- xem thông tin liên hệ của người đó mới đọc được.
alter table public.member_changes enable row level security;
create policy mch_read on public.member_changes for select to authenticated
  using ((select public.current_role_name()) in ('admin', 'member')
         and (field not in ('so_dien_thoai', 'dia_chi')
              or (select public.my_role()) = 'admin'
              or member_id = nullif((select public.my_member_id()), '')
              or ((select public.my_role()) = 'truong_chi'
                  and member_id in (select public.my_branch_ids()))));

alter table public.member_media enable row level security;
create policy mm_read on public.member_media for select to authenticated
  using ((select public.current_role_name()) in ('admin', 'member'));
create policy mm_admin on public.member_media for all to authenticated
  using ((select public.current_role_name()) = 'admin')
  with check ((select public.current_role_name()) = 'admin');

alter table public.member_stories enable row level security;
create policy ms_read on public.member_stories for select to authenticated
  using ((select public.current_role_name()) in ('admin', 'member'));
create policy ms_admin on public.member_stories for all to authenticated
  using ((select public.current_role_name()) = 'admin')
  with check ((select public.current_role_name()) = 'admin');
-- Trưởng chi ghi, sửa, xóa ký ức & lời kể của người trong chi (để kịp ghi
-- lời các cụ). Ghi âm phải nằm trong thư mục của chính người đó.
create policy ms_branch_insert on public.member_stories for insert to authenticated
  with check ((select public.my_role()) = 'truong_chi'
              and member_id in (select public.my_branch_ids())
              and (audio_url = '' or left(audio_url, length(member_id) + 7) = member_id || '/audio-'));
create policy ms_branch_update on public.member_stories for update to authenticated
  using ((select public.my_role()) = 'truong_chi'
         and member_id in (select public.my_branch_ids()))
  with check ((select public.my_role()) = 'truong_chi'
              and member_id in (select public.my_branch_ids())
              and (audio_url = '' or left(audio_url, length(member_id) + 7) = member_id || '/audio-'));
create policy ms_branch_delete on public.member_stories for delete to authenticated
  using ((select public.my_role()) = 'truong_chi'
         and member_id in (select public.my_branch_ids()));

alter table public.print_editions enable row level security;
create policy pe_read on public.print_editions for select to authenticated
  using ((select public.current_role_name()) in ('admin', 'member'));
create policy pe_admin on public.print_editions for all to authenticated
  using ((select public.current_role_name()) = 'admin')
  with check ((select public.current_role_name()) = 'admin');

alter table public.app_settings enable row level security;
create policy settings_admin on public.app_settings for all to authenticated
  using ((select public.current_role_name()) = 'admin')
  with check ((select public.current_role_name()) = 'admin');

alter table public.exports enable row level security;
create policy exports_admin on public.exports for all to authenticated
  using ((select public.current_role_name()) = 'admin')
  with check ((select public.current_role_name()) = 'admin');

alter table public.accounts enable row level security;
create policy acc_read_self on public.accounts for select to authenticated
  using (user_id = (select auth.uid()));
create policy acc_read_admin on public.accounts for select to authenticated
  using ((select public.my_role()) = 'admin');
-- Trưởng chi thấy người đang xin vào (để nhận ra con cháu chi mình) và
-- tài khoản đã gắn với người trong chi.
create policy acc_read_truong_chi on public.accounts for select to authenticated
  using ((select public.my_role()) = 'truong_chi'
         and not dung_chung
         and (status = 'cho_duyet' or member_id in (select public.my_branch_ids())));

-- Không policy nào: người dùng app không đọc/ghi được.
alter table public.gio_reminder_log enable row level security;
alter table public.gio_reminder_log_chi enable row level security;
alter table public.backup_log enable row level security;

alter table public.member_graves enable row level security;
create policy mg_read on public.member_graves for select to authenticated
  using ((select public.current_role_name()) in ('admin', 'member'));

alter table public.client_errors enable row level security;
create policy ce_admin_read on public.client_errors for select to authenticated
  using ((select public.my_role()) = 'admin');
create policy ce_admin_delete on public.client_errors for delete to authenticated
  using ((select public.my_role()) = 'admin');

-- Không policy nào: lịch sử dòng họ chỉ đọc, ghi qua hàm.
alter table public.family_history enable row level security;

-- Sự kiện: mọi người đã duyệt (kể cả tài khoản dùng chung) đọc.
alter table public.family_events enable row level security;
create policy fe_read on public.family_events for select to authenticated
  using ((select public.current_role_name()) in ('admin', 'member'));

-- Ảnh sự kiện: ảnh đã duyệt ai cũng xem; ảnh chờ duyệt chỉ người gửi, Admin
-- và trưởng chi của người gửi thấy (cùng điều kiện với can_review_event_photo).
alter table public.event_photos enable row level security;
create policy ep_read on public.event_photos for select to authenticated
  using ((select public.current_role_name()) in ('admin', 'member')
         and (trang_thai = 'da_duyet'
              or (select public.my_role()) = 'admin'
              or (tai_boi_uid = (select auth.uid()) and not (select public.is_shared_account()))
              or ((select public.my_role()) = 'truong_chi'
                  and tai_boi_member <> ''
                  and tai_boi_member in (select public.my_branch_ids()))));

-- Tin họ: tin đã duyệt ai cũng đọc; tin chờ duyệt chỉ người gửi, Admin và
-- trưởng chi duyệt được (cùng điều kiện với can_review_news).
alter table public.clan_questions enable row level security;
create policy cq_read on public.clan_questions for select to authenticated
  using ((select public.current_role_name()) in ('admin', 'member'));
alter table public.clan_answers enable row level security;
create policy ca_read on public.clan_answers for select to authenticated
  using ((select public.current_role_name()) in ('admin', 'member'));

alter table public.family_news enable row level security;
create policy fn_read on public.family_news for select to authenticated
  using ((select public.current_role_name()) in ('admin', 'member')
         and (trang_thai = 'da_duyet'
              or (select public.my_role()) = 'admin'
              or (dang_boi_uid = (select auth.uid()) and not (select public.is_shared_account()))
              or ((select public.my_role()) = 'truong_chi'
                  and ((member_id <> '' and member_id in (select public.my_branch_ids()))
                       or (dang_boi_member <> '' and dang_boi_member in (select public.my_branch_ids()))))));

-- Báo số người, phân công: mọi người đã duyệt đọc.
alter table public.event_rsvp enable row level security;
create policy er_read on public.event_rsvp for select to authenticated
  using ((select public.current_role_name()) in ('admin', 'member'));
alter table public.event_tasks enable row level security;
create policy et_read on public.event_tasks for select to authenticated
  using ((select public.current_role_name()) in ('admin', 'member'));

-- Không policy nào: tộc ước chỉ đọc, ghi qua hàm.
alter table public.clan_rules enable row level security;
-- Không policy nào: danh sách thắp hương chỉ đọc, ghi qua hàm (mục 5.19).
alter table public.gift_lists enable row level security;

-- Không policy nào: thắp hương chỉ đọc, ghi qua hàm.
alter table public.memorial_incense enable row level security;

-- Quyền gọi hàm: chỉ những hàm app cần. Hàm trigger và hàm nội bộ không
-- cấp cho ai (trigger vẫn chạy; hàm security definer gọi nhau bằng quyền
-- chủ hàm).
grant execute on function public.is_system_context() to authenticated;
grant execute on function public.my_role() to authenticated;
grant execute on function public.current_role_name() to authenticated;
grant execute on function public.is_shared_account() to authenticated;
grant execute on function public.my_display_name() to authenticated;
grant execute on function public.my_member_id() to authenticated;
grant execute on function public.my_branch_roots() to authenticated;
grant execute on function public.branch_member_ids(text[]) to authenticated;
grant execute on function public.my_branch_ids() to authenticated;
grant execute on function public.in_my_branch(text) to authenticated;
grant execute on function public.request_in_my_branch(text, jsonb) to authenticated;
grant execute on function public.can_see_contact(text) to authenticated;
grant execute on function public.my_account() to authenticated;
grant execute on function public.update_my_intro(text, text, text) to authenticated;
grant execute on function public.set_my_gio_reminder(boolean) to authenticated;
grant execute on function public.approve_account(uuid, text) to authenticated;
grant execute on function public.approve_account_with_name(uuid, text, text) to authenticated;
grant execute on function public.set_account_role(uuid, text, text[]) to authenticated;
grant execute on function public.set_account_status(uuid, text) to authenticated;
grant execute on function public.set_account_shared(uuid, boolean) to authenticated;
grant execute on function public.save_members(jsonb) to authenticated;
grant execute on function public.approve_request(text, jsonb) to authenticated;
grant execute on function public.member_contacts(text[]) to authenticated;
grant execute on function public.family_info() to authenticated;
grant execute on function public.set_member_avatar(text, text, text) to authenticated;
grant execute on function public.confirm_member(text, text, text, integer, text, text) to authenticated;
grant execute on function public.set_child_mother(text, jsonb, text, text, text) to authenticated;
grant execute on function public.shared_login_email() to anon, authenticated;
grant execute on function public.login_name_email(text) to anon, authenticated;
grant execute on function public.login_names_enabled() to anon, authenticated;
grant execute on function public.save_member_grave(text, text, text, text) to authenticated;
grant execute on function public.log_client_error(text, text, text, text) to authenticated;
grant execute on function public.family_history() to authenticated;
grant execute on function public.family_history_versions() to authenticated;
grant execute on function public.save_family_history(text) to authenticated;
grant execute on function public.event_types() to authenticated;
grant execute on function public.family_event_exists(text) to authenticated;
grant execute on function public.member_id_exists(text) to authenticated;
grant execute on function public.can_review_event_photo(text) to authenticated;
grant execute on function public.can_manage_event_photo(uuid) to authenticated;
grant execute on function public.can_delete_event_file(text) to authenticated;
grant execute on function public.event_file_registered(text) to authenticated;
grant execute on function public.media_upload_quota_ok() to authenticated;
grant execute on function public.can_read_event_file(text, text) to authenticated;
grant execute on function public.save_family_event(uuid, text, text, date, integer, text, text) to authenticated;
grant execute on function public.delete_family_event(uuid) to authenticated;
grant execute on function public.add_event_photo(uuid, text, text, text, text[]) to authenticated;
grant execute on function public.update_event_photo(uuid, text, text[]) to authenticated;
grant execute on function public.approve_event_photo(uuid) to authenticated;
grant execute on function public.delete_event_photo(uuid) to authenticated;
grant execute on function public.media_storage_usage() to authenticated;
grant execute on function public.system_status() to authenticated;
grant execute on function public.news_types() to authenticated;
grant execute on function public.can_review_news(text, text) to authenticated;
grant execute on function public.can_manage_news(uuid) to authenticated;
grant execute on function public.save_family_news(uuid, text, text, text, text, date, text, text) to authenticated;
grant execute on function public.approve_family_news(uuid) to authenticated;
grant execute on function public.delete_family_news(uuid) to authenticated;
grant execute on function public.save_clan_questions(jsonb) to authenticated;
grant execute on function public.close_clan_question(uuid, boolean, text) to authenticated;
grant execute on function public.delete_clan_question(uuid) to authenticated;
grant execute on function public.add_clan_answer(uuid, text, text, text) to authenticated;
grant execute on function public.delete_clan_answer(uuid) to authenticated;
grant execute on function public.event_accepts_prep(uuid) to authenticated;
grant execute on function public.can_manage_rsvp(uuid) to authenticated;
grant execute on function public.rsvp_family_event(uuid, text, integer, integer, text) to authenticated;
grant execute on function public.save_event_rsvp(uuid, uuid, text, text, integer, integer, text) to authenticated;
grant execute on function public.delete_event_rsvp(uuid) to authenticated;
grant execute on function public.save_event_task(uuid, uuid, text, text, text, boolean) to authenticated;
grant execute on function public.delete_event_task(uuid) to authenticated;
grant execute on function public.set_event_meal_size(uuid, integer) to authenticated;
grant execute on function public.set_grave_photos(text, text[]) to authenticated;
grant execute on function public.clan_rules() to authenticated;
grant execute on function public.clan_rules_versions() to authenticated;
grant execute on function public.save_clan_rules(text, text) to authenticated;
grant execute on function public.gift_lists() to authenticated;
grant execute on function public.save_gift_list(uuid, integer, text, date, text, jsonb) to authenticated;
grant execute on function public.delete_gift_list(uuid) to authenticated;
grant execute on function public.memorial_incense(text) to authenticated;
grant execute on function public.light_incense(text, text) to authenticated;
grant execute on function public.clear_incense_message(uuid) to authenticated;
-- record_backup: không cấp cho người dùng app, chỉ khóa service (khối do $$ ở trên).
grant execute on function public.schema_version() to anon, authenticated;
-- provision_account: không cấp cho ai, chỉ khóa service (khối do $$ ở trên).

-- ---------------------------------------------------------------------
-- 7. KHO FILE (STORAGE)
-- ---------------------------------------------------------------------
-- Bucket riêng tư gia-pha-media: ảnh và ghi âm xem bằng link ký có hạn.
-- Người đã được duyệt đọc (riêng su-kien/ theo can_read_event_file(): tệp của
-- ảnh chờ duyệt chỉ người gửi, người duyệt được và Admin đọc); Thành viên,
-- trưởng chi (không tính tài khoản dùng chung) tải file mới vào avatars/ và
-- su-kien/<mã sự kiện có thật>/ (không tải đè tên tệp một ảnh đang dùng, trong
-- hạn mức mỗi ngày của media_upload_quota_ok()), xóa
-- tệp trong su-kien/ theo can_delete_event_file(); trưởng chi tải, xóa ghi âm bài
-- kể <mã người trong chi>/audio-* và ảnh mộ <mã người trong chi>/mo-*; Admin
-- toàn quyền.
insert into storage.buckets (id, name, public)
values ('gia-pha-media', 'gia-pha-media', false)
on conflict (id) do update set public = false;

-- Giới hạn cỡ và loại file ngay tại kho (bản Storage cũ chưa có hai cột
-- này thì bỏ qua).
do $$
begin
  if exists (select 1 from information_schema.columns
              where table_schema = 'storage' and table_name = 'buckets'
                and column_name = 'file_size_limit')
     and exists (select 1 from information_schema.columns
                  where table_schema = 'storage' and table_name = 'buckets'
                    and column_name = 'allowed_mime_types') then
    execute $q$update storage.buckets
                  set file_size_limit = 26214400,
                      allowed_mime_types = array['image/*', 'audio/*', 'video/webm', 'video/mp4']
                where id = 'gia-pha-media'$q$;
  end if;
end $$;

do $$
declare r record;
begin
  for r in select policyname from pg_policies
           where schemaname = 'storage' and tablename = 'objects'
             and policyname like 'gia-pha-media%'
  loop
    execute format('drop policy if exists %I on storage.objects', r.policyname);
  end loop;
end $$;
create policy "gia-pha-media read" on storage.objects
  for select to authenticated
  using (bucket_id = 'gia-pha-media'
         and (select public.current_role_name()) in ('admin', 'member')
         and ((storage.foldername(name))[1] is distinct from 'su-kien'
              or public.can_read_event_file(
                   name,
                   -- Qua to_jsonb: bản Storage mới có cột owner_id, bản cũ chỉ có owner.
                   coalesce(to_jsonb(objects) ->> 'owner_id', to_jsonb(objects) ->> 'owner', ''))));
create policy "gia-pha-media member avatar insert" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'gia-pha-media'
              and (select public.current_role_name()) in ('admin', 'member')
              and not (select public.is_shared_account())
              and (storage.foldername(name))[1] = 'avatars'
              and cardinality(storage.foldername(name)) = 2
              and public.member_id_exists((storage.foldername(name))[2])
              and (select public.media_upload_quota_ok()));
create policy "gia-pha-media su-kien insert" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'gia-pha-media'
              and (select public.current_role_name()) in ('admin', 'member')
              and not (select public.is_shared_account())
              and (storage.foldername(name))[1] = 'su-kien'
              and cardinality(storage.foldername(name)) = 2
              and public.family_event_exists((storage.foldername(name))[2])
              and not public.event_file_registered(name)
              and (select public.media_upload_quota_ok()));
create policy "gia-pha-media su-kien delete" on storage.objects
  for delete to authenticated
  using (bucket_id = 'gia-pha-media'
         and (storage.foldername(name))[1] = 'su-kien'
         and public.can_delete_event_file(name));
create policy "gia-pha-media truong-chi member files insert" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'gia-pha-media'
              and (select public.my_role()) = 'truong_chi'
              and cardinality(storage.foldername(name)) = 1
              and split_part(split_part(name, '/', 2), '-', 1) in ('audio', 'mo')
              and position('-' in split_part(name, '/', 2)) > 0
              and (storage.foldername(name))[1] in (select public.my_branch_ids()));
create policy "gia-pha-media truong-chi member files delete" on storage.objects
  for delete to authenticated
  using (bucket_id = 'gia-pha-media'
         and (select public.my_role()) = 'truong_chi'
         and cardinality(storage.foldername(name)) = 1
         and split_part(split_part(name, '/', 2), '-', 1) in ('audio', 'mo')
         and position('-' in split_part(name, '/', 2)) > 0
         and (storage.foldername(name))[1] in (select public.my_branch_ids()));
create policy "gia-pha-media admin write" on storage.objects
  for all to authenticated
  using (bucket_id = 'gia-pha-media' and (select public.current_role_name()) = 'admin')
  with check (bucket_id = 'gia-pha-media' and (select public.current_role_name()) = 'admin');

-- ---------------------------------------------------------------------
-- 8. REALTIME: các máy đang mở web tự cập nhật khi có người sửa/duyệt.
-- ---------------------------------------------------------------------
do $$
declare
  t text;
begin
  if not exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    return;
  end if;
  foreach t in array array['members', 'pending_requests', 'app_settings', 'print_editions',
                           'member_media', 'member_stories', 'member_confirmations', 'accounts']
  loop
    if not exists (select 1 from pg_publication_tables
                    where pubname = 'supabase_realtime'
                      and schemaname = 'public' and tablename = t) then
      execute format('alter publication supabase_realtime add table public.%I', t);
    end if;
  end loop;
end $$;
