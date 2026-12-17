// Tab "Chờ xác nhận": trưởng chi / thủ quỹ / Admin xử lý các lần thành viên tự báo đã đóng.
import { useState } from 'react';
import { Check, FileCheck2, X } from 'lucide-react';
import type { XuLyBaoInput } from '../../lib/quyHo';
import {
  HINH_THUC_LABELS,
  LOAI_PHIEU_LABELS,
  TRANG_THAI_BAO_LABELS,
  conThieu,
  formatNgay,
  formatThoiDiem,
  formatVnd,
  groupDigits,
  parseVnd,
  tachTienThu,
  type QuyBao,
  type QuyDong,
  type QuyPhieu,
  type QuyXemDot,
} from '../../utils/quyHo';
import { Field, MoneyInput, btnPrimary, btnSecondary, btnSmall, errText, inputCls } from './ui';

type Mo = 'ghi' | 'da_co' | 'tu_choi' | null;

function ThongTinBao({ b, dong }: { b: QuyBao; dong: QuyDong | undefined }) {
  return (
    <>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <span className="font-bold text-stone-900">{b.ho_ten}</span>
        <span className="font-bold text-red-800">{formatVnd(b.so_tien)}</span>
        <span className="text-stone-600">
          {HINH_THUC_LABELS[b.hinh_thuc]} · {formatNgay(b.ngay)}
        </span>
      </div>
      {b.ghi_chu && <p className="text-sm text-stone-700 mt-1">Ghi chú: {b.ghi_chu}</p>}
      <p className="text-xs text-stone-500 mt-1">
        Người báo: {b.nguoi_bao_ten || '—'}
        {b.created_at ? ` · ${formatThoiDiem(b.created_at)}` : ''}
      </p>
      <p className="text-sm text-stone-700 mt-1">
        {dong
          ? `Phải thu ${formatVnd(dong.phai_thu)} · đã đóng ${formatVnd(dong.da_dong)} · còn thiếu ${formatVnd(conThieu(dong))}`
          : 'Người này không có trong danh sách phải thu của đợt.'}
      </p>
    </>
  );
}

function FormGhi({ b, dong, onXuLy, onDong }: { b: QuyBao; dong: QuyDong | undefined; onXuLy: (x: XuLyBaoInput) => Promise<void>; onDong: () => void }) {
  const t = dong ? tachTienThu(b.so_tien, conThieu(dong)) : { dinh: 0, congDuc: b.so_tien };
  const [dinh, setDinh] = useState(t.dinh > 0 ? groupDigits(t.dinh) : '');
  const [cd, setCd] = useState(t.congDuc > 0 ? groupDigits(t.congDuc) : '');
  const [ngay, setNgay] = useState(b.ngay);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');

  async function submit() {
    const d = parseVnd(dinh);
    const c = parseVnd(cd);
    if (d + c <= 0) return setErr('Tổng tiền phải lớn hơn 0.');
    if (!ngay) return setErr('Chọn ngày.');
    setBusy(true);
    setErr('');
    try {
      await onXuLy({ baoId: b.id, hanhDong: 'ghi', soTienDinh: d, soTienCongDuc: c, ngay });
      onDong();
    } catch (e) {
      setErr(errText(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="mt-2 rounded-lg border border-stone-200 bg-stone-50 p-3 space-y-3">
      <div className="flex flex-wrap gap-3 items-end">
        <Field text="Tiền suất">
          <MoneyInput value={dinh} onChange={setDinh} ariaLabel="Tiền suất" />
        </Field>
        <Field text="Công đức">
          <MoneyInput value={cd} onChange={setCd} ariaLabel="Công đức" />
        </Field>
        <Field text="Ngày">
          <input type="date" value={ngay} onChange={(e) => setNgay(e.target.value)} className={inputCls} />
        </Field>
      </div>
      <p className="text-sm text-stone-600">Tổng: {formatVnd(parseVnd(dinh) + parseVnd(cd))}</p>
      {err && <p role="alert" className="text-rose-700 font-semibold">{err}</p>}
      <div className="flex gap-2">
        <button type="button" onClick={() => void submit()} disabled={busy} className={btnPrimary}>
          <Check size={16} aria-hidden="true" /> {busy ? 'Đang ghi...' : 'Ghi phiếu'}
        </button>
        <button type="button" onClick={onDong} disabled={busy} className={btnSecondary}>Hủy</button>
      </div>
    </div>
  );
}

function FormDaCo({ b, phieu, onXuLy, onDong }: { b: QuyBao; phieu: QuyPhieu[]; onXuLy: (x: XuLyBaoInput) => Promise<void>; onDong: () => void }) {
  const [phieuId, setPhieuId] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');

  async function submit() {
    if (!phieuId) return setErr('Chọn phiếu đã ghi.');
    setBusy(true);
    setErr('');
    try {
      await onXuLy({ baoId: b.id, hanhDong: 'da_co', phieuId });
      onDong();
    } catch (e) {
      setErr(errText(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="mt-2 rounded-lg border border-stone-200 bg-stone-50 p-3 space-y-3">
      <Field text="Chọn phiếu đã ghi cho khoản này">
        <select value={phieuId} onChange={(e) => setPhieuId(e.target.value)} className={`${inputCls} w-full`}>
          <option value="">— Chọn phiếu —</option>
          {phieu.map((p) => (
            <option key={p.id} value={p.id}>
              {`#${p.so_phieu} · ${LOAI_PHIEU_LABELS[p.loai]} · ${formatVnd(p.so_tien)} · ${formatNgay(p.ngay_thu)} · ${HINH_THUC_LABELS[p.hinh_thuc]}`}
              {p.so_tien === b.so_tien ? ' (khớp số tiền)' : ''}
            </option>
          ))}
        </select>
      </Field>
      {err && <p role="alert" className="text-rose-700 font-semibold">{err}</p>}
      <div className="flex gap-2">
        <button type="button" onClick={() => void submit()} disabled={busy} className={btnPrimary}>
          <FileCheck2 size={16} aria-hidden="true" /> {busy ? 'Đang lưu...' : 'Xác nhận đã có phiếu'}
        </button>
        <button type="button" onClick={onDong} disabled={busy} className={btnSecondary}>Hủy</button>
      </div>
    </div>
  );
}

function FormTuChoi({ b, onXuLy, onDong }: { b: QuyBao; onXuLy: (x: XuLyBaoInput) => Promise<void>; onDong: () => void }) {
  const [lyDo, setLyDo] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');

  async function submit() {
    const ly = lyDo.trim();
    if (!ly) return setErr('Nhập lý do không xác nhận.');
    setBusy(true);
    setErr('');
    try {
      await onXuLy({ baoId: b.id, hanhDong: 'tu_choi', lyDo: ly });
      onDong();
    } catch (e) {
      setErr(errText(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="mt-2 rounded-lg border border-stone-200 bg-stone-50 p-3 space-y-3">
      <Field text="Lý do không xác nhận">
        <input
          value={lyDo}
          maxLength={200}
          onChange={(e) => setLyDo(e.target.value)}
          placeholder="Ví dụ: chưa thấy tiền về tài khoản quỹ"
          className={`${inputCls} w-full`}
        />
      </Field>
      {err && <p role="alert" className="text-rose-700 font-semibold">{err}</p>}
      <div className="flex gap-2">
        <button type="button" onClick={() => void submit()} disabled={busy} className={btnPrimary}>
          <X size={16} aria-hidden="true" /> {busy ? 'Đang lưu...' : 'Không xác nhận'}
        </button>
        <button type="button" onClick={onDong} disabled={busy} className={btnSecondary}>Hủy</button>
      </div>
    </div>
  );
}

function BaoCho({ b, view, canAct, onXuLy }: { b: QuyBao; view: QuyXemDot; canAct: boolean; onXuLy: (x: XuLyBaoInput) => Promise<void> }) {
  const [mo, setMo] = useState<Mo>(null);
  const dong = view.dong.find((d) => d.member_id === b.member_id);
  const phieu = view.phieu.filter((p) => p.member_id === b.member_id && !p.huy);
  const toggle = (m: Exclude<Mo, null>) => setMo((cur) => (cur === m ? null : m));
  const dongForm = () => setMo(null);

  return (
    <li className="rounded-lg border border-amber-200 bg-white px-3 py-2">
      <ThongTinBao b={b} dong={dong} />
      {canAct && (
        <>
          <div className="flex flex-wrap gap-2 mt-2">
            <button type="button" onClick={() => toggle('ghi')} className={btnSmall}>Ghi phiếu</button>
            <button
              type="button"
              onClick={() => toggle('da_co')}
              disabled={phieu.length === 0}
              title={phieu.length === 0 ? 'Người này chưa có phiếu nào' : undefined}
              className={btnSmall}
            >
              Đã có phiếu
            </button>
            <button type="button" onClick={() => toggle('tu_choi')} className={btnSmall}>Không xác nhận</button>
          </div>
          {mo === 'ghi' && <FormGhi b={b} dong={dong} onXuLy={onXuLy} onDong={dongForm} />}
          {mo === 'da_co' && <FormDaCo b={b} phieu={phieu} onXuLy={onXuLy} onDong={dongForm} />}
          {mo === 'tu_choi' && <FormTuChoi b={b} onXuLy={onXuLy} onDong={dongForm} />}
        </>
      )}
    </li>
  );
}

export function ChoXacNhanTab({
  view,
  canActOn,
  onXuLy,
}: {
  view: QuyXemDot;
  canActOn: (memberId: string) => boolean;
  onXuLy: (x: XuLyBaoInput) => Promise<void>;
}) {
  const cho = view.bao.filter((b) => b.trang_thai === 'cho');
  const daXuLy = view.bao.filter((b) => b.trang_thai === 'da_ghi' || b.trang_thai === 'tu_choi');
  const dotMo = view.dot.trang_thai === 'mo';

  return (
    <div className="space-y-4">
      <p className="text-stone-700">
        Thành viên tự báo đã chuyển khoản hoặc đã đưa tiền. Kiểm tra tài khoản quỹ (hoặc tiền đã nhận) rồi xác nhận. Nếu
        đã ghi phiếu cho khoản này (ghi tay hoặc từ sao kê) thì chọn 'Đã có phiếu' để không ghi trùng.
      </p>
      <section>
        <h3 className="font-bold text-stone-900 mb-2">Đang chờ ({cho.length})</h3>
        {cho.length === 0 ? (
          <p className="text-stone-500">Không có lần báo nào đang chờ.</p>
        ) : (
          <ul className="space-y-2">
            {cho.map((b) => (
              <BaoCho key={b.id} b={b} view={view} canAct={dotMo && canActOn(b.member_id)} onXuLy={onXuLy} />
            ))}
          </ul>
        )}
      </section>
      {daXuLy.length > 0 && (
        <details className="rounded-lg border border-stone-200 bg-stone-50 px-3 py-2">
          <summary className="font-bold text-stone-800 cursor-pointer">Đã xử lý ({daXuLy.length})</summary>
          <ul className="space-y-2 mt-2">
            {daXuLy.map((b) => (
              <li key={b.id} className="rounded-lg border border-stone-200 bg-white px-3 py-2">
                <ThongTinBao b={b} dong={view.dong.find((d) => d.member_id === b.member_id)} />
                <p className="text-sm font-semibold mt-1">
                  {TRANG_THAI_BAO_LABELS[b.trang_thai]}
                  {b.trang_thai === 'tu_choi' && b.ly_do ? `: ${b.ly_do}` : ''}
                </p>
                {b.xu_ly_boi_ten && (
                  <p className="text-xs text-stone-500">
                    Xử lý bởi {b.xu_ly_boi_ten}
                    {b.xu_ly_luc ? ` lúc ${formatThoiDiem(b.xu_ly_luc)}` : ''}
                  </p>
                )}
              </li>
            ))}
          </ul>
        </details>
      )}
    </div>
  );
}
