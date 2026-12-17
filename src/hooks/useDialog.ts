import { useCallback, useEffect, useRef } from 'react';
import type React from 'react';

const FOCUSABLE =
  'a[href],button:not([disabled]),input:not([disabled]):not([type="hidden"]),select:not([disabled]),textarea:not([disabled]),[tabindex]:not([tabindex="-1"])';

interface DialogOptions {
  onClose?: () => void;
  /** Esc đóng hộp. Chỉ bật cho bảng để xem; bảng đang gõ nội dung để false cho khỏi mất chữ. */
  closeOnEsc?: boolean;
  /** id của tiêu đề hộp (aria-labelledby). Không có thì dùng label. */
  labelledBy?: string;
  label?: string;
}

/**
 * Thuộc tính cho khung hộp thoại (gắn vào khung nội dung, không phải lớp nền
 * mờ): báo cho trình đọc màn hình đây là hộp thoại, đưa focus vào khi mở,
 * giữ phím Tab trong hộp, trả focus về nút đã mở khi đóng.
 *
 * Esc được xử lý ngay trong hộp và chặn lan ra ngoài, nên hộp mở chồng lên
 * bảng chi tiết chỉ đóng hộp trên cùng. Hộp không bật closeOnEsc thì để Esc
 * đi tiếp tới bộ xử lý chung ở App.tsx (bộ đó bỏ qua bảng đang gõ nội dung).
 */
export function useDialog(open: boolean, options: DialogOptions = {}) {
  const ref = useRef<HTMLDivElement>(null);
  const optionsRef = useRef(options);
  optionsRef.current = options;

  useEffect(() => {
    if (!open) return;
    const previous = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const node = ref.current;
    if (node && !node.contains(document.activeElement)) node.focus({ preventScroll: true });
    return () => {
      if (previous && previous.isConnected) previous.focus({ preventScroll: true });
    };
  }, [open]);

  const onKeyDown = useCallback((e: React.KeyboardEvent<HTMLElement>) => {
    if (e.key === 'Escape') {
      const { onClose, closeOnEsc } = optionsRef.current;
      if (closeOnEsc && onClose) {
        e.stopPropagation();
        onClose();
      }
      return;
    }
    const node = ref.current;
    if (e.key !== 'Tab' || !node) return;
    const items = Array.from(node.querySelectorAll<HTMLElement>(FOCUSABLE)).filter(
      (el) => el.getClientRects().length > 0,
    );
    if (items.length === 0) {
      e.preventDefault();
      return;
    }
    const first = items[0];
    const last = items[items.length - 1];
    const active = document.activeElement;
    if (e.shiftKey && (active === first || active === node)) {
      e.preventDefault();
      last.focus();
    } else if (!e.shiftKey && active === last) {
      e.preventDefault();
      first.focus();
    }
  }, []);

  return {
    ref,
    role: 'dialog' as const,
    'aria-modal': true as const,
    'aria-labelledby': options.labelledBy,
    'aria-label': options.labelledBy ? undefined : options.label,
    tabIndex: -1,
    onKeyDown,
  };
}
