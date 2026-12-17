import { useMemo, useState } from 'react';
import { Download } from 'lucide-react';
import type { Member } from '../types/genealogy';
import { useEditorIdentity } from '../lib/editorIdentity';

export interface FinalExportReason {
  memberId: string;
  hoTen: string;
  reason: string;
}

interface Props {
  members: Member[];
  /** Nhãn nút, vd "Xuất bản cuối (PNG đủ đời)" / "Xuất bản cuối (CSV)". */
  buttonLabel: string;
  editorName: string;
  onEditorNameChange: (name: string) => void;
  /** Thực hiện xuất sau khi cổng mở; reasons = lý do từng người chưa xác nhận. */
  onProceed: (reasons: FinalExportReason[]) => Promise<void>;
}

/**
 * Cổng "Xuất bản cuối" (mục 4): chỉ mở khi mọi người da_xac_nhan, hoặc
 * Admin ghi lý do cho TỪNG người còn lại (lý do ghi vào nhật ký + bảng
 * exports bởi caller). Xuất thường không qua cổng này.
 */
export function FinalExportSection({
  members,
  buttonLabel,
  editorName,
  onEditorNameChange,
  onProceed,
}: Props) {
  const [open, setOpen] = useState(false);
  const { locked: nameLocked } = useEditorIdentity();
  const [reasons, setReasons] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');

  const unconfirmed = useMemo(
    () => members.filter((m) => m.xac_nhan !== 'da_xac_nhan'),
    [members],
  );
  const confirmedCount = members.length - unconfirmed.length;
  const allReasonsFilled = unconfirmed.every((m) => (reasons[m.id] ?? '').trim() !== '');
  const canProceed = editorName.trim() !== '' && allReasonsFilled && !busy;

  const handleProceed = async () => {
    setBusy(true);
    setMsg('');
    try {
      await onProceed(
        unconfirmed.map((m) => ({
          memberId: m.id,
          hoTen: m.ho_ten,
          reason: (reasons[m.id] ?? '').trim(),
        })),
      );
      setMsg('Đã xuất bản cuối.');
    } catch (err: any) {
      setMsg(`Không xuất được bản cuối: ${err?.message || 'lỗi không rõ'}`);
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="rounded-xl border-2 border-emerald-700/40 bg-emerald-50/60 p-4">
      <h3 className="font-bold text-emerald-950">
        Xuất bản cuối — Đã xác nhận {confirmedCount}/{members.length}
      </h3>
      <p className="mt-1 text-xs text-stone-700 leading-relaxed">
        Bản cuối chỉ xuất khi mọi người đã được xác nhận, hoặc Admin ghi lý do cho từng người
        còn lại (lý do được ghi vào lịch sử thay đổi và lịch sử xuất tệp). Các nút xuất thường ở
        phía trên không bị điều kiện này chặn.
      </p>
      {!open ? (
        <button
          type="button"
          onClick={() => setOpen(true)}
          className="mt-3 px-4 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-sm font-bold inline-flex items-center gap-2 cursor-pointer"
        >
          <Download className="w-4 h-4" /> {buttonLabel}
        </button>
      ) : (
        <div className="mt-3 space-y-3">
          <label className="block text-xs">
            <span className="font-bold text-stone-700">Bạn là ai? (Admin xuất bản cuối)</span>
            <input
              value={editorName}
              readOnly={nameLocked}
              onChange={(e) => onEditorNameChange(e.target.value)}
              placeholder="Họ tên Admin (ghi vào nhật ký + lịch sử xuất)"
              className="mt-1 w-full px-3 py-2 rounded-lg border border-stone-300 bg-white text-sm"
            />
          </label>
          {unconfirmed.length === 0 ? (
            <p className="text-sm font-semibold text-emerald-800">
              Toàn họ đã xác nhận đủ {members.length}/{members.length} — cổng bản cuối đã mở.
            </p>
          ) : (
            <div>
              <p className="text-xs font-bold text-stone-800">
                Còn {unconfirmed.length} người chưa "Đã xác nhận" — ghi lý do cho từng người mới
                xuất được:
              </p>
              <div className="mt-2 space-y-1.5 max-h-72 overflow-y-auto pr-1">
                {unconfirmed.map((m) => (
                  <div
                    key={m.id}
                    className="flex flex-col sm:flex-row sm:items-center gap-1.5 rounded-lg border border-stone-200 bg-white px-2.5 py-2"
                  >
                    <span className="text-xs font-semibold text-stone-800 sm:w-52 shrink-0">
                      {m.ho_ten} <span className="text-stone-500">(Đời {m.doi})</span>
                    </span>
                    <input
                      value={reasons[m.id] ?? ''}
                      onChange={(e) =>
                        setReasons((prev) => ({ ...prev, [m.id]: e.target.value }))
                      }
                      placeholder="Lý do chưa xác nhận được (bắt buộc)…"
                      className="flex-1 px-2.5 py-1.5 rounded-lg border border-stone-300 bg-white text-xs"
                    />
                  </div>
                ))}
              </div>
            </div>
          )}
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={!canProceed}
              onClick={() => void handleProceed()}
              className="px-4 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 disabled:opacity-45 text-white text-sm font-bold inline-flex items-center gap-2 cursor-pointer"
            >
              <Download className="w-4 h-4" />
              {busy ? 'Đang xuất…' : buttonLabel}
            </button>
            <button
              type="button"
              onClick={() => setOpen(false)}
              className="px-3 py-2 min-h-9 rounded-xl border border-stone-300 bg-white text-xs font-semibold cursor-pointer"
            >
              Đóng cổng bản cuối
            </button>
            {!canProceed && !busy && (
              <span className="text-xs text-stone-600">
                {editorName.trim() === ''
                  ? 'Cần điền tên Admin.'
                  : 'Cần ghi đủ lý do cho mọi người chưa xác nhận.'}
              </span>
            )}
          </div>
          {msg && <p className="text-xs font-semibold text-stone-800">{msg}</p>}
        </div>
      )}
    </section>
  );
}
