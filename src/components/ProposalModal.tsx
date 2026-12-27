import React, { useEffect, useId, useMemo, useRef, useState } from 'react';
import { useDialog } from '../hooks/useDialog';
import { AlertCircle, CheckCircle2, Send, X } from 'lucide-react';
import {
  CSV_COLUMNS,
  CsvColumnKey,
  FIELD_LABELS,
  FieldDelta,
  Member,
  PendingRequest,
} from '../types/genealogy';
import { isCreateRequest } from '../utils/confirmation';
import { gioAmHint } from '../utils/lunar';
import { chuanLoaiCon } from '../utils/loaiCon';
import { LoaiConFields } from './LoaiConFields';
import { chuanLoaiVo, LOAI_VO_INFO, LOAI_VO_LIST } from '../utils/nhieuVo';

type ProposalMode = 'edit' | 'add_child' | 'add_spouse';

interface ProposalPayload {
  targetId: string;
  baseVersion: number;
  type: string;
  note: string;
  by: string;
  changes: Record<string, FieldDelta>;
}

interface ProposalModalProps {
  open: boolean;
  targetMember: Member | null;
  initialMode?: ProposalMode;
  allMembers: Member[];
  pendingRequests: PendingRequest[];
  generateNextMemberId: (doi: number, vaiTro: Member['vai_tro'], husbandId?: string) => string;
  onSubmitProposal: (params: ProposalPayload) => Promise<unknown>;
  onClose: () => void;
  /** Gửi từ trang xác nhận theo chi: đề xuất loại 'xac_nhan'. */
  requestTypeOverride?: string;
  /** Trang xác nhận: không hiện số điện thoại / địa chỉ trong form. */
  hidePrivateFields?: boolean;
  /** Chỉ sửa thông tin người đang chọn (ẩn nút thêm con / thêm vợ). */
  editOnly?: boolean;
  /** Điền sẵn tên người gửi (tên tự khai ở trang xác nhận). */
  initialSenderName?: string;
  /** Ghi chú điền sẵn (vd quan hệ tự khai ở trang xác nhận). */
  initialNote?: string;
  /** Tên người gửi theo tài khoản đăng nhập (không sửa được). */
  lockedSenderName?: string;
  /**
   * Người đang đăng nhập không được xem SĐT / địa chỉ của người này: hai ô
   * đó để trống, gõ vào là đề xuất giá trị mới, bỏ trống là giữ nguyên.
   */
  contactHidden?: boolean;
  /** Đang dùng tài khoản dùng chung (đổi lời hướng dẫn cho phù hợp). */
  sharedAccount?: boolean;
  /** Admin / trưởng chi trong chi: lưu thẳng thay vì gửi vào hàng chờ. */
  onApplyDirect?: (params: ProposalPayload) => Promise<unknown>;
}

const EDITABLE_PROFILE_FIELDS: CsvColumnKey[] = [
  'ho_ten',
  'ten_khac',
  'trang_thai',
  'nam_sinh',
  'ngay_mat',
  'ngay_gio_am',
  'thong_tin_chong',
  'nghe_nghiep',
  'noi_cong_tac',
  'hoc_vi',
  'hoc_ham',
  'giai_thuong',
  'so_dien_thoai',
  'dia_chi',
  'ghi_chu',
];

const PLACEHOLDERS: Partial<Record<CsvColumnKey, string>> = {
  ho_ten: 'Ví dụ: Nguyễn Văn An',
  ten_khac: 'Ví dụ: húy Tý; tự Bình; thường gọi Cả Tư',
  nam_sinh: 'Ví dụ: 1958 hoặc 12/03/1958',
  ngay_mat: 'Ví dụ: 2015 hoặc 20/10/2015',
  ngay_gio_am: 'Ví dụ: 15/7',
  so_dien_thoai: 'Ví dụ: 0912 345 678',
};

const SENDER_NAME_KEY = 'gia_pha_sender_name';

/** Ô nhập: chữ 16px trên điện thoại để iPhone không tự phóng to màn hình. */
const INPUT_BASE = 'w-full px-3 py-2 border rounded-lg bg-white text-base sm:text-sm';

function blankPerson(overrides: Record<string, string | number>): Record<string, string | number> {
  return {
    ho_ten: '',
    ten_khac: '',
    id_bo: '',
    id_chong: '',
    trang_thai: 'con_song',
    nam_sinh: '',
    ngay_mat: '',
    ngay_gio_am: '',
    thong_tin_chong: '',
    nghe_nghiep: '',
    noi_cong_tac: '',
    hoc_vi: '',
    hoc_ham: '',
    giai_thuong: '',
    so_dien_thoai: '',
    dia_chi: '',
    ghi_chu: '',
    ...overrides,
  };
}

export const ProposalModal: React.FC<ProposalModalProps> = ({
  open,
  targetMember,
  initialMode = 'edit',
  allMembers,
  pendingRequests,
  generateNextMemberId,
  onSubmitProposal,
  onClose,
  requestTypeOverride,
  hidePrivateFields = false,
  editOnly = false,
  initialSenderName,
  initialNote,
  lockedSenderName,
  contactHidden = false,
  sharedAccount = false,
  onApplyDirect,
}) => {
  const titleId = useId();
  const dialogProps = useDialog(open && Boolean(targetMember), { onClose, closeOnEsc: false, labelledBy: titleId });
  const [mode, setMode] = useState<ProposalMode>(initialMode);
  const [senderName, setSenderName] = useState(() => {
    try {
      return localStorage.getItem(SENDER_NAME_KEY) || '';
    } catch {
      return '';
    }
  });
  const [note, setNote] = useState('');
  // Nút nào đã bấm: gửi vào hàng chờ hay lưu ngay (Admin / trưởng chi).
  const submitAsRef = useRef<'queue' | 'direct'>('queue');
  const [draft, setDraft] = useState<Record<string, string | number>>({});
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  // Danh sách người và hàm cấp mã đổi liên tục (có người khác vừa cập nhật):
  // đọc qua ref để KHÔNG dựng lại form, tránh xóa mất nội dung đang gõ.
  const membersRef = useRef(allMembers);
  membersRef.current = allMembers;
  const nextIdRef = useRef(generateNextMemberId);
  nextIdRef.current = generateNextMemberId;

  const buildDraft = (target: Member, nextMode: ProposalMode): Record<string, string | number> => {
    const all = membersRef.current;
    if (nextMode === 'add_child') {
      const kids = all.filter((m) => m.vai_tro !== 'vo_dau' && m.id_bo === target.id);
      const doi = target.doi + 1;
      return blankPerson({
        id: nextIdRef.current(doi, 'xuat_dinh'),
        vai_tro: 'xuat_dinh',
        gioi_tinh: 'Nam',
        doi,
        id_bo: target.id,
        thu_tu: kids.length > 0 ? Math.max(...kids.map((k) => k.thu_tu)) + 1 : 1,
      });
    }
    if (nextMode === 'add_spouse') {
      const wives = all.filter((m) => m.vai_tro === 'vo_dau' && m.id_chong === target.id);
      return blankPerson({
        id: nextIdRef.current(target.doi, 'vo_dau', target.id),
        vai_tro: 'vo_dau',
        gioi_tinh: 'Nu',
        doi: target.doi,
        id_chong: target.id,
        thu_tu: wives.length > 0 ? Math.max(...wives.map((w) => w.thu_tu)) + 1 : 1,
        ghi_chu: `Vợ của ${target.ho_ten}`,
      });
    }
    const init: Record<string, string | number> = {};
    for (const col of CSV_COLUMNS) {
      // "Chưa xác minh" và mẹ (id_me) không nằm trong đề xuất sửa thông tin.
      if (col === 'chua_xac_minh' || col === 'id_me') continue;
      init[col] = target[col] as string | number;
    }
    return init;
  };

  // Chỉ dựng form khi MỞ bảng hoặc đổi sang người / việc khác.
  const targetId = targetMember?.id ?? '';
  useEffect(() => {
    if (!open || !targetMember) return;
    const startMode = editOnly ? 'edit' : initialMode;
    setMode(startMode);
    setErrorMsg('');
    setSubmitting(false);
    setNote(initialNote?.trim() ?? '');
    if (lockedSenderName?.trim()) setSenderName(lockedSenderName.trim());
    else if (initialSenderName?.trim()) setSenderName(initialSenderName.trim());
    setDraft(buildDraft(targetMember, startMode));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, targetId, initialMode, editOnly]);

  const existingPendingForTarget = useMemo(() => {
    if (!targetMember) return [];
    return pendingRequests.filter(
      (r) => r.status === 'PENDING' && r.target_id === targetMember.id && !isCreateRequest(r),
    );
  }, [pendingRequests, targetMember]);

  const editableFields = useMemo(
    () =>
      hidePrivateFields
        ? EDITABLE_PROFILE_FIELDS.filter((c) => c !== 'so_dien_thoai' && c !== 'dia_chi')
        : EDITABLE_PROFILE_FIELDS,
    [hidePrivateFields],
  );
  const isNewPerson = mode === 'add_child' || mode === 'add_spouse';
  // Loại con (con nuôi, thừa tự, con riêng): khi thêm con, hoặc sửa người
  // đang treo dưới một bố trên cây (không phải vợ / con dâu).
  const canEditLoaiCon =
    mode === 'add_child' ||
    (mode === 'edit' && Boolean(targetMember?.id_bo) && targetMember?.vai_tro !== 'vo_dau');
  // Vợ kế / vợ lẽ: khi thêm vợ, hoặc sửa một bà vợ / con dâu.
  const canEditLoaiVo = mode === 'add_spouse' || (mode === 'edit' && targetMember?.vai_tro === 'vo_dau');
  const isContactField = (col: CsvColumnKey) => col === 'so_dien_thoai' || col === 'dia_chi';

  // Những ô thay đổi so với hiện tại (thêm người: mọi ô đã điền).
  const computedChanges = useMemo(() => {
    if (!targetMember) return {};
    const changes: Record<string, FieldDelta> = {};
    if (isNewPerson) {
      changes._action = { old: '', new: 'CREATE_MEMBER' };
      for (const col of CSV_COLUMNS) {
        if (col === 'chua_xac_minh' || col === 'id_me') continue;
        if (hidePrivateFields && isContactField(col)) continue;
        const val = draft[col];
        if (val !== undefined && String(val).trim() !== '') {
          changes[col] = {
            old: '',
            new: col === 'doi' || col === 'thu_tu' ? Number(val) || 1 : String(val).trim(),
          };
        }
      }
      return changes;
    }
    const cols: CsvColumnKey[] = [
      ...editableFields,
      ...(canEditLoaiCon ? (['loai_con', 'id_bo_de'] as const) : []),
      ...(canEditLoaiVo ? (['loai_vo'] as const) : []),
    ];
    for (const col of cols) {
      const oldVal = String(targetMember[col] ?? '').trim();
      const newVal = String(draft[col] ?? '').trim();
      if (oldVal !== newVal) changes[col] = { old: oldVal, new: newVal };
    }
    return changes;
  }, [canEditLoaiCon, canEditLoaiVo, draft, editableFields, hidePrivateFields, isNewPerson, targetMember]);

  if (!open || !targetMember) return null;

  const switchMode = (nextMode: ProposalMode) => {
    if (nextMode === mode) return;
    setMode(nextMode);
    setErrorMsg('');
    setDraft(buildDraft(targetMember, nextMode));
  };

  const gioHint = gioAmHint(draft.ngay_gio_am);
  const changedCount = Object.keys(computedChanges).filter((k) => k !== '_action').length;
  const newPersonLabel = mode === 'add_spouse' ? 'vợ' : 'con';

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    setErrorMsg('');
    const direct = submitAsRef.current === 'direct' && Boolean(onApplyDirect);

    if (!senderName.trim()) {
      setErrorMsg('Vui lòng nhập họ tên của bạn (người gửi).');
      return;
    }
    if (isNewPerson && !String(draft.ho_ten ?? '').trim()) {
      setErrorMsg(`Vui lòng nhập họ và tên của người ${newPersonLabel} cần thêm.`);
      return;
    }
    if (changedCount === 0) {
      setErrorMsg('Bạn chưa thay đổi thông tin nào so với hiện tại.');
      return;
    }
    if (gioHint && String(draft.ngay_gio_am ?? '').trim() !== String(targetMember.ngay_gio_am ?? '').trim()) {
      setErrorMsg(gioHint);
      return;
    }
    if (!note.trim()) {
      setErrorMsg(
        direct
          ? 'Vui lòng ghi nguồn thông tin vào ô Ghi chú (ví dụ: theo lời kể của ai, theo giấy tờ nào).'
          : 'Vui lòng ghi lý do hoặc nguồn thông tin vào ô Ghi chú để người duyệt dễ kiểm tra.',
      );
      return;
    }

    setSubmitting(true);
    try {
      if (!lockedSenderName) {
        try {
          localStorage.setItem(SENDER_NAME_KEY, senderName.trim());
        } catch {
          // Trình duyệt chặn lưu: bỏ qua, lần sau gõ lại tên.
        }
      }
      const payload: ProposalPayload = {
        targetId: isNewPerson ? String(draft.id) : targetMember.id,
        baseVersion: mode === 'edit' ? targetMember.version : 0,
        type: requestTypeOverride ?? (isNewPerson ? 'THEM_NGUOI' : 'CAP_NHAT_MOI'),
        note: note.trim(),
        by: senderName.trim(),
        changes: computedChanges,
      };
      if (direct && onApplyDirect) await onApplyDirect(payload);
      else await onSubmitProposal(payload);
      onClose();
    } catch (err) {
      setErrorMsg(
        err instanceof Error && err.message
          ? err.message
          : 'Chưa gửi được. Hãy kiểm tra mạng rồi bấm gửi lại.',
      );
    } finally {
      setSubmitting(false);
    }
  };

  const title = onApplyDirect
    ? mode === 'edit'
      ? 'Sửa thông tin'
      : mode === 'add_child'
        ? 'Thêm con'
        : 'Thêm vợ'
    : mode === 'edit'
      ? 'Đề xuất sửa thông tin'
      : mode === 'add_child'
        ? 'Đề xuất thêm con'
        : 'Đề xuất thêm vợ';
  const tabClass = (active: boolean) =>
    `flex-1 py-2 px-2.5 rounded-lg font-bold transition cursor-pointer ${
      active ? 'bg-white text-red-900 shadow-sm' : 'text-stone-600 hover:text-stone-900'
    }`;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-2 sm:p-5 backdrop-blur-[1px]">
      <div
        {...dialogProps}
        className="bg-[#fdfaf3] w-full max-w-2xl max-h-[94dvh] rounded-2xl shadow-2xl border border-amber-900/20 flex flex-col overflow-hidden outline-none"
      >
        <div className="px-4 sm:px-5 py-3.5 bg-gradient-to-r from-red-900 to-red-800 text-white flex items-center justify-between gap-3">
          <div className="min-w-0">
            <h2 id={titleId} className="text-base sm:text-lg font-bold">{title}</h2>
            <p className="text-xs sm:text-sm text-red-100/90 cat-ngang">
              {mode === 'edit' ? 'Người được sửa' : mode === 'add_child' ? 'Bố' : 'Chồng'}:{' '}
              <strong>{targetMember.ho_ten}</strong> (đời {targetMember.doi})
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng"
            className="shrink-0 p-2 rounded-full bg-white/15 hover:bg-white/25 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto p-3.5 sm:p-5 space-y-4 text-sm">
          {sharedAccount && !onApplyDirect && (
            <p className="p-3 rounded-xl bg-sky-50 border border-sky-200 text-sky-950 leading-relaxed">
              Bạn điền thông tin cần bổ sung hoặc sửa rồi bấm <strong>Gửi đề xuất</strong>. Trưởng họ sẽ
              xem và cập nhật vào gia phả. Thông tin chưa hiện ngay trên cây.
            </p>
          )}

          {mode === 'edit' && existingPendingForTarget.length > 0 && (
            <div className="p-3 rounded-xl bg-amber-100 border border-amber-400 text-amber-950 flex items-start gap-2.5">
              <AlertCircle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
              <div className="leading-relaxed">
                <strong>{targetMember.ho_ten}</strong> đang có{' '}
                <strong>{existingPendingForTarget.length} đề xuất chờ duyệt</strong> (người gửi:{' '}
                {existingPendingForTarget.map((r) => r.by).join(', ')}). Đề xuất của bạn vẫn được nhận
                và sẽ được xem theo thứ tự gửi.
              </div>
            </div>
          )}

          {!editOnly && targetMember.vai_tro === 'xuat_dinh' && (
            <div className="flex flex-wrap gap-1.5 p-1 bg-stone-200/70 rounded-xl">
              <button type="button" onClick={() => switchMode('edit')} className={tabClass(mode === 'edit')}>
                Sửa thông tin
              </button>
              <button
                type="button"
                onClick={() => switchMode('add_child')}
                className={tabClass(mode === 'add_child')}
              >
                Thêm con
              </button>
              <button
                type="button"
                onClick={() => switchMode('add_spouse')}
                className={tabClass(mode === 'add_spouse')}
              >
                Thêm vợ
              </button>
            </div>
          )}

          <div className="bg-white rounded-xl border border-stone-200 p-3.5 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <span className="font-bold text-red-900">
                {mode === 'edit'
                  ? '1. Thông tin cần sửa'
                  : mode === 'add_child'
                    ? `1. Thông tin người con (đời ${targetMember.doi + 1})`
                    : '1. Thông tin người vợ'}
              </span>
              {mode === 'edit' && changedCount > 0 && (
                <span className="text-xs font-semibold text-emerald-800 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded-full whitespace-nowrap">
                  Đã sửa {changedCount} ô
                </span>
              )}
            </div>
            {mode === 'edit' && (
              <p className="text-xs text-stone-500">Chỉ sửa những ô cần đổi. Các ô còn lại giữ nguyên.</p>
            )}

            {mode === 'add_child' && (
              <div className="grid grid-cols-2 gap-2.5 bg-red-50/50 p-2.5 rounded-lg border border-red-200">
                <div>
                  <label className="block font-semibold text-stone-700 mb-1" htmlFor="px-vai-tro">
                    Con trai hay con gái
                  </label>
                  <select
                    id="px-vai-tro"
                    value={String(draft.vai_tro)}
                    onChange={(e) => {
                      const vt = e.target.value as Member['vai_tro'];
                      setDraft((prev) => ({
                        ...prev,
                        vai_tro: vt,
                        gioi_tinh: vt === 'xuat_dinh' ? 'Nam' : 'Nu',
                        thong_tin_chong: vt === 'con_gai' ? (prev.thong_tin_chong ?? '') : '',
                      }));
                    }}
                    className={`${INPUT_BASE} border-stone-300 font-semibold`}
                  >
                    <option value="xuat_dinh">Con trai</option>
                    <option value="con_gai">Con gái</option>
                  </select>
                </div>
                <div>
                  <label className="block font-semibold text-stone-700 mb-1" htmlFor="px-thu-tu">
                    Là con thứ mấy
                  </label>
                  <input
                    id="px-thu-tu"
                    type="number"
                    inputMode="numeric"
                    min={1}
                    max={30}
                    value={Number(draft.thu_tu) || 1}
                    onChange={(e) =>
                      setDraft((prev) => ({ ...prev, thu_tu: Math.max(1, Number(e.target.value) || 1) }))
                    }
                    className={`${INPUT_BASE} border-stone-300`}
                  />
                </div>
              </div>
            )}

            {canEditLoaiCon && (
              <LoaiConFields
                loaiCon={chuanLoaiCon(draft.loai_con)}
                idBoDe={String(draft.id_bo_de ?? '')}
                onChange={(next) => setDraft((prev) => ({ ...prev, ...next }))}
                members={allMembers}
                selfId={mode === 'edit' ? targetMember.id : String(draft.id ?? '')}
                fatherId={mode === 'edit' ? targetMember.id_bo : targetMember.id}
                changed={
                  mode === 'edit' &&
                  (chuanLoaiCon(targetMember.loai_con) !== chuanLoaiCon(draft.loai_con) ||
                    String(targetMember.id_bo_de ?? '') !== String(draft.id_bo_de ?? ''))
                }
                inputCls={`${INPUT_BASE} border-stone-300`}
              />
            )}

            {mode === 'add_spouse' && (
              <div className="grid grid-cols-2 gap-2.5 bg-stone-100 p-2.5 rounded-lg border border-stone-300">
                <div>
                  <label className="block font-semibold text-stone-700 mb-1" htmlFor="px-thu-tu-vo">
                    Là vợ thứ mấy
                  </label>
                  <input
                    id="px-thu-tu-vo"
                    type="number"
                    inputMode="numeric"
                    min={1}
                    max={10}
                    value={Number(draft.thu_tu) || 1}
                    onChange={(e) =>
                      setDraft((prev) => ({ ...prev, thu_tu: Math.max(1, Number(e.target.value) || 1) }))
                    }
                    className={`${INPUT_BASE} border-stone-300`}
                  />
                </div>
              </div>
            )}

            {canEditLoaiVo && (() => {
              const lv = chuanLoaiVo(draft.loai_vo);
              const doi = mode === 'edit' && chuanLoaiVo(targetMember.loai_vo) !== lv;
              return (
                <div className="rounded-lg border border-stone-200 bg-stone-50/60 p-2.5">
                  <label className="block font-semibold text-stone-700 mb-1" htmlFor="px-loai-vo">
                    Vợ cả, vợ kế hay vợ lẽ
                    {doi && (
                      <span className="ml-1.5 text-[11px] text-amber-800 bg-amber-100 px-1.5 py-0.5 rounded font-bold">
                        Đã sửa
                      </span>
                    )}
                  </label>
                  <select
                    id="px-loai-vo"
                    value={lv}
                    onChange={(e) => setDraft((prev) => ({ ...prev, loai_vo: chuanLoaiVo(e.target.value) }))}
                    className={`${INPUT_BASE} font-semibold ${doi ? 'border-amber-500 bg-amber-50/40' : 'border-stone-300'}`}
                  >
                    {LOAI_VO_LIST.map((l) => (
                      <option key={l} value={l}>
                        {LOAI_VO_INFO[l].label}
                      </option>
                    ))}
                  </select>
                  {lv && <p className="mt-1 text-xs text-stone-600">{LOAI_VO_INFO[lv].moTa}</p>}
                </div>
              );
            })()}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {editableFields.map((col) => {
                if (col === 'thong_tin_chong' && draft.vai_tro !== 'con_gai') return null;
                const isChanged =
                  mode === 'edit' &&
                  String(targetMember[col] ?? '').trim() !== String(draft[col] ?? '').trim();
                const border = isChanged ? 'border-amber-500 bg-amber-50/40' : 'border-stone-300';
                const hiddenContact = mode === 'edit' && contactHidden && isContactField(col);
                const fieldId = `px-${col}`;
                return (
                  <div key={col} className={col === 'ghi_chu' || col === 'dia_chi' ? 'sm:col-span-2' : ''}>
                    <label className="block font-semibold text-stone-700 mb-1" htmlFor={fieldId}>
                      {FIELD_LABELS[col]}
                      {col === 'ho_ten' && isNewPerson && <span className="text-red-600"> *</span>}
                      {isChanged && (
                        <span className="ml-1.5 text-[11px] text-amber-800 bg-amber-100 px-1.5 py-0.5 rounded font-bold">
                          Đã sửa
                        </span>
                      )}
                    </label>
                    {col === 'trang_thai' ? (
                      <select
                        id={fieldId}
                        value={String(draft.trang_thai ?? 'con_song')}
                        onChange={(e) => setDraft((prev) => ({ ...prev, trang_thai: e.target.value }))}
                        className={`${INPUT_BASE} font-semibold ${border}`}
                      >
                        <option value="con_song">Còn sống</option>
                        <option value="da_mat">Đã mất</option>
                      </select>
                    ) : col === 'ghi_chu' ? (
                      <textarea
                        id={fieldId}
                        rows={2}
                        maxLength={2000}
                        value={String(draft[col] ?? '')}
                        onChange={(e) => setDraft((prev) => ({ ...prev, [col]: e.target.value }))}
                        className={`${INPUT_BASE} ${border}`}
                      />
                    ) : (
                      <input
                        id={fieldId}
                        type={col === 'so_dien_thoai' ? 'tel' : 'text'}
                        inputMode={col === 'so_dien_thoai' ? 'tel' : undefined}
                        maxLength={col === 'dia_chi' ? 300 : 200}
                        value={String(draft[col] ?? '')}
                        onChange={(e) => setDraft((prev) => ({ ...prev, [col]: e.target.value }))}
                        placeholder={
                          hiddenContact ? 'Để trống là giữ nguyên' : (PLACEHOLDERS[col] ?? '')
                        }
                        className={`${INPUT_BASE} ${border}`}
                      />
                    )}
                    {col === 'ngay_gio_am' && gioHint && (
                      <p className="mt-1 text-xs text-amber-800 font-semibold">{gioHint}</p>
                    )}
                    {hiddenContact && (
                      <p className="mt-1 text-xs text-stone-500">
                        Thông tin này được giữ kín nên không hiện ở đây. Muốn bổ sung hoặc sửa thì gõ
                        vào ô.
                      </p>
                    )}
                  </div>
                );
              })}
            </div>
          </div>

          <div className="bg-white rounded-xl border border-amber-300 p-3.5 space-y-3">
            <div className="font-bold text-red-900">2. Người gửi và nguồn thông tin</div>
            <div>
              <label className="block font-semibold text-stone-700 mb-1" htmlFor="px-nguoi-gui">
                Họ tên của bạn <span className="text-red-600">*</span>
              </label>
              <input
                id="px-nguoi-gui"
                type="text"
                autoComplete="name"
                maxLength={120}
                value={senderName}
                readOnly={Boolean(lockedSenderName)}
                title={lockedSenderName ? 'Theo tài khoản đang đăng nhập' : undefined}
                onChange={(e) => setSenderName(e.target.value)}
                placeholder="Ví dụ: Nguyễn Văn An, con ông Bình (chi 2)"
                className={`${INPUT_BASE} border-stone-300 ${
                  lockedSenderName ? '!bg-stone-100 text-stone-700' : ''
                }`}
              />
              {!lockedSenderName && (
                <p className="mt-1 text-xs text-stone-500">
                  Ghi thêm bạn là con, cháu của ai để người duyệt dễ nhận ra và hỏi lại khi cần.
                </p>
              )}
            </div>
            <div>
              <label className="block font-semibold text-stone-700 mb-1" htmlFor="px-ghi-chu-gui">
                Ghi chú: lý do hoặc nguồn thông tin <span className="text-red-600">*</span>
              </label>
              <textarea
                id="px-ghi-chu-gui"
                rows={2}
                maxLength={1800}
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="Ví dụ: Bổ sung ngày giỗ theo bia mộ; thêm cháu mới sinh năm 2026"
                className={`${INPUT_BASE} border-stone-300`}
              />
            </div>
          </div>

          {errorMsg && (
            <div
              role="alert"
              className="p-3 rounded-xl bg-red-50 border border-red-300 text-red-800 font-semibold"
            >
              {errorMsg}
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-stone-200">
            <span className="text-xs text-stone-500 flex items-start gap-1 max-w-sm">
              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0 mt-0.5" />
              {onApplyDirect
                ? 'Bạn quản lý người này: "Lưu ngay" ghi thẳng vào gia phả và có ghi lại trong lịch sử thay đổi.'
                : sharedAccount
                  ? 'Đề xuất được gửi tới trưởng họ. Khi được duyệt, thông tin mới hiện trên gia phả.'
                  : 'Đề xuất vào hàng chờ. Trưởng chi hoặc Admin duyệt rồi thông tin mới hiện trên gia phả.'}
            </span>
            <div className="flex items-center gap-2 ml-auto">
              <button
                type="button"
                onClick={onClose}
                className="px-3.5 py-2.5 rounded-xl border border-stone-300 font-semibold text-stone-700 hover:bg-stone-100 cursor-pointer"
              >
                Hủy
              </button>
              <button
                type="submit"
                disabled={submitting}
                onClick={() => {
                  submitAsRef.current = 'queue';
                }}
                className={`px-4 py-2.5 rounded-xl disabled:opacity-50 font-bold inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer ${
                  onApplyDirect
                    ? 'border border-stone-300 text-stone-700 hover:bg-stone-100'
                    : 'bg-red-800 hover:bg-red-900 text-white'
                }`}
              >
                <Send className="w-4 h-4" />
                {submitting && submitAsRef.current === 'queue'
                  ? 'Đang gửi…'
                  : onApplyDirect
                    ? 'Gửi vào hàng chờ'
                    : 'Gửi đề xuất'}
              </button>
              {onApplyDirect && (
                <button
                  type="submit"
                  disabled={submitting}
                  onClick={() => {
                    submitAsRef.current = 'direct';
                  }}
                  className="px-4 py-2.5 rounded-xl bg-red-800 hover:bg-red-900 disabled:opacity-50 text-white font-bold inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
                >
                  <CheckCircle2 className="w-4 h-4" />
                  {submitting && submitAsRef.current === 'direct' ? 'Đang lưu…' : 'Lưu ngay'}
                </button>
              )}
            </div>
          </div>
        </form>
      </div>
    </div>
  );
};
