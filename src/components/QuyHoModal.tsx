// Màn Quỹ họ (docs/QUY-HO.md): đợt thu (giỗ họ...), danh sách phải thu tự
// sinh từ cây, trưởng chi ghi thu trong chi, tổng theo chi, in danh sách theo
// chi, chép tin nhắn Zalo (giai đoạn 1); phiếu chi, tồn quỹ, báo cáo, bảng
// vàng, thủ quỹ (2); mã QR chuyển khoản, ghi từ sao kê (3); thành viên tự báo
// đã đóng (4). App chỉ ghi sổ, không giữ tiền.
// Quyền do database kiểm (migration 101_quy_ho.sql); ở đây chỉ ẩn / hiện nút.
import React, { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import { useDialog } from '../hooks/useDialog';
import {
  Ban,
  BellRing,
  ClipboardCopy,
  FileSpreadsheet,
  HandCoins,
  History,
  ListChecks,
  Lock,
  MessageSquareText,
  Pencil,
  PiggyBank,
  Plus,
  Printer,
  QrCode,
  Receipt,
  RefreshCw,
  Settings,
  Trash2,
  Unlock,
  UserPlus,
  Wallet,
  X,
} from 'lucide-react';
import type { Member } from '../types/genealogy';
import { moTrangIn, quyApi as defaultApi, type QuyApi } from '../lib/quyHo';
import { memberLabel } from '../utils/branchScope';
import {
  Field,
  HinhThucPicker,
  MemberSearch,
  MoneyInput,
  STATUS_CLS,
  btnPrimary,
  btnSecondary,
  btnSmall,
  errText,
  inputCls,
} from './quy/ui';
import { BaoCaoTab } from './quy/BaoCaoTab';
import { BaoDongForm, BaoList } from './quy/BaoDongPanel';
import { CaiDatQuy } from './quy/CaiDatQuy';
import { ChiTieuTab } from './quy/ChiTieuTab';
import { ChoXacNhanTab } from './quy/ChoXacNhanTab';
import { QrChuyenKhoan } from './quy/QrChuyenKhoan';
import { SaoKeTab } from './quy/SaoKeTab';
import {
  CACH_TINH_LABELS,
  HANG_MUC_LABELS,
  HANH_DONG_LABELS,
  HINH_THUC_LABELS,
  LOAI_PHIEU_LABELS,
  TRANG_THAI_DONG_LABELS,
  chiLabel,
  chuaRoNamSinh,
  conThieu,
  formatNgay,
  formatThoiDiem,
  formatVnd,
  formatVndInput,
  groupDigits,
  htmlInDanhSach,
  locDong,
  noiDungCkDong,
  nhomTheoChi,
  parseVnd,
  tachTienThu,
  taiKhoanQuy,
  tinNhanZalo,
  todayIso,
  trangThaiDong,
  type CachTinh,
  type HangMuc,
  type HinhThuc,
  type LocTrangThai,
  type QuyCaiDat,
  type QuyChi,
  type QuyDong,
  type QuyDot,
  type QuyDotInput,
  type QuyNhatKy,
  type QuyPhieu,
  type QuyXemDot,
  type TaiKhoanQuy,
  type TrangThaiDong,
} from '../utils/quyHo';

interface Props {
  open: boolean;
  onClose: () => void;
  members: Member[];
  isAdmin: boolean;
  /** Người trong chi (trưởng chi); null = Admin (mọi người); thành viên: tập rỗng. */
  branchIds: Set<string> | null;
  /** Tên trưởng chi / người đang đăng nhập, để in và nhắn tin. */
  myName: string;
  tenHo: string;
  showToast: (message: string, tone?: 'success' | 'error' | 'info') => void;
  /** Thay nguồn dữ liệu khi thử; mặc định gọi Supabase. */
  api?: QuyApi;
}

type Tab = 'danh_sach' | 'phieu' | 'cho_xac_nhan' | 'sao_ke' | 'chi_tieu' | 'bao_cao' | 'nhat_ky';

// ---------------------------------------------------------------------
// Form đợt thu (Admin)
// ---------------------------------------------------------------------
function DotForm({
  dot,
  onCancel,
  onSave,
}: {
  dot: QuyDot | null;
  onCancel: () => void;
  onSave: (input: QuyDotInput) => Promise<void>;
}) {
  const nextYear = new Date().getFullYear() + 1;
  const [ten, setTen] = useState(dot?.ten ?? `Giỗ họ năm ${nextYear}`);
  const [nam, setNam] = useState(String(dot?.nam ?? nextYear));
  const [ngayLe, setNgayLe] = useState(dot?.ngay_le ?? '');
  const [muc, setMuc] = useState(dot ? groupDigits(dot.muc_moi_suat) : '200.000');
  const [cach, setCach] = useState<CachTinh>(dot?.cach_tinh ?? 'dinh');
  const [tuoiTu, setTuoiTu] = useState(String(dot?.tuoi_tu ?? 18));
  const [tuoiMien, setTuoiMien] = useState(String(dot?.tuoi_mien ?? 0));
  const [han, setHan] = useState(dot?.han_thu ?? '');
  const [ghiChu, setGhiChu] = useState(dot?.ghi_chu ?? '');
  const [maCk, setMaCk] = useState(dot?.ma_ck ?? '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const submit = async () => {
    setError('');
    const namNum = Number(nam);
    const tu = Number(tuoiTu);
    const mien = Number(tuoiMien || 0);
    const ma = maCk.trim().toUpperCase();
    if (!ten.trim()) return setError('Cần tên đợt thu.');
    if (ma && !/^[A-Z][A-Z0-9]{1,7}$/.test(ma))
      return setError('Mã chuyển khoản: 2–8 chữ cái hoặc số, không dấu, bắt đầu bằng chữ (ví dụ GH27).');
    if (!Number.isInteger(namNum) || namNum < 1900 || namNum > 2200) return setError('Năm không hợp lệ.');
    if (!Number.isInteger(tu) || tu < 0 || tu > 120) return setError('Tuổi bắt đầu đóng không hợp lệ.');
    if (!Number.isInteger(mien) || mien < 0 || (mien > 0 && mien <= tu))
      return setError('Tuổi được miễn phải lớn hơn tuổi bắt đầu đóng (hoặc để 0).');
    setBusy(true);
    try {
      await onSave({
        id: dot?.id,
        ten: ten.trim(),
        nam: namNum,
        ngay_le: ngayLe.trim(),
        muc_moi_suat: parseVnd(muc),
        cach_tinh: cach,
        tuoi_tu: tu,
        tuoi_mien: mien,
        han_thu: han,
        ghi_chu: ghiChu.trim(),
        ma_ck: ma,
      });
    } catch (e) {
      setError(errText(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="rounded-xl border border-amber-900/20 bg-white p-4 space-y-3">
      <h3 className="font-bold text-red-900 text-base">{dot ? 'Sửa đợt thu' : 'Tạo đợt thu mới'}</h3>
      <div className="grid sm:grid-cols-2 gap-3">
        <Field text="Tên đợt thu" className="sm:col-span-2">
          <input value={ten} onChange={(e) => setTen(e.target.value)} className={`${inputCls} w-full`} />
        </Field>
        <Field text="Năm lễ (dương lịch, để tính tuổi)">
          <input inputMode="numeric" value={nam} onChange={(e) => setNam(e.target.value.replace(/\D/g, ''))} className={`${inputCls} w-28`} />
        </Field>
        <Field text="Ngày lễ (ghi tự do)">
          <input value={ngayLe} onChange={(e) => setNgayLe(e.target.value)} placeholder="Ví dụ: 10/3 âm lịch" className={`${inputCls} w-full`} />
        </Field>
        <Field text={`Mức đóng mỗi ${cach === 'ho' ? 'hộ' : 'suất'}`}>
          <MoneyInput value={muc} onChange={setMuc} ariaLabel="Mức đóng" />
        </Field>
        <Field text="Hạn thu (không bắt buộc)">
          <input type="date" value={han} onChange={(e) => setHan(e.target.value)} className={inputCls} />
        </Field>
        <div className="sm:col-span-2" role="radiogroup" aria-label="Cách tính">
          <span className="block text-xs font-bold text-stone-600 mb-1">Cách tính</span>
          <div className="flex flex-col gap-1.5">
            {(['dinh', 'ho'] as CachTinh[]).map((c) => (
              <label key={c} className="flex items-start gap-2 cursor-pointer">
                <input type="radio" checked={cach === c} onChange={() => setCach(c)} className="mt-1" />
                <span>
                  <b>{CACH_TINH_LABELS[c]}</b>
                  <span className="text-stone-600">
                    {c === 'dinh'
                      ? ': mỗi suất đinh còn sống, đủ tuổi đóng một suất.'
                      : ': mỗi hộ một suất. Chủ hộ là suất đinh đủ tuổi đã có vợ, hoặc có bố đã mất.'}
                  </span>
                </span>
              </label>
            ))}
          </div>
        </div>
        <Field text="Bắt đầu đóng từ (tuổi)">
          <input inputMode="numeric" value={tuoiTu} onChange={(e) => setTuoiTu(e.target.value.replace(/\D/g, ''))} className={`${inputCls} w-20`} />
        </Field>
        <Field text="Miễn từ (tuổi, 0 = không miễn)">
          <input inputMode="numeric" value={tuoiMien} onChange={(e) => setTuoiMien(e.target.value.replace(/\D/g, ''))} className={`${inputCls} w-20`} />
        </Field>
        <Field text="Mã chuyển khoản (đầu nội dung CK)" className="sm:col-span-2">
          <input
            value={maCk}
            onChange={(e) => setMaCk(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8))}
            placeholder={dot?.ma_ck || 'Để trống: app tự đặt'}
            className={`${inputCls} w-full sm:w-64 font-mono`}
          />
          <span className="block text-xs text-stone-500 mt-1">
            Người đóng ghi nội dung "{maCk || dot?.ma_ck || `GH${String(Number(nam) % 100).padStart(2, '0')}`} 0042" (mã + số của từng
            người) để quỹ đối chiếu sao kê nhanh.
          </span>
        </Field>
        <Field text="Ghi chú" className="sm:col-span-2">
          <textarea value={ghiChu} onChange={(e) => setGhiChu(e.target.value)} rows={2} className={`${inputCls} w-full`} />
        </Field>
      </div>
      <p className="text-xs text-stone-600 leading-relaxed">
        Lưu xong, app tự lập danh sách phải thu từ cây. Người chưa rõ năm sinh vẫn được đưa vào để trưởng chi xem lại
        (miễn nếu chưa đủ tuổi).
        {dot && ' Đổi mức đóng thì các dòng chưa ai sửa tay được tính lại; dòng đã sửa tay giữ nguyên.'}
      </p>
      {error && <p className="text-rose-700 font-semibold">{error}</p>}
      <div className="flex gap-2">
        <button type="button" onClick={submit} disabled={busy} className={btnPrimary}>
          {busy ? 'Đang lưu…' : dot ? 'Lưu thay đổi' : 'Tạo đợt và lập danh sách'}
        </button>
        <button type="button" onClick={onCancel} disabled={busy} className={btnSecondary}>
          Thôi
        </button>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------
// Tổng quan
// ---------------------------------------------------------------------
function TongQuan({ view }: { view: QuyXemDot }) {
  const { tong, dot } = view;
  const pct = tong.phai_thu > 0 ? Math.min(100, Math.round((tong.da_thu / tong.phai_thu) * 100)) : 0;
  const donVi = dot.cach_tinh === 'ho' ? 'hộ' : 'suất';
  const card = 'rounded-xl border border-stone-200 bg-white px-3 py-2';
  return (
    <div className="space-y-2">
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
        <div className={card}>
          <div className="text-xs text-stone-500">Phải thu (cả họ)</div>
          <div className="font-bold text-stone-900">{formatVnd(tong.phai_thu)}</div>
        </div>
        <div className={card}>
          <div className="text-xs text-stone-500">Đã thu tiền {donVi}</div>
          <div className="font-bold text-emerald-700">{formatVnd(tong.da_thu)}</div>
          <div className="mt-1 h-1.5 rounded-full bg-stone-200 overflow-hidden" aria-label={`Đã thu ${pct}%`}>
            <div className="h-full bg-emerald-600" style={{ width: `${pct}%` }} />
          </div>
        </div>
        <div className={card}>
          <div className="text-xs text-stone-500">Còn thiếu</div>
          <div className="font-bold text-rose-700">{formatVnd(tong.con_thieu)}</div>
        </div>
        <div className={card}>
          <div className="text-xs text-stone-500">Công đức</div>
          <div className="font-bold text-amber-800">{formatVnd(tong.cong_duc)}</div>
        </div>
      </div>
      <p className="text-xs text-stone-600">
        Đã đủ <b>{tong.so_du}</b>, còn thiếu <b>{tong.so_mot_phan}</b>, chưa đóng <b>{tong.so_chua}</b>, miễn{' '}
        <b>{tong.so_mien}</b> ({tong.so_dong} {donVi} trong danh sách) · Tiền mặt {formatVnd(tong.tien_mat)} · Chuyển
        khoản {formatVnd(tong.chuyen_khoan)} · {tong.so_phieu} phiếu
      </p>
    </div>
  );
}

function DotHeader({
  view,
  isAdmin,
  onEdit,
  onAction,
}: {
  view: QuyXemDot;
  isAdmin: boolean;
  onEdit: () => void;
  onAction: (kind: 'lap' | 'chot' | 'mo' | 'xoa') => void;
}) {
  const { dot } = view;
  const closed = dot.trang_thai === 'da_chot';
  return (
    <div className="rounded-xl border border-amber-900/20 bg-amber-50/60 p-3 space-y-2">
      <div className="flex items-start justify-between gap-2 flex-wrap">
        <div>
          <div className="flex items-center gap-2 flex-wrap">
            <h3 className="font-bold text-red-950 text-base">{dot.ten}</h3>
            <span
              className={`px-2 py-0.5 rounded-full text-xs font-bold border ${
                closed ? 'bg-stone-200 text-stone-700 border-stone-300' : 'bg-emerald-100 text-emerald-800 border-emerald-200'
              }`}
            >
              {closed ? 'Đã chốt' : 'Đang thu'}
            </span>
            {dot.cong_bo && (
              <span className="px-2 py-0.5 rounded-full text-xs font-bold border bg-sky-100 text-sky-800 border-sky-200">
                Đã công bố báo cáo
              </span>
            )}
          </div>
          <p className="text-xs text-stone-700 mt-0.5">
            {dot.ngay_le && <>Ngày lễ: {dot.ngay_le} · </>}
            {formatVnd(dot.muc_moi_suat)}/{dot.cach_tinh === 'ho' ? 'hộ' : 'suất'} · {CACH_TINH_LABELS[dot.cach_tinh]} · từ{' '}
            {dot.tuoi_tu} tuổi{dot.tuoi_mien > 0 && <>, miễn từ {dot.tuoi_mien} tuổi</>}
            {dot.han_thu && <> · Hạn thu {formatNgay(dot.han_thu)}</>}
            {dot.ma_ck && (
              <>
                {' '}
                · Mã chuyển khoản <b className="font-mono">{dot.ma_ck}</b>
              </>
            )}
          </p>
          {dot.ghi_chu && <p className="text-xs text-stone-600 mt-0.5 whitespace-pre-line">{dot.ghi_chu}</p>}
        </div>
        {isAdmin && (
          <div className="flex gap-1.5 flex-wrap">
            {!closed && (
              <>
                <button type="button" onClick={onEdit} className={btnSmall}>
                  <Pencil className="w-3.5 h-3.5" /> Sửa đợt
                </button>
                <button type="button" onClick={() => onAction('lap')} className={btnSmall} title="Thêm người mới đủ điều kiện, bỏ người đã mất chưa đóng">
                  <RefreshCw className="w-3.5 h-3.5" /> Cập nhật theo cây
                </button>
                <button type="button" onClick={() => onAction('chot')} className={btnSmall}>
                  <Lock className="w-3.5 h-3.5" /> Chốt đợt
                </button>
              </>
            )}
            {closed && (
              <button type="button" onClick={() => onAction('mo')} className={btnSmall}>
                <Unlock className="w-3.5 h-3.5" /> Mở lại
              </button>
            )}
            {view.tong.so_phieu === 0 && view.phieu.length === 0 && view.phieu_chi.length === 0 && (
              <button type="button" onClick={() => onAction('xoa')} className={`${btnSmall} text-rose-700`}>
                <Trash2 className="w-3.5 h-3.5" /> Xóa đợt
              </button>
            )}
          </div>
        )}
      </div>
      <TongQuan view={view} />
    </div>
  );
}

// ---------------------------------------------------------------------
// Theo chi: tổng, in, tin nhắn
// ---------------------------------------------------------------------
function ChiTable({
  view,
  chiFilter,
  onFilter,
  onPrint,
  onMessage,
}: {
  view: QuyXemDot;
  chiFilter: string | null;
  onFilter: (chi: string | null) => void;
  onPrint: (chi: QuyChi) => void;
  onMessage: (chi: QuyChi) => void;
}) {
  if (view.theo_chi.length === 0) return null;
  return (
    <div className="rounded-xl border border-stone-200 bg-white overflow-x-auto">
      <table className="w-full text-xs sm:text-sm">
        <thead className="bg-stone-50 text-stone-600">
          <tr>
            <th className="text-left px-3 py-2">Chi</th>
            <th className="text-right px-2 py-2">Đã đủ</th>
            <th className="text-right px-2 py-2">Đã thu</th>
            <th className="text-right px-2 py-2">Còn thiếu</th>
            <th className="px-2 py-2" />
          </tr>
        </thead>
        <tbody>
          {view.theo_chi.map((c) => {
            const active = chiFilter === c.root_id;
            return (
              <tr key={c.root_id || '_'} className={`border-t border-stone-100 ${active ? 'bg-amber-50' : ''}`}>
                <td className="px-3 py-2">
                  <button
                    type="button"
                    onClick={() => onFilter(active ? null : c.root_id)}
                    className="text-left font-semibold text-red-900 hover:underline cursor-pointer"
                    title="Chỉ xem chi này"
                  >
                    {chiLabel(c)}
                  </button>
                  {c.truong_chi && <div className="text-xs text-stone-500">Trưởng chi: {c.truong_chi}</div>}
                </td>
                <td className="text-right px-2 py-2 whitespace-nowrap">
                  {c.so_du}/{c.so_can_thu}
                </td>
                <td className="text-right px-2 py-2 whitespace-nowrap">
                  {groupDigits(c.da_thu)}
                  <span className="text-stone-400">/{groupDigits(c.phai_thu)}</span>
                </td>
                <td className="text-right px-2 py-2 whitespace-nowrap text-rose-700 font-semibold">{groupDigits(c.con_thieu)}</td>
                <td className="px-2 py-2">
                  <div className="flex gap-1 justify-end">
                    <button type="button" onClick={() => onPrint(c)} className={btnSmall} title="In danh sách thu của chi (khổ A4)">
                      <Printer className="w-3.5 h-3.5" /> <span className="hidden sm:inline">In</span>
                    </button>
                    <button type="button" onClick={() => onMessage(c)} className={btnSmall} title="Soạn tin nhắn gửi nhóm Zalo của chi">
                      <MessageSquareText className="w-3.5 h-3.5" /> <span className="hidden sm:inline">Tin nhắn</span>
                    </button>
                  </div>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

function ZaloPanel({
  view,
  chi,
  rows,
  myName,
  taiKhoan,
  onClose,
  showToast,
}: {
  view: QuyXemDot;
  chi: QuyChi;
  rows: QuyDong[];
  myName: string;
  taiKhoan: TaiKhoanQuy | null;
  onClose: () => void;
  showToast: Props['showToast'];
}) {
  const [kemTen, setKemTen] = useState(false);
  const nguoiThu = chi.truong_chi || myName;
  const auto = useMemo(
    () => tinNhanZalo(view.dot, chiLabel(chi), rows, { kemTen, nguoiThu, taiKhoan }),
    [view.dot, chi, rows, kemTen, nguoiThu, taiKhoan],
  );
  const [text, setText] = useState(auto);
  useEffect(() => setText(auto), [auto]);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      showToast('Đã chép tin nhắn, dán vào nhóm Zalo của chi.', 'success');
    } catch {
      showToast('Trình duyệt không cho chép tự động: bôi đen nội dung rồi chép tay.', 'error');
    }
  };

  return (
    <div className="rounded-xl border border-sky-200 bg-sky-50/60 p-3 space-y-2">
      <div className="flex items-center justify-between gap-2">
        <h4 className="font-bold text-sky-950">Tin nhắn cho {chiLabel(chi)}</h4>
        <button type="button" aria-label="Đóng tin nhắn" onClick={onClose} className="w-8 h-8 flex items-center justify-center rounded-lg hover:bg-sky-100 cursor-pointer">
          <X className="w-4 h-4" />
        </button>
      </div>
      <label className="flex items-center gap-2 text-xs cursor-pointer">
        <input type="checkbox" checked={kemTen} onChange={(e) => setKemTen(e.target.checked)} />
        Kèm tên từng người (đã đóng / chưa đóng). Cân nhắc trước khi gửi vào nhóm đông người.
      </label>
      <textarea value={text} onChange={(e) => setText(e.target.value)} rows={Math.min(14, text.split('\n').length + 1)} className={`${inputCls} w-full font-mono text-xs`} />
      <button type="button" onClick={copy} className={btnPrimary}>
        <ClipboardCopy className="w-4 h-4" /> Chép tin nhắn
      </button>
    </div>
  );
}

// ---------------------------------------------------------------------
// Một dòng phải thu + form thu tiền / sửa
// ---------------------------------------------------------------------
function ThuTienForm({
  dong,
  onSubmit,
  onCancel,
}: {
  dong: QuyDong;
  onSubmit: (x: { dinh: number; congDuc: number; hinhThuc: HinhThuc; ngay: string; ghiChu: string }) => Promise<void>;
  onCancel: () => void;
}) {
  const thieu = conThieu(dong);
  const [soTien, setSoTien] = useState(thieu ? groupDigits(thieu) : '');
  const [hinhThuc, setHinhThuc] = useState<HinhThuc>('tien_mat');
  const [ngay, setNgay] = useState(todayIso());
  const [ghiChu, setGhiChu] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const amount = parseVnd(soTien);
  const split = tachTienThu(amount, thieu);

  const submit = async () => {
    setError('');
    if (amount <= 0) return setError('Nhập số tiền.');
    if (!ngay) return setError('Chọn ngày thu.');
    setBusy(true);
    try {
      await onSubmit({ dinh: split.dinh, congDuc: split.congDuc, hinhThuc, ngay, ghiChu: ghiChu.trim() });
    } catch (e) {
      setError(errText(e));
      setBusy(false);
    }
  };

  return (
    <div className="mt-2 rounded-lg border border-emerald-200 bg-emerald-50/60 p-3 space-y-2">
      <div className="flex flex-wrap items-end gap-3">
        <Field text="Số tiền nhận">
          <MoneyInput value={soTien} onChange={setSoTien} autoFocus ariaLabel={`Số tiền nhận của ${dong.ho_ten}`} />
        </Field>
        <div>
          <div className="text-xs font-bold text-stone-600 mb-1">Hình thức</div>
          <HinhThucPicker value={hinhThuc} onChange={setHinhThuc} />
        </div>
        <Field text="Ngày thu">
          <input type="date" value={ngay} max={todayIso()} onChange={(e) => setNgay(e.target.value)} className={inputCls} />
        </Field>
        <Field text="Ghi chú" className="flex-1 min-w-40">
          <input value={ghiChu} onChange={(e) => setGhiChu(e.target.value)} placeholder="Ví dụ: con trai đóng hộ" className={`${inputCls} w-full`} />
        </Field>
      </div>
      {split.congDuc > 0 && (
        <p className="text-xs text-amber-900">
          {split.dinh > 0 ? `${formatVnd(split.dinh)} tính tiền suất, ` : ''}
          <b>{formatVnd(split.congDuc)} ghi là công đức</b> (vượt số còn thiếu).
        </p>
      )}
      {error && <p className="text-rose-700 font-semibold">{error}</p>}
      <div className="flex gap-2">
        <button type="button" onClick={submit} disabled={busy} className={btnPrimary}>
          {busy ? 'Đang ghi…' : 'Ghi phiếu thu'}
        </button>
        <button type="button" onClick={onCancel} disabled={busy} className={btnSecondary}>
          Thôi
        </button>
      </div>
    </div>
  );
}

function SuaDongForm({
  dong,
  onSubmit,
  onRemove,
  onCancel,
}: {
  dong: QuyDong;
  onSubmit: (x: { soTien: number; mien: boolean; lyDo: string; ghiChu: string }) => Promise<void>;
  onRemove: (() => Promise<void>) | null;
  onCancel: () => void;
}) {
  const [soTien, setSoTien] = useState(groupDigits(dong.so_tien));
  const [mien, setMien] = useState(dong.mien);
  const [lyDo, setLyDo] = useState(dong.ly_do_mien);
  const [ghiChu, setGhiChu] = useState(dong.ghi_chu);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const run = async (fn: () => Promise<void>) => {
    setError('');
    setBusy(true);
    try {
      await fn();
    } catch (e) {
      setError(errText(e));
      setBusy(false);
    }
  };
  const submit = () => {
    if (mien && !lyDo.trim()) return setError('Cần ghi lý do miễn.');
    return run(() => onSubmit({ soTien: parseVnd(soTien), mien, lyDo: lyDo.trim(), ghiChu: ghiChu.trim() }));
  };

  return (
    <div className="mt-2 rounded-lg border border-amber-200 bg-amber-50/60 p-3 space-y-2">
      <div className="flex flex-wrap items-end gap-3">
        <label className="flex items-center gap-2 font-semibold cursor-pointer self-center">
          <input type="checkbox" checked={mien} onChange={(e) => setMien(e.target.checked)} /> Miễn
        </label>
        {mien ? (
          <Field text="Lý do miễn" className="flex-1 min-w-48">
            <input value={lyDo} onChange={(e) => setLyDo(e.target.value)} placeholder="Ví dụ: còn đi học, hoàn cảnh khó khăn" className={`${inputCls} w-full`} />
          </Field>
        ) : (
          <Field text="Số tiền phải thu">
            <MoneyInput value={soTien} onChange={setSoTien} ariaLabel={`Số tiền phải thu của ${dong.ho_ten}`} />
          </Field>
        )}
        <Field text="Ghi chú" className="flex-1 min-w-48">
          <input value={ghiChu} onChange={(e) => setGhiChu(e.target.value)} className={`${inputCls} w-full`} />
        </Field>
      </div>
      <p className="text-xs text-stone-600">Sửa tay xong, khi cập nhật danh sách theo cây dòng này giữ nguyên.</p>
      {error && <p className="text-rose-700 font-semibold">{error}</p>}
      <div className="flex gap-2 flex-wrap">
        <button type="button" onClick={submit} disabled={busy} className={btnPrimary}>
          Lưu
        </button>
        <button type="button" onClick={onCancel} disabled={busy} className={btnSecondary}>
          Thôi
        </button>
        {onRemove && (
          <button type="button" onClick={() => run(onRemove)} disabled={busy} className={`${btnSecondary} text-rose-700 ml-auto`}>
            <Trash2 className="w-4 h-4" /> Bỏ khỏi danh sách
          </button>
        )}
      </div>
    </div>
  );
}

type RowMode = 'thu' | 'sua' | 'qr';

function DongItem({
  dong,
  maCk,
  taiKhoan,
  canAct,
  mode,
  setMode,
  onThu,
  onSua,
  onRemove,
  showToast,
}: {
  dong: QuyDong;
  maCk: string;
  taiKhoan: TaiKhoanQuy | null;
  canAct: boolean;
  mode: RowMode | null;
  setMode: (m: RowMode | null) => void;
  onThu: Parameters<typeof ThuTienForm>[0]['onSubmit'];
  onSua: Parameters<typeof SuaDongForm>[0]['onSubmit'];
  onRemove: (() => Promise<void>) | null;
  showToast: Props['showToast'];
}) {
  const s = trangThaiDong(dong);
  const thieu = conThieu(dong);
  const ck = noiDungCkDong({ ma_ck: maCk }, dong);
  return (
    <div className="rounded-lg border border-stone-200 bg-white px-3 py-2">
      <div className="flex items-start justify-between gap-2 flex-wrap">
        <div className="min-w-0">
          <div className="font-bold text-stone-900">
            {dong.ho_ten}
            <span className="ml-1.5 font-normal text-xs text-stone-500">
              đời {dong.doi}
              {dong.nam_sinh && ` · sinh ${dong.nam_sinh}`} · {dong.member_id}
              {ck && (
                <>
                  {' '}
                  · CK <span className="font-mono">{ck}</span>
                </>
              )}
            </span>
          </div>
          <div className="text-xs text-stone-700 mt-0.5">
            {s === 'mien' ? (
              <>Miễn{dong.ly_do_mien && `: ${dong.ly_do_mien}`}</>
            ) : (
              <>
                Phải thu {formatVnd(dong.phai_thu)} · Đã đóng <b>{formatVnd(dong.da_dong)}</b>
                {thieu > 0 && dong.da_dong > 0 && <> · Còn {formatVnd(thieu)}</>}
              </>
            )}
            {dong.cong_duc > 0 && <> · Công đức {formatVnd(dong.cong_duc)}</>}
            {dong.ngay_gan_nhat && <> · Lần đóng gần nhất {formatNgay(dong.ngay_gan_nhat)}</>}
          </div>
          {(chuaRoNamSinh(dong.nam_sinh) || dong.nguon === 'them_tay' || dong.ghi_chu) && (
            <div className="flex gap-1.5 flex-wrap mt-1 text-[11px]">
              {chuaRoNamSinh(dong.nam_sinh) && (
                <span className="px-1.5 py-0.5 rounded bg-sky-100 text-sky-900">Chưa rõ năm sinh: xem có đủ tuổi không</span>
              )}
              {dong.nguon === 'them_tay' && <span className="px-1.5 py-0.5 rounded bg-violet-100 text-violet-900">Thêm tay</span>}
              {dong.ghi_chu && <span className="px-1.5 py-0.5 rounded bg-stone-100 text-stone-700">{dong.ghi_chu}</span>}
            </div>
          )}
        </div>
        <div className="flex items-center gap-1.5">
          <span className={`px-2 py-0.5 rounded-full text-xs font-bold border ${STATUS_CLS[s]}`}>{TRANG_THAI_DONG_LABELS[s]}</span>
          {canAct && (
            <>
              {(s === 'chua' || s === 'mot_phan') && (
                <button
                  type="button"
                  onClick={() => setMode(mode === 'thu' ? null : 'thu')}
                  className="px-2.5 py-1 rounded-md bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold inline-flex items-center gap-1 cursor-pointer"
                >
                  <HandCoins className="w-3.5 h-3.5" /> Thu tiền
                </button>
              )}
              <button type="button" aria-label={`Sửa dòng ${dong.ho_ten}`} onClick={() => setMode(mode === 'sua' ? null : 'sua')} className={btnSmall}>
                <Pencil className="w-3.5 h-3.5" />
              </button>
            </>
          )}
          {taiKhoan && (s === 'chua' || s === 'mot_phan') && (
            <button
              type="button"
              aria-label={`Mã QR chuyển khoản cho ${dong.ho_ten}`}
              title="Mã QR chuyển khoản (gửi cho người đóng)"
              onClick={() => setMode(mode === 'qr' ? null : 'qr')}
              className={btnSmall}
            >
              <QrCode className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>
      {mode === 'qr' && (
        <div className="mt-2">
          <QrChuyenKhoan taiKhoan={taiKhoan} soTien={thieu} noiDung={ck} showToast={showToast} tieuDe={`Chuyển khoản cho ${dong.ho_ten}`} />
        </div>
      )}
      {mode === 'thu' && <ThuTienForm dong={dong} onSubmit={onThu} onCancel={() => setMode(null)} />}
      {mode === 'sua' && <SuaDongForm dong={dong} onSubmit={onSua} onRemove={onRemove} onCancel={() => setMode(null)} />}
    </div>
  );
}

// ---------------------------------------------------------------------
// Công đức, thêm người
// ---------------------------------------------------------------------
function CongDucForm({
  members,
  byId,
  allowed,
  onSubmit,
  onCancel,
}: {
  members: Member[];
  byId: Map<string, Member>;
  allowed: Set<string> | null;
  onSubmit: (x: { memberId: string; hoTen: string; soTien: number; hinhThuc: HinhThuc; ngay: string; ghiChu: string; anDanh: boolean }) => Promise<void>;
  onCancel: () => void;
}) {
  const [nguoi, setNguoi] = useState<Member | null>(null);
  const [ngoai, setNgoai] = useState(false);
  const [tenNgoai, setTenNgoai] = useState('');
  const [soTien, setSoTien] = useState('');
  const [hinhThuc, setHinhThuc] = useState<HinhThuc>('tien_mat');
  const [ngay, setNgay] = useState(todayIso());
  const [ghiChu, setGhiChu] = useState('');
  const [anDanh, setAnDanh] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const submit = async () => {
    setError('');
    if (!ngoai && !nguoi) return setError('Chọn người trên cây, hoặc đánh dấu người ngoài cây.');
    if (ngoai && !tenNgoai.trim()) return setError('Ghi tên người công đức.');
    if (parseVnd(soTien) <= 0) return setError('Nhập số tiền.');
    setBusy(true);
    try {
      await onSubmit({
        memberId: ngoai ? '' : nguoi!.id,
        hoTen: ngoai ? tenNgoai.trim() : nguoi!.ho_ten,
        soTien: parseVnd(soTien),
        hinhThuc,
        ngay,
        ghiChu: ghiChu.trim(),
        anDanh,
      });
    } catch (e) {
      setError(errText(e));
      setBusy(false);
    }
  };

  return (
    <div className="rounded-xl border border-amber-300 bg-amber-50/70 p-3 space-y-2">
      <h4 className="font-bold text-amber-950">Ghi công đức</h4>
      <label className="flex items-center gap-2 text-xs cursor-pointer">
        <input type="checkbox" checked={ngoai} onChange={(e) => setNgoai(e.target.checked)} />
        Người ngoài cây (cháu ngoại, thông gia, khách…)
      </label>
      {ngoai ? (
        <input value={tenNgoai} onChange={(e) => setTenNgoai(e.target.value)} placeholder="Họ tên người công đức" className={`${inputCls} w-full max-w-md`} />
      ) : nguoi ? (
        <div className="flex items-center gap-2">
          <span className="font-semibold">{memberLabel(nguoi, byId)}</span>
          <button type="button" onClick={() => setNguoi(null)} className={btnSmall}>
            Đổi
          </button>
        </div>
      ) : (
        <MemberSearch members={members} byId={byId} allowed={allowed} onPick={setNguoi} placeholder="Tìm người trên cây (gõ không dấu cũng được)" />
      )}
      <div className="flex flex-wrap items-end gap-3">
        <Field text="Số tiền">
          <MoneyInput value={soTien} onChange={setSoTien} ariaLabel="Số tiền công đức" />
        </Field>
        <div>
          <div className="text-xs font-bold text-stone-600 mb-1">Hình thức</div>
          <HinhThucPicker value={hinhThuc} onChange={setHinhThuc} />
        </div>
        <Field text="Ngày thu">
          <input type="date" value={ngay} max={todayIso()} onChange={(e) => setNgay(e.target.value)} className={inputCls} />
        </Field>
        <Field text="Ghi chú" className="flex-1 min-w-40">
          <input value={ghiChu} onChange={(e) => setGhiChu(e.target.value)} className={`${inputCls} w-full`} />
        </Field>
      </div>
      <label className="flex items-center gap-2 text-xs cursor-pointer">
        <input type="checkbox" checked={anDanh} onChange={(e) => setAnDanh(e.target.checked)} />
        Người công đức muốn ẩn danh khi công bố
      </label>
      {error && <p className="text-rose-700 font-semibold">{error}</p>}
      <div className="flex gap-2">
        <button type="button" onClick={submit} disabled={busy} className={btnPrimary}>
          {busy ? 'Đang ghi…' : 'Ghi công đức'}
        </button>
        <button type="button" onClick={onCancel} disabled={busy} className={btnSecondary}>
          Thôi
        </button>
      </div>
    </div>
  );
}

function ThemNguoiForm({
  members,
  byId,
  allowed,
  exclude,
  mucMacDinh,
  onSubmit,
  onCancel,
}: {
  members: Member[];
  byId: Map<string, Member>;
  allowed: Set<string> | null;
  exclude: Set<string>;
  mucMacDinh: number;
  onSubmit: (x: { memberId: string; soTien: number; ghiChu: string }) => Promise<void>;
  onCancel: () => void;
}) {
  const [nguoi, setNguoi] = useState<Member | null>(null);
  const [soTien, setSoTien] = useState(groupDigits(mucMacDinh));
  const [ghiChu, setGhiChu] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const submit = async () => {
    setError('');
    if (!nguoi) return setError('Chọn người cần thêm.');
    setBusy(true);
    try {
      await onSubmit({ memberId: nguoi.id, soTien: parseVnd(soTien), ghiChu: ghiChu.trim() });
    } catch (e) {
      setError(errText(e));
      setBusy(false);
    }
  };
  return (
    <div className="rounded-xl border border-violet-200 bg-violet-50/60 p-3 space-y-2">
      <h4 className="font-bold text-violet-950">Thêm người vào danh sách</h4>
      <p className="text-xs text-stone-600">Cho người quy tắc không tự đưa vào: con gái tự nguyện, người chưa đủ tuổi nhưng đã đi làm…</p>
      {nguoi ? (
        <div className="flex items-center gap-2">
          <span className="font-semibold">{memberLabel(nguoi, byId)}</span>
          <button type="button" onClick={() => setNguoi(null)} className={btnSmall}>
            Đổi
          </button>
        </div>
      ) : (
        <MemberSearch members={members} byId={byId} allowed={allowed} exclude={exclude} onPick={setNguoi} placeholder="Tìm người trên cây" />
      )}
      <div className="flex flex-wrap items-end gap-3">
        <Field text="Số tiền phải thu">
          <MoneyInput value={soTien} onChange={setSoTien} ariaLabel="Số tiền phải thu" />
        </Field>
        <Field text="Ghi chú" className="flex-1 min-w-48">
          <input value={ghiChu} onChange={(e) => setGhiChu(e.target.value)} className={`${inputCls} w-full`} />
        </Field>
      </div>
      {error && <p className="text-rose-700 font-semibold">{error}</p>}
      <div className="flex gap-2">
        <button type="button" onClick={submit} disabled={busy} className={btnPrimary}>
          Thêm
        </button>
        <button type="button" onClick={onCancel} disabled={busy} className={btnSecondary}>
          Thôi
        </button>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------
// Phiếu thu, nhật ký
// ---------------------------------------------------------------------
function PhieuItem({
  p,
  chiName,
  canCancel,
  onCancel,
}: {
  p: QuyPhieu;
  chiName: string;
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
            <span className="text-stone-500 font-normal">#{p.so_phieu}</span> {p.ho_ten}
            {p.an_danh && <span className="ml-1 text-xs text-stone-500">(ẩn danh khi công bố)</span>}
            {p.tu_sao_ke && (
              <span className="ml-1.5 px-1.5 py-0.5 rounded bg-sky-100 text-sky-900 text-[11px] font-semibold">Từ sao kê</span>
            )}
          </div>
          <div className="text-xs">
            {formatNgay(p.ngay_thu)} · {LOAI_PHIEU_LABELS[p.loai]} · {HINH_THUC_LABELS[p.hinh_thuc]} · {chiName}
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
          <span className={`font-bold whitespace-nowrap ${p.huy ? 'line-through' : p.loai === 'cong_duc' ? 'text-amber-800' : 'text-emerald-700'}`}>
            {formatVnd(p.so_tien)}
          </span>
          {canCancel && !p.huy && !asking && (
            <button type="button" onClick={() => setAsking(true)} className={`${btnSmall} text-rose-700`}>
              <Ban className="w-3.5 h-3.5" /> Hủy
            </button>
          )}
        </div>
      </div>
      {asking && !p.huy && (
        <div className="mt-2 flex flex-wrap items-center gap-2">
          <input autoFocus value={lyDo} onChange={(e) => setLyDo(e.target.value)} placeholder="Lý do hủy (ví dụ: ghi nhầm người)" className={`${inputCls} flex-1 min-w-48`} />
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

/** Câu báo khi máy chủ giữ nguyên dòng của người đã đóng nhiều hơn mức mới. */
function giuNguyenText(n: number): string {
  return `Có ${n} người đã đóng tiền mà theo mức mới sẽ thành miễn hoặc phải thu ít hơn số đã đóng: số phải thu của họ được GIỮ NGUYÊN. Muốn đổi thì hủy phiếu thu hoặc sửa tay từng dòng.`;
}

function nhatKyTomTat(n: QuyNhatKy): string {
  const c = n.chi_tiet;
  const money = (v: unknown) => (typeof v === 'number' ? formatVnd(v) : '');
  switch (n.hanh_dong) {
    case 'ghi_thu': {
      const phieu = Array.isArray(c.phieu) ? (c.phieu as { so_phieu?: number; loai?: string; so_tien?: number }[]) : [];
      // Người trên cây đã hiện tên ở dòng nhật ký; người ngoài cây thì ghi tên ở đây.
      return `${n.member_id ? '' : `${String(c.ho_ten ?? '')}: `}${phieu
        .map((p) => `#${p.so_phieu} ${p.loai === 'cong_duc' ? 'công đức' : 'tiền suất'} ${money(p.so_tien)}`)
        .join(', ')}${c.sao_ke ? ' (từ sao kê)' : ''}`;
    }
    case 'ghi_chi':
      return `#${String(c.so_phieu ?? '')} ${HANG_MUC_LABELS[c.hang_muc as HangMuc] ?? ''}: ${String(c.noi_dung ?? '')} ${money(c.so_tien)}`;
    case 'huy_chi':
      return `#${String(c.so_phieu ?? '')} ${money(c.so_tien)} — ${String(c.ly_do ?? '')}`;
    case 'ghi_sao_ke':
      return `ghi ${String(c.ghi ?? 0)} dòng${Number(c.loi ?? 0) > 0 ? `, ${String(c.loi)} dòng lỗi` : ''}`;
    case 'bao_dong':
      return `${money(c.so_tien)} (${c.hinh_thuc === 'tien_mat' ? 'tiền mặt' : 'chuyển khoản'}, ngày ${formatNgay(String(c.ngay ?? ''))})`;
    case 'rut_bao':
      return money(c.so_tien);
    case 'xac_nhan_bao':
      return `${money(c.so_tien)}${c.cach === 'da_co' ? ' — gắn với phiếu đã có' : ' — đã ghi phiếu'}`;
    case 'tu_choi_bao':
      return `${money(c.so_tien)} — ${String(c.ly_do ?? '')}`;
    case 'huy_phieu':
      return `#${String(c.so_phieu ?? '')} ${money(c.so_tien)} — ${String(c.ly_do ?? '')}`;
    case 'sua_dong': {
      const sau = (c.sau ?? {}) as Record<string, unknown>;
      return sau.mien ? `Miễn: ${String(sau.ly_do_mien ?? '')}` : `Phải thu ${money(sau.so_tien)}${sau.ghi_chu ? ` · ${String(sau.ghi_chu)}` : ''}`;
    }
    case 'them_nguoi':
    case 'bo_nguoi':
      return money(c.so_tien);
    case 'lap_danh_sach':
      return `thêm ${String(c.them ?? 0)}, bỏ ${String(c.bo ?? 0)}, tính lại ${String(c.cap_nhat ?? 0)}` +
        (Number(c.giu ?? 0) > 0 ? `, giữ nguyên ${String(c.giu)} người đã đóng` : '');
    default:
      return '';
  }
}

// ---------------------------------------------------------------------
// Modal chính
// ---------------------------------------------------------------------
export function QuyHoModal(props: Props) {
  const { open, onClose, members, isAdmin, branchIds, myName, tenHo, showToast } = props;
  const api = props.api ?? defaultApi;
  const titleId = useId();
  const dialogProps = useDialog(open, { onClose, closeOnEsc: false, labelledBy: titleId });
  const [dots, setDots] = useState<QuyDot[]>([]);
  const [dotId, setDotId] = useState('');
  /** Đợt vừa chọn gần nhất: câu trả lời về muộn của đợt cũ thì bỏ qua. */
  const wantDotRef = useRef('');
  const [view, setView] = useState<QuyXemDot | null>(null);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState('');
  const [tab, setTab] = useState<Tab>('danh_sach');
  const [editing, setEditing] = useState<'new' | QuyDot | null>(null);
  const [chiFilter, setChiFilter] = useState<string | null>(null);
  const [ttFilter, setTtFilter] = useState<LocTrangThai>('tat_ca');
  const [query, setQuery] = useState('');
  const [openRow, setOpenRow] = useState<{ id: string; mode: RowMode } | null>(null);
  const [panel, setPanel] = useState<'cong_duc' | 'them_nguoi' | null>(null);
  const [zaloChi, setZaloChi] = useState<QuyChi | null>(null);
  const [limit, setLimit] = useState(150);
  const [showHuy, setShowHuy] = useState(true);
  const [nhatKy, setNhatKy] = useState<QuyNhatKy[] | null>(null);
  const [caiDat, setCaiDat] = useState<QuyCaiDat | null>(null);
  const [showCaiDat, setShowCaiDat] = useState(false);
  const taiKhoan = useMemo(() => taiKhoanQuy(caiDat), [caiDat]);

  const byId = useMemo(() => new Map(members.map((m) => [m.id, m])), [members]);
  const chiById = useMemo(() => new Map((view?.theo_chi ?? []).map((c) => [c.root_id, c])), [view]);
  const chiName = useCallback(
    (root: string) => {
      const c = chiById.get(root);
      if (c) return chiLabel(c);
      const m = byId.get(root);
      return root ? chiLabel({ root_id: root, ho_ten: m?.ho_ten ?? '', doi: m?.doi ?? null }) : chiLabel(undefined);
    },
    [chiById, byId],
  );

  const resetFilters = () => {
    setChiFilter(null);
    setTtFilter('tat_ca');
    setQuery('');
    setOpenRow(null);
    setPanel(null);
    setZaloChi(null);
    setLimit(150);
    setNhatKy(null);
  };

  const load = useCallback(
    async (preferId?: string) => {
      setLoading(true);
      setLoadError('');
      try {
        const [list, cd] = await Promise.all([api.dsDot(), api.layCaiDat().catch(() => null)]);
        setDots(list);
        setCaiDat(cd);
        const id = preferId && list.some((d) => d.id === preferId) ? preferId : (list[0]?.id ?? '');
        setDotId(id);
        wantDotRef.current = id;
        const v = id ? await api.xemDot(id) : null;
        if (wantDotRef.current === id) setView(v);
      } catch (e) {
        setLoadError(errText(e));
      } finally {
        setLoading(false);
      }
    },
    [api],
  );

  useEffect(() => {
    if (open) void load(dotId);
    // Chỉ tải khi mở màn hình.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const refresh = useCallback(async () => {
    if (!dotId) return load();
    try {
      const [list, v] = await Promise.all([api.dsDot(), api.xemDot(dotId)]);
      setDots(list);
      if (wantDotRef.current !== dotId) return;
      setView(v);
      if (tab === 'nhat_ky') setNhatKy(await api.nhatKy(dotId));
      else setNhatKy(null);
    } catch (e) {
      setLoadError(errText(e));
    }
  }, [api, dotId, load, tab]);

  useEffect(() => {
    if (tab !== 'nhat_ky' || !dotId || nhatKy) return;
    let alive = true;
    api
      .nhatKy(dotId)
      .then((r) => alive && setNhatKy(r))
      .catch((e) => alive && showToast(errText(e), 'error'));
    return () => {
      alive = false;
    };
  }, [tab, dotId, nhatKy, api, showToast]);

  /** Chạy một thao tác ghi: báo lỗi (ném lại cho form), báo xong, tải lại. */
  const act = useCallback(
    async (fn: () => Promise<unknown>, ok: string) => {
      try {
        await fn();
      } catch (e) {
        showToast(errText(e), 'error');
        throw e;
      }
      showToast(ok, 'success');
      setOpenRow(null);
      setPanel(null);
      setNhatKy(null);
      await refresh();
    },
    [refresh, showToast],
  );

  const selectDot = async (id: string) => {
    setDotId(id);
    wantDotRef.current = id;
    resetFilters();
    setEditing(null);
    if (!id) return setView(null);
    setLoading(true);
    try {
      const v = await api.xemDot(id);
      // Đã chọn sang đợt khác trong lúc chờ: không hiện số liệu đợt này.
      if (wantDotRef.current !== id) return;
      setView(v);
      setLoadError('');
    } catch (e) {
      if (wantDotRef.current === id) setLoadError(errText(e));
    } finally {
      if (wantDotRef.current === id) setLoading(false);
    }
  };

  const saveDot = async (input: QuyDotInput) => {
    let id = '';
    try {
      id = await api.luuDot(input);
    } catch (e) {
      showToast(errText(e), 'error');
      throw e;
    }
    // Hạ mức đóng / đặt tuổi miễn sau khi đã thu: máy chủ giữ nguyên dòng của
    // người đã đóng nhiều hơn mức mới. Hỏi lại số dòng được giữ để báo Admin.
    let giu = 0;
    const cu = input.id && view?.dot.id === input.id ? view.dot : null;
    if (cu && (cu.muc_moi_suat !== input.muc_moi_suat || cu.tuoi_mien !== input.tuoi_mien)) {
      giu = await api.lapDanhSach(id).then((r) => r.giu, () => 0);
    }
    if (giu > 0) {
      showToast(giuNguyenText(giu), 'info');
    } else {
      showToast(input.id ? 'Đã lưu đợt thu, danh sách đã tính lại.' : 'Đã tạo đợt thu và lập danh sách phải thu.', 'success');
    }
    setEditing(null);
    resetFilters();
    await load(id);
  };

  const dotAction = async (kind: 'lap' | 'chot' | 'mo' | 'xoa') => {
    if (!view) return;
    const id = view.dot.id;
    try {
      if (kind === 'lap') {
        const r = await api.lapDanhSach(id);
        showToast(
          `Đã cập nhật theo cây: thêm ${r.them}, bỏ ${r.bo}, tính lại ${r.cap_nhat} người.` +
            (r.giu > 0 ? ` ${giuNguyenText(r.giu)}` : ''),
          r.giu > 0 ? 'info' : 'success',
        );
        await refresh();
      } else if (kind === 'chot') {
        if (!window.confirm(`Chốt đợt "${view.dot.ten}"? Sau khi chốt không ghi thu, không hủy phiếu được (Admin mở lại được).`)) return;
        await api.chotDot(id, true);
        showToast('Đã chốt đợt thu.', 'success');
        await refresh();
      } else if (kind === 'mo') {
        await api.chotDot(id, false);
        showToast('Đã mở lại đợt thu.', 'success');
        await refresh();
      } else {
        if (!window.confirm(`Xóa đợt "${view.dot.ten}" và danh sách phải thu của nó? Không hoàn tác được.`)) return;
        await api.xoaDot(id);
        showToast('Đã xóa đợt thu.', 'success');
        resetFilters();
        await load();
      }
    } catch (e) {
      showToast(errText(e), 'error');
    }
  };

  const canActOn = useCallback(
    (memberId: string) => Boolean(view?.co_the_ghi) && (Boolean(view?.quan_ly) || Boolean(branchIds?.has(memberId))),
    [view, branchIds],
  );

  const filtered = useMemo(
    () => (view ? locDong(view.dong, { chi: chiFilter, trangThai: ttFilter, query }) : []),
    [view, chiFilter, ttFilter, query],
  );
  const statusCounts = useMemo(() => {
    const c: Record<LocTrangThai, number> = { tat_ca: 0, chua: 0, mot_phan: 0, du: 0, mien: 0, khong_thu: 0 };
    for (const d of view ? locDong(view.dong, { chi: chiFilter, trangThai: 'tat_ca', query }) : []) {
      c.tat_ca += 1;
      c[trangThaiDong(d)] += 1;
    }
    return c;
  }, [view, chiFilter, query]);
  const shown = filtered.slice(0, limit);
  const groups = useMemo(() => (view ? nhomTheoChi(shown, view.theo_chi) : []), [shown, view]);
  const listIds = useMemo(() => new Set((view?.dong ?? []).map((d) => d.member_id)), [view]);
  const phieuShown = useMemo(
    () => (view ? view.phieu.filter((p) => (showHuy || !p.huy) && (chiFilter === null || p.chi === chiFilter)) : []),
    [view, showHuy, chiFilter],
  );

  const rowsOfChi = (root: string) => (view ? view.dong.filter((d) => d.chi === root) : []);
  const printChi = (c: QuyChi) => {
    if (!view) return;
    moTrangIn(
      htmlInDanhSach(view.dot, chiLabel(c), rowsOfChi(c.root_id), {
        tenHo: tenHo || '',
        truongChi: c.truong_chi || (view.quan_ly ? '' : myName),
        taiKhoan,
      }),
    );
  };

  if (!open) return null;

  const manager = view ? view.pham_vi !== 'nha' : isAdmin;
  const quanLy = view ? view.quan_ly : isAdmin;
  const allowedPick = quanLy ? null : (branchIds ?? new Set<string>());
  const soCho = view ? view.bao.filter((b) => b.trang_thai === 'cho').length : 0;
  const tabs: [Tab, string, typeof ListChecks][] = view
    ? [
        ['danh_sach', 'Danh sách', ListChecks],
        ['phieu', `Phiếu thu (${view.phieu.length})`, Receipt],
        ['cho_xac_nhan', soCho ? `Báo đóng (${soCho})` : 'Báo đóng', BellRing],
        ...(view.quan_ly && view.co_the_ghi ? ([['sao_ke', 'Sao kê', FileSpreadsheet]] as [Tab, string, typeof ListChecks][]) : []),
        ...(view.xem_bao_cao
          ? ([
              ['chi_tieu', `Chi tiêu (${view.phieu_chi.filter((c) => !c.huy).length})`, PiggyBank],
              ['bao_cao', 'Báo cáo', Wallet],
            ] as [Tab, string, typeof ListChecks][])
          : []),
        ['nhat_ky', 'Nhật ký', History],
      ]
    : [];
  const activeTab: Tab = tabs.some(([t]) => t === tab) ? tab : 'danh_sach';
  const thuQuyTen = caiDat?.thu_quy.join(', ') ?? '';

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-2 sm:p-6 backdrop-blur-[1px]">
      <div {...dialogProps} className="bg-[#fdfaf3] w-full max-w-4xl max-h-[94vh] rounded-2xl shadow-2xl border border-amber-900/20 flex flex-col overflow-hidden text-sm outline-none">
        <div className="px-5 py-4 bg-gradient-to-r from-red-950 via-red-900 to-stone-900 text-white flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <Wallet className="w-6 h-6 text-amber-300" />
            <div>
              <h2 id={titleId} className="text-base sm:text-lg font-bold">Quỹ họ</h2>
              <p className="text-xs text-amber-100/85">
                {isAdmin
                  ? 'Mở đợt thu, theo dõi từng chi, chi tiêu, báo cáo, chốt sổ. App chỉ ghi sổ, không giữ tiền.'
                  : quanLy
                    ? 'Thủ quỹ: ghi thu chi cho cả họ, đối chiếu sao kê, xác nhận báo đóng.'
                    : manager
                      ? 'Thu tiền và theo dõi người trong chi bạn quản lý.'
                      : 'Tình hình đóng góp của gia đình bạn; chuyển khoản và báo đã đóng.'}
              </p>
            </div>
          </div>
          <button type="button" aria-label="Đóng" onClick={onClose} className="w-10 h-10 flex items-center justify-center rounded-lg hover:bg-white/10 cursor-pointer">
            <X className="w-5 h-5" />
          </button>
        </div>

        {!api.available ? (
          <div className="p-5 text-stone-700 leading-relaxed">
            Sổ quỹ cần máy chủ Supabase. Chế độ dữ liệu mẫu trên máy không có sổ quỹ.
          </div>
        ) : (
          <>
            <div className="px-4 py-2.5 flex items-center gap-2 flex-wrap border-b border-stone-200 bg-white/60">
              <select
                aria-label="Chọn đợt thu"
                value={dotId}
                onChange={(e) => void selectDot(e.target.value)}
                className={`${inputCls} max-w-full sm:max-w-xs font-semibold`}
                disabled={dots.length === 0}
              >
                {dots.length === 0 && <option value="">Chưa có đợt thu</option>}
                {dots.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.ten}
                    {d.trang_thai === 'da_chot' ? ' (đã chốt)' : ''}
                  </option>
                ))}
              </select>
              {isAdmin && (
                <button type="button" onClick={() => setEditing('new')} className={btnSecondary}>
                  <Plus className="w-4 h-4" /> Đợt thu mới
                </button>
              )}
              {isAdmin && (
                <button type="button" onClick={() => setShowCaiDat(!showCaiDat)} aria-pressed={showCaiDat} className={btnSecondary}>
                  <Settings className="w-4 h-4" /> Cài đặt quỹ
                </button>
              )}
              <button
                type="button"
                aria-label="Tải lại"
                disabled={loading}
                onClick={() => void (dotId ? refresh() : load())}
                className="ml-auto w-9 h-9 flex items-center justify-center rounded-lg border border-stone-300 hover:bg-stone-100 cursor-pointer"
              >
                <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-4 space-y-3">
              {loadError && <p className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-rose-800 font-semibold">{loadError}</p>}

              {showCaiDat && isAdmin ? (
                <CaiDatQuy
                  api={api}
                  showToast={showToast}
                  onClose={() => setShowCaiDat(false)}
                  onSaved={() => {
                    void api
                      .layCaiDat()
                      .then(setCaiDat)
                      .catch(() => undefined);
                    void refresh();
                  }}
                />
              ) : editing ? (
                <DotForm dot={editing === 'new' ? null : editing} onCancel={() => setEditing(null)} onSave={saveDot} />
              ) : !view ? (
                !loading &&
                !loadError && (
                  <div className="rounded-xl border border-dashed border-stone-300 bg-white p-6 text-center text-stone-600 space-y-2">
                    <p>Chưa có đợt thu nào.</p>
                    {isAdmin && (
                      <button type="button" onClick={() => setEditing('new')} className={btnPrimary}>
                        <Plus className="w-4 h-4" /> Tạo đợt thu đầu tiên
                      </button>
                    )}
                  </div>
                )
              ) : (
                <>
                  <DotHeader view={view} isAdmin={isAdmin} onEdit={() => setEditing(view.dot)} onAction={(k) => void dotAction(k)} />

                  {!manager ? (
                    <NhaView
                      view={view}
                      chiName={chiName}
                      taiKhoan={taiKhoan}
                      tenHo={tenHo || ''}
                      thuQuy={thuQuyTen}
                      showToast={showToast}
                      onBao={(memberId, x) =>
                        act(
                          () => api.baoDong({ dotId: view.dot.id, memberId, ...x }),
                          'Đã gửi. Trưởng chi hoặc thủ quỹ sẽ kiểm tra rồi xác nhận.',
                        )
                      }
                      onRut={(id) => act(() => api.rutBao(id), 'Đã rút lại lần báo.')}
                    />
                  ) : (
                    <>
                      <div className="flex items-center gap-1 border-b border-stone-200 overflow-x-auto" role="tablist">
                        {tabs.map(([t, label, Icon]) => (
                          <button
                            key={t}
                            type="button"
                            role="tab"
                            aria-selected={activeTab === t}
                            onClick={() => setTab(t)}
                            className={`px-3 py-2 -mb-px border-b-2 font-bold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap ${
                              activeTab === t ? 'border-red-800 text-red-900' : 'border-transparent text-stone-500 hover:text-stone-800'
                            } ${t === 'cho_xac_nhan' && soCho ? 'text-amber-800' : ''}`}
                          >
                            <Icon className="w-4 h-4" /> {label}
                          </button>
                        ))}
                      </div>

                      {activeTab === 'danh_sach' && (
                        <div className="space-y-3">
                          <ChiTable
                            view={view}
                            chiFilter={chiFilter}
                            onFilter={(c) => {
                              setChiFilter(c);
                              setLimit(150);
                            }}
                            onPrint={printChi}
                            onMessage={setZaloChi}
                          />
                          {zaloChi && (
                            <ZaloPanel
                              key={zaloChi.root_id}
                              view={view}
                              chi={zaloChi}
                              rows={rowsOfChi(zaloChi.root_id)}
                              myName={myName}
                              taiKhoan={taiKhoan}
                              onClose={() => setZaloChi(null)}
                              showToast={showToast}
                            />
                          )}

                          <div className="flex items-center gap-2 flex-wrap">
                            <select
                              aria-label="Lọc theo chi"
                              value={chiFilter ?? '__all__'}
                              onChange={(e) => {
                                setChiFilter(e.target.value === '__all__' ? null : e.target.value);
                                setLimit(150);
                              }}
                              className={inputCls}
                            >
                              <option value="__all__">Tất cả chi</option>
                              {view.theo_chi.map((c) => (
                                <option key={c.root_id || '_'} value={c.root_id}>
                                  {chiLabel(c)}
                                </option>
                              ))}
                            </select>
                            <input
                              value={query}
                              onChange={(e) => {
                                setQuery(e.target.value);
                                setLimit(150);
                              }}
                              placeholder="Tìm tên (không dấu cũng được)"
                              className={`${inputCls} flex-1 min-w-40`}
                            />
                            {view.co_the_ghi && (
                              <>
                                <button type="button" onClick={() => setPanel(panel === 'cong_duc' ? null : 'cong_duc')} className={btnSecondary}>
                                  <HandCoins className="w-4 h-4 text-amber-700" /> Ghi công đức
                                </button>
                                <button type="button" onClick={() => setPanel(panel === 'them_nguoi' ? null : 'them_nguoi')} className={btnSecondary}>
                                  <UserPlus className="w-4 h-4 text-violet-700" /> Thêm người
                                </button>
                              </>
                            )}
                          </div>
                          <div className="flex gap-1.5 flex-wrap" role="group" aria-label="Lọc theo trạng thái">
                            {(['tat_ca', 'chua', 'mot_phan', 'du', 'mien'] as LocTrangThai[]).map((t) => (
                              <button
                                key={t}
                                type="button"
                                aria-pressed={ttFilter === t}
                                onClick={() => {
                                  setTtFilter(t);
                                  setLimit(150);
                                }}
                                className={`px-2.5 py-1 rounded-full border text-xs font-bold cursor-pointer ${
                                  ttFilter === t ? 'bg-red-800 text-white border-red-800' : 'bg-white text-stone-700 border-stone-300 hover:bg-stone-100'
                                }`}
                              >
                                {t === 'tat_ca' ? 'Tất cả' : TRANG_THAI_DONG_LABELS[t]} ({statusCounts[t]})
                              </button>
                            ))}
                          </div>

                          {panel === 'cong_duc' && (
                            <CongDucForm
                              members={members}
                              byId={byId}
                              allowed={allowedPick}
                              onCancel={() => setPanel(null)}
                              onSubmit={(x) =>
                                act(
                                  () =>
                                    api.ghiThu({
                                      dotId: view.dot.id,
                                      memberId: x.memberId,
                                      hoTen: x.hoTen,
                                      soTienDinh: 0,
                                      soTienCongDuc: x.soTien,
                                      hinhThuc: x.hinhThuc,
                                      ngayThu: x.ngay,
                                      ghiChu: x.ghiChu,
                                      anDanh: x.anDanh,
                                    }),
                                  `Đã ghi công đức ${formatVnd(x.soTien)} của ${x.hoTen}.`,
                                )
                              }
                            />
                          )}
                          {panel === 'them_nguoi' && (
                            <ThemNguoiForm
                              members={members}
                              byId={byId}
                              allowed={allowedPick}
                              exclude={listIds}
                              mucMacDinh={view.dot.muc_moi_suat}
                              onCancel={() => setPanel(null)}
                              onSubmit={(x) =>
                                act(() => api.themNguoi(view.dot.id, x.memberId, x.soTien, x.ghiChu), 'Đã thêm vào danh sách.')
                              }
                            />
                          )}

                          {filtered.length === 0 ? (
                            <p className="text-stone-500 py-4 text-center">
                              {view.dong.length === 0 ? 'Danh sách trống.' : 'Không có dòng nào khớp bộ lọc.'}
                            </p>
                          ) : (
                            groups.map((g) => (
                              <div key={g.chi || '_'} className="space-y-1.5">
                                {chiFilter === null && groups.length > 1 && (
                                  <h4 className="pt-1 text-xs font-bold uppercase tracking-wide text-red-900">{chiName(g.chi)}</h4>
                                )}
                                {g.rows.map((d) => (
                                  <DongItem
                                    key={d.member_id}
                                    dong={d}
                                    maCk={view.dot.ma_ck}
                                    taiKhoan={taiKhoan}
                                    showToast={showToast}
                                    canAct={canActOn(d.member_id)}
                                    mode={openRow?.id === d.member_id ? openRow.mode : null}
                                    setMode={(m) => setOpenRow(m ? { id: d.member_id, mode: m } : null)}
                                    onThu={(x) =>
                                      act(
                                        () =>
                                          api.ghiThu({
                                            dotId: view.dot.id,
                                            memberId: d.member_id,
                                            hoTen: d.ho_ten,
                                            soTienDinh: x.dinh,
                                            soTienCongDuc: x.congDuc,
                                            hinhThuc: x.hinhThuc,
                                            ngayThu: x.ngay,
                                            ghiChu: x.ghiChu,
                                            anDanh: false,
                                          }),
                                        `Đã ghi ${formatVnd(x.dinh + x.congDuc)} của ${d.ho_ten}.`,
                                      )
                                    }
                                    onSua={(x) =>
                                      act(
                                        () => api.suaDong(view.dot.id, d.member_id, x.soTien, x.mien, x.lyDo, x.ghiChu),
                                        `Đã sửa dòng ${d.ho_ten}.`,
                                      )
                                    }
                                    onRemove={
                                      d.nguon === 'them_tay' && d.da_dong === 0
                                        ? () => act(() => api.boDong(view.dot.id, d.member_id), `Đã bỏ ${d.ho_ten} khỏi danh sách.`)
                                        : null
                                    }
                                  />
                                ))}
                              </div>
                            ))
                          )}
                          {filtered.length > shown.length && (
                            <button type="button" onClick={() => setLimit(limit + 300)} className={`${btnSecondary} w-full justify-center`}>
                              Hiện thêm ({filtered.length - shown.length} người nữa)
                            </button>
                          )}
                        </div>
                      )}

                      {activeTab === 'phieu' && (
                        <div className="space-y-2">
                          <div className="flex items-center gap-3 flex-wrap text-xs">
                            <label className="flex items-center gap-1.5 cursor-pointer">
                              <input type="checkbox" checked={showHuy} onChange={(e) => setShowHuy(e.target.checked)} /> Hiện cả phiếu đã hủy
                            </label>
                            {chiFilter !== null && (
                              <button type="button" onClick={() => setChiFilter(null)} className={btnSmall}>
                                Đang xem {chiName(chiFilter)} · bỏ lọc
                              </button>
                            )}
                            <span className="text-stone-500">
                              Phiếu không sửa, không xóa: ghi nhầm thì hủy (ghi lý do) rồi ghi phiếu mới.
                            </span>
                          </div>
                          {phieuShown.length === 0 ? (
                            <p className="text-stone-500 py-4 text-center">Chưa có phiếu thu.</p>
                          ) : (
                            phieuShown.map((p) => (
                              <PhieuItem
                                key={p.id}
                                p={p}
                                chiName={chiName(p.chi)}
                                canCancel={view.co_the_ghi && (view.quan_ly || p.cua_toi)}
                                onCancel={(lyDo) => act(() => api.huyPhieu(p.id, lyDo), `Đã hủy phiếu #${p.so_phieu}.`)}
                              />
                            ))
                          )}
                        </div>
                      )}

                      {activeTab === 'cho_xac_nhan' && (
                        <ChoXacNhanTab
                          view={view}
                          canActOn={canActOn}
                          onXuLy={(x) =>
                            act(
                              () => api.xuLyBao(x),
                              x.hanhDong === 'tu_choi' ? 'Đã ghi là không xác nhận.' : 'Đã xác nhận lần báo đóng.',
                            )
                          }
                        />
                      )}

                      {activeTab === 'sao_ke' && (
                        <SaoKeTab
                          view={view}
                          onGhi={async (dong) => {
                            let kq;
                            try {
                              kq = await api.ghiSaoKe(view.dot.id, dong);
                            } catch (e) {
                              showToast(errText(e), 'error');
                              throw e;
                            }
                            showToast(
                              kq.loi.length ? `Đã ghi ${kq.ghi} dòng, ${kq.loi.length} dòng lỗi.` : `Đã ghi ${kq.ghi} dòng từ sao kê.`,
                              kq.loi.length ? 'info' : 'success',
                            );
                            setNhatKy(null);
                            await refresh();
                            return kq;
                          }}
                        />
                      )}

                      {activeTab === 'chi_tieu' && (
                        <ChiTieuTab
                          view={view}
                          canWrite={view.quan_ly && view.dot.trang_thai === 'mo'}
                          onGhiChi={(x) =>
                            act(
                              () => api.ghiChi({ dotId: view.dot.id, ...x }),
                              `Đã ghi phiếu chi ${formatVnd(x.soTien)}.`,
                            )
                          }
                          onHuyChi={(id, lyDo) => act(() => api.huyChi(id, lyDo), 'Đã hủy phiếu chi.')}
                        />
                      )}

                      {activeTab === 'bao_cao' && (
                        <BaoCaoTab
                          view={view}
                          tenHo={tenHo || ''}
                          thuQuy={thuQuyTen}
                          showToast={showToast}
                          onPrint={moTrangIn}
                          onCongBo={
                            isAdmin
                              ? (congBo) =>
                                  act(
                                    () => api.congBo(view.dot.id, congBo),
                                    congBo ? 'Đã công bố báo cáo cho cả họ.' : 'Đã thôi công bố báo cáo.',
                                  )
                              : null
                          }
                        />
                      )}

                      {activeTab === 'nhat_ky' && (
                        <div className="space-y-1.5">
                          {!nhatKy ? (
                            <p className="text-stone-500 py-4 text-center">Đang tải…</p>
                          ) : nhatKy.length === 0 ? (
                            <p className="text-stone-500 py-4 text-center">Chưa có thao tác nào.</p>
                          ) : (
                            nhatKy.map((n) => (
                              <div key={n.id} className="rounded-lg border border-stone-200 bg-white px-3 py-1.5 text-xs">
                                <span className="text-stone-500">{formatThoiDiem(n.at)}</span> ·{' '}
                                <b>{n.actor_ten}</b> · {HANH_DONG_LABELS[n.hanh_dong] ?? n.hanh_dong}
                                {n.member_id && (
                                  <>
                                    {' '}
                                    · {byId.get(n.member_id)?.ho_ten ?? n.member_id}
                                  </>
                                )}
                                {nhatKyTomTat(n) && <span className="text-stone-600"> — {nhatKyTomTat(n)}</span>}
                              </div>
                            ))
                          )}
                        </div>
                      )}
                    </>
                  )}
                </>
              )}
            </div>
          </>
        )}
      </div>
    </div>
  );
}

/**
 * Thành viên: dòng, phiếu, lần báo của nhà mình; mã QR chuyển khoản và báo
 * "đã đóng" cho từng người; báo cáo thu chi khi Admin đã công bố.
 */
function NhaView({
  view,
  chiName,
  taiKhoan,
  tenHo,
  thuQuy,
  showToast,
  onBao,
  onRut,
}: {
  view: QuyXemDot;
  chiName: (root: string) => string;
  taiKhoan: TaiKhoanQuy | null;
  tenHo: string;
  thuQuy: string;
  showToast: Props['showToast'];
  onBao: (memberId: string, x: { soTien: number; hinhThuc: HinhThuc; ngay: string; ghiChu: string }) => Promise<void>;
  onRut: (id: string) => Promise<void>;
}) {
  const [open, setOpen] = useState<{ id: string; mode: 'qr' | 'bao' } | null>(null);
  const [xemBaoCao, setXemBaoCao] = useState(false);
  const moDot = view.dot.trang_thai === 'mo';
  return (
    <div className="space-y-3">
      <h4 className="font-bold text-red-900">Gia đình bạn</h4>
      {view.dong.length === 0 ? (
        <p className="text-stone-600">
          Gia đình bạn không có tên trong danh sách phải thu của đợt này
          {view.nha_cua_toi.length === 0 && ' (tài khoản chưa gắn với người trên cây)'}.
        </p>
      ) : (
        view.dong.map((d) => {
          const s = trangThaiDong(d);
          const canDong = moDot && (s === 'chua' || s === 'mot_phan');
          const ck = noiDungCkDong(view.dot, d);
          const choXacNhan = view.bao.filter((b) => b.member_id === d.member_id && b.trang_thai === 'cho');
          const mode = open?.id === d.member_id ? open.mode : null;
          const toggle = (m: 'qr' | 'bao') => setOpen(mode === m ? null : { id: d.member_id, mode: m });
          return (
            <div key={d.member_id} className="rounded-lg border border-stone-200 bg-white px-3 py-2">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <div>
                  <div className="font-bold">
                    {d.ho_ten}
                    {ck && <span className="ml-1.5 font-normal text-xs text-stone-500">· mã CK <span className="font-mono">{ck}</span></span>}
                  </div>
                  <div className="text-xs text-stone-700">
                    {s === 'mien'
                      ? `Miễn${d.ly_do_mien ? `: ${d.ly_do_mien}` : ''}`
                      : `Phải thu ${formatVnd(d.phai_thu)} · Đã đóng ${formatVnd(d.da_dong)}`}
                    {d.cong_duc > 0 && ` · Công đức ${formatVnd(d.cong_duc)}`}
                  </div>
                  {choXacNhan.length > 0 && (
                    <div className="text-xs text-amber-800 font-semibold mt-0.5">
                      Đã báo {formatVnd(choXacNhan.reduce((a, b) => a + b.so_tien, 0))}, đang chờ xác nhận
                    </div>
                  )}
                </div>
                <div className="flex items-center gap-1.5 flex-wrap">
                  <span className={`px-2 py-0.5 rounded-full text-xs font-bold border ${STATUS_CLS[s]}`}>{TRANG_THAI_DONG_LABELS[s]}</span>
                  {canDong && taiKhoan && (
                    <button type="button" onClick={() => toggle('qr')} aria-pressed={mode === 'qr'} className={btnSmall}>
                      <QrCode className="w-3.5 h-3.5" /> Chuyển khoản
                    </button>
                  )}
                  {moDot && s !== 'mien' && (
                    <button type="button" onClick={() => toggle('bao')} aria-pressed={mode === 'bao'} className={btnSmall}>
                      <BellRing className="w-3.5 h-3.5" /> Báo đã đóng
                    </button>
                  )}
                </div>
              </div>
              {mode === 'qr' && (
                <div className="mt-2">
                  <QrChuyenKhoan
                    taiKhoan={taiKhoan}
                    soTien={conThieu(d)}
                    noiDung={ck}
                    showToast={showToast}
                    tieuDe={`Chuyển khoản cho ${d.ho_ten}`}
                  />
                  <p className="text-xs text-stone-600 mt-1.5">
                    Chuyển xong, bấm <b>Báo đã đóng</b> để trưởng chi hoặc thủ quỹ biết mà ghi sổ.
                  </p>
                </div>
              )}
              {mode === 'bao' && (
                <div className="mt-2">
                  <BaoDongForm
                    dong={d}
                    onSubmit={async (x) => {
                      await onBao(d.member_id, x);
                      setOpen(null);
                    }}
                    onCancel={() => setOpen(null)}
                  />
                </div>
              )}
            </div>
          );
        })
      )}
      {view.bao.length > 0 && (
        <>
          <h4 className="font-bold text-red-900">Các lần báo đã đóng</h4>
          <BaoList bao={view.bao} onRut={moDot ? onRut : null} />
        </>
      )}
      {view.phieu.length > 0 && (
        <>
          <h4 className="font-bold text-red-900">Phiếu thu của gia đình</h4>
          {view.phieu.map((p) => (
            <PhieuItem key={p.id} p={p} chiName={chiName(p.chi)} canCancel={false} onCancel={async () => undefined} />
          ))}
        </>
      )}
      {view.xem_bao_cao && (
        <div className="space-y-2">
          <button type="button" onClick={() => setXemBaoCao(!xemBaoCao)} aria-expanded={xemBaoCao} className={btnSecondary}>
            <Wallet className="w-4 h-4 text-amber-700" /> {xemBaoCao ? 'Ẩn báo cáo thu chi' : 'Xem báo cáo thu chi, bảng vàng công đức'}
          </button>
          {xemBaoCao && (
            <BaoCaoTab view={view} tenHo={tenHo} thuQuy={thuQuy} showToast={showToast} onCongBo={null} onPrint={moTrangIn} />
          )}
        </div>
      )}
      <p className="text-xs text-stone-600">Thấy sai hoặc cần đóng tiền mặt: liên hệ trưởng chi của bạn.</p>
    </div>
  );
}
