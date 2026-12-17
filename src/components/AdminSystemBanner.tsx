import { useCallback, useEffect, useId, useState } from 'react';
import { AlertTriangle, Bug, Trash2, X } from 'lucide-react';
import { supabase } from '../lib/supabase';
import { fetchSchemaStatus, schemaWarning } from '../lib/schemaCheck';
import { useDialog } from '../hooks/useDialog';

interface ClientError {
  id: number;
  created_at: string;
  ten: string;
  thong_bao: string;
  chi_tiet: string;
  trang: string;
  trinh_duyet: string;
}

const SEEN_KEY = 'gia-pha:loi-da-xem-den';

function formatTime(iso: string): string {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? iso : d.toLocaleString('vi-VN');
}

/** Tên trình duyệt / máy ngắn gọn từ user agent, để Admin dễ đọc. */
function shortAgent(ua: string): string {
  const device = /iPhone|iPad/.test(ua) ? 'iPhone/iPad' : /Android/.test(ua) ? 'Android' : /Windows/.test(ua) ? 'Windows' : /Mac OS/.test(ua) ? 'Mac' : '';
  const browser = /Zalo/i.test(ua) ? 'Zalo' : /FBAN|FBAV/.test(ua) ? 'Facebook' : /Edg\//.test(ua) ? 'Edge' : /CriOS|Chrome\//.test(ua) ? 'Chrome' : /Firefox|FxiOS/.test(ua) ? 'Firefox' : /Safari\//.test(ua) ? 'Safari' : '';
  return [browser, device].filter(Boolean).join(' trên ') || ua.slice(0, 60);
}

/**
 * Chỉ Admin thấy, ngay dưới phần đầu trang:
 * - dải đỏ khi database chưa chạy SQL mới (hoặc code cũ hơn database);
 * - dải vàng khi có lỗi mới trên máy người dùng, bấm để xem chi tiết.
 */
export function AdminSystemBanner() {
  const [warning, setWarning] = useState('');
  const [errors, setErrors] = useState<ClientError[]>([]);
  const [errorsAvailable, setErrorsAvailable] = useState(false);
  const [seenUntil, setSeenUntil] = useState(() => localStorage.getItem(SEEN_KEY) ?? '');
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const titleId = useId();
  const dialogProps = useDialog(open, { onClose: () => setOpen(false), closeOnEsc: true, labelledBy: titleId });

  const loadErrors = useCallback(async () => {
    if (!supabase) return;
    const { data, error } = await supabase
      .from('client_errors')
      .select('id, created_at, ten, thong_bao, chi_tiet, trang, trinh_duyet')
      .order('created_at', { ascending: false })
      .limit(200);
    if (error) {
      setErrorsAvailable(false);
      return;
    }
    setErrors(data as ClientError[]);
    setErrorsAvailable(true);
  }, []);

  useEffect(() => {
    if (!supabase) return;
    let cancelled = false;
    void fetchSchemaStatus(supabase).then((s) => {
      if (!cancelled) setWarning(schemaWarning(s));
    });
    void loadErrors();
    return () => {
      cancelled = true;
    };
  }, [loadErrors]);

  const newErrors = errors.filter((e) => !seenUntil || e.created_at > seenUntil);

  const markSeen = () => {
    const latest = errors[0]?.created_at ?? new Date().toISOString();
    localStorage.setItem(SEEN_KEY, latest);
    setSeenUntil(latest);
  };

  const deleteAll = async () => {
    if (!supabase || !window.confirm('Xóa hết các lỗi đã ghi? Không lấy lại được.')) return;
    setBusy(true);
    try {
      await supabase.from('client_errors').delete().gte('id', 0);
      await loadErrors();
    } finally {
      setBusy(false);
    }
  };

  if (!warning && !(errorsAvailable && newErrors.length > 0) && !open) return null;

  return (
    <>
      {warning && (
        <div role="alert" className="shrink-0 bg-red-100 border-b-2 border-red-700 text-red-950 px-3 sm:px-5 py-2 text-base flex items-start gap-2">
          <AlertTriangle className="w-5 h-5 shrink-0 mt-0.5 text-red-700" />
          <span>
            <strong>Chỉ Admin thấy dòng này. </strong>
            {warning}
          </span>
        </div>
      )}
      {errorsAvailable && newErrors.length > 0 && (
        <div className="shrink-0 bg-amber-100 border-b border-amber-400 text-amber-950 px-3 sm:px-5 py-1.5 text-base flex flex-wrap items-center gap-2">
          <Bug className="w-5 h-5 shrink-0 text-amber-700" />
          <span>Có {newErrors.length} lỗi mới trên máy người dùng.</span>
          <button
            type="button"
            onClick={() => setOpen(true)}
            className="min-h-11 px-3 py-1.5 rounded-xl bg-amber-500 hover:bg-amber-600 text-white font-bold cursor-pointer"
          >
            Xem lỗi
          </button>
          <button
            type="button"
            onClick={markSeen}
            className="min-h-11 px-3 py-1.5 rounded-xl border border-amber-500 hover:bg-amber-200 font-bold cursor-pointer"
          >
            Đã xem
          </button>
        </div>
      )}

      {open && (
        <div className="fixed inset-0 z-[60] bg-black/50 flex items-end sm:items-center justify-center" onClick={() => setOpen(false)}>
          <div
            {...dialogProps}
            className="bg-white w-full sm:max-w-3xl max-h-[92dvh] rounded-t-2xl sm:rounded-2xl shadow-xl flex flex-col outline-none"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between px-4 py-3 border-b border-stone-200">
              <h2 id={titleId} className="flex items-center gap-2 font-extrabold text-lg text-red-900">
                <Bug className="w-5 h-5" /> Lỗi trên máy người dùng ({errors.length})
              </h2>
              <button
                type="button"
                aria-label="Đóng"
                onClick={() => setOpen(false)}
                className="w-12 h-12 shrink-0 flex items-center justify-center rounded-xl bg-stone-100 hover:bg-stone-200 cursor-pointer"
              >
                <X className="w-7 h-7" />
              </button>
            </div>
            <p className="px-4 pt-3 text-base text-stone-700">
              App tự ghi lại khi một phần giao diện gặp lỗi (giữ 90 ngày). Gửi các dòng này cho người bảo trì để sửa.
            </p>
            <ul className="flex-1 overflow-y-auto px-4 py-3 space-y-2">
              {errors.map((e) => (
                <li key={e.id} className="rounded-xl border border-stone-200 p-3">
                  <div className="font-bold text-red-900 break-words">{e.thong_bao}</div>
                  <div className="text-sm text-stone-600">
                    {formatTime(e.created_at)} • {e.ten || 'Không rõ tên'} • {shortAgent(e.trinh_duyet)}
                  </div>
                  {e.trang && <div className="text-sm text-stone-600 break-all">Trang: {e.trang}</div>}
                  {e.chi_tiet && (
                    <details className="mt-1">
                      <summary className="cursor-pointer text-sm font-semibold text-stone-700">Chi tiết kỹ thuật</summary>
                      <pre className="mt-1 text-xs bg-stone-100 rounded-lg p-2 overflow-x-auto whitespace-pre-wrap break-words">{e.chi_tiet}</pre>
                    </details>
                  )}
                </li>
              ))}
              {errors.length === 0 && <li className="text-center py-8 text-base text-stone-500">Chưa có lỗi nào.</li>}
            </ul>
            <div className="px-4 py-3 border-t border-stone-200 flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => {
                  markSeen();
                  setOpen(false);
                }}
                className="min-h-11 px-4 py-2 rounded-xl bg-red-800 hover:bg-red-900 text-white text-base font-bold cursor-pointer"
              >
                Đã xem hết
              </button>
              <button
                type="button"
                disabled={busy || errors.length === 0}
                onClick={() => void deleteAll()}
                className="min-h-11 px-4 py-2 rounded-xl border border-stone-300 hover:bg-stone-50 disabled:opacity-50 text-stone-800 text-base font-bold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Trash2 className="w-4 h-4" /> Xóa hết
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
