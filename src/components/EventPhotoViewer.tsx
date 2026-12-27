import { useEffect, useMemo, useRef, useState } from 'react';
import { Check, ChevronLeft, ChevronRight, Pencil, Trash2, UserPlus, X } from 'lucide-react';
import { useDialog } from '../hooks/useDialog';
import { signEventPaths } from '../lib/suKien';
import type { Member } from '../types/genealogy';
import { searchPeople } from '../utils/search';
import {
  canManagePhoto,
  canReviewPhoto,
  type AlbumViewer,
  type EventPhoto,
  type FamilyEvent,
} from '../utils/suKien';

/** Ký lại sau 5 giờ (link hạn 6 giờ, bộ nhớ ký trong lib/suKien giữ 5 giờ). */
const RESIGN_MS = 5 * 60 * 60 * 1000 + 60_000;

/**
 * Link xem ảnh (link ký hạn 6 giờ) cho các đường dẫn trong kho. Trả về bản
 * đồ đường dẫn → link; đường dẫn chưa ký xong thì chưa có trong bản đồ.
 * Hộp mở lâu (máy tính bảng để ở nhà thờ họ) thì tự ký lại trước khi link
 * hết hạn, không để ảnh hỏng.
 */
export function useSignedUrls(paths: string[]): Map<string, string> {
  const [map, setMap] = useState<Map<string, string>>(() => new Map());
  const [round, setRound] = useState(0);
  useEffect(() => {
    const timer = window.setInterval(() => setRound((n) => n + 1), RESIGN_MS);
    return () => window.clearInterval(timer);
  }, []);
  const key = [...new Set(paths.filter(Boolean))].sort().join('|');
  useEffect(() => {
    if (!key) return;
    let alive = true;
    void signEventPaths(key.split('|')).then((signed) => {
      if (!alive || signed.size === 0) return;
      setMap((prev) => {
        const next = new Map(prev);
        signed.forEach((v, k) => next.set(k, v));
        return next;
      });
    });
    return () => {
      alive = false;
    };
  }, [key, round]);
  return map;
}

export const thumbPath = (p: EventPhoto): string => p.url_nho || p.url;

export function formatDay(iso: string | null): string {
  if (!iso) return '';
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? '' : d.toLocaleDateString('vi-VN');
}

/** Ô chọn những người có trong ảnh: gõ tên (không cần dấu), bấm để thêm. */
export function PeoplePicker({
  members,
  membersById,
  value,
  onChange,
  label = 'Người có trong ảnh',
}: {
  members: Member[];
  membersById: Map<string, Member>;
  value: string[];
  onChange: (ids: string[]) => void;
  label?: string;
}) {
  const [query, setQuery] = useState('');
  const results = useMemo(
    () => searchPeople(members, query, () => [], 12).filter((m) => !value.includes(m.id)).slice(0, 8),
    [members, query, value],
  );
  return (
    <div className="space-y-1.5">
      <p className="text-sm font-bold text-stone-800">{label}</p>
      {value.length > 0 && (
        <ul className="flex flex-wrap gap-1.5">
          {value.map((id) => (
            <li key={id}>
              <button
                type="button"
                onClick={() => onChange(value.filter((x) => x !== id))}
                className="min-h-9 pl-3 pr-2 py-1 rounded-full bg-amber-100 border border-amber-300 text-amber-950 text-sm font-semibold inline-flex items-center gap-1 cursor-pointer hover:bg-amber-200"
                title="Bỏ tên này"
              >
                {membersById.get(id)?.ho_ten ?? id}
                <X className="w-4 h-4" aria-hidden="true" />
                <span className="sr-only">Bỏ</span>
              </button>
            </li>
          ))}
        </ul>
      )}
      <div className="relative">
        <UserPlus className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-stone-400" aria-hidden="true" />
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Gõ tên để thêm (không cần dấu)"
          aria-label={label}
          className="w-full pl-9 pr-3 py-2 min-h-11 rounded-xl border border-stone-300 bg-white text-base"
        />
      </div>
      {query.trim() !== '' && (
        <ul className="rounded-xl border border-stone-200 bg-white divide-y divide-stone-100 max-h-60 overflow-y-auto">
          {results.map((m) => {
            const bo = membersById.get(m.id_bo);
            return (
              <li key={m.id}>
                <button
                  type="button"
                  onClick={() => {
                    onChange([...value, m.id]);
                    setQuery('');
                  }}
                  className="w-full text-left px-3 py-2 min-h-11 hover:bg-amber-50 cursor-pointer"
                >
                  <span className="block font-bold text-stone-900 text-base">{m.ho_ten}</span>
                  <span className="block text-sm text-stone-500">
                    Đời {m.doi}
                    {bo ? ` • con ${bo.ho_ten}` : ''}
                  </span>
                </button>
              </li>
            );
          })}
          {results.length === 0 && <li className="px-3 py-2 text-sm text-stone-500">Không tìm thấy ai.</li>}
        </ul>
      )}
    </div>
  );
}

interface ViewerProps {
  photos: EventPhoto[];
  index: number;
  onIndex: (i: number) => void;
  events: Map<string, FamilyEvent>;
  /** Hiện tên sự kiện dưới ảnh (khi xem ảnh của một người, ảnh từ nhiều sự kiện). */
  showEventName?: boolean;
  members: Member[];
  membersById: Map<string, Member>;
  viewer: AlbumViewer;
  onClose: () => void;
  onOpenMember: (m: Member) => void;
  onSave: (p: EventPhoto, caption: string, people: string[]) => Promise<void>;
  onApprove: (p: EventPhoto) => Promise<void>;
  onDelete: (p: EventPhoto) => Promise<void>;
}

/** Xem ảnh lớn: lướt trái / phải, chú thích, người có trong ảnh, sửa, duyệt, xóa. */
export function EventPhotoViewer({
  photos,
  index,
  onIndex,
  events,
  showEventName = false,
  members,
  membersById,
  viewer,
  onClose,
  onOpenMember,
  onSave,
  onApprove,
  onDelete,
}: ViewerProps) {
  const photo = photos[index];
  const [editing, setEditing] = useState(false);
  const [caption, setCaption] = useState('');
  const [people, setPeople] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const touchX = useRef<number | null>(null);
  const dialogProps = useDialog(true, { onClose, closeOnEsc: !editing, label: 'Xem ảnh lớn' });

  // Ảnh đang xem và hai ảnh kề bên: lấy link trước cho lướt nhanh.
  const near = [photos[index - 1], photo, photos[index + 1]].filter(Boolean) as EventPhoto[];
  const urls = useSignedUrls(near.flatMap((p) => [p.url, thumbPath(p)]));

  useEffect(() => {
    setEditing(false);
    setError('');
  }, [photo?.id]);

  const go = (step: number) => {
    if (editing) return;
    const next = index + step;
    if (next >= 0 && next < photos.length) onIndex(next);
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (editing) return;
      if (e.key === 'ArrowLeft') go(-1);
      else if (e.key === 'ArrowRight') go(1);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  if (!photo) return null;
  const src = urls.get(photo.url) ?? urls.get(thumbPath(photo)) ?? '';
  const canManage = canManagePhoto(photo, viewer);
  const canReview = canReviewPhoto(photo, viewer);
  const ownPending = photo.trang_thai === 'cho_duyet' && viewer.uid !== '' && photo.tai_boi_uid === viewer.uid;
  const ev = events.get(photo.event_id);

  const run = async (fn: () => Promise<void>) => {
    setBusy(true);
    setError('');
    try {
      await fn();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  const remove = () => {
    const msg = canReview && !ownPending
      ? 'Từ chối ảnh này? Ảnh sẽ bị xóa khỏi máy chủ.'
      : ownPending
        ? 'Rút ảnh này lại (xóa khỏi máy chủ)?'
        : 'Xóa ảnh này khỏi album? Không lấy lại được.';
    if (!window.confirm(msg)) return;
    void run(async () => {
      await onDelete(photo);
      if (photos.length <= 1) onClose();
      else if (index >= photos.length - 1) onIndex(index - 1);
    });
  };

  return (
    <div className="fixed inset-0 z-[70] bg-black/90 flex flex-col" onClick={onClose}>
      <div {...dialogProps} className="flex-1 min-h-0 flex flex-col outline-none">
        <div className="flex items-center justify-between gap-2 px-3 py-2 text-amber-50" onClick={(e) => e.stopPropagation()}>
          <span className="text-sm font-semibold">
            Ảnh {index + 1} / {photos.length}
          </span>
          <button
            type="button"
            aria-label="Đóng"
            onClick={onClose}
            className="w-12 h-12 flex items-center justify-center rounded-xl bg-white/15 hover:bg-white/30 cursor-pointer"
          >
            <X className="w-7 h-7" />
          </button>
        </div>

        <div
          className="relative flex-1 min-h-0 flex items-center justify-center px-2"
          onTouchStart={(e) => {
            touchX.current = e.touches[0]?.clientX ?? null;
          }}
          onTouchEnd={(e) => {
            const start = touchX.current;
            const end = e.changedTouches[0]?.clientX;
            touchX.current = null;
            if (start === null || end === undefined) return;
            if (end - start > 50) go(-1);
            else if (start - end > 50) go(1);
          }}
        >
          {src ? (
            <img
              src={src}
              alt={photo.chu_thich || ev?.ten || 'Ảnh sự kiện'}
              className="max-w-full max-h-full object-contain rounded-lg"
              onClick={(e) => e.stopPropagation()}
            />
          ) : (
            <p className="text-amber-100 text-base">Đang tải ảnh…</p>
          )}
          {index > 0 && (
            <button
              type="button"
              aria-label="Ảnh trước"
              onClick={(e) => {
                e.stopPropagation();
                go(-1);
              }}
              className="absolute left-2 top-1/2 -translate-y-1/2 w-12 h-12 flex items-center justify-center rounded-full bg-black/50 hover:bg-black/70 text-white cursor-pointer"
            >
              <ChevronLeft className="w-8 h-8" />
            </button>
          )}
          {index < photos.length - 1 && (
            <button
              type="button"
              aria-label="Ảnh sau"
              onClick={(e) => {
                e.stopPropagation();
                go(1);
              }}
              className="absolute right-2 top-1/2 -translate-y-1/2 w-12 h-12 flex items-center justify-center rounded-full bg-black/50 hover:bg-black/70 text-white cursor-pointer"
            >
              <ChevronRight className="w-8 h-8" />
            </button>
          )}
        </div>

        <div
          className="max-h-[45dvh] overflow-y-auto bg-white text-stone-900 rounded-t-2xl px-4 py-3 space-y-2"
          onClick={(e) => e.stopPropagation()}
        >
          {photo.trang_thai === 'cho_duyet' && (
            <p className="inline-block px-2.5 py-1 rounded-lg bg-amber-100 border border-amber-300 text-amber-950 text-sm font-bold">
              Đang chờ duyệt — chỉ người gửi và người duyệt thấy ảnh này
            </p>
          )}
          {showEventName && ev && <p className="text-sm font-bold text-red-900">{ev.ten}</p>}

          {editing ? (
            <div className="space-y-3">
              <label className="block">
                <span className="text-sm font-bold text-stone-800">Chú thích</span>
                <input
                  value={caption}
                  onChange={(e) => setCaption(e.target.value)}
                  maxLength={500}
                  placeholder="Vd: Các cụ dâng hương trước nhà thờ họ"
                  className="mt-1 w-full px-3 py-2 min-h-11 rounded-xl border border-stone-300 text-base"
                />
              </label>
              <PeoplePicker members={members} membersById={membersById} value={people} onChange={setPeople} />
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={busy}
                  onClick={() =>
                    void run(async () => {
                      await onSave(photo, caption, people);
                      setEditing(false);
                    })
                  }
                  className="min-h-11 px-4 py-2 rounded-xl bg-red-800 hover:bg-red-900 disabled:opacity-50 text-white text-base font-bold cursor-pointer"
                >
                  {busy ? 'Đang lưu…' : 'Lưu'}
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => setEditing(false)}
                  className="min-h-11 px-4 py-2 rounded-xl border border-stone-300 bg-white hover:bg-stone-50 text-base font-bold cursor-pointer"
                >
                  Hủy
                </button>
              </div>
            </div>
          ) : (
            <>
              {photo.chu_thich && <p className="text-base text-stone-900 whitespace-pre-wrap break-words">{photo.chu_thich}</p>}
              {photo.nguoi_trong_anh.length > 0 && (
                <div>
                  <p className="text-sm font-bold text-stone-700">Có trong ảnh:</p>
                  <ul className="mt-1 flex flex-wrap gap-1.5">
                    {photo.nguoi_trong_anh.map((id) => {
                      const m = membersById.get(id);
                      if (!m) return null;
                      return (
                        <li key={id}>
                          <button
                            type="button"
                            onClick={() => onOpenMember(m)}
                            className="min-h-9 px-3 py-1 rounded-full bg-stone-100 hover:bg-amber-100 border border-stone-200 text-sm font-semibold cursor-pointer"
                            title="Mở hồ sơ người này"
                          >
                            {m.ho_ten}
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                </div>
              )}
              <p className="text-sm text-stone-500">
                {photo.tai_boi ? `Gửi bởi ${photo.tai_boi}` : 'Đã tải lên'}
                {formatDay(photo.tai_luc) ? ` ngày ${formatDay(photo.tai_luc)}` : ''}
                {photo.trang_thai === 'da_duyet' && photo.duyet_boi && photo.duyet_boi !== photo.tai_boi
                  ? ` • ${photo.duyet_boi} duyệt`
                  : ''}
              </p>
              {(canManage || canReview) && (
                <div className="flex flex-wrap gap-2 pt-1">
                  {canReview && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void run(() => onApprove(photo))}
                      className="min-h-11 px-4 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 disabled:opacity-50 text-white text-base font-bold inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <Check className="w-5 h-5" /> Duyệt ảnh
                    </button>
                  )}
                  {canManage && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => {
                        setCaption(photo.chu_thich);
                        setPeople(photo.nguoi_trong_anh);
                        setEditing(true);
                      }}
                      className="min-h-11 px-4 py-2 rounded-xl border border-stone-300 bg-white hover:bg-stone-50 disabled:opacity-50 text-base font-bold inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <Pencil className="w-4 h-4" /> Sửa chú thích, tên người
                    </button>
                  )}
                  {canManage && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={remove}
                      className="min-h-11 px-4 py-2 rounded-xl border border-rose-300 bg-white hover:bg-rose-50 disabled:opacity-50 text-rose-800 text-base font-bold inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                      {canReview && !ownPending ? 'Từ chối' : ownPending ? 'Rút ảnh' : 'Xóa ảnh'}
                    </button>
                  )}
                </div>
              )}
            </>
          )}
          {error && (
            <p role="alert" className="text-sm font-bold text-rose-800">
              {error}
            </p>
          )}
        </div>
      </div>
    </div>
  );
}
