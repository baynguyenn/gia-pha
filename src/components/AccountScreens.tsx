// Màn hình trước khi vào gia phả (tài khoản cá nhân, giai đoạn 2):
// đăng nhập Google / email / tên đăng nhập do Admin cấp, chờ duyệt, bị khóa. Chữ và nút to hơn phần còn
// lại của app vì nhiều người dùng lớn tuổi.
import React, { useEffect, useRef, useState } from 'react';
import { Clock, KeyRound, Lock, LogOut, Mail, RefreshCw, UserRound } from 'lucide-react';
import type { AccountInfo } from '../types/genealogy';
import { accountLoginLabel, isValidEmail } from '../lib/account';
import { PasswordInput } from './PasswordInput';
import { SITE_TITLE_SENTENCE } from '../siteTitle';

// Vỏ chung là <main> để trình đọc màn hình nhận ra vùng nội dung chính.
const AuthShell: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <main className="min-h-dvh w-screen flex flex-col items-center justify-center bg-[#f7ead0] text-stone-900 px-4 py-8">
    <div className="relative w-full max-w-xl">
      <img
        src="/images/ui-title-banner.png"
        alt={SITE_TITLE_SENTENCE}
        className="w-full h-auto rounded-xl shadow-lg border-2 border-amber-700/40"
      />
    </div>
    <div className="mt-6 max-w-md w-full bg-white/90 backdrop-blur border border-amber-900/25 rounded-2xl shadow-xl p-6">
      {children}
    </div>
  </main>
);

const GoogleMark: React.FC = () => (
  <svg viewBox="0 0 48 48" className="w-5 h-5" aria-hidden="true">
    <path fill="#EA4335" d="M24 9.5c3.5 0 6.6 1.2 9 3.6l6.7-6.7C35.6 2.4 30.2 0 24 0 14.6 0 6.6 5.4 2.6 13.3l7.8 6C12.3 13.6 17.6 9.5 24 9.5z" />
    <path fill="#4285F4" d="M46.1 24.5c0-1.6-.1-3.1-.4-4.5H24v9h12.4c-.5 2.9-2.2 5.3-4.6 6.9l7.4 5.7c4.3-4 6.9-9.9 6.9-17.1z" />
    <path fill="#FBBC05" d="M10.4 28.7c-.5-1.4-.8-3-.8-4.7s.3-3.3.8-4.7l-7.8-6C.9 16.6 0 20.2 0 24s.9 7.4 2.6 10.7l7.8-6z" />
    <path fill="#34A853" d="M24 48c6.5 0 11.9-2.1 15.9-5.8l-7.4-5.7c-2.1 1.4-4.8 2.2-8.5 2.2-6.4 0-11.7-4.1-13.6-9.8l-7.8 6C6.6 42.6 14.6 48 24 48z" />
  </svg>
);

export const AuthLoadingScreen: React.FC = () => (
  <AuthShell>
    <p className="text-center text-stone-600 text-sm" role="status">
      Đang kiểm tra đăng nhập…
    </p>
  </AuthShell>
);

interface SignInScreenProps {
  onGoogle: () => Promise<void>;
  /** Project đã bật đăng nhập Google chưa; chưa bật thì ẩn nút Google. */
  googleEnabled: boolean;
  onSendEmail: (email: string) => Promise<boolean>;
  onVerifyCode: (email: string, code: string) => Promise<boolean>;
  /** Admin đã bật tài khoản dùng chung: hiện ô "mật khẩu dùng chung". */
  sharedEnabled: boolean;
  /** Ném Error kèm câu báo tiếng Việt khi không đăng nhập được. */
  onSharedLogin: (password: string) => Promise<unknown>;
  /** Đã có tài khoản Admin cấp sẵn bằng tên đăng nhập: hiện thẻ "Tên đăng nhập". */
  nameLoginEnabled: boolean;
  /** Ném Error kèm câu báo tiếng Việt khi không đăng nhập được. */
  onNameLogin: (username: string, password: string) => Promise<unknown>;
  /** Còn tài khoản Admin kiểu cũ: hiện lối đăng nhập Admin bằng mật khẩu. */
  adminPasswordEnabled: boolean;
  onOpenAdminPassword: () => void;
}

type LoginMethod = 'ten' | 'email';
/** Máy này lần trước đăng nhập bằng cách nào (mở lại đúng thẻ đó). */
const LOGIN_METHOD_KEY = 'gia-pha-cach-dang-nhap';

function readLoginMethod(): LoginMethod {
  try {
    return localStorage.getItem(LOGIN_METHOD_KEY) === 'email' ? 'email' : 'ten';
  } catch {
    return 'ten';
  }
}

function rememberLoginMethod(method: LoginMethod): void {
  try {
    localStorage.setItem(LOGIN_METHOD_KEY, method);
  } catch {
    // Trình duyệt chặn lưu: lần sau mở thẻ mặc định, không sao.
  }
}

export const SignInScreen: React.FC<SignInScreenProps> = ({
  onGoogle,
  googleEnabled,
  onSendEmail,
  onVerifyCode,
  sharedEnabled,
  onSharedLogin,
  nameLoginEnabled,
  onNameLogin,
  adminPasswordEnabled,
  onOpenAdminPassword,
}) => {
  const [method, setMethod] = useState<LoginMethod>(readLoginMethod);
  const showNameForm = nameLoginEnabled && method === 'ten';
  const [loginName, setLoginName] = useState('');
  const [namePassword, setNamePassword] = useState('');
  const [nameErr, setNameErr] = useState('');
  const [nameBusy, setNameBusy] = useState(false);
  const submitName = async (e: React.FormEvent) => {
    e.preventDefault();
    if (nameBusy) return;
    setNameBusy(true);
    setNameErr('');
    try {
      await onNameLogin(loginName, namePassword);
      rememberLoginMethod('ten');
    } catch (error) {
      setNameErr(error instanceof Error ? error.message : 'Chưa đăng nhập được. Hãy thử lại.');
    } finally {
      setNameBusy(false);
    }
  };
  const [sharedPassword, setSharedPassword] = useState('');
  const [sharedErr, setSharedErr] = useState('');
  const [sharedBusy, setSharedBusy] = useState(false);
  const submitShared = async (e: React.FormEvent) => {
    e.preventDefault();
    if (sharedBusy) return;
    setSharedBusy(true);
    setSharedErr('');
    try {
      await onSharedLogin(sharedPassword);
    } catch (error) {
      setSharedErr(error instanceof Error ? error.message : 'Chưa đăng nhập được. Hãy thử lại.');
    } finally {
      setSharedBusy(false);
    }
  };
  const [email, setEmail] = useState('');
  const [sentTo, setSentTo] = useState('');
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [cooldown, setCooldown] = useState(0);

  useEffect(() => {
    if (cooldown <= 0) return;
    const t = setTimeout(() => setCooldown((s) => s - 1), 1000);
    return () => clearTimeout(t);
  }, [cooldown]);

  const send = async (target: string) => {
    setBusy(true);
    const ok = await onSendEmail(target);
    setBusy(false);
    if (ok) {
      rememberLoginMethod('email');
      setSentTo(target.trim().toLowerCase());
      setCode('');
      setCooldown(60);
    }
  };

  const verify = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    await onVerifyCode(sentTo, code);
    setBusy(false);
  };

  return (
    <AuthShell>
      {/* Tên gia phả đã ghi trên ảnh biển ngay trên (alt cùng tên). */}
      <h1 className="font-display font-bold text-xl text-red-900 text-center">Đăng nhập</h1>
      <p className="mt-2 text-sm text-stone-600 leading-relaxed text-center">
        {sharedEnabled
          ? 'Gia phả chỉ dành cho người trong họ. Con cháu vào bằng mật khẩu dùng chung do trưởng họ gửi.'
          : 'Gia phả chỉ dành cho người trong họ. Đăng nhập lần đầu, trưởng chi hoặc trưởng họ sẽ xác nhận bạn rồi mới mở gia phả.'}
      </p>

      {sharedEnabled && (
        <>
          <form onSubmit={submitShared} className="mt-5 space-y-3">
            <label className="block text-sm font-bold text-stone-700" htmlFor="shared-password">
              Mật khẩu dùng chung của dòng họ
            </label>
            <PasswordInput
              id="shared-password"
              value={sharedPassword}
              onChange={(v) => {
                setSharedPassword(v);
                if (sharedErr) setSharedErr('');
              }}
              placeholder="Nhập mật khẩu trưởng họ đã gửi"
              className="py-3 text-base"
            />
            {sharedErr && (
              <p role="alert" className="text-sm text-red-700 font-semibold">
                {sharedErr}
              </p>
            )}
            <button
              type="submit"
              disabled={sharedBusy || !sharedPassword.trim()}
              className="w-full py-3 rounded-xl bg-red-800 hover:bg-red-900 text-white font-bold text-base shadow inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
            >
              <KeyRound className="w-5 h-5" /> {sharedBusy ? 'Đang vào…' : 'Vào xem gia phả'}
            </button>
            <p className="text-xs text-stone-500 leading-relaxed">
              Vào bằng mật khẩu dùng chung, bạn xem được gia phả và gửi được đề xuất bổ sung, sửa thông
              tin. Trưởng họ sẽ xem rồi cập nhật.
            </p>
          </form>
          <div className="mt-6 mb-1 flex items-center gap-3 text-xs text-stone-600">
            <span className="flex-1 h-px bg-stone-200" /> hoặc dùng tài khoản riêng của bạn{' '}
            <span className="flex-1 h-px bg-stone-200" />
          </div>
        </>
      )}

      {nameLoginEnabled && (
        <div
          role="tablist"
          aria-label="Cách đăng nhập"
          className={`${sharedEnabled ? 'mt-3' : 'mt-5'} grid grid-cols-2 gap-1 p-1 rounded-xl bg-stone-100`}
        >
          {(
            [
              ['ten', 'Tên đăng nhập', UserRound],
              ['email', googleEnabled ? 'Email hoặc Google' : 'Email', Mail],
            ] as const
          ).map(([value, label, Icon]) => (
            <button
              key={value}
              type="button"
              role="tab"
              aria-selected={method === value}
              onClick={() => setMethod(value)}
              className={`py-2.5 px-2 rounded-lg text-sm font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer ${
                method === value ? 'bg-white text-red-900 shadow-sm' : 'text-stone-600 hover:text-stone-900'
              }`}
            >
              <Icon className="w-4 h-4" /> {label}
            </button>
          ))}
        </div>
      )}

      {showNameForm && (
        <form onSubmit={submitName} className="mt-4 space-y-3">
          <div>
            <label className="block text-sm font-bold text-stone-700 mb-1" htmlFor="login-name">
              Tên đăng nhập
            </label>
            <input
              id="login-name"
              type="text"
              autoComplete="username"
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck={false}
              value={loginName}
              onChange={(e) => {
                setLoginName(e.target.value);
                if (nameErr) setNameErr('');
              }}
              placeholder="Tên trưởng họ đã cấp cho bạn"
              className="w-full px-3 py-3 rounded-xl border border-stone-300 text-base focus:outline-none focus:ring-2 focus:ring-red-800/40"
            />
          </div>
          <div>
            <label className="block text-sm font-bold text-stone-700 mb-1" htmlFor="login-name-password">
              Mật khẩu
            </label>
            <PasswordInput
              id="login-name-password"
              value={namePassword}
              onChange={(v) => {
                setNamePassword(v);
                if (nameErr) setNameErr('');
              }}
              placeholder="Mật khẩu của bạn"
              className="py-3 text-base"
            />
          </div>
          {nameErr && (
            <p role="alert" className="text-sm text-red-700 font-semibold">
              {nameErr}
            </p>
          )}
          <button
            type="submit"
            disabled={nameBusy || !loginName.trim() || !namePassword.trim()}
            className="w-full py-3 rounded-xl bg-red-800 hover:bg-red-900 text-white font-bold text-base shadow inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
          >
            <KeyRound className="w-5 h-5" /> {nameBusy ? 'Đang vào…' : 'Đăng nhập'}
          </button>
          <p className="text-xs text-stone-500 leading-relaxed">
            Dùng tên đăng nhập và mật khẩu trưởng họ cấp cho bạn. Quên mật khẩu thì báo trưởng họ đặt lại.
          </p>
        </form>
      )}

      {showNameForm ? null : googleEnabled ? (
        <>
          <button
            type="button"
            disabled={busy}
            onClick={() => {
              setBusy(true);
              void onGoogle().finally(() => setBusy(false));
            }}
            className={`${nameLoginEnabled ? 'mt-4' : sharedEnabled ? 'mt-3' : 'mt-5'} w-full py-3 rounded-xl bg-white border border-stone-300 hover:bg-stone-50 text-stone-800 font-bold text-base shadow-sm inline-flex items-center justify-center gap-3 cursor-pointer disabled:opacity-50`}
          >
            <GoogleMark /> Đăng nhập bằng Google
          </button>

          <div className="my-5 flex items-center gap-3 text-xs text-stone-600">
            <span className="flex-1 h-px bg-stone-200" /> hoặc dùng email <span className="flex-1 h-px bg-stone-200" />
          </div>
        </>
      ) : (
        // Chưa bật Google: vào thẳng ô email, chỉ cần khoảng trống phía trên.
        <div className={nameLoginEnabled ? 'mt-4' : sharedEnabled ? 'mt-3' : 'mt-5'} />
      )}

      {showNameForm ? null : !sentTo ? (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void send(email);
          }}
          className="space-y-3"
        >
          <label className="block text-sm font-bold text-stone-700" htmlFor="login-email">
            Email của bạn
          </label>
          <input
            id="login-email"
            type="email"
            inputMode="email"
            autoComplete="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="ten@gmail.com"
            className="w-full px-3 py-3 rounded-xl border border-stone-300 text-base focus:outline-none focus:ring-2 focus:ring-red-800/40"
          />
          <button
            type="submit"
            disabled={busy || !isValidEmail(email)}
            className={`w-full py-3 rounded-xl font-bold text-base shadow inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50 ${
              sharedEnabled
                ? 'bg-white border border-red-800 text-red-800 hover:bg-red-50'
                : 'bg-red-800 hover:bg-red-900 text-white'
            }`}
          >
            <Mail className="w-5 h-5" /> {busy ? 'Đang gửi…' : 'Gửi mã đăng nhập'}
          </button>
        </form>
      ) : (
        <form onSubmit={verify} className="space-y-3">
          <p className="text-sm text-stone-700 leading-relaxed">
            Đã gửi email tới <strong>{sentTo}</strong>. Mở email rồi{' '}
            <strong>bấm vào đường dẫn</strong>, hoặc <strong>gõ mã số</strong> trong email vào ô dưới
            đây. Không thấy email thì xem cả mục Thư rác, Quảng cáo.
          </p>
          <input
            type="text"
            inputMode="numeric"
            autoComplete="one-time-code"
            value={code}
            onChange={(e) => setCode(e.target.value.replace(/[^\d]/g, '').slice(0, 10))}
            placeholder="Mã số trong email"
            className="w-full px-3 py-3 rounded-xl border border-stone-300 text-xl tracking-[0.3em] text-center font-bold focus:outline-none focus:ring-2 focus:ring-red-800/40"
            autoFocus
          />
          <button
            type="submit"
            disabled={busy || code.length < 6}
            className="w-full py-3 rounded-xl bg-red-800 hover:bg-red-900 text-white font-bold text-base shadow cursor-pointer disabled:opacity-50"
          >
            {busy ? 'Đang kiểm tra…' : 'Đăng nhập'}
          </button>
          <div className="flex justify-between text-sm">
            <button
              type="button"
              onClick={() => setSentTo('')}
              className="text-stone-600 underline cursor-pointer"
            >
              Đổi email
            </button>
            <button
              type="button"
              disabled={busy || cooldown > 0}
              onClick={() => void send(sentTo)}
              className="text-red-800 font-semibold underline cursor-pointer disabled:text-stone-400 disabled:no-underline"
            >
              {cooldown > 0 ? `Gửi lại sau ${cooldown} giây` : 'Gửi lại mã'}
            </button>
          </div>
        </form>
      )}

      {adminPasswordEnabled && (
        <button
          type="button"
          onClick={onOpenAdminPassword}
          className="mt-5 w-full py-2 text-sm text-stone-500 hover:text-stone-700 inline-flex items-center justify-center gap-1.5 cursor-pointer"
        >
          <KeyRound className="w-4 h-4" /> Đăng nhập Admin bằng mật khẩu
        </button>
      )}
    </AuthShell>
  );
};

interface PendingApprovalScreenProps {
  account: AccountInfo;
  onSaveIntro: (hoTen: string, gioiThieu: string, soDienThoai: string) => Promise<void>;
  onRefresh: () => Promise<void>;
  onLogout: () => void;
}

/** Tự kiểm tra lại mỗi 30 giây để vào thẳng gia phả khi vừa được duyệt. */
const AUTO_REFRESH_MS = 30_000;

export const PendingApprovalScreen: React.FC<PendingApprovalScreenProps> = ({
  account,
  onSaveIntro,
  onRefresh,
  onLogout,
}) => {
  const [hoTen, setHoTen] = useState(account.ho_ten);
  const [gioiThieu, setGioiThieu] = useState(account.gioi_thieu);
  const [sdt, setSdt] = useState(account.so_dien_thoai);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [checking, setChecking] = useState(false);
  const onRefreshRef = useRef(onRefresh);
  onRefreshRef.current = onRefresh;

  useEffect(() => {
    const t = setInterval(() => void onRefreshRef.current(), AUTO_REFRESH_MS);
    return () => clearInterval(t);
  }, []);

  const submitted = account.ho_ten.trim() !== '' && account.gioi_thieu.trim() !== '';
  const dirty =
    hoTen.trim() !== account.ho_ten.trim() ||
    gioiThieu.trim() !== account.gioi_thieu.trim() ||
    sdt.trim() !== account.so_dien_thoai.trim();

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!hoTen.trim()) return setErr('Vui lòng nhập họ và tên.');
    if (!gioiThieu.trim()) {
      return setErr('Vui lòng cho biết bạn là con/cháu của ai để trưởng chi nhận ra bạn.');
    }
    setErr('');
    setBusy(true);
    try {
      await onSaveIntro(hoTen, gioiThieu, sdt);
    } catch (error) {
      setErr(error instanceof Error ? error.message : String(error));
    } finally {
      setBusy(false);
    }
  };

  return (
    <AuthShell>
      <div className="flex items-center gap-2 text-amber-800">
        <Clock className="w-5 h-5" />
        <h1 className="font-bold text-lg">Tài khoản đang chờ duyệt</h1>
      </div>
      <p className="mt-2 text-sm text-stone-700 leading-relaxed">
        Bạn đã đăng nhập bằng <strong>{accountLoginLabel(account)}</strong>. Để giữ thông tin trong họ, trưởng chi
        hoặc trưởng họ sẽ xác nhận bạn là người trong họ và gắn tài khoản với tên bạn trên cây gia phả.
      </p>

      {submitted && !dirty && (
        <p className="mt-3 p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-sm text-emerald-900">
          Đã gửi lời giới thiệu. Khi được duyệt, trang này tự mở gia phả.
        </p>
      )}

      <form onSubmit={save} className="mt-4 space-y-3">
        <div>
          <label className="block text-sm font-bold text-stone-700 mb-1" htmlFor="intro-name">
            Họ và tên <span className="text-red-700">*</span>
          </label>
          <input
            id="intro-name"
            value={hoTen}
            maxLength={120}
            onChange={(e) => setHoTen(e.target.value)}
            placeholder="Nguyễn Văn A"
            className="w-full px-3 py-2.5 rounded-xl border border-stone-300 text-base focus:outline-none focus:ring-2 focus:ring-red-800/40"
          />
        </div>
        <div>
          <label className="block text-sm font-bold text-stone-700 mb-1" htmlFor="intro-about">
            Bạn là con/cháu của ai? <span className="text-red-700">*</span>
          </label>
          <textarea
            id="intro-about"
            value={gioiThieu}
            maxLength={1000}
            rows={3}
            onChange={(e) => setGioiThieu(e.target.value)}
            placeholder="Ví dụ: con ông Nguyễn Văn B, cháu nội cụ Nguyễn Văn C, chi 2, đời thứ 14"
            className="w-full px-3 py-2.5 rounded-xl border border-stone-300 text-base focus:outline-none focus:ring-2 focus:ring-red-800/40"
          />
        </div>
        <div>
          <label className="block text-sm font-bold text-stone-700 mb-1" htmlFor="intro-phone">
            Số điện thoại (không bắt buộc)
          </label>
          <input
            id="intro-phone"
            type="tel"
            inputMode="tel"
            value={sdt}
            maxLength={30}
            onChange={(e) => setSdt(e.target.value)}
            placeholder="Để trưởng chi gọi xác nhận khi cần"
            className="w-full px-3 py-2.5 rounded-xl border border-stone-300 text-base focus:outline-none focus:ring-2 focus:ring-red-800/40"
          />
        </div>
        <p className="text-xs text-stone-500 leading-relaxed">
          Thông tin này chỉ trưởng chi và trưởng họ xem, dùng để xác minh bạn. Không hiện trên gia phả.
        </p>
        {err && <p className="text-sm text-red-700 font-semibold">{err}</p>}
        <button
          type="submit"
          disabled={busy || (submitted && !dirty)}
          className="w-full py-3 rounded-xl bg-red-800 hover:bg-red-900 text-white font-bold text-base shadow cursor-pointer disabled:opacity-50"
        >
          {busy ? 'Đang lưu…' : submitted ? 'Cập nhật lời giới thiệu' : 'Gửi lời giới thiệu'}
        </button>
      </form>

      <div className="mt-4 flex justify-between gap-2">
        <button
          type="button"
          disabled={checking}
          onClick={() => {
            setChecking(true);
            void onRefresh().finally(() => setChecking(false));
          }}
          className="px-3 py-2 rounded-xl border border-stone-300 text-sm font-semibold text-stone-700 hover:bg-stone-100 inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
        >
          <RefreshCw className={`w-4 h-4 ${checking ? 'animate-spin' : ''}`} /> Kiểm tra lại
        </button>
        <button
          type="button"
          onClick={onLogout}
          className="px-3 py-2 rounded-xl border border-stone-300 text-sm font-semibold text-stone-700 hover:bg-stone-100 inline-flex items-center gap-1.5 cursor-pointer"
        >
          <LogOut className="w-4 h-4" /> Đăng xuất
        </button>
      </div>
    </AuthShell>
  );
};

interface LockedScreenProps {
  account: AccountInfo;
  onLogout: () => void;
}

export const LockedScreen: React.FC<LockedScreenProps> = ({ account, onLogout }) => (
  <AuthShell>
    <div className="flex items-center gap-2 text-red-800">
      <Lock className="w-5 h-5" />
      <h1 className="font-bold text-lg">Tài khoản đã bị khóa</h1>
    </div>
    <p className="mt-2 text-sm text-stone-700 leading-relaxed">
      Tài khoản <strong>{accountLoginLabel(account)}</strong> đang bị khóa nên chưa xem được gia phả. Nếu có nhầm
      lẫn, hãy liên hệ trưởng chi hoặc trưởng họ.
    </p>
    <button
      type="button"
      onClick={onLogout}
      className="mt-5 w-full py-3 rounded-xl border border-stone-300 text-base font-bold text-stone-700 hover:bg-stone-100 inline-flex items-center justify-center gap-2 cursor-pointer"
    >
      <LogOut className="w-5 h-5" /> Đăng xuất
    </button>
  </AuthShell>
);
