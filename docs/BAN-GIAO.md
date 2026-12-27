# Bàn giao trang gia phả

Tài liệu cho người lo kỹ thuật, để trang gia phả không phụ thuộc vào một
người. Bản in để cất ở nhà thờ họ là **Sổ bàn giao** trong app: Admin vào
**Quản trị → Tình trạng hệ thống → In Sổ bàn giao** (A4, lưu được PDF). Sổ
tự điền địa chỉ trang, các Admin, lần sao lưu gần nhất; phần tài khoản dịch
vụ để trống cho viết tay.

**Không viết mật khẩu vào sổ, vào tài liệu này hay vào mã nguồn.** Chỉ ghi
mật khẩu cất ở đâu (phong bì niêm phong trong tủ nhà thờ họ, trình quản lý
mật khẩu của trưởng họ…).

## 1. Hai lớp quyền cần có người dự phòng

| Lớp | Ở đâu | Mất thì sao | Dự phòng |
|---|---|---|---|
| Admin trong app | Bảng `accounts` | Không ai duyệt, sửa, cấp tài khoản | Luôn có **ít nhất 2 Admin** (Quản trị → Tài khoản) |
| Chủ các dịch vụ | Supabase, Vercel, GitHub, tên miền, Resend, Gmail của họ | Không sửa được cài đặt, không trả tiền được, dịch vụ có thể bị xóa | Thêm người thứ hai vào tài khoản hoặc nhóm (nếu gói cho phép); ghi email chủ tài khoản vào Sổ bàn giao |

Danh sách dịch vụ và việc của từng dịch vụ:

| Dịch vụ | Dùng để | Ghi chú |
|---|---|---|
| Supabase | Database, kho ảnh và ghi âm, đăng nhập | Gói miễn phí tự tạm dừng khi lâu không dùng (xem [TRIEN-KHAI.md](TRIEN-KHAI.md) mục F) |
| Vercel | Chạy trang web, nhắc giỗ mỗi sáng, giữ Supabase không ngủ | Biến môi trường ở mục A1 của TRIEN-KHAI.md |
| GitHub | Mã nguồn, kiểm thử, sao lưu tự động hằng tuần | Bốn secret ở mục G của TRIEN-KHAI.md; **mật khẩu mã hóa bản sao lưu** (`SAO_LUU_MAT_KHAU`) phải có bản giấy cất cùng sổ này, GitHub không cho xem lại |
| Tên miền (nếu có) | Địa chỉ trang | Ghi ngày hết hạn; quên gia hạn là mất địa chỉ |
| Resend (nếu bật nhắc giỗ qua email) | Gửi email nhắc giỗ | Mục E của TRIEN-KHAI.md |
| Gmail của dòng họ (nếu có) | Gửi thư có mã đăng nhập | Mục D của TRIEN-KHAI.md |
| Google Cloud (nếu bật đăng nhập Google) | Nút đăng nhập bằng Google | Mục C của TRIEN-KHAI.md |

## 2. Việc làm mỗi năm (khoảng giỗ Tổ)

1. Admin mở **Quản trị → Tình trạng hệ thống**. Mọi dòng xanh là ổn; dòng
   vàng, đỏ thì làm theo chữ hướng dẫn trong dòng đó.
2. In Sổ bàn giao mới, viết tay phần còn trống, ký, cất ở nhà thờ họ (bỏ sổ
   cũ).
3. Tải bản sao lưu mới nhất trên GitHub (tab **Actions**, lần chạy "Sao lưu
   database hằng tuần" gần nhất, mục **Artifacts**) về Drive hoặc OneDrive.
   File đuôi `.gpg` là đã mã hóa; mở thử một file bằng mật khẩu đang cất
   (mục G, Bước 4 của TRIEN-KHAI.md) để chắc mật khẩu còn đúng.
4. Xem tên miền, các gói trả tiền còn hạn không.
5. Trước giỗ Tổ vài tuần: tạo sự kiện giỗ Tổ có ngày trong **Sự kiện & Album**,
   bấm **Chép lời mời báo số người** gửi nhóm Zalo, **Thêm việc mẫu** rồi ghi
   người phụ trách. Họp họ có sửa lệ họ thì cập nhật **Tộc ước** ngay sau buổi
   họp (ghi dòng "Thông qua tại buổi họp họ ngày…"); lệ không lấy nhau trong
   mấy đời thì đặt luôn ở **Trước khi cưới → Lệ họ**.
6. Mở **Trước khi cưới → Ghi bên ngoại**, nhờ các chi ghi thêm con của con gái
   trong họ (hai đời) cho những người còn trong danh sách.

## 3. Sao lưu tự động báo về app

`.github/workflows/sao-luu.yml` chạy mỗi sáng thứ Hai. Bước cuối của mỗi
việc (dữ liệu, ảnh) gọi hàm `record_backup()` trong database để ghi được hay
hỏng, cỡ bao nhiêu (bảng `backup_log`, mỗi loại giữ 100 lần gần nhất). Màn
Tình trạng hệ thống đọc bảng này qua `system_status()`:

- Chưa thấy lần nào: workflow chưa chạy bản mới, hoặc thiếu secret
  (`SUPABASE_DB_URL` cho dữ liệu; `SUPABASE_URL` và
  `SUPABASE_SERVICE_ROLE_KEY` cho ảnh).
- Lần gần nhất hỏng ngay bước đầu: thường là thiếu `SAO_LUU_MAT_KHAU` (mật
  khẩu mã hóa); thiếu thì workflow không tải bản sao lưu nào lên.
- Lần gần nhất hỏng: mở lần chạy đó trong tab Actions xem lỗi.
- Quá 10 ngày chưa có lần được: lịch chạy đã bị tắt (GitHub tự tắt lịch của
  kho mã công khai sau 60 ngày không có thay đổi), hoặc secret hết hạn. Bật
  lại workflow, bấm **Run workflow** chạy tay một lần.

Bước ghi kết quả hỏng thì lần sao lưu vẫn tính là được (bước này có
`continue-on-error`).

## 4. Khi Admin không còn làm được

1. **Còn Admin khác**: người đó vào **Quản trị → Tài khoản**, giao vai trò
   Admin cho người mới. Người mới phải đăng nhập trang một lần trước.
2. **Không còn Admin nào vào được, còn tài khoản Supabase**: người mới đăng
   nhập trang một lần (sẽ ở trạng thái chờ duyệt), rồi trong Supabase → SQL
   Editor chạy

   ```sql
   select public.bootstrap_admin('email-cua-nguoi-moi@example.com');
   ```

   Người mới tải lại trang là thành Admin. Sau đó giao thêm một Admin dự
   phòng ngay.
3. **Mất cả tài khoản Supabase**: dựng project Supabase mới theo README (mục
   "Thiết lập Supabase"), nạp bản sao lưu "chỉ dữ liệu" và khôi phục ảnh theo
   [TRIEN-KHAI.md](TRIEN-KHAI.md) mục G, đổi biến môi trường trên Vercel sang
   project mới. Mọi người đăng nhập lại (tài khoản không chuyển sang được).
4. **Mất tài khoản Vercel hoặc GitHub**: mã nguồn vẫn còn ở bản sao trên máy
   người lo kỹ thuật (hoặc tải lại từ GitHub nếu còn quyền đọc). Dựng lại dự án
   Vercel theo TRIEN-KHAI.md mục A3.

## 5. Mật khẩu và khóa bí mật

- Khóa `service_role` / `sb_secret_` của Supabase, chuỗi `SUPABASE_DB_URL`,
  khóa Resend chỉ nằm trong biến môi trường Vercel và secret GitHub, không
  nằm trong mã nguồn.
- Người tiếp quản nên **đổi** các khóa này và mật khẩu chủ tài khoản ngay khi
  nhận bàn giao, rồi cập nhật lại biến môi trường Vercel và secret GitHub.
