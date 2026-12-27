// Tab "Báo cáo" của màn Quỹ họ: tồn quỹ, thu chi, bảng vàng công đức, in, tin nhắn Zalo.
import { useEffect, useMemo, useState } from 'react';
import { ClipboardCopy, Eye, EyeOff, MessageSquare, Printer, X } from 'lucide-react';
import {
  HANG_MUC_LABELS,
  chiLabel,
  formatNgay,
  formatThoiDiem,
  formatVnd,
  ghiChuTonDauLech,
  htmlBangVang,
  htmlBaoCao,
  tenBangVang,
  tinNhanBaoCao,
  type QuyXemDot,
} from '../../utils/quyHo';
import { btnPrimary, btnSecondary, copyText, inputCls, type ShowToast } from './ui';

function StatCard({ label, value, sub, strong, negative }: { label: string; value: number; sub?: string; strong?: boolean; negative?: boolean }) {
  return (
    <div className={`rounded-xl border p-3 ${strong ? 'border-amber-300 bg-amber-50' : 'border-stone-200 bg-white'}`}>
      <div className="text-xs font-bold text-stone-600">{label}</div>
      <div className={`font-extrabold ${strong ? 'text-2xl' : 'text-lg'} ${negative ? 'text-red-700' : 'text-stone-900'}`}>{formatVnd(value)}</div>
      {sub && <div className="text-xs text-stone-600">{sub}</div>}
    </div>
  );
}

export function BaoCaoTab({
  view,
  tenHo,
  thuQuy,
  showToast,
  onCongBo,
  onPrint,
}: {
  view: QuyXemDot;
  tenHo: string;
  thuQuy: string;
  showToast: ShowToast;
  onCongBo: ((congBo: boolean) => Promise<void>) | null;
  onPrint: (html: string) => void;
}) {
  const quy = view.quy;
  const [kemBangVang, setKemBangVang] = useState(true);
  const [zaloOpen, setZaloOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const auto = useMemo(
    () => (quy ? tinNhanBaoCao(view.dot, quy, view.bang_vang, { kemBangVang }) : ''),
    [view.dot, quy, view.bang_vang, kemBangVang],
  );
  const [text, setText] = useState(auto);
  useEffect(() => setText(auto), [auto]);

  if (!quy) {
    return <p className="text-stone-600">Báo cáo thu chi của đợt này chưa được công bố.</p>;
  }

  const chiHopLe = view.phieu_chi.filter((p) => !p.huy);
  const dot = view.dot;

  const doiCongBo = async (congBo: boolean) => {
    if (!onCongBo) return;
    if (
      congBo &&
      !window.confirm(
        'Công bố báo cáo cho cả họ?\n\nMọi thành viên sẽ xem được tổng thu chi, các khoản chi và bảng vàng công đức. Người ẩn danh hiện là "Người hảo tâm".',
      )
    )
      return;
    setBusy(true);
    setError('');
    try {
      await onCongBo(congBo);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  const inBaoCao = () =>
    onPrint(
      htmlBaoCao(
        view.dot,
        { quy, bao_cao_chi: view.bao_cao_chi, phieu_chi: view.phieu_chi, bang_vang: view.bang_vang },
        { tenHo, thuQuy, kemBangVang },
      ),
    );

  return (
    <div className="space-y-4">
      {onCongBo && (
        <div className={`rounded-xl border p-3 space-y-2 ${dot.cong_bo ? 'border-emerald-200 bg-emerald-50' : 'border-amber-200 bg-amber-50'}`}>
          <p className="font-semibold text-stone-900">
            {dot.cong_bo
              ? `Đã công bố cho mọi thành viên lúc ${formatThoiDiem(dot.cong_bo_luc)}`
              : 'Chưa công bố: thành viên chưa xem được báo cáo.'}
          </p>
          <button type="button" disabled={busy} onClick={() => doiCongBo(!dot.cong_bo)} className={dot.cong_bo ? btnSecondary : btnPrimary}>
            {dot.cong_bo ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
            {dot.cong_bo ? 'Thôi công bố' : 'Công bố cho cả họ'}
          </button>
          {error && <p className="text-rose-700 font-semibold">{error}</p>}
        </div>
      )}

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-2">
        <StatCard label="Tồn quỹ đầu" value={quy.ton_dau} />
        <StatCard
          label="Tổng thu"
          value={quy.tong_thu}
          sub={`Tiền suất ${formatVnd(quy.thu_dinh)} / công đức ${formatVnd(quy.thu_cong_duc)}${quy.so_nguoi_cong_duc ? ` (${quy.so_nguoi_cong_duc} người)` : ''}`}
        />
        <StatCard label="Tổng chi" value={quy.tong_chi} />
        <StatCard label="Tồn quỹ cuối" value={quy.ton_cuoi} strong negative={quy.ton_cuoi < 0} />
      </div>
      {quy.ton_dau_lech !== 0 && (
        <p className="text-xs text-amber-900 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2">
          {ghiChuTonDauLech(quy)} Số trong báo cáo đã chốt được giữ nguyên; muốn tính lại theo sổ hiện tại thì Admin mở lại đợt rồi chốt lại.
        </p>
      )}
      <div className="text-xs text-stone-600 space-y-0.5">
        <p>
          Thu: tiền mặt {formatVnd(quy.thu_tien_mat)} / chuyển khoản {formatVnd(quy.thu_chuyen_khoan)}.
        </p>
        <p>
          Chi: tiền mặt {formatVnd(quy.chi_tien_mat)} / chuyển khoản {formatVnd(quy.chi_chuyen_khoan)}.
        </p>
        <p>Tồn đầu = số dư đầu trong Cài đặt quỹ + thu − chi của các đợt trước.</p>
      </div>

      <section>
        <h4 className="font-bold text-stone-900 mb-1">Chi theo hạng mục</h4>
        {quy.theo_hang_muc.length === 0 ? (
          <p className="text-stone-500">Chưa có khoản chi.</p>
        ) : (
          <div className="overflow-x-auto rounded-lg border border-stone-200 bg-white">
            <table className="w-full text-left">
              <thead className="bg-stone-50 text-xs text-stone-600">
                <tr>
                  <th className="px-3 py-1.5">Hạng mục</th>
                  <th className="px-3 py-1.5 text-center">Số phiếu</th>
                  <th className="px-3 py-1.5 text-right">Số tiền</th>
                </tr>
              </thead>
              <tbody>
                {quy.theo_hang_muc.map((h) => (
                  <tr key={h.hang_muc} className="border-t border-stone-100">
                    <td className="px-3 py-1.5">{HANG_MUC_LABELS[h.hang_muc]}</td>
                    <td className="px-3 py-1.5 text-center">{h.so_phieu}</td>
                    <td className="px-3 py-1.5 text-right font-semibold">{formatVnd(h.so_tien)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section>
        <h4 className="font-bold text-stone-900 mb-1">Tiền suất theo chi</h4>
        {view.bao_cao_chi.length === 0 ? (
          <p className="text-stone-500">Chưa có số liệu theo chi.</p>
        ) : (
          <div className="overflow-x-auto rounded-lg border border-stone-200 bg-white">
            <table className="w-full text-left">
              <thead className="bg-stone-50 text-xs text-stone-600">
                <tr>
                  <th className="px-3 py-1.5">Chi</th>
                  <th className="px-3 py-1.5 text-center">Đã đủ</th>
                  <th className="px-3 py-1.5 text-right">Phải thu</th>
                  <th className="px-3 py-1.5 text-right">Đã thu</th>
                  <th className="px-3 py-1.5 text-right">Còn thiếu</th>
                </tr>
              </thead>
              <tbody>
                {view.bao_cao_chi.map((c) => (
                  <tr key={c.root_id || 'khong-chi'} className="border-t border-stone-100">
                    <td className="px-3 py-1.5">{chiLabel(c)}</td>
                    <td className="px-3 py-1.5 text-center">
                      {c.so_du}/{c.so_can_thu}
                    </td>
                    <td className="px-3 py-1.5 text-right">{formatVnd(c.phai_thu)}</td>
                    <td className="px-3 py-1.5 text-right">{formatVnd(c.da_thu)}</td>
                    <td className={`px-3 py-1.5 text-right font-semibold ${c.con_thieu ? 'text-rose-700' : ''}`}>{c.con_thieu ? formatVnd(c.con_thieu) : ''}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <details className="rounded-lg border border-stone-200 bg-white">
        <summary className="px-3 py-2 font-bold text-stone-900 cursor-pointer">Các khoản chi ({chiHopLe.length})</summary>
        {chiHopLe.length === 0 ? (
          <p className="px-3 pb-3 text-stone-500">Chưa có khoản chi.</p>
        ) : (
          <ul className="px-3 pb-3 space-y-1.5">
            {chiHopLe.map((p) => (
              <li key={p.id} className="flex items-start justify-between gap-2 border-t border-stone-100 pt-1.5">
                <div className="min-w-0">
                  <div className="font-semibold text-stone-900">{p.noi_dung}</div>
                  <div className="text-xs text-stone-600">
                    {formatNgay(p.ngay_chi)} · {HANG_MUC_LABELS[p.hang_muc]}
                  </div>
                </div>
                <span className="font-bold text-rose-700 whitespace-nowrap">{formatVnd(p.so_tien)}</span>
              </li>
            ))}
          </ul>
        )}
      </details>

      <section>
        <h4 className="font-bold text-stone-900 mb-1">Bảng vàng công đức</h4>
        {view.bang_vang.length === 0 ? (
          <p className="text-stone-500">Chưa có ai công đức.</p>
        ) : (
          <ol className="rounded-lg border border-amber-200 bg-amber-50/50 divide-y divide-amber-100">
            {view.bang_vang.map((b, i) => (
              <li key={`${b.member_id}-${i}`} className="flex items-center justify-between gap-2 px-3 py-1.5">
                <span className="min-w-0">
                  <span className="text-stone-500">{i + 1}.</span> <span className="font-semibold text-stone-900">{tenBangVang(b, view.quan_ly)}</span>
                  {b.so_lan > 1 && <span className="ml-1 text-xs text-stone-600">({b.so_lan} lần)</span>}
                </span>
                <span className="font-bold text-amber-800 whitespace-nowrap">{formatVnd(b.so_tien)}</span>
              </li>
            ))}
          </ol>
        )}
      </section>

      <label className="flex items-center gap-2 text-sm cursor-pointer">
        <input type="checkbox" checked={kemBangVang} onChange={(e) => setKemBangVang(e.target.checked)} />
        Kèm bảng vàng công đức
      </label>

      <div className="flex flex-wrap gap-2">
        <button type="button" onClick={inBaoCao} className={btnSecondary}>
          <Printer className="w-4 h-4" /> In báo cáo
        </button>
        <button type="button" onClick={() => onPrint(htmlBangVang(view.dot, view.bang_vang, { tenHo }))} className={btnSecondary}>
          <Printer className="w-4 h-4" /> In bảng vàng
        </button>
        <button type="button" onClick={() => setZaloOpen((v) => !v)} className={btnSecondary}>
          <MessageSquare className="w-4 h-4" /> Tin nhắn Zalo
        </button>
      </div>

      {zaloOpen && (
        <div className="rounded-xl border border-sky-200 bg-sky-50/60 p-3 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <h4 className="font-bold text-sky-950">Tin nhắn báo cáo</h4>
            <button
              type="button"
              aria-label="Đóng tin nhắn"
              onClick={() => setZaloOpen(false)}
              className="w-8 h-8 flex items-center justify-center rounded-lg hover:bg-sky-100 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
          <textarea
            aria-label="Nội dung tin nhắn"
            value={text}
            onChange={(e) => setText(e.target.value)}
            rows={Math.min(18, text.split('\n').length + 1)}
            className={`${inputCls} w-full font-mono text-xs`}
          />
          <button
            type="button"
            onClick={() => copyText(text, showToast, 'Đã chép báo cáo, dán vào nhóm Zalo của họ.')}
            className={btnPrimary}
          >
            <ClipboardCopy className="w-4 h-4" /> Chép tin nhắn
          </button>
        </div>
      )}
    </div>
  );
}
