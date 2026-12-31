import { useEffect, useId, useState } from 'react';
import { ArrowDown, ArrowLeft, ArrowUp, ClipboardPaste, Copy, Download, Flame, Pencil, Plus, Printer, Search, Trash2, X } from 'lucide-react';
import { useDialog } from '../hooks/useDialog';
import { luuDanhSach, taiDanhSach, xoaDanhSach } from '../lib/danhSachHuong';
import { moTrangIn } from '../lib/quyHo';
import { triggerFileDownload } from '../utils/csv';
import {
  DONG_TIEU_DE,
  DONG_TRONG,
  bangCsv,
  docBang,
  htmlDanhSach,
  locDongHuong,
  loiDanhSach,
  phanMung,
  tinNhanDanhSach,
  tongTien,
  type DanhSachHuong,
  type DanhSachNhap,
  type DongHuong,
} from '../utils/danhSachHuong';
import { formatNgay, formatVnd, groupDigits } from '../utils/quyHo';
import { MoneyInput, btnPrimary, btnSecondary, copyText, errText, inputCls, type ShowToast } from './quy/ui';

interface Props {
  open: boolean;
  canEdit: boolean;
  tenHo: string;
  onClose: () => void;
  showToast: ShowToast;
}

const nut = 'min-h-11 text-base';

/** Chỉ dựng khung khi mở, để mỗi lần mở là tải lại và bắt đầu từ đầu. */
export function DanhSachHuongModal(props: Props) {
  return props.open ? <NoiDung {...props} /> : null;
}

/**
 * Danh sách thắp hương, mừng, công đức của một dịp (khánh thành nhà thờ họ…),
 * chép theo sổ giấy. Mọi người đã duyệt xem, tìm, in; Admin nhập và sửa.
 * Không cộng vào sổ quỹ.
 */
function NoiDung({ canEdit, tenHo, onClose, showToast }: Props) {
  const [ds, setDs] = useState<DanhSachHuong[] | null>(null);
  const [loi, setLoi] = useState('');
  const [chonId, setChonId] = useState('');
  const [q, setQ] = useState('');
  const [sua, setSua] = useState<{ cu: DanhSachHuong | null; nhap: DanhSachNhap } | null>(null);
  const [daDoi, setDaDoi] = useState(false);
  const [busy, setBusy] = useState(false);
  const titleId = useId();

  useEffect(() => {
    let con = true;
    taiDanhSach().then(
      (kq) => con && setDs(kq),
      (e: unknown) => con && setLoi(errText(e)),
    );
    return () => {
      con = false;
    };
  }, []);

  const boSua = () => !daDoi || window.confirm('Bỏ phần đang sửa, không lưu?');
  const dong = () => {
    if (!busy && (!sua || boSua())) onClose();
  };
  const dialogProps = useDialog(true, { onClose: dong, closeOnEsc: !sua, labelledBy: titleId });

  // Chỉ có một danh sách thì mở luôn, khỏi bấm thêm một lần.
  const chon = ds?.find((d) => d.id === chonId) ?? (ds?.length === 1 ? ds[0] : undefined);

  const moSua = (cu: DanhSachHuong | null) => {
    setSua({
      cu,
      nhap: cu
        ? { tieu_de: cu.tieu_de, ngay: cu.ngay, ghi_chu: cu.ghi_chu, dong: cu.dong }
        : { tieu_de: '', ngay: '', ghi_chu: '', dong: [] },
    });
    setDaDoi(false);
  };

  const luu = async () => {
    if (!sua || busy) return;
    const l = loiDanhSach(sua.nhap);
    if (l) return showToast(l, 'error');
    setBusy(true);
    try {
      const truoc = new Set((ds ?? []).map((d) => d.id));
      const kq = await luuDanhSach(sua.cu, sua.nhap);
      setDs(kq);
      setChonId(sua.cu?.id ?? kq.find((d) => !truoc.has(d.id))?.id ?? '');
      setSua(null);
      showToast('Đã lưu danh sách.', 'success');
    } catch (e) {
      showToast(errText(e), 'error');
    } finally {
      setBusy(false);
    }
  };

  const xoa = async (d: DanhSachHuong) => {
    if (busy || !window.confirm(`Xóa hẳn "${d.tieu_de}" (${d.dong.length} dòng)? Không lấy lại được. Nên bấm Tải CSV để giữ một bản trước.`)) return;
    setBusy(true);
    try {
      setDs(await xoaDanhSach(d.id));
      setChonId('');
      showToast('Đã xóa danh sách.', 'success');
    } catch (e) {
      showToast(errText(e), 'error');
    } finally {
      setBusy(false);
    }
  };

  const loc = chon ? locDongHuong(chon.dong, q) : [];

  return (
    <div className="fixed inset-0 z-[60] bg-black/50 flex items-end sm:items-center justify-center" onClick={sua ? undefined : dong}>
      <div
        {...dialogProps}
        className="bg-white w-full sm:max-w-3xl max-h-[92dvh] rounded-t-2xl sm:rounded-2xl shadow-xl flex flex-col outline-none"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-2 px-4 py-3 border-b border-stone-200">
          <h2 id={titleId} className="flex items-center gap-2 font-extrabold text-lg text-red-900 min-w-0">
            <Flame className="w-5 h-5 text-red-800 shrink-0" />
            <span>{sua ? (sua.cu ? 'Sửa danh sách' : 'Thêm danh sách') : 'Sổ thắp hương'}</span>
          </h2>
          <button
            type="button"
            aria-label="Đóng"
            onClick={dong}
            className="w-12 h-12 shrink-0 flex items-center justify-center rounded-xl bg-stone-100 hover:bg-stone-200 cursor-pointer"
          >
            <X className="w-7 h-7" />
          </button>
        </div>

        {sua ? (
          <FormSua
            nhap={sua.nhap}
            busy={busy}
            onChange={(nhap) => {
              setSua({ ...sua, nhap });
              setDaDoi(true);
            }}
            onLuu={() => void luu()}
            onHuy={() => boSua() && setSua(null)}
          />
        ) : (
          <div className="flex-1 overflow-y-auto px-4 py-3 space-y-3 text-base">
            {!ds && <p className="py-8 text-center text-stone-700">{loi || 'Đang tải…'}</p>}

            {ds && !chon && (
              <>
                {ds.length === 0 && <p className="py-8 text-center text-stone-600">Chưa có danh sách nào.</p>}
                <ul className="space-y-2">
                  {ds.map((d) => (
                    <li key={d.id}>
                      <button
                        type="button"
                        onClick={() => {
                          setChonId(d.id);
                          setQ('');
                        }}
                        className="w-full text-left rounded-xl border border-stone-200 hover:bg-amber-50 px-3 py-3 cursor-pointer"
                      >
                        <span className="block font-bold text-stone-900">{d.tieu_de}</span>
                        <span className="block text-stone-600">
                          {[d.ngay && formatNgay(d.ngay), `${d.dong.length} dòng`].filter(Boolean).join(' • ')}
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
                {canEdit && (
                  <button type="button" onClick={() => moSua(null)} className={`${btnPrimary} ${nut}`}>
                    <Plus className="w-4 h-4" /> Thêm danh sách
                  </button>
                )}
              </>
            )}

            {chon && (
              <>
                {(ds?.length ?? 0) > 1 && (
                  <button type="button" onClick={() => setChonId('')} className={`${btnSecondary} ${nut}`}>
                    <ArrowLeft className="w-4 h-4" /> Các danh sách khác
                  </button>
                )}
                <div>
                  <h3 className="text-xl font-extrabold text-stone-900">{chon.tieu_de}</h3>
                  {chon.ngay && <p className="text-stone-700">Ngày {formatNgay(chon.ngay)}</p>}
                  {chon.ghi_chu && <p className="text-stone-700 whitespace-pre-wrap">{chon.ghi_chu}</p>}
                  <p className="font-bold text-red-900">
                    {groupDigits(chon.dong.length)} dòng
                    {tongTien(chon.dong) > 0 && `, tổng ${formatVnd(tongTien(chon.dong))}`}
                  </p>
                </div>
                <div className="flex flex-wrap gap-2">
                  <button type="button" onClick={() => moTrangIn(htmlDanhSach(chon, tenHo))} className={`${btnSecondary} ${nut}`}>
                    <Printer className="w-4 h-4" /> In
                  </button>
                  <button
                    type="button"
                    onClick={() => void copyText(tinNhanDanhSach(chon), showToast, 'Đã chép, dán vào Zalo được.')}
                    className={`${btnSecondary} ${nut}`}
                  >
                    <Copy className="w-4 h-4" /> Chép gửi Zalo
                  </button>
                  {canEdit && (
                    <>
                      <button
                        type="button"
                        onClick={() => triggerFileDownload(bangCsv(chon.dong), 'danh-sach-thap-huong.csv', 'text/csv;charset=utf-8')}
                        className={`${btnSecondary} ${nut}`}
                      >
                        <Download className="w-4 h-4" /> Tải CSV
                      </button>
                      <button type="button" onClick={() => moSua(chon)} className={`${btnSecondary} ${nut}`}>
                        <Pencil className="w-4 h-4" /> Sửa
                      </button>
                      <button type="button" onClick={() => moSua(null)} className={`${btnSecondary} ${nut}`}>
                        <Plus className="w-4 h-4" /> Danh sách khác
                      </button>
                      <button type="button" disabled={busy} onClick={() => void xoa(chon)} className={`${btnSecondary} ${nut} text-red-800`}>
                        <Trash2 className="w-4 h-4" /> Xóa
                      </button>
                    </>
                  )}
                </div>
                <div className="relative">
                  <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-stone-400" />
                  <input
                    value={q}
                    onChange={(e) => setQ(e.target.value)}
                    placeholder="Tìm tên, địa chỉ… (không cần dấu)"
                    aria-label="Tìm trong danh sách"
                    className="w-full min-h-11 pl-9 pr-3 py-2 rounded-xl border border-stone-300 bg-white text-base"
                  />
                </div>
                <ol className="divide-y divide-stone-200 border-y border-stone-200">
                  {loc.map(({ stt, d }) => (
                    <li key={stt} className="py-2 flex gap-3">
                      <span className="w-9 shrink-0 text-right text-stone-500">{stt}</span>
                      <span className="flex-1 min-w-0 sm:flex sm:justify-between sm:gap-4">
                        <span className="block min-w-0 break-words">
                          <span className="font-bold text-stone-900">{d.ten}</span>
                          {d.dia_chi && <span className="text-stone-600"> ({d.dia_chi})</span>}
                          {d.ghi_chu && <span className="block text-stone-600">{d.ghi_chu}</span>}
                        </span>
                        <span className="block font-semibold text-red-900 break-words sm:text-right sm:max-w-[45%]">{phanMung(d)}</span>
                      </span>
                    </li>
                  ))}
                </ol>
                {loc.length === 0 && <p className="py-4 text-center text-stone-600">{q ? 'Không tìm thấy.' : 'Chưa có ai trong danh sách.'}</p>}
              </>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

function FormSua({
  nhap,
  busy,
  onChange,
  onLuu,
  onHuy,
}: {
  nhap: DanhSachNhap;
  busy: boolean;
  onChange: (n: DanhSachNhap) => void;
  onLuu: () => void;
  onHuy: () => void;
}) {
  const [moDan, setMoDan] = useState(nhap.dong.length === 0);
  const [bang, setBang] = useState('');
  const [loi, setLoi] = useState<string[]>([]);
  const datDong = (dong: DongHuong[]) => onChange({ ...nhap, dong });
  const suaO = (i: number, o: Partial<DongHuong>) => datDong(nhap.dong.map((d, k) => (k === i ? { ...d, ...o } : d)));
  const doiCho = (i: number, j: number) => {
    const moi = [...nhap.dong];
    [moi[i], moi[j]] = [moi[j], moi[i]];
    datDong(moi);
  };
  const themBang = () => {
    const kq = docBang(bang);
    setLoi(kq.loi.length > 0 ? kq.loi : kq.dong.length === 0 ? ['Chưa có dòng nào để thêm.'] : []);
    if (kq.loi.length > 0 || kq.dong.length === 0) return;
    datDong([...nhap.dong, ...kq.dong]);
    setBang('');
    setMoDan(false);
  };
  const o = `${inputCls} w-full min-h-11 text-base`;

  return (
    <>
      <div className="flex-1 overflow-y-auto px-4 py-3 space-y-3 text-base">
        <label className="block font-semibold">
          Tên danh sách
          <input
            value={nhap.tieu_de}
            maxLength={200}
            onChange={(e) => onChange({ ...nhap, tieu_de: e.target.value })}
            placeholder="Thắp hương khánh thành nhà thờ họ"
            className={`${o} font-normal`}
          />
        </label>
        <label className="block font-semibold">
          Ngày (dương lịch, không rõ thì để trống)
          <input type="date" value={nhap.ngay} onChange={(e) => onChange({ ...nhap, ngay: e.target.value })} className={`${o} font-normal`} />
        </label>
        <label className="block font-semibold">
          Ghi chú chung
          <textarea
            value={nhap.ghi_chu}
            maxLength={2000}
            rows={2}
            onChange={(e) => onChange({ ...nhap, ghi_chu: e.target.value })}
            className={`${o} font-normal`}
          />
        </label>

        {moDan ? (
          <div className="rounded-xl border border-amber-300 bg-amber-50 p-3 space-y-2">
            <label className="block font-semibold">
              Dán bảng từ Excel hoặc nội dung tệp CSV
              <span className="block font-normal text-stone-700">Thứ tự cột: {DONG_TIEU_DE.replace(/;/g, ', ')}.</span>
              <textarea value={bang} rows={6} onChange={(e) => setBang(e.target.value)} className={`${o} font-normal`} />
            </label>
            <label className="block font-semibold">
              Hoặc chọn tệp CSV
              <input
                type="file"
                accept=".csv,.txt,text/csv"
                className="block mt-1 font-normal"
                onChange={(e) => {
                  void e.target.files?.[0]?.text().then(setBang);
                  e.target.value = '';
                }}
              />
            </label>
            {loi.length > 0 && (
              <ul role="alert" className="text-red-800 list-disc pl-5">
                {loi.slice(0, 10).map((l, i) => (
                  <li key={i}>{l}</li>
                ))}
                {loi.length > 10 && <li>Còn {loi.length - 10} lỗi nữa.</li>}
              </ul>
            )}
            <button type="button" onClick={themBang} className={`${btnPrimary} ${nut}`}>
              Thêm vào cuối danh sách
            </button>
          </div>
        ) : (
          <button type="button" onClick={() => setMoDan(true)} className={`${btnSecondary} ${nut}`}>
            <ClipboardPaste className="w-4 h-4" /> Dán bảng, nhập tệp CSV
          </button>
        )}

        <ol className="space-y-2">
          {nhap.dong.map((d, i) => (
            <li key={i} className="rounded-xl border border-stone-200 p-2 space-y-2">
              <div className="flex flex-wrap sm:flex-nowrap items-center justify-end gap-2">
                <span className="w-8 shrink-0 text-right text-stone-500">{i + 1}</span>
                <input aria-label={`Dòng ${i + 1}: họ tên`} placeholder="Họ tên" value={d.ten} onChange={(e) => suaO(i, { ten: e.target.value })} className={`${inputCls} flex-1 min-w-[75%] sm:min-w-0 min-h-11 text-base font-bold`} />
                <button type="button" aria-label={`Đưa dòng ${i + 1} lên`} disabled={i === 0} onClick={() => doiCho(i, i - 1)} className={`${btnSecondary} ${nut}`}>
                  <ArrowUp className="w-4 h-4" />
                </button>
                <button type="button" aria-label={`Đưa dòng ${i + 1} xuống`} disabled={i === nhap.dong.length - 1} onClick={() => doiCho(i, i + 1)} className={`${btnSecondary} ${nut}`}>
                  <ArrowDown className="w-4 h-4" />
                </button>
                <button type="button" aria-label={`Bỏ dòng ${i + 1}`} onClick={() => datDong(nhap.dong.filter((_, k) => k !== i))} className={`${btnSecondary} ${nut} text-red-800`}>
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
              <div className="grid sm:grid-cols-2 gap-2 sm:pl-10">
                <input aria-label={`Dòng ${i + 1}: địa chỉ`} placeholder="Địa chỉ" value={d.dia_chi} onChange={(e) => suaO(i, { dia_chi: e.target.value })} className={o} />
                <div>
                  <MoneyInput
                    ariaLabel={`Dòng ${i + 1}: số tiền`}
                    value={d.so_tien ? groupDigits(d.so_tien) : ''}
                    onChange={(v) => suaO(i, { so_tien: Number(v.replace(/\D/g, '').slice(0, 12)) || 0 })}
                  />
                </div>
                <input aria-label={`Dòng ${i + 1}: hiện vật`} placeholder="Hiện vật" value={d.hien_vat} onChange={(e) => suaO(i, { hien_vat: e.target.value })} className={o} />
                <input aria-label={`Dòng ${i + 1}: ghi chú`} placeholder="Ghi chú" value={d.ghi_chu} onChange={(e) => suaO(i, { ghi_chu: e.target.value })} className={o} />
              </div>
            </li>
          ))}
        </ol>
        <button type="button" onClick={() => datDong([...nhap.dong, DONG_TRONG])} className={`${btnSecondary} ${nut}`}>
          <Plus className="w-4 h-4" /> Thêm một dòng
        </button>
      </div>
      <div className="flex flex-wrap items-center gap-2 px-4 py-3 border-t border-stone-200">
        <button type="button" disabled={busy} onClick={onLuu} className={`${btnPrimary} ${nut}`}>
          {busy ? 'Đang lưu…' : 'Lưu danh sách'}
        </button>
        <button type="button" disabled={busy} onClick={onHuy} className={`${btnSecondary} ${nut}`}>
          Hủy
        </button>
        <button
          type="button"
          onClick={() => triggerFileDownload(bangCsv(nhap.dong), 'danh-sach-thap-huong.csv', 'text/csv;charset=utf-8')}
          className={`${btnSecondary} ${nut}`}
        >
          <Download className="w-4 h-4" /> Tải CSV
        </button>
        <span className="text-stone-700">
          {nhap.dong.length} dòng, tổng {formatVnd(tongTien(nhap.dong))}
        </span>
      </div>
    </>
  );
}
