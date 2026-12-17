import { useId, useMemo, useState } from 'react';
import { useDialog } from '../hooks/useDialog';
import { Search, ShieldCheck, X } from 'lucide-react';
import type { Member } from '../types/genealogy';
import { confirmerLabel, untickNote } from '../utils/confirmation';
import { matchesQuery } from '../utils/search';

interface Props {
  open: boolean;
  members: Member[];
  onOpenMember: (member: Member) => void;
  onClose: () => void;
}

/**
 * Lệnh 016: danh sách "Xác nhận: X / tổng" cho mọi người đã đăng nhập.
 * Lọc Đã xác nhận / Chưa xác nhận; mỗi dòng: tên, đời, người xác nhận, giờ.
 * "Chưa xác nhận" gồm mọi trạng thái khác da_xac_nhan (kể cả dữ liệu cũ
 * cho_duyet / tranh_chap).
 */
export function ConfirmationListModal({ open, members, onOpenMember, onClose }: Props) {
  const [filter, setFilter] = useState<'da' | 'chua'>('da');
  const [query, setQuery] = useState('');
  const titleId = useId();
  const dialogProps = useDialog(open, { onClose, closeOnEsc: true, labelledBy: titleId });

  const confirmed = useMemo(
    () =>
      members
        .filter((m) => m.xac_nhan === 'da_xac_nhan')
        .sort((a, b) => String(b.xac_nhan_luc ?? '').localeCompare(String(a.xac_nhan_luc ?? '')) || a.doi - b.doi),
    [members],
  );
  const notConfirmed = useMemo(
    () => members.filter((m) => m.xac_nhan !== 'da_xac_nhan').sort((a, b) => a.doi - b.doi || (a.thu_tu ?? 0) - (b.thu_tu ?? 0)),
    [members],
  );
  if (!open) return null;

  const list = (filter === 'da' ? confirmed : notConfirmed).filter((m) =>
    matchesQuery(query, m.ho_ten, m.ten_khac),
  );

  return (
    <div className="fixed inset-0 z-[60] bg-black/50 flex items-end sm:items-center justify-center" onClick={onClose}>
      <div
        {...dialogProps}
        className="bg-white w-full sm:max-w-2xl max-h-[92dvh] rounded-t-2xl sm:rounded-2xl shadow-xl flex flex-col outline-none"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="sticky top-0 z-10 bg-white flex items-center justify-between px-4 py-3 border-b border-stone-200">
          <h2 id={titleId} className="flex items-center gap-2 font-extrabold text-lg text-red-900">
            <ShieldCheck className="w-5 h-5 text-emerald-700" />
            Xác nhận: {confirmed.length} / {members.length}
          </h2>
          <button
            type="button"
            aria-label="Đóng"
            onClick={onClose}
            className="w-12 h-12 shrink-0 flex items-center justify-center rounded-xl bg-stone-100 hover:bg-stone-200 cursor-pointer"
          >
            <X className="w-7 h-7" />
          </button>
        </div>

        <div className="px-4 pt-3 space-y-2">
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => setFilter('da')}
              className={`flex-1 px-3 py-2 rounded-xl text-base font-bold border cursor-pointer ${filter === 'da' ? 'bg-emerald-700 text-white border-emerald-700' : 'bg-white text-emerald-900 border-emerald-300'}`}
            >
              Đã xác nhận ({confirmed.length})
            </button>
            <button
              type="button"
              onClick={() => setFilter('chua')}
              className={`flex-1 px-3 py-2 rounded-xl text-base font-bold border cursor-pointer ${filter === 'chua' ? 'bg-stone-700 text-white border-stone-700' : 'bg-white text-stone-800 border-stone-300'}`}
            >
              Chưa xác nhận ({notConfirmed.length})
            </button>
          </div>
          <div className="relative">
            <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-stone-400" />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Tìm tên…"
              className="w-full pl-9 pr-3 py-2 rounded-xl border border-stone-300 bg-white text-base"
            />
          </div>
        </div>

        <ul className="flex-1 overflow-y-auto px-4 py-3 space-y-1.5">
          {list.map((m) => {
            const who = filter === 'da' ? confirmerLabel(m) : untickNote(m);
            const time = m.xac_nhan_luc ? new Date(m.xac_nhan_luc).toLocaleString('vi-VN') : '';
            return (
              <li key={m.id}>
                <button
                  type="button"
                  onClick={() => onOpenMember(m)}
                  className="w-full text-left rounded-xl border border-stone-200 hover:bg-amber-50 px-3 py-2 flex items-start gap-2.5 cursor-pointer"
                >
                  <span
                    className={`mt-0.5 inline-flex items-center justify-center w-6 h-6 rounded-full text-sm font-extrabold shrink-0 ${filter === 'da' ? 'bg-emerald-600 text-white' : 'bg-stone-200 text-stone-500'}`}
                  >
                    {filter === 'da' ? '✓' : '·'}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block font-bold text-stone-900 text-base">
                      {m.ho_ten} <span className="font-semibold text-stone-500">• Đời {m.doi}</span>
                    </span>
                    {who ? (
                      <span className="block text-sm text-stone-600">
                        {who}
                        {time ? ` — ${time}` : ''}
                      </span>
                    ) : (
                      filter === 'chua' && <span className="block text-sm text-stone-500">Chưa ai xác nhận</span>
                    )}
                  </span>
                </button>
              </li>
            );
          })}
          {list.length === 0 && (
            <li className="text-center py-8 text-base text-stone-500">Không có ai trong mục này.</li>
          )}
        </ul>

      </div>
    </div>
  );
}
