import { useEffect, useId, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, ImagePlus, LocateFixed, MapPin, Navigation, Pencil, Trash2, X } from 'lucide-react';
import { useDialog } from '../hooks/useDialog';
import type { GravePhotoResult } from '../lib/graves';
import type { Member } from '../types/genealogy';
import {
  MO_ANH_TOI_DA,
  directionsUrl,
  formatCoords,
  isDeceased,
  mapUrl,
  viTriError,
  type MemberGrave,
} from '../utils/moPhan';
import { useSignedUrls } from './EventPhotoViewer';

interface Props {
  member: Member;
  grave: MemberGrave | undefined;
  /** Admin, hoặc trưởng chi với người trong chi. */
  canEdit: boolean;
  onSave: (memberId: string, noiAnTang: string, viTri: string, ghiChu: string) => Promise<void>;
  /** Có khi máy chủ đã có cột ảnh mộ. */
  onAddPhotos?: (memberId: string, files: File[]) => Promise<GravePhotoResult>;
  onRemovePhoto?: (memberId: string, path: string) => Promise<void>;
  showToast?: (message: string, tone?: 'success' | 'error' | 'info') => void;
}

function formatTime(iso: string): string {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? '' : d.toLocaleDateString('vi-VN');
}

/** Mục "Mộ phần" trong hồ sơ người đã mất: nơi an táng, bản đồ, ghi chú đường đi. */
export function MemberGraveSection({ member, grave, canEdit, onSave, onAddPhotos, onRemovePhoto, showToast }: Props) {
  const [editing, setEditing] = useState(false);
  const [noi, setNoi] = useState('');
  const [viTri, setViTri] = useState('');
  const [ghiChu, setGhiChu] = useState('');
  const [saving, setSaving] = useState(false);
  const [locating, setLocating] = useState(false);
  const [error, setError] = useState('');
  const [uploading, setUploading] = useState(false);
  const [viewIndex, setViewIndex] = useState<number | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const ids = { noi: useId(), viTri: useId(), ghiChu: useId() };
  const photos = grave?.anh ?? [];
  const urls = useSignedUrls(photos);

  if (!isDeceased(member)) return null;

  const canPhoto = canEdit && Boolean(onAddPhotos);
  const hasText = Boolean(grave && (grave.noi_an_tang || grave.vi_tri || grave.ghi_chu));

  const addPhotos = async (list: FileList | null) => {
    const files = Array.from(list ?? []).filter((f) => f.type.startsWith('image/') || f.type === '');
    if (fileRef.current) fileRef.current.value = '';
    if (!onAddPhotos || files.length === 0) return;
    setUploading(true);
    try {
      const r = await onAddPhotos(member.id, files);
      if (r.added > 0 && r.failed === 0) showToast?.(`Đã thêm ${r.added} ảnh mộ.`, 'success');
      else if (r.added > 0) showToast?.(`Đã thêm ${r.added} ảnh. ${r.firstError}`, 'info');
      else showToast?.(r.firstError || 'Chưa thêm được ảnh.', 'error');
    } catch (e) {
      showToast?.(e instanceof Error ? e.message : 'Chưa thêm được ảnh.', 'error');
    } finally {
      setUploading(false);
    }
  };

  const removePhoto = async (path: string) => {
    if (!onRemovePhoto) return;
    if (!window.confirm('Xóa ảnh mộ này? Không lấy lại được.')) return;
    try {
      await onRemovePhoto(member.id, path);
      showToast?.('Đã xóa ảnh mộ.', 'success');
      setViewIndex((i) => {
        if (i === null) return null;
        const left = photos.length - 1;
        return left <= 0 ? null : Math.min(i, left - 1);
      });
    } catch (e) {
      showToast?.(e instanceof Error ? e.message : 'Chưa xóa được ảnh.', 'error');
    }
  };

  const startEdit = () => {
    setNoi(grave?.noi_an_tang ?? '');
    setViTri(grave?.vi_tri ?? '');
    setGhiChu(grave?.ghi_chu ?? '');
    setError('');
    setEditing(true);
  };

  const locate = () => {
    if (!('geolocation' in navigator)) {
      setError('Máy này không lấy được vị trí. Hãy mở Google Maps, giữ ngón tay trên chỗ mộ rồi chép tọa độ vào ô.');
      return;
    }
    setLocating(true);
    setError('');
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setViTri(formatCoords(pos.coords.latitude, pos.coords.longitude));
        setLocating(false);
        if (pos.coords.accuracy > 50) {
          setError(`Vị trí chỉ chính xác khoảng ${Math.round(pos.coords.accuracy)} m. Ra chỗ thoáng rồi bấm lại cho đúng hơn.`);
        }
      },
      (err) => {
        setLocating(false);
        setError(
          err.code === err.PERMISSION_DENIED
            ? 'Bạn chưa cho trang dùng vị trí. Bật quyền vị trí cho trình duyệt rồi bấm lại.'
            : 'Chưa lấy được vị trí. Ra chỗ thoáng, bật định vị (GPS) rồi bấm lại.',
        );
      },
      { enableHighAccuracy: true, timeout: 20000, maximumAge: 0 },
    );
  };

  const save = async () => {
    const msg = viTriError(viTri);
    if (msg) {
      setError(msg);
      return;
    }
    setSaving(true);
    setError('');
    try {
      await onSave(member.id, noi, viTri, ghiChu);
      setEditing(false);
      showToast?.('Đã lưu mộ phần.', 'success');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Chưa lưu được, vui lòng thử lại.');
    } finally {
      setSaving(false);
    }
  };

  const map = grave ? mapUrl(grave.vi_tri) : '';
  const directions = grave ? directionsUrl(grave.vi_tri) : '';

  return (
    <section className="rounded-xl border border-stone-200 bg-white p-3 space-y-2" aria-label="Mộ phần">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="font-bold text-stone-900 inline-flex items-center gap-1.5">
          <MapPin className="w-4 h-4 text-red-800" /> Mộ phần
        </h3>
        {canEdit && !editing && (
          <button
            type="button"
            onClick={startEdit}
            className="min-h-11 px-3 py-2 rounded-xl border border-amber-400 bg-amber-50 hover:bg-amber-100 text-amber-950 text-base font-bold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Pencil className="w-4 h-4" /> {hasText ? 'Sửa mộ phần' : 'Ghi nơi an táng'}
          </button>
        )}
      </div>

      {!editing && grave && hasText && (
        <div className="space-y-2 text-base text-stone-800">
          {grave.noi_an_tang && (
            <p>
              <span className="text-stone-500">Nơi an táng: </span>
              {grave.noi_an_tang}
            </p>
          )}
          {grave.ghi_chu && (
            <p className="whitespace-pre-line">
              <span className="text-stone-500">Ghi chú: </span>
              {grave.ghi_chu}
            </p>
          )}
          {(map || directions) && (
            <div className="flex flex-wrap gap-2">
              {map && (
                <a
                  href={map}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="min-h-11 px-3 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-base font-bold inline-flex items-center gap-1.5"
                >
                  <MapPin className="w-4 h-4" /> Xem trên bản đồ
                </a>
              )}
              {directions && (
                <a
                  href={directions}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="min-h-11 px-3 py-2 rounded-xl border border-emerald-700 text-emerald-800 hover:bg-emerald-50 text-base font-bold inline-flex items-center gap-1.5"
                >
                  <Navigation className="w-4 h-4" /> Chỉ đường tới mộ
                </a>
              )}
            </div>
          )}
          {grave.updated_by && (
            <p className="text-sm text-stone-500">
              Cập nhật: {grave.updated_by}
              {formatTime(grave.updated_at) ? `, ${formatTime(grave.updated_at)}` : ''}
            </p>
          )}
        </div>
      )}

      {!editing && !hasText && (
        <p className="text-base text-stone-600">
          {photos.length > 0 ? 'Chưa ghi nơi an táng.' : 'Chưa có thông tin mộ phần.'}
          {!canEdit && ' Ai biết nơi an táng thì báo trưởng chi hoặc Admin bổ sung.'}
        </p>
      )}

      {!editing && (photos.length > 0 || canPhoto) && (
        <div className="space-y-2">
          {photos.length > 0 && (
            <ul className="grid grid-cols-3 gap-1.5" aria-label="Ảnh mộ">
              {photos.map((p, i) => (
                <li key={p}>
                  <button
                    type="button"
                    onClick={() => setViewIndex(i)}
                    className="block w-full aspect-square rounded-lg overflow-hidden bg-stone-100 border border-stone-200 cursor-pointer"
                    aria-label={`Xem ảnh mộ ${i + 1}`}
                  >
                    {urls.get(p) ? (
                      <img src={urls.get(p)} alt="" loading="lazy" className="w-full h-full object-cover" />
                    ) : (
                      <span className="block w-full h-full animate-pulse" />
                    )}
                  </button>
                </li>
              ))}
            </ul>
          )}
          {canPhoto && photos.length < MO_ANH_TOI_DA && (
            <div>
              <input
                ref={fileRef}
                type="file"
                accept="image/*"
                multiple
                className="sr-only"
                id={`${ids.noi}-anh`}
                onChange={(e) => void addPhotos(e.target.files)}
                disabled={uploading}
              />
              <label
                htmlFor={`${ids.noi}-anh`}
                className={`min-h-11 px-3 py-2 rounded-xl border border-stone-300 bg-stone-50 hover:bg-stone-100 text-stone-900 text-base font-bold inline-flex items-center gap-1.5 ${
                  uploading ? 'opacity-60 pointer-events-none' : 'cursor-pointer'
                }`}
              >
                <ImagePlus className="w-4 h-4" />
                {uploading ? 'Đang tải ảnh…' : photos.length ? 'Thêm ảnh mộ' : 'Thêm ảnh bia, ảnh mộ'}
              </label>
              <p className="mt-1 text-sm text-stone-600">
                Chụp rõ bia và cảnh quanh mộ để con cháu đi lần đầu dễ nhận ra. Tối đa {MO_ANH_TOI_DA} ảnh
                {photos.length ? `, còn ${MO_ANH_TOI_DA - photos.length}` : ''}.
              </p>
            </div>
          )}
        </div>
      )}

      {viewIndex !== null && photos[viewIndex] && (
        <GravePhotoViewer
          name={member.ho_ten}
          photos={photos}
          urls={urls}
          index={viewIndex}
          onIndex={setViewIndex}
          onClose={() => setViewIndex(null)}
          onDelete={canPhoto && onRemovePhoto ? (p) => void removePhoto(p) : undefined}
        />
      )}

      {editing && (
        <div className="space-y-3">
          <div>
            <label htmlFor={ids.noi} className="block text-base font-semibold text-stone-800">
              Nơi an táng
            </label>
            <input
              id={ids.noi}
              value={noi}
              maxLength={300}
              onChange={(e) => setNoi(e.target.value)}
              placeholder="Ví dụ: Nghĩa trang thôn Đông, xã Yên Phú"
              className="mt-1 w-full px-3 py-2 rounded-lg border border-stone-300 text-base"
            />
          </div>
          <div>
            <label htmlFor={ids.viTri} className="block text-base font-semibold text-stone-800">
              Vị trí trên bản đồ
            </label>
            <input
              id={ids.viTri}
              value={viTri}
              maxLength={500}
              inputMode="url"
              onChange={(e) => setViTri(e.target.value)}
              placeholder="Tọa độ, hoặc đường dẫn chép từ Google Maps"
              className="mt-1 w-full px-3 py-2 rounded-lg border border-stone-300 text-base"
            />
            <p className="mt-1 text-sm text-stone-600">
              Đang đứng ở mộ thì bấm nút dưới để lấy vị trí của điện thoại.
            </p>
            <button
              type="button"
              onClick={locate}
              disabled={locating}
              className="mt-1 min-h-11 px-3 py-2 rounded-xl border border-stone-300 bg-stone-50 hover:bg-stone-100 disabled:opacity-60 text-stone-900 text-base font-bold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <LocateFixed className="w-4 h-4" /> {locating ? 'Đang lấy vị trí…' : 'Lấy vị trí của tôi'}
            </button>
          </div>
          <div>
            <label htmlFor={ids.ghiChu} className="block text-base font-semibold text-stone-800">
              Ghi chú (đường đi, hàng, hướng mộ…)
            </label>
            <textarea
              id={ids.ghiChu}
              value={ghiChu}
              maxLength={1000}
              rows={3}
              onChange={(e) => setGhiChu(e.target.value)}
              className="mt-1 w-full px-3 py-2 rounded-lg border border-stone-300 text-base"
            />
          </div>
          {error && (
            <p role="alert" className="text-base text-red-800 font-semibold">
              {error}
            </p>
          )}
          <p className="text-sm text-stone-600">
            {photos.length
              ? 'Để trống cả ba ô rồi bấm Lưu là xóa phần chữ; ảnh mộ vẫn giữ.'
              : 'Để trống cả ba ô rồi bấm Lưu là xóa thông tin mộ phần.'}
          </p>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => void save()}
              disabled={saving}
              className="min-h-11 px-4 py-2 rounded-xl bg-red-800 hover:bg-red-900 disabled:opacity-60 text-white text-base font-bold cursor-pointer"
            >
              {saving ? 'Đang lưu…' : 'Lưu mộ phần'}
            </button>
            <button
              type="button"
              onClick={() => setEditing(false)}
              disabled={saving}
              className="min-h-11 px-4 py-2 rounded-xl border border-stone-300 bg-white hover:bg-stone-50 text-stone-800 text-base font-bold cursor-pointer"
            >
              Hủy
            </button>
          </div>
        </div>
      )}
    </section>
  );
}

/** Xem ảnh mộ cỡ lớn: vuốt hoặc phím mũi tên để chuyển ảnh. */
function GravePhotoViewer({
  name,
  photos,
  urls,
  index,
  onIndex,
  onClose,
  onDelete,
}: {
  name: string;
  photos: string[];
  urls: Map<string, string>;
  index: number;
  onIndex: (i: number) => void;
  onClose: () => void;
  onDelete?: (path: string) => void;
}) {
  const dialogProps = useDialog(true, { onClose, closeOnEsc: true, label: `Ảnh mộ ${name}` });
  const touchX = useRef<number | null>(null);
  const go = (step: number) => {
    const next = index + step;
    if (next >= 0 && next < photos.length) onIndex(next);
  };
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'ArrowLeft') go(-1);
      else if (e.key === 'ArrowRight') go(1);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });
  const path = photos[index];
  const src = urls.get(path) ?? '';
  const navBtn =
    'w-12 h-12 flex items-center justify-center rounded-xl bg-white/15 hover:bg-white/30 disabled:opacity-30 cursor-pointer';

  return (
    <div className="fixed inset-0 z-[70] bg-black/90 flex flex-col" onClick={onClose}>
      <div {...dialogProps} className="flex-1 min-h-0 flex flex-col outline-none">
        <div className="flex items-center justify-between gap-2 px-3 py-2 text-amber-50" onClick={(e) => e.stopPropagation()}>
          <span className="text-sm font-semibold">
            Mộ {name} • Ảnh {index + 1} / {photos.length}
          </span>
          <button type="button" aria-label="Đóng" onClick={onClose} className={navBtn}>
            <X className="w-7 h-7" />
          </button>
        </div>
        <div
          className="flex-1 min-h-0 flex items-center justify-center px-2"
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
              alt={`Ảnh mộ ${name}`}
              className="max-w-full max-h-full object-contain"
              onClick={(e) => e.stopPropagation()}
            />
          ) : (
            <p className="text-amber-50 text-base">Đang tải ảnh…</p>
          )}
        </div>
        <div className="flex items-center justify-center gap-3 px-3 py-3" onClick={(e) => e.stopPropagation()}>
          <button type="button" aria-label="Ảnh trước" onClick={() => go(-1)} disabled={index === 0} className={`${navBtn} text-amber-50`}>
            <ChevronLeft className="w-7 h-7" />
          </button>
          {onDelete && (
            <button
              type="button"
              onClick={() => onDelete(path)}
              className="min-h-12 px-4 rounded-xl bg-red-800 hover:bg-red-900 text-white text-base font-bold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Trash2 className="w-5 h-5" /> Xóa ảnh
            </button>
          )}
          <button
            type="button"
            aria-label="Ảnh sau"
            onClick={() => go(1)}
            disabled={index >= photos.length - 1}
            className={`${navBtn} text-amber-50`}
          >
            <ChevronRight className="w-7 h-7" />
          </button>
        </div>
      </div>
    </div>
  );
}
