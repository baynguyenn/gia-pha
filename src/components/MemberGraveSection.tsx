import { useId, useState } from 'react';
import { LocateFixed, MapPin, Navigation, Pencil } from 'lucide-react';
import type { Member } from '../types/genealogy';
import {
  directionsUrl,
  formatCoords,
  isDeceased,
  mapUrl,
  viTriError,
  type MemberGrave,
} from '../utils/moPhan';

interface Props {
  member: Member;
  grave: MemberGrave | undefined;
  /** Admin, hoặc trưởng chi với người trong chi. */
  canEdit: boolean;
  onSave: (memberId: string, noiAnTang: string, viTri: string, ghiChu: string) => Promise<void>;
  showToast?: (message: string, tone?: 'success' | 'error' | 'info') => void;
}

function formatTime(iso: string): string {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? '' : d.toLocaleDateString('vi-VN');
}

/** Mục "Mộ phần" trong hồ sơ người đã mất: nơi an táng, bản đồ, ghi chú đường đi. */
export function MemberGraveSection({ member, grave, canEdit, onSave, showToast }: Props) {
  const [editing, setEditing] = useState(false);
  const [noi, setNoi] = useState('');
  const [viTri, setViTri] = useState('');
  const [ghiChu, setGhiChu] = useState('');
  const [saving, setSaving] = useState(false);
  const [locating, setLocating] = useState(false);
  const [error, setError] = useState('');
  const ids = { noi: useId(), viTri: useId(), ghiChu: useId() };

  if (!isDeceased(member)) return null;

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
            <Pencil className="w-4 h-4" /> {grave ? 'Sửa mộ phần' : 'Thêm mộ phần'}
          </button>
        )}
      </div>

      {!editing && grave && (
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

      {!editing && !grave && (
        <p className="text-base text-stone-600">
          Chưa có thông tin mộ phần.
          {!canEdit && ' Ai biết nơi an táng thì báo trưởng chi hoặc Admin bổ sung.'}
        </p>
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
          <p className="text-sm text-stone-600">Để trống cả ba ô rồi bấm Lưu là xóa thông tin mộ phần.</p>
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
