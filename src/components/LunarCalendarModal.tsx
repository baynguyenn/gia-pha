import React, { useMemo, useState } from 'react';
import { Calendar, ChevronDown, ChevronUp, Flame, Search, X } from 'lucide-react';
import { Member } from '../types/genealogy';
import { buildLunarAnniversaryCalendar, LUNAR_MONTH_NAMES } from '../utils/genealogyRules';
import { GIO_REMIND_MOCS, type GioRemindMoc } from '../utils/gioReminder';
import { GioReminderPanel } from './GioReminderPanel';
import { matchesQuery } from '../utils/search';

interface LunarCalendarModalProps {
  open: boolean;
  members: Member[];
  onClose: () => void;
  onSelectMember: (member: Member) => void;
  /** Nhắc giỗ cá nhân (lưu localStorage trên máy). */
  gioSelectedIds?: string[];
  gioRemindMocs?: GioRemindMoc[];
  editorName?: string;
  onToggleGioSelected?: (memberId: string, selected: boolean) => void;
  onClearGioSelected?: () => void;
  onGioRemindMocsChange?: (mocs: GioRemindMoc[]) => void;
  showToast?: (message: string, tone?: 'success' | 'error' | 'info') => void;
}

export const LunarCalendarModal: React.FC<LunarCalendarModalProps> = ({
  open,
  members,
  onClose,
  onSelectMember,
  gioSelectedIds = [],
  gioRemindMocs = [...GIO_REMIND_MOCS],
  editorName,
  onToggleGioSelected,
  onClearGioSelected,
  onGioRemindMocsChange,
  showToast,
}) => {
  const [selectedMonth, setSelectedMonth] = useState<number | 'all'>('all');
  const [query, setQuery] = useState('');
  const [showMissing, setShowMissing] = useState(false);

  const { byMonth, missingLunarDate } = useMemo(
    () => buildLunarAnniversaryCalendar(members),
    [members]
  );

  if (!open) return null;

  const totalWithLunar = Object.values(byMonth).reduce((sum, list) => sum + list.length, 0);
  const qTrim = query.trim();

  const monthsToShow =
    selectedMonth === 'all'
      ? [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]
      : [selectedMonth];

  // Tìm theo tên, tên khác, chữ đã gõ ở ô ngày giỗ (không cần dấu), hoặc theo
  // dạng chuẩn "15/7" / "15/07" (ngày giỗ ghi "rằm tháng 7" vẫn ra khi gõ 15/7).
  const monthBlocks = monthsToShow.map((m) => ({
    month: m,
    items: byMonth[m].filter(
      (it) =>
        !qTrim ||
        matchesQuery(qTrim, it.member.ho_ten, it.member.ten_khac, it.rawText) ||
        `${it.day}/${it.month}`.includes(qTrim) ||
        `${String(it.day).padStart(2, '0')}/${String(it.month).padStart(2, '0')}`.includes(qTrim),
    ),
  }));
  const visibleCount = monthBlocks.reduce((sum, block) => sum + block.items.length, 0);
  const emptyMessage =
    totalWithLunar === 0
      ? 'Chưa có ngày giỗ Âm lịch nào được ghi.'
      : qTrim
        ? 'Không có ngày giỗ nào khớp tìm kiếm.'
        : selectedMonth === 'all'
          ? 'Chưa có ngày giỗ Âm lịch nào được ghi.'
          : `${LUNAR_MONTH_NAMES[selectedMonth]} chưa có ngày giỗ nào.`;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-3 sm:p-6 backdrop-blur-[1px]">
      <div className="bg-[#fdfaf3] w-full max-w-4xl max-h-[90vh] rounded-2xl shadow-2xl border border-amber-900/20 overflow-hidden flex flex-col">
        {/* Header */}
        <div className="px-5 py-4 bg-gradient-to-r from-red-900 via-red-800 to-amber-900 text-white flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <Flame className="w-6 h-6 text-amber-300" />
            <div>
              <h2 className="text-lg font-bold">Lịch giỗ âm lịch</h2>
              <p className="text-xs text-amber-100/90">
                Tổng hợp {totalWithLunar} ngày giỗ Âm lịch từ Tháng Giêng → Tháng Chạp
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng lịch giỗ"
            className="p-1.5 rounded-full bg-white/15 hover:bg-white/25 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Filter Bar */}
        <div className="px-5 py-3 bg-white border-b border-stone-200 flex flex-wrap items-center gap-2">
          <div className="relative flex-1 min-w-[200px]">
            <Search className="w-4 h-4 text-stone-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Tìm tên cụ/ông/bà hoặc ngày giỗ…"
              className="w-full pl-9 pr-3 py-1.5 text-sm border border-stone-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-red-700"
            />
          </div>

          <select
            value={selectedMonth}
            onChange={(e) =>
              setSelectedMonth(e.target.value === 'all' ? 'all' : Number(e.target.value))
            }
            className="px-3 py-1.5 text-sm border border-stone-300 rounded-lg bg-white font-medium text-stone-800"
          >
            <option value="all">Tất cả 12 tháng Âm lịch</option>
            {Array.from({ length: 12 }, (_, i) => i + 1).map((m) => (
              <option key={m} value={m}>
                {LUNAR_MONTH_NAMES[m]} ({byMonth[m].length})
              </option>
            ))}
          </select>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-4">
          {onToggleGioSelected && onClearGioSelected && onGioRemindMocsChange && (
            <GioReminderPanel
              members={members}
              selectedIds={gioSelectedIds}
              remindMocs={gioRemindMocs}
              editorName={editorName}
              onRemindMocsChange={onGioRemindMocsChange}
              onClearSelected={onClearGioSelected}
              showToast={showToast}
            />
          )}
          {monthBlocks.map(({ month: m, items }) => {
            if (items.length === 0) return null;

            return (
              <div
                key={m}
                className="bg-white rounded-xl border border-amber-900/15 shadow-2xs overflow-hidden"
              >
                <div className="px-4 py-2.5 bg-amber-50/90 border-b border-amber-200/70 flex items-center justify-between">
                  <div className="font-bold text-red-900 text-sm flex items-center gap-2">
                    <Calendar className="w-4 h-4 text-red-700" />
                    {LUNAR_MONTH_NAMES[m]}
                  </div>
                  <span className="text-xs font-semibold px-2 py-0.5 rounded-full bg-red-100 text-red-800">
                    {items.length} ngày giỗ
                  </span>
                </div>
                <div className="divide-y divide-stone-100">
                  {items.map((item) => (
                    <div
                      key={item.member.id}
                      onClick={() => {
                        onSelectMember(item.member);
                        onClose();
                      }}
                      className="px-4 py-2.5 hover:bg-amber-50/50 flex items-center justify-between gap-3 cursor-pointer transition"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <div className="w-14 h-11 rounded-lg bg-red-800 text-amber-100 flex flex-col items-center justify-center shrink-0 shadow-2xs">
                          <span className="text-xs font-bold leading-none">
                            {String(item.day).padStart(2, '0')}/{String(item.month).padStart(2, '0')}
                          </span>
                          <span className="text-[9px] opacity-80 mt-0.5">Âm lịch</span>
                        </div>
                        <div className="min-w-0">
                          <div className="font-bold text-sm text-stone-900 truncate">
                            {item.member.ho_ten}
                          </div>
                          <div className="text-xs text-stone-500 truncate">
                            Đời {item.member.doi}
                            {item.spouseOrFatherInfo ? ` • ${item.spouseOrFatherInfo}` : ''}
                            {item.member.ngay_mat ? ` • Mất: ${item.member.ngay_mat}` : ''}
                          </div>
                        </div>
                      </div>
                      {onToggleGioSelected && (
                        <label
                          className="flex items-center gap-1.5 text-xs font-semibold text-amber-900 shrink-0 cursor-pointer"
                          onClick={(e) => e.stopPropagation()}
                          title="Chọn nhắc giỗ người này cho riêng bạn (lưu trên máy)"
                        >
                          <input
                            type="checkbox"
                            checked={gioSelectedIds.includes(item.member.id)}
                            onChange={(e) =>
                              onToggleGioSelected(item.member.id, e.target.checked)
                            }
                            className="w-4 h-4 accent-red-800 cursor-pointer"
                          />
                          Nhắc tôi
                        </label>
                      )}
                      <span className="text-xs text-red-800 font-semibold shrink-0">
                        Xem thẻ →
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            );
          })}

          {visibleCount === 0 && (
            <div className="text-center py-10 text-stone-500 text-sm">{emptyMessage}</div>
          )}

          {/* Deceased members without lunar death date recorded yet */}
          {missingLunarDate.length > 0 && (
            <div className="bg-stone-100 rounded-xl border border-stone-200 overflow-hidden">
              <button
                type="button"
                onClick={() => setShowMissing((v) => !v)}
                className="w-full px-4 py-3 flex items-center justify-between text-left text-xs font-semibold text-stone-700 hover:bg-stone-200/70 cursor-pointer"
              >
                <span>
                  🕯️ Đã mất nhưng chưa có ngày giỗ Âm lịch, hoặc ghi mà app chưa đọc được (
                  {missingLunarDate.length} người — bấm để xem & bổ sung)
                </span>
                {showMissing ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
              </button>
              {showMissing && (
                <div className="p-3 bg-white grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-64 overflow-y-auto">
                  {missingLunarDate.map((m) => {
                    // Có chữ ở ô ngày giỗ nhưng chưa đọc được (vd "tháng 7"): nói rõ để sửa.
                    const unreadGio = (m.ngay_gio_am || '').trim();
                    return (
                      <div
                        key={m.id}
                        onClick={() => {
                          onSelectMember(m);
                          onClose();
                        }}
                        className="p-2 rounded-lg border border-stone-200 hover:border-red-400 hover:bg-red-50/40 cursor-pointer text-xs flex items-center justify-between gap-2"
                      >
                        <div className="min-w-0">
                          <div className="font-bold text-stone-800">{m.ho_ten}</div>
                          <div className="text-[11px] text-stone-500">
                            Đời {m.doi} • {m.ngay_mat ? `Mất: ${m.ngay_mat}` : 'Chưa rõ ngày mất'}
                          </div>
                          {unreadGio && (
                            <div className="text-[11px] text-amber-800">
                              Ngày giỗ đang ghi "{unreadGio}" — chưa đọc được, hãy ghi dạng
                              ngày/tháng (ví dụ 15/7)
                            </div>
                          )}
                        </div>
                        <span className="text-[11px] text-red-700 font-semibold shrink-0">
                          {unreadGio ? 'Sửa' : 'Bổ sung'}
                        </span>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
