# Kiến trúc và phân quyền

Tài liệu kỹ thuật cho người bảo trì: dữ liệu nằm ở đâu, quyền được kiểm ở đâu,
các luồng chính chạy thế nào. Cách cài đặt và sử dụng xem `README.md` và các
tệp khác trong `docs/`.

## 1. Tổng quan

| Phần | Vai trò |
|---|---|
| Trình duyệt (`src/`) | App React. Đọc, ghi thẳng tới Supabase bằng khóa anon và phiên đăng nhập của người dùng. Ẩn, hiện nút theo vai trò chỉ để dễ dùng; quyền thật do database quyết định |
| Supabase | Postgres (bảng, hàm, quy tắc quyền trong `supabase/schema.sql` và `supabase/migrations/101_quy_ho.sql`), Auth (email, Google, mật khẩu), Storage (kho `gia-pha-media`), Realtime (bảng `accounts`) |
| Vercel | Phục vụ trang tĩnh (`dist/`) và các hàm trong `api/` dùng khóa `service_role` cho những việc trình duyệt không được làm |
| GitHub Actions | Kiểm thử mỗi lần đẩy code, sao lưu database hằng tuần |

Chưa đặt `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY` thì app mở ở **Bản chạy
thử**: dữ liệu chỉ lưu trong trình duyệt, không có Quỹ họ.

## 2. Bảng dữ liệu chính

| Bảng | Nội dung |
|---|---|
| `members` | Người trên cây: 27 cột dữ liệu (như tệp CSV) và các cột xác nhận, phiên bản |
| `pending_requests` | Đề xuất sửa, thêm người đang chờ duyệt |
| `member_changes` | Nhật ký sửa: mỗi ô đổi một dòng, do trigger ghi, app chỉ đọc |
| `member_confirmations` | Các lượt xác nhận "Đúng / Sai" |
| `member_media`, `member_stories` | Ảnh đại diện, ảnh tư liệu, ghi âm; ký ức và lời kể |
| `accounts` | Mỗi người đăng nhập một dòng: vai trò, trạng thái, gốc chi, người trên cây; cột `nhan_nhac_gio` = trưởng chi tự bật nhận email nhắc giỗ của chi mình (đặt qua `set_my_gio_reminder()`) |
| `app_settings` | Một dòng `default`: email nhận nhắc giỗ, số ngày nhắc, tên họ, câu đối trên bản in, `le_ho_doi` (lệ họ: không kết hôn trong N đời; 0 = chưa đặt, 4–20, 99 = cả họ). Chỉ Admin đọc, ghi bảng; mọi người đã duyệt lấy tên họ, câu đối, lệ họ qua `family_info()` |
| `print_editions`, `exports` | Lịch sử ấn bản in, lịch sử xuất tệp |
| `gio_reminder_log` | Các mốc nhắc giỗ đã gửi email cho Admin (chỉ khóa service đọc, ghi) |
| `gio_reminder_log_chi` | Các mốc nhắc giỗ đã gửi email cho từng trưởng chi, khóa `(user_id, member_id, gio_date, moc)` (chỉ khóa service đọc, ghi) |
| `member_graves` | Mộ phần: nơi an táng, vị trí (tọa độ hoặc đường dẫn Google Maps), ghi chú, mảng `anh` (tối đa 6 đường dẫn `<mã người>/mo-…` trong kho). Mọi người đã duyệt đọc; ghi chữ qua `save_member_grave()`, ghi ảnh qua `set_grave_photos()` (Admin, trưởng chi trong chi), mỗi ô đổi ghi một dòng `member_changes` (`mo_noi_an_tang`, `mo_vi_tri`, `mo_ghi_chu`, `mo_anh` dạng "N ảnh"). Mộ chỉ xóa dòng khi cả ba ô chữ trống và không còn ảnh |
| `family_history` | Bài "Lịch sử dòng họ": mỗi lần lưu thêm một dòng (dòng mới nhất là bản đang dùng, giữ 30 bản). Không cấp quyền bảng: đọc qua `family_history()` (mọi người đã duyệt), Admin ghi qua `save_family_history()` (tối đa 30.000 ký tự) và xem bản cũ qua `family_history_versions()` |
| `family_events`, `event_photos` | Sự kiện & Album: sự kiện (loại, tên, ngày hoặc năm, nơi, mô tả, `nguoi_moi_mam` 2–20 người một mâm, mặc định 6; loại `tu_lieu` là album Tư liệu dòng họ, không cần năm) và ảnh của sự kiện (đường dẫn ảnh lớn, ảnh nhỏ, chú thích, mảng `nguoi_trong_anh` là mã người trên cây, `trang_thai` `da_duyet` hoặc `cho_duyet`). Chỉ cấp quyền đọc; ghi qua các hàm ở mục 6 |
| `family_news` | Tin hiếu hỷ: loại (`hieu`, `cuoi`, `sinh`, `do_dat`, `khac`), tiêu đề, nội dung, người trên cây, ngày, thời gian, địa điểm, `trang_thai` `da_duyet` hoặc `cho_duyet`, người đăng (tên, mã tài khoản, mã người trên cây), người duyệt. Chỉ cấp quyền đọc (RLS `fn_read`: tin đã duyệt cho mọi người đã duyệt; tin chờ cho Admin, người gửi, trưởng chi khi người được nói tới hoặc người gửi thuộc chi); ghi qua `save_family_news()`, `approve_family_news()` (trưởng chi không tự duyệt tin mình gửi), `delete_family_news()` |
| `event_rsvp`, `event_tasks` | Chuẩn bị sự kiện: mỗi dòng báo số người (tên nhà, người lớn, trẻ em 0–500, ghi chú; `user_id` có giá trị khi tự báo, mỗi tài khoản một dòng mỗi sự kiện; `null` khi Admin, trưởng chi ghi hộ) và việc cần làm (thứ tự, việc, người phụ trách, ghi chú, đã xong). Mọi người đã duyệt đọc; ghi qua các hàm mục 5.14 |
| `clan_rules` | Tộc ước: mỗi lần lưu thêm một dòng (nội dung tối đa 20.000 ký tự, dòng "thông qua" 300 ký tự, giữ 30 bản). Bật RLS, không cấp quyền bảng: đọc qua `clan_rules()` (mọi người đã duyệt), Admin ghi qua `save_clan_rules()`, xem bản cũ qua `clan_rules_versions()` |
| `gift_lists` | Sổ thắp hương (không dính sổ quỹ): mỗi dịp một dòng (tên, ngày, ghi chú, `dong` jsonb tối đa 2.000 dòng theo thứ tự sổ: `ten`, `dia_chi`, `so_tien`, `hien_vat`, `ghi_chu`; `phien_ban` chặn hai máy sửa đè nhau). Bật RLS, không cấp quyền bảng: đọc qua `gift_lists()` (mọi người đã duyệt), Admin ghi qua `save_gift_list()`, `delete_gift_list()` |
| `memorial_incense` | Thắp hương tưởng niệm: mỗi nén một dòng (người đã mất, ngày theo giờ Việt Nam, lời tưởng nhớ tối đa 200 ký tự, người thắp), khóa `(member_id, boi_uid, ngay)` = mỗi tài khoản một nén cho mỗi người mỗi ngày. Bật RLS, không cấp quyền bảng: đọc qua `memorial_incense()` (mọi người đã duyệt: tổng số nén, số nén hôm nay, 30 lời mới nhất, cờ xóa được), ghi qua `light_incense()`, `clear_incense_message()` |
| `clan_questions`, `clan_answers` | Phiếu soát: câu hỏi (mã `ma` không trùng, nhóm, câu hỏi, chi tiết, trên cây đang ghi, mảng `goi_y` tối đa 8, mảng `member_ids` tối đa 30, `trang_thai` `dang_hoi` hoặc `da_chot`, kết luận) và góp ý (nội dung, nguồn, tên, mã tài khoản, cờ `dung_chung`). Chỉ cấp quyền đọc cho mọi người đã duyệt; ghi qua các hàm mục 5.18 |
| `backup_log` | Kết quả các lần sao lưu tự động (`database` hoặc `anh`, `ok` hoặc `loi`, dung lượng, ghi chú), giữ 100 dòng mỗi loại. Bật RLS, không cấp quyền cho ai: workflow ghi qua `record_backup()` (chỉ khóa service hoặc SQL Editor), Admin đọc qua `system_status()` |
| `client_errors` | Lỗi giao diện trên máy người dùng: ghi qua `log_client_error()` (đã đăng nhập, tối đa 30 dòng/người/ngày, 5000 dòng cả bảng, tự xóa sau 90 ngày, bỏ phần `?…#…` của địa chỉ); chỉ Admin đọc, xóa |
| `quy_*` | Sổ quỹ họ (tệp 101), xem [QUY-HO.md](QUY-HO.md) |

## 3. Tài khoản, vai trò, phạm vi chi

- Mỗi người đăng nhập lần đầu được trigger `on_auth_user_created_account`
  tạo một dòng `accounts` ở trạng thái `cho_duyet`.
- `accounts.role`: `member` | `truong_chi` | `admin`. `accounts.status`:
  `cho_duyet` | `hoat_dong` | `khoa`. Hàm `my_role()` chỉ trả vai trò khi
  tài khoản đang hoạt động; chờ duyệt hoặc bị khóa thì không đọc, ghi được gì.
- **Chi** = một người gốc, con cháu của người đó (qua `id_bo`, và `id_me` với
  con nối theo mẹ) cùng vợ, chồng của họ (qua `id_chong`). Một trưởng chi có
  thể giữ nhiều gốc (`branch_roots`). Database tính bằng
  `branch_member_ids()`, `in_my_branch()`, `request_in_my_branch()`; trình
  duyệt tính lại cùng quy tắc ở `src/utils/branchScope.ts` chỉ để ẩn, hiện nút.
- Duyệt và đổi vai trò đi qua hàm `approve_account`, `set_account_role`,
  `set_account_status`. Trưởng chi chỉ duyệt người vào chi mình ở vai trò
  Thành viên và chỉ khóa được Thành viên trong chi. Luôn phải còn ít nhất một
  Admin đang hoạt động.
- Tài khoản chưa có họ tên thì không duyệt được. Admin điền hộ và duyệt trong
  một lần qua `approve_account_with_name` (database 20261231), không ghi đè tên
  người đó đã tự điền.
- **Email chưa xác nhận thì không duyệt, không cấp quyền** (database 20270102).
  Ai cũng gọi được địa chỉ đăng ký của Supabase với email của người khác và
  mật khẩu của mình; việc đó sinh ra một hàng chờ duyệt mang đúng email ấy.
  `approve_account`, `set_account_status`, `provision_account` và
  `bootstrap_admin` từ chối tài khoản mà `auth.users.email_confirmed_at` còn
  trống (`auth_email_confirmed()`); `api/provision-account.ts` gặp hàng chờ
  như vậy thì xóa người dùng đó rồi tạo mới. Khi duyệt một tài khoản tự đăng
  ký (không phải tài khoản tên đăng nhập), `drop_self_signup_password()` bỏ mật
  khẩu và các phiên đăng nhập bằng mật khẩu của nó: app chỉ cho tự đăng ký
  bằng mã email hoặc Google, nên mật khẩu ở đó là của người đăng ký trước.
  Phần này đụng bảng của Supabase Auth, chưa thử được trên Supabase thật
  (PGlite chỉ giả lập bảng); lỗi ở đó không chặn việc duyệt mà ghi cảnh báo
  vào log database. `bootstrap_admin` không bỏ mật khẩu (lối Admin đăng nhập
  bằng mật khẩu `VITE_ADMIN_EMAIL` cần nó).
- Họ tên chỉ tự sửa được khi đang chờ duyệt (`update_my_intro`); đã duyệt rồi
  thì không tự đổi, để tránh mạo danh trong nhật ký. Tên ghi vào nhật ký, tin,
  sự kiện lấy theo tài khoản (`my_display_name()`); tài khoản chưa có họ tên
  thì ghi "Admin", "Trưởng chi" hoặc "Thành viên", không ghi email.
- `bootstrap_admin(email)` chỉ chạy được từ SQL Editor hoặc bằng khóa service,
  dùng để tạo Admin đầu tiên.

Hai loại tài khoản đặc biệt:

- **Dùng chung** (`accounts.dung_chung`, cả họ tối đa một): Admin tạo, đổi mật
  khẩu, tắt qua `api/shared-account.ts`. Màn đăng nhập hỏi email của tài khoản
  này bằng `shared_login_email()`. Xem [TAI-KHOAN-DUNG-CHUNG.md](TAI-KHOAN-DUNG-CHUNG.md).
- **Tên đăng nhập** (`accounts.ten_dang_nhap`): mang email kỹ thuật
  `tk.<tên>@<tên miền>`; tạo qua `api/provision-account.ts` rồi hàm
  `provision_account()` (chỉ khóa service gọi được). Xem
  [CAP-TAI-KHOAN.md](CAP-TAI-KHOAN.md).

Bảng `accounts` được theo dõi qua Realtime: được duyệt, bị khóa hay đổi vai
trò thì giao diện đổi theo ngay, không cần tải lại trang.

## 4. Ghi dữ liệu gia phả

- **Cổng phạm vi** `members_scope_guard` (trigger trước mỗi lần ghi
  `members`): mọi đường ghi đều đi qua, gồm `save_members`, `approve_request`,
  `confirm_member`, `set_child_mother` và ghi thẳng bảng.
  - Admin: tự do.
  - Trưởng chi: chỉ người trong chi; quan hệ mới phải trỏ vào người trong chi;
    không xóa người, không tách người khỏi cây (bỏ trống ô bố). Sửa trực tiếp
    thì cột xác nhận chỉ được giữ nguyên hoặc bỏ tích; chữ "ai xác nhận" do
    máy chủ ghi; người mới trưởng chi thêm luôn bắt đầu "chưa xác nhận".
  - Thành viên: không ghi thẳng, mọi thay đổi phải gửi đề xuất.
  - Bấm "Thông tin đúng" (Thành viên, trưởng chi, với bất kỳ ai trên cây) chỉ
    đi qua `confirm_member()`: hàm đặt cờ `gia_pha.xac_nhan_rpc` cho đúng lệnh
    ghi của nó, cổng chỉ cho lối tắt "chỉ đổi cột xác nhận" khi có cờ này.
    Không có cờ thì `save_members` cho người ngoài chi bị chặn như mọi lần sửa
    khác (trước đây gửi kèm số điện thoại đoán thử là dò được số thật).
- **`save_members` ghi tất cả hoặc không ghi gì** (database 20270102): một
  dòng hỏng (vi phạm quy tắc, lệch phiên bản, trùng mã) thì các dòng đã ghi
  trong lần gọi đó được hoàn lại. Kết quả vẫn trả đủ từng dòng; dòng lẽ ra
  ghi được mang `ok: true` kèm `rolled_back: true` để app (kể cả bản cũ) báo
  đúng người, đúng lý do. App chia lô lớn thành nhiều lần gọi: lần sau hỏng
  thì các lần trước đã nằm trong database, app báo "Mới lưu được X/Y người"
  (`PartialSaveError`) và tải lại theo máy chủ.
- **Vi phạm có sẵn không khóa lần ghi**: dòng đang có trong database mà lần
  ghi không đổi cột nào các quy tắc R2/R3/R7/R10 xét (vai trò, đời, bố, chồng,
  mẹ, loại con, bố đẻ, loại vợ), và người nó trỏ tới cũng không đổi vai trò,
  đời, bố trong đợt ghi, thì vẫn ghi được. Nhờ vậy người thiếu bố hay lệch đời
  từ trước vẫn sửa được ngày giỗ, ghi chú; cổng phía trình duyệt
  (`newBlockingIssues`) cũng chỉ tính lỗi mới. R1 luôn chặn.
- **Thứ tự anh chị em** (`thu_tu`): sau mỗi lần ghi, app xếp lại theo tuổi
  CHỈ các nhóm anh chị em bị lần ghi đụng tới và gửi luôn những người bị đổi
  số lên máy chủ trong cùng lần ghi (`planSiblingOrder`,
  `src/utils/genealogyRules.ts`), để máy khác và bản in thấy cùng thứ tự.
  Nhóm có người mà tài khoản không ghi được (anh em ngoài chi) thì giữ nguyên.
  Quy tắc trong một nhà, tức các con cùng một bố (`reassignThuTuByAge`, chốt
  1/2027): app chỉ xếp khi dữ liệu đủ để quyết định.
  - **Nhà đủ năm sinh** (mọi người con đều rõ năm sinh): xếp theo năm sinh
    tăng dần, cùng năm sinh giữ thứ tự đang có, đánh lại số 1..n. Đổi chỗ bằng
    tay hai người ở nhà này vẫn bị xếp lại; muốn đổi phải sửa năm sinh.
  - **Nhà còn người chưa rõ năm sinh: giữ nguyên thứ tự trong phả**, kể cả số
    cách quãng (phả có thể đếm cả người không ghi tên). Năm sinh không xếp
    được chỗ cho người chưa rõ năm sinh, còn dời những người rõ năm sinh
    quanh họ là khẳng định một thứ tự không ai ghi. Ghi ô nào của ai trong nhà
    đó cũng không làm ai đổi số; thêm con mới thì đứng ở số đã ghi. Khi người
    cuối cùng được điền năm sinh thì nhà đó thành đủ năm sinh và được xếp
    theo tuổi.
    Trước 1/2027, nhà có từ 2 năm sinh là bị xếp và người chưa rõ năm sinh bị
    đưa xuống cuối, nên con trưởng chưa rõ năm sinh mất chỗ thứ 1 (kéo theo
    sao con trưởng, đích tôn và xưng hô) mỗi khi một người em được ghi. Những
    nhà đã bị xáo như thế không tự về như phả: phải ghi lại số Thứ tự.
  - Đặt thứ tự bằng tay ở nhà còn người chưa rõ năm sinh: số gõ vào ô Thứ tự
    hoặc nút mũi tên được giữ ở các lần ghi sau. Gõ một số đang có anh chị em
    giữ thì người vừa được đặt số nhận đúng số đó, những người đứng sau lùi
    một chỗ (`shiftForHandPlaced`; gõ 2 cho người đang thứ 9 thì người thứ
    2..8 thành 3..9). App không chèn, giữ y số đã gõ, khi các anh chị em còn
    trùng số với nhau hoặc khi số cách quãng khiến đánh lại không cho đúng số
    đã gõ.
  - Màn So sánh hiện khung "App sẽ tự đổi số thứ tự của N người" kèm tên, năm
    sinh, số cũ và số mới (`siblingOrderChanges`, cùng phép xếp với lúc ghi),
    vì những người bị đổi số theo không có ô tích riêng. Nhập CSV vào nhà còn
    người chưa rõ năm sinh: ô Thứ tự nào được tích thì ghi đúng số đó, bỏ
    tích thì giữ số đang có; không còn chuyện ghi một ô là cả nhà bị xếp lại.
- **Hoàn tác** (`src/utils/hoanTac.ts`): mỗi mục giữ phần chênh lệch của đúng
  thao tác đó (ô nào đổi kèm giá trị cũ, ai được thêm, ai bị xóa). Bấm Hoàn
  tác là đảo phần đó trên cây HIỆN TẠI rồi mở màn So sánh; những gì người khác
  sửa, thêm sau đó giữ nguyên. Mục không có phần chênh lệch (ghi dở một phần)
  thì so với ảnh chụp cả cây và mở ra chưa tích ô nào.
- `members_delete_guard` chặn xóa người khi còn người khác trỏ tới. Xóa được
  thì dọn ảnh, bài kể, mộ phần, lượt xác nhận của người đó và bỏ gắn tin họ,
  vì app cấp lại mã còn trống cho người thêm sau. Cùng lý do đó, số điện
  thoại, địa chỉ của người bị xóa trong nhật ký sửa được che ("đã ẩn khi xóa
  người", dòng nhật ký vẫn còn), đề xuất sửa của người đó bỏ hai ô này và đề
  xuất đang chờ chuyển sang từ chối.
- **Lượt xác nhận** (`member_confirmations`): trigger
  `member_confirmations_guard` đặt tài khoản ghi (`created_by`) và giờ ghi,
  giới hạn độ dài, chỉ nhận người có trên cây, mỗi tài khoản tối đa 200 lượt
  một ngày.
- **Nhật ký**: trigger `members_log_change` ghi từng ô đổi vào
  `member_changes`, kèm tài khoản thật (`actor_user_id`) bên cạnh tên hiển
  thị. Admin khôi phục từng giá trị từ màn Lịch sử thay đổi.
- **Đề xuất**: trigger `pending_requests_guard` ép người gửi là tài khoản đang
  đăng nhập, trạng thái ban đầu `PENDING` và chỉ cho đổi sang `APPROVED` hoặc
  `REJECTED`; mỗi tài khoản (trừ Admin) tối đa 300 đề xuất đang chờ, mọi cột
  chữ có giới hạn độ dài (ghi chú 2.000, nội dung 20.000, tên người gửi 200,
  `type` 60, `target_id` và `req_id` 200 ký tự). Thời
  điểm `ts` lấy theo giờ máy chủ, tăng dần theo từng người được đề xuất
  (`approve_request` xử lý đề xuất sửa cùng một người theo `ts`). Mã trong
  `changes.id` phải trùng `target_id`; chữ `[Bỏ qua` trong họ tên / ghi chú
  người gửi bị đổi thành `(Bỏ qua` (lệnh bỏ qua quy tắc chỉ dành cho Admin).
- **Duyệt**: `approve_request(id, rows)` ghi người và đổi trạng thái đề xuất
  trong cùng một giao dịch. Đề xuất thêm người chỉ ghi đúng một người MỚI
  (trùng mã thì báo, không ghi đè); kèm theo chỉ được là anh chị em cùng bố
  của người mới (để ghi thứ tự mới của họ), ghi theo khóa phiên bản. Đề xuất
  sửa phải có dòng của chính người được đề xuất. Ô nào trên hồ sơ đã đổi sau lúc gửi đề xuất thì màn duyệt bắt
  chọn giữ giá trị hiện tại hay dùng giá trị đề xuất.

## 5. Số điện thoại và địa chỉ

Đây là dữ liệu cá nhân theo Luật Bảo vệ dữ liệu cá nhân (hiệu lực
01/01/2026), nên chặn ngay ở database:

- Vai trò `authenticated` không có quyền đọc hai cột `so_dien_thoai`,
  `dia_chi` của `members`. App đọc qua `member_contacts()`, hàm này lọc bằng
  `can_see_contact()`: chính người đó, trưởng chi (người trong chi) và Admin.
  Tài khoản dùng chung không thấy của ai.
- Nhật ký sửa chỉ trả dòng số điện thoại, địa chỉ cho người được xem.
- `save_members` giữ giá trị đang lưu khi dòng gửi lên không có hai cột này.
- Trang xác nhận theo chi (`/xac-nhan/<id>`) không hiện hai cột này.

## 6. Ảnh và ghi âm

Kho `gia-pha-media` riêng tư, mỗi tệp tối đa 25 MB, nhận ảnh, âm thanh, video
`webm` và `mp4`. Tài khoản đã duyệt được đọc; Admin tải lên mọi nơi; Thành
viên (trừ tài khoản dùng chung) chỉ tải ảnh đại diện vào
`avatars/<mã người có trên cây>/<tên tệp>` (`member_id_exists()`). Ảnh được nén ở
trình duyệt trước khi tải lên: ảnh đại diện 512 px, ảnh tư liệu 1600 px
(`src/utils/media.ts`). Mỗi tài khoản không phải Admin tải vào `avatars/` và
`su-kien/` tối đa 600 tệp và 300 MB trong 24 giờ (`media_upload_quota_ok()`,
database 20270102), để một tài khoản không làm đầy kho 1 GB.

**Ký ức và lời kể** (`member_stories`): Admin ghi mọi người. Trưởng chi (không
phải tài khoản dùng chung) thêm, sửa, xóa bài kể của người trong chi mình
(RLS `ms_branch_insert`, `ms_branch_update`, `ms_branch_delete`: `my_role() =
'truong_chi'` và `member_id` thuộc `my_branch_ids()`); tệp ghi âm của bài phải
nằm đúng `<mã người>/audio-…`. Trên máy, `audio_url` là link ký để nghe; khi
lưu lại bài, trình duyệt đổi về đường dẫn trong kho (`storagePathFromUrl`,
`src/utils/mediaPath.ts`) rồi mới ghi. Ở kho, hai quy tắc "gia-pha-media truong-chi
member files insert/delete" cho trưởng chi tải, xóa tệp `audio-*` (ghi âm) và
`mo-*` (ảnh mộ) ngay trong thư mục của người thuộc chi mình, không chạm được
ảnh đại diện, ảnh tư liệu hay tệp của chi khác. Màn **Các
cụ cao tuổi** (`src/utils/caoTuoi.ts`, `src/components/CacCuModal.tsx`) chỉ
đọc dữ liệu đã có (năm sinh, bài kể, ghi âm) để lập danh sách mừng thọ và
danh sách cụ cần ghi lời.

**Sự kiện & Album** (`src/lib/suKien.ts`, `src/utils/suKien.ts`,
`src/components/EventAlbumModal.tsx`):

- Ảnh nằm ở `su-kien/<mã sự kiện>/anh-<thời điểm>-<ngẫu nhiên>.jpg`, kèm bản
  nhỏ `…-nho.jpg` (cạnh dài 1600 px và 480 px, nén ở trình duyệt).
- Admin và trưởng chi tạo, sửa sự kiện qua `save_family_event()`; trưởng chi
  chỉ sửa sự kiện mình tạo. `delete_family_event()`: Admin xóa mọi sự kiện,
  trưởng chi chỉ xóa sự kiện mình tạo khi chưa có ảnh. Hàm trả danh sách tệp
  để trình duyệt xóa khỏi kho.
- Tải ảnh: tệp lên kho trước (quy tắc "gia-pha-media su-kien insert": đã
  duyệt, không phải tài khoản dùng chung, đúng thư mục của sự kiện có thật,
  tên tệp chưa được ảnh nào dùng (`event_file_registered()`), còn hạn mức),
  rồi gọi `add_event_photo()`; hàm kiểm tệp có trong kho, không trùng, chú
  thích tối đa 500 ký tự, tối đa 100 người trong ảnh (chỉ giữ mã có trên
  cây), Thành viên có tối đa 200 ảnh đang chờ. Admin và trưởng chi tải là
  duyệt luôn; Thành viên tải thì `cho_duyet`.
- Ai thấy ảnh nào (RLS `ep_read`): ảnh đã duyệt thì mọi người đã duyệt; ảnh
  chờ duyệt thì Admin, người gửi, và trưởng chi khi người gửi gắn với người
  trên cây thuộc chi mình. Ảnh của tài khoản chưa gắn với ai trên cây chỉ
  Admin duyệt.
- `update_event_photo()` sửa chú thích và người trong ảnh,
  `approve_event_photo()` duyệt (tệp lớn và tệp nhỏ phải còn trong kho; người
  gửi xóa được tệp của ảnh đang chờ, thiếu tệp thì từ chối ảnh),
  `delete_event_photo()` xóa (trả đường dẫn tệp). Quyền chung ở `can_manage_event_photo()`: Admin; trưởng chi với ảnh
  mình tải; người gửi và người duyệt được khi ảnh còn chờ.
- Trình duyệt xóa tệp khỏi kho **trước** rồi mới gọi hàm xóa dòng, vì quy tắc
  "gia-pha-media su-kien delete" (`can_delete_event_file()`) cần dòng ảnh còn
  đó để biết ai có quyền. Tệp dùng cho nhiều dòng thì phải được sửa **mọi**
  dòng đó mới xóa được. `add_event_photo()` không nhận bản nhỏ trùng ảnh lớn
  hay bản nhỏ của ảnh khác (để xóa một ảnh chờ duyệt không kéo theo tệp của
  ảnh đã duyệt). Tệp mồ côi (tải lên mà chưa ghi được dòng) do chính người tải
  hoặc Admin xóa.
- Tệp trong `su-kien/` chỉ đọc được (liệt kê, lấy link ký) theo
  `can_read_event_file()`: tệp của ảnh mà người gọi đọc được dòng
  `event_photos` (cùng điều kiện với `ep_read`), hoặc tệp chưa gắn ảnh nào do
  chính người gọi tải lên; Admin đọc hết. Tệp của ảnh đang chờ vì thế không lộ
  cho tài khoản khác, kể cả khi biết đường dẫn (database 20270102).
- Tên tệp đang được một ảnh dùng thì không tải đè được: trước đây người gửi
  xóa tệp lớn lúc ảnh còn chờ, đợi duyệt xong rồi tải tệp khác vào đúng đường
  dẫn cũ.
- `media_storage_usage()` (chỉ Admin): số tệp và tổng dung lượng kho, để app
  cảnh báo khi gần 1 GB của gói miễn phí.

**Ảnh mộ** (`src/lib/graves.ts`, `src/components/MemberGraveSection.tsx`):
ảnh nén 1600 px, tải lên `<mã người>/mo-<thời điểm>-<ngẫu nhiên>.jpg`, rồi gọi
`set_grave_photos(mã người, cả danh sách ảnh muốn giữ)`. Hàm kiểm quyền (Admin,
trưởng chi trong chi), bỏ trùng, tối đa 6 ảnh, mỗi đường dẫn phải đúng thư mục
`<mã người>/mo-` và ảnh mới phải có trong kho. Không ghi được thì trình duyệt
xóa tệp vừa tải. Bỏ một ảnh: gọi hàm với danh sách còn lại trước, rồi mới xóa
tệp (lỗi xóa tệp thì để tệp mồ côi, không ảnh hưởng gì).

**Chuẩn bị sự kiện** (`src/lib/chuanBi.ts`, `src/utils/chuanBi.ts`,
`src/components/EventPrepSection.tsx`): hiện cho sự kiện không phải `tu_lieu`,
có ngày chưa qua quá 7 ngày (hoặc chỉ có năm chưa qua).
`rsvp_family_event()` cho mỗi tài khoản (trừ dùng chung) tự báo nhà mình, báo
0 người lớn và 0 trẻ em là xóa dòng. `save_event_rsvp()` để Admin, trưởng chi
ghi hộ (trưởng chi chỉ gắn người trong chi) hoặc sửa dòng; quyền sửa, xóa ở
`can_manage_rsvp()`: Admin, chủ dòng, trưởng chi với dòng mình ghi hay nhà
thuộc chi. `save_event_task()`, `delete_event_task()`, `set_event_meal_size()`
chỉ Admin, trưởng chi; tối đa 100 việc, 1000 dòng báo mỗi sự kiện. Số mâm tính
ở trình duyệt: (người lớn + trẻ em / 2) chia số người một mâm, làm tròn lên.

**Tin hiếu hỷ** (`src/lib/tinHo.ts`, `src/utils/tinHo.ts`,
`src/components/TinHoModal.tsx`): `save_family_news()` đăng hoặc sửa; tin hiện
ngay khi người đăng là Admin, hoặc trưởng chi và tin không gắn người hay gắn
người trong chi; còn lại `cho_duyet` (mỗi người tối đa 20 tin chờ). Duyệt
(`can_review_news()`): Admin, trưởng chi khi người được nói tới hoặc người gửi
thuộc chi. Sửa, xóa (`can_manage_news()`): Admin, người duyệt được, người đăng
(Thành viên chỉ khi tin còn chờ). Mốc "đã xem" để đếm tin mới giữ trong
`localStorage` của từng máy. Mốc tang lễ tính ở trình duyệt từ ngày mất bằng
`src/utils/lunar.ts`: giỗ hằng năm theo ngày âm của ngày mất (mất tháng nhuận
thì giỗ tháng thường; năm sau tháng thiếu thì lùi về 29), 49 và 100 ngày tính cả
ngày mất. **Ghi đã mất lên cây** mở form sửa trực tiếp sẵn có, điền trước
tình trạng, ngày mất, ngày giỗ và ô nguồn; người sửa vẫn bấm Lưu như thường.

**Phiếu soát** (`src/lib/phieuSoat.ts`, `src/utils/phieuSoat.ts`,
`src/components/PhieuSoatModal.tsx`): `save_clan_questions()` (Admin) nhận mảng
tối đa 300 câu, thêm hoặc sửa theo `ma`, không đụng trạng thái, kết luận, góp ý;
cả tệp vào hoặc không câu nào vào. `close_clan_question()` chốt kèm kết luận
hoặc mở lại, `delete_clan_question()` xóa kèm góp ý (Admin). `add_clan_answer()`:
mọi vai trò; tài khoản riêng lấy tên theo tài khoản, tài khoản dùng chung phải
gõ tên; câu đã chốt không nhận thêm; tối đa 200 góp ý mỗi câu, mỗi giờ 60 góp ý
một tài khoản (dùng chung 200). `delete_clan_answer()`: Admin hoặc người gửi, trừ
tài khoản dùng chung. Góp ý không tạo đề xuất và không sửa cây. Mốc "đã xem" để
đếm góp ý mới giữ trong `localStorage`. Bản chạy thử giữ trong bộ nhớ, tải lại
trang là hết.

Tệp nhập là mảng JSON, mỗi câu gồm `ma`, `cau_hoi` (bắt buộc), `nhom`,
`chi_tiet`, `dang_ghi`, `goi_y`, `member_ids`, `thu_tu`.

**Tộc ước** (`src/lib/tocUoc.ts`, `src/utils/tocUoc.ts`, thẻ thứ hai của
`src/components/FamilyHistoryModal.tsx`): cùng cách viết với Lịch sử dòng họ
(`#` tiêu đề, `-` gạch đầu dòng); dòng bắt đầu "Điều N." in đậm phần số điều,
dòng "Chương …" in đậm. Không có Supabase (bản chạy thử) thì lưu ở
`localStorage`.

**Ông nhiều vợ** (`src/utils/nhieuVo.ts`): `soNhieuVo(members)` trả số ①②③
của từng bà (chỉ khi chồng có từ 2 vợ; dùng `thu_tu` nếu mọi bà có thứ tự > 0
không trùng, không thì đếm 1, 2… theo thứ tự xếp trên cây) và số của mẹ từng
người con (bố từ 2 vợ, `id_me` là một trong các bà). Cây (`OrgChartCanvas`:
số trước tên bà, "② con bà hai" trên thanh thẻ con), bảng chi tiết và Sách
gia phả dùng chung. Hai bản in poster 120×240 cm (`drawPoster`,
`drawRowPoster`) vẽ số tròn trước tên bà và tên con (`soTronCuaDong`,
`drawPosterSoTron` trong `posterDraw.ts`): chỉ vẽ thêm, bố cục đã canh vừa
khổ giữ nguyên; số đặt ở dòng tên đầu còn đủ chỗ trong ô, đường kính tối đa
5 mm, không dòng nào đủ chỗ thì tâm số nằm trên viền trái ô. Con trưởng
(`computeEldestSonIds`) xếp con trai theo hạng mẹ (`hangMe`: vợ cả 0, bà hai
1…; chưa ghi mẹ hoặc mẹ không phải vợ của bố thì 0) rồi `thu_tu`; đích tôn
tính theo con trưởng đó.

**Con nuôi, con thừa tự, con riêng** (database 20261225; `src/utils/loaiCon.ts`):
hai cột `members.loai_con` (`''` con đẻ, `thua_tu`, `nuoi`, `rieng`; check ở
bảng) và `members.id_bo_de` (bố hoặc mẹ đẻ trên cây, chỉ cho `nuoi`,
`thua_tu`). Người con vẫn treo dưới `id_bo` như mọi người con khác: với
`thua_tu`/`nuoi` là bố nhận (bố nuôi), `id_me` là mẹ nuôi; với `rieng`,
`id_bo` là cha dượng và `id_me` là mẹ đẻ. Không vẽ nét nối sang bố đẻ (nét
đó cắt ngang cây); thay bằng nhãn chữ viền đứt trên thanh thẻ (`LoaiConChip`
trong `SymbolBadges.tsx`, bản in ảnh thêm "• Thừa tự" sau "Thứ Y"), dòng
"Bố đẻ" và "Con đẻ đã làm con … nhà khác" trong bảng chi tiết (`conDaChoDi`),
câu "Con thừa tự của ông X… Con đẻ của ông Z" trong Sách gia phả. Hai bản
poster 120×240 cm ghi nhãn nhỏ khi đủ chỗ (xem đoạn Vợ kế, vợ lẽ dưới đây).

- Phạm vi chi (`branch_member_ids`) đi theo `id_bo` như cũ, không theo
  `id_bo_de`: trưởng chi ghi được bố đẻ ở chi khác cho người trong chi mình.
  Xóa một người đang là bố đẻ của ai đó bị chặn như xóa người có con.
- `save_members` đọc hai cột chỉ khi bản ghi gửi lên có khóa đó (app cũ không
  gửi thì giữ nguyên), kiểm **R10** (chặn): loại con hợp lệ; vợ/con dâu không
  ghi loại con; có loại con thì phải có `id_bo`; chỉ `nuoi`/`thua_tu` ghi bố
  đẻ; bố đẻ khác bố nuôi, có thật (R2), không phải vợ/con dâu. R7 xét cả vòng
  qua bố đẻ. `src/utils/dataRules.mjs` kiểm giống thế ở trình duyệt, thêm cảnh
  báo thừa tự chưa ghi bố đẻ; R6 (tuổi bố con) dùng bố đẻ khi có.
- Con trưởng (`computeEldestSonIds`): bỏ `rieng`, xếp theo `hangLoaiCon` (con
  đẻ 0, thừa tự 1, nuôi 2) rồi hạng mẹ rồi `thu_tu`.
- Ô nhập: `LoaiConFields.tsx` (chọn loại con, lọc và chọn bố đẻ) trong form đề
  xuất (thêm con, sửa người có bố) và form sửa trực tiếp; bảng sửa nhiều người
  có hai cột riêng. CSV/JSON cũ thiếu hai cột thì màn nhập giữ giá trị đang có.

**Vợ kế, vợ lẽ** (database 20261226; `chuanLoaiVo`, `LOAI_VO_INFO` trong
`src/utils/nhieuVo.ts`): cột `members.loai_vo` (`''` vợ cả hoặc chưa rõ, `ke`
vợ kế, `le` vợ lẽ; check ở bảng), chỉ cho `vo_dau`. `save_members` đọc cột chỉ
khi bản ghi có khóa `loai_vo` (app cũ giữ nguyên) và kiểm R10: giá trị hợp lệ,
người không phải vợ/con dâu không ghi loại vợ; `dataRules.mjs` kiểm giống thế.
Số ①②③ (`soNhieuVo`) vẫn theo `thu_tu` của các bà. `hangMe` xếp các bà không
phải vợ lẽ trước (giữ thứ tự), vợ lẽ sau, nên con trưởng là con trai lớn nhất
của bà vợ chính có con trai; không bà vợ chính nào có con trai thì sang con vợ
lẽ. Nhãn `LoaiVoChip` (viền đứt, như `LoaiConChip`) trên dòng bà vợ ở thẻ cây
và bảng chi tiết; Sách gia phả thêm "(vợ lẽ)". Ô nhập: form sửa trực tiếp, form
đề xuất (thêm vợ, sửa bà vợ), cột `loai_vo` trong bảng sửa nhiều người, CSV 27
cột (tệp 23/24/26 cột nhập được, màn nhập giữ giá trị đang có).

Poster 120×240 cm (`nhanLoaiPoster`, `xepNhanPoster`, `datNhanPoster`,
`vePosterNhan` trong `posterDraw.ts`, dùng chung cho `drawPoster` và
`drawRowPoster`): mỗi người có loại con / loại vợ được một nhãn chữ nhỏ viền
đứt ("thừa tự", "con nuôi", "con riêng", "vợ kế", "vợ lẽ", cỡ chữ bằng nửa dòng,
không dưới 2,6 mm). Đặt ở dòng đầu tiên của người đó còn chỗ: đủ chỗ bên phải
thì chữ giữ giữa ô; không đủ thì dịch chữ sang trái cho chữ + nhãn cân giữa ô
(dòng có số ①②③ thì chỉ dùng chỗ bên phải). Không dòng nào vừa thì nhãn thành
dòng riêng ngay dưới người đó nếu ô còn trống theo chiều dọc (ô hàng ngang cao
bằng nhau nên ô ít chữ thường còn chỗ; poster theo cành chỉ ở người cuối của
ô khối để không đẩy chữ qua vạch ngăn). Không còn chỗ thì bỏ nhãn: bố cục đã
canh khổ không đổi, `kiem-pha-do.mjs` vẫn đạt.

**Thắp hương tưởng niệm** (database 20261226; `src/utils/thapHuong.ts`,
`src/lib/thapHuong.ts`, `src/components/ThapHuongSection.tsx` trong bảng chi
tiết người đã mất): bảng `memorial_incense`. `light_incense(member, lời)`:
tài khoản đã duyệt, không phải tài khoản dùng chung; chỉ người `da_mat` có trên
cây; ngày tính theo giờ Việt Nam (`incense_today()` = UTC + 7 giờ); đã thắp
hôm nay thì chỉ sửa lời (lời trống giữ lời cũ); tối đa 100 nén một tài khoản
một ngày; lời gọn khoảng trắng, tối đa 200 ký tự. `clear_incense_message(id)`:
người viết, Admin, trưởng chi khi người đã mất thuộc chi mình; chỉ xóa lời,
nén vẫn tính. Ba hàm đều trả `{tong, hom_nay, da_thap, loi_cua_toi, loi[]}`.
Bản chạy thử lưu trong `localStorage` (`gia-pha-thap-huong-v1`) với cùng quy
tắc (`thapCuc`, `tomTatCuc`, `xoaLoiCuc`). Máy chủ chưa chạy schema mới thì
mục ẩn với mọi người, Admin thấy một dòng nhắc chạy lại `schema.sql`.

**Kiểm tra trước khi cưới** (`src/utils/honNhan.ts`,
`src/components/HonNhanModal.tsx`, nút **Trước khi cưới** nhóm "Tra cứu"):
tính hết ở trình duyệt từ danh sách người đã tải, không gọi máy chủ.

- Bố mẹ đẻ của một người lấy theo `boMeDeIds` (`loaiCon.ts`): con đẻ là
  `id_bo` và `id_me` (nối theo mẹ thì `id_bo` là con gái trong họ); con nuôi,
  thừa tự là `id_bo_de`; con riêng của vợ là `id_me`. Tìm tổ tiên hai bên theo bề rộng, tổ chung gần nhất là
  người có số đời lớn hơn của hai bên nhỏ nhất. Đếm đời như Luật Hôn nhân và
  gia đình 2014, Điều 3 khoản 18: tổ chung là đời 1, anh chị em ruột đời 2,
  con chú con bác, con cô con cậu con dì đời 3.
- Mức: `cam` (trực hệ; cả hai trong ba đời; bố/mẹ của vợ/chồng; vợ/chồng của
  bố/mẹ mà không phải bố/mẹ đẻ, tức mẹ kế, cha dượng); `le_ho` (ngoài ba đời
  nhưng trong lệ họ `app_settings.le_ho_doi`); `xa`; `khong_thay`. Đường nối
  đi qua con gái trong họ được ghi là bên ngoại.
- Con nuôi: cấm thêm cha mẹ nuôi với con nuôi, con thừa tự (Luật HN&GĐ 2014
  Điều 5 khoản 2 điểm d; mẹ nuôi tính là vợ của bố nuôi khi chưa ghi `id_me`,
  lúc đó ghi "mẹ nuôi hoặc mẹ kế"), cha dượng với con riêng, và bố mẹ nuôi của
  vợ/chồng. Sau khi xét theo máu, tính lại một lần **theo cây** (`taoNguCanh(
  members, 'cay')`, mọi người theo `id_bo`/`id_me`): gần hơn theo máu thì ghi
  thêm giải thích, mức `le_ho` nếu trong lệ họ, không thì `xa` với tiêu đề
  "Người trong họ theo cây, không cùng dòng máu: pháp luật không cấm"
  (`quanHe.theoCay`).
- Người ngoài cây: tên (bỏ dấu, ít nhất 2 chữ) của chính người ấy, bố, mẹ,
  ông bà nội ngoại so với `ho_ten` và từng tên trong `ten_khac` (bỏ chữ "húy",
  "tự", "tên thường gọi"…): trùng hẳn, hoặc gần giống khi cùng họ, cùng tên,
  thiếu tên đệm. Tên bố, ông nội, ông ngoại còn dò trong `thong_tin_chong` của
  con gái trong họ (con gái đó là mẹ, bà nội, bà ngoại của người ấy). Người
  trùng tên được coi là tổ tiên của người ấy cách k đời (bố mẹ 1, ông bà 2);
  mẹ, bà là con dâu trong họ thì tính cả ông chồng. Năm sinh lệch (bố mẹ hơn
  dưới 14 hoặc trên 60 tuổi, đã mất trước khi người ấy sinh) thì ghi "có thể
  chỉ trùng tên" và không tính vào mức chung. Thông tin người ấy chỉ ở trong
  bộ nhớ của hộp, đóng hộp là xóa; không ghi `localStorage`, không gửi đi.
- **Ghi bên ngoại**: con gái trong họ (và con của con gái) từ đời lớn nhất
  còn sống lùi 3 đời trở xuống, đã ghi chồng/vợ hoặc từ 25 tuổi, chưa có con
  trên cây; bỏ qua người có ghi chú "không có con", "mất sớm"….
- **Lệ họ**: Admin đặt trong hộp (lưu `app_settings.le_ho_doi` qua
  `saveLeHo` của kho dữ liệu). Database chưa có cột thì cài đặt khác vẫn lưu
  được (không gửi cột lạ), riêng lệ họ báo cần chạy SQL mới.

## 7. Hàm máy chủ trên Vercel

| Đường dẫn | Ai gọi | Việc |
|---|---|---|
| `/api/keep-alive` | Cron 00:00 UTC | Đọc một dòng `app_settings` để Supabase gói Free không tự tạm dừng |
| `/api/remind-gio` | Cron 01:00 UTC | Gửi một thư nhắc giỗ qua Resend tới email Admin đặt, ở các mốc N ngày (mặc định 7), 3, 1 ngày trước và sáng ngày giỗ; ghi mốc đã gửi vào `gio_reminder_log`, lỡ ngày thì nhắc bù. Mỗi trưởng chi đã bật `nhan_nhac_gio` nhận thêm một thư riêng chỉ gồm giỗ trong chi mình (chi tính trong `api/_branch.ts`, giống `branch_member_ids`), ghi vào `gio_reminder_log_chi` |
| `/api/shared-account` | Admin (kèm phiên đăng nhập) | Tạo, đổi mật khẩu, tắt tài khoản dùng chung |
| `/api/provision-account` | Admin (kèm phiên đăng nhập) | Cấp tài khoản, đặt lại mật khẩu |

Hai hàm cron cần `CRON_SECRET`: `remind-gio` không chạy nếu thiếu, `keep-alive`
vẫn chạy nhưng để ngỏ. Hai hàm còn lại kiểm người gọi là Admin đang hoạt động.
Tệp `api/_*.ts` là phần dùng chung, không phải đường dẫn gọi được.
`api/_lunar.ts` là bản sao của `src/utils/lunar.ts`: sửa một bên thì sửa cả
bên kia.

## 8. Quỹ họ

Tệp `supabase/migrations/101_quy_ho.sql`, chạy sau `schema.sql`. Mọi bảng
`quy_*` bật RLS và không cấp quyền trực tiếp cho ai; app chỉ đi qua các hàm
`quy_*`, mỗi hàm tự kiểm quyền theo vai trò, chi và thủ quỹ. Chi tiết:
[QUY-HO.md](QUY-HO.md).

**Trang đầu** (`src/components/TrangDau.tsx`, `src/utils/trangDau.ts`): lớp
phủ lên vùng cây (cây vẫn giữ chỗ đang xem), chỉ khi đang ở thẻ Sơ đồ và đã
có người. Khi đang mở thì ẩn dải nhắc giỗ và hàng tìm kiếm trên điện thoại
(trang đầu đã có hai thứ đó). Chọn một người (`jumpAndFocusMember`), bấm thẻ
Sơ đồ / Sửa & Nối hay "Thêm công cụ" thì đóng; các hộp mở từ ô to đóng lại thì
về trang đầu. Có tự mở khi vào hay không: `localStorage`
`gia_pha_trang_dau_v1` = `'1'` (mở) hoặc `'0'` (không); chưa có thì mở với
Thành viên, tài khoản dùng chung, không mở với Admin, trưởng chi
(`moTrangDauKhiVao`). Xét một lần cho mỗi vai trò sau khi tải xong, nên đăng
nhập Admin giữa chừng thì trang đầu tự đóng.

## 9. Âm lịch, bản in

- Âm lịch tính theo thuật toán của Hồ Ngọc Đức (`src/utils/lunar.ts`). Ngày
  giỗ âm do người dùng gõ tự do ("15/7", "rằm tháng 7", "mùng 5 tháng
  Giêng"…); ngày 30 của tháng thiếu dời về 29.
- Bản in khổ 120×240 cm vẽ bằng canvas (`src/utils/printExport.ts`,
  `posterLayout.ts`, `posterRowLayout.ts`). Cây không vừa khổ dù đã dùng cỡ
  chữ nhỏ nhất thì báo lỗi nói rõ vượt chiều nào; khi đó in theo chi hoặc
  theo đời.
- Bản in khổ A4 (Sách gia phả, Sổ bàn giao) không vẽ canvas mà dựng HTML
  trong `src/components/PrintView.tsx` rồi gọi hộp in của trình duyệt; người
  dùng chọn máy in hoặc "Lưu dưới dạng PDF". Khi in, lớp `in-trang` trên
  `<body>` ẩn mọi thứ khác; khổ giấy, lề, số trang ở `@page trang-a4` trong
  `src/index.css` (số trang hiện trên Chrome, Edge 131 trở lên).
- Nội dung sách do `src/utils/sachGiaPha.ts` dựng (hàm thuần, có test): người
  huyết thống có mục riêng đánh số theo đời, trong đời theo thứ tự đi cây; vợ
  ghi trong mục của chồng; lịch giỗ, mộ phần, bảng vàng trỏ về số mục. Sách
  không đọc số điện thoại, địa chỉ, tọa độ mộ, và bỏ ghi chú cảnh báo OCR
  (có chữ "mờ", "chưa chắc", "kiểm tra", kể cả khi đã đánh dấu "Đã xem lại":
  `hasOcrWarningText`). Cảnh báo "Ghi chú cần xem lại" trên cây và trong tab
  Sửa & Nối thì dùng `noteNeedsReview`: hết khi ghi chú có "đã kiểm tra / đã
  xem lại…" hoặc người đó đã có tích xanh xác nhận.

## 10. Phiên bản database

`schema_version()` (trong `schema.sql`) và `quy_schema_version()` (trong
`101_quy_ho.sql`) trả một số dạng năm tháng ngày; ai cũng gọi được, kể cả
chưa đăng nhập. `src/schemaVersion.ts` ghi số mà bản code cần. Khi Admin mở
app, `AdminSystemBanner` so hai bên và hiện dải đỏ nếu database cũ hơn (hoặc
không gọi được `quy_schema_version()`, như khi chưa chạy 101). `schema.sql`
thu quyền gọi mọi hàm rồi cấp lại từng hàm nhưng chừa các hàm `quy_*`, nên
chạy lại riêng `schema.sql` không làm Quỹ họ mất quyền gọi.
`scripts/trien-khai.mjs` cũng so trước khi đưa code lên. Sửa một
trong hai tệp SQL thì tăng số ở tệp đó và ở `src/schemaVersion.ts`; test
`test-mo-phan-va-phien-ban-db.mjs` kiểm hai nơi khớp nhau.

**Tình trạng hệ thống** (`src/components/SystemStatusModal.tsx`,
`src/utils/heThong.ts`): Admin gọi `system_status()`, nhận một gói gồm phiên
bản database, danh sách Admin (lần đăng nhập cuối lấy từ `auth.users`), số tài
khoản theo vai trò, lần sao lưu gần nhất và lần được gần nhất của từng loại
(từ `backup_log`), dung lượng kho, số lỗi 7 ngày. App tự đánh giá: chỉ có một
Admin, Admin khác quá 180 ngày không vào, sao lưu hỏng hoặc quá 10 ngày chưa
chạy, kho gần đầy, database cũ. Số việc cần lo hiện trên menu Quản trị.
Hai workflow sao lưu gọi `record_backup()` ở bước cuối (`if: always()`,
`continue-on-error`), nên lỗi ghi kết quả không làm hỏng bản sao lưu.

## 11. Kiểm thử

`npm test` chạy mọi `scripts/test-*.mjs` và `scripts/test-*.ts` (tệp `.ts`
được đóng gói bằng esbuild rồi chạy bằng Node). Test database dùng PGlite
(Postgres chạy trong Node) qua `scripts/pg-harness.mjs`, có giả lập
`auth.uid()`, `auth.jwt()`, `auth.users` và kho ảnh, nên không cần Supabase
thật. Phần chỉ có trên Supabase thật (gửi thư đăng nhập, Google, Realtime,
Storage) cần thử trên project thật sau khi triển khai (`docs/TRIEN-KHAI.md`
mục H).
