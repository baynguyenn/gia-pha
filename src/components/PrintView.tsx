import React, { useCallback, useEffect, useId } from 'react';
import { createPortal } from 'react-dom';
import { ArrowLeft, Printer } from 'lucide-react';
import { useDialog } from '../hooks/useDialog';

/**
 * Màn xem trước bản in khổ A4, phủ kín màn hình. Bấm "In / Lưu PDF" mở hộp in
 * của trình duyệt: chọn máy in, hoặc "Lưu dưới dạng PDF" để có tệp gửi đi.
 *
 * Khung này gắn thẳng vào <body> (portal); khi in, lớp "in-trang" trên body
 * ẩn mọi thứ khác (cây, bảng, hộp thoại) và bỏ cuộn để nội dung chảy qua
 * nhiều trang (xem src/index.css). Trình duyệt tự dàn chữ tiếng Việt, nên
 * không cần nhúng phông vào tệp PDF.
 */
export function PrintView({
  title,
  onClose,
  toolbar,
  children,
  printLabel = 'In / Lưu PDF',
}: {
  title: string;
  onClose: () => void;
  /** Nút, ô chọn thêm trên thanh công cụ (không in ra). */
  toolbar?: React.ReactNode;
  children: React.ReactNode;
  printLabel?: string;
}) {
  const titleId = useId();
  const dialogProps = useDialog(true, { onClose, closeOnEsc: true, labelledBy: titleId });

  useEffect(() => {
    // Tên tệp PDF trình duyệt gợi ý lấy theo tiêu đề trang.
    const old = document.title;
    document.title = title;
    return () => {
      document.title = old;
      document.body.classList.remove('in-trang');
    };
  }, [title]);

  const print = useCallback(() => {
    const done = () => document.body.classList.remove('in-trang');
    window.addEventListener('afterprint', done, { once: true });
    document.body.classList.add('in-trang');
    window.print();
  }, []);

  return createPortal(
    <div className="trang-in-root fixed inset-0 z-[80] bg-stone-200 overflow-y-auto" {...dialogProps}>
      <div className="trang-in-an sticky top-0 z-10 bg-red-950 text-amber-50 shadow-md">
        <div className="max-w-[210mm] mx-auto px-3 py-2 flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={onClose}
            className="min-h-11 px-3 rounded-xl bg-white/10 hover:bg-white/20 inline-flex items-center gap-2 text-base font-bold cursor-pointer"
          >
            <ArrowLeft className="w-5 h-5" /> Quay lại
          </button>
          <h2 id={titleId} className="flex-1 min-w-[10rem] font-extrabold text-base sm:text-lg cat-ngang">
            {title}
          </h2>
          <button
            type="button"
            onClick={print}
            className="min-h-11 px-4 rounded-xl bg-amber-400 hover:bg-amber-300 text-red-950 inline-flex items-center gap-2 text-base font-extrabold cursor-pointer"
          >
            <Printer className="w-5 h-5" /> {printLabel}
          </button>
        </div>
        {toolbar && <div className="max-w-[210mm] mx-auto px-3 pb-2 flex flex-wrap items-center gap-2 text-sm">{toolbar}</div>}
      </div>
      <div className="trang-in-giay mx-auto my-4 bg-white shadow-lg max-w-[210mm] px-[14mm] py-[16mm] text-black">
        {children}
      </div>
      <p className="trang-in-an max-w-[210mm] mx-auto px-3 pb-6 text-sm text-stone-700">
        Mẹo: trong hộp in, chọn khổ A4. Muốn có tệp PDF để gửi Zalo, email thì chọn máy in "Lưu dưới dạng PDF"
        (Save as PDF). Trên điện thoại: bấm nút In rồi chọn chia sẻ hoặc lưu PDF.
      </p>
    </div>,
    document.body,
  );
}
