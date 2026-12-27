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
 * Đếm lùi lần giỗ gần nhất: số ngày còn lại to rõ, tên cụ, ngày âm và
 * dương, nút mở văn khấn và nút tới thẻ trên cây. Màn rộng: một dải mỏng nằm
 * ngang (trước là thẻ cao bên trái, phần còn lại của dải bỏ trống).
 */
export function GioCountdown({ item, onVanKhan, onView, compact = false }: Props) {
  const { big, small } = bigLabel(item.daysLeft);
  const d = item.solarDate;
  const soon = item.daysLeft <= 1;
  const badge = (
    <div
      className={`shrink-0 rounded-xl flex flex-col items-center justify-center text-center leading-none shadow-sm ${
        soon ? 'bg-red-800 text-amber-100' : 'bg-amber-900 text-amber-50'
      } ${compact ? 'w-12 h-12' : 'h-10 min-w-11 px-1.5'}`}
      aria-hidden="true"
    >
      {/* leading-none đặt trên từng dòng: text-lg/text-xl tự mang line-height
          riêng, đè leading-none của khung, đẩy chữ "ngày nữa" sát đáy. */}
      <span className={`font-extrabold leading-none ${big.length > 2 ? 'text-sm' : compact ? 'text-xl' : 'text-lg'}`}>
        {big}
      </span>
      <span className="mt-1 text-[9px] leading-none font-semibold opacity-90 whitespace-nowrap">{small}</span>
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
    <div className="flex items-center gap-2.5 min-w-0" data-testid="gio-countdown">
      {badge}
      <div className="min-w-0">
        <div className="flex items-baseline gap-1.5 min-w-0">
          <span className="shrink-0 text-[10px] font-semibold uppercase tracking-wide text-amber-800">
            Giỗ gần nhất
          </span>
          <span className="text-sm font-bold text-amber-950 cat-ngang max-w-[16rem]">{item.member.ho_ten}</span>
        </div>
        <div className="text-[11px] text-amber-900 cat-ngang">{dateText}</div>
      </div>
      <div className="flex items-center gap-1 shrink-0">
        <button
          type="button"
          onClick={onVanKhan}
          className="px-2.5 py-1 pointer-coarse:min-h-9 rounded-lg bg-red-800 hover:bg-red-900 text-white text-xs font-bold inline-flex items-center gap-1 cursor-pointer"
        >
          <BookOpen className="w-3.5 h-3.5" aria-hidden="true" /> Văn khấn
        </button>
        <button
          type="button"
          onClick={onView}
          className="px-2.5 py-1 pointer-coarse:min-h-9 rounded-lg border border-amber-400 bg-white hover:bg-amber-50 text-amber-950 text-xs font-bold inline-flex items-center gap-1 cursor-pointer"
        >
          <Eye className="w-3.5 h-3.5" aria-hidden="true" /> Xem trên cây
        </button>
      </div>
    </div>
  );
}
