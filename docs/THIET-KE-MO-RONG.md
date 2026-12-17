# Thiết kế mở rộng gia-pha-tree cho dòng họ (~15 đời)

Bản fork từ `vnvanhan90/gia-pha-tree` (remote `upstream`). Mục tiêu: mỗi người
trong họ có tài khoản riêng, tự gửi cập nhật; mọi sửa đổi qua duyệt; trưởng chi
duyệt trong chi của mình để Admin không phải làm một mình.

Quyết định đã chốt (16/12/2026):

- Fork repo rồi mở rộng, không viết lại.
- Đăng nhập bằng Google hoặc link qua email.
- Mọi sửa đổi của Thành viên đều qua duyệt.
- Dữ liệu gốc là sổ phả giấy, chưa số hóa.

## 1. Hiện trạng repo

| Mục | Nhận xét |
|---|---|
| Công nghệ | React 19 + Vite + Tailwind 4, Supabase (Postgres, Auth, Storage, Realtime), Vercel. Chạy được trên gói miễn phí. |
| Tính năng sẵn có | Cây theo đời (có culling, chịu được vài nghìn thẻ), tìm không dấu, tra xưng hô, đề xuất sửa có duyệt, nhật ký sửa kể cả Admin, kiểm quy tắc dữ liệu R1–R9, xác nhận theo chi, nhắc giỗ âm lịch (email), ảnh/ghi âm/lời kể, nhập/xuất CSV 23 cột, in phả đồ 120×240 cm. |
| Kiểm tra | `npm ci`, `npm test`, `npm run build` đều chạy xanh trên bản gốc (16/12/2026). Bundle JS ~620 kB (gzip 185 kB). |
| Độ chín | Repo mới (13 commit trong 2 ngày, một tác giả). `useGenealogyStore.ts` dài ~2.600 dòng; `schema.sql` ~1.700 dòng gồm nhiều lớp định nghĩa chồng lên nhau, phần cuối file mới là bản có hiệu lực. |
| Giấy phép | PolyForm Noncommercial 1.0.0: dòng họ dùng miễn phí, được sửa; không được thu phí hay bán lại. Giữ nguyên `LICENSE` và dòng ghi công tác giả. |

Những chỗ chưa đáp ứng nhu cầu:

1. **Tài khoản dùng chung.** Chỉ có 2 tài khoản Supabase (Admin, Thành viên). Tên
   người đề xuất và người sửa là chữ tự gõ (`ProposalModal.tsx`, `editorName`),
   không gắn với người đăng nhập. Vai trò lấy từ `app_metadata.role` gán tay.
2. **Một mình Admin duyệt.** Việc duyệt chạy trong trình duyệt của Admin rồi ghi
   qua RPC `save_members` (chỉ Admin). Khi duyệt, app so phiên bản với dữ liệu
   đang tải trên máy chứ không so với `base_version` lúc người đó đề xuất.
3. **Một số sửa đổi áp dụng ngay.** Thành viên gán mẹ cho con (`set_child_mother`)
   có hiệu lực tức thì, không qua hàng chờ.
4. **In ấn.** Màn hình in khóa ở chế độ cả cây. Cây 15 đời sẽ không vừa khổ
   120×240 và app báo lỗi. Phần lõi `printExport.ts` đã hỗ trợ in theo chi
   (`branch`) và theo đời (`oneGen`) nhưng giao diện chưa mở.
5. **Quy mô.** App tải toàn bộ bảng `members` (giới hạn 5.000 dòng) khi mở. Với
   2.000–3.000 người vẫn ổn; chưa đo thời gian thực.

## 2. Mô hình quyền mới

| Vai trò | Xem cây | Gửi đề xuất | Sửa trực tiếp | Duyệt đề xuất | Xóa người | Duyệt tài khoản |
|---|---|---|---|---|---|---|
| Chờ duyệt | không | không | không | không | không | không |
| Thành viên | cả cây | có | không | không | không | không |
| Trưởng chi | cả cây | có | trong chi | trong chi | không | người xin vào chi mình |
| Admin | cả cây | có | tất cả | tất cả | có | tất cả |

**Chi** = một người gốc + con cháu (qua `id_bo`, và `id_me` với ca con nối theo mẹ)
+ vợ/chồng của họ (qua `id_chong`). Một trưởng chi có thể quản lý nhiều gốc.
Code hiện có hàm tương tự ở `src/utils/confirmation.ts` (`descendantIds`); bản
mới tính ở phía server để quyền không phụ thuộc trình duyệt.

**Đã xác nhận (16/12/2026):**

- Trưởng chi sửa trực tiếp trong chi mình không cần người khác duyệt (vẫn ghi
  nhật ký, Admin hoàn tác được).
- Hai thao tác của Thành viên vẫn áp dụng ngay vì không đổi dữ liệu gia phả: bấm
  "Thông tin đúng" (xác nhận) và đổi ảnh đại diện (có nhật ký).
- "Gán mẹ cho con" của Thành viên chuyển thành đề xuất.
- Chỉ Admin được xóa người, và chỉ Admin được tách một người khỏi cây (bỏ trống
  `id_bo`). Trưởng chi đổi quan hệ thì người được nối tới phải nằm trong chi.

## 3. Đăng nhập và tài khoản

Luồng: bấm "Đăng nhập bằng Google" hoặc nhập email nhận link → lần đầu vào thấy
màn hình "Chờ duyệt" với ô giới thiệu (họ tên, con/cháu của ai, đời thứ mấy, số
điện thoại nếu muốn) → trưởng chi hoặc Admin duyệt, gắn tài khoản với một người
trên cây, đặt vai trò → người đó vào được app.

- Bảng `accounts`: `user_id` (khóa, trỏ `auth.users`), `email`, `ho_ten`,
  `gioi_thieu`, `member_id` (người trên cây), `role`
  (`member` | `truong_chi` | `admin`), `branch_roots text[]`, `status`
  (`cho_duyet` | `hoat_dong` | `khoa`), `approved_by`, `approved_at`, `created_at`.
- Trigger trên `auth.users` tạo hàng `cho_duyet` khi có người đăng nhập lần đầu.
  Phải bật "Allow new users to sign up" trong Supabase; người lạ đăng nhập được
  nhưng chỉ thấy màn hình chờ duyệt, RLS chặn mọi dữ liệu.
- `current_role_name()` đọc từ bảng `accounts` thay cho `app_metadata.role`. Trưởng
  chi trả về `member` để các policy cũ vẫn chạy; quyền thêm đi qua hàm riêng
  `my_branch_roots()` / `in_my_branch(member_id)`.
- Danh tính người sửa lấy ở server: trigger ghi `actor_user_id`, `actor_name`
  vào `member_changes` và `pending_requests`, ghi đè tên tự gõ. Ô "Họ tên người
  gửi" thành ô tự điền, không sửa được.
- **Email:** SMTP mặc định của Supabase chỉ để thử, giới hạn rất ít email mỗi
  giờ. Muốn đăng nhập bằng link email cho cả họ phải cấu hình SMTP riêng: một
  Gmail riêng của họ + mật khẩu ứng dụng, hoặc Resend + tên miền riêng. Đăng
  nhập Google không cần bước này.

## 4. Thay đổi database (giai đoạn 1 — đã làm)

Không sửa `supabase/schema.sql` gốc (để còn kéo bản cập nhật từ upstream). File
mới `supabase/migrations/100_tai_khoan_ca_nhan.sql`, chạy sau `schema.sql`:

1. **Bảng `accounts`** + trigger trên `auth.users` tạo hàng `cho_duyet` khi đăng
   nhập lần đầu (lấy tên từ Google). Một người trên cây gắn tối đa một tài khoản.
   Không ai ghi thẳng bảng; mọi thay đổi qua RPC: `my_account`,
   `update_my_intro`, `approve_account`, `set_account_role`,
   `set_account_status`, `bootstrap_admin` (chỉ chạy từ SQL Editor). Luôn còn ít
   nhất một Admin hoạt động. Phải có họ tên mới được duyệt (tên này hiện trong
   nhật ký, thiếu thì lộ email); đã duyệt rồi thì không tự đổi họ tên được nữa
   (chống mạo danh), chỉ đổi được lời giới thiệu và số điện thoại.
2. **Hàm vai trò:** `my_role()` trả `admin` / `truong_chi` / `member` / rỗng.
   `current_role_name()` viết lại để đọc từ `accounts` (trưởng chi trả `member`,
   nên mọi policy cũ giữ nguyên). Phạm vi chi: `branch_member_ids(roots)` (CTE đệ
   quy), `in_my_branch(id)`, `request_in_my_branch(target, changes)`.
3. **Cổng phạm vi `members_scope_guard`** (trigger BEFORE trên `members`): mọi
   đường ghi đều đi qua, gồm `save_members`, `confirm_member`,
   `set_child_mother` và ghi thẳng bảng. Admin: tự do. Trưởng chi: chỉ người
   trong chi, quan hệ mới phải trỏ vào trong chi, không xóa, không tách khỏi
   cây. Thành viên: mọi thứ phải gửi đề xuất (nên "gán mẹ cho con" của Thành
   viên bị chặn). Riêng bấm "Thông tin đúng" (chỉ đổi các cột xác nhận) thì
   Thành viên và trưởng chi làm được với bất kỳ ai, như bản gốc. Tên người sửa
   (`last_changed_by`) luôn ghi theo tài khoản đăng nhập.
4. **`save_members`:** vá đúng một điều kiện trong thân hàm hiện có (từ "chỉ
   Admin" thành "Admin hoặc trưởng chi") thay vì chép lại ~300 dòng. Upstream đổi
   điều kiện đó thì migration báo lỗi ngay, không lặng lẽ mở quyền.
5. **`pending_requests`:** thêm `requested_by`, `decided_by`, `decided_at`.
   Trigger ép người gửi = người đăng nhập (tên tự gõ bị ghi đè) và trạng thái
   ban đầu = `PENDING`. Thành viên đọc đề xuất của mình; trưởng chi đọc và chỉ
   được đổi trạng thái (duyệt/từ chối) đề xuất trong chi, kể cả đề xuất thêm
   người mới có bố/mẹ/chồng trong chi.
6. **`member_changes.actor_user_id`:** nhật ký sửa ghi mã tài khoản thật.
7. **Tài khoản dùng chung kiểu cũ** (gán `app_metadata.role`) vẫn chạy để app
   hiện tại không gãy trong lúc chuyển sang giao diện mới. Khi cả họ đã dùng tài
   khoản riêng, xóa hai tài khoản cũ trong Supabase Auth.

**Test:** `scripts/test-tai-khoan.mjs`, 76 kiểm tra trên PGlite (Postgres chạy
trong Node, không cần Docker), đã đưa vào `npm test` cùng
`test-gan-me-thanh-vien.mjs` có sẵn. `@electric-sql/pglite` thêm vào
devDependencies. Bao gồm: chạy lại
schema + migration nhiều lần; người chờ duyệt không đọc được gì; trưởng chi
sửa/thêm trong chi được, ngoài chi bị chặn; không tách được người gốc khỏi
cây; Thành viên không lưu trực tiếp; giả mạo người gửi đề xuất bị ghi đè; trưởng
chi chỉ duyệt đề xuất trong chi và không sửa được nội dung đề xuất; khóa/mở
khóa; không hạ hoặc khóa Admin cuối cùng.

**Giai đoạn 4 đã làm:** khi duyệt, ô nào hồ sơ đã đổi so với lúc đề xuất thì
báo xung đột và bắt chọn giữ / ghi đè (xem mục 4c).

**Chưa kiểm trên Supabase thật.** PGlite giả lập `auth.jwt()`, `auth.uid()`,
`auth.users`; Supabase thật cần chạy thử khi có project (giai đoạn 2).

**Hai test PGlite cũ** (`test-save-members.mjs`, `test-xac-nhan-migration.mjs`)
trỏ tới file migration không có trong repo gốc nên không chạy được; giữ
nguyên, không đưa vào `npm test`.

### Cài phần mở rộng lên Supabase

1. SQL Editor: chạy `supabase/schema.sql` (nếu chưa), rồi
   `supabase/migrations/100_tai_khoan_ca_nhan.sql`, rồi
   `supabase/migrations/101_quy_ho.sql` (sổ quỹ họ).
2. Authentication → Sign In / Providers: **bật** "Allow new users to sign up"
   (khác README gốc), bật Google; người lạ đăng nhập chỉ thấy màn chờ duyệt.
3. Người làm Admin đăng nhập app một lần, rồi trong SQL Editor chạy:
   `select public.bootstrap_admin('email-cua-admin');`
4. Mỗi lần chạy lại `schema.sql` phải chạy lại hai file migration theo thứ
   tự 100 rồi 101.

## 4b. Đăng nhập (giai đoạn 2 — đã làm, chưa chạy với Supabase thật)

- **Màn đăng nhập** (`src/components/AccountScreens.tsx`): nút "Đăng nhập bằng
  Google"; ô email nhận email có **cả link lẫn mã số**. Gõ mã thì đăng nhập
  được trên máy khác với máy mở email (người lớn tuổi hay đọc email trên điện
  thoại). Có nút gửi lại sau 60 giây. Lỗi Supabase (gửi quá nhiều, mã hết hạn,
  mất mạng, lỗi trả về trên URL sau khi chuyển hướng) báo bằng tiếng Việt.
- **Màn chờ duyệt**: điền họ tên, "con/cháu của ai", số điện thoại (không bắt
  buộc); tự kiểm tra lại mỗi 30 giây, được duyệt thì vào thẳng gia phả.
- **Màn bị khóa** và đăng xuất.
- **Vai trò** lấy từ RPC `my_account()`; project chưa chạy migration thì lùi về
  `app_metadata.role` như bản gốc. Trưởng chi tạm dùng giao diện Thành viên
  (quyền sửa/duyệt trong chi đã có ở server, giao diện riêng ở giai đoạn 4).
- **Tải lại dữ liệu khi quyền đổi.** Bản gốc chỉ tải dữ liệu một lần lúc mở
  trang. Giờ app tải lại mỗi khi đăng nhập, được duyệt, bị khóa hoặc đăng
  xuất, và không tải gì khi chưa có quyền.
- **Đăng nhập mật khẩu dùng chung** chỉ còn hiện (dòng chữ nhỏ dưới màn đăng
  nhập) khi còn đặt `VITE_ADMIN_EMAIL` / `VITE_MEMBER_EMAIL`.
- Hướng dẫn cài Supabase + Google OAuth + mẫu email: `docs/CAI-DAT-SUPABASE.md`.
- Test: `scripts/test-account-client.ts` (25 kiểm tra phần xử lý tài khoản).

## 4c. Giai đoạn 3–6 (đã làm, chưa chạy với Supabase thật)

**Giai đoạn 3 — quản lý tài khoản** (`src/components/AccountsModal.tsx`, nút
"Tài khoản" trên thanh đỏ, có số người chờ):

- Ba thẻ: Chờ duyệt / Đang hoạt động / Đã khóa, ô tìm tên/email.
- Duyệt: đọc lời giới thiệu, tìm người trên cây (không dấu, hiện đời + tên bố
  để phân biệt trùng tên, báo người đã gắn tài khoản khác), bấm duyệt.
  Admin duyệt được mà chưa gắn người; trưởng chi bắt buộc gắn người trong chi.
- Admin đặt vai trò, chọn một hoặc nhiều người gốc chi cho trưởng chi; khóa,
  mở khóa. Trưởng chi khóa được Thành viên trong chi. Không tự khóa mình.
- Bảng `accounts` theo dõi realtime: người chờ duyệt vào thẳng khi được duyệt,
  vai trò đổi thì giao diện đổi theo, người quản lý thấy ngay người mới xin vào.

**Giai đoạn 4 — trưởng chi và danh tính:**

- Store tính phạm vi chi ở trình duyệt (`src/utils/branchScope.ts`, cùng quy
  tắc với `branch_member_ids()` ở database) để ẩn/hiện nút: `canEditMember`,
  `canReviewRequests`, `reviewRequests`.
- Hàng chờ duyệt mở cho trưởng chi, chỉ hiện đề xuất trong chi; phần cài đặt
  (mật khẩu, nhắc giỗ) vẫn chỉ Admin. Đề xuất mà hồ sơ đã bị sửa sau lúc gửi
  có nhãn "Hồ sơ đã sửa sau khi đề xuất"; các ô lệch phải chọn giữ / ghi đè
  rõ ràng mới duyệt được (bản gốc mặc định ghi đè). Đây là phần so `base_version`.
- Người trong chi: nút "Sửa trực tiếp (Trưởng chi)"; form Thêm con / Thêm vợ /
  Đề xuất sửa có thêm nút **Lưu ngay** (Admin cũng có). Xóa người vẫn chỉ Admin.
- Thành viên gán mẹ cho con: thành đề xuất (mỗi con một đề xuất `id_me`).
- Tên người gửi / người sửa lấy theo tài khoản, ô nhập bị khóa
  (`src/lib/editorIdentity.ts`); database cũng ghi đè theo tài khoản.
- Lỗi phân quyền từ database hiện bằng tiếng Việt (`friendlyPermissionError`).
- Chưa mở cho trưởng chi: tab "Sửa thông tin & Nối nhánh" (bảng tính cả cây),
  kho ảnh / lời kể, lịch sử thay đổi tổng. Vẫn chỉ Admin.

**Giai đoạn 5 — in theo phạm vi** (`PrintModal.tsx`): chọn Cả cây / Theo chi
(tìm người gốc không dấu) / Một đời; tên file và lịch sử xuất ghi phạm vi.
Trưởng chi mở hộp in thì chọn sẵn chi của mình. Bản cuối vẫn là cả cây. Một
chi hoặc một đời quá đông vẫn có thể không vừa khổ 120×240 (app báo lỗi).

**Giai đoạn 6 — triển khai:** `docs/TRIEN-KHAI.md` (Vercel, URL Supabase,
Google OAuth, SMTP Gmail, nhắc giỗ qua Resend, keep-alive, sao lưu, kiểm tra
sau triển khai), `.github/workflows/sao-luu.yml` (pg_dump hằng tuần, giữ 90
ngày, cần secret `SUPABASE_DB_URL`), `docs/HUONG-DAN-TRUONG-CHI.md`.

Test thêm: `scripts/test-pham-vi-chi.ts` (31 kiểm tra), `scripts/test-in-pham-vi.ts`.

## 4d. Quỹ họ, giai đoạn 1–4 (code xong, chưa chạy với Supabase thật)

1. Thu đóng góp giỗ họ theo từng chi: đợt thu, danh sách phải thu tự lập từ
   cây (theo suất đinh hoặc theo hộ, tuổi bắt đầu, tuổi miễn), trưởng chi ghi
   thu, phiếu chỉ hủy chứ không sửa / xóa, nhật ký, in A4 và soạn tin Zalo
   theo chi.
2. Phiếu chi theo hạng mục, tồn quỹ chuyển đợt sau, báo cáo thu chi và bảng
   vàng công đức (in, tin Zalo), Admin công bố cho thành viên; vai trò thủ quỹ
   (bảng riêng của sổ quỹ, không thêm vai trò tài khoản).
3. Tài khoản nhận tiền, mã QR VietQR có nội dung `mã đợt + số người`, ghi hàng
   loạt từ sao kê dán vào, chống ghi trùng theo khóa dòng sao kê.
4. Thành viên tự báo đã đóng; trưởng chi / thủ quỹ ghi phiếu, gắn với phiếu
   đã có, hoặc không xác nhận (có lý do).

Chi tiết quy tắc, quyền: [QUY-HO.md](QUY-HO.md).

## 5. Thay đổi giao diện

- Màn đăng nhập: "Đăng nhập bằng Google", "Nhận link qua email".
- Màn chờ duyệt + ô giới thiệu.
- Màn quản lý tài khoản: duyệt, gắn người trên cây, đặt vai trò, chọn gốc chi,
  khóa tài khoản. Trưởng chi chỉ thấy người xin vào chi mình.
- Hàng chờ duyệt mở cho trưởng chi, lọc theo chi. Nút sửa trực tiếp hiện theo
  hàm `canEdit(member)` thay cho `role === 'admin'` (khoảng 30 chỗ trong
  `App.tsx`, `MemberDetailDrawer.tsx`, `MemberMediaSections.tsx`...).
- Màn in: chọn phạm vi "Cả cây / Theo chi / Một đời".
- Đổi tên họ, ảnh tiêu đề, biểu tượng theo dòng họ.

## 6. Nhập dữ liệu từ phả giấy

1. **Khung:** Admin nhập đời 1 đến đầu các chi bằng file CSV 23 cột
   (`data/gia-pha-mau.csv` làm mẫu), kiểm bằng `npm run validate -- <file>`, rồi
   nhập qua màn hình So sánh. Claude có thể chép từ ảnh chụp trang phả sang CSV;
   phả chữ Hán Nôm thì cần người đọc được đối chiếu lại.
2. **Nhánh:** phân trưởng chi, mỗi trưởng chi nhập tiếp nhánh mình ngay trên app.
3. **Bổ sung:** mời con cháu đăng nhập, gửi đề xuất (năm sinh, nghề, ngày giỗ,
   ảnh...), trưởng chi duyệt.

File dữ liệu thật để trong `data/` (đã nằm trong `.gitignore`, không đẩy lên
GitHub).

## 7. Hạ tầng, chi phí, dữ liệu cá nhân

- **Supabase Free:** 500 MB database, 1 GB lưu file (ảnh đã nén về 1024–1600 px,
  đủ vài nghìn ảnh), tự tạm dừng sau 7 ngày không truy cập (repo có lịch
  `/api/keep-alive` hằng ngày). Gói Free không kèm bản sao lưu tải về được, nên
  cần xuất CSV định kỳ hoặc thêm lịch sao lưu tự động.
- **Vercel Hobby:** dùng cho mục đích phi thương mại, đủ cho một họ.
- **Tên miền riêng:** không bắt buộc (dùng `ten-ho.vercel.app`), cần nếu gửi
  email qua Resend.
- **Dữ liệu cá nhân:** số điện thoại, địa chỉ của người còn sống thuộc phạm vi
  Luật Bảo vệ dữ liệu cá nhân (hiệu lực 01/01/2026). **Đã làm (17/12/2026):**
  chỉ chính người đó (tài khoản gắn với người ấy trên cây), trưởng chi (người
  trong chi) và Admin đọc được SĐT/địa chỉ, áp cho cả người đã mất. Chặn ở
  database, migration 100 mục 11:
  - thu quyền đọc hai cột `so_dien_thoai`, `dia_chi` của `authenticated`
    (gọi API `select *` trên `members` bị từ chối; các cột khác vẫn đọc được);
  - app đọc cây qua RPC `list_members()`: trả mọi người, hai cột trên chỉ có
    với người mình được xem; trả một giá trị JSON nên không vướng giới hạn
    1.000 hàng mỗi lần gọi API của Supabase;
  - nhật ký sửa (`member_changes`): dòng SĐT/địa chỉ chỉ người được xem đọc
    được (`can_view_private()`);
  - `save_members`: dòng gửi lên không có cột SĐT/địa chỉ thì giữ giá trị
    đang lưu; app không gửi hai cột này với người nó không biết SĐT, nên
    không xóa nhầm;
  - realtime: Supabase chỉ gửi cột người nhận được đọc, nên bản tin thay đổi
    không kèm SĐT/địa chỉ; app giữ giá trị đang có và đọc lại qua
    `list_members()` (chỉ với người mình được xem). **Chưa kiểm trên
    Supabase thật**: xem mục H trong `TRIEN-KHAI.md`;
  - nạp dữ liệu mẫu chuyển sang `save_members` (upsert thẳng bảng cần quyền
    đọc mọi cột).
  Giao diện cũng ẩn SĐT/địa chỉ ở thẻ chi tiết, lịch sử sửa, form đề xuất và
  kết quả tìm kiếm. Test: `scripts/test-tai-khoan.mjs` mục 11,
  `scripts/test-tim-kiem-rieng-tu-liet-sy.ts`. Còn lại: ghi rõ mục đích thu
  thập ở màn chờ duyệt.

## 8. Lộ trình

| Giai đoạn | Nội dung | Cần bạn |
|---|---|---|
| 0 (xong) | Fork vào máy, chạy build/test bản gốc | |
| 1 (xong, chưa chạy trên Supabase thật) | Database: bảng tài khoản, vai trò, phạm vi chi, test PGlite | |
| 2 (code xong, chờ chạy với Supabase thật) | Đăng nhập Google/email, màn chờ duyệt, store đọc vai trò từ tài khoản | Project Supabase, OAuth Google |
| 3 (code xong, chờ chạy với Supabase thật) | Quản lý tài khoản, phân trưởng chi | |
| 4 (code xong, chờ chạy với Supabase thật) | Duyệt theo chi, danh tính người gửi, sửa theo phạm vi | |
| 5 (xong) | In theo chi / theo đời | |
| 6 (tài liệu, sao lưu, hướng dẫn xong; chờ bạn triển khai: [TRIEN-KHAI.md](TRIEN-KHAI.md)) | Triển khai Vercel, SMTP, sao lưu, hướng dẫn trưởng chi ([HUONG-DAN-TRUONG-CHI.md](HUONG-DAN-TRUONG-CHI.md)) | Tài khoản Vercel, Gmail riêng |
| Quỹ họ 1 (code xong, chờ chạy với Supabase thật) | Đợt thu giỗ họ, danh sách theo chi, ghi thu, in, tin Zalo ([QUY-HO.md](QUY-HO.md)) | Chốt mức đóng, cách tính với họ |
| Quỹ họ 2–4 (code xong, chờ chạy với Supabase thật) | Phiếu chi, tồn quỹ, báo cáo công khai, bảng vàng, thủ quỹ, QR chuyển khoản, ghi từ sao kê, thành viên tự báo | Tài khoản ngân hàng của quỹ, chọn thủ quỹ |
| Song song | Nhập dữ liệu từ phả giấy | Ảnh chụp/scan sổ phả |

## 9. Bạn cần chuẩn bị (tài khoản do bạn tự tạo)

- **GitHub:** một repo riêng (private) để lưu bản fork.
- **Supabase:** project mới, vùng Singapore.
- **Google Cloud Console:** OAuth client cho nút đăng nhập Google (sẽ hướng dẫn
  từng bước ở giai đoạn 2).
- **Vercel:** để đưa app lên mạng.
- **Gmail riêng cho app** (nếu dùng đăng nhập bằng link email và nhắc giỗ).
- **Ảnh chụp/scan sổ phả**, mỗi trang một ảnh, đủ sáng.

## Ghi chú kỹ thuật

- Theo dõi bản gốc: `git fetch upstream` rồi merge. Thay đổi của mình gom trong
  file migration riêng và sửa tối thiểu vào file gốc để merge ít xung đột.
- Thư mục nằm trong OneDrive: `node_modules` (143 MB, ~7.100 file) sẽ bị
  OneDrive đồng bộ. npm không chấp nhận `node_modules` là junction trỏ ra ngoài
  (đã thử, npm xóa junction rồi cài vào thư mục thật).
