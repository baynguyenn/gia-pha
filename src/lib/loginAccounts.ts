// Lệnh 021: email của 2 tài khoản đăng nhập do từng dòng họ tự đặt lúc cài,
// không viết cứng trong code. Đặt ở biến môi trường (Vercel + file .env):
//   VITE_ADMIN_EMAIL    email tài khoản Admin đã tạo trong Supabase Auth
//   VITE_MEMBER_EMAIL   email tài khoản Thành viên dùng chung
// Người dùng không phải gõ email: màn hình đăng nhập chỉ hỏi mật khẩu,
// app tự chọn email theo vai trò. Lưu ý biến VITE_ nằm trong mã chạy trên
// trình duyệt, ai mở trang cũng xem được; chỉ đặt email, không đặt mật khẩu.

const adminEmail = ((import.meta.env.VITE_ADMIN_EMAIL as string | undefined) ?? '').trim();
const memberEmail = ((import.meta.env.VITE_MEMBER_EMAIL as string | undefined) ?? '').trim();

export function loginEmailFor(asAdmin: boolean): string {
  return asAdmin ? adminEmail : memberEmail;
}

export function missingLoginEmailVar(asAdmin: boolean): string {
  return asAdmin ? 'VITE_ADMIN_EMAIL' : 'VITE_MEMBER_EMAIL';
}

/**
 * Còn cấu hình tài khoản dùng chung kiểu cũ (mật khẩu) không. Có thì màn đăng
 * nhập hiện thêm lối "Đăng nhập bằng mật khẩu" để chuyển dần sang tài khoản
 * riêng; xóa hai biến VITE_ADMIN_EMAIL / VITE_MEMBER_EMAIL là ẩn lối này.
 */
export function hasLegacyPasswordLogin(): boolean {
  return Boolean(adminEmail || memberEmail);
}
