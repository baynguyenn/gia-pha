// Thành viên tự báo "đã đóng" và danh sách các lần báo.
import { useState } from 'react';
import { Send, Undo2 } from 'lucide-react';
import {
  HINH_THUC_LABELS,
  TRANG_THAI_BAO_LABELS,
  conThieu,
  formatNgay,
  formatThoiDiem,
  formatVnd,
  groupDigits,
  parseVnd,
  todayIso,
  type HinhThuc,
  type QuyBao,
  type QuyDong,
  type TrangThaiBao,
} from '../../utils/quyHo';
import { Field, HinhThucPicker, MoneyInput, btnPrimary, btnSecondary, btnSmall, errText, inputCls } from './ui';

export function BaoDongForm({
  dong,
  onSubmit,
  onCancel,
}: {
  dong: QuyDong;
  onSubmit: (x: { soTien: number; hinhThuc: HinhThuc; ngay: string; ghiChu: string }) => Promise<void>;
  onCancel: () => void;
}) {
  const thieu = conThieu(dong);
  const [soTien, setSoTien] = useState(thieu > 0 ? groupDigits(thieu) : '');
  const [hinhThuc, setHinhThuc] = useState<HinhThuc>('chuyen_khoan');
  const [ngay, setNgay] = useState(todayIso());
  const [ghiChu, setGhiChu] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');

  async function submit() {
    const n = parseVnd(soTien);
    if (n <= 0) return setErr('Số tiền phải lớn hơn 0.');
    if (!ngay) return setErr('Chọn ngày đã đóng.');
    setBusy(true);
    setErr('');
    try {
      await onSubmit({ soTien: n, hinhThuc, ngay, ghiChu: ghiChu.trim() });
    } catch (e) {
      setErr(errText(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="rounded-xl border border-amber-200 bg-amber-50/60 p-3 space-y-3">
      <h4 className="font-bold text-stone-900">Báo đã đóng cho {dong.ho_ten}</h4>
      <p className="text-sm text-stone-600">
        Trưởng chi hoặc thủ quỹ sẽ kiểm tra rồi xác nhận. Sau khi xác nhận mới tính là đã đóng.
      </p>
      <div className="flex flex-wrap gap-3 items-end">
        <Field text="Số tiền">
          <MoneyInput value={soTien} onChange={setSoTien} ariaLabel="Số tiền đã đóng" />
        </Field>
        <div>
          <span className="block text-xs font-bold text-stone-600 mb-1">Hình thức</span>
          <HinhThucPicker value={hinhThuc} onChange={setHinhThuc} />
        </div>
        <Field text="Ngày đóng">
          <input type="date" value={ngay} max={todayIso()} onChange={(e) => setNgay(e.target.value)} className={inputCls} />
        </Field>
      </div>
      <Field text="Ghi chú (không bắt buộc)">
        <input
          value={ghiChu}
          maxLength={500}
          onChange={(e) => setGhiChu(e.target.value)}
          placeholder="Ví dụ: chuyển từ tài khoản của con trai"
          className={`${inputCls} w-full`}
        />
      </Field>
      {err && (
        <p role="alert" className="text-rose-700 font-semibold">
          {err}
        </p>
      )}
      <div className="flex gap-2">
        <button type="button" onClick={() => void submit()} disabled={busy} className={btnPrimary}>
          <Send size={16} aria-hidden="true" /> {busy ? 'Đang gửi...' : 'Gửi báo'}
        </button>
        <button type="button" onClick={onCancel} disabled={busy} className={btnSecondary}>
          Hủy
        </button>
      </div>
    </div>
  );
}

const BAO_CLS: Record<TrangThaiBao, string> = {
  cho: 'bg-amber-100 text-amber-900 border-amber-200',
  da_ghi: 'bg-emerald-100 text-emerald-800 border-emerald-200',
  tu_choi: 'bg-rose-100 text-rose-800 border-rose-200',
  rut: 'bg-stone-100 text-stone-600 border-stone-200',
};

export function BaoItem({ b, onRut }: { b: QuyBao; onRut: ((id: string) => Promise<void>) | null }) {
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');

  async function rut() {
    if (!onRut) return;
    if (!window.confirm('Rút lại lần báo này?')) return;
    setBusy(true);
    setErr('');
    try {
      await onRut(b.id);
    } catch (e) {
      setErr(errText(e));
    } finally {
      setBusy(false);
    }
  }

  const xuLy = b.xu_ly_boi_ten ? `Xử lý bởi ${b.xu_ly_boi_ten}${b.xu_ly_luc ? ` lúc ${formatThoiDiem(b.xu_ly_luc)}` : ''}` : '';
  return (
    <li className="rounded-lg border border-stone-200 bg-white px-3 py-2">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <span className="font-bold text-stone-900">{b.ho_ten}</span>
        <span className="font-bold text-red-800">{formatVnd(b.so_tien)}</span>
        <span className="text-stone-600">
          {HINH_THUC_LABELS[b.hinh_thuc]} · {formatNgay(b.ngay)}
        </span>
        <span className={`text-xs font-bold px-2 py-0.5 rounded-full border ${BAO_CLS[b.trang_thai]}`}>
          {TRANG_THAI_BAO_LABELS[b.trang_thai]}
        </span>
        {onRut && b.cua_toi && b.trang_thai === 'cho' && (
          <button type="button" onClick={() => void rut()} disabled={busy} className={`${btnSmall} ml-auto`}>
            <Undo2 size={14} aria-hidden="true" /> Rút lại
          </button>
        )}
      </div>
      {b.ghi_chu && <p className="text-sm text-stone-700 mt-1">Ghi chú: {b.ghi_chu}</p>}
      <p className="text-xs text-stone-500 mt-1">
        Người báo: {b.nguoi_bao_ten || '—'}
        {b.created_at ? ` · ${formatThoiDiem(b.created_at)}` : ''}
      </p>
      {b.trang_thai === 'tu_choi' && b.ly_do && <p className="text-sm text-rose-700 mt-1">Lý do không xác nhận: {b.ly_do}</p>}
      {xuLy && <p className="text-xs text-stone-500 mt-0.5">{xuLy}</p>}
      {err && (
        <p role="alert" className="text-rose-700 text-sm font-semibold mt-1">
          {err}
        </p>
      )}
    </li>
  );
}

export function BaoList({ bao, onRut }: { bao: QuyBao[]; onRut: ((id: string) => Promise<void>) | null }) {
  if (bao.length === 0) return <p className="text-stone-500">Chưa có lần báo nào.</p>;
  return (
    <ul className="space-y-2">
      {bao.map((b) => (
        <BaoItem key={b.id} b={b} onRut={onRut} />
      ))}
    </ul>
  );
}
