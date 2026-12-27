import React, { useCallback, useEffect, useId, useState } from 'react';
import { useDialog } from '../hooks/useDialog';
import { History, RotateCcw, X } from 'lucide-react';
import {
  CHANGE_SOURCE_LABELS,
  ChangeSource,
  CsvColumnKey,
  FIELD_LABELS,
  Member,
  MemberChange,
  UserRole,
} from '../types/genealogy';
import {
  CHANGE_LOG_NOT_ACTIVATED_MSG,
  changeSourceLabel,
  formatChangeValue,
} from '../utils/changeLog';
import type { MemberChangesResult } from '../hooks/useGenealogyStore';
import { isSupabaseConfigured } from '../lib/supabase';

// Bản chạy thử (chưa nối máy chủ) không có nơi lưu lịch sử: nói đúng như vậy,
// đừng bảo người xem đi chạy lại tệp SQL.
const UNAVAILABLE_MSG = isSupabaseConfigured
  ? CHANGE_LOG_NOT_ACTIVATED_MSG
  : 'Bản chạy thử không lưu lịch sử thay đổi. Khi dùng bản thật, mọi lần sửa đều được ghi lại ở đây.';

export function formatChangeTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString('vi-VN', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

/** Ô ghi nhật ký nhưng không phải cột của bảng members (ghi qua hàm riêng). */
const EXTRA_FIELD_LABELS: Record<string, string> = {
  avatar_url: 'Ảnh đại diện',
  mo_noi_an_tang: 'Mộ phần: nơi an táng',
  mo_anh: 'Mộ phần: ảnh',
  mo_vi_tri: 'Mộ phần: vị trí',
  mo_ghi_chu: 'Mộ phần: ghi chú',
};

function fieldLabel(field: string): string {
  if (field === '*') return 'Thêm / xóa người';
  return FIELD_LABELS[field as CsvColumnKey] ?? EXTRA_FIELD_LABELS[field] ?? field;
}

/**
 * Nút khôi phục ghi lại giá trị cũ vào bảng members, nên chỉ hiện với ô là
 * cột của members. Ô ảnh đại diện, mộ phần sửa lại ở mục riêng trong hồ sơ.
 */
function isRestorableField(field: string): boolean {
  return field !== '*' && field !== 'id' && Object.prototype.hasOwnProperty.call(FIELD_LABELS, field);
}

const ChangeRow: React.FC<{
  change: MemberChange;
  memberName?: string;
  canRestore?: boolean;
  restoring?: boolean;
  onRestore?: (change: MemberChange) => void;
}> = ({ change, memberName, canRestore, restoring, onRestore }) => (
  <div className="rounded-lg border border-stone-200 bg-white px-3 py-2 text-xs space-y-1">
    <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
      <span className="font-bold text-stone-900">{fieldLabel(change.field)}</span>
      {memberName && <span className="font-semibold text-red-800">{memberName}</span>}
      <span className="text-stone-500">{formatChangeTime(change.created_at)}</span>
      <span className="px-1.5 py-0.5 rounded bg-amber-100 text-amber-900 font-semibold">
        {changeSourceLabel(change.source)}
      </span>
    </div>
    <div className="break-words">
      <span className="text-stone-500 line-through decoration-stone-400">
        {formatChangeValue(change.field, change.old_value)}
      </span>
      <span className="mx-1.5 text-stone-400">→</span>
      <span className="font-semibold text-stone-900">
        {formatChangeValue(change.field, change.new_value)}
      </span>
    </div>
    <div className="text-stone-600">
      Người sửa: <strong>{change.changed_by || '(chưa ghi tên)'}</strong>
      {change.confirmed_by && (
        <>
          {' '}• Người xác nhận / nguồn: <strong>{change.confirmed_by}</strong>
        </>
      )}
      
    </div>
    {canRestore && isRestorableField(change.field) && onRestore && (
      <button
        type="button"
        disabled={restoring}
        onClick={() => onRestore(change)}
        className="px-2 py-1 rounded-lg border border-amber-400 bg-amber-50 hover:bg-amber-100 disabled:opacity-50 text-amber-950 font-bold inline-flex items-center gap-1 cursor-pointer"
      >
        <RotateCcw className="w-3 h-3" />
        {restoring ? 'Đang khôi phục…' : 'Khôi phục giá trị này'}
      </button>
    )}
  </div>
);

interface SectionProps {
  member: Member;
  role: UserRole;
  fetchMemberChanges: (memberId: string) => Promise<MemberChangesResult>;
  /** Admin khôi phục old_value của một dòng (ghi mới, không xóa dòng cũ). */
  onRestoreChange?: (member: Member, change: MemberChange) => Promise<void>;
}

/** Mục "Lịch sử thay đổi" trong thẻ chi tiết một người. */
export const MemberHistorySection: React.FC<SectionProps> = ({
  member,
  role,
  fetchMemberChanges,
  onRestoreChange,
}) => {
  const [state, setState] = useState<'loading' | 'ready' | 'unavailable'>('loading');
  const [rows, setRows] = useState<MemberChange[]>([]);
  const [restoringId, setRestoringId] = useState<string | null>(null);
  const [reloadNonce, setReloadNonce] = useState(0);

  useEffect(() => {
    let cancelled = false;
    setState('loading');
    fetchMemberChanges(member.id)
      .then((res) => {
        if (cancelled) return;
        setRows(res.rows);
        setState(res.available ? 'ready' : 'unavailable');
      })
      .catch(() => {
        if (!cancelled) setState('unavailable');
      });
    return () => {
      cancelled = true;
    };
  }, [fetchMemberChanges, member.id, reloadNonce]);

  const handleRestore = useCallback(
    async (change: MemberChange) => {
      if (!onRestoreChange || restoringId) return;
      setRestoringId(change.id);
      try {
        await onRestoreChange(member, change);
        setReloadNonce((n) => n + 1);
      } catch {
        // Store đã hiện toast lỗi.
      } finally {
        setRestoringId(null);
      }
    },
    [member, onRestoreChange, restoringId],
  );

  return (
    <section>
      <h3 className="flex items-center gap-1.5 font-bold text-stone-900 mb-2">
        <History className="w-4 h-4" /> Lịch sử thay đổi
      </h3>
      {state === 'loading' && <p className="text-xs text-stone-500">Đang tải lịch sử…</p>}
      {state === 'unavailable' && (
        <p className="text-xs rounded-xl border border-amber-300 bg-amber-50 px-3 py-2 text-amber-950 font-semibold">
          {UNAVAILABLE_MSG}
        </p>
      )}
      {state === 'ready' && rows.length === 0 && (
        <p className="text-xs text-stone-500">
          Chưa có thay đổi nào được ghi cho người này.
        </p>
      )}
      {state === 'ready' && rows.length > 0 && (
        <div className="space-y-1.5 max-h-96 overflow-y-auto pr-0.5">
          {rows.map((c) => (
            <ChangeRow
              key={c.id}
              change={c}
              canRestore={role === 'admin' && Boolean(onRestoreChange)}
              restoring={restoringId === c.id}
              onRestore={handleRestore}
            />
          ))}
        </div>
      )}
    </section>
  );
};

interface ModalProps {
  open: boolean;
  members: Member[];
  fetchChangeHistory: (filters: {
    fromDate?: string;
    toDate?: string;
    changedBy?: string;
    source?: string;
    limit?: number;
  }) => Promise<MemberChangesResult>;
  onClose: () => void;
}

/** Modal tổng "Lịch sử thay đổi" (Admin, mở từ header), lọc + tối đa 200 dòng mới nhất. */
export const ChangeHistoryModal: React.FC<ModalProps> = ({
  open,
  members,
  fetchChangeHistory,
  onClose,
}) => {
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [changedBy, setChangedBy] = useState('');
  const [source, setSource] = useState('');
  const [state, setState] = useState<'loading' | 'ready' | 'unavailable'>('loading');
  const [rows, setRows] = useState<MemberChange[]>([]);
  const titleId = useId();
  const dialogProps = useDialog(open, { onClose, closeOnEsc: true, labelledBy: titleId });

  const load = useCallback(async () => {
    setState('loading');
    try {
      const res = await fetchChangeHistory({
        fromDate: fromDate || undefined,
        toDate: toDate || undefined,
        changedBy: changedBy || undefined,
        source: source || undefined,
        limit: 200,
      });
      setRows(res.rows);
      setState(res.available ? 'ready' : 'unavailable');
    } catch {
      setState('unavailable');
    }
  }, [changedBy, fetchChangeHistory, fromDate, source, toDate]);

  useEffect(() => {
    if (open) void load();
    // Chỉ tải khi mở modal; lọc bấm nút "Lọc" mới tải lại.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  if (!open) return null;
  const nameById = new Map(members.map((m) => [m.id, m.ho_ten]));

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-3 sm:p-5 backdrop-blur-[1px]">
      <div {...dialogProps} className="bg-[#fdfaf3] w-full max-w-3xl max-h-[92vh] rounded-2xl shadow-2xl border border-amber-900/20 flex flex-col overflow-hidden outline-none">
        <div className="px-5 py-3.5 bg-gradient-to-r from-stone-900 to-red-900 text-white flex items-center justify-between">
          <div>
            <h2 id={titleId} className="text-base font-bold flex items-center gap-2">
              <History className="w-5 h-5 text-amber-300" /> Lịch sử thay đổi
            </h2>
            <p className="text-xs text-amber-200/90">
              Mọi lần sửa đều được ghi lại, kể cả của Admin. Hiện tối đa 200 dòng mới nhất theo bộ lọc.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-full bg-white/15 hover:bg-white/25 cursor-pointer"
            aria-label="Đóng"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="px-5 py-3 border-b border-stone-200 bg-white flex flex-wrap items-end gap-2 text-xs">
          <div>
            <label className="block font-bold text-stone-700 mb-1">Từ ngày</label>
            <input
              type="date"
              value={fromDate}
              onChange={(e) => setFromDate(e.target.value)}
              className="px-2 py-1.5 border border-stone-300 rounded-lg bg-white"
            />
          </div>
          <div>
            <label className="block font-bold text-stone-700 mb-1">Đến ngày</label>
            <input
              type="date"
              value={toDate}
              onChange={(e) => setToDate(e.target.value)}
              className="px-2 py-1.5 border border-stone-300 rounded-lg bg-white"
            />
          </div>
          <div className="flex-1 min-w-[140px]">
            <label className="block font-bold text-stone-700 mb-1">Người sửa</label>
            <input
              type="text"
              value={changedBy}
              onChange={(e) => setChangedBy(e.target.value)}
              placeholder="Tìm theo tên người sửa"
              className="w-full px-2.5 py-1.5 border border-stone-300 rounded-lg bg-white"
            />
          </div>
          <div>
            <label className="block font-bold text-stone-700 mb-1">Nguồn</label>
            <select
              value={source}
              onChange={(e) => setSource(e.target.value)}
              className="px-2 py-1.5 border border-stone-300 rounded-lg bg-white font-semibold"
            >
              <option value="">Tất cả nguồn</option>
              {(Object.keys(CHANGE_SOURCE_LABELS) as ChangeSource[]).map((s) => (
                <option key={s} value={s}>
                  {CHANGE_SOURCE_LABELS[s]}
                </option>
              ))}
            </select>
          </div>
          <button
            type="button"
            onClick={() => void load()}
            className="px-4 py-1.5 rounded-lg bg-red-800 hover:bg-red-900 text-white font-bold cursor-pointer"
          >
            Lọc
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-5 space-y-1.5">
          {state === 'loading' && <p className="text-xs text-stone-500">Đang tải lịch sử…</p>}
          {state === 'unavailable' && (
            <p className="text-xs rounded-xl border border-amber-300 bg-amber-50 px-3 py-2 text-amber-950 font-semibold">
              {UNAVAILABLE_MSG}
            </p>
          )}
          {state === 'ready' && rows.length === 0 && (
            <p className="text-xs text-stone-500">Không có thay đổi nào khớp bộ lọc.</p>
          )}
          {state === 'ready' &&
            rows.map((c) => (
              <ChangeRow
                key={c.id}
                change={c}
                memberName={`${nameById.get(c.member_id) ?? c.member_id} (${c.member_id})`}
              />
            ))}
        </div>
      </div>
    </div>
  );
};
