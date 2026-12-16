// Email cho hai lối đăng nhập chỉ hỏi mật khẩu (người dùng không phải gõ email):
//   VITE_ADMIN_EMAIL    (tùy chọn) email tài khoản Admin, bật lối "Admin đăng
//                       nhập bằng mật khẩu" ở màn đăng nhập.
//   VITE_MEMBER_EMAIL   (kiểu cũ) email tài khoản dùng chung. Bản hiện tại lấy
//                       email này từ database sau khi Admin bật tài khoản dùng
//                       chung trong mục Tài khoản, nên thường để trống.
// Biến VITE_ nằm trong mã chạy trên trình duyệt, ai mở trang cũng xem được:
// chỉ đặt email, không bao giờ đặt mật khẩu.

const adminEmail = ((import.meta.env.VITE_ADMIN_EMAIL as string | undefined) ?? '').trim();
const memberEmail = ((import.meta.env.VITE_MEMBER_EMAIL as string | undefined) ?? '').trim();

export function loginEmailFor(asAdmin: boolean): string {
  return asAdmin ? adminEmail : memberEmail;
}

export function missingLoginEmailVar(asAdmin: boolean): string {
  return asAdmin ? 'VITE_ADMIN_EMAIL' : 'VITE_MEMBER_EMAIL';
}
