import React, { useEffect, useId, useMemo, useState } from 'react';
import { useDialog } from '../hooks/useDialog';
import {
  AlertTriangle,
  Check,
  Clock,
  KeyRound,
  Lock,
  Settings,
  ShieldCheck,
  X,
  XCircle,
} from 'lucide-react';
import {
  AppSettings,
  CsvColumnKey,
  FIELD_LABELS,
  Member,
  PendingRequest,
  REQUEST_TYPE_LABELS,
  TRANG_THAI_LABELS,
  VAI_TRO_LABELS,
} from '../types/genealogy';
import { disputesForMember, isCreateRequest } from '../utils/confirmation';
import { PasswordInput } from './PasswordInput';
import { describeEmailMocs } from '../utils/gioReminder';
import { chuanLoaiCon, LOAI_CON_INFO } from '../utils/loaiCon';
import { chuanLoaiVo, LOAI_VO_INFO } from '../utils/nhieuVo';

interface ApprovalQueueModalProps {
  open: boolean;
  members: Member[];
  requests: PendingRequest[];
  settings: AppSettings;
  /** false = trưởng chi: chỉ duyệt đề xuất, ẩn phần cài đặt của Admin. */
  isAdmin?: boolean;
  onApprove: (
    req: PendingRequest,
    conflictResolutions: Record<string, 'keep_current' | 'use_new'>,
    opts?: { disputeReason?: string },
  ) => Promise<void>;
  onReject: (req: PendingRequest) => Promise<void>;
  onUpdatePasswords: (newAdminPass: string) => Promise<void>;
  /** Bản Nâng cấp: cài đặt nhắc giỗ qua email. */
  onUpdateReminderSettings?: (email: string, daysBefore: number, printText?: { ten_ho: string; cau_doi_trai: string; cau_doi_phai: string }) => Promise<void>;
  onClose: () => void;
}

export const ApprovalQueueModal: React.FC<ApprovalQueueModalProps> = ({
  open,
  members,
  requests,
  settings,
  isAdmin = true,
  onApprove,
  onReject,
  onUpdatePasswords,
  onUpdateReminderSettings,
  onClose,
}) => {
  const titleId = useId();
  const dialogProps = useDialog(open, { onClose, closeOnEsc: false, labelledBy: titleId });
  const [tab, setTab] = useState<'PENDING' | 'HISTORY' | 'PASSWORDS'>('PENDING');
  // Map of req_id -> { field -> 'keep_current' | 'use_new' }
  const [resolutions, setResolutions] = useState<
    Record<string, Record<string, 'keep_current' | 'use_new'>>
  >({});
  const [processingId, setProcessingId] = useState<string | null>(null);
  // Mục 4 tranh chấp: Admin chọn giá trị thắng + ghi lý do phân xử.
  const [disputeReasons, setDisputeReasons] = useState<Record<string, string>>({});
  const [disputeChoices, setDisputeChoices] = useState<Record<string, string>>({});
  // Lỗi khi duyệt / từ chối, hiện ngay trong khung của đề xuất đó.
  const [actionError, setActionError] = useState<{ reqId: string; message: string } | null>(null);

  // Password form state
  const [adminPass, setAdminPass] = useState('');
  const [passMsg, setPassMsg] = useState('');
  // Nhắc giỗ qua email (bản Nâng cấp)
  const [reminderEmail, setReminderEmail] = useState(settings.reminder_email ?? '');
  const [reminderDays, setReminderDays] = useState(settings.reminder_days_before ?? 7);
  const [reminderMsg, setReminderMsg] = useState('');
  const [tenHo, setTenHo] = useState(settings.ten_ho ?? '');
  const [cauDoiTrai, setCauDoiTrai] = useState(settings.cau_doi_trai ?? '');
  const [cauDoiPhai, setCauDoiPhai] = useState(settings.cau_doi_phai ?? '');
  // Cài đặt tải về sau khi bảng này đã dựng: chép lại vào các ô, trừ khi
  // Admin đang gõ dở (không ghi đè nội dung đang sửa, không lưu nhầm bản cũ).
  const [settingsDirty, setSettingsDirty] = useState(false);
  useEffect(() => {
    if (settingsDirty) return;
    setReminderEmail(settings.reminder_email ?? '');
    setReminderDays(settings.reminder_days_before ?? 7);
    setTenHo(settings.ten_ho ?? '');
    setCauDoiTrai(settings.cau_doi_trai ?? '');
    setCauDoiPhai(settings.cau_doi_phai ?? '');
  }, [settings, settingsDirty]);

  const byId = useMemo(() => new Map(members.map((m) => [m.id, m])), [members]);

  // Gửi trước xem trước: cũ nhất ở trên.
  const pendingList = useMemo(
    () => requests.filter((r) => r.status === 'PENDING').sort((a, b) => a.ts - b.ts),
    [requests]
  );

  const historyList = useMemo(
    () => requests.filter((r) => r.status !== 'PENDING').sort((a, b) => b.ts - a.ts),
    [requests]
  );

  // Cùng một người có nhiều đề xuất SỬA thì phải xử lý đề xuất gửi trước
  // trước. Đề xuất THÊM người mới không khóa ai và không bị ai khóa (mã tạm
  // của hai người gửi khác nhau có thể trùng nhau).
  const firstPendingByTarget = useMemo(() => {
    const map = new Map<string, PendingRequest>();
    for (const r of pendingList) {
      if (isCreateRequest(r)) continue;
      if (!map.has(r.target_id)) map.set(r.target_id, r);
    }
    return map;
  }, [pendingList]);

  if (!open) return null;

  const setFieldResolution = (
    reqId: string,
    field: string,
    choice: 'keep_current' | 'use_new'
  ) => {
    setResolutions((prev) => ({
      ...prev,
      [reqId]: {
        ...(prev[reqId] ?? {}),
        [field]: choice,
      },
    }));
  };

  const handleSavePasswords = async (e: React.FormEvent) => {
    e.preventDefault();
    setPassMsg('');
    try {
      await onUpdatePasswords(adminPass);
      setAdminPass('');
      setPassMsg('Đã đổi mật khẩu.');
    } catch (err: any) {
      setPassMsg(err?.message || 'Chưa đổi được mật khẩu. Vui lòng thử lại.');
    }
  };

  /** Giá trị một ô để hiển thị: mã người đổi sang họ tên, mã vai trò đổi sang chữ. */
  const displayVal = (field: string, raw: unknown): string => {
    const v = String(raw ?? '').trim();
    if (!v) return '';
    if (field === 'loai_con') return LOAI_CON_INFO[chuanLoaiCon(v)].label;
    if (field === 'loai_vo') return LOAI_VO_INFO[chuanLoaiVo(v)].label;
    if (field === 'id_me' || field === 'id_bo' || field === 'id_chong' || field === 'id_bo_de') {
      return byId.get(v)?.ho_ten ?? `(không tìm thấy người có mã ${v})`;
    }
    if (field === 'vai_tro') return VAI_TRO_LABELS[v as keyof typeof VAI_TRO_LABELS] ?? v;
    if (field === 'trang_thai') return TRANG_THAI_LABELS[v as keyof typeof TRANG_THAI_LABELS] ?? v;
    if (field === 'gioi_tinh') return v === 'Nu' ? 'Nữ' : v;
    return v;
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-3 sm:p-6 backdrop-blur-[1px]">
      <div {...dialogProps} className="bg-[#fdfaf3] w-full max-w-4xl max-h-[92vh] rounded-2xl shadow-2xl border border-amber-900/20 flex flex-col overflow-hidden outline-none">
        {/* Header */}
        <div className="px-5 py-4 bg-gradient-to-r from-red-950 via-red-900 to-stone-900 text-white flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <ShieldCheck className="w-6 h-6 text-amber-300" />
            <div>
              <h2 id={titleId} className="text-base sm:text-lg font-bold">
                {isAdmin ? 'Duyệt đề xuất và cài đặt' : 'Duyệt đề xuất trong chi của bạn'}
              </h2>
              <p className="text-xs text-amber-100/85">
                Đề xuất gửi trước xem trước. Duyệt xong thì thông tin mới hiện trên gia phả.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng"
            className="p-2 rounded-full bg-white/15 hover:bg-white/25 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Navigation Tabs */}
        <div className="px-5 py-2.5 bg-white border-b border-stone-200 flex flex-wrap gap-2 text-xs">
          <button
            type="button"
            onClick={() => setTab('PENDING')}
            className={`px-3.5 py-1.5 rounded-lg font-bold transition cursor-pointer ${
              tab === 'PENDING'
                ? 'bg-red-800 text-white'
                : 'bg-stone-100 text-stone-700 hover:bg-stone-200'
            }`}
          >
            Chờ duyệt ({pendingList.length})
          </button>
          <button
            type="button"
            onClick={() => setTab('HISTORY')}
            className={`px-3.5 py-1.5 rounded-lg font-bold transition cursor-pointer ${
              tab === 'HISTORY'
                ? 'bg-red-800 text-white'
                : 'bg-stone-100 text-stone-700 hover:bg-stone-200'
            }`}
          >
            Đã xử lý ({historyList.length})
          </button>
          {isAdmin && (
          <button
            type="button"
            onClick={() => {
              setAdminPass('');
              setPassMsg('');
              setReminderMsg('');
              setSettingsDirty(false);
              setTab('PASSWORDS');
            }}
            className={`px-3.5 py-1.5 rounded-lg font-bold inline-flex items-center gap-1.5 transition cursor-pointer ${
              tab === 'PASSWORDS'
                ? 'bg-amber-700 text-white'
                : 'bg-stone-100 text-stone-700 hover:bg-stone-200'
            }`}
          >
            <Settings className="w-3.5 h-3.5" /> Cài đặt
          </button>
          )}
        </div>

        {/* Content */}
        <div className="flex-1 overflow-y-auto p-5 space-y-4">
          {tab === 'PENDING' && (
            <>
              {pendingList.length === 0 ? (
                <div className="text-center py-14 text-stone-500 text-sm">
                  Hiện không có đề xuất nào đang chờ duyệt.
                </div>
              ) : (
                pendingList.map((req, index) => {
                  const isCreateNew = isCreateRequest(req);
                  // Đề xuất thêm người: mã trong đề xuất chỉ là mã tạm, không
                  // đem so với người đang có trong gia phả dù trùng mã.
                  const target = isCreateNew ? undefined : byId.get(req.target_id);
                  // Đề xuất sửa một người đã bị xóa khỏi gia phả: chỉ từ chối được.
                  const targetMissing = !isCreateNew && !target;
                  const firstReqForTarget = isCreateNew
                    ? undefined
                    : firstPendingByTarget.get(req.target_id);
                  const isLockedByEarlierSameTarget =
                    firstReqForTarget !== undefined && firstReqForTarget.req_id !== req.req_id;

                  const entries = Object.entries(req.changes).filter(
                    ([k]) => k !== '_action' && !(isCreateNew && k === 'id'),
                  );
                  const reqResolutions = resolutions[req.req_id] ?? {};
                  // Ô đã bị sửa sau lúc gửi đề xuất phải được chọn rõ giữ hay
                  // đổi, không mặc định ghi đè.
                  const unresolvedConflicts = !target
                    ? []
                    : entries.filter(
                        ([field, delta]) =>
                          displayVal(field, (target as any)[field]) !== displayVal(field, delta.old) &&
                          !reqResolutions[field],
                      );
                  const disputeCells = isCreateNew ? [] : disputesForMember(pendingList, req.target_id);
                  const isDisputed = disputeCells.length > 0;
                  const attachTo =
                    displayVal('id_bo', req.changes.id_bo?.new) ||
                    displayVal('id_chong', req.changes.id_chong?.new);
                  const disputeReason = disputeReasons[req.target_id] ?? '';
                  // Giá trị thắng Admin đã chọn cho từng ô tranh chấp; duyệt
                  // đề xuất này chỉ hợp lệ nếu giá trị của nó khớp lựa chọn.
                  const disputeChoiceMismatch = disputeCells.some((cell) => {
                    const chosen = disputeChoices[`${req.target_id}|${cell.field}`];
                    if (chosen === undefined) return false;
                    return String(req.changes[cell.field]?.new ?? '').trim() !== chosen;
                  });

                  return (
                    <div
                      key={req.req_id}
                      className={`rounded-xl border-2 bg-white shadow-2xs overflow-hidden ${
                        isLockedByEarlierSameTarget ? 'border-stone-300 opacity-85' : 'border-red-200'
                      }`}
                    >
                      {/* Request Header */}
                      <div className="px-4 py-3 bg-stone-50 border-b border-stone-200 flex flex-wrap items-center justify-between gap-2 text-xs">
                        <div className="space-y-0.5">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="px-2 py-0.5 rounded bg-red-900 text-white font-bold">
                              Số {index + 1}
                            </span>
                            <span className="font-bold text-stone-900 text-sm">
                              {isCreateNew
                                ? `Thêm người mới: ${req.changes.ho_ten?.new || '(chưa ghi tên)'}`
                                : (target?.ho_ten ?? 'Người này không còn trong gia phả')}
                            </span>
                            <span className="px-2 py-0.5 rounded-full bg-amber-100 text-amber-900 font-semibold">
                              {REQUEST_TYPE_LABELS[req.type] || req.type}
                            </span>
                          </div>
                          <div className="text-stone-500 flex flex-wrap items-center gap-2">
                            <span>
                              Người gửi: <strong className="text-stone-800">{req.by}</strong>
                            </span>
                            <span>•</span>
                            <span className="inline-flex items-center gap-1">
                              <Clock className="w-3 h-3" />
                              {new Date(req.ts).toLocaleString('vi-VN')}
                            </span>
                            {isCreateNew && attachTo && (
                              <>
                                <span>•</span>
                                <span>
                                  {req.changes.id_chong?.new ? 'Vợ của' : 'Con của'}:{' '}
                                  <strong className="text-stone-800">{attachTo}</strong>
                                </span>
                              </>
                            )}
                            {target && req.base_version > 0 && target.version > req.base_version && (
                              <span
                                className="px-1.5 py-0.5 rounded bg-amber-100 text-amber-900 font-bold"
                                title="Thông tin người này đã được sửa sau lúc gửi đề xuất: xem kỹ các ô có đánh dấu bên dưới"
                              >
                                Đã có người sửa sau khi gửi đề xuất
                              </span>
                            )}
                          </div>
                        </div>
                      </div>

                      {/* Sequential Lock Banner if another earlier request targets the same member */}
                      {isLockedByEarlierSameTarget && (
                        <div className="px-4 py-2 bg-stone-200/80 text-stone-800 text-xs font-semibold flex items-center gap-2">
                          <Lock className="w-4 h-4 text-stone-700 shrink-0" />
                          <span>
                            Người này còn một đề xuất gửi trước
                            {firstReqForTarget ? ` (của ${firstReqForTarget.by})` : ''}. Hãy duyệt hoặc
                            từ chối đề xuất đó trước, rồi mới xử lý đề xuất này.
                          </span>
                        </div>
                      )}
                      {targetMissing && (
                        <div className="px-4 py-2 bg-stone-200/80 text-stone-800 text-xs font-semibold">
                          Người được đề xuất sửa đã bị xóa khỏi gia phả nên không duyệt được. Hãy bấm
                          "Từ chối" để đưa đề xuất này ra khỏi hàng chờ.
                        </div>
                      )}

                      {/* Sender Note */}
                      <div className="px-4 py-2.5 bg-amber-50/50 border-b border-stone-100 text-xs text-stone-800">
                        <strong>Ghi chú của người gửi:</strong> {req.note || '(không ghi)'}
                      </div>

                      {isDisputed && (
                        <div className="px-4 py-3 bg-rose-50 border-b border-rose-200 text-xs space-y-2">
                          <div className="font-bold text-rose-900">
                            Có nhiều đề xuất khác nhau cho cùng một ô. Hãy chọn giá trị đúng và ghi lý
                            do rồi mới duyệt (lý do được ghi vào lịch sử thay đổi).
                          </div>
                          {disputeCells.map((cell) => (
                            <div key={cell.field} className="space-y-1">
                              <div className="font-semibold text-stone-800">
                                Ô {FIELD_LABELS[cell.field as CsvColumnKey] || cell.field}:
                              </div>
                              {cell.values.map((v) => {
                                const choiceKey = `${req.target_id}|${cell.field}`;
                                const chosen = disputeChoices[choiceKey] === v.value;
                                return (
                                  <label
                                    key={`${v.reqId}-${v.value}`}
                                    className="flex items-start gap-2 rounded-lg bg-white border border-rose-200 px-2.5 py-1.5 cursor-pointer"
                                  >
                                    <input
                                      type="radio"
                                      name={choiceKey}
                                      checked={chosen}
                                      onChange={() =>
                                        setDisputeChoices((prev) => ({
                                          ...prev,
                                          [choiceKey]: v.value,
                                        }))
                                      }
                                      className="mt-0.5 accent-rose-800 cursor-pointer"
                                    />
                                    <span>
                                      <strong>{displayVal(cell.field, v.value) || '(để trống)'}</strong>{' '}
                                      <span className="text-stone-500">— đề xuất của {v.by}</span>
                                    </span>
                                  </label>
                                );
                              })}
                            </div>
                          ))}
                          <label className="block">
                            <span className="font-bold text-rose-900">
                              Lý do chọn (bắt buộc)
                            </span>
                            <textarea
                              rows={2}
                              value={disputeReason}
                              onChange={(e) =>
                                setDisputeReasons((prev) => ({
                                  ...prev,
                                  [req.target_id]: e.target.value,
                                }))
                              }
                              placeholder="Ví dụ: Đã đối chiếu bia mộ, đã hỏi cụ trưởng chi…"
                              className="mt-1 w-full px-3 py-1.5 border border-rose-300 rounded-lg bg-white"
                            />
                          </label>
                          {disputeChoiceMismatch && (
                            <p className="font-semibold text-rose-800">
                              Giá trị bạn chọn không nằm trong đề xuất này. Hãy duyệt đề xuất có giá
                              trị đã chọn, hoặc từ chối đề xuất này.
                            </p>
                          )}
                        </div>
                      )}

                      {/* Delta Fields & Conflict Detection Table */}
                      <div className="p-4 space-y-2">
                        <div className="text-[11px] font-bold uppercase tracking-wider text-stone-500">
                          {isCreateNew ? 'Thông tin người được thêm:' : 'Nội dung đề xuất:'}
                        </div>
                        <div className="space-y-2">
                          {entries.map(([field, delta]) => {
                            const label =
                              FIELD_LABELS[field as CsvColumnKey] || field;
                            const currentVal = target ? displayVal(field, (target as any)[field]) : '';
                            const oldVal = displayVal(field, delta.old);
                            const newVal = displayVal(field, delta.new);

                            const isConflict = Boolean(target) && currentVal !== oldVal;
                            const chosen = reqResolutions[field];

                            if (isCreateNew) {
                              return (
                                <div
                                  key={field}
                                  className="px-2.5 py-2 rounded-lg border border-stone-200 bg-stone-50 text-xs flex flex-wrap gap-x-2"
                                >
                                  <span className="text-stone-500">{label}:</span>
                                  <span className="font-bold text-stone-900 break-words min-w-0">{newVal}</span>
                                </div>
                              );
                            }

                            return (
                              <div
                                key={field}
                                className={`p-2.5 rounded-lg border text-xs ${
                                  isConflict
                                    ? 'bg-amber-100/90 border-amber-400'
                                    : 'bg-stone-50 border-stone-200'
                                }`}
                              >
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                  <span className="font-bold text-stone-900">{label}</span>
                                  {isConflict && (
                                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-500 text-white font-bold">
                                      <AlertTriangle className="w-3 h-3" /> Hiện đã khác lúc gửi
                                    </span>
                                  )}
                                </div>

                                <div className="mt-1.5 grid grid-cols-1 sm:grid-cols-2 gap-2">
                                  <div className="bg-white/80 p-2 rounded border border-stone-200">
                                    <div className="text-[10px] text-stone-500">
                                      Lúc gửi đề xuất đang ghi:
                                    </div>
                                    <div className="font-medium text-stone-700 break-words">
                                      {oldVal || <em className="text-stone-400">(để trống)</em>}
                                    </div>
                                    {isConflict && (
                                      <div className="mt-1 pt-1 border-t border-amber-300">
                                        <div className="text-[10px] font-bold text-amber-900">
                                          Hiện nay trong gia phả đang ghi:
                                        </div>
                                        <div className="font-bold text-amber-950 break-words">
                                          {currentVal || <em className="text-stone-400">(để trống)</em>}
                                        </div>
                                      </div>
                                    )}
                                  </div>

                                  <div className="bg-emerald-50/70 p-2 rounded border border-emerald-200">
                                    <div className="text-[10px] text-emerald-800 font-semibold">
                                      Đề xuất đổi thành:
                                    </div>
                                    <div className="font-bold text-emerald-950 break-words">
                                      {newVal || <em className="text-stone-400">(xóa, để trống)</em>}
                                    </div>
                                  </div>
                                </div>

                                {/* Conflict Resolution Radio Choice */}
                                {isConflict && (
                                  <div className="mt-2 pt-2 border-t border-amber-300 flex flex-wrap items-center gap-2">
                                    <span className="font-bold text-amber-950 text-[11px]">
                                      Chọn giá trị sẽ lưu:
                                    </span>
                                    <button
                                      type="button"
                                      onClick={() =>
                                        setFieldResolution(req.req_id, field, 'keep_current')
                                      }
                                      className={`px-2.5 py-1 rounded-lg font-semibold text-[11px] border cursor-pointer ${
                                        chosen === 'keep_current'
                                          ? 'bg-stone-800 text-white border-stone-900'
                                          : 'bg-white text-stone-800 border-stone-300 hover:bg-stone-100'
                                      }`}
                                    >
                                      Giữ như hiện nay ("{currentVal || 'để trống'}")
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() =>
                                        setFieldResolution(req.req_id, field, 'use_new')
                                      }
                                      className={`px-2.5 py-1 rounded-lg font-semibold text-[11px] border cursor-pointer ${
                                        chosen === 'use_new'
                                          ? 'bg-emerald-700 text-white border-emerald-800'
                                          : 'bg-white text-emerald-900 border-emerald-300 hover:bg-emerald-50'
                                      }`}
                                    >
                                      Dùng giá trị đề xuất ("{newVal || 'để trống'}")
                                    </button>
                                  </div>
                                )}
                              </div>
                            );
                          })}
                        </div>

                        {/* Action Buttons */}
                        {unresolvedConflicts.length > 0 && (
                          <p className="pt-3 text-xs font-semibold text-amber-900 text-right">
                            Còn {unresolvedConflicts.length} ô chưa chọn: bấm "Giữ như hiện nay" hoặc
                            "Dùng giá trị đề xuất" ở từng ô có đánh dấu.
                          </p>
                        )}
                        {actionError?.reqId === req.req_id && (
                          <p
                            role="alert"
                            className="mt-3 rounded-lg border border-rose-300 bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-800"
                          >
                            {actionError.message}
                          </p>
                        )}
                        <div className="pt-3 flex justify-end gap-2">
                          <button
                            type="button"
                            disabled={isLockedByEarlierSameTarget || processingId !== null}
                            onClick={async () => {
                              if (
                                !window.confirm(
                                  `Từ chối đề xuất của ${req.by}? Đề xuất sẽ rời hàng chờ và không lấy lại được.`,
                                )
                              ) {
                                return;
                              }
                              setProcessingId(req.req_id);
                              setActionError(null);
                              try {
                                await onReject(req);
                              } catch (err: any) {
                                setActionError({
                                  reqId: req.req_id,
                                  message: err?.message || 'Chưa từ chối được đề xuất. Vui lòng thử lại.',
                                });
                              } finally {
                                setProcessingId(null);
                              }
                            }}
                            className="px-3.5 py-1.5 rounded-xl border border-rose-300 bg-rose-50 hover:bg-rose-100 disabled:opacity-40 text-rose-900 font-bold text-xs inline-flex items-center gap-1 cursor-pointer"
                          >
                            <XCircle className="w-3.5 h-3.5" /> Từ chối
                          </button>

                          <button
                            type="button"
                            disabled={
                              isLockedByEarlierSameTarget ||
                              targetMissing ||
                              processingId !== null ||
                              unresolvedConflicts.length > 0 ||
                              (isDisputed && (!disputeReason.trim() || disputeChoiceMismatch))
                            }
                            title={
                              unresolvedConflicts.length > 0
                                ? `Còn ${unresolvedConflicts.length} ô chưa chọn giữ như hiện nay hay dùng giá trị đề xuất`
                                : isDisputed && !disputeReason.trim()
                                  ? 'Cần ghi lý do chọn trước khi duyệt'
                                  : undefined
                            }
                            onClick={async () => {
                              setProcessingId(req.req_id);
                              setActionError(null);
                              try {
                                await onApprove(req, reqResolutions, {
                                  disputeReason: disputeReason.trim() || undefined,
                                });
                              } catch (err: any) {
                                setActionError({
                                  reqId: req.req_id,
                                  message: err?.message || 'Chưa duyệt được đề xuất. Vui lòng thử lại.',
                                });
                              } finally {
                                setProcessingId(null);
                              }
                            }}
                            className="px-4 py-1.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 disabled:opacity-40 text-white font-bold text-xs inline-flex items-center gap-1 cursor-pointer shadow-2xs"
                          >
                            <Check className="w-3.5 h-3.5" />{' '}
                            {processingId === req.req_id ? 'Đang lưu…' : isCreateNew ? 'Duyệt, thêm vào gia phả' : 'Duyệt'}
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })
              )}
            </>
          )}

          {tab === 'HISTORY' && (
            <div className="space-y-2.5">
              {historyList.length === 0 ? (
                <div className="text-center py-12 text-stone-500 text-sm">
                  Chưa có đề xuất nào đã xử lý.
                </div>
              ) : (
                historyList.map((r) => {
                  const target = byId.get(r.target_id);
                  return (
                    <div
                      key={r.req_id}
                      className="bg-white rounded-xl border border-stone-200 p-3.5 text-xs flex flex-wrap items-center justify-between gap-2"
                    >
                      <div>
                        <div className="flex items-center gap-2">
                          <span
                            className={`px-2 py-0.5 rounded font-bold text-[10px] ${
                              r.status === 'APPROVED'
                                ? 'bg-emerald-100 text-emerald-800'
                                : 'bg-rose-100 text-rose-800'
                            }`}
                          >
                            {r.status === 'APPROVED' ? 'Đã duyệt' : 'Đã từ chối'}
                          </span>
                          <strong className="text-stone-900">
                            {isCreateRequest(r)
                              ? `Thêm người mới: ${r.changes.ho_ten?.new || '(chưa ghi tên)'}`
                              : target?.ho_ten || 'Người không còn trong gia phả'}
                          </strong>
                          <span className="text-stone-500">
                            • Người gửi: {r.by} • {new Date(r.ts).toLocaleString('vi-VN')}
                          </span>
                        </div>
                        <div className="text-stone-600 mt-1">Ghi chú: {r.note || '(không ghi)'}</div>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          )}

          {tab === 'PASSWORDS' && (
            <form
              onSubmit={handleSavePasswords}
              className="max-w-md mx-auto bg-white rounded-xl border border-stone-200 p-5 space-y-4 text-xs"
            >
              <div className="font-bold text-sm text-red-900 flex items-center gap-2">
                <KeyRound className="w-4 h-4" /> Đổi mật khẩu của bạn
              </div>
              <p className="text-stone-600">
                Đổi mật khẩu đăng nhập của chính bạn (tài khoản Admin). Mật khẩu dùng chung của dòng
                họ thì đổi ở mục <strong>Tài khoản</strong>.
              </p>
              <div>
                <label className="block font-semibold text-stone-700 mb-1" htmlFor="dq-mat-khau-moi">
                  Mật khẩu mới (ít nhất 8 ký tự)
                </label>
                <PasswordInput
                  id="dq-mat-khau-moi"
                  autoComplete="new-password"
                  value={adminPass}
                  onChange={setAdminPass}
                />
              </div>

              {passMsg && <div className="font-semibold text-stone-800">{passMsg}</div>}

              <button
                type="submit"
                className="w-full py-2.5 rounded-xl bg-red-800 hover:bg-red-900 text-white font-bold cursor-pointer"
              >
                Đổi mật khẩu
              </button>
            </form>
          )}

          {tab === 'PASSWORDS' && onUpdateReminderSettings && (
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                setReminderMsg('');
                try {
                  await onUpdateReminderSettings(reminderEmail, reminderDays, { ten_ho: tenHo, cau_doi_trai: cauDoiTrai, cau_doi_phai: cauDoiPhai });
                  setSettingsDirty(false);
                  setReminderMsg('Đã lưu cài đặt.');
                } catch (err: any) {
                  setReminderMsg(err?.message || 'Chưa lưu được cài đặt. Vui lòng thử lại.');
                }
              }}
              className="max-w-md mx-auto bg-white rounded-xl border border-stone-200 p-5 space-y-4 text-xs"
            >
              <div className="font-bold text-sm text-red-900 flex items-center gap-2">
                Nhắc giỗ qua email
              </div>
              <p className="text-stone-600">
                Mỗi sáng (8 giờ) app tự kiểm tra và gửi email nhắc ngày giỗ (âm lịch). Để trống ô email
                nếu chỉ cần nhắc ở đầu trang. Muốn app gửi được email, người hỗ trợ kỹ thuật cần cài
                RESEND_API_KEY trên Vercel (xem tệp TRIEN-KHAI.md).
              </p>
              <p className="text-stone-600">
                Trưởng chi tự bật nhận email nhắc giỗ của chi mình trong mục Tài khoản (mỗi người một
                email riêng, chỉ gồm các ngày giỗ trong chi của họ).
              </p>
              <div>
                <label className="block font-semibold text-stone-700 mb-1">
                  Email nhận nhắc giỗ
                </label>
                <input
                  type="email"
                  value={reminderEmail}
                  onChange={(e) => {
                    setSettingsDirty(true);
                    setReminderEmail(e.target.value);
                  }}
                  placeholder="Ví dụ: truongho@example.com"
                  className="w-full px-3 py-2 border border-stone-300 rounded-lg text-sm"
                />
              </div>
              <div>
                <label className="block font-semibold text-stone-700 mb-1" htmlFor="dq-nhac-lan-dau">
                  Nhắc lần đầu trước ngày giỗ (số ngày)
                </label>
                <input
                  id="dq-nhac-lan-dau"
                  type="number"
                  min={0}
                  max={30}
                  value={reminderDays}
                  onChange={(e) => {
                    setSettingsDirty(true);
                    setReminderDays(Number(e.target.value));
                  }}
                  className="w-full px-3 py-2 border border-stone-300 rounded-lg text-sm"
                />
                <p className="mt-1 text-stone-600">
                  Mỗi ngày giỗ được nhắc{' '}
                  <strong>{describeEmailMocs(reminderDays)}</strong>. Lỡ một ngày (máy chủ bận) thì
                  hôm sau nhắc bù.
                </p>
              </div>
              <div className="font-bold text-sm text-red-900 pt-2">Chữ trên bản in</div>
              <div><label className="block font-semibold text-stone-700 mb-1" htmlFor="dq-ten-ho">Tên họ (cuộn thư ghi HỌ …)</label>
              <input id="dq-ten-ho" value={tenHo} onChange={(e) => { setSettingsDirty(true); setTenHo(e.target.value); }} placeholder="Ví dụ: NGUYỄN VĂN" className="w-full px-3 py-2 border border-stone-300 rounded-lg text-base sm:text-sm" /></div>
              <div><label className="block font-semibold text-stone-700 mb-1" htmlFor="dq-cau-doi-trai">Câu đối bên trái</label>
              <input id="dq-cau-doi-trai" value={cauDoiTrai} onChange={(e) => { setSettingsDirty(true); setCauDoiTrai(e.target.value); }} className="w-full px-3 py-2 border border-stone-300 rounded-lg text-base sm:text-sm" /></div>
              <div><label className="block font-semibold text-stone-700 mb-1" htmlFor="dq-cau-doi-phai">Câu đối bên phải</label>
              <input id="dq-cau-doi-phai" value={cauDoiPhai} onChange={(e) => { setSettingsDirty(true); setCauDoiPhai(e.target.value); }} className="w-full px-3 py-2 border border-stone-300 rounded-lg text-base sm:text-sm" /></div>
              {reminderMsg && <div className="font-semibold text-stone-800">{reminderMsg}</div>}
              <button
                type="submit"
                className="w-full py-2.5 rounded-xl bg-amber-700 hover:bg-amber-800 text-white font-bold cursor-pointer"
              >
                Lưu cài đặt
              </button>
            </form>
          )}
        </div>
      </div>
    </div>
  );
};
