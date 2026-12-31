# Đưa web gia phả lên mạng (Vercel) và sao lưu

Làm sau khi đã cài Supabase và thử được trên máy (xem `docs/CAI-DAT-SUPABASE.md`).
Thứ tự: A (Vercel) → B (Supabase) → C (Google) → D (email) → E (nhắc giỗ) →
F (keep-alive) → G (sao lưu) → H (kiểm tra).

Quy tắc chung: **khóa bí mật chỉ dán vào Vercel, Supabase, GitHub Secrets.
Không gửi cho ai, không dán vào chat, không ghi vào file trong repo.**

---

## A. Vercel

Web chạy trên dự án Vercel `gia-pha` (scope `baynguyenn`), tên miền
**https://nguyenvandaitoc.com**. Dự án **không nối với GitHub**: đẩy code lên
`main` không tự triển khai, mỗi lần đưa bản mới lên đều làm theo mục A2. Vercel
tự nhận dự án Vite: lệnh dựng `npm run build`, thư mục kết quả `dist`; bản dựng
chạy trên máy chủ Vercel.

### A1. Biến môi trường

Đặt ở Vercel → dự án `gia-pha` → **Settings → Environment Variables**, môi
trường **Production**.

| Biến | Bí mật? | Dùng để | Bắt buộc? |
|---|---|---|---|
| `VITE_SUPABASE_URL` | Không (công khai trong trang web) | Địa chỉ project Supabase | Có |
| `VITE_SUPABASE_ANON_KEY` | Không (khóa anon/publishable, công khai) | Khóa công khai cho trình duyệt | Có |
| `VITE_ADMIN_EMAIL` | Không | Email tài khoản Admin, để Admin đăng nhập chỉ bằng mật khẩu | **Không**: bỏ trống thì Admin đăng nhập bằng Google hoặc email |
| `VITE_MEMBER_EMAIL` | Không | Kiểu cũ; nay tài khoản dùng chung bật trong app | **Không**, nên để trống |
| `SUPABASE_URL` | Không, nhưng chỉ phía server | Các hàm `/api/...` nối tới database | **Có** |
| `SUPABASE_SERVICE_ROLE_KEY` | **CÓ, rất nhạy** | Giữ Supabase không bị tạm dừng, tạo tài khoản dùng chung, Admin cấp tài khoản, nhắc giỗ | **Có** |
| `SHARED_ACCOUNT_EMAIL` | Không | Email đăng nhập của tài khoản dùng chung | Không: bỏ trống thì app tự đặt `dung-chung@<tên miền>` |
| `LOGIN_NAME_EMAIL_DOMAIN` | Không | Tên miền cho email kỹ thuật của tài khoản tên đăng nhập (`docs/CAP-TAI-KHOAN.md`) | Không: bỏ trống thì dùng tên miền của trang |
| `SITE_URL` | Không | Địa chỉ trang (đường dẫn cuối thư nhắc giỗ) | Không |
| `RESEND_API_KEY` | **CÓ** | Gửi email nhắc giỗ qua Resend | Chỉ khi dùng nhắc giỗ |
| `REMINDER_FROM_EMAIL` | Không | Địa chỉ gửi nhắc giỗ | Chỉ khi dùng nhắc giỗ |
| `CRON_SECRET` | **CÓ** | Chặn người lạ gọi `/api/...` | Nên đặt (chuỗi ngẫu nhiên dài) |

Ghi chú:

- Biến có tiền tố `VITE_` bị đóng gói vào trang web, ai cũng xem được. Vì vậy
  **không bao giờ** đặt khóa bí mật với tiền tố `VITE_`.
- `SUPABASE_SERVICE_ROLE_KEY` lấy ở Supabase → **Project Settings → API Keys**
  (mục service_role / secret). Khóa này qua mặt mọi quy tắc bảo mật.
  Chỉ đặt trên Vercel.
- `CRON_SECRET`: tự nghĩ một chuỗi ngẫu nhiên khoảng 32 ký tự. Khi đã đặt,
  Vercel tự gửi kèm khi chạy cron.
- Thêm hay sửa biến xong phải triển khai lại thì mới có hiệu lực: Vercel →
  **Deployments** → dấu ba chấm ở bản đang chạy → **Redeploy**, hoặc làm lại
  mục A2.

### A2. Đưa bản mới lên

**Cách nhanh (nên dùng):** một lệnh, chạy từ thư mục repo:

```powershell
npm run trien-khai
```

Mặc định đưa `origin/main` lên; muốn đưa nhánh khác thì
`npm run trien-khai -- origin/ten-nhanh`. Script `scripts/trien-khai.mjs` tự
làm các bước dưới đây và **dừng** khi có điều không ổn:

1. Commit phải đã đẩy lên GitHub, và CI (**Kiểm tra mã**) của đúng commit đó
   phải xanh.
2. So với bản đang chạy (đọc `https://nguyenvandaitoc.com/phien-ban.json`, tệp
   script ghi vào mỗi lần triển khai): in các commit sẽ lên; chặn nếu bản mới
   không chứa bản đang chạy (sẽ mất tính năng), trừ khi thêm `--cho-phep-lui`.
   Cũng chặn khi không biết trang đang chạy bản nào (thiếu `phien-ban.json`,
   hoặc commit đang chạy chưa có trên GitHub vì triển khai từ máy khác): xem
   bản đang chạy ở Vercel → Deployments rồi mới thêm `--cho-phep-lui`.
3. Database phải đã chạy SQL mới: gọi `schema_version()` và
   `quy_schema_version()` trên Supabase, so với `src/schemaVersion.ts`. Chưa
   chạy thì script báo chạy tệp nào. Script chỉ dùng khóa công khai (anon)
   đọc từ mã trang, không đọc khóa bí mật nào.
4. Hỏi lại (gõ `co`), rồi tạo worktree sạch trong thư mục tạm ngoài OneDrive,
   `vercel link`, `vercel deploy --prod`, chờ trang trả đúng commit mới, dọn
   worktree. `.vercelignore` cũng chặn `.env*` và dữ liệu thật trong `data/`.

Cần sẵn: `gh` đã đăng nhập, `npx vercel` đã đăng nhập với quyền scope
`baynguyenn`. Sau khi xong, mở trang và thử nhanh vài mục ở phần H. Admin đăng
nhập mà thấy dải đỏ "Database chưa chạy bản SQL mới" nghĩa là code đã lên
nhưng SQL chưa chạy: chạy ngay theo lời nhắc trên dải đỏ.

**Cách làm tay** (khi không dùng được script):

1. Mở tab **Actions** trên GitHub: lần chạy **Kiểm tra mã (test + build)** của
   commit định đưa lên phải có dấu xanh.
2. So bản đang chạy với nhánh định đưa lên, để không đè mất tính năng đang có.
3. Bản mới có sửa `supabase/schema.sql` hoặc `supabase/migrations/101_quy_ho.sql`
   thì chạy lại trên Supabase **trước**: `schema.sql` rồi đến `101_quy_ho.sql`
   (SQL Editor → dán toàn bộ tệp → Run). Mỗi lần sửa một trong hai tệp thì tăng
   số phiên bản trong tệp đó và trong `src/schemaVersion.ts` (test kiểm hai
   nơi khớp nhau).
4. Triển khai từ một worktree sạch, để các tệp ngoài Git (`.env`, dữ liệu thật
   trong `data/`…) không bị gửi lên. Chạy trong Git Bash, từ thư mục repo:

   ```bash
   git worktree add --detach ../gia-pha-deploy main
   cd ../gia-pha-deploy
   npx vercel link --yes --project gia-pha --scope baynguyenn
   rm -f .env.local && git checkout .gitignore   # vercel link tự tạo/sửa hai tệp này
   # Ghi commit đang đưa lên, để lần sau npm run trien-khai biết trang chạy bản nào
   printf '{"commit":"%s","ref":"thu-cong","luc":"%s"}\n' "$(git rev-parse HEAD)" "$(date -u +%FT%TZ)" > public/phien-ban.json
   npx vercel deploy --prod --scope baynguyenn
   cd -
   git worktree remove ../gia-pha-deploy
   ```

   Repo nằm trong OneDrive nên lệnh xóa worktree đôi khi báo
   `Permission denied`: chờ vài giây rồi chạy lại, sau đó `git worktree prune`.
5. Mở https://nguyenvandaitoc.com, thử nhanh vài mục ở phần H.

### A2b. Bảng kiểm chạy SQL mới lên Supabase thật

Dùng mỗi khi bản mới có sửa `supabase/schema.sql` hoặc
`supabase/migrations/101_quy_ho.sql` (số trong `src/schemaVersion.ts` đổi).
Mất khoảng 15 phút. Nên làm buổi tối, lúc ít người dùng. In ra hoặc chép vào
ghi chú để đánh dấu từng bước.

**Trước khi chạy**

- [ ] 1. Ghi lại số phiên bản cần lên: mở `src/schemaVersion.ts` của đúng
  commit định đưa lên (trên GitHub), chép hai số `SCHEMA_VERSION` (ví dụ
  `20261231`) và `QUY_SCHEMA_VERSION`.
- [ ] 2. Xem database đang ở bản nào: Supabase → **SQL Editor** → New query,
  chạy `select public.schema_version(), public.quy_schema_version();`. Đã
  bằng hai số ở bước 1 thì không cần chạy SQL, sang thẳng bước 10.
- [ ] 3. Sao lưu lớp một: GitHub → **Actions** → **Sao lưu database hằng tuần** →
  **Run workflow**, chờ dấu xanh (xem G1). Không chạy được thì ít nhất xem
  **Quản trị → Tình trạng hệ thống**: lần sao lưu database gần nhất phải
  trong vòng 7 ngày và báo thành công.
- [ ] 4. Sao lưu lớp hai: Admin vào **Quản trị → Sao lưu và nhập dữ liệu**,
  xuất tệp JSON (đầy đủ) và tệp CSV, cất vào ổ cá nhân, tên tệp có ngày.
- [ ] 5. Nhắn nhóm họ (nếu có người hay sửa): "Tối nay khoảng 15 phút nâng
  cấp gia phả, mọi người tạm chưa sửa".

**Chạy**

- [ ] 6. SQL Editor → New query → dán **toàn bộ** tệp `supabase/schema.sql`
  của đúng commit đó (trên GitHub mở tệp, bấm **Raw**, chọn hết, chép) →
  **Run**. Chờ báo thành công (thường "Success. No rows returned"). Tệp viết
  để chạy lại nhiều lần, không xóa dữ liệu.
- [ ] 7. **Luôn** chạy tiếp, ngay sau bước 6: New query → dán toàn bộ
  `supabase/migrations/101_quy_ho.sql` → **Run**. Kể cả khi tệp này không
  đổi: `schema.sql` đặt lại quyền của mọi bảng, mọi hàm, nên phải chạy lại
  101 để Quỹ họ có lại quyền. Bỏ bước này thì Quỹ họ báo lỗi quyền.
- [ ] 8. Kiểm tra: chạy lại câu ở bước 2, phải ra đúng hai số ở bước 1.
- [ ] 9. Nếu bước 6 hoặc 7 báo lỗi: dừng, chụp màn hình dòng lỗi (không chụp
  chuỗi kết nối hay khóa bí mật) gửi người lo kỹ thuật. Không xóa bảng nào để
  "làm lại từ đầu". Sửa xong thì chạy lại cả tệp 6 rồi 7.

**Sau khi chạy**

- [ ] 10. Đưa code mới lên theo A2 (`npm run trien-khai`). Script tự so số
  phiên bản database với code; chưa khớp thì dừng và báo chạy tệp nào.
- [ ] 11. Mở trang, đăng nhập Admin, tải lại trang (Ctrl+F5 trên máy tính):
  không còn dải đỏ "Database chưa chạy bản SQL mới".
- [ ] 12. **Quản trị → Tình trạng hệ thống**: phiên bản database đúng số mới.
- [ ] 13. Mở **Quỹ họ**: xem được đợt thu (kiểm bước 7 đã chạy).
- [ ] 14. Thử các mục mới của bản này ở phần H (bản 20270103: mục 26;
  bản 20270102: mục 23;
  bản 20270101: mục 22;
  bản 20261231: mục 21; bản 20261229: mục 20; bản 20261227: mục 18;
  bản 20261226: mục 16, 17; bản 20261225: mục 15), bằng một tài khoản
  Thành viên trên điện thoại.
- [ ] 15. Nhắn nhóm họ đã xong.

Hỏng nặng (mất dữ liệu, trang không mở được sau khi đã chạy lại đủ 6, 7):
khôi phục theo G1 bước 5, hoặc nhập lại tệp JSON ở bước 4 (chỉ dữ liệu cây).

### A3. Dựng lại dự án Vercel (chỉ khi cần)

Khi mất dự án hoặc chuyển sang tài khoản Vercel khác: trong một worktree sạch
như A2, chạy `npx vercel deploy`, chọn tạo dự án mới (không nối Git). Sau đó
đặt biến như A1, gắn tên miền ở **Settings → Domains**, rồi triển khai bản
chính thức như A2 (đổi `--project`, `--scope` theo dự án mới). Làm lại mục B
và C nếu tên miền đổi.

---

## B. Địa chỉ trang trong Supabase

1. Vào Supabase → project → **Authentication → URL Configuration**.
2. **Site URL**: `https://nguyenvandaitoc.com`.
3. **Redirect URLs**: bấm **Add URL**, thêm `https://nguyenvandaitoc.com/**`.
   **Giữ nguyên** `http://localhost:5173/**` để còn thử trên máy.
4. Bấm **Save changes**.

Nếu dùng link đăng nhập trong email, kiểm tra lại **mẫu email** ở
Authentication → Emails đã đúng như `docs/CAI-DAT-SUPABASE.md`.

## C. Google Cloud: thêm địa chỉ trang

1. Vào https://console.cloud.google.com → chọn đúng project.
2. **APIs & Services → Credentials** → bấm vào OAuth client đã tạo (Web).
3. Ở **Authorized JavaScript origins**, bấm **Add URI**, dán
   `https://nguyenvandaitoc.com` (không có dấu `/` ở cuối).
4. **Authorized redirect URIs** giữ nguyên:
   `https://<project-ref>.supabase.co/auth/v1/callback`.
5. Bấm **Save**. Google có thể mất vài phút để áp dụng.

---

## D. Email riêng bằng Gmail của dòng họ (SMTP)

Email mặc định của Supabase chỉ gửi được rất ít thư mỗi giờ, không đủ khi mời
cả họ. Cần SMTP riêng.

### D1. Chuẩn bị Gmail

Dùng **một Gmail riêng của dòng họ**, không dùng Gmail cá nhân.

1. Đăng nhập Gmail đó, vào https://myaccount.google.com/security.
2. Bật **Xác minh 2 bước** (2-Step Verification), làm theo hướng dẫn.
3. Vào https://myaccount.google.com/apppasswords (hoặc tìm "Mật khẩu ứng
   dụng" ở ô tìm kiếm của trang tài khoản).
4. Đặt tên ứng dụng, ví dụ "Gia pha", bấm **Tạo**.
5. Google hiện **mật khẩu 16 ký tự**. Chép lại ngay (chỉ hiện một lần).

**Mật khẩu ứng dụng chỉ dán vào Supabase ở bước D2.** Không gửi cho ai,
không ghi vào file, không đặt trên Vercel.

### D2. Nhập vào Supabase

1. Supabase → **Authentication → Emails → SMTP Settings** (có thể nằm ở mục
   Settings tùy phiên bản giao diện).
2. Bật **Enable Custom SMTP**.
3. Điền:
   - **Sender email**: địa chỉ Gmail đó.
   - **Sender name**: `Gia phả Đại tộc Nguyễn Văn`.
   - **Host**: `smtp.gmail.com`
   - **Port**: `465` (hoặc `587` nếu 465 không chạy)
   - **Username**: địa chỉ Gmail đó.
   - **Password**: mật khẩu ứng dụng 16 ký tự (bỏ dấu cách nếu có).
4. Bấm **Save**.

### D3. Nâng giới hạn gửi email

1. Supabase → **Authentication → Rate Limits**.
2. Tăng **Rate limit for sending emails** lên mức phù hợp, ví dụ 30-60 thư mỗi
   giờ (mặc định rất thấp). Lưu lại.

### D4. Giới hạn cần biết

- Gmail thường cho gửi khoảng **500 thư mỗi ngày** với Gmail thường (Google có
  thể đổi, hãy kiểm tra lại). Vượt mức, Gmail tạm khóa gửi khoảng 24 giờ.
  Một họ vài trăm người đăng nhập rải rác thường đủ.
- Thư từ Gmail có thể vào mục **Spam** lần đầu. Nhắc người dùng kiểm tra.
- Phương án lớn hơn: **Resend** (https://resend.com) kèm **tên miền riêng**
  (mua tên miền, thêm bản ghi DNS theo hướng dẫn của Resend). Gửi ổn định hơn,
  ít vào spam. Resend cũng dùng được làm SMTP cho Supabase, và cho nhắc giỗ
  (mục E).

---

## E. Nhắc giỗ qua email (tùy chọn)

Nhắc giỗ trong giao diện luôn chạy. Email nhắc giỗ do `api/remind-gio.ts` gửi
mỗi ngày lúc 01:00 UTC (8 giờ sáng Việt Nam), **qua Resend** (không dùng Gmail).
Chưa cấu hình thì hàm chỉ trả `skipped`, không báo lỗi.

Mỗi ngày giỗ được nhắc nhiều lần: lần đầu trước N ngày (Admin đặt, mặc định 7),
rồi nhắc lại khi còn 7, 3, 1 ngày và sáng ngày giỗ. Cron lỡ một ngày thì hôm sau
nhắc bù mốc vừa lỡ; bảng `gio_reminder_log` ghi lại mốc đã gửi để không gửi trùng.

1. Tạo tài khoản Resend, vào **API Keys → Create API Key**, chép khóa.
2. Trên Vercel, đặt các biến: `RESEND_API_KEY`, `SUPABASE_URL`,
   `SUPABASE_SERVICE_ROLE_KEY`, `CRON_SECRET`, và `REMINDER_FROM_EMAIL`
   (xem bảng ở mục A1).
3. Chưa có tên miền riêng: bỏ trống `REMINDER_FROM_EMAIL`. Khi đó Resend chỉ
   gửi tới **chính email chủ tài khoản Resend**. Có tên miền riêng thì xác
   thực tên miền trên Resend rồi đặt, ví dụ
   `Gia phả Đại tộc Nguyễn Văn <nhac@nguyenvandaitoc.com>`.
4. Triển khai lại (mục A1, ghi chú cuối).
5. Đăng nhập Admin trong app, vào **Quản trị → Duyệt đề xuất → thẻ Cài đặt**: nhập email
   nhận và số ngày nhắc lần đầu.
6. Thử: Vercel → **Settings → Cron Jobs** → bấm **Run** ở `/api/remind-gio`,
   hoặc xem **Logs**.

## F. Giữ Supabase Free không bị tạm dừng

`vercel.json` có sẵn cron `/api/keep-alive` chạy hằng ngày lúc 00:00 UTC, đọc
nhẹ một dòng database. **Bắt buộc** đặt `SUPABASE_URL` và
`SUPABASE_SERVICE_ROLE_KEY` (mục A1): người chưa đăng nhập không đọc được gì
trong database nên khóa công khai `VITE_` không dùng thay được; thiếu khóa
thì hàm báo lỗi và Supabase vẫn có thể bị tạm dừng.

Kiểm tra: Vercel → **Settings → Cron Jobs** phải thấy 2 lịch. Bấm **Run** ở
`/api/keep-alive`, kết quả mong đợi là `ok: true`.

Lưu ý: gói Vercel Hobby chỉ cho cron chạy mỗi ngày một lần. Lịch hiện tại
đã đúng giới hạn đó.

---

## G. Sao lưu

Có hai lớp sao lưu.

### G1. Tự động hằng tuần bằng GitHub Actions

File `.github/workflows/sao-luu.yml` mỗi tuần (đêm Chủ nhật, giờ Việt Nam là
sáng thứ Hai) chạy hai việc độc lập, việc này lỗi không làm hỏng việc kia:

- **Database**: chạy `pg_dump`, nén gzip, mã hóa, lưu thành file tải về,
  **giữ 90 ngày** (artifact `sao-luu-gia-pha`).
- **Ảnh và ghi âm**: tải toàn bộ kho Storage `gia-pha-media`, nén `tar.gz`,
  mã hóa, **giữ 14 ngày** (artifact `sao-luu-anh-gia-pha`). Giữ ngắn vì ảnh
  nặng hơn database nhiều (kho mã riêng tư gói GitHub Free chỉ có khoảng
  500 MB chỗ chứa). Bản trên 400 MB thì lần chạy có cảnh báo vàng.

Việc database mỗi lần ra hai file:

- `gia-pha-<ngày>-day-du.sql.gz.gpg`: cấu trúc + dữ liệu schema `public`.
- `gia-pha-<ngày>-chi-du-lieu.sql.gz.gpg`: chỉ dữ liệu (trừ bảng tài khoản),
  để nạp vào project mới.

**Mọi file đều được mã hóa trước khi tải lên GitHub** (đuôi `.gpg`, gpg
AES-256, mật khẩu ở secret `SAO_LUU_MAT_KHAU`). Lý do: mục Artifacts của một
kho mã **công khai** thì ai có tài khoản GitHub cũng tải được, mà bản sao lưu
chứa SĐT, địa chỉ, sổ quỹ của cả họ. Thiếu mật khẩu thì workflow báo đỏ và
không tải gì lên. Sau khi mã hóa, workflow giải mã thử và so với bản gốc, bản
không mở lại được thì báo đỏ ngay.

Mật khẩu mã hóa là thứ duy nhất mở được bản sao lưu:

- GitHub không cho đọc lại secret. **Mất mật khẩu là mất mọi bản sao lưu đã
  mã hóa bằng nó.** Cất mật khẩu ở hai nơi ngoài GitHub: trình quản lý mật
  khẩu của Admin, và một bản giấy cất cùng Sổ bàn giao ở nhà thờ họ.
- Không gửi mật khẩu qua Zalo, email, không ghi vào tệp trong repo.
- Đổi mật khẩu: đặt lại secret. Bản cũ vẫn mở bằng mật khẩu cũ, nên ghi cả
  ngày đổi bên cạnh mật khẩu cũ cho tới khi các bản đó hết hạn (90 ngày).

Các bản sao lưu chạy trước khi có bước mã hóa (trước tháng 1/2027) là bản rõ.
Nếu kho mã từng công khai trong lúc đó: tải các bản cần giữ về máy, rồi xóa
từng Artifact cũ (Actions → lần chạy → mục Artifacts → biểu tượng thùng rác).

Vì sao chỉ sao lưu schema `public`: toàn bộ dữ liệu gia phả và danh sách tài
khoản/vai trò của app nằm ở đó. Schema `auth` của Supabase chứa mật khẩu đã
băm và mã đăng nhập, nhạy cảm, không nên để trong file sao lưu; người dùng
đăng nhập lại (Google/email) là tạo lại được.

Cuối mỗi việc, workflow ghi kết quả (được hay hỏng, dung lượng, số lần chạy)
vào database qua hàm `record_backup` (bảng `backup_log`, giữ 100 lần mỗi
loại). Admin xem ở **Quản trị → Tình trạng hệ thống**: sao lưu hỏng, hoặc quá
10 ngày chưa chạy được, thì màn đó báo đỏ hoặc vàng và menu Quản trị có số.
Bước ghi kết quả dùng chung các secret kết nối dưới đây; ghi không được thì
bỏ qua, không làm hỏng bản sao lưu.

Lưu ý: GitHub tự tắt lịch chạy của workflow nếu repo **công khai** không có
commit nào trong 60 ngày (repo riêng tư không bị). Màn Tình trạng hệ thống sẽ
báo "quá 10 ngày chưa sao lưu"; khi đó vào tab Actions bật lại workflow.

**Ảnh và ghi âm (bucket `gia-pha-media`) không nằm trong `pg_dump`**, nên có
việc thứ hai ở trên lo riêng. File `.sql.gz.gpg` chỉ có dòng tham chiếu tới ảnh;
file ảnh nằm trong bản `sao-luu-anh-gia-pha`. Muốn khôi phục đủ thì cần cả hai.

#### Bước 1. Lấy chuỗi kết nối

1. Supabase → project → bấm nút **Connect** ở thanh trên.
2. Chọn thẻ **Connection string** (loại **URI**), mục **Session pooler**
   (cổng **5432**). Bắt buộc Session pooler: máy chạy GitHub không có IPv6,
   còn host trực tiếp `db.<ref>.supabase.co` chỉ có IPv6 nên sẽ lỗi.
3. Chép chuỗi, dạng
   `postgresql://postgres.<project-ref>:[YOUR-PASSWORD]@aws-0-<vùng>.pooler.supabase.com:5432/postgres`.
4. Thay `[YOUR-PASSWORD]` bằng **mật khẩu database**. Quên mật khẩu thì vào
   **Project Settings → Database → Reset database password**. Nếu mật khẩu có
   ký tự đặc biệt (`@ : / ? #`), phải mã hóa dạng `%40`, `%3A`...; cách dễ là
   đặt lại mật khẩu chỉ gồm chữ và số.

#### Bước 2. Đặt bốn secret trong GitHub

Cần bốn secret. Chạy từng lệnh trong thư mục repo (đã cài và đăng nhập `gh`).
Lệnh tự hỏi giá trị, bạn dán vào đó; không dán khóa vào dòng lệnh.

```
gh secret set SUPABASE_DB_URL
gh secret set SUPABASE_URL
gh secret set SUPABASE_SERVICE_ROLE_KEY
gh secret set SAO_LUU_MAT_KHAU
```

- `SUPABASE_DB_URL`: chuỗi Session pooler ở Bước 1 (đã thay mật khẩu).
- `SUPABASE_URL`: Supabase → **Project Settings → API → Project URL**.
- `SUPABASE_SERVICE_ROLE_KEY`: cùng trang đó, khóa **service_role**. Khóa này
  có toàn quyền với project: chỉ dán vào đây, không gửi cho ai.
- `SAO_LUU_MAT_KHAU`: mật khẩu mã hóa bản sao lưu, do bạn tự đặt. Một dòng,
  **từ 20 ký tự trở lên** (ngắn hơn thì workflow từ chối), nên để trình quản
  lý mật khẩu sinh ngẫu nhiên 30 ký tự trở lên, hoặc chạy
  `openssl rand -base64 32` rồi chép kết quả. Kho mã công khai thì ai cũng
  tải được file đã mã hóa về thử mật khẩu, nên không dùng tên người, ngày
  sinh, số điện thoại. **Cất mật khẩu vào trình quản lý mật khẩu và một bản
  giấy trước khi dán vào GitHub** (GitHub không cho xem lại).

Cách khác không dùng lệnh: repo → **Settings → Secrets and variables →
Actions → New repository secret**.

Cả bốn đều nhạy cảm. File sao lưu chạy không in chúng ra nhật ký.

#### Bước 3. Chạy thử

1. Repo → thẻ **Actions** → bên trái chọn **Sao lưu database hằng tuần**.
2. Bấm **Run workflow → Run workflow**.
3. Chờ vài phút (ảnh nhiều thì lâu hơn), thấy dấu tích xanh ở cả hai việc
   (`sao-luu` và `sao-luu-anh`) là thành công.
4. Chưa đặt secret thì việc tương ứng báo đỏ, nêu rõ tên secret còn thiếu.
   Thiếu `SAO_LUU_MAT_KHAU` thì cả hai việc báo đỏ và không tải gì lên.
   - `sao-luu` báo `password authentication failed for user "postgres"`: sai
     mật khẩu trong `SUPABASE_DB_URL` (để sót dấu `[ ]`, dùng nhầm mật khẩu
     tài khoản Supabase, hoặc mật khẩu có ký tự đặc biệt). Đặt lại mật khẩu
     database chỉ gồm chữ và số (trang web không dùng mật khẩu này), chờ 1–2
     phút rồi đặt lại secret `SUPABASE_DB_URL`.
   - `sao-luu-anh` báo khóa công khai: đã dán khóa `anon` / `publishable`;
     phải dùng khóa `service_role` (hoặc `sb_secret_`).
5. Job đỏ vì bất kỳ lý do nào thì GitHub gửi email cho chủ repo.
   (Nếu không thấy email, kiểm tra Settings → Notifications trong tài khoản
   GitHub.)
6. Repo công khai không có hoạt động 60 ngày thì GitHub tự tắt lịch chạy
   (repo riêng tư không bị). Nếu thấy lịch bị tắt, vào thẻ Actions bấm
   **Enable workflow**.

#### Bước 4. Tải bản sao lưu

1. Actions → bấm vào lần chạy muốn lấy.
2. Cuộn xuống mục **Artifacts**: `sao-luu-gia-pha` (database) và
   `sao-luu-anh-gia-pha` (ảnh, ghi âm). Bấm để tải file zip.
3. Giải nén file zip, được các file đuôi `.gpg` (đã mã hóa). Cứ cất nguyên
   file `.gpg` lên Drive hoặc OneDrive: không có mật khẩu thì không ai đọc
   được.
4. **Admin nên tải cả hai về Drive hoặc OneDrive mỗi tháng một lần.** GitHub
   tự xóa bản database sau 90 ngày và bản ảnh sau 14 ngày.
5. **Mỗi năm mở thử một bản** (bước dưới) để chắc mật khẩu đang cất còn đúng.

**Giải mã (khi cần khôi phục hoặc mở thử).** Cần `gpg`: Windows cài Gpg4win
(hoặc dùng Git Bash, có sẵn `gpg`), macOS chạy `brew install gnupg`, Linux có
sẵn. Trong thư mục chứa file, chạy từng lệnh; `gpg` hỏi mật khẩu, dán mật khẩu
`SAO_LUU_MAT_KHAU` vào:

```
gpg --output gia-pha-<ngay>-chi-du-lieu.sql.gz --decrypt gia-pha-<ngay>-chi-du-lieu.sql.gz.gpg
gpg --output gia-pha-anh-<ngay>.tar.gz --decrypt gia-pha-anh-<ngay>.tar.gz.gpg
```

Sai mật khẩu thì `gpg` báo `decryption failed: Bad session key` và không ra
file. File đã giải mã (`.sql.gz`, `.tar.gz`) là bản rõ, chứa dữ liệu cá nhân
của dòng họ: chỉ để trên máy đang khôi phục, dùng xong thì xóa, không tải lên
nơi công khai.

#### Bước 5. Khôi phục (cách an toàn)

Không bao giờ khôi phục thẳng đè lên project đang chạy nếu chưa thử trước.

Cách khuyên dùng: **khôi phục vào một project Supabase mới**.

1. Tạo project Supabase mới.
2. Trong **SQL Editor** chạy `supabase/schema.sql`, rồi
   `supabase/migrations/101_quy_ho.sql` (như cài mới).
3. Cài `psql` trên máy (bản 15 trở lên), lấy chuỗi kết nối Session pooler của
   project **mới**.
4. Giải mã file `...-chi-du-lieu.sql.gz.gpg` (Bước 4), giải nén
   `...-chi-du-lieu.sql.gz` thành `.sql`, rồi chạy (một lệnh, một dòng):
   `psql "<chuoi-ket-noi-project-moi>" --single-transaction -v ON_ERROR_STOP=1 -c "SET session_replication_role = replica" -c "DELETE FROM public.quy_cai_dat" -f gia-pha-<ngay>-chi-du-lieu.sql`
   - `session_replication_role = replica` tạm tắt trigger (nhật ký sửa,
     cổng phạm vi chi, khóa ngoại) trong lúc nạp, để dữ liệu vào nguyên
     trạng.
   - `DELETE FROM public.quy_cai_dat`: bước 2 đã tạo sẵn dòng cài đặt quỹ
     mặc định; xóa đi để nạp dòng trong bản sao lưu (nếu không, lệnh báo
     `duplicate key ... quy_cai_dat_pkey` và không nạp gì).
   - `--single-transaction` + `ON_ERROR_STOP`: lỗi giữa chừng thì không nạp
     gì, project mới vẫn sạch để thử lại.
5. Mở app trỏ vào project mới, kiểm tra số người, ảnh tham chiếu, v.v.
6. Cập nhật các biến `VITE_SUPABASE_*`, `SUPABASE_URL`,
   `SUPABASE_SERVICE_ROLE_KEY` trên Vercel, làm lại các bước B-C (Redirect URL,
   Google) cho project mới, rồi triển khai lại (mục A2).

Lưu ý về tài khoản: bảng tài khoản gắn với người dùng trong `auth` của
project cũ, nên bản "chỉ dữ liệu" không chứa bảng này. Ở project mới:

1. Người làm Admin đăng nhập một lần, chạy lại
   `select public.bootstrap_admin('email-cua-admin');` trong SQL Editor.
2. Mọi người đăng nhập lại (Google/email), Admin hoặc trưởng chi duyệt lại.
   Vai trò cũ (ai là trưởng chi, gốc chi nào) xem trong file
   `...-day-du.sql.gz` sau khi giải mã (tìm đoạn `COPY public.accounts`).

**Khôi phục ảnh và ghi âm.** Sau khi database đã nạp xong:

1. Giải mã `gia-pha-anh-<ngày>.tar.gz.gpg` (Bước 4), rồi giải nén
   `gia-pha-anh-<ngày>.tar.gz` vào một thư mục, ví dụ `sao-luu-anh` (trong đó
   có `danh-sach.json` và các thư mục ảnh).
2. Trong thư mục repo, đặt `SUPABASE_URL` và `SUPABASE_SERVICE_ROLE_KEY` của
   project **đích** vào biến môi trường (không dán lên chat hay nhật ký), rồi
   chạy `node scripts/sao-luu-kho-anh.mjs --khoi-phuc sao-luu-anh`.
3. Script tải từng tệp lên đúng đường dẫn cũ, **không ghi đè** tệp đã có. Cuối
   cùng in số tệp tải lên, bỏ qua và lỗi. Có lỗi thì script thoát mã khác 0;
   chạy lại được, tệp đã lên sẽ được bỏ qua.
4. Kho `gia-pha-media` phải có sẵn ở project đích (do `supabase/schema.sql`
   tạo).

Lệnh ở bước 4 được diễn tập tự động trên Postgres cục bộ bằng
`scripts/test-khoi-phuc.mjs` (chạy trong `npm test`). Phần khôi phục chưa thử
trên Supabase thật: nên thử một lần vào project thử nghiệm khi chưa có sự cố.

File `...-day-du.sql.gz` (sau khi giải mã) dùng khi cần xem lại cấu trúc hoặc
nạp vào một database Postgres trống (không phải Supabase).

### G2. Lớp thứ hai: nút xuất trong app

Admin đăng nhập, bấm **Quản trị → Sao lưu và nhập dữ liệu**, dùng nút xuất tệp CSV 27 cột (mở được
bằng Excel) hoặc xuất tệp JSON sao lưu (bản đầy đủ, nhập lại được). Nên xuất
một lần mỗi quý và trước mỗi lần chỉnh sửa lớn, cất vào ổ cá nhân. File này dễ đọc cho người không chuyên kỹ thuật, nhưng
không gồm ảnh (ảnh nằm trong bản sao lưu ở G1).

---

## H. Danh sách kiểm tra sau khi triển khai

Thử trên https://nguyenvandaitoc.com:

1. Mở trang bằng **điện thoại**, thấy màn hình đăng nhập, không lỗi trắng trang.
2. **Đăng nhập Google** trên điện thoại thành công.
3. **Đăng nhập bằng email**: nhận được thư (kiểm tra Spam), bấm link vào được
   và cũng thử nhập **mã số** trong thư.
4. Thư gửi đúng tên người gửi "Gia phả Đại tộc Nguyễn Văn", từ Gmail riêng
   của dòng họ.
5. Dùng một tài khoản **người lạ**: chỉ thấy màn hình **chờ duyệt**, không
   thấy cây gia phả.
6. Admin duyệt tài khoản đó, người ấy vào được với vai trò Thành viên.
7. Thành viên đề xuất sửa, Admin/Trưởng chi thấy ở hàng chờ duyệt.
   Nếu dùng tài khoản dùng chung: đăng nhập bằng mật khẩu dùng chung trên
   điện thoại, gửi thử một đề xuất, Admin thấy nút **Quản trị** có số đỏ.
8. Tải lại một đường dẫn sâu (F5) vẫn vào được app (không lỗi 404).
9. Vercel → Settings → Cron Jobs: `/api/keep-alive` chạy được (Run → ok).
10. Actions → chạy tay **Sao lưu database hằng tuần**, thấy xanh, tải được file.
    Mở app bằng Admin → **Quản trị → Tình trạng hệ thống**: hai dòng sao lưu
    hiện lần vừa chạy (nếu vẫn báo "chưa có lần nào", xem nhật ký bước "Ghi
    kết quả vào database" của lần chạy đó).
    Bấm **In Sổ bàn giao**, in một bản, ghi tay các ô trống, cất ở nhà thờ họ
    ([BAN-GIAO.md](BAN-GIAO.md)).
11. **SĐT/địa chỉ**: Admin nhập SĐT cho một người. Đăng nhập bằng một Thành
    viên **khác chi** (hoặc tài khoản dùng chung): thẻ chi tiết người đó không
    có SĐT, địa chỉ. Đăng nhập bằng chính người đó hoặc trưởng chi của chi ấy:
    thấy.
12. **Quỹ họ** ([QUY-HO.md](QUY-HO.md)): Admin tạo một đợt tên "THỬ", thấy
    danh sách tự lập theo chi. Trưởng chi chỉ thấy chi mình, ghi thu được,
    hủy được phiếu mình ghi. Thành viên chỉ thấy tổng cả họ và nhà mình.
    Đợt đã có phiếu thu hoặc phiếu chi (kể cả phiếu đã hủy) không xóa được:
    thử xong thì hủy hết phiếu rồi chốt đợt thử. Chưa ghi phiếu nào thì xóa
    được. Thêm:
    - **Cài đặt quỹ**: đặt tài khoản ngân hàng thật của quỹ, quét **mã QR thử**
      bằng app ngân hàng, thấy đúng tên chủ tài khoản. Chọn một thủ quỹ.
    - **QR**: Thành viên bấm "Chuyển khoản", quét bằng app ngân hàng thấy đúng
      số tiền và nội dung `mã đợt + số` (không cần chuyển thật).
    - **Báo đóng**: Thành viên báo đã đóng; trưởng chi thấy ở tab "Báo đóng",
      bấm "Không xác nhận" (lý do "thử"); Thành viên thấy lý do.
    - **Sao kê**: thủ quỹ dán vài dòng sao kê thật của tài khoản quỹ (hoặc gõ
      tay một dòng `15/12/2026  GH27 0001  200,000`), bấm Đọc, thấy ghép đúng
      người; ghi thử một dòng, dán lại thấy "Đã ghi rồi"; hủy phiếu đó.
    - **Báo cáo**: ghi một phiếu chi thử rồi hủy; tab Báo cáo thấy tồn đầu
      bằng số dư đầu đã đặt. Thành viên chưa thấy báo cáo cho tới khi Admin
      bấm "Công bố cho cả họ"; thử xong bấm "Thôi công bố".
13. **Tin họ, chuẩn bị giỗ Tổ, ảnh mộ, tộc ước** (database 20261222 trở lên):
    - Thành viên đăng một tin thử; trưởng chi của người được nói tới thấy ở
      **Quản trị → Duyệt tin họ**, bấm Duyệt; Thành viên khác thấy tin, nút
      **Tin họ** có số đỏ. Xóa tin thử.
    - Tạo sự kiện "THỬ" có ngày tuần sau: Thành viên bấm **Báo nhà tôi về dự**,
      trưởng chi **Ghi hộ một nhà**, thấy tổng người và số mâm; **Thêm việc
      mẫu**. Xóa sự kiện thử.
    - Trưởng chi thêm một ảnh mộ cho một cụ trong chi (thấy ảnh hiện), rồi xóa
      ảnh đó. Với cụ chi khác thì không có nút thêm ảnh.
    - Admin mở **Lịch sử, tộc ước → Tộc ước → Chèn bản mẫu**, xem rồi Hủy (chỉ
      lưu khi họ đã họp thông qua).
14. **Kiểm tra trước khi cưới** (database 20261223 trở lên):
    - Bấm **Trước khi cưới**, chọn hai anh em con chú con bác: báo **Pháp luật
      cấm kết hôn**, ghi đời 3, đời 3. Chọn hai người xa hơn: báo **Có họ xa**.
    - Admin mở dòng "Luật cấm trong ba đời · Lệ họ…", chọn số đời theo tộc ước
      của họ; một Thành viên mở hộp thấy đúng lệ họ đó. Chưa chạy SQL mới thì
      app báo cần chạy.
    - Thẻ **Người ngoài cây**: gõ họ tên bố là tên một người trên cây, thấy
      gợi ý; đóng hộp mở lại thì các ô đã trống.
15. **Con nuôi, con thừa tự, con riêng** (database 20261225 trở lên):
    - Admin mở **Sửa** một người con trai đời giữa, chọn "Con thừa tự", chọn
      bố đẻ là một người anh em của bố; lưu. Thẻ trên cây có nhãn "Thừa tự",
      bảng chi tiết có dòng "Bố đẻ", thẻ bố đẻ có dòng "Con đẻ đã làm con thừa
      tự, con nuôi nhà khác".
    - **Trước khi cưới** giữa người đó và con của bố đẻ: báo **Pháp luật cấm**
      (anh chị em ruột theo máu). Đặt lại "Con đẻ" rồi lưu để trả như cũ.
    - Chưa chạy SQL mới thì lưu loại con báo cần chạy lại `schema.sql`.
16. **Vợ kế, vợ lẽ; nhãn trên poster** (database 20261226 trở lên):
    - Admin mở **Sửa** bà hai của một ông nhiều vợ, ô "Vợ cả, vợ kế hay vợ
      lẽ" chọn "Vợ lẽ (vợ thứ)"; lưu. Thẻ trên cây có nhãn "Vợ lẽ" ở dòng bà,
      bảng chi tiết ghi "Vợ thứ 2 (vợ lẽ)". Nếu bà cả không có con trai mà bà
      ba (vợ kế) có, ngôi sao con trưởng sang con bà ba chứ không sang con bà
      hai. Đặt lại "Vợ cả, hoặc chưa rõ" rồi lưu để trả như cũ.
    - **In ấn → poster 120×240**: người có loại con, loại vợ có nhãn nhỏ cạnh
      tên khi ô đủ chỗ; bố cục cây không đổi so với trước.
17. **Thắp hương tưởng niệm** (database 20261226 trở lên):
    - Thành viên mở một cụ đã mất → mục **Thắp hương tưởng niệm** → gõ vài
      lời → **Thắp một nén hương**: số nén tăng một, có khói hương, lời hiện
      trong danh sách. Bấm lại trong ngày chỉ sửa được lời, không thêm nén.
    - Admin (hoặc trưởng chi của chi đó) thấy nút thùng rác ở lời của người
      khác, xóa được; số nén không đổi. Tài khoản dùng chung chỉ xem.
    - Người còn sống không có mục này.
18. **Siết quyền sau rà soát** (database 20261227, Quỹ họ 20261218 trở lên):
    - Trưởng chi đăng tin về người chi khác: tin chờ duyệt, chính trưởng chi
      đó không thấy nút **Duyệt, cho hiện**; Admin duyệt được.
    - Trưởng chi bấm **Thông tin đúng** cho một người chi khác: vẫn được.
    - **Quỹ họ**: ghi một khoản công đức ẩn danh bằng tài khoản thủ quỹ hoặc
      Admin; trưởng chi của chi đó thấy phiếu ghi "Người hảo tâm", Admin vẫn
      thấy tên thật. Hủy phiếu thử.
    - Thành viên gửi một đề xuất sửa: vào hàng chờ như cũ.
19. **Trang đầu cho các cụ**: đăng nhập Thành viên trên điện thoại, vào là
    thấy trang đầu; gõ tên không dấu, bấm vào một người thì tới người đó trên
    cây; bấm **Trang đầu** trên thanh đầu để quay lại. Đăng nhập Admin thì vào
    thẳng cây.
20. **Phiếu soát** (database 20261229 trở lên):
    - Admin: **Công cụ → Phiếu soát → Nhập từ tệp**, chọn tệp câu hỏi; hộp hỏi
      lại ghi đúng số câu mới. Nhập lại chính tệp đó thì báo 0 câu mới.
    - Tài khoản dùng chung: gửi góp ý khi chưa ghi họ tên thì bị nhắc; ghi tên
      rồi gửi được, không có nút xóa.
    - Admin tải lại trang: nút **Phiếu soát** có số đỏ; mở ra xem thì số mất.
      Xóa góp ý thử.
21. **Điền hộ họ tên khi duyệt** (database 20261231 trở lên): một tài khoản
    mới đăng nhập, chưa gửi lời giới thiệu. Admin mở **Quản trị → Tài khoản →
    Chờ duyệt**: thẻ ghi lý do chưa duyệt được; gõ họ tên thì nút **Duyệt vào
    gia phả** sáng lên, bấm là duyệt được.
22. **Duyệt đề xuất thêm người** (database 20270101 trở lên): hai Thành viên
    cùng bấm **Thêm con** cho một ông (chưa ai được duyệt) rồi gửi. Admin
    duyệt cả hai: cây có đủ HAI người con mới, người duyệt trước không bị thay
    bằng người sau. Gửi một đề xuất có ghi chú bắt đầu bằng "[Bỏ qua R3": hàng
    chờ hiện "(Bỏ qua R3", và lỗi quy tắc vẫn chặn khi duyệt.
23. **Sau rà soát 12/2026** (database 20270102, Quỹ họ 20270102 trở lên):
    - Admin sửa nghề nghiệp của một người rồi lưu; trưởng chi sửa một người
      khác. Admin bấm **Hoàn tác**: màn So sánh chỉ hiện đúng ô Admin vừa sửa,
      thay đổi của trưởng chi không nằm trong đó.
    - Ở một nhà mà các anh chị em khác đều đã rõ năm sinh, điền năm sinh cho
      người con còn thiếu (để người đó lên trước anh em), lưu, rồi mở trang
      trên máy khác: thứ tự anh chị em giống nhau ở hai máy.
    - Một Thành viên tải một ảnh vào album (chờ duyệt). Tài khoản dùng chung
      và Thành viên chi khác không thấy ảnh đó; trưởng chi của người gửi duyệt
      được; duyệt xong thì mọi người thấy.
    - Một tài khoản mới đăng nhập bằng mã email, điền họ tên; Admin duyệt
      được như trước, người đó vẫn đang đăng nhập (không bị đẩy ra).
    - Quỹ họ: mở một đợt đã chốt, tab **Báo cáo** vẫn đúng số tồn như trước
      khi nâng cấp.
24. **Thứ tự anh chị em** (chỉ đổi app, không cần chạy SQL): mở một nhà có
    người con cả chưa rõ năm sinh và ít nhất hai người em rõ năm sinh. Sửa ghi
    chú của một người em rồi lưu: không ai trong nhà đổi số, người con cả vẫn
    thứ 1, sao con trưởng không đổi chỗ (xem xong sửa ghi chú về như cũ). Ở
    tab **Sửa & Nối**, tìm một nhà mà mọi người con đều rõ năm sinh, bấm mũi
    tên đổi chỗ hai người: màn So sánh hiện khung "App sẽ tự đổi số thứ tự của
    2 người" kèm tên. Bấm **Hủy, không lưu gì**.
25. Khóa bí mật (`SUPABASE_SERVICE_ROLE_KEY`, `RESEND_API_KEY`, mật khẩu ứng
    dụng Gmail, chuỗi kết nối database) không có trong repo, chat, hay ảnh chụp
    màn hình đã gửi người khác.
26. **Sổ thắp hương** (database 20270103 trở lên): Admin mở **Sổ thắp hương**,
    thêm một danh sách thử, dán vài dòng, lưu; một Thành viên mở thấy danh
    sách, tìm được tên không dấu, bấm **In** ra trang A4, không có nút Sửa.
    Tồn quỹ ở **Quỹ họ** không đổi. Xong thì xóa danh sách thử.

## Gặp lỗi thường gặp

- **Đăng nhập Google báo `redirect_uri_mismatch`**: kiểm tra lại mục C.
- **Sau đăng nhập quay về localhost**: Site URL ở mục B chưa đổi.
- **Không nhận email**: kiểm tra Spam, mục D, mật khẩu ứng dụng, Rate Limits.
- **Cron lỗi 500 "Thiếu biến môi trường"**: thiếu biến ở mục A1; triển khai
  lại.
- **Trang trắng, ảnh hoặc dữ liệu không tải sau khi đổi sang Supabase có tên
  miền riêng**: `vercel.json` chỉ cho trang nối tới `*.supabase.co` (tiêu đề
  Content-Security-Policy). Dùng tên miền khác thì thêm tên miền đó vào các
  mục `connect-src`, `img-src`, `media-src` trong `vercel.json`.
- **Cron lỗi 401**: `CRON_SECRET` đã đặt nhưng gọi tay không kèm khóa; chạy
  bằng nút Run của Vercel.
