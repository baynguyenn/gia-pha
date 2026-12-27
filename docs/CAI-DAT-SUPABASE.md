# Cài đặt Supabase và đăng nhập Google / email

Làm một lần khi dựng project mới. Các tài khoản (Supabase, Google Cloud) do
dòng họ tự tạo và tự giữ mật khẩu. Nếu nhờ người hỗ trợ kỹ thuật, thứ duy nhất được gửi
cho họ là **Project URL** và **anon / publishable key** (hai giá trị này vốn
nằm công khai trong mã chạy trên trình duyệt). Tuyệt đối không gửi mật khẩu
database, `service_role` key hay Client Secret của Google.

## 1. Tạo project Supabase

1. Vào https://supabase.com, đăng nhập (dùng tài khoản GitHub cho nhanh).
2. **New project**:
   - Name: `gia-pha`
   - Database password: bấm Generate, **lưu vào nơi an toàn**.
   - Region: **Southeast Asia (Singapore)**.
   - Plan: Free.
3. Chờ project tạo xong (1–2 phút).

## 2. Chạy SQL

**SQL Editor → New query**, lần lượt:

1. Dán toàn bộ `supabase/schema.sql`, bấm **Run**.
2. New query, dán toàn bộ `supabase/migrations/101_quy_ho.sql` (sổ quỹ họ,
   xem [QUY-HO.md](QUY-HO.md)), bấm **Run**.

Cả hai phải báo "Success. No rows returned".

## 3. Lấy URL và key cho app

**Project Settings → API Keys** (hoặc **Data API**):

- **Project URL**: dạng `https://abcdxyz.supabase.co`
- **anon / publishable key**: chuỗi dài bắt đầu bằng `eyJ...` hoặc
  `sb_publishable_...`

Tạo tệp `.env` ở thư mục gốc dự án (hoặc đặt trên Vercel) với hai giá trị này:

```
VITE_SUPABASE_URL=https://abcdxyz.supabase.co
VITE_SUPABASE_ANON_KEY=...
```

## 4. Bật đăng nhập

**Authentication → Sign In / Providers**:

- **Allow new users to sign up**: **BẬT**. Người lạ đăng nhập được nhưng chỉ
  thấy màn hình chờ duyệt, không xem được dữ liệu.
- **Email**: bật. "Confirm email" để mặc định (**BẬT**), đừng tắt: database
  chỉ cho duyệt tài khoản đã xác nhận email (nhập mã gửi về hộp thư, hoặc
  đăng nhập Google). Tắt mục này thì ai cũng đăng ký trước được bằng email
  của người khác kèm mật khẩu của mình, và lớp chặn đó mất tác dụng.
- **Google**: bật sau khi làm xong mục 5.

**Authentication → URL Configuration**:

- **Site URL**: `http://localhost:5173` khi mới thử trên máy; đưa lên mạng
  thì đổi thành `https://nguyenvandaitoc.com` (`docs/TRIEN-KHAI.md` mục B).
- **Redirect URLs**: thêm `http://localhost:5173/**`

## 5. Tạo OAuth client trên Google Cloud (cho nút "Đăng nhập bằng Google")

1. Vào https://console.cloud.google.com, tạo project mới, ví dụ `gia-pha`.
2. **APIs & Services → OAuth consent screen** (hoặc **Google Auth Platform**):
   - User type: **External**.
   - App name: `Gia phả Đại tộc Nguyễn Văn`; User support email và Developer
     contact: email của dòng họ.
   - Scopes: không cần thêm (mặc định email, profile, openid).
   - Xong thì vào **Audience / Publishing status**, bấm **Publish app**
     (chuyển sang In production). Nếu để "Testing" thì chỉ những email bạn
     thêm tay mới đăng nhập được. Với 3 scope cơ bản, Google không bắt xác
     minh ứng dụng.
3. **APIs & Services → Credentials → Create credentials → OAuth client ID**:
   - Application type: **Web application**.
   - Authorized JavaScript origins: `http://localhost:5173`
   - Authorized redirect URIs: `https://<project-ref>.supabase.co/auth/v1/callback`
     (lấy đúng địa chỉ hiện ở ô "Callback URL" trong trang Google provider của
     Supabase).
4. Chép **Client ID** và **Client secret**, dán vào **Supabase →
   Authentication → Sign In / Providers → Google**, bấm Save.

## 6. Mẫu email đăng nhập (để nhập mã 6 số)

Người lớn tuổi hay mở email trên điện thoại nhưng xem gia phả trên máy tính:
bấm link thì đăng nhập trên điện thoại, còn gõ mã 6 số thì đăng nhập được
ngay trên máy tính. App hỗ trợ cả hai, nhưng email phải có mã.

**Authentication → Emails → Templates**, sửa **Magic Link** và **Confirm
signup**:

Subject: `Mã đăng nhập Gia phả`

```html
<h2>Đăng nhập Gia phả Đại tộc Nguyễn Văn</h2>
<p>Mã đăng nhập của bạn: <strong style="font-size:22px">{{ .Token }}</strong></p>
<p>Hoặc bấm vào đây: <a href="{{ .ConfirmationURL }}">Đăng nhập</a></p>
<p>Mã và link có hiệu lực trong 1 giờ. Nếu bạn không yêu cầu, hãy bỏ qua email này.</p>
```

**Giới hạn:** hộp thư mặc định của Supabase chỉ gửi được vài email mỗi giờ,
đủ để thử. Trước khi mời cả họ phải cấu hình SMTP riêng (Gmail riêng của họ
hoặc Resend) ở **Authentication → Emails → SMTP Settings**, xem
`docs/TRIEN-KHAI.md` mục D.

## 7. Tạo Admin đầu tiên

1. Chạy app, đăng nhập bằng Google (hoặc email) của người làm Admin. App sẽ
   hiện màn hình "Chờ duyệt": điền họ tên rồi lưu.
2. Supabase **SQL Editor**, chạy (thay email):

   ```sql
   select public.bootstrap_admin('email-cua-admin@gmail.com');
   ```

3. Quay lại app, bấm "Kiểm tra lại": vào thẳng gia phả với quyền Admin.

## 8. Tài khoản dùng chung cho con cháu (tùy chọn)

Muốn con cháu vào xem và gửi đề xuất bằng một mật khẩu chung, không cần
đăng ký từng người: xem `docs/TAI-KHOAN-DUNG-CHUNG.md`. Việc bật làm ngay
trong app (**Tài khoản → Dùng chung**), không phải tạo tài khoản bằng tay
trong Supabase.

## 9. Admin cấp tài khoản cho người phụ trách (tùy chọn)

Admin tạo sẵn tài khoản đã duyệt cho trưởng chi, đăng nhập bằng tên đăng
nhập + mật khẩu hoặc bằng email: xem `docs/CAP-TAI-KHOAN.md`. Cũng làm trong
app (**Tài khoản → Cấp tài khoản**).

## Khi mã có sửa SQL

Mỗi khi `supabase/schema.sql` hoặc `supabase/migrations/101_quy_ho.sql` có
thay đổi, dán lại toàn bộ tệp đó vào SQL Editor và bấm Run (đổi `schema.sql`
thì chạy lại cả 101 sau nó). Làm việc này **trước** khi đưa code mới lên
Vercel. Hai tệp chạy lại bao nhiêu lần cũng được và không xóa dữ liệu, kể cả
sổ quỹ. Nên xuất một bản sao lưu trước (**Quản trị → Sao lưu và nhập dữ liệu** trong app) cho yên tâm.
