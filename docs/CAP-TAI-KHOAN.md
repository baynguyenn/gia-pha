# Cấp tài khoản cho người phụ trách gia phả

Admin (trưởng họ) tạo sẵn tài khoản cho trưởng chi và những người giúp ghi
chép gia phả. Tài khoản **được duyệt ngay**: người được cấp không phải tự
đăng ký rồi chờ duyệt. Mỗi tài khoản chọn **một trong hai** cách đăng nhập:

| Cách đăng nhập | Hợp với ai | Người được cấp làm gì |
|---|---|---|
| **Tên đăng nhập + mật khẩu** | Người không dùng email, người lớn tuổi | Mở trang, chọn thẻ **Tên đăng nhập**, gõ tên và mật khẩu Admin đã báo |
| **Email** | Người quen dùng Gmail, email | Mở trang, chọn thẻ **Email** (hoặc bấm **Đăng nhập bằng Google**), dùng đúng email Admin đã nhập; không có mật khẩu |

Các cách khác vẫn dùng song song: con cháu tự đăng nhập bằng Google hoặc
email rồi chờ Admin, trưởng chi duyệt; hoặc vào bằng mật khẩu dùng chung
(`docs/TAI-KHOAN-DUNG-CHUNG.md`).

## 1. Cần có trước

1. Database đã chạy `supabase/schema.sql` bản mới nhất, rồi
   `supabase/migrations/101_quy_ho.sql` (SQL Editor → dán toàn bộ tệp → Run).
   Chạy lại không mất dữ liệu.
2. Trên Vercel đã đặt `SUPABASE_URL` và `SUPABASE_SERVICE_ROLE_KEY` (giống
   tài khoản dùng chung), rồi triển khai bản mới của app.
3. Trong Supabase, **Authentication → Sign In / Providers → Email** đang bật
   (mặc định là bật).

## 2. Cấp tài khoản

1. Đăng nhập bằng tài khoản Admin.
2. Trên thanh đỏ bấm **Quản trị** → **Tài khoản** → thẻ **Cấp tài khoản**.
   Chưa thấy nút **Quản trị** thì bấm **Công cụ** trước.
3. Chọn **Cách đăng nhập**.
4. (Không bắt buộc) **Gắn với người trên cây**: gõ tên không dấu để tìm. Ô họ
   tên đang trống thì app điền sẵn theo tên trên cây.
5. **Họ và tên**: tên này hiện trong lịch sử sửa gia phả.
6. Với **Tên đăng nhập + mật khẩu**:
   - **Tên đăng nhập**: app gợi ý theo họ tên (Nguyễn Văn Bảy →
     `nguyen.van.bay`), sửa lại được. Chỉ gồm chữ thường không dấu, số, dấu
     chấm, gạch dưới, gạch ngang; 3 đến 30 ký tự. Nên ngắn, dễ đọc qua điện
     thoại, ví dụ `chi2.bay`.
   - **Mật khẩu ban đầu**: ít nhất 8 ký tự. Bấm **Tạo ngẫu nhiên** để app
     tạo mật khẩu dễ đọc (không có các ký tự dễ nhầm như 0 và O, 1 và l).
7. Với **Email**: gõ email của người đó. Nếu người này đã tự đăng nhập bằng
   email ấy và đang nằm ở thẻ **Chờ duyệt**, app duyệt luôn tài khoản đó.
8. **Vai trò**: Thành viên, Trưởng chi (chọn thêm người gốc chi), hoặc Admin.
9. Bấm **Cấp tài khoản**.

App hiện đoạn chữ để gửi cho người được cấp (địa chỉ trang, tên đăng nhập,
mật khẩu hoặc email, cách vào). Bấm **Chép để gửi** rồi gửi **riêng** cho
người đó: đưa tận tay, nhắn riêng hoặc đọc qua điện thoại. Không gửi vào nhóm
chung của gia đình. Mật khẩu chỉ hiện lần này.

## 3. Người được cấp đăng nhập

- **Tên đăng nhập**: mở trang gia phả, chọn thẻ **Tên đăng nhập**, gõ tên và
  mật khẩu, bấm **Đăng nhập**. Vào được rồi nên đổi mật khẩu: bấm nút có hình
  chìa khóa ở góc trên bên phải (ghi **Trưởng chi**, **Thành viên** hoặc
  **Admin**) → **Đổi mật khẩu**, gõ mật khẩu đang dùng và mật khẩu mới.
- **Email**: chọn thẻ **Email**, gõ đúng email Admin đã nhập, bấm **Gửi mã
  đăng nhập**, rồi gõ mã số trong thư (hoặc bấm đường dẫn trong thư). Email là
  Gmail thì bấm **Đăng nhập bằng Google** cũng được.

Thẻ **Tên đăng nhập** chỉ hiện trên màn đăng nhập khi đã có ít nhất một tài
khoản tên đăng nhập đang hoạt động. Máy nào đăng nhập lần trước bằng cách nào
thì lần sau mở sẵn thẻ đó.

## 4. Quên mật khẩu, khóa tài khoản

- **Quên mật khẩu** (tài khoản tên đăng nhập): Admin vào **Quản trị → Tài khoản** → thẻ
  **Đang hoạt động**, tìm người đó, bấm **Đặt lại mật khẩu**, gõ hoặc tạo
  ngẫu nhiên mật khẩu mới, bấm **Lưu mật khẩu mới**, rồi báo riêng cho người
  đó. Tài khoản tên đăng nhập không tự lấy lại mật khẩu qua email được.
- Máy đang đăng nhập sẵn vẫn dùng tiếp sau khi đặt lại mật khẩu. Nghi tài
  khoản bị người khác dùng thì bấm **Khóa**: tài khoản mất quyền xem ngay.
  Mở khóa rồi đặt lại mật khẩu khi đã an toàn.
- Tài khoản email không có mật khẩu: muốn chặn thì khóa.

## 5. Lỗi thường gặp

- **"Máy chủ chưa có khóa để tạo tài khoản"**: chưa đặt
  `SUPABASE_SERVICE_ROLE_KEY` trên Vercel, hoặc đặt rồi nhưng chưa triển khai
  lại.
- **"Máy chủ chưa có chức năng cấp tài khoản"**: Vercel đang chạy bản app cũ;
  triển khai bản mới.
- **Báo cần chạy lại tệp `supabase/schema.sql`**: database đang ở bản cũ, làm
  lại mục 1.1.
- **"Tên đăng nhập này đã có người dùng"**: chọn tên khác.
- **"Email này đã có tài khoản"**: người đó đã có tài khoản đang hoạt động
  hoặc đã khóa; tìm trong thẻ **Đang hoạt động** hoặc **Đã khóa** để đổi vai
  trò, mở khóa.
- **"Chưa duyệt được: chưa ai đăng nhập bằng email này (email chưa được xác
  nhận)"** khi duyệt hoặc mở khóa
  (database 20270102): có người đã đăng ký bằng email đó mà chưa nhập mã gửi
  về hộp thư, có thể không phải chủ email. Nhờ đúng người đó tự đăng nhập bằng
  mã email hoặc Google rồi duyệt lại. Cấp tài khoản theo email từ màn **Cấp
  tài khoản** thì app tự xóa tài khoản chưa xác nhận đó và tạo mới.
- **"Email chưa đúng, hoặc máy chủ đăng nhập không nhận địa chỉ này"** khi cấp
  tài khoản tên đăng nhập: xem mục 6.
- **Người được cấp báo "Tên đăng nhập hoặc mật khẩu không đúng"**: kiểm tra
  tên (không dấu, có dấu chấm đúng chỗ) và mật khẩu (chữ hoa, chữ thường,
  không thừa dấu cách); vẫn không được thì đặt lại mật khẩu.
- **Đổi mật khẩu báo cần xác nhận qua email**: project Supabase đang bật
  **Authentication → Providers → Email → Secure password change**. Tắt mục
  này, hoặc để Admin đặt lại mật khẩu giúp.

## 6. Bên trong (cho người cài đặt)

Supabase Auth bắt buộc mỗi người dùng có email, nên tài khoản tên đăng nhập
mang một **email kỹ thuật** dạng `tk.<tên đăng nhập>@<tên miền của trang>`,
ví dụ `tk.chi2.bay@giapha.example.vn`. Người dùng không bao giờ thấy hay gõ
email này. App tạo người dùng với `email_confirm: true` nên Supabase không gửi
thư nào tới địa chỉ đó.

- Tên miền lấy theo `SITE_URL`, rồi tên miền chính của dự án Vercel, rồi tên
  miền của trang đang gọi (bỏ `www.`). Muốn
  dùng tên miền khác (ví dụ Supabase không nhận tên miền của trang), đặt biến
  phía máy chủ `LOGIN_NAME_EMAIL_DOMAIN` trên Vercel rồi triển khai lại. Đổi
  biến này không ảnh hưởng các tài khoản đã cấp.
- Cột `accounts.ten_dang_nhap` giữ tên đăng nhập (`''` = tài khoản email hoặc
  Google). Màn đăng nhập gọi hàm `login_name_email()` để đổi tên sang email kỹ
  thuật rồi đăng nhập bằng mật khẩu. Tên chưa có vẫn trả về một email cùng
  dạng, nên người ngoài không dò được tên nào đang có.
- Cấp tài khoản và đặt lại mật khẩu đi qua hàm máy chủ `/api/provision-account`
  (cần khóa service). Hàm này kiểm người gọi là Admin đang hoạt động, tạo
  người dùng, rồi gọi `provision_account()` của database (chỉ khóa service
  gọi được) để duyệt ngay với họ tên, người trên cây, vai trò. Database từ
  chối thì người dùng vừa tạo bị xóa, không để lại tài khoản dở dang.
