// Màn quản lý tài khoản (giai đoạn 3): duyệt người xin vào, gắn với một
// người trên cây, đặt vai trò + gốc chi cho trưởng chi, khóa / mở khóa.
// Admin còn cấp sẵn tài khoản (tên đăng nhập + mật khẩu, hoặc email) và đặt
// lại mật khẩu cho tài khoản tên đăng nhập.
// Admin thấy mọi tài khoản; trưởng chi thấy người đang xin vào và tài khoản
// gắn với người trong chi mình (database lọc bằng RLS, quyền do RPC kiểm).
import React, { useId, useMemo, useState } from 'react';
import { useDialog } from '../hooks/useDialog';
import {
  Check,
  Copy,
  KeyRound,
  Lock,
  Mail,
  RefreshCw,
  Search,
  ShieldCheck,
  Shuffle,
  Unlock,
  UserCheck,
  UserPlus,
  UserRound,
  Users,
  X,
} from 'lucide-react';
import type { AccountListItem, AccountRole, Member } from '../types/genealogy';
import type { ProvisionAccountInput } from '../hooks/useGenealogyStore';
import {
  LOGIN_NAME_RE,
  ROLE_LABELS,
  isValidEmail,
  normalizeLoginName,
  randomPassword,
  suggestLoginName,
} from '../lib/account';
import { memberLabel, searchMembers } from '../utils/branchScope';
import { matchesQuery } from '../utils/search';
import { PasswordInput } from './PasswordInput';

/** Tên database đặt cho tài khoản dùng chung (schema.sql, set_account_shared). */
const SHARED_ACCOUNT_NAME = 'Tài khoản dùng chung';

interface Props {
  open: boolean;
  onClose: () => void;
  accounts: AccountListItem[];
  accountsAvailable: boolean;
  members: Member[];
  /** Admin: true. Trưởng chi: false (chỉ duyệt/khóa Thành viên trong chi). */
  isAdmin: boolean;
  /** Người trong chi (trưởng chi); null = không giới hạn (Admin). */
  branchIds: Set<string> | null;
  myUserId: string;
  onRefresh: () => Promise<void>;
  /** hoTen: Admin điền hộ khi người xin vào chưa có họ tên. */
  onApprove: (userId: string, memberId: string, hoTen?: string) => Promise<void>;
  onSetRole: (userId: string, role: AccountRole, roots: string[]) => Promise<void>;
  onSetStatus: (userId: string, status: 'hoat_dong' | 'khoa') => Promise<void>;
  /** Admin: tạo tài khoản dùng chung hoặc đổi mật khẩu của nó (true = xong). */
  onSaveShared?: (password: string, signOutAll: boolean) => Promise<boolean>;
  /** Admin: tắt tài khoản dùng chung (shared = false). */
  onSetShared?: (userId: string, shared: boolean) => Promise<void>;
  /** Admin: cấp sẵn tài khoản (true = xong). */
  onProvision?: (input: ProvisionAccountInput) => Promise<boolean>;
  /** Admin: đặt lại mật khẩu tài khoản tên đăng nhập (true = xong). */
  onSetPassword?: (userId: string, password: string) => Promise<boolean>;
}

type StatusTab = 'cho_duyet' | 'hoat_dong' | 'khoa';
type Tab = StatusTab | 'dung_chung' | 'cap_moi';

const TAB_LABELS: Record<StatusTab, string> = {
  cho_duyet: 'Chờ duyệt',
  hoat_dong: 'Đang hoạt động',
  khoa: 'Đã khóa',
};

const formatDate = (iso: string) => {
  if (!iso) return '';
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? '' : d.toLocaleDateString('vi-VN');
};

/** "NGUYỄN VĂN BẢY" → "Nguyễn Văn Bảy" (tên trên cây thường viết hoa cả). */
const titleCaseName = (name: string) =>
  name
    .trim()
    .toLocaleLowerCase('vi')
    .split(/\s+/)
    .map((w) => w.charAt(0).toLocaleUpperCase('vi') + w.slice(1))
    .join(' ');

/** Chép chữ vào bộ nhớ tạm; trình duyệt không cho thì trả false. */
async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}

/** Khung chữ để Admin chép gửi cho người được cấp tài khoản. */
function CopyBox({ text }: { text: string }) {
  const [copied, setCopied] = useState<'' | 'ok' | 'loi'>('');
  return (
    <div className="space-y-1.5">
      <pre className="whitespace-pre-wrap break-words rounded-lg bg-white border border-stone-200 p-2.5 text-sm text-stone-800 font-sans">
        {text}
      </pre>
      <button
        type="button"
        onClick={() => void copyText(text).then((ok) => setCopied(ok ? 'ok' : 'loi'))}
        className="px-3 py-1.5 rounded-lg border border-stone-300 bg-white font-semibold text-stone-700 hover:bg-stone-50 inline-flex items-center gap-1.5 cursor-pointer"
      >
        <Copy className="w-4 h-4" /> {copied === 'ok' ? 'Đã chép' : 'Chép để gửi'}
      </button>
      {copied === 'loi' && (
        <span className="ml-2 text-xs text-stone-500">Trình duyệt không cho chép, hãy bôi đen rồi chép tay.</span>
      )}
    </div>
  );
}

/** Chọn vai trò; Trưởng chi thì chọn thêm các người gốc chi. */
function RoleEditor({
  role,
  onRoleChange,
  roots,
  onRootsChange,
  members,
  byId,
}: {
  role: AccountRole;
  onRoleChange: (role: AccountRole) => void;
  roots: string[];
  onRootsChange: (roots: string[]) => void;
  members: Member[];
  byId: Map<string, Member>;
}) {
  return (
    <>
      <div className="flex gap-2 flex-wrap">
        {(['member', 'truong_chi', 'admin'] as AccountRole[]).map((r) => (
          <button
            key={r}
            type="button"
            onClick={() => onRoleChange(r)}
            className={`px-3 py-1.5 rounded-lg border font-semibold cursor-pointer ${
              role === r
                ? 'bg-red-800 text-white border-red-800'
                : 'bg-white text-stone-700 border-stone-300 hover:bg-stone-50'
            }`}
          >
            {ROLE_LABELS[r]}
          </button>
        ))}
      </div>
      {role === 'truong_chi' && (
        <div className="space-y-1.5">
          <label className="block font-semibold text-stone-700">
            Người gốc của chi (trưởng chi quản lý người này và toàn bộ con cháu, dâu, rể)
          </label>
          {roots.length > 0 && (
            <div className="flex gap-1.5 flex-wrap">
              {roots.map((r) => (
                <span
                  key={r}
                  className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-amber-50 border border-amber-300 text-amber-950 font-semibold"
                >
                  {byId.get(r) ? memberLabel(byId.get(r) as Member, byId) : r}
                  <button
                    type="button"
                    aria-label="Bỏ gốc chi này"
                    onClick={() => onRootsChange(roots.filter((x) => x !== r))}
                    className="cursor-pointer text-amber-900 hover:text-rose-700"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </span>
              ))}
            </div>
          )}
          <MemberPicker
            members={members}
            byId={byId}
            allowedIds={null}
            takenBy={new Map()}
            value=""
            onChange={(id) => id && !roots.includes(id) && onRootsChange([...roots, id])}
            placeholder="Thêm người gốc chi: gõ tên để tìm"
          />
        </div>
      )}
    </>
  );
}

/** Ô tìm và chọn một người trên cây. */
function MemberPicker({
  members,
  byId,
  allowedIds,
  takenBy,
  value,
  onChange,
  placeholder,
}: {
  members: Member[];
  byId: Map<string, Member>;
  allowedIds: Set<string> | null;
  /** member_id → tên tài khoản đang gắn (để báo trùng). */
  takenBy: Map<string, string>;
  value: string;
  onChange: (memberId: string) => void;
  placeholder: string;
}) {
  const [query, setQuery] = useState('');
  const pool = useMemo(
    () => (allowedIds ? members.filter((m) => allowedIds.has(m.id)) : members),
    [members, allowedIds],
  );
  const results = useMemo(() => searchMembers(pool, query, 12), [pool, query]);
  const selected = value ? byId.get(value) : undefined;

  if (selected) {
    return (
      <div className="flex items-center gap-2 flex-wrap">
        <span className="px-2.5 py-1.5 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-900 font-semibold">
          {memberLabel(selected, byId)}
        </span>
        <button
          type="button"
          onClick={() => onChange('')}
          className="text-stone-600 underline cursor-pointer"
        >
          Đổi người
        </button>
      </div>
    );
  }

  return (
    <div>
      <div className="relative">
        <Search className="w-4 h-4 absolute left-2.5 top-1/2 -translate-y-1/2 text-stone-400" />
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={placeholder}
          className="w-full pl-8 pr-3 py-2 rounded-lg border border-stone-300 bg-white"
        />
      </div>
      {query.trim() && (
        <div className="mt-1 max-h-56 overflow-y-auto rounded-lg border border-stone-200 bg-white divide-y divide-stone-100">
          {results.length === 0 ? (
            <p className="px-3 py-2 text-stone-500">
              Không thấy người nào{allowedIds ? ' trong chi của bạn' : ''} khớp "{query.trim()}".
            </p>
          ) : (
            results.map((m) => {
              const taken = takenBy.get(m.id);
              return (
                <button
                  key={m.id}
                  type="button"
                  disabled={Boolean(taken)}
                  onClick={() => {
                    onChange(m.id);
                    setQuery('');
                  }}
                  className="w-full text-left px-3 py-2 hover:bg-amber-50 disabled:opacity-50 disabled:hover:bg-white cursor-pointer disabled:cursor-not-allowed"
                >
                  {memberLabel(m, byId)}
                  {taken && <span className="ml-1 text-rose-700">(đã gắn tài khoản {taken})</span>}
                </button>
              );
            })
          )}
        </div>
      )}
    </div>
  );
}

function AccountCard({
  account,
  props,
  byId,
  takenBy,
}: {
  account: AccountListItem;
  props: Props;
  byId: Map<string, Member>;
  takenBy: Map<string, string>;
}) {
  const { isAdmin, branchIds, members, myUserId } = props;
  const [memberId, setMemberId] = useState(account.member_id);
  const [hoTenHo, setHoTenHo] = useState('');
  const [role, setRole] = useState<AccountRole>(account.role);
  const [roots, setRoots] = useState<string[]>(account.branch_roots);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [resetOpen, setResetOpen] = useState(false);
  const [newPassword, setNewPassword] = useState('');
  const [passwordSet, setPasswordSet] = useState('');
  const isSelf = account.user_id === myUserId;
  const canResetPassword = isAdmin && Boolean(account.ten_dang_nhap) && Boolean(props.onSetPassword);
  const saveNewPassword = () =>
    run(async () => {
      const pw = newPassword.trim();
      if (pw.length < 8) throw new Error('Mật khẩu mới cần ít nhất 8 ký tự.');
      const ok = await props.onSetPassword?.(account.user_id, pw);
      if (ok) {
        setPasswordSet(pw);
        setNewPassword('');
        setResetOpen(false);
      }
    });
  const linked = account.member_id ? byId.get(account.member_id) : undefined;
  const takenByOthers = useMemo(() => {
    const map = new Map(takenBy);
    if (account.member_id) map.delete(account.member_id);
    return map;
  }, [takenBy, account.member_id]);

  const run = async (fn: () => Promise<void>) => {
    setError('');
    setBusy(true);
    try {
      await fn();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  // Trưởng chi chỉ thao tác Thành viên; người đã gắn ở chi khác thì không.
  const truongChiCanTouch =
    !isAdmin &&
    account.role === 'member' &&
    (account.status === 'cho_duyet'
      ? !account.member_id || Boolean(branchIds?.has(account.member_id))
      : Boolean(account.member_id && branchIds?.has(account.member_id)));
  const canLink = isAdmin || truongChiCanTouch;
  // Chưa có họ tên thì chưa duyệt được: Admin điền hộ, trưởng chi phải chờ.
  const missingName = account.status === 'cho_duyet' && !account.ho_ten.trim();
  const linkChanged = memberId !== account.member_id;
  const roleChanged =
    role !== account.role || (role === 'truong_chi' && roots.join('|') !== account.branch_roots.join('|'));

  return (
    <div className="rounded-xl border border-stone-200 bg-white p-3.5 space-y-2.5">
      <div className="flex items-start justify-between gap-3 flex-wrap">
        <div className="min-w-0">
          <div className="font-bold text-base text-stone-900">
            {account.ho_ten || <span className="text-rose-700">(chưa điền họ tên)</span>}
            {isSelf && <span className="ml-1.5 text-xs font-semibold text-stone-500">(bạn)</span>}
          </div>
          <div className="text-stone-600 break-all">
            {account.ten_dang_nhap ? (
              <span className="inline-flex items-center gap-1">
                <UserRound className="w-3.5 h-3.5" /> Tên đăng nhập: <strong>{account.ten_dang_nhap}</strong>
              </span>
            ) : (
              account.email
            )}
            {account.so_dien_thoai && <> · {account.so_dien_thoai}</>}
          </div>
          <div className="text-xs text-stone-500">
            {account.ten_dang_nhap ? 'Cấp' : 'Đăng ký'} {formatDate(account.created_at)}
            {account.approved_at && <> · duyệt {formatDate(account.approved_at)}</>}
          </div>
        </div>
        {account.status !== 'cho_duyet' && (
          <span
            className={`px-2 py-0.5 rounded-full text-xs font-bold ${
              account.role === 'admin'
                ? 'bg-red-100 text-red-900'
                : account.role === 'truong_chi'
                  ? 'bg-amber-100 text-amber-900'
                  : 'bg-stone-100 text-stone-700'
            }`}
          >
            {ROLE_LABELS[account.role]}
          </span>
        )}
      </div>

      {account.gioi_thieu && (
        <p className="p-2.5 rounded-lg bg-amber-50/70 border border-amber-200 text-stone-800 whitespace-pre-wrap">
          {account.gioi_thieu}
        </p>
      )}

      {account.status !== 'cho_duyet' && (
        <div className="text-stone-700">
          Người trên cây:{' '}
          {linked ? <strong>{memberLabel(linked, byId)}</strong> : <span className="text-stone-500">chưa gắn</span>}
          {account.role === 'truong_chi' && (
            <div>
              Quản lý chi:{' '}
              <strong>
                {account.branch_roots.map((r) => byId.get(r)?.ho_ten ?? r).join(', ') || 'chưa gán'}
              </strong>
            </div>
          )}
        </div>
      )}

      {canLink && missingName && (
        <div className="p-2.5 rounded-lg bg-amber-50 border border-amber-200 space-y-1.5">
          <p className="text-stone-800">
            {isAdmin
              ? 'Người này chưa điền họ tên nên chưa duyệt được. Nhắn họ đăng nhập lại và gửi lời giới thiệu, hoặc điền hộ ở đây khi đã biết chắc là ai.'
              : 'Người này chưa điền họ tên nên chưa duyệt được. Nhắn họ đăng nhập lại và gửi lời giới thiệu, hoặc nhờ Admin điền hộ.'}
          </p>
          {isAdmin && (
            <>
              <label className="block font-bold text-stone-700" htmlFor={`ho-ten-${account.user_id}`}>
                Họ và tên
              </label>
              <input
                id={`ho-ten-${account.user_id}`}
                value={hoTenHo}
                maxLength={120}
                autoComplete="off"
                onChange={(e) => setHoTenHo(e.target.value)}
                placeholder="Nguyễn Văn A"
                className="w-full px-3 py-2 rounded-lg border border-stone-300 bg-white"
              />
            </>
          )}
        </div>
      )}

      {canLink && account.status !== 'khoa' && (
        <div className="space-y-1.5">
          <label className="block font-bold text-stone-700">
            {account.status === 'cho_duyet' ? 'Gắn với người trên cây' : 'Đổi người trên cây'}
            {!isAdmin && <span className="text-rose-700"> *</span>}
          </label>
          <MemberPicker
            members={members}
            byId={byId}
            allowedIds={isAdmin ? null : branchIds}
            takenBy={takenByOthers}
            value={memberId}
            onChange={setMemberId}
            placeholder="Gõ tên (không cần dấu) để tìm"
          />
          {account.status === 'cho_duyet' && isAdmin && !memberId && (
            <p className="text-xs text-stone-500">
              Admin có thể duyệt chưa gắn người (ví dụ con dâu, cháu ngoại chưa có trên cây).
            </p>
          )}
        </div>
      )}

      {isAdmin && account.status === 'hoat_dong' && (
        <div className="space-y-1.5 pt-1 border-t border-stone-100">
          <label className="block font-bold text-stone-700">Vai trò</label>
          <RoleEditor
            role={role}
            onRoleChange={setRole}
            roots={roots}
            onRootsChange={setRoots}
            members={members}
            byId={byId}
          />
        </div>
      )}

      {canResetPassword && resetOpen && (
        <div className="space-y-1.5 pt-1 border-t border-stone-100">
          <label className="block font-bold text-stone-700" htmlFor={`mk-moi-${account.user_id}`}>
            Mật khẩu mới cho {account.ten_dang_nhap}
          </label>
          <div className="flex gap-2 flex-wrap items-start">
            <div className="flex-1 min-w-[12rem]">
              <PasswordInput
                id={`mk-moi-${account.user_id}`}
                autoComplete="new-password"
                value={newPassword}
                onChange={setNewPassword}
              />
            </div>
            <button
              type="button"
              onClick={() => setNewPassword(randomPassword())}
              className="px-3 py-2.5 rounded-xl border border-stone-300 font-semibold text-stone-700 hover:bg-stone-50 inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Shuffle className="w-4 h-4" /> Tạo ngẫu nhiên
            </button>
          </div>
          <p className="text-xs text-stone-500">
            Ít nhất 8 ký tự. Máy đang đăng nhập sẵn vẫn dùng tiếp; muốn chặn ngay thì khóa tài khoản.
          </p>
        </div>
      )}
      {passwordSet && (
        <div className="p-2.5 rounded-lg bg-emerald-50 border border-emerald-200 space-y-1.5">
          <p className="font-semibold text-emerald-900">
            Đã đặt mật khẩu mới. Báo cho người này (mật khẩu chỉ hiện lần này):
          </p>
          <CopyBox
            text={`Tên đăng nhập: ${account.ten_dang_nhap}\nMật khẩu mới: ${passwordSet}`}
          />
        </div>
      )}

      {error && <p className="font-semibold text-rose-700">{error}</p>}

      <div className="flex gap-2 flex-wrap justify-end pt-1">
        {canResetPassword && account.status !== 'cho_duyet' && (
          resetOpen ? (
            <>
              <button
                type="button"
                disabled={busy}
                onClick={() => {
                  setResetOpen(false);
                  setNewPassword('');
                }}
                className="px-3.5 py-2 rounded-xl border border-stone-300 font-semibold text-stone-700 hover:bg-stone-100 cursor-pointer disabled:opacity-50"
              >
                Hủy
              </button>
              <button
                type="button"
                disabled={busy || newPassword.trim().length < 8}
                onClick={() => void saveNewPassword()}
                className="px-3.5 py-2 rounded-xl bg-red-800 hover:bg-red-900 text-white font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                <KeyRound className="w-4 h-4" /> Lưu mật khẩu mới
              </button>
            </>
          ) : (
            <button
              type="button"
              disabled={busy}
              onClick={() => {
                setResetOpen(true);
                setPasswordSet('');
                setError('');
              }}
              className="px-3.5 py-2 rounded-xl border border-stone-300 font-semibold text-stone-700 hover:bg-stone-100 inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              <KeyRound className="w-4 h-4" /> Đặt lại mật khẩu
            </button>
          )
        )}
        {account.status === 'cho_duyet' && canLink && (
          <button
            type="button"
            disabled={busy || (!isAdmin && !memberId) || (missingName && !(isAdmin && hoTenHo.trim()))}
            onClick={() =>
              run(() => props.onApprove(account.user_id, memberId, missingName ? hoTenHo.trim() : undefined))
            }
            className="px-3.5 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
          >
            <UserCheck className="w-4 h-4" /> Duyệt vào gia phả
          </button>
        )}
        {account.status === 'hoat_dong' && canLink && linkChanged && (
          <button
            type="button"
            disabled={busy || (!isAdmin && !memberId)}
            onClick={() => run(() => props.onApprove(account.user_id, memberId))}
            className="px-3.5 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
          >
            <Check className="w-4 h-4" /> Lưu người trên cây
          </button>
        )}
        {isAdmin && account.status === 'hoat_dong' && roleChanged && (
          <button
            type="button"
            disabled={busy || (role === 'truong_chi' && roots.length === 0)}
            onClick={() => run(() => props.onSetRole(account.user_id, role, role === 'truong_chi' ? roots : []))}
            className="px-3.5 py-2 rounded-xl bg-red-800 hover:bg-red-900 text-white font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
          >
            <ShieldCheck className="w-4 h-4" /> Lưu vai trò
          </button>
        )}
        {account.status !== 'khoa' && !isSelf && (isAdmin || (truongChiCanTouch && account.status === 'hoat_dong')) && (
          <button
            type="button"
            disabled={busy}
            onClick={() => {
              const what = account.status === 'cho_duyet' ? 'Từ chối và khóa' : 'Khóa';
              if (window.confirm(`${what} tài khoản ${account.ho_ten || account.email}? Người này sẽ không xem được gia phả.`)) {
                void run(() => props.onSetStatus(account.user_id, 'khoa'));
              }
            }}
            className="px-3.5 py-2 rounded-xl border border-rose-300 text-rose-800 hover:bg-rose-50 font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
          >
            <Lock className="w-4 h-4" /> {account.status === 'cho_duyet' ? 'Từ chối' : 'Khóa'}
          </button>
        )}
        {account.status === 'khoa' && isAdmin && account.ho_ten !== SHARED_ACCOUNT_NAME && (
          <button
            type="button"
            disabled={busy}
            onClick={() => run(() => props.onSetStatus(account.user_id, 'hoat_dong'))}
            className="px-3.5 py-2 rounded-xl border border-emerald-300 text-emerald-800 hover:bg-emerald-50 font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
          >
            <Unlock className="w-4 h-4" /> Mở khóa
          </button>
        )}
      </div>
      {account.status === 'khoa' && isAdmin && account.ho_ten === SHARED_ACCOUNT_NAME && (
        <p className="text-xs text-stone-500">
          Đây là tài khoản dùng chung đã tắt. Muốn bật lại, mở thẻ "Dùng chung" và đặt mật khẩu mới.
        </p>
      )}
    </div>
  );
}

/** Thẻ "Dùng chung" (chỉ Admin): tạo, đổi mật khẩu, tắt tài khoản dùng chung. */
function SharedAccountPanel({
  shared,
  onSave,
  onSetShared,
}: {
  shared: AccountListItem | undefined;
  onSave: (password: string, signOutAll: boolean) => Promise<boolean>;
  onSetShared?: (userId: string, shared: boolean) => Promise<void>;
}) {
  const [password, setPassword] = useState('');
  const [signOutAll, setSignOutAll] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;
    if (password.trim().length < 8) {
      setError('Mật khẩu dùng chung cần ít nhất 8 ký tự.');
      return;
    }
    setError('');
    setBusy(true);
    try {
      const ok = await onSave(password, shared ? signOutAll : false);
      if (ok) {
        setPassword('');
        setSignOutAll(false);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Chưa lưu được. Vui lòng thử lại.');
    } finally {
      setBusy(false);
    }
  };

  const turnOff = async () => {
    if (!shared || !onSetShared || busy) return;
    if (
      !window.confirm(
        'Tắt tài khoản dùng chung? Mọi máy đang dùng tài khoản này sẽ không xem được gia phả nữa. Các đề xuất đã gửi vẫn được giữ.',
      )
    ) {
      return;
    }
    setError('');
    setBusy(true);
    try {
      await onSetShared(shared.user_id, false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Chưa tắt được. Vui lòng thử lại.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-3">
      <div className="rounded-xl border border-sky-200 bg-sky-50 p-3.5 text-sky-950 leading-relaxed space-y-2">
        <p>
          Cả họ dùng chung <strong>một mật khẩu</strong>. Con cháu mở trang gia phả, nhập mật khẩu này
          là xem được gia phả và gửi đề xuất bổ sung, sửa thông tin. Không cần đăng ký, không cần chờ
          duyệt từng người.
        </p>
        <ul className="list-disc pl-5 space-y-0.5">
          <li>Xem được cây gia phả, lịch giỗ, thống kê.</li>
          <li>
            Gửi được đề xuất sửa thông tin, thêm con, thêm vợ. Đề xuất vào mục <strong>Duyệt</strong> để
            bạn xem rồi cập nhật vào gia phả.
          </li>
          <li>
            Không sửa trực tiếp được gia phả, không xem được số điện thoại và địa chỉ, không bấm xác
            nhận, không tải ảnh.
          </li>
        </ul>
        <p>
          Ai có mật khẩu cũng vào xem được, nên chỉ gửi mật khẩu trong nhóm riêng của gia đình. Khi
          nghi mật khẩu đã lộ ra ngoài, hãy đổi mật khẩu và chọn bắt mọi máy đăng nhập lại.
        </p>
      </div>

      <form onSubmit={submit} className="rounded-xl border border-stone-200 bg-white p-3.5 space-y-3">
        <div className="flex items-center gap-2 flex-wrap">
          <KeyRound className="w-4 h-4 text-red-900" />
          <span className="font-bold text-stone-900">
            {shared ? 'Tài khoản dùng chung đang bật' : 'Chưa có tài khoản dùng chung'}
          </span>
          {shared && (
            <span className="px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-900 text-xs font-bold">
              Đang bật{shared.approved_at ? ` từ ${formatDate(shared.approved_at)}` : ''}
            </span>
          )}
        </div>
        <div>
          <label className="block font-semibold text-stone-700 mb-1" htmlFor="tk-mat-khau-dung-chung">
            {shared ? 'Mật khẩu dùng chung mới' : 'Đặt mật khẩu dùng chung'}
          </label>
          <PasswordInput
            id="tk-mat-khau-dung-chung"
            autoComplete="new-password"
            value={password}
            onChange={setPassword}
          />
          <p className="mt-1 text-xs text-stone-500">
            Ít nhất 8 ký tự. Nên chọn cụm dễ đọc qua điện thoại nhưng người ngoài khó đoán, không dùng
            tên họ hay năm sinh.
          </p>
        </div>
        {shared && (
          <label className="flex items-start gap-2 cursor-pointer">
            <input
              type="checkbox"
              checked={signOutAll}
              onChange={(e) => setSignOutAll(e.target.checked)}
              className="mt-0.5 w-4 h-4 accent-red-800 cursor-pointer"
            />
            <span>
              Bắt mọi máy đang dùng mật khẩu cũ phải đăng nhập lại
              <span className="block text-xs text-stone-500">
                Nên chọn khi nghi mật khẩu đã lộ. Không chọn thì máy đang xem vẫn xem tiếp, chỉ lần đăng
                nhập sau mới cần mật khẩu mới.
              </span>
            </span>
          </label>
        )}
        {error && (
          <p role="alert" className="font-semibold text-rose-700">
            {error}
          </p>
        )}
        <div className="flex gap-2 flex-wrap justify-end">
          {shared && onSetShared && (
            <button
              type="button"
              disabled={busy}
              onClick={() => void turnOff()}
              className="px-3.5 py-2 rounded-xl border border-rose-300 text-rose-800 hover:bg-rose-50 font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              <Lock className="w-4 h-4" /> Tắt tài khoản dùng chung
            </button>
          )}
          <button
            type="submit"
            disabled={busy}
            className="px-3.5 py-2 rounded-xl bg-red-800 hover:bg-red-900 text-white font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
          >
            <Check className="w-4 h-4" />
            {busy ? 'Đang lưu…' : shared ? 'Đổi mật khẩu' : 'Tạo tài khoản dùng chung'}
          </button>
        </div>
      </form>
    </div>
  );
}

/** Thẻ "Cấp tài khoản" (chỉ Admin): tạo sẵn tài khoản đã duyệt cho người phụ trách. */
function ProvisionPanel({
  members,
  byId,
  takenBy,
  onProvision,
}: {
  members: Member[];
  byId: Map<string, Member>;
  takenBy: Map<string, string>;
  onProvision: (input: ProvisionAccountInput) => Promise<boolean>;
}) {
  type Kind = ProvisionAccountInput['kind'];
  const [kind, setKind] = useState<Kind>('ten_dang_nhap');
  const [hoTen, setHoTen] = useState('');
  const [username, setUsername] = useState('');
  const [usernameTouched, setUsernameTouched] = useState(false);
  const [password, setPassword] = useState('');
  const [email, setEmail] = useState('');
  const [memberId, setMemberId] = useState('');
  const [role, setRole] = useState<AccountRole>('truong_chi');
  const [roots, setRoots] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [done, setDone] = useState<{
    kind: Kind;
    hoTen: string;
    username: string;
    password: string;
    email: string;
    role: AccountRole;
  } | null>(null);

  // Chưa tự gõ tên đăng nhập thì gợi ý theo họ tên ("Nguyễn Văn Bảy" → nguyen.van.bay).
  const shownUsername = usernameTouched ? username : suggestLoginName(hoTen);
  const site = typeof window !== 'undefined' ? window.location.origin : '';

  const pickMember = (id: string) => {
    setMemberId(id);
    const m = id ? byId.get(id) : undefined;
    if (m && !hoTen.trim()) setHoTen(titleCaseName(m.ho_ten));
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;
    const name = normalizeLoginName(shownUsername);
    if (!hoTen.trim()) return setError('Vui lòng nhập họ tên người được cấp tài khoản.');
    if (kind === 'ten_dang_nhap') {
      if (!LOGIN_NAME_RE.test(name)) {
        return setError(
          'Tên đăng nhập chỉ gồm chữ thường không dấu, số, dấu chấm, gạch dưới, gạch ngang (3 đến 30 ký tự), bắt đầu bằng chữ hoặc số.',
        );
      }
      if (password.trim().length < 8) return setError('Mật khẩu cần ít nhất 8 ký tự.');
    } else if (!isValidEmail(email)) {
      return setError('Email chưa đúng định dạng.');
    }
    if (role === 'truong_chi' && roots.length === 0) {
      return setError('Trưởng chi phải được giao ít nhất một người gốc chi.');
    }
    setError('');
    setBusy(true);
    try {
      const ok = await onProvision({
        kind,
        username: name,
        password: password.trim(),
        email: email.trim().toLowerCase(),
        hoTen: hoTen.trim(),
        memberId,
        role,
        branchRoots: roots,
      });
      if (ok) {
        setDone({
          kind,
          hoTen: hoTen.trim(),
          username: name,
          password: password.trim(),
          email: email.trim().toLowerCase(),
          role,
        });
        setHoTen('');
        setUsername('');
        setUsernameTouched(false);
        setPassword('');
        setEmail('');
        setMemberId('');
        setRoots([]);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Chưa cấp được tài khoản. Vui lòng thử lại.');
    } finally {
      setBusy(false);
    }
  };

  if (done) {
    const message =
      done.kind === 'ten_dang_nhap'
        ? [
            `Trang gia phả: ${site}`,
            `Tên đăng nhập: ${done.username}`,
            `Mật khẩu: ${done.password}`,
            'Mở trang, chọn thẻ "Tên đăng nhập", gõ tên và mật khẩu ở trên rồi bấm Đăng nhập.',
            'Vào được rồi nên đổi mật khẩu: bấm nút có hình chìa khóa ở góc trên bên phải, chọn "Đổi mật khẩu".',
          ].join('\n')
        : [
            `Trang gia phả: ${site}`,
            `Đăng nhập bằng email: ${done.email}`,
            'Mở trang, chọn thẻ "Email" (hoặc bấm "Đăng nhập bằng Google" nếu đây là địa chỉ Gmail), gõ đúng email này rồi gõ mã số nhận được trong thư.',
            'Tài khoản đã được duyệt sẵn, vào là xem được gia phả ngay.',
          ].join('\n');
    return (
      <div className="rounded-xl border border-emerald-300 bg-emerald-50 p-3.5 space-y-3">
        <p className="font-bold text-emerald-900 text-base">
          Đã cấp tài khoản {ROLE_LABELS[done.role]} cho {done.hoTen}.
        </p>
        <p className="text-emerald-950">
          Gửi cho người này qua kênh riêng (đưa tận tay, nhắn riêng hoặc gọi điện), không gửi vào nhóm chung:
        </p>
        <CopyBox text={message} />
        {done.kind === 'ten_dang_nhap' && (
          <p className="text-xs text-stone-600">
            Mật khẩu chỉ hiện lần này. Người đó quên mật khẩu thì mở thẻ Đang hoạt động, bấm "Đặt lại mật khẩu".
          </p>
        )}
        <button
          type="button"
          onClick={() => setDone(null)}
          className="px-3.5 py-2 rounded-xl bg-red-800 hover:bg-red-900 text-white font-bold inline-flex items-center gap-1.5 cursor-pointer"
        >
          <UserPlus className="w-4 h-4" /> Cấp thêm tài khoản khác
        </button>
      </div>
    );
  }

  const kindOptions: { value: Kind; title: string; text: string; Icon: typeof UserRound }[] = [
    {
      value: 'ten_dang_nhap',
      title: 'Tên đăng nhập và mật khẩu',
      text: 'Hợp với người không dùng email. Bạn đặt tên và mật khẩu rồi báo riêng cho người đó.',
      Icon: UserRound,
    },
    {
      value: 'email',
      title: 'Email',
      text: 'Người đó đăng nhập bằng email (nhận mã số trong thư) hoặc Google với đúng email này. Không cần mật khẩu.',
      Icon: Mail,
    },
  ];

  return (
    <form onSubmit={submit} className="space-y-4">
      <p className="text-stone-600 leading-relaxed">
        Tạo sẵn tài khoản cho người phụ trách gia phả (trưởng chi, người giúp ghi chép). Tài khoản được duyệt
        ngay, người đó không phải chờ duyệt.
      </p>

      <fieldset className="space-y-2">
        <legend className="font-bold text-stone-700 mb-1.5">Cách đăng nhập</legend>
        <div className="grid sm:grid-cols-2 gap-2">
          {kindOptions.map(({ value, title, text, Icon }) => (
            <label
              key={value}
              className={`flex items-start gap-2.5 p-3 rounded-xl border cursor-pointer ${
                kind === value
                  ? 'border-red-800 bg-red-50/60 ring-1 ring-red-800'
                  : 'border-stone-300 bg-white hover:bg-stone-50'
              }`}
            >
              <input
                type="radio"
                name="cach-dang-nhap"
                value={value}
                checked={kind === value}
                onChange={() => {
                  setKind(value);
                  setError('');
                }}
                className="mt-1 w-4 h-4 accent-red-800 cursor-pointer"
              />
              <span>
                <span className="font-bold text-stone-900 inline-flex items-center gap-1.5">
                  <Icon className="w-4 h-4" /> {title}
                </span>
                <span className="block text-xs text-stone-600 leading-relaxed mt-0.5">{text}</span>
              </span>
            </label>
          ))}
        </div>
      </fieldset>

      <div className="rounded-xl border border-stone-200 bg-white p-3.5 space-y-3">
        <div className="space-y-1.5">
          <label className="block font-bold text-stone-700">Gắn với người trên cây (không bắt buộc)</label>
          <MemberPicker
            members={members}
            byId={byId}
            allowedIds={null}
            takenBy={takenBy}
            value={memberId}
            onChange={pickMember}
            placeholder="Gõ tên (không cần dấu) để tìm"
          />
        </div>
        <div>
          <label className="block font-bold text-stone-700 mb-1" htmlFor="cap-ho-ten">
            Họ và tên <span className="text-rose-700">*</span>
          </label>
          <input
            id="cap-ho-ten"
            value={hoTen}
            maxLength={120}
            onChange={(e) => setHoTen(e.target.value)}
            placeholder="Nguyễn Văn Bảy"
            className="w-full px-3 py-2.5 rounded-xl border border-stone-300 bg-white focus:outline-none focus:ring-2 focus:ring-red-800/40"
          />
          <p className="mt-1 text-xs text-stone-500">Tên này hiện trong lịch sử sửa gia phả.</p>
        </div>

        {kind === 'ten_dang_nhap' ? (
          <>
            <div>
              <label className="block font-bold text-stone-700 mb-1" htmlFor="cap-ten-dang-nhap">
                Tên đăng nhập <span className="text-rose-700">*</span>
              </label>
              <input
                id="cap-ten-dang-nhap"
                value={shownUsername}
                maxLength={30}
                autoCapitalize="none"
                autoCorrect="off"
                spellCheck={false}
                autoComplete="off"
                onChange={(e) => {
                  setUsername(e.target.value.toLowerCase().replace(/\s/g, ''));
                  setUsernameTouched(true);
                }}
                placeholder="vd: chi2.vanbay"
                className="w-full px-3 py-2.5 rounded-xl border border-stone-300 bg-white font-mono focus:outline-none focus:ring-2 focus:ring-red-800/40"
              />
              <p className="mt-1 text-xs text-stone-500">
                Chữ thường không dấu, số, dấu chấm, gạch dưới, gạch ngang; 3 đến 30 ký tự. Nên ngắn, dễ đọc qua
                điện thoại.
              </p>
            </div>
            <div>
              <label className="block font-bold text-stone-700 mb-1" htmlFor="cap-mat-khau">
                Mật khẩu ban đầu <span className="text-rose-700">*</span>
              </label>
              <div className="flex gap-2 flex-wrap items-start">
                <div className="flex-1 min-w-[12rem]">
                  <PasswordInput id="cap-mat-khau" autoComplete="new-password" value={password} onChange={setPassword} />
                </div>
                <button
                  type="button"
                  onClick={() => setPassword(randomPassword())}
                  className="px-3 py-2.5 rounded-xl border border-stone-300 font-semibold text-stone-700 hover:bg-stone-50 inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Shuffle className="w-4 h-4" /> Tạo ngẫu nhiên
                </button>
              </div>
              <p className="mt-1 text-xs text-stone-500">Ít nhất 8 ký tự. Người đó tự đổi được sau khi đăng nhập.</p>
            </div>
          </>
        ) : (
          <div>
            <label className="block font-bold text-stone-700 mb-1" htmlFor="cap-email">
              Email <span className="text-rose-700">*</span>
            </label>
            <input
              id="cap-email"
              type="email"
              inputMode="email"
              autoComplete="off"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="ten@gmail.com"
              className="w-full px-3 py-2.5 rounded-xl border border-stone-300 bg-white focus:outline-none focus:ring-2 focus:ring-red-800/40"
            />
            <p className="mt-1 text-xs text-stone-500">
              Nếu người này đã tự đăng nhập bằng email đó và đang chờ duyệt, app duyệt luôn tài khoản ấy.
            </p>
          </div>
        )}

        <div className="space-y-1.5 pt-1 border-t border-stone-100">
          <label className="block font-bold text-stone-700">Vai trò</label>
          <RoleEditor
            role={role}
            onRoleChange={setRole}
            roots={roots}
            onRootsChange={setRoots}
            members={members}
            byId={byId}
          />
        </div>
      </div>

      {error && (
        <p role="alert" className="font-semibold text-rose-700">
          {error}
        </p>
      )}
      <div className="flex justify-end">
        <button
          type="submit"
          disabled={busy}
          className="px-4 py-2.5 rounded-xl bg-red-800 hover:bg-red-900 text-white font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
        >
          <UserPlus className="w-4 h-4" /> {busy ? 'Đang cấp…' : 'Cấp tài khoản'}
        </button>
      </div>
    </form>
  );
}

export function AccountsModal(props: Props) {
  const { open, onClose, accounts, accountsAvailable, members, isAdmin, onRefresh } = props;
  const [tab, setTab] = useState<Tab>('cho_duyet');
  const [query, setQuery] = useState('');
  const [refreshing, setRefreshing] = useState(false);
  const titleId = useId();
  const dialogProps = useDialog(open, { onClose, closeOnEsc: false, labelledBy: titleId });
  const byId = useMemo(() => new Map(members.map((m) => [m.id, m])), [members]);
  const takenBy = useMemo(() => {
    const map = new Map<string, string>();
    for (const a of accounts) if (a.member_id) map.set(a.member_id, a.ho_ten || a.email);
    return map;
  }, [accounts]);
  // Tài khoản dùng chung có thẻ riêng, không nằm lẫn với tài khoản cá nhân.
  const sharedAccount = useMemo(
    () => accounts.find((a) => a.dung_chung && a.status === 'hoat_dong'),
    [accounts],
  );
  const personal = useMemo(() => accounts.filter((a) => !a.dung_chung), [accounts]);
  const counts = useMemo(() => {
    const c: Record<StatusTab, number> = { cho_duyet: 0, hoat_dong: 0, khoa: 0 };
    for (const a of personal) c[a.status] += 1;
    return c;
  }, [personal]);
  const visible = useMemo(
    () =>
      personal.filter(
        (a) => a.status === tab && matchesQuery(query, a.ho_ten, a.email, a.ten_dang_nhap, a.gioi_thieu),
      ),
    [personal, tab, query],
  );
  const showSharedTab = isAdmin && Boolean(props.onSaveShared);
  const showProvisionTab = isAdmin && Boolean(props.onProvision);
  const isListTab = tab !== 'dung_chung' && tab !== 'cap_moi';

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-3 sm:p-6 backdrop-blur-[1px]">
      <div {...dialogProps} className="bg-[#fdfaf3] w-full max-w-3xl max-h-[92vh] rounded-2xl shadow-2xl border border-amber-900/20 flex flex-col overflow-hidden text-sm outline-none">
        <div className="px-5 py-4 bg-gradient-to-r from-red-950 via-red-900 to-stone-900 text-white flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <Users className="w-6 h-6 text-amber-300" />
            <div>
              <h2 id={titleId} className="text-base sm:text-lg font-bold">Quản lý tài khoản</h2>
              <p className="text-xs text-amber-100/85">
                {isAdmin
                  ? 'Cấp tài khoản, duyệt người xin vào, gắn với người trên cây, giao trưởng chi, khóa tài khoản.'
                  : 'Người đang xin vào và tài khoản của con cháu trong chi bạn quản lý.'}
              </p>
            </div>
          </div>
          <button
            type="button"
            aria-label="Đóng"
            onClick={onClose}
            className="w-10 h-10 flex items-center justify-center rounded-lg hover:bg-white/10 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {!accountsAvailable ? (
          <div className="p-5 text-stone-700 leading-relaxed">
            Máy chủ chưa bật phần tài khoản. Admin cần chạy tệp{' '}
            <code className="px-1 bg-stone-100 rounded">supabase/schema.sql</code> trong SQL Editor của
            Supabase (xem <code>docs/CAI-DAT-SUPABASE.md</code>) rồi tải lại trang.
          </div>
        ) : (
          <>
            <div className="px-4 pt-3 flex items-center gap-2 flex-wrap border-b border-stone-200 bg-white/60">
              {(Object.keys(TAB_LABELS) as StatusTab[]).map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => setTab(t)}
                  className={`px-3 py-2 -mb-px border-b-2 font-bold cursor-pointer ${
                    tab === t ? 'border-red-800 text-red-900' : 'border-transparent text-stone-500 hover:text-stone-800'
                  }`}
                >
                  {TAB_LABELS[t]} ({counts[t]})
                </button>
              ))}
              {showProvisionTab && (
                <button
                  type="button"
                  onClick={() => setTab('cap_moi')}
                  className={`px-3 py-2 -mb-px border-b-2 font-bold cursor-pointer inline-flex items-center gap-1.5 ${
                    tab === 'cap_moi'
                      ? 'border-red-800 text-red-900'
                      : 'border-transparent text-stone-500 hover:text-stone-800'
                  }`}
                >
                  <UserPlus className="w-4 h-4" /> Cấp tài khoản
                </button>
              )}
              {showSharedTab && (
                <button
                  type="button"
                  onClick={() => setTab('dung_chung')}
                  className={`px-3 py-2 -mb-px border-b-2 font-bold cursor-pointer inline-flex items-center gap-1.5 ${
                    tab === 'dung_chung'
                      ? 'border-red-800 text-red-900'
                      : 'border-transparent text-stone-500 hover:text-stone-800'
                  }`}
                >
                  Dùng chung
                  <span
                    className={`px-1.5 py-0.5 rounded-full text-[11px] ${
                      sharedAccount ? 'bg-emerald-100 text-emerald-900' : 'bg-stone-200 text-stone-600'
                    }`}
                  >
                    {sharedAccount ? 'đang bật' : 'chưa có'}
                  </span>
                </button>
              )}
              <div className={`ml-auto flex items-center gap-2 pb-2 ${isListTab ? '' : 'invisible'}`}>
                <input
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Tìm tên, email, tên đăng nhập"
                  className="px-2.5 py-1.5 rounded-lg border border-stone-300 bg-white w-40 sm:w-52"
                />
                <button
                  type="button"
                  aria-label="Tải lại"
                  disabled={refreshing}
                  onClick={() => {
                    setRefreshing(true);
                    void onRefresh().finally(() => setRefreshing(false));
                  }}
                  className="w-9 h-9 flex items-center justify-center rounded-lg border border-stone-300 hover:bg-stone-100 cursor-pointer"
                >
                  <RefreshCw className={`w-4 h-4 ${refreshing ? 'animate-spin' : ''}`} />
                </button>
              </div>
            </div>
            <div className="flex-1 overflow-y-auto p-4 space-y-3">
              {tab === 'cap_moi' && showProvisionTab && props.onProvision && (
                <ProvisionPanel
                  members={members}
                  byId={byId}
                  takenBy={takenBy}
                  onProvision={props.onProvision}
                />
              )}
              {tab === 'dung_chung' && showSharedTab && props.onSaveShared && (
                <SharedAccountPanel
                  shared={sharedAccount}
                  onSave={props.onSaveShared}
                  onSetShared={props.onSetShared}
                />
              )}
              {tab === 'cho_duyet' && visible.length > 0 && (
                <p className="text-stone-600 leading-relaxed">
                  Đọc lời giới thiệu, gọi điện hỏi lại nếu chưa chắc. Duyệt xong người đó vào được gia phả ngay.
                  {!isAdmin && ' Bạn chỉ gắn được với người trong chi mình; người ở chi khác để trưởng chi đó hoặc Admin duyệt.'}
                </p>
              )}
              {!isListTab ? null : visible.length === 0 ? (
                <p className="text-stone-500 py-6 text-center">Không có tài khoản nào.</p>
              ) : (
                visible.map((a) => (
                  <AccountCard
                    key={`${a.user_id}-${a.status}-${a.role}-${a.member_id}-${a.branch_roots.join('|')}`}
                    account={a}
                    props={props}
                    byId={byId}
                    takenBy={takenBy}
                  />
                ))
              )}
            </div>
          </>
        )}
      </div>
    </div>
  );
}
