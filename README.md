# Gia Phả Dòng Tộc — bản chia sẻ miễn phí

Ứng dụng web quản lý và tra cứu gia phả dạng cây cho một dòng họ: xem cây
theo đời, tìm người không dấu (cả theo tên húy, tên tự, tên thường gọi),
tra xưng hô, đề xuất sửa thông tin có phê
duyệt, tài khoản dùng chung cho con cháu đóng góp, lịch sử thay đổi kể
cả của Admin, kiểm tra dữ liệu tự động, xác nhận thông
tin theo chi, nhắc ngày giỗ (trước 7, 3, 1 ngày và sáng ngày giỗ, có thẻ
đếm lùi), văn khấn tự điền ngày âm lịch và tên cụ, lịch các ngày cúng trong
năm (Rằm, mùng Một, lễ tiết, Tết, Thanh minh, giỗ Tổ họ), nút chữ to cho
người lớn tuổi và in phả đồ khổ lớn 120×240 cm (hai lựa chọn
"Xuất bản in gia phả" hàng ngang và "Xuất phả đồ trực quan" theo cành).

Văn khấn trong app là bài mẫu do app tự soạn theo lối cổ truyền, viết gọn
cho dễ đọc; mỗi nhà, mỗi làng có lệ riêng nên nên nhờ trưởng họ xem lại.
Người dùng sửa được chữ trước khi đọc, chép hoặc in.

Bản này chỉ kèm dữ liệu giả họ "Mẫu" (44 người, 9 đời) để xem thử, có
đủ các ca thường gặp: nhiều vợ, con nuôi, con nối theo mẹ, liệt sỹ, chưa
rõ còn sống hay đã mất, người ngoài họ lấy vào và nhánh đứt. Không giới
hạn số đời trên cây web. Lưu ý: bản in khổ 120×240 được thiết kế cho
khoảng 9 đời; họ nhiều đời hơn app sẽ báo không vừa khổ thay vì in chữ
quá nhỏ.

## Ảnh chụp màn hình (dữ liệu giả họ Mẫu)

Cây gia phả mở hết 9 đời:

![Cây gia phả họ Mẫu](docs/cay-gia-pha-mau.png)

Chi tiết một người (ca nhiều vợ):

![Chi tiết người họ Mẫu](docs/chi-tiet-nguoi-mau.png)

Bản in gia phả hàng ngang khổ 120×240 cm (họ Mẫu ít người nên cây nằm
giữa khổ; họ đông người cây sẽ trải rộng hơn):

![Bản in gia phả họ Mẫu](docs/ban-in-gia-pha-mau.png)

## Cần chuẩn bị

- Tài khoản [Supabase](https://supabase.com) (gói Free đủ dùng cho một họ).
- Tài khoản [Vercel](https://vercel.com) để triển khai web (gói Free).
- [Node.js](https://nodejs.org) 18 trở lên nếu chạy thử trên máy.

## Cài đặt từng bước

### 1. Lấy mã nguồn

Đăng nhập GitHub, bấm Fork ở góc trên phải để có bản riêng (cần bản này để Vercel tự cập nhật). Không dùng GitHub thì bấm Code > Download ZIP.

### 2. Tạo project Supabase

Tạo project mới của riêng dòng họ bạn, chọn vùng gần Việt Nam
(Singapore). Đặt mật khẩu database và lưu lại cẩn thận.

### 3. Chạy file SQL

Mở **SQL Editor → New query**, dán toàn bộ nội dung `supabase/schema.sql`
và bấm **Run**. Chỉ một tệp này là đủ: nó tạo bảng, kho ảnh
`gia-pha-media`, các hàm và quyền truy cập. Chạy lại bao nhiêu lần cũng
được, tệp không xóa dữ liệu; mỗi lần cập nhật app mà tệp này có đổi thì
chạy lại một lần.

Sau bước này: người chưa đăng nhập không đọc, không ghi được gì; Thành
viên xem cây và gửi đề xuất; trưởng chi sửa và duyệt trong chi của mình;
Admin toàn quyền. Số điện thoại và địa chỉ chỉ Admin, trưởng chi (trong
chi) và chính người đó xem được.

### 4. Bật đăng nhập và tạo Admin đầu tiên

Trong **Authentication → Sign In / Providers**: bật **Allow new users to
sign up** và bật **Email**. Người lạ đăng nhập được nhưng chỉ thấy màn
hình chờ duyệt, không xem được gia phả. Muốn có nút "Đăng nhập bằng
Google" thì làm thêm theo `docs/CAI-DAT-SUPABASE.md`.

Tạo Admin đầu tiên:

1. Mở app, đăng nhập bằng Google hoặc email của người làm Admin, điền họ
   tên ở màn hình chờ duyệt rồi lưu.
2. Vào Supabase **SQL Editor**, chạy (thay bằng email vừa đăng nhập):

   ```sql
   select public.bootstrap_admin('email-cua-admin@gmail.com');
   ```

3. Quay lại app, bấm "Kiểm tra lại": vào gia phả với quyền Admin.

Bản này không có mật khẩu mặc định ở bất kỳ đâu.

### 5. Điền biến môi trường

Sao chép `.env.example` thành `.env` và điền hai giá trị của project
Supabase (Settings → API Keys):

```
VITE_SUPABASE_URL=
VITE_SUPABASE_ANON_KEY=
```

Hai giá trị này vốn công khai (nằm trong mã chạy trên trình duyệt). Khóa
bí mật `service_role` **không** đặt ở đây và không bao giờ đặt với tiền
tố `VITE_`.

### 6. Chạy thử và đưa lên Vercel

```bash
npm install
npm run dev      # xem thử trên máy
npm test         # chạy các bài kiểm thử
npm run build    # bản triển khai
```

Đưa lên Vercel: import repo thành project mới, đặt biến môi trường ở mục
Environment Variables (Production), rồi Deploy. Hướng dẫn từng bước và
bảng đầy đủ các biến nằm ở `docs/TRIEN-KHAI.md`. Tối thiểu cần:

| Biến | Dùng để |
|---|---|
| `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY` | Trang web nối tới Supabase |
| `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY` (bí mật) | Giữ Supabase không bị tạm dừng, tạo tài khoản dùng chung, nhắc giỗ |
| `CRON_SECRET` (bí mật) | Chặn người lạ gọi các lịch chạy tự động |

Supabase gói Free tự tạm dừng project sau khoảng 7 ngày không có truy
cập. App có sẵn lịch chạy hằng ngày `/api/keep-alive` (khai báo trong
`vercel.json`) để giữ project hoạt động; lịch này **cần**
`SUPABASE_SERVICE_ROLE_KEY`. Nhắc giỗ qua email là tùy chọn, cần thêm
`RESEND_API_KEY` và `REMINDER_FROM_EMAIL`.

### 7. Nạp dữ liệu mẫu, rồi nhập họ của bạn

- Đăng nhập Admin, mở **Công cụ → Sao lưu**, bấm nút nạp dữ liệu mẫu để
  xem thử họ "Mẫu" (`data/gia-pha-mau.csv`, 24 cột). Dữ liệu mẫu chỉ để
  xem thử, đừng nạp khi đã có dữ liệu thật.
- Khi dùng thật: chuẩn bị tệp CSV của dòng họ bạn theo đúng 24 cột của
  tệp mẫu. Cột cuối `ten_khac` ghi tên húy, tên tự, tên thường gọi… (ví
  dụ `húy Tý; tự Bình`), có thể bỏ trống; tệp cũ 23 cột chưa có cột này
  vẫn nhập được và giữ nguyên tên khác đang có. Kiểm tra bằng `node scripts/validate-csv.mjs <tệp.csv>`, rồi
  nhập qua **Sao lưu** (có màn hình So sánh trước khi lưu). Cũng có thể
  nhập dần ngay trên app bằng **Sửa & Nối nhánh → Thêm người**.
- Ảnh kèm theo là bản không chữ; thay bằng ảnh của dòng họ bạn trong
  `public/images/`, `public/icon-192.png`, `public/icon-512.png`.

## Tài khoản dùng chung cho con cháu

Muốn con cháu vào đóng góp ngay mà chưa cần mỗi người một tài khoản: Admin
bật **tài khoản dùng chung** trong app (**Công cụ → Tài khoản → Dùng
chung**), đặt một mật khẩu rồi gửi mật khẩu đó vào nhóm của gia đình.
Người có mật khẩu xem được gia phả và **gửi đề xuất** bổ sung, sửa thông
tin; Admin xem ở mục **Duyệt** rồi cập nhật vào gia phả. Tài khoản dùng
chung không sửa trực tiếp được, không xem được số điện thoại và địa chỉ.

Cần đặt `SUPABASE_URL` và `SUPABASE_SERVICE_ROLE_KEY` trên Vercel trước
khi bật. Hướng dẫn đầy đủ: `docs/TAI-KHOAN-DUNG-CHUNG.md`.

## Đăng nhập

Có bốn cách vào app:

- **Tài khoản riêng** bằng Google hoặc email (nhận mã qua thư). Lần đầu
  vào sẽ ở trạng thái chờ duyệt; Admin hoặc trưởng chi duyệt trong mục
  **Tài khoản** thì mới xem được gia phả. Nên dùng cách này cho Admin,
  trưởng chi và những người thường xuyên cập nhật.
- **Tài khoản Admin cấp sẵn** cho người phụ trách gia phả (**Công cụ →
  Tài khoản → Cấp tài khoản**): duyệt ngay, chọn một trong hai cách đăng
  nhập là **tên đăng nhập + mật khẩu** (không cần email) hoặc **email /
  Google**. Hướng dẫn: `docs/CAP-TAI-KHOAN.md`.
- **Mật khẩu dùng chung** (nếu Admin đã bật): chỉ cần gõ mật khẩu, không
  cần đăng ký. Xem được gia phả và gửi đề xuất.
- **Admin đăng nhập bằng mật khẩu** (tùy chọn): chỉ hiện khi đặt biến
  `VITE_ADMIN_EMAIL`.

Với tài khoản dùng chung, app không biết chắc ai đang bấm: người gửi tự
gõ họ tên của mình vào đề xuất. Vì vậy mọi đề xuất đều phải qua Admin
hoặc trưởng chi duyệt, và mọi thay đổi đều ghi vào lịch sử thay đổi (ai
sửa, lúc nào, giá trị cũ và mới), Admin khôi phục lại được. Chỉ gửi mật
khẩu dùng chung trong con cháu, và đổi mật khẩu khi nghi bị lộ.

Xuất ảnh in khổ 120×240 nên làm trên máy tính. Trên điện thoại hoặc máy
tính bảng (nhất là iPhone/iPad), ảnh khổ lớn có thể ra trắng hoặc thiếu
nét; app sẽ hiện cảnh báo khi mở mục in trên các thiết bị này.

## Giấy phép

PolyForm Noncommercial License 1.0.0 — xem file `LICENSE`. Miễn phí cho
mục đích phi thương mại (dòng họ, gia đình, cộng đồng); không dùng để
kinh doanh, bán lại hay thu phí dịch vụ trên bản này.

Bản quyền © 2026 NGUYỄN VĂN HÁN - GIA TỘC HỌ NGUYỄN - Ô CÁCH

## Ủng hộ dự án

App này miễn phí và sẽ luôn miễn phí cho mọi dòng họ. Tác giả là một người đi làm bình thường, dành nhiều tối và cuối tuần để làm ra nó, tác giả chỉ mong con cháu đời sau giữ được cội nguồn.

Tác giả biết ai cũng có lúc khó khăn, chính tác giả cũng vậy. Nhưng tác giả tin cho đi rồi sẽ nhận lại, và gia phả là thứ dòng họ nào cũng nên có.

Nếu app giúp dòng họ anh chị đỡ được công sức, anh chị có thể mời tác giả một ly cà phê. Khoản nào, dù nhỏ, cũng là động lực để tác giả tiếp tục sửa lỗi, thêm tính năng và hỗ trợ các dòng họ khác.

<img src="docs/qr-ung-ho.jpg" alt="Mã QR ủng hộ dự án" width="240">

Vietcombank – 9973987261 – NGUYEN VAN HAN

Không ủng hộ cũng không sao cả. Anh chị dùng app, giới thiệu cho dòng họ khác và báo lỗi giúp tác giả, như vậy là quý lắm rồi. Tác giả xin cảm ơn anh chị.

## Hướng dẫn cài đặt giúp – gói 699k

Không rành công nghệ mà muốn có người hướng dẫn cài đặt giúp và hướng dẫn
trưởng họ sử dụng? Gói hướng dẫn cài đặt giúp: 699.000đ (chỉ gồm cài đặt;
nhập liệu phả giấy tính riêng theo số người). Đăng ký tại form [Đăng ký cài đặt Gia phả dòng họ](https://forms.gle/jDpmctYAKMNSrrJ28).

Nếu thấy hữu ích, hãy bấm Star cho repo.
