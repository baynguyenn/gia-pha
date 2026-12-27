// Thành phần dùng chung của thanh đầu trang (nền đỏ). Một quy ước màu duy
// nhất cho mọi nút để người xem đoán được ý nghĩa:
// - nút thường: nền trong mờ, chữ vàng nhạt;
// - đang chọn / đang bật (tab đang mở, bộ lọc đang bật, cách xem đang dùng):
//   nền vàng, chữ nâu đậm;
// - việc đang chờ: chấm số màu đỏ, chỉ hiện khi lớn hơn 0;
// - việc chính của người dùng (gửi đề xuất): nền kem, chữ đỏ.
import React, { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import type { LucideIcon } from 'lucide-react';
import { ChevronDown } from 'lucide-react';

const BASE =
  'px-2.5 py-1.5 pointer-coarse:min-h-10 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 border transition cursor-pointer whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-300';
const TONE = {
  tool: 'bg-white/10 hover:bg-white/20 text-amber-50 border-white/15',
  active: 'bg-amber-400 hover:bg-amber-300 text-amber-950 border-amber-300 font-bold',
  primary: 'bg-amber-50 hover:bg-white text-red-900 border-amber-100 font-bold',
} as const;

export const headerButtonClass = (tone: keyof typeof TONE = 'tool') => `${BASE} ${TONE[tone]}`;

/** Chấm số: đỏ = việc đang chờ (chỉ hiện khi > 0); info = con số để biết (vd số người đang lọc). */
export function CountBadge({ count, tone = 'alert' }: { count: number; tone?: 'alert' | 'info' }) {
  if (count <= 0) return null;
  return (
    <span
      className={`min-w-5 px-1.5 rounded-full text-[10px] leading-4 font-bold text-center ${
        tone === 'alert' ? 'bg-red-600 text-white' : 'bg-amber-950/80 text-amber-50'
      }`}
    >
      {count > 99 ? '99+' : count}
    </span>
  );
}

interface ToolButtonProps {
  icon: LucideIcon;
  label: React.ReactNode;
  onClick: () => void;
  title?: string;
  /** Đang chọn / đang bật. */
  active?: boolean;
  primary?: boolean;
  badge?: number;
  badgeTone?: 'alert' | 'info';
  /** Màu riêng cho biểu tượng trên nút thường (mặc định vàng). */
  iconClass?: string;
  ariaPressed?: boolean;
}

export function ToolButton({
  icon: Icon,
  label,
  onClick,
  title,
  active = false,
  primary = false,
  badge = 0,
  badgeTone = 'alert',
  iconClass,
  ariaPressed,
}: ToolButtonProps) {
  const tone = active ? 'active' : primary ? 'primary' : 'tool';
  return (
    <button
      type="button"
      onClick={onClick}
      title={title}
      aria-pressed={ariaPressed}
      className={headerButtonClass(tone)}
    >
      <Icon
        className={`w-3.5 h-3.5 shrink-0 ${tone === 'tool' ? (iconClass ?? 'text-amber-300') : ''}`}
        aria-hidden="true"
      />
      <span>{label}</span>
      <CountBadge count={badge} tone={badgeTone} />
    </button>
  );
}

/**
 * Một nhóm nút trên hàng công cụ. Điện thoại: tên nhóm là cột hẹp bên trái
 * (hai chữ xếp hai dòng), các nút bên phải — gọn hơn một dòng tên riêng.
 * Màn từ 768px: các nhóm nằm nối tiếp, ngăn bằng vạch dọc, không hiện tên.
 */
export function ToolGroup({
  label,
  children,
  divider = true,
}: {
  label: string;
  children: React.ReactNode;
  divider?: boolean;
}) {
  return (
    <div
      role="group"
      aria-label={label}
      className={`w-full md:w-auto flex items-start gap-2 md:gap-1.5 ${
        divider ? 'md:pl-2 md:ml-0.5 md:border-l md:border-white/15' : ''
      }`}
    >
      <span
        aria-hidden="true"
        className="md:hidden w-10 shrink-0 min-h-[30px] pointer-coarse:min-h-10 flex items-center text-[10px] leading-tight font-bold uppercase tracking-wide text-amber-200/70"
      >
        {label}
      </span>
      <div className="flex flex-wrap items-center gap-1.5">{children}</div>
    </div>
  );
}

export interface MenuItem {
  key: string;
  icon: LucideIcon;
  label: string;
  hint?: string;
  badge?: number;
  onSelect: () => void;
}

/**
 * Nút xổ xuống gom các việc quản trị (Duyệt, Tài khoản, Lịch sử thay đổi, Sao
 * lưu). Số đỏ trên nút = tổng việc đang chờ. Esc / bấm ra ngoài thì đóng;
 * phím mũi tên lên/xuống chuyển giữa các mục.
 */
export function DropdownMenu({
  icon: Icon,
  label,
  items,
  title,
  align = 'right',
  labelClassName,
}: {
  icon: LucideIcon;
  label: string;
  items: MenuItem[];
  title?: string;
  align?: 'left' | 'right';
  /** Vd "lg:sr-only 2xl:not-sr-only": chỗ chật chỉ còn biểu tượng + số đỏ. */
  labelClassName?: string;
}) {
  const [open, setOpen] = useState(false);
  const wrapRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const menuId = useId();
  const pending = items.reduce((sum, it) => sum + (it.badge ?? 0), 0);
  // Chỗ đặt menu sau khi đo: nút không phải lúc nào cũng nằm sát mép phải (điện
  // thoại: nút ở đầu hàng bên trái, phía dưới thanh công cụ), nên menu canh theo
  // nút có thể tràn ra ngoài màn hình, mà màn chính không cuộn được.
  const [place, setPlace] = useState<{ left: number; up: boolean; maxHeight: number } | null>(null);

  useLayoutEffect(() => {
    if (!open) {
      setPlace(null);
      return;
    }
    const EDGE = 12;
    const GAP = 6;
    const measure = () => {
      const wrap = wrapRef.current?.getBoundingClientRect();
      const menu = menuRef.current;
      if (!wrap || !menu) return;
      const viewW = document.documentElement.clientWidth;
      const viewH = window.innerHeight;
      // Ngang: giữ cách canh đã chọn, rồi đẩy vào cho nằm trọn trong màn hình.
      const wanted = align === 'right' ? wrap.right - menu.offsetWidth : wrap.left;
      const left = Math.max(EDGE, Math.min(wanted, viewW - EDGE - menu.offsetWidth));
      // Dọc: xổ xuống; phía dưới không đủ chỗ mà phía trên rộng hơn thì xổ lên.
      // Vẫn không đủ thì menu tự cuộn trong phần còn lại.
      const below = viewH - wrap.bottom - GAP - EDGE;
      const above = wrap.top - GAP - EDGE;
      const up = menu.scrollHeight > below && above > below;
      setPlace({ left: left - wrap.left, up, maxHeight: Math.max(up ? above : below, 96) });
    };
    measure();
    window.addEventListener('resize', measure);
    return () => window.removeEventListener('resize', measure);
  }, [open, align, items.length]);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent | TouchEvent) => {
      if (!wrapRef.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('touchstart', onDown);
    // Mở bằng bàn phím hay chuột đều đưa focus vào mục đầu để dùng phím mũi tên.
    // preventScroll: lúc này menu có thể chưa được xếp lại vào trong màn hình;
    // để trình duyệt tự cuộn tới mục đầu thì màn chính (không cuộn được bằng tay)
    // bị đẩy lệch và kẹt luôn ở đó.
    wrapRef.current?.querySelector<HTMLElement>('[role="menuitem"]')?.focus({ preventScroll: true });
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('touchstart', onDown);
    };
  }, [open]);

  if (items.length === 0) return null;

  const onMenuKey = (e: React.KeyboardEvent) => {
    const list = Array.from(
      wrapRef.current?.querySelectorAll<HTMLElement>('[role="menuitem"]') ?? [],
    );
    const i = list.indexOf(document.activeElement as HTMLElement);
    if (e.key === 'Escape') {
      e.stopPropagation();
      setOpen(false);
      buttonRef.current?.focus();
    } else if (e.key === 'ArrowDown') {
      e.preventDefault();
      list[(i + 1) % list.length]?.focus();
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      list[(i - 1 + list.length) % list.length]?.focus();
    } else if (e.key === 'Tab') {
      setOpen(false);
    }
  };

  return (
    <div ref={wrapRef} className="relative">
      <button
        ref={buttonRef}
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        title={title}
        className={headerButtonClass(open ? 'active' : 'tool')}
      >
        <Icon className={`w-3.5 h-3.5 shrink-0 ${open ? '' : 'text-amber-300'}`} aria-hidden="true" />
        <span className={labelClassName}>{label}</span>
        <CountBadge count={pending} />
        <ChevronDown className={`w-3 h-3 transition ${open ? 'rotate-180' : ''}`} aria-hidden="true" />
      </button>
      {open && (
        <div
          ref={menuRef}
          id={menuId}
          role="menu"
          aria-label={label}
          onKeyDown={onMenuKey}
          style={place ? { left: place.left, right: 'auto', maxHeight: place.maxHeight } : undefined}
          className={`absolute z-50 w-72 max-w-[calc(100vw-1.5rem)] overflow-y-auto overscroll-contain bg-white text-stone-900 rounded-xl shadow-2xl border border-stone-200 py-1.5 ${
            place?.up ? 'bottom-full mb-1.5' : 'top-full mt-1.5'
          } ${align === 'right' ? 'right-0' : 'left-0'}`}
        >
          {items.map((it) => {
            const ItemIcon = it.icon;
            return (
              <button
                key={it.key}
                type="button"
                role="menuitem"
                onClick={() => {
                  setOpen(false);
                  it.onSelect();
                }}
                className="w-full px-3 py-2 min-h-11 flex items-center gap-3 text-left hover:bg-amber-50 focus:bg-amber-50 focus:outline-none cursor-pointer"
              >
                <ItemIcon className="w-4 h-4 text-red-800 shrink-0" aria-hidden="true" />
                <span className="flex-1 min-w-0">
                  <span className="block text-sm font-bold leading-5">{it.label}</span>
                  {it.hint && (
                    <span className="block text-xs text-stone-500 leading-4 cat-ngang">{it.hint}</span>
                  )}
                </span>
                <CountBadge count={it.badge ?? 0} />
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
