import { BookOpen, Eye } from 'lucide-react';
import type { Member } from '../types/genealogy';
import type { UpcomingAnniversary } from '../utils/lunar';

const WEEKDAYS = ['Chủ nhật', 'Thứ Hai', 'Thứ Ba', 'Thứ Tư', 'Thứ Năm', 'Thứ Sáu', 'Thứ Bảy'];

interface Props {
  item: UpcomingAnniversary<Member>;
  onVanKhan: () => void;
  onView: () => void;
  /** compact: một hàng gọn cho điện thoại. */
  compact?: boolean;
}

/** Số lớn + chữ nhỏ dưới: "3 / ngày nữa", "Hôm / nay", "Ngày / mai". */
function bigLabel(daysLeft: number): { big: string; small: string } {
  if (daysLeft <= 0) return { big: 'Hôm', small: 'nay' };
  if (daysLeft === 1) return { big: 'Ngày', small: 'mai' };
  return { big: String(daysLeft), small: 'ngày nữa' };
}

/**
 * Thẻ đếm lùi lần giỗ gần nhất: số ngày còn lại to rõ, tên cụ, ngày âm và
 * dương, nút mở văn khấn và nút tới thẻ trên cây.
 */
export function GioCountdown({ item, onVanKhan, onView, compact = false }: Props) {
  const { big, small } = bigLabel(item.daysLeft);
  const d = item.solarDate;
  const soon = item.daysLeft <= 1;
  const badge = (
    <div
      className={`shrink-0 rounded-xl flex flex-col items-center justify-center text-center leading-none shadow-sm ${
        soon ? 'bg-red-800 text-amber-100' : 'bg-amber-900 text-amber-50'
      } ${compact ? 'w-12 h-12' : 'w-16 h-16'}`}
      aria-hidden="true"
    >
      <span className={`font-extrabold ${compact ? (big.length > 2 ? 'text-sm' : 'text-xl') : big.length > 2 ? 'text-lg' : 'text-3xl'}`}>
        {big}
      </span>
      <span className={`mt-0.5 ${compact ? 'text-[9px]' : 'text-[11px]'} font-semibold opacity-90`}>{small}</span>
    </div>
  );
  const dateText = `Giỗ ${item.lunarText} âm lịch · ${WEEKDAYS[d.getDay()]} ${d.getDate()}/${d.getMonth() + 1}/${d.getFullYear()}`;

  if (compact) {
    return (
      <div className="flex items-center gap-2.5 min-w-0" data-testid="gio-countdown">
        {badge}
        <button type="button" onClick={onView} className="min-w-0 flex-1 text-left cursor-pointer">
          <span className="block text-sm font-bold text-amber-950 cat-ngang">{item.member.ho_ten}</span>
          {/* Ngày giỗ cho xuống hàng thay vì cắt: máy hẹp (360px) vẫn đọc đủ năm. */}
          <span className="block text-[11px] leading-snug text-amber-900">{dateText}</span>
        </button>
        <button
          type="button"
          onClick={onVanKhan}
          aria-label={`Văn khấn giỗ ${item.member.ho_ten}`}
          className="shrink-0 w-11 h-11 inline-flex items-center justify-center rounded-lg bg-white border border-amber-300 text-red-900 cursor-pointer"
        >
          <BookOpen className="w-4 h-4" />
        </button>
      </div>
    );
  }

  return (
    <div
      className="flex items-center gap-3 rounded-2xl bg-white border-2 border-amber-400 px-3 py-2 shadow-sm min-w-0"
      data-testid="gio-countdown"
    >
      {badge}
      <div className="min-w-0">
        <div className="text-[11px] font-semibold uppercase tracking-wide text-amber-800">Giỗ gần nhất</div>
        <div className="text-base font-bold text-amber-950 cat-ngang max-w-[18rem]">{item.member.ho_ten}</div>
        <div className="text-xs text-amber-900">{dateText}</div>
      </div>
      <div className="flex flex-col gap-1 shrink-0">
        <button
          type="button"
          onClick={onVanKhan}
          className="px-2.5 py-1 rounded-lg bg-red-800 hover:bg-red-900 text-white text-xs font-bold inline-flex items-center gap-1 cursor-pointer"
        >
          <BookOpen className="w-3.5 h-3.5" /> Văn khấn
        </button>
        <button
          type="button"
          onClick={onView}
          className="px-2.5 py-1 rounded-lg border border-amber-300 bg-amber-50 hover:bg-amber-100 text-amber-950 text-xs font-bold inline-flex items-center gap-1 cursor-pointer"
        >
          <Eye className="w-3.5 h-3.5" /> Xem trên cây
        </button>
      </div>
    </div>
  );
}
