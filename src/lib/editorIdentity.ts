// Tên người sửa ("Bạn là ai?") khi đăng nhập bằng tài khoản cá nhân: lấy
// theo tài khoản và khóa ô nhập (server cũng ghi đè tên theo tài khoản).
// Dùng context để khỏi truyền prop qua nhiều tầng form.
import { createContext, useContext } from 'react';

export interface EditorIdentity {
  /** true = tên lấy theo tài khoản đăng nhập, không gõ tay. */
  locked: boolean;
}

export const EditorIdentityContext = createContext<EditorIdentity>({ locked: false });

export function useEditorIdentity(): EditorIdentity {
  return useContext(EditorIdentityContext);
}
