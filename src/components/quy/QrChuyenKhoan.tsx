// Mã QR chuyển khoản VietQR kèm thông tin tài khoản quỹ, số tiền, nội dung.
import { useMemo } from 'react';
import { Copy } from 'lucide-react';
import { chuoiVietQr, formatVnd, type TaiKhoanQuy } from '../../utils/quyHo';
import { qrSvg } from '../../utils/qrSvg';
import { btnSmall, copyText, type ShowToast } from './ui';

function Dong({ nhan, children, chep }: { nhan: string; children: React.ReactNode; chep?: { onClick: () => void; aria: string } }) {
  return (
    <div className="flex items-start justify-between gap-2">
      <div className="min-w-0">
        <div className="text-xs font-bold text-stone-500">{nhan}</div>
        <div className="font-semibold text-stone-900 break-words">{children}</div>
      </div>
      {chep && (
        <button type="button" onClick={chep.onClick} aria-label={chep.aria} className={`${btnSmall} shrink-0`}>
          <Copy size={14} aria-hidden="true" /> Chép
        </button>
      )}
    </div>
  );
}

export function QrChuyenKhoan({
  taiKhoan,
  soTien,
  noiDung,
  showToast,
  tieuDe,
}: {
  taiKhoan: TaiKhoanQuy | null;
  soTien: number;
  noiDung: string;
  showToast: ShowToast;
  tieuDe?: string;
}) {
  const chuoi = useMemo(() => chuoiVietQr(taiKhoan, soTien, noiDung), [taiKhoan, soTien, noiDung]);
  const qr = useMemo(() => {
    if (!chuoi) return null;
    try {
      return qrSvg(chuoi, { margin: 2 });
    } catch {
      return null;
    }
  }, [chuoi]);

  if (!taiKhoan) {
    return (
      <div className="rounded-lg border border-stone-200 bg-stone-50 px-3 py-2 text-stone-600">
        Quỹ chưa có tài khoản nhận tiền (Admin đặt trong Cài đặt quỹ).
      </div>
    );
  }

  return (
    <div className="rounded-xl border border-stone-200 bg-white p-3">
      {tieuDe && <h4 className="font-bold text-stone-900 mb-2">{tieuDe}</h4>}
      <div className="flex flex-col sm:flex-row gap-3 items-center sm:items-start">
        <div className="shrink-0">
          {qr ? (
            <svg
              viewBox={`0 0 ${qr.size} ${qr.size}`}
              shapeRendering="crispEdges"
              role="img"
              aria-label="Mã QR chuyển khoản vào tài khoản quỹ"
              className="w-[180px] h-[180px] rounded-lg border border-stone-200"
            >
              <rect width={qr.size} height={qr.size} fill="#fff" />
              <path d={qr.path} fill="#000" />
            </svg>
          ) : (
            <div className="w-[180px] h-[180px] rounded-lg border border-rose-200 bg-rose-50 text-rose-800 p-3 flex items-center text-center">
              Tài khoản quỹ chưa đúng, báo Admin kiểm tra
            </div>
          )}
        </div>
        <div className="w-full min-w-0 space-y-2">
          <Dong nhan="Ngân hàng">{taiKhoan.nganHang}</Dong>
          <Dong
            nhan="Số tài khoản"
            chep={{
              aria: 'Chép số tài khoản',
              onClick: () => void copyText(taiKhoan.soTaiKhoan, showToast, 'Đã chép số tài khoản.'),
            }}
          >
            {taiKhoan.soTaiKhoan}
          </Dong>
          <Dong nhan="Chủ tài khoản">{taiKhoan.chuTaiKhoan || '—'}</Dong>
          <Dong
            nhan="Số tiền"
            chep={
              soTien > 0
                ? { aria: 'Chép số tiền', onClick: () => void copyText(String(soTien), showToast, 'Đã chép số tiền.') }
                : undefined
            }
          >
            {soTien > 0 ? formatVnd(soTien) : 'Tùy tâm (nhập khi chuyển)'}
          </Dong>
          <Dong
            nhan="Nội dung chuyển khoản"
            chep={
              noiDung
                ? { aria: 'Chép nội dung chuyển khoản', onClick: () => void copyText(noiDung, showToast, 'Đã chép nội dung chuyển khoản.') }
                : undefined
            }
          >
            {noiDung ? <span className="font-mono">{noiDung}</span> : <span className="text-stone-500">Chưa có</span>}
          </Dong>
        </div>
      </div>
      <p className="text-sm text-stone-600 mt-2">
        Quét bằng app ngân hàng. Giữ nguyên nội dung chuyển khoản để quỹ ghi sổ nhanh.
      </p>
      {!noiDung && (
        <p className="text-sm text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-2.5 py-1.5 mt-2">
          Chưa có mã người: ghi họ tên người đóng vào nội dung chuyển khoản.
        </p>
      )}
    </div>
  );
}
