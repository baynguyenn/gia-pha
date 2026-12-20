// Cài đặt quỹ (chỉ Admin): tài khoản nhận tiền, số dư đầu, thủ quỹ.
import { useCallback, useEffect, useMemo, useState } from 'react';
import { X } from 'lucide-react';
import type { QuyApi } from '../../lib/quyHo';
import { NGAN_HANG, kiemTaiKhoan } from '../../utils/vietQr';
import { qrSvg } from '../../utils/qrSvg';
import {
  chuoiVietQr,
  formatThoiDiem,
  groupDigits,
  parseVnd,
  taiKhoanQuy,
  type QuyCaiDat,
  type QuyTaiKhoan,
} from '../../utils/quyHo';
import { Field, MoneyInput, btnPrimary, btnSecondary, errText, inputCls, type ShowToast } from './ui';

const VAI_TRO: Record<string, string> = { admin: 'Admin', truong_chi: 'Trưởng chi', member: 'Thành viên' };

function foldLower(s: string): string {
  return s
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[đð]/g, 'd')
    .replace(/[ĐÐ]/g, 'D')
    .toLowerCase();
}

export function CaiDatQuy({
  api,
  showToast,
  onClose,
  onSaved,
}: {
  api: Pick<QuyApi, 'layCaiDat' | 'luuCaiDat' | 'dsTaiKhoan' | 'datThuQuy'>;
  showToast: ShowToast;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [caiDat, setCaiDat] = useState<QuyCaiDat | null>(null);
  const [taiKhoan, setTaiKhoan] = useState<QuyTaiKhoan[]>([]);

  const [bin, setBin] = useState('');
  const [stk, setStk] = useState('');
  const [chuTk, setChuTk] = useState('');
  const [soDu, setSoDu] = useState('');
  const [am, setAm] = useState(false);
  const [ngaySoDu, setNgaySoDu] = useState('');
  const [ghiChuSoDu, setGhiChuSoDu] = useState('');
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState('');

  const [loc, setLoc] = useState('');
  const [busyUser, setBusyUser] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setLoadError('');
    try {
      const [c, ds] = await Promise.all([api.layCaiDat(), api.dsTaiKhoan()]);
      setCaiDat(c);
      setTaiKhoan(ds);
      setBin(c.ngan_hang_bin);
      setStk(c.so_tai_khoan);
      setChuTk(c.chu_tai_khoan);
      setSoDu(c.so_du_dau ? groupDigits(Math.abs(c.so_du_dau)) : '');
      setAm(c.so_du_dau < 0);
      setNgaySoDu(c.ngay_so_du_dau);
      setGhiChuSoDu(c.ghi_chu_so_du);
    } catch (e) {
      setLoadError(errText(e));
    } finally {
      setLoading(false);
    }
  }, [api]);

  useEffect(() => {
    void load();
  }, [load]);

  const stkChuan = stk.replace(/\s+/g, '').toUpperCase();
  const loiTaiKhoan = useMemo(() => {
    if (!bin && !stkChuan) return '';
    if (!bin) return 'Chọn ngân hàng.';
    if (!stkChuan) return 'Nhập số tài khoản.';
    return kiemTaiKhoan(bin, stkChuan);
  }, [bin, stkChuan]);
  const nganHang = NGAN_HANG.find((n) => n.bin === bin);

  const qr = useMemo(() => {
    if (!bin || !stkChuan || loiTaiKhoan) return null;
    const text = chuoiVietQr(
      taiKhoanQuy({ ngan_hang_bin: bin, ngan_hang_ten: nganHang?.ten ?? '', so_tai_khoan: stkChuan, chu_tai_khoan: chuTk }),
      0,
      'KIEM TRA',
    );
    if (!text) return null;
    try {
      return qrSvg(text, { margin: 2 });
    } catch {
      return null;
    }
  }, [bin, stkChuan, loiTaiKhoan, nganHang, chuTk]);

  const luu = async () => {
    if (loiTaiKhoan) return setSaveError(loiTaiKhoan);
    const tien = parseVnd(soDu);
    setSaving(true);
    setSaveError('');
    try {
      await api.luuCaiDat({
        ngan_hang_bin: bin,
        ngan_hang_ten: bin ? (nganHang?.ten ?? '') : '',
        so_tai_khoan: bin ? stkChuan : '',
        chu_tai_khoan: chuTk.trim(),
        so_du_dau: am ? -tien : tien,
        ngay_so_du_dau: ngaySoDu,
        ghi_chu_so_du: ghiChuSoDu.trim(),
      });
      showToast('Đã lưu cài đặt quỹ.', 'success');
      onSaved();
    } catch (e) {
      const m = errText(e);
      setSaveError(m);
      showToast(m, 'error');
    } finally {
      setSaving(false);
    }
  };

  const doiThuQuy = async (t: QuyTaiKhoan) => {
    setBusyUser(t.user_id);
    try {
      await api.datThuQuy(t.user_id, !t.la_thu_quy);
      setTaiKhoan(await api.dsTaiKhoan());
      showToast(t.la_thu_quy ? 'Đã bỏ thủ quỹ.' : 'Đã đặt làm thủ quỹ.', 'success');
    } catch (e) {
      showToast(errText(e), 'error');
    } finally {
      setBusyUser('');
    }
  };

  const dsLoc = useMemo(() => {
    const q = foldLower(loc.trim());
    if (!q) return taiKhoan;
    return taiKhoan.filter((t) => foldLower(`${t.ho_ten} ${t.email} ${t.ten_dang_nhap}`).includes(q));
  }, [taiKhoan, loc]);

  return (
    <div className="rounded-xl border border-stone-300 bg-white p-4 space-y-5">
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-lg font-extrabold text-stone-900">Cài đặt quỹ</h3>
        <button
          type="button"
          aria-label="Đóng cài đặt quỹ"
          onClick={onClose}
          className="w-9 h-9 flex items-center justify-center rounded-lg hover:bg-stone-100 cursor-pointer"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      {loading && <p className="text-stone-600">Đang tải…</p>}
      {!loading && loadError && (
        <div className="space-y-2">
          <p className="text-rose-700 font-semibold">{loadError}</p>
          <button type="button" onClick={() => void load()} className={btnSecondary}>
            Tải lại
          </button>
        </div>
      )}

      {!loading && !loadError && caiDat && (
        <>
          <section className="space-y-3">
            <h4 className="font-bold text-stone-900">Tài khoản nhận tiền</h4>
            <div className="flex flex-wrap gap-3">
              <Field text="Ngân hàng" className="min-w-56">
                <select value={bin} onChange={(e) => setBin(e.target.value)} className={`${inputCls} w-full`}>
                  <option value="">— Chưa đặt —</option>
                  {NGAN_HANG.map((n) => (
                    <option key={n.bin} value={n.bin}>
                      {`${n.ten} (${n.ma})`}
                    </option>
                  ))}
                </select>
              </Field>
              <Field text="Số tài khoản" className="min-w-48">
                <input value={stk} onChange={(e) => setStk(e.target.value)} inputMode="text" autoComplete="off" className={`${inputCls} w-full`} />
              </Field>
            </div>
            <Field text="Chủ tài khoản">
              <input value={chuTk} onChange={(e) => setChuTk(e.target.value)} autoComplete="off" className={`${inputCls} w-full max-w-md`} />
              <span className="block text-xs text-stone-500 mt-1">Ghi đúng tên chủ tài khoản như ngân hàng in, viết hoa không dấu.</span>
            </Field>
            {loiTaiKhoan && <p className="text-rose-700 font-semibold">{loiTaiKhoan}</p>}
            {qr && (
              <div className="flex items-center gap-3">
                <svg
                  viewBox={`0 0 ${qr.size} ${qr.size}`}
                  shapeRendering="crispEdges"
                  width={140}
                  height={140}
                  role="img"
                  aria-label="Mã QR thử"
                  className="border border-stone-200 rounded-lg shrink-0"
                >
                  <rect width={qr.size} height={qr.size} fill="#fff" />
                  <path d={qr.path} fill="#000" />
                </svg>
                <p className="text-sm text-stone-700">Quét thử bằng app ngân hàng để chắc tên chủ tài khoản đúng.</p>
              </div>
            )}
          </section>

          <section className="space-y-3">
            <h4 className="font-bold text-stone-900">Số dư đầu</h4>
            <p className="text-sm text-stone-600">Số tiền quỹ đang có trước đợt thu đầu tiên ghi trên app (ví dụ chuyển từ sổ giấy).</p>
            <div className="flex flex-wrap items-end gap-3">
              <Field text="Số tiền">
                <MoneyInput value={soDu} onChange={setSoDu} ariaLabel="Số dư đầu" />
              </Field>
              <label className="flex items-center gap-2 pb-2 cursor-pointer">
                <input type="checkbox" checked={am} onChange={(e) => setAm(e.target.checked)} />
                Số âm (quỹ đang nợ)
              </label>
              <Field text="Tính đến ngày (không bắt buộc)">
                <input type="date" value={ngaySoDu} onChange={(e) => setNgaySoDu(e.target.value)} className={inputCls} />
              </Field>
            </div>
            <Field text="Ghi chú">
              <textarea value={ghiChuSoDu} onChange={(e) => setGhiChuSoDu(e.target.value)} rows={2} className={`${inputCls} w-full`} />
            </Field>
            {caiDat.updated_by_ten && (
              <p className="text-xs text-stone-500">
                Sửa lần cuối bởi {caiDat.updated_by_ten}
                {caiDat.updated_at && ` lúc ${formatThoiDiem(caiDat.updated_at)}`}
              </p>
            )}
            {saveError && <p className="text-rose-700 font-semibold">{saveError}</p>}
            <button type="button" onClick={luu} disabled={saving} className={btnPrimary}>
              {saving ? 'Đang lưu…' : 'Lưu cài đặt'}
            </button>
          </section>

          <section className="space-y-3">
            <h4 className="font-bold text-stone-900">Thủ quỹ</h4>
            <p className="text-sm text-stone-600">
              Thủ quỹ được ghi thu cho mọi chi, ghi / hủy phiếu chi, ghi từ sao kê, xác nhận các lần báo đóng; không sửa đợt thu, không công bố báo cáo.
            </p>
            <input
              aria-label="Lọc tài khoản theo tên hoặc email"
              value={loc}
              onChange={(e) => setLoc(e.target.value)}
              placeholder="Lọc theo tên hoặc email"
              className={`${inputCls} w-full max-w-md`}
            />
            {dsLoc.length === 0 ? (
              <p className="text-stone-500">Không có tài khoản nào khớp.</p>
            ) : (
              <ul className="rounded-lg border border-stone-200 divide-y divide-stone-100 max-h-80 overflow-y-auto">
                {dsLoc.map((t) => (
                  <li key={t.user_id} className="flex items-center justify-between gap-2 px-3 py-2 flex-wrap">
                    <div className="min-w-0">
                      <div className="font-semibold text-stone-900">
                        {t.ho_ten || t.ten_dang_nhap || t.email}
                        {t.la_thu_quy && (
                          <span className="ml-2 px-2 py-0.5 rounded-full border border-amber-300 bg-amber-100 text-amber-900 text-xs font-bold">Thủ quỹ</span>
                        )}
                      </div>
                      <div className="text-xs text-stone-600">
                        {t.ten_dang_nhap ? `Tên đăng nhập: ${t.ten_dang_nhap}` : t.email} · {VAI_TRO[t.role] ?? t.role}
                        {t.member_ho_ten && <> · trên cây: {t.member_ho_ten}</>}
                      </div>
                    </div>
                    <button type="button" disabled={busyUser === t.user_id} onClick={() => doiThuQuy(t)} className={btnSecondary}>
                      {t.la_thu_quy ? 'Bỏ thủ quỹ' : 'Đặt làm thủ quỹ'}
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </>
      )}
    </div>
  );
}
