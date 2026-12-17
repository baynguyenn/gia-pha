import { useState } from 'react';
import { Eye, EyeOff } from 'lucide-react';

interface Props {
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  autoFocus?: boolean;
  id?: string;
  /** Gợi ý cho trình quản lý mật khẩu; mặc định 'current-password'. */
  autoComplete?: string;
  /** Class bổ sung cho ô nhập (vd py-2); mặc định py-2.5 text-sm. */
  className?: string;
}

/**
 * Ô nhập mật khẩu có nút con mắt ở cuối ô để hiện/ẩn mật khẩu: tiêu chuẩn
 * chung cho mọi ô mật khẩu trong app (nhiều người dùng lớn tuổi gõ nhầm).
 */
export function PasswordInput({
  value,
  onChange,
  placeholder,
  autoFocus,
  id,
  autoComplete = 'current-password',
  className,
}: Props) {
  const [show, setShow] = useState(false);
  return (
    <div className="relative">
      <input
        id={id}
        type={show ? 'text' : 'password'}
        autoFocus={autoFocus}
        autoComplete={autoComplete}
        autoCapitalize="none"
        autoCorrect="off"
        spellCheck={false}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        className={`w-full px-3.5 pr-12 border border-stone-300 rounded-xl bg-white focus:outline-none focus:ring-2 focus:ring-red-700 ${className ?? 'py-2.5 text-sm'}`}
      />
      <button
        type="button"
        onClick={() => setShow((v) => !v)}
        className="absolute right-1.5 top-1/2 -translate-y-1/2 p-2 rounded-lg text-stone-500 hover:text-stone-800 hover:bg-stone-100 cursor-pointer"
        title={show ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'}
        aria-label={show ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'}
      >
        {show ? <EyeOff className="w-5 h-5" /> : <Eye className="w-5 h-5" />}
      </button>
    </div>
  );
}
