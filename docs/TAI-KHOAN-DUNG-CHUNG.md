# Tài khoản dùng chung cho con cháu đóng góp

Dùng khi muốn con cháu vào xem và bổ sung gia phả ngay, chưa cần mỗi người
một tài khoản. Cả họ dùng **một mật khẩu**. Người có mật khẩu xem được gia
phả và **gửi đề xuất**; Admin (trưởng họ) xem từng đề xuất rồi mới cập nhật
vào gia phả.

## 1. Tài khoản dùng chung làm được gì

| Việc | Tài khoản dùng chung |
|---|---|
| Xem cây gia phả, lịch giỗ, thống kê, tra xưng hô | Được |
| Gửi đề xuất sửa thông tin, thêm con, thêm vợ | Được |
| Góp ý ở **Phiếu soát** (phải ghi họ tên) | Được |
| Sửa trực tiếp vào gia phả | Không |
| Xem số điện thoại, địa chỉ | Không |
| Bấm "Xác nhận thông tin đúng", tải ảnh, ghi lời kể | Không |
| Xem lại các đề xuất đã gửi | Không (nhiều người chung một tài khoản) |

Vào bằng tài khoản dùng chung là thấy **Trang đầu** với ô to cho các cụ (tìm
người, lịch giỗ, văn khấn…). Máy nào không cần thì bỏ dấu ở ô "Mở trang này
mỗi lần vào gia phả" cuối trang.

## 2. Cần có trước khi bật

1. Database đã chạy tệp `supabase/schema.sql` bản mới nhất (SQL Editor →
   dán toàn bộ tệp → Run). Chạy lại không mất dữ liệu.
2. Trên Vercel đã đặt hai biến phía máy chủ `SUPABASE_URL` và
   `SUPABASE_SERVICE_ROLE_KEY`, rồi triển khai lại (Redeploy). Khóa
   `service_role` là khóa bí mật: chỉ dán vào Vercel, không gửi cho ai,
   không dán vào chat, không ghi vào tệp trong repo.
3. Trong Supabase, **Authentication → Sign In / Providers → Email** đang
   bật (mặc định là bật).

Không bắt buộc: biến `SHARED_ACCOUNT_EMAIL` để tự chọn email đăng nhập của
tài khoản dùng chung. Để trống thì app tự đặt `dung-chung@<tên miền của
trang>`. Email này chỉ là tên tài khoản, không cần là hộp thư có thật và
con cháu không phải gõ.

## 3. Bật tài khoản dùng chung

1. Đăng nhập bằng tài khoản Admin.
2. Trên thanh đỏ bấm **Quản trị** → **Tài khoản** → thẻ **Dùng chung**.
   Chưa thấy nút **Quản trị** thì bấm **Công cụ** trước.
3. Gõ mật khẩu vào ô **Đặt mật khẩu dùng chung** (ít nhất 8 ký tự). Nên
   chọn cụm dễ đọc qua điện thoại nhưng người ngoài khó đoán; không dùng
   tên họ hay năm sinh.
4. Bấm **Tạo tài khoản dùng chung**.

Từ lúc này, màn hình đăng nhập của trang có thêm ô **Mật khẩu dùng chung
của dòng họ**.

## 4. Gửi cho con cháu

Gửi vào nhóm riêng của gia đình (Zalo, Messenger…) hai thứ: địa chỉ trang
gia phả và mật khẩu dùng chung. Có thể chép đoạn dưới đây:

> Mời cả nhà vào xem và bổ sung gia phả họ mình.
> 1. Mở trang: (địa chỉ trang gia phả)
> 2. Gõ mật khẩu: (mật khẩu dùng chung) rồi bấm "Vào xem gia phả".
> 3. Thấy thông tin thiếu hoặc sai: bấm vào tên người đó trên cây, chọn
>    "Đề xuất sửa" (hoặc "Thêm con", "Thêm vợ"), điền thông tin, ghi họ
>    tên của mình rồi bấm "Gửi đề xuất".
> Trưởng họ sẽ xem rồi cập nhật vào gia phả. Xin đừng gửi mật khẩu ra
> ngoài gia đình.

## 5. Xem và cập nhật các đề xuất (việc của Admin)

1. Khi có đề xuất mới, nút **Quản trị** trên đầu trang hiện số đỏ. Bấm vào
   đó → **Duyệt đề xuất**.
2. Mỗi đề xuất ghi rõ: của ai (họ tên người gửi tự gõ), gửi lúc nào, ghi
   chú nguồn thông tin, và từng ô muốn đổi (đang ghi gì → đề xuất đổi
   thành gì).
3. Bấm **Duyệt** để cập nhật vào gia phả, hoặc **Từ chối** nếu thông tin
   chưa đúng. Với đề xuất thêm người, nút là **Duyệt, thêm vào gia phả**.
4. Nếu thông tin trên gia phả đã khác lúc người ta gửi, app hỏi từng ô:
   giữ như hiện nay hay dùng giá trị đề xuất.
5. Đề xuất gửi trước được xem trước. Mọi lần duyệt đều ghi vào **Lịch sử
   thay đổi**; duyệt nhầm thì Admin khôi phục được giá trị cũ ở đó.

Người gửi tự gõ họ tên nên app không biết chắc là ai. Thông tin quan trọng
(ngày mất, ngày giỗ, thêm người) nên hỏi lại người gửi hoặc người lớn trong
chi trước khi duyệt.

## 6. Đổi mật khẩu, tắt tài khoản

Vào **Tài khoản → Dùng chung**:

- **Đổi mật khẩu**: gõ mật khẩu mới rồi bấm **Đổi mật khẩu**. Nếu nghi mật
  khẩu cũ đã lộ ra ngoài, tích thêm **Bắt mọi máy đang dùng mật khẩu cũ
  phải đăng nhập lại**.
- **Tắt tài khoản dùng chung**: mọi máy đang dùng tài khoản này không xem
  được gia phả nữa. Các đề xuất đã gửi vẫn còn trong mục Duyệt. Muốn dùng
  lại thì đặt mật khẩu mới và tạo lại.

## 7. Khi nào nên chuyển sang tài khoản riêng

Tài khoản dùng chung hợp với giai đoạn đầu, khi cần nhiều người góp thông
tin nhanh. Về lâu dài, nên mời những người hay cập nhật đăng nhập bằng tài
khoản riêng (Google hoặc email): khi đó app biết đúng ai gửi, người đó xem
lại được đề xuất của mình, bấm xác nhận được, và trưởng chi có thể duyệt
thay Admin trong chi của mình. Hai cách dùng song song được. Người không
dùng email thì Admin cấp sẵn tài khoản tên đăng nhập + mật khẩu
(`docs/CAP-TAI-KHOAN.md`).

## 8. Lỗi thường gặp

- **"Máy chủ chưa có khóa để tạo tài khoản"**: chưa đặt
  `SUPABASE_SERVICE_ROLE_KEY` trên Vercel, hoặc đặt rồi nhưng chưa Redeploy.
- **"Email dành cho tài khoản dùng chung đang thuộc một tài khoản khác"**:
  đặt biến `SHARED_ACCOUNT_EMAIL` sang một email khác rồi Redeploy.
- **Báo cần chạy lại tệp `supabase/schema.sql`**: database đang ở bản cũ,
  làm lại mục 2.1.
- **Màn đăng nhập không có ô mật khẩu dùng chung**: tài khoản dùng chung
  chưa bật hoặc đã tắt; xem mục 3.
- **Con cháu báo "Mật khẩu không đúng"**: kiểm tra gõ đúng chữ hoa, chữ
  thường, không thừa dấu cách; nếu vừa đổi mật khẩu thì gửi lại mật khẩu mới.
