// Tab "Chi tiêu" của màn Quỹ họ: tổng chi, ghi phiếu chi, danh sách phiếu, hủy phiếu.
import { useMemo, useState } from 'react';
import { Ban, Plus } from 'lucide-react';
import type { GhiChiInput } from '../../lib/quyHo';
import {
  HANG_MUC_LABELS,
  HANG_MUC_LIST,
  HINH_THUC_LABELS,
  formatNgay,
  formatThoiDiem,
  formatVnd,
  parseVnd,
  todayIso,
  type HangMuc,
  type HinhThuc,
  type QuyPhieuChi,
  type QuyXemDot,
} from '../../utils/quyHo';
import { Field, HinhThucPicker, MoneyInput, btnPrimary, btnSecondary, btnSmall, errText, inputCls } from './ui';

const MAX_SO_TIEN = 1_000_000_000;

function GhiChiForm({
  onSubmit,
  onCancel,
}: {
  onSubmit: (x: Omit<GhiChiInput, 'dotId'>) => Promise<void>;
  onCancel: () => void;
}) {
  const [hangMuc, setHangMuc] = useState<HangMuc>(HANG_MUC_LIST[0]);
  const [noiDung, setNoiDung] = useState('');
  const [soTien, setSoTien] = useState('');
  const [hinhThuc, setHinhThuc] = useState<HinhThuc>('tien_mat');
  const [ngayChi, setNgayChi] = useState(todayIso());
  const [nguoiNhan, setNguoiNhan] = useState('');
  const [ghiChu, setGhiChu] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const submit = async () => {
    const nd = noiDung.trim();
    const tien = parseVnd(soTien);
    if (!nd) return setError('Cần ghi nội dung chi.');
    if (nd.length > 300) return setError('Nội dung chi dài quá (tối đa 300 ký tự).');
    if (tien <= 0) return setError('Số tiền phải lớn hơn 0.');
    if (tien > MAX_SO_TIEN) return setError('Số tiền lớn quá (tối đa 1.000.000.000 đ). Kiểm tra lại số tiền.');
    if (!ngayChi) return setError('Cần chọn ngày chi.');
    if (ngayChi > todayIso()) return setError('Ngày chi không được sau hôm nay.');
    if (nguoiNhan.trim().length > 200) return setError('Tên người nhận dài quá (tối đa 200 ký tự).');
    if (ghiChu.trim().length > 500) return setError('Ghi chú dài quá (tối đa 500 ký tự).');
    setBusy(true);
    setError('');
    try {
      await onSubmit({
        hangMuc,
        noiDung: nd,
        soTien: tien,
        hinhThuc,
        ngayChi,
        nguoiNhan: nguoiNhan.trim(),
        ghiChu: ghiChu.trim(),
      });
      setNoiDung('');
      setSoTien('');
      setNguoiNhan('');
      setGhiChu('');
      setHinhThuc('tien_mat');
      setNgayChi(todayIso());
      onCancel();
    } catch (e) {
      setError(errText(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="rounded-xl border border-amber-200 bg-amber-50/60 p-3 space-y-3">
      <h4 className="font-bold text-stone-900">Ghi phiếu chi</h4>
      <div className="flex flex-wrap gap-3 items-end">
        <Field text="Hạng mục">
          <select value={hangMuc} onChange={(e) => setHangMuc(e.target.value as HangMuc)} className={inputCls}>
            {HANG_MUC_LIST.map((h) => (
              <option key={h} value={h}>
                {HANG_MUC_LABELS[h]}
              </option>
            ))}
          </select>
        </Field>
        <Field text="Số tiền">
          <MoneyInput value={soTien} onChange={setSoTien} ariaLabel="Số tiền chi" />
        </Field>
        <div>
          <span className="block text-xs font-bold text-stone-600 mb-1">Hình thức</span>
          <HinhThucPicker value={hinhThuc} onChange={setHinhThuc} />
        </div>
        <Field text="Ngày chi">
          <input type="date" value={ngayChi} max={todayIso()} onChange={(e) => setNgayChi(e.target.value)} className={inputCls} />
        </Field>
      </div>
      <Field text="Nội dung chi (bắt buộc)">
        <input
          value={noiDung}
          maxLength={300}
          onChange={(e) => setNoiDung(e.target.value)}
          placeholder="Ví dụ: Mua hương, hoa quả cúng lễ"
          className={`${inputCls} w-full`}
        />
      </Field>
      <div className="flex flex-wrap gap-3">
        <Field text="Người nhận (không bắt buộc)" className="flex-1 min-w-48">
          <input value={nguoiNhan} maxLength={200} onChange={(e) => setNguoiNhan(e.target.value)} className={`${inputCls} w-full`} />
        </Field>
        <Field text="Ghi chú (không bắt buộc)" className="flex-1 min-w-48">
          <input value={ghiChu} maxLength={500} onChange={(e) => setGhiChu(e.target.value)} className={`${inputCls} w-full`} />
        </Field>
      </div>
      {error && <p className="text-rose-700 font-semibold">{error}</p>}
      <div className="flex flex-wrap gap-2">
        <button type="button" onClick={submit} disabled={busy} className={btnPrimary}>
          {busy ? 'Đang ghi…' : 'Ghi phiếu chi'}
        </button>
        <button type="button" onClick={onCancel} disabled={busy} className={btnSecondary}>
          Thôi
        </button>
      </div>
    </div>
  );
}

function PhieuChiItem({
  p,
  canCancel,
  onCancel,
}: {
  p: QuyPhieuChi;
  canCancel: boolean;
  onCancel: (lyDo: string) => Promise<void>;
}) {
  const [asking, setAsking] = useState(false);
  const [lyDo, setLyDo] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const submit = async () => {
    if (!lyDo.trim()) return setError('Cần ghi lý do hủy.');
    setBusy(true);
    setError('');
    try {
      await onCancel(lyDo.trim());
      setAsking(false);
      setLyDo('');
    } catch (e) {
      setError(errText(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className={`rounded-lg border px-3 py-2 ${p.huy ? 'border-stone-200 bg-stone-50 text-stone-500' : 'border-stone-200 bg-white'}`}>
      <div className="flex items-start justify-between gap-2 flex-wrap">
        <div className="min-w-0">
          <div className={`font-semibold ${p.huy ? 'line-through' : 'text-stone-900'}`}>
            <span className="text-stone-500 font-normal">#{p.so_phieu}</span> {p.noi_dung}
          </div>
          <div className="text-xs">
            {formatNgay(p.ngay_chi)}
            <span className={`ml-1 px-1.5 py-0.5 rounded-full border text-[11px] font-semibold ${p.huy ? 'border-stone-200 bg-stone-100' : 'border-amber-200 bg-amber-50 text-amber-900'}`}>
              {HANG_MUC_LABELS[p.hang_muc]}
            </span>
            {p.nguoi_nhan && <> · nhận: {p.nguoi_nhan}</>} · {HINH_THUC_LABELS[p.hinh_thuc]}
            {p.nguoi_ghi_ten && <> · ghi bởi {p.nguoi_ghi_ten}</>}
          </div>
          {p.ghi_chu && <div className="text-xs text-stone-600">{p.ghi_chu}</div>}
          {p.huy && (
            <div className="text-xs text-rose-700">
              Đã hủy{p.huy_boi_ten && ` bởi ${p.huy_boi_ten}`}
              {p.huy_luc && ` lúc ${formatThoiDiem(p.huy_luc)}`}: {p.huy_ly_do}
            </div>
          )}
        </div>
        <div className="flex items-center gap-2">
          <span className={`font-bold whitespace-nowrap ${p.huy ? 'line-through' : 'text-rose-700'}`}>{formatVnd(p.so_tien)}</span>
          {canCancel && !p.huy && !asking && (
            <button type="button" onClick={() => setAsking(true)} className={`${btnSmall} text-rose-700`}>
              <Ban className="w-3.5 h-3.5" /> Hủy
            </button>
          )}
        </div>
      </div>
      {asking && !p.huy && (
        <div className="mt-2 flex flex-wrap items-center gap-2">
          <input
            autoFocus
            aria-label="Lý do hủy phiếu chi"
            value={lyDo}
            onChange={(e) => setLyDo(e.target.value)}
            placeholder="Lý do hủy (ví dụ: ghi nhầm số tiền)"
            className={`${inputCls} flex-1 min-w-48`}
          />
          <button type="button" onClick={submit} disabled={busy} className={`${btnPrimary} bg-rose-700 hover:bg-rose-800`}>
            Hủy phiếu
          </button>
          <button type="button" onClick={() => setAsking(false)} disabled={busy} className={btnSecondary}>
            Thôi
          </button>
          {error && <p className="w-full text-rose-700 font-semibold">{error}</p>}
        </div>
      )}
    </div>
  );
}

export function ChiTieuTab({
  view,
  canWrite,
  onGhiChi,
  onHuyChi,
}: {
  view: QuyXemDot;
  canWrite: boolean;
  onGhiChi: (x: Omit<GhiChiInput, 'dotId'>) => Promise<void>;
  onHuyChi: (id: string, lyDo: string) => Promise<void>;
}) {
  const [showForm, setShowForm] = useState(false);
  const [showHuy, setShowHuy] = useState(false);

  const { tong, soPhieu, theoHangMuc } = useMemo(() => {
    const hopLe = view.phieu_chi.filter((p) => !p.huy);
    const map = new Map<HangMuc, number>();
    for (const p of hopLe) map.set(p.hang_muc, (map.get(p.hang_muc) ?? 0) + p.so_tien);
    return {
      tong: hopLe.reduce((a, p) => a + p.so_tien, 0),
      soPhieu: hopLe.length,
      theoHangMuc: HANG_MUC_LIST.filter((h) => map.has(h)).map((h) => ({ h, tien: map.get(h) ?? 0 })),
    };
  }, [view.phieu_chi]);

  const ds = showHuy ? view.phieu_chi : view.phieu_chi.filter((p) => !p.huy);
  const coHuy = view.phieu_chi.some((p) => p.huy);

  return (
    <div className="space-y-3">
      <div className="rounded-xl border border-stone-200 bg-white p-3 space-y-2">
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <div>
            <div className="text-xs font-bold text-stone-600">Tổng chi</div>
            <div className="text-xl font-extrabold text-rose-700">{formatVnd(tong)}</div>
            <div className="text-xs text-stone-600">{soPhieu} phiếu chi</div>
          </div>
          {canWrite && !showForm && (
            <button type="button" onClick={() => setShowForm(true)} className={btnPrimary}>
              <Plus className="w-4 h-4" /> Ghi phiếu chi
            </button>
          )}
        </div>
        {theoHangMuc.length > 0 && (
          <div className="flex flex-wrap gap-1.5">
            {theoHangMuc.map(({ h, tien }) => (
              <span key={h} className="px-2 py-0.5 rounded-full border border-amber-200 bg-amber-50 text-amber-900 text-xs font-semibold">
                {HANG_MUC_LABELS[h]}: {formatVnd(tien)}
              </span>
            ))}
          </div>
        )}
      </div>

      {canWrite && showForm && <GhiChiForm onSubmit={onGhiChi} onCancel={() => setShowForm(false)} />}

      {coHuy && (
        <label className="flex items-center gap-2 text-sm cursor-pointer">
          <input type="checkbox" checked={showHuy} onChange={(e) => setShowHuy(e.target.checked)} />
          Hiện cả phiếu đã hủy
        </label>
      )}

      {ds.length === 0 ? (
        <p className="text-stone-500">Chưa có phiếu chi.</p>
      ) : (
        <div className="space-y-2">
          {ds.map((p) => (
            <PhieuChiItem key={p.id} p={p} canCancel={canWrite} onCancel={(lyDo) => onHuyChi(p.id, lyDo)} />
          ))}
        </div>
      )}

      <p className="text-xs text-stone-500">Phiếu chi không sửa, không xóa: ghi nhầm thì hủy (ghi lý do) rồi ghi phiếu mới.</p>
    </div>
  );
}
