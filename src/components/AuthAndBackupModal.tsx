import React, { useId, useRef, useState } from 'react';
import { useDialog } from '../hooks/useDialog';
import {
  CloudUpload,
  Download,
  FileJson,
  FileSpreadsheet,
  KeyRound,
  LogOut,
  Shield,
  Smartphone,
  Upload,
  UserCheck,
  X,
} from 'lucide-react';
import { AccountInfo, Member, MemberChange, PendingRequest, UserRole } from '../types/genealogy';
import { ROLE_LABELS } from '../lib/account';
import { CompareChangesModal } from './CompareChangesModal';
import { FinalExportSection, type FinalExportReason } from './FinalExportSection';
import { buildMemberDiff, SelectedWritePlan } from '../utils/diffCompare';
import { PasswordInput } from './PasswordInput';
import { serializeMemberChangesCsv } from '../utils/changeLog';
import { chuanLoaiCon } from '../utils/loaiCon';
import { chuanLoaiVo } from '../utils/nhieuVo';
import {
  ExportRecord,
  MemberChangesResult,
  VersionConflictError,
} from '../hooks/useGenealogyStore';
import {
  parseBackupJson,
  parseCSVToMembers,
  checkCsvEncoding,
  serializeBackupJson,
  serializeMembersCsv,
  triggerFileDownload,
} from '../utils/csv';

// Khung ba hộp trong tệp này: cao tối đa bằng màn hình (max-h-full tính theo lớp
// nền đã trừ lề), tiêu đề đứng yên, phần thân cuộn. Thiếu giới hạn này thì trên
// điện thoại hộp dài hơn màn hình, nút Đóng và phần cuối bị khuất, không cuộn được.
const DIALOG_FRAME =
  'bg-[#fdfaf3] w-full max-h-full flex flex-col rounded-2xl shadow-2xl border border-amber-900/20 overflow-hidden outline-none';
const DIALOG_BODY = 'flex-1 min-h-0 overflow-y-auto overscroll-contain';

interface LoginModalProps {
  open: boolean;
  currentRole: UserRole;
  /** Tài khoản đang đăng nhập (nếu có). */
  account?: AccountInfo | null;
  /** Tên các gốc chi trưởng chi đang quản lý (để hiện tên thay cho mã). */
  branchRootNames?: string[];
  /** Hiện ô đăng nhập Admin bằng mật khẩu (tài khoản Admin kiểu cũ). */
  showPasswordForm?: boolean;
  /** Ném Error kèm câu báo tiếng Việt khi không đăng nhập được. */
  onLogin: (password: string, asAdmin?: boolean) => Promise<UserRole>;
  onLogout: () => void;
  onClose: () => void;
  /** Tài khoản tên đăng nhập tự đổi mật khẩu (ném Error tiếng Việt khi lỗi). */
  onChangePassword?: (currentPassword: string, newPassword: string) => Promise<void>;
  /** Trưởng chi bật / tắt nhận email nhắc giỗ của chi (ném Error tiếng Việt khi lỗi). */
  onSetGioReminder?: (on: boolean) => Promise<void>;
}

/** Trưởng chi tự bật / tắt nhận email nhắc giỗ của chi mình. */
function GioReminderSection({
  account,
  onSet,
}: {
  account: AccountInfo;
  onSet: (on: boolean) => Promise<void>;
}) {
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const inputId = useId();
  const byName = Boolean(account.ten_dang_nhap);
  const on = account.nhan_nhac_gio && !byName;
  const toggle = async () => {
    if (busy || byName) return;
    setBusy(true);
    setErr('');
    try {
      await onSet(!on);
    } catch (error) {
      setErr(error instanceof Error ? error.message : 'Chưa lưu được. Hãy thử lại.');
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="p-3 rounded-xl bg-white border border-stone-200 space-y-2">
      <label
        htmlFor={inputId}
        className={`flex items-center gap-3 min-h-[44px] text-base font-bold text-stone-900 ${
          byName ? 'opacity-60' : 'cursor-pointer'
        }`}
      >
        <input
          id={inputId}
          type="checkbox"
          checked={on}
          disabled={busy || byName}
          onChange={() => void toggle()}
          className="w-6 h-6 shrink-0 accent-red-800"
        />
        <span>Gửi email nhắc giỗ của chi tôi</span>
      </label>
      {byName ? (
        <p className="text-base text-stone-700 leading-relaxed">
          Tài khoản đăng nhập bằng tên nên không có email nhận thư; nhờ Admin đổi sang đăng nhập bằng email.
        </p>
      ) : (
        <p className="text-base text-stone-700 leading-relaxed">
          Mỗi sáng, nếu trong chi bạn quản lý có ngày giỗ sắp tới, app gửi một email tới{' '}
          <strong className="break-all">{account.email}</strong>. Mỗi ngày giỗ được nhắc ở các mốc Admin đã đặt
          (thường khi còn 7, 3, 1 ngày và sáng ngày giỗ). Bạn tắt lúc nào cũng được.
        </p>
      )}
      {err && (
        <p role="alert" className="text-base text-red-700 font-semibold">
          {err}
        </p>
      )}
    </div>
  );
}

/** Tài khoản tên đăng nhập tự đổi mật khẩu (hỏi lại mật khẩu đang dùng). */
function ChangePasswordSection({
  onChange,
}: {
  onChange: (currentPassword: string, newPassword: string) => Promise<void>;
}) {
  const [open, setOpen] = useState(false);
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [again, setAgain] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [done, setDone] = useState(false);

  const close = () => {
    setOpen(false);
    setCurrent('');
    setNext('');
    setAgain('');
    setErr('');
  };
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;
    if (next.trim().length < 8) return setErr('Mật khẩu mới cần ít nhất 8 ký tự.');
    if (next.trim() !== again.trim()) return setErr('Hai lần gõ mật khẩu mới chưa khớp nhau.');
    setBusy(true);
    setErr('');
    try {
      await onChange(current, next);
      close();
      setDone(true);
    } catch (error) {
      setErr(error instanceof Error ? error.message : 'Chưa đổi được mật khẩu. Hãy thử lại.');
    } finally {
      setBusy(false);
    }
  };

  if (!open) {
    return (
      <div className="space-y-1.5">
        {done && (
          <p className="p-2.5 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-900 text-xs">
            Đã đổi mật khẩu. Lần đăng nhập sau dùng mật khẩu mới.
          </p>
        )}
        <button
          type="button"
          onClick={() => {
            setOpen(true);
            setDone(false);
          }}
          className="px-3.5 py-2 rounded-xl border border-stone-300 font-semibold text-stone-700 hover:bg-stone-100 inline-flex items-center gap-1.5 cursor-pointer"
        >
          <KeyRound className="w-4 h-4" /> Đổi mật khẩu
        </button>
      </div>
    );
  }
  return (
    <form onSubmit={submit} className="p-3 rounded-xl bg-white border border-stone-200 space-y-2.5">
      <div className="font-bold text-stone-800">Đổi mật khẩu</div>
      <div>
        <label className="block font-semibold text-stone-700 mb-1" htmlFor="doi-mk-cu">
          Mật khẩu đang dùng
        </label>
        <PasswordInput id="doi-mk-cu" value={current} onChange={setCurrent} autoFocus />
      </div>
      <div>
        <label className="block font-semibold text-stone-700 mb-1" htmlFor="doi-mk-moi">
          Mật khẩu mới (ít nhất 8 ký tự)
        </label>
        <PasswordInput id="doi-mk-moi" value={next} onChange={setNext} autoComplete="new-password" />
      </div>
      <div>
        <label className="block font-semibold text-stone-700 mb-1" htmlFor="doi-mk-lai">
          Gõ lại mật khẩu mới
        </label>
        <PasswordInput id="doi-mk-lai" value={again} onChange={setAgain} autoComplete="new-password" />
      </div>
      {err && (
        <p role="alert" className="text-red-700 font-semibold">
          {err}
        </p>
      )}
      <div className="flex justify-end gap-2">
        <button
          type="button"
          onClick={close}
          className="px-3.5 py-2 rounded-xl border border-stone-300 font-semibold text-stone-700 hover:bg-stone-100 cursor-pointer"
        >
          Hủy
        </button>
        <button
          type="submit"
          disabled={busy || !current.trim() || !next.trim() || !again.trim()}
          className="px-3.5 py-2 rounded-xl bg-red-800 hover:bg-red-900 text-white font-bold cursor-pointer disabled:opacity-50"
        >
          {busy ? 'Đang lưu…' : 'Lưu mật khẩu mới'}
        </button>
      </div>
    </form>
  );
}

export const LoginModal: React.FC<LoginModalProps> = ({
  open,
  currentRole,
  account,
  branchRootNames,
  showPasswordForm = false,
  onLogin,
  onLogout,
  onClose,
  onChangePassword,
  onSetGioReminder,
}) => {
  const [password, setPassword] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const titleId = useId();
  const dialogProps = useDialog(open, { onClose, closeOnEsc: true, labelledBy: titleId });

  if (!open) return null;
  const active = account && account.status === 'hoat_dong' ? account : null;
  const shared = Boolean(active?.dung_chung);
  const roleLabel = shared
    ? 'Tài khoản dùng chung'
    : active
      ? ROLE_LABELS[active.role]
      : currentRole === 'admin'
        ? ROLE_LABELS.admin
        : currentRole === 'member'
          ? ROLE_LABELS.member
          : 'Chưa đăng nhập';
  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setErr('');
    try {
      await onLogin(password, true);
      setPassword('');
      onClose();
    } catch (error) {
      setErr(error instanceof Error ? error.message : 'Chưa đăng nhập được. Hãy thử lại.');
    } finally {
      setBusy(false);
    }
  };
  const loggedIn = currentRole !== 'guest';

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-[1px]">
      <div {...dialogProps} className={`${DIALOG_FRAME} max-w-md`}>
        <div className="shrink-0 px-5 py-4 bg-gradient-to-r from-red-900 to-stone-900 text-white flex items-center justify-between">
          <div className="flex items-center gap-2">
            <KeyRound className="w-5 h-5 text-amber-300" />
            <h2 id={titleId} className="font-bold text-base">
              {loggedIn ? 'Tài khoản của bạn' : 'Đăng nhập Admin bằng mật khẩu'}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng"
            className="p-2 rounded-full bg-white/15 hover:bg-white/25 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className={`${DIALOG_BODY} p-5 space-y-4 text-sm`}>
          {loggedIn && (
            <div className="p-3 rounded-xl bg-white border border-stone-200 space-y-1.5">
              <div className="text-stone-500 text-xs">Bạn đang đăng nhập với quyền</div>
              <div className="font-extrabold text-base text-red-900">{roleLabel}</div>
              {active && !shared && (
                <>
                  <div className="font-bold text-stone-900">
                    {active.ho_ten || active.ten_dang_nhap || active.email}
                  </div>
                  {active.ten_dang_nhap ? (
                    <div className="text-stone-500 text-xs break-all">
                      Tên đăng nhập: <strong className="text-stone-700">{active.ten_dang_nhap}</strong>
                    </div>
                  ) : (
                    active.ho_ten && <div className="text-stone-500 text-xs break-all">{active.email}</div>
                  )}
                </>
              )}
              {active?.role === 'truong_chi' && !shared && (
                <div className="text-stone-600 text-xs">
                  Chi đang quản lý:{' '}
                  {(branchRootNames && branchRootNames.length > 0
                    ? branchRootNames
                    : active.branch_roots
                  ).join(', ') || 'chưa được giao chi nào'}
                </div>
              )}
              {shared && (
                <p className="text-stone-600 text-xs leading-relaxed">
                  Với tài khoản dùng chung, bạn xem được gia phả và gửi đề xuất bổ sung, sửa thông tin.
                  Admin (trưởng họ) sẽ xem và cập nhật. Số điện thoại và địa chỉ của mọi người không hiện
                  ở tài khoản này.
                </p>
              )}
            </div>
          )}

          {loggedIn && active?.role === 'truong_chi' && !shared && onSetGioReminder && (
            <GioReminderSection account={active} onSet={onSetGioReminder} />
          )}

          {loggedIn && active?.ten_dang_nhap && !shared && onChangePassword && (
            <ChangePasswordSection onChange={onChangePassword} />
          )}

          {!loggedIn && showPasswordForm && (
            <form id="admin-password-login" onSubmit={handleSubmit}>
              <label className="block font-bold text-stone-700 mb-1" htmlFor="admin-password">
                Mật khẩu Admin
              </label>
              <PasswordInput
                id="admin-password"
                value={password}
                onChange={setPassword}
                placeholder="Nhập mật khẩu Admin"
                autoFocus
              />
              {err && <p className="text-red-700 font-semibold mt-1.5">{err}</p>}
            </form>
          )}

          <div className="flex flex-wrap justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2.5 rounded-xl border border-stone-300 font-semibold text-stone-700 hover:bg-stone-100 cursor-pointer"
            >
              Đóng
            </button>
            {loggedIn ? (
              <button
                type="button"
                onClick={() => {
                  onLogout();
                  onClose();
                }}
                className="px-4 py-2.5 rounded-xl bg-stone-800 hover:bg-stone-900 text-white font-bold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <LogOut className="w-4 h-4" /> Đăng xuất
              </button>
            ) : (
              showPasswordForm && (
                <button
                  type="submit"
                  form="admin-password-login"
                  disabled={busy || !password.trim()}
                  className="px-4 py-2.5 rounded-xl bg-red-800 hover:bg-red-900 text-white font-bold cursor-pointer disabled:opacity-50"
                >
                  {busy ? 'Đang đăng nhập…' : 'Đăng nhập'}
                </button>
              )
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

interface AdminBackupModalProps {
  open: boolean;
  members: Member[];
  requests: PendingRequest[];
  supabaseNeedsSeed: boolean;
  isSupabaseConfigured: boolean;
  editorName: string;
  onEditorNameChange: (name: string) => void;
  onSeedBundledToSupabase: () => Promise<void>;
  /** Ghi theo kế hoạch đã xác nhận ở màn hình So sánh (mục 2). */
  onCommitImport: (
    plan: SelectedWritePlan,
    label: string,
    ctx: { confirmedBy: string; changedBy: string },
  ) => Promise<void>;
  /** Đọc toàn bộ nhật ký sửa để xuất kèm; chưa kích hoạt thì available=false. */
  fetchAllMemberChanges?: () => Promise<MemberChangesResult>;
  fetchChangesForMembers?: (ids: string[]) => Promise<MemberChangesResult>;
  fetchChangesSince?: (sinceIso: string | null) => Promise<MemberChangesResult>;
  fetchFreshMembers?: () => Promise<Member[]>;
  getLastExportAt?: () => Promise<string | null>;
  recordExport?: (record: ExportRecord) => Promise<void>;
  prepareProposed?: (proposed: Member[], replaceAll: boolean) => Member[];
  /** Kiểm tra mật khẩu Admin (thay toàn bộ phải nhập lại). */
  onVerifyAdminPassword?: (password?: string) => boolean;
  /** Mục 4: ghi lý do xuất bản cuối vào nhật ký (trước khi tải file). */
  onLogFinalExportReasons?: (reasons: FinalExportReason[]) => Promise<void>;
  /** Đã tải xong SĐT / địa chỉ: chưa xong thì chưa cho xuất (tệp sẽ thiếu). */
  contactsReady?: boolean;
  onClose: () => void;
}

export const AdminBackupModal: React.FC<AdminBackupModalProps> = ({
  open,
  members,
  requests,
  supabaseNeedsSeed,
  isSupabaseConfigured,
  editorName,
  onEditorNameChange,
  onSeedBundledToSupabase,
  onCommitImport,
  fetchAllMemberChanges,
  fetchChangesForMembers,
  fetchChangesSince,
  fetchFreshMembers,
  getLastExportAt,
  recordExport,
  prepareProposed,
  onVerifyAdminPassword,
  onLogFinalExportReasons,
  contactsReady = true,
  onClose,
}) => {
  const csvInputRef = useRef<HTMLInputElement | null>(null);
  const jsonInputRef = useRef<HTMLInputElement | null>(null);
  const [replaceAllMode, setReplaceAllMode] = useState(false);
  const [statusMsg, setStatusMsg] = useState('');
  const [busy, setBusy] = useState(false);
  // Màn hình So sánh trước khi nhập (mục 2): hủy = không ghi gì.
  const [compareState, setCompareState] = useState<{
    current: Member[];
    proposed: Member[];
    label: string;
    fileName: string;
    history: MemberChange[];
    historyAvailable: boolean;
    notice?: string;
    nonce: number;
  } | null>(null);
  const titleId = useId();
  const dialogProps = useDialog(open, { onClose, closeOnEsc: false, labelledBy: titleId });

  if (!open) return null;

  const dateStamp = new Date().toISOString().slice(0, 10);

  const handleExportCsv = async (finalReasons?: FinalExportReason[]) => {
    const now = new Date();
    const pad = (n: number) => String(n).padStart(2, '0');
    const stamp = `${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}-${pad(now.getHours())}${pad(now.getMinutes())}`;
    const fileName = finalReasons ? `gia-pha-ban-cuoi-${stamp}.csv` : `gia-pha-${stamp}.csv`;
    if (!contactsReady) {
      setStatusMsg(
        'Chưa tải xong số điện thoại và địa chỉ nên chưa xuất được (tệp xuất lúc này sẽ thiếu hai cột đó). Hãy đợi vài giây rồi bấm lại; nếu vẫn không được, hãy tải lại trang.',
      );
      return;
    }
    // Bản cuối: ghi lý do từng người chưa xác nhận vào nhật ký trước.
    if (finalReasons && onLogFinalExportReasons) {
      await onLogFinalExportReasons(finalReasons);
    }
    triggerFileDownload(serializeMembersCsv(members), fileName, 'text/csv;charset=utf-8;');

    // Kèm thay đổi kể từ lần xuất trước (member_changes) + toàn bộ nhật ký.
    let changesCount = 0;
    const extras: string[] = [];
    try {
      const lastExportAt = getLastExportAt ? await getLastExportAt() : null;
      if (fetchChangesSince) {
        const since = await fetchChangesSince(lastExportAt);
        if (since.available) {
          changesCount = since.rows.length;
          triggerFileDownload(
            serializeMemberChangesCsv(since.rows),
            'thay-doi-tu-ban-truoc.csv',
            'text/csv;charset=utf-8;',
          );
          extras.push(
            `Kèm tệp thay-doi-tu-ban-truoc.csv (${changesCount} thay đổi kể từ lần xuất trước).`,
          );
        }
      }
      if (fetchAllMemberChanges) {
        const res = await fetchAllMemberChanges();
        if (res.available) {
          triggerFileDownload(
            serializeMemberChangesCsv(res.rows),
            'nhat-ky-sua.csv',
            'text/csv;charset=utf-8;',
          );
          extras.push(`Kèm tệp nhat-ky-sua.csv (${res.rows.length} dòng lịch sử thay đổi).`);
        }
      }
    } catch {
      // Nhật ký chưa đọc được: CSV thành viên đã xuất xong, không chặn.
    }
    if (recordExport) {
      await recordExport({
        fileName,
        peopleCount: members.length,
        changesCount,
        exportedBy: editorName.trim(),
        note: finalReasons
          ? finalReasons.length === 0
            ? 'Xuất bản cuối: toàn họ đã xác nhận đủ.'
            : `Xuất bản cuối, người chưa xác nhận kèm lý do: ${finalReasons
                .map((r) => `${r.hoTen}: ${r.reason}`)
                .join(' | ')}`
          : undefined,
      });
    }
    setStatusMsg(
      `Đã xuất ${finalReasons ? 'bản cuối, ' : ''}${members.length} người ra tệp ${fileName}. ${extras.join(' ')}`.trim(),
    );
  };

  const handleExportJson = () => {
    if (!contactsReady) {
      setStatusMsg(
        'Chưa tải xong số điện thoại và địa chỉ nên chưa sao lưu được (bản sao lưu lúc này sẽ thiếu hai ô đó). Hãy đợi vài giây rồi bấm lại; nếu vẫn không được, hãy tải lại trang.',
      );
      return;
    }
    const jsonContent = serializeBackupJson(members, requests);
    triggerFileDownload(
      jsonContent,
      `gia-pha-sao-luu-${dateStamp}.json`,
      'application/json;charset=utf-8;'
    );
    setStatusMsg(`Đã xuất bản sao lưu JSON (${members.length} người).`);
  };

  const handleFileChange = async (
    e: React.ChangeEvent<HTMLInputElement>,
    format: 'csv' | 'json'
  ) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setBusy(true);
    setStatusMsg('');
    try {
      const text = await file.text();
      if (format === 'csv') {
        const encodingError = checkCsvEncoding(text);
        if (encodingError) throw new Error(encodingError);
      }
      // File cũ chưa có cột id_me / ten_khac / loai_con / loai_vo: giữ nguyên
      // giá trị hiện tại theo ID, tránh nhập file cũ làm mất thông tin mẹ, tên
      // khác, con nuôi / thừa tự, vợ kế / vợ lẽ đã ghi.
      const preserveMothers = (
        imported: Member[],
        keepCurrentMothers = true,
        keepCurrentAltNames = true,
        keepCurrentLoaiCon = true,
        keepCurrentLoaiVo = true,
      ): Member[] => {
        const currentById = new Map(members.map((m) => [m.id, m]));
        return imported.map((m) => {
          const cur = currentById.get(m.id);
          return {
            ...m,
            // File có cột id_me thì tôn trọng file; file cũ mới giữ mẹ hiện tại.
            id_me: keepCurrentMothers ? (cur?.id_me ?? m.id_me ?? '') : (m.id_me ?? ''),
            ten_khac: keepCurrentAltNames ? (cur?.ten_khac ?? m.ten_khac ?? '') : (m.ten_khac ?? ''),
            loai_con: keepCurrentLoaiCon ? (cur?.loai_con ?? m.loai_con ?? '') : chuanLoaiCon(m.loai_con),
            id_bo_de: keepCurrentLoaiCon ? (cur?.id_bo_de ?? m.id_bo_de ?? '') : (m.id_bo_de ?? ''),
            loai_vo: keepCurrentLoaiVo ? (cur?.loai_vo ?? m.loai_vo ?? '') : chuanLoaiVo(m.loai_vo),
            // Mục 4: file CSV/JSON cũ không mang trạng thái xác nhận cả họ
            // — giữ nguyên trạng thái hiện tại, nhập file không xóa xác nhận.
            xac_nhan: cur?.xac_nhan ?? m.xac_nhan ?? 'chua',
            xac_nhan_boi: cur?.xac_nhan_boi ?? m.xac_nhan_boi ?? '',
            xac_nhan_luc: cur?.xac_nhan_luc ?? m.xac_nhan_luc ?? null,
          };
        });
      };
      let parsed: Member[];
      let label: string;
      // Dòng lỗi trong tệp bị bỏ qua: báo rõ ở màn So sánh, không lặng lẽ bỏ.
      let skippedNotice: string | undefined;
      if (format === 'csv') {
        const { members: parsedRaw, errors, hasIdMeColumn, hasTenKhacColumn, hasLoaiConColumn, hasLoaiVoColumn } =
          parseCSVToMembers(text);
        if (parsedRaw.length === 0) {
          throw new Error(errors[0] || 'Tệp CSV không có dòng dữ liệu nào đọc được.');
        }
        // Thay toàn bộ: người ở dòng lỗi sẽ bị tính là XÓA, nên phải sửa hết
        // lỗi trong tệp trước khi nhập.
        if (errors.length > 0 && replaceAllMode) {
          throw new Error(
            `Tệp có ${errors.length} dòng lỗi. Chế độ "thay toàn bộ" sẽ coi người ở dòng lỗi là bị xóa, hãy sửa tệp rồi nhập lại. ${errors.slice(0, 5).join(' ')}${errors.length > 5 ? ' …' : ''}`,
          );
        }
        if (errors.length > 0) {
          skippedNotice = `Đã bỏ qua ${errors.length} dòng lỗi trong tệp: ${errors.slice(0, 5).join(' ')}${errors.length > 5 ? ' …' : ''}`;
        }
        parsed = preserveMothers(parsedRaw, !hasIdMeColumn, !hasTenKhacColumn, !hasLoaiConColumn, !hasLoaiVoColumn);
        const keptNotes = [
          hasIdMeColumn ? '' : 'thông tin mẹ',
          hasTenKhacColumn ? '' : 'tên khác',
          hasLoaiConColumn ? '' : 'con nuôi, thừa tự',
          hasLoaiVoColumn ? '' : 'vợ kế, vợ lẽ',
        ].filter(Boolean);
        label = `Nhập tệp CSV "${file.name}" (${parsed.length} người)${
          keptNotes.length ? `, tệp cũ thiếu cột nên giữ nguyên ${keptNotes.join(', ')}` : ''
        }`;
      } else {
        const { members: parsedRaw } = parseBackupJson(text);
        const hasIdMe = parsedRaw.some((m) => Object.prototype.hasOwnProperty.call(m, 'id_me'));
        const hasTenKhac = parsedRaw.some((m) => Object.prototype.hasOwnProperty.call(m, 'ten_khac'));
        const hasLoaiCon = parsedRaw.some((m) => Object.prototype.hasOwnProperty.call(m, 'loai_con'));
        const hasLoaiVo = parsedRaw.some((m) => Object.prototype.hasOwnProperty.call(m, 'loai_vo'));
        // Luôn giữ trạng thái xác nhận hiện tại (file sao lưu cũ chưa có).
        parsed = preserveMothers(parsedRaw, !hasIdMe, !hasTenKhac, !hasLoaiCon, !hasLoaiVo);
        label = `Khôi phục từ tệp JSON "${file.name}" (${parsed.length} người)`;
      }

      // Mục 2: so sánh trước khi ghi. Mặc định chỉ áp dụng các ô khác;
      // thay toàn bộ mới tính người bị xóa (+ nhập lại mật khẩu Admin).
      const proposed = prepareProposed ? prepareProposed(parsed, replaceAllMode) : parsed;
      const mode = replaceAllMode ? 'replaceAll' : 'partial';
      const diff = buildMemberDiff(members, proposed, { mode });
      const involvedIds = [...new Set(diff.cells.map((c) => c.memberId))];
      let history: MemberChange[] = [];
      let historyAvailable = false;
      if (fetchChangesForMembers && involvedIds.length > 0) {
        const res = await fetchChangesForMembers(involvedIds);
        history = res.rows;
        historyAvailable = res.available;
      }
      setCompareState({
        current: members,
        proposed,
        label,
        fileName: file.name,
        history,
        historyAvailable,
        notice: skippedNotice,
        nonce: Date.now(),
      });
    } catch (err: any) {
      setStatusMsg(`Chưa nhập được: ${err?.message || 'tệp không đúng định dạng.'}`);
    } finally {
      setBusy(false);
    }
  };

  const handleConfirmImport = async (plan: SelectedWritePlan) => {
    if (!compareState) return;
    try {
      await onCommitImport(plan, compareState.label, {
        // Nhật ký: nguồn import_csv, người xác nhận = tên file nhập.
        confirmedBy: compareState.fileName,
        changedBy: editorName.trim(),
      });
      setCompareState(null);
      setStatusMsg(`Đã nhập các thay đổi đã chọn từ tệp "${compareState.fileName}".`);
    } catch (err: any) {
      if (err instanceof VersionConflictError && fetchFreshMembers) {
        // Dữ liệu đã đổi trên máy khác: mở lại So sánh với bản mới nhất.
        const fresh = await fetchFreshMembers();
        const diff = buildMemberDiff(fresh, compareState.proposed, {
          mode: replaceAllMode ? 'replaceAll' : 'partial',
        });
        const involvedIds = [...new Set(diff.cells.map((c) => c.memberId))];
        let history = compareState.history;
        let historyAvailable = compareState.historyAvailable;
        if (fetchChangesForMembers && involvedIds.length > 0) {
          const res = await fetchChangesForMembers(involvedIds);
          history = res.rows;
          historyAvailable = res.available;
        }
        setCompareState({
          ...compareState,
          current: fresh,
          history,
          historyAvailable,
          notice: err.message,
          nonce: Date.now(),
        });
        return;
      }
      throw err;
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-[1px]">
      <div {...dialogProps} className={`${DIALOG_FRAME} max-w-lg`}>
        <div className="shrink-0 px-5 py-4 bg-gradient-to-r from-stone-900 to-red-900 text-white flex items-center justify-between">
          <div>
            <h2 id={titleId} className="font-bold text-base">Sao lưu và nhập dữ liệu (chỉ Admin)</h2>
            <p className="text-xs text-amber-200/85">
              Tệp CSV mở được bằng Excel, không lỗi dấu tiếng Việt. Tệp JSON là bản sao lưu đầy đủ.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng"
            className="p-2 rounded-full bg-white/15 hover:bg-white/25 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className={`${DIALOG_BODY} p-5 space-y-4 text-xs`}>
          {isSupabaseConfigured && supabaseNeedsSeed && (
            <div className="p-3.5 rounded-xl bg-amber-100 border border-amber-400 text-amber-950 space-y-2">
              <div className="font-bold">Gia phả trên máy chủ đang trống.</div>
              <p>
                Muốn đưa dữ liệu thật vào: dùng mục 2 bên dưới, "Nhập từ tệp CSV". Nút dưới đây chỉ
                nạp <strong>dữ liệu mẫu</strong> (một dòng họ không có thật) để bạn xem thử app; khi có
                dữ liệu thật, bạn nhập tệp CSV với lựa chọn "Thay toàn bộ" để thay dữ liệu mẫu.
              </p>
              <button
                type="button"
                disabled={busy}
                onClick={async () => {
                  if (
                    !window.confirm(
                      'Nạp dữ liệu MẪU (dòng họ không có thật) vào gia phả? Chỉ nên làm để xem thử app.',
                    )
                  ) {
                    return;
                  }
                  setBusy(true);
                  try {
                    await onSeedBundledToSupabase();
                    setStatusMsg('Đã nạp dữ liệu mẫu lên máy chủ.');
                  } catch (err: any) {
                    setStatusMsg(`Chưa nạp được dữ liệu mẫu: ${err?.message || 'vui lòng thử lại.'}`);
                  } finally {
                    setBusy(false);
                  }
                }}
                className="px-3.5 py-2 rounded-lg border border-red-800 text-red-900 hover:bg-red-50 font-bold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <CloudUpload className="w-4 h-4" /> Nạp dữ liệu mẫu để xem thử
              </button>
            </div>
          )}

          {/* Export Section */}
          <div className="bg-white rounded-xl border border-stone-200 p-4 space-y-2.5">
            <div className="font-bold text-stone-900 uppercase tracking-wider text-[11px]">
              1. Xuất dữ liệu (hiện có {members.length} người)
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => void handleExportCsv()}
                className="p-3 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white font-bold flex items-center justify-center gap-2 cursor-pointer shadow-2xs"
              >
                <FileSpreadsheet className="w-4 h-4" />
                Xuất tệp CSV (mở bằng Excel)
              </button>
              <button
                type="button"
                onClick={handleExportJson}
                className="p-3 rounded-xl bg-stone-800 hover:bg-stone-900 text-white font-bold flex items-center justify-center gap-2 cursor-pointer shadow-2xs"
              >
                <FileJson className="w-4 h-4" />
                Xuất bản sao lưu JSON
              </button>
            </div>
          </div>

          <FinalExportSection
            members={members}
            buttonLabel="Xuất bản cuối (tệp CSV)"
            editorName={editorName}
            onEditorNameChange={onEditorNameChange}
            onProceed={async (reasons) => {
              await handleExportCsv(reasons);
            }}
          />

          {/* Import Section */}
          <div className="bg-white rounded-xl border border-stone-200 p-4 space-y-3">
            <div className="font-bold text-stone-900 uppercase tracking-wider text-[11px]">
              2. Nhập hoặc khôi phục dữ liệu
            </div>

            <div>
              <label className="block font-bold text-stone-700 mb-1">
                Bạn là ai? (ghi vào lịch sử thay đổi khi nhập tệp)
              </label>
              <input
                type="text"
                value={editorName}
                onChange={(e) => onEditorNameChange(e.target.value)}
                placeholder="Họ tên người nhập tệp (app nhớ cho lần sau)"
                className="w-full px-2.5 py-1.5 border border-stone-300 rounded-lg bg-white"
              />
              <p className="mt-1 text-stone-500">
                Trước khi lưu, app mở màn hình So sánh để bạn xem từng thay đổi (ô nào bị trả về
                giá trị cũ sẽ có cờ đỏ "Lùi phiên bản"). Nguồn thay đổi được ghi là tên tệp đã nhập.
              </p>
            </div>

            <label className="flex items-center gap-2 text-stone-700 cursor-pointer">
              <input
                type="checkbox"
                checked={replaceAllMode}
                onChange={(e) => setReplaceAllMode(e.target.checked)}
                className="rounded border-stone-300"
              />
              <span>
                Thay toàn bộ bằng tệp nhập: người không có trong tệp sẽ bị xóa khỏi gia phả, phải
                gõ chữ THAY để xác nhận. (Không tích: chỉ sửa những ô khác với dữ liệu hiện tại,
                không xóa ai.)
              </span>
            </label>

            <input
              ref={csvInputRef}
              type="file"
              accept=".csv,text/csv"
              onChange={(e) => handleFileChange(e, 'csv')}
              className="hidden"
            />
            <input
              ref={jsonInputRef}
              type="file"
              accept=".json,application/json"
              onChange={(e) => handleFileChange(e, 'json')}
              className="hidden"
            />

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <button
                type="button"
                disabled={busy}
                onClick={() => csvInputRef.current?.click()}
                className="p-2.5 rounded-xl border-2 border-dashed border-emerald-400 bg-emerald-50/60 hover:bg-emerald-100 text-emerald-950 font-bold flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Upload className="w-4 h-4" /> Nhập từ tệp CSV
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => jsonInputRef.current?.click()}
                className="p-2.5 rounded-xl border-2 border-dashed border-stone-400 bg-stone-50 hover:bg-stone-100 text-stone-900 font-bold flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Download className="w-4 h-4" /> Khôi phục từ tệp JSON
              </button>
            </div>
          </div>
        </div>

        {/* Kết quả vừa bấm (đã xuất, chưa nhập được…): nằm ngoài vùng cuộn để
            lúc nào cũng thấy, không phải kéo xuống cuối hộp mới biết. */}
        {statusMsg && (
          <div className="shrink-0 px-5 py-3 border-t border-amber-900/15 text-xs">
            <div
              role="status"
              className="max-h-32 overflow-y-auto p-3 rounded-xl bg-amber-50 border border-amber-300 font-semibold text-stone-800"
            >
              {statusMsg}
            </div>
          </div>
        )}
      </div>

      {compareState && (
        <CompareChangesModal
          key={compareState.nonce}
          open
          title={compareState.label}
          current={compareState.current}
          proposed={compareState.proposed}
          mode={replaceAllMode ? 'replaceAll' : 'partial'}
          history={compareState.history}
          historyAvailable={compareState.historyAvailable}
          notice={compareState.notice}
          requireAdminPassword={replaceAllMode}
          onVerifyAdminPassword={onVerifyAdminPassword}
          onCancel={() => {
            setCompareState(null);
            setStatusMsg('Đã hủy nhập tệp, không lưu thay đổi nào.');
          }}
          onConfirm={handleConfirmImport}
        />
      )}
    </div>
  );
};

interface PwaInstallModalProps {
  open: boolean;
  canNativeInstall: boolean;
  onTriggerNativeInstall: () => void;
  onClose: () => void;
}

export const PwaInstallModal: React.FC<PwaInstallModalProps> = ({
  open,
  canNativeInstall,
  onTriggerNativeInstall,
  onClose,
}) => {
  const titleId = useId();
  const dialogProps = useDialog(open, { onClose, closeOnEsc: true, labelledBy: titleId });
  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-[1px]">
      <div {...dialogProps} className={`${DIALOG_FRAME} max-w-md`}>
        <div className="shrink-0 px-5 py-4 bg-gradient-to-r from-red-900 to-amber-900 text-white flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Smartphone className="w-5 h-5 text-amber-300" />
            <h2 id={titleId} className="font-bold text-base">Cài app gia phả ra màn hình chính</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng"
            className="p-2 rounded-full bg-white/15 hover:bg-white/25 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className={`${DIALOG_BODY} p-5 space-y-3.5 text-xs text-stone-700`}>
          {canNativeInstall && (
            <button
              type="button"
              onClick={() => {
                onTriggerNativeInstall();
                onClose();
              }}
              className="w-full py-3 rounded-xl bg-red-800 hover:bg-red-900 text-white font-bold text-sm cursor-pointer shadow"
            >
              Cài ngay lên máy này
            </button>
          )}

          <div className="bg-white rounded-xl border border-stone-200 p-3.5 space-y-1.5">
            <div className="font-bold text-stone-900">iPhone, iPad (mở bằng Safari):</div>
            <p>
              1. Bấm nút <strong>Chia sẻ</strong> (ô vuông có mũi tên lên) ở thanh dưới cùng.
              <br />
              2. Kéo xuống, chọn <strong>"Thêm vào Màn hình chính"</strong> rồi bấm <strong>Thêm</strong>.
            </p>
          </div>

          <div className="bg-white rounded-xl border border-stone-200 p-3.5 space-y-1.5">
            <div className="font-bold text-stone-900">Điện thoại Android (mở bằng Chrome):</div>
            <p>
              Bấm dấu <strong>ba chấm</strong> ở góc trên bên phải, chọn{' '}
              <strong>"Cài đặt ứng dụng"</strong> hoặc <strong>"Thêm vào màn hình chính"</strong>.
            </p>
          </div>

          <div className="bg-white rounded-xl border border-stone-200 p-3.5 space-y-1.5">
            <div className="font-bold text-stone-900">Máy tính (Chrome hoặc Edge):</div>
            <p>
              Bấm biểu tượng <strong>Cài đặt</strong> (màn hình có mũi tên xuống) ở cuối thanh địa
              chỉ. App sẽ mở trong cửa sổ riêng như một phần mềm.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
};
