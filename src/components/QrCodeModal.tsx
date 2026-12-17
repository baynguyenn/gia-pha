import { useId, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { Download, X } from 'lucide-react';
import { useDialog } from '../hooks/useDialog';
import { qrSvg } from '../utils/qrSvg';
import { qrDarkRuns } from '../utils/printQr';
import { layoutQrPng } from '../utils/qrImage';

interface Props {
  open: boolean;
  onClose: () => void;
  /** Địa chỉ được mã hoá. */
  url: string;
  title: string;
  subtitle?: string;
  /** Tên tệp PNG khi tải về (không dấu), ví dụ "ma-qr-xac-nhan-m0012.png". */
  fileName: string;
}

const FONT = '"Be Vietnam Pro", system-ui, sans-serif';

/** Vẽ ảnh PNG (nền trắng, mã ~1000px, tiêu đề + đường dẫn bên dưới) rồi trả Blob. */
function renderQrPng(url: string, title: string, subtitle?: string): Promise<Blob> {
  const probe = document.createElement('canvas').getContext('2d');
  if (!probe) return Promise.reject(new Error('no-canvas'));
  const layout = layoutQrPng({ url, title, subtitle }, (text, px, bold) => {
    probe.font = `${bold ? 700 : 400} ${px}px ${FONT}`;
    return probe.measureText(text).width;
  });
  const canvas = document.createElement('canvas');
  canvas.width = layout.width;
  canvas.height = layout.height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return Promise.reject(new Error('no-canvas'));
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, layout.width, layout.height);
  ctx.fillStyle = '#000000';
  for (const r of qrDarkRuns(qrSvg(url).path)) {
    ctx.fillRect(layout.qrX + r.x * layout.unit, layout.qrY + r.y * layout.unit, r.len * layout.unit, layout.unit);
  }
  ctx.textAlign = 'center';
  ctx.textBaseline = 'alphabetic';
  const cx = layout.width / 2;
  ctx.fillStyle = '#7f1d1d';
  ctx.font = `700 52px ${FONT}`;
  for (const l of layout.title) ctx.fillText(l.text, cx, l.y);
  ctx.fillStyle = '#292524';
  ctx.font = `400 36px ${FONT}`;
  for (const l of layout.subtitle) ctx.fillText(l.text, cx, l.y);
  ctx.fillStyle = '#44403c';
  ctx.font = `400 30px ${FONT}`;
  for (const l of layout.url) ctx.fillText(l.text, cx, l.y);
  return new Promise((resolve, reject) => {
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('no-blob'))), 'image/png');
  });
}

/** Hộp hiện mã QR lớn để quét hoặc tải ảnh PNG về in dán / gửi Zalo. */
export function QrCodeModal({ open, onClose: onCloseProp, url, title, subtitle, fileName }: Props) {
  const titleId = useId();
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const onClose = () => { setMsg(null); onCloseProp(); };
  const dialogProps = useDialog(open, { onClose, closeOnEsc: true, labelledBy: titleId });
  const [busy, setBusy] = useState(false);
  const qr = useMemo(() => (open ? qrSvg(url) : null), [open, url]);
  if (!open || !qr) return null;

  const download = async () => {
    setBusy(true);
    setMsg(null);
    try {
      try { await document.fonts?.load(`700 52px ${FONT}`); } catch { /* dùng font dự phòng */ }
      const blob = await renderQrPng(url, title, subtitle);
      const href = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = href;
      a.download = fileName;
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.setTimeout(() => URL.revokeObjectURL(href), 10000);
      setMsg({ ok: true, text: 'Đã tải ảnh mã QR về máy.' });
    } catch {
      setMsg({ ok: false, text: 'Chưa tạo được ảnh. Hãy thử lại.' });
    } finally {
      setBusy(false);
    }
  };

  // Vẽ ra <body> và chặn nổi bọt sự kiện để bấm trong hộp không làm đóng ngăn kéo bên dưới.
  return createPortal(
    <div
      className="fixed inset-0 z-[80] bg-black/50 flex items-end sm:items-center justify-center"
      onClick={(e) => { e.stopPropagation(); onClose(); }}
    >
      <div
        {...dialogProps}
        className="bg-white w-full sm:max-w-md max-h-[92dvh] overflow-y-auto rounded-t-2xl sm:rounded-2xl shadow-xl outline-none"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-2 px-4 py-3 border-b border-stone-200">
          <h2 id={titleId} className="font-extrabold text-lg text-red-900">{title}</h2>
          <button
            type="button"
            aria-label="Đóng"
            onClick={onClose}
            className="w-12 h-12 shrink-0 flex items-center justify-center rounded-xl bg-stone-100 hover:bg-stone-200 cursor-pointer"
          >
            <X className="w-7 h-7" />
          </button>
        </div>
        <div className="p-4 flex flex-col items-center gap-3">
          {subtitle && <p className="text-base text-stone-800 text-center">{subtitle}</p>}
          <svg
            viewBox={`0 0 ${qr.size} ${qr.size}`}
            className="w-full max-w-[320px] h-auto border border-stone-200 rounded-lg"
            shapeRendering="crispEdges"
            role="img"
            aria-label="Mã QR"
          >
            <rect width={qr.size} height={qr.size} fill="#fff" />
            <path d={qr.path} fill="#000" />
          </svg>
          <p className="text-base text-stone-700 text-center break-all select-all">{url}</p>
          <button
            type="button"
            onClick={() => void download()}
            disabled={busy}
            className="w-full min-h-[44px] px-4 py-2 rounded-xl bg-red-800 hover:bg-red-900 disabled:opacity-50 text-white text-base font-bold inline-flex items-center justify-center gap-2 cursor-pointer"
          >
            <Download className="w-5 h-5" />
            {busy ? 'Đang tạo ảnh…' : 'Tải ảnh mã QR'}
          </button>
          {msg && (
            <p role={msg.ok ? 'status' : 'alert'} className={`text-base ${msg.ok ? 'text-emerald-800' : 'text-red-700 font-semibold'}`}>
              {msg.text}
            </p>
          )}
        </div>
      </div>
    </div>,
    document.body,
  );
}
