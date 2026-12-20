import React, { useCallback, useEffect, useId, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Info,
  RefreshCw,
  ShieldCheck,
  ScrollText,
  UserCog,
  X,
  XCircle,
} from 'lucide-react';
import { useDialog } from '../hooks/useDialog';
import { supabase } from '../lib/supabase';
import { PrintView } from './PrintView';
import {
  DICH_VU_BAN_GIAO,
  TEN_SAO_LUU,
  baoLauTruoc,
  cachDangNhap,
  danhGiaHeThong,
  ngayGio,
  ngayThang,
  normalizeSystemStatus,
  tenAdmin,
  type MucDo,
  type SystemStatus,
} from '../utils/heThong';
import { formatBytes } from '../utils/suKien';

async function fetchSystemStatus(): Promise<SystemStatus> {
  if (!supabase) throw new Error('Bản chạy thử trên máy chưa nối máy chủ nên chưa xem được tình trạng hệ thống.');
  const { data, error } = await supabase.rpc('system_status');
  if (error) {
    if (/system_status|function .* does not exist|schema cache/i.test(error.message)) {
      throw new Error('Database chưa chạy bản SQL mới. Admin chạy lại supabase/schema.sql rồi supabase/migrations/101_quy_ho.sql trong SQL Editor của Supabase, rồi tải lại trang.');
    }
    if (/Chi Admin/i.test(error.message)) throw new Error('Chỉ Admin xem được tình trạng hệ thống.');
    throw new Error(`Chưa tải được tình trạng hệ thống: ${error.message}`);
  }
  return normalizeSystemStatus(data);
}

const MUC_DO_STYLE: Record<MucDo, { box: string; icon: React.ComponentType<{ className?: string }>; iconCls: string }> = {
  loi: { box: 'bg-rose-50 border-rose-300', icon: XCircle, iconCls: 'text-rose-700' },
  canh_bao: { box: 'bg-amber-50 border-amber-300', icon: AlertTriangle, iconCls: 'text-amber-700' },
  luu_y: { box: 'bg-sky-50 border-sky-200', icon: Info, iconCls: 'text-sky-700' },
  tot: { box: 'bg-emerald-50 border-emerald-200', icon: CheckCircle2, iconCls: 'text-emerald-700' },
};

/**
 * Quản trị → Tình trạng hệ thống (chỉ Admin): có mấy Admin, sao lưu tự động
 * còn chạy không, kho ảnh còn chỗ không; nút in Sổ bàn giao để cất ở nhà thờ
 * họ, phòng khi Admin không còn làm được.
 */
export function SystemStatusModal({
  open,
  onClose,
  appVersion,
  siteTitle,
  tenHo,
  onOpenAccounts,
}: {
  open: boolean;
  onClose: () => void;
  appVersion: number;
  siteTitle: string;
  tenHo: string;
  onOpenAccounts: () => void;
}) {
  const titleId = useId();
  const [state, setState] = useState<{ kind: 'loading' } | { kind: 'error'; message: string } | { kind: 'ready'; s: SystemStatus }>({
    kind: 'loading',
  });
  const [printing, setPrinting] = useState(false);
  const dialogProps = useDialog(open && !printing, { onClose, closeOnEsc: true, labelledBy: titleId });

  const load = useCallback(async () => {
    setState({ kind: 'loading' });
    try {
      setState({ kind: 'ready', s: await fetchSystemStatus() });
    } catch (e) {
      setState({ kind: 'error', message: e instanceof Error ? e.message : String(e) });
    }
  }, []);

  useEffect(() => {
    if (!open) return;
    setPrinting(false);
    void load();
  }, [open, load]);

  const now = useMemo(() => new Date(), [state]);
  const viec = useMemo(
    () => (state.kind === 'ready' ? danhGiaHeThong(state.s, { now, appVersion }) : []),
    [state, now, appVersion],
  );

  if (!open) return null;

  if (printing && state.kind === 'ready') {
    return (
      <PrintView title={`Sổ bàn giao trang gia phả — ${ngayThang(now.toISOString())}`} onClose={() => setPrinting(false)}>
        <HandoverSheet s={state.s} now={now} siteTitle={siteTitle} tenHo={tenHo} />
      </PrintView>
    );
  }

  return (
    <div className="fixed inset-0 z-[60] bg-black/50 flex items-end sm:items-center justify-center" onClick={onClose}>
      <div
        {...dialogProps}
        className="bg-white w-full sm:max-w-2xl max-h-[92dvh] rounded-t-2xl sm:rounded-2xl shadow-xl flex flex-col outline-none"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="sticky top-0 z-10 bg-white flex items-center justify-between gap-2 px-4 py-3 border-b border-stone-200">
          <h2 id={titleId} className="flex items-center gap-2 font-extrabold text-lg text-red-900">
            <ShieldCheck className="w-5 h-5 text-red-800" />
            Tình trạng hệ thống
          </h2>
          <button
            type="button"
            aria-label="Đóng"
            onClick={onClose}
            className="w-12 h-12 shrink-0 flex items-center justify-center rounded-xl bg-stone-100 hover:bg-stone-200 cursor-pointer"
          >
            <X className="w-7 h-7" />
          </button>
        </div>

        <div className="overflow-y-auto px-4 py-4 space-y-4 text-base text-stone-800">
          {state.kind === 'loading' && (
            <p className="py-8" role="status">
              Đang kiểm tra…
            </p>
          )}
          {state.kind === 'error' && (
            <div className="py-4 space-y-3">
              <p className="text-red-800" role="alert">
                {state.message}
              </p>
              <button
                type="button"
                onClick={() => void load()}
                className="min-h-11 px-4 rounded-xl bg-stone-100 hover:bg-stone-200 font-semibold cursor-pointer"
              >
                Thử lại
              </button>
            </div>
          )}
          {state.kind === 'ready' && (
            <>
              <p className="text-sm text-stone-600">
                Trang gia phả cần sống lâu hơn một người giữ. Mỗi năm xem lại màn này một lần, và in Sổ bàn giao cất ở
                nhà thờ họ.
              </p>
              <ul className="space-y-2">
                {viec.map((v, i) => {
                  const st = MUC_DO_STYLE[v.mucDo];
                  const Icon = st.icon;
                  return (
                    <li key={i} className={`rounded-xl border p-3 flex gap-3 ${st.box}`}>
                      <Icon className={`w-6 h-6 shrink-0 mt-0.5 ${st.iconCls}`} />
                      <div className="min-w-0">
                        <p className="font-bold text-stone-900">{v.tieuDe}</p>
                        <p className="text-sm text-stone-700 mt-0.5">{v.chiTiet}</p>
                      </div>
                    </li>
                  );
                })}
              </ul>

              <section className="space-y-2">
                <h3 className="font-extrabold text-stone-900">Người giữ quyền Admin</h3>
                <ul className="divide-y divide-stone-200 rounded-xl border border-stone-200">
                  {state.s.admins.map((a, i) => (
                    <li key={i} className="px-3 py-2">
                      <p className="font-semibold">
                        {tenAdmin(a)}
                        {a.laToi && <span className="ml-2 text-xs font-bold text-red-800">(bạn)</span>}
                      </p>
                      <p className="text-sm text-stone-600">
                        Đăng nhập bằng {cachDangNhap(a) || 'chưa rõ'} · lần vào cuối: {a.lanCuoi ? baoLauTruoc(a.lanCuoi, now) : 'chưa rõ'}
                      </p>
                    </li>
                  ))}
                </ul>
                <button
                  type="button"
                  onClick={onOpenAccounts}
                  className="min-h-11 px-4 rounded-xl bg-stone-100 hover:bg-stone-200 font-semibold inline-flex items-center gap-2 cursor-pointer"
                >
                  <UserCog className="w-5 h-5" /> Giao thêm Admin (Tài khoản)
                </button>
              </section>

              <section className="space-y-1">
                <h3 className="font-extrabold text-stone-900">Tài khoản</h3>
                <p className="text-sm">
                  {state.s.admins.length} Admin · {state.s.taiKhoan.truongChi} trưởng chi · {state.s.taiKhoan.thanhVien} thành
                  viên
                  {state.s.taiKhoan.dungChung > 0 ? ' · có tài khoản dùng chung' : ''}
                  {state.s.taiKhoan.choDuyet > 0 ? ` · ${state.s.taiKhoan.choDuyet} người chờ duyệt` : ''}
                  {state.s.taiKhoan.khoa > 0 ? ` · ${state.s.taiKhoan.khoa} tài khoản đã khóa` : ''}. Trên cây có{' '}
                  {state.s.soNguoi.toLocaleString('vi-VN')} người.
                </p>
              </section>

              <section className="space-y-1">
                <h3 className="font-extrabold text-stone-900">Sao lưu tự động (mỗi sáng thứ Hai)</h3>
                {(['database', 'anh'] as const).map((loai) => {
                  const b = state.s.saoLuu[loai];
                  return (
                    <p key={loai} className="text-sm">
                      <span className="font-semibold">{TEN_SAO_LUU[loai]}:</span>{' '}
                      {b.ganNhat
                        ? `${b.ganNhat.ketQua === 'ok' ? 'được' : 'HỎNG'} lúc ${ngayGio(b.ganNhat.luc)}${
                            b.ganNhat.ketQua === 'ok' ? `, ${formatBytes(b.ganNhat.dungLuong)}` : ''
                          }`
                        : 'chưa có lần nào báo về'}
                    </p>
                  );
                })}
                <p className="text-xs text-stone-500">
                  Bản sao lưu nằm trên GitHub (tab Actions), giữ 90 ngày cho dữ liệu, 14 ngày cho ảnh. Mỗi tháng nên tải
                  về cất vào Drive hoặc OneDrive.
                </p>
              </section>

              <section className="space-y-1">
                <h3 className="font-extrabold text-stone-900">Phiên bản database</h3>
                <p className="text-sm">
                  Database đang ở bản <span className="font-semibold">{state.s.phienBan || 'chưa rõ'}</span>, bản web
                  cần {appVersion}
                  {state.s.phienBan >= appVersion ? ' — khớp.' : ' — cần chạy SQL mới (xem việc cần lo ở trên).'}
                </p>
              </section>

              <div className="flex flex-wrap gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setPrinting(true)}
                  className="min-h-12 px-5 rounded-xl bg-red-800 hover:bg-red-900 text-white font-bold inline-flex items-center gap-2 cursor-pointer"
                >
                  <ScrollText className="w-5 h-5" /> In Sổ bàn giao
                </button>
                <button
                  type="button"
                  onClick={() => void load()}
                  className="min-h-12 px-4 rounded-xl bg-stone-100 hover:bg-stone-200 font-semibold inline-flex items-center gap-2 cursor-pointer"
                >
                  <RefreshCw className="w-5 h-5" /> Kiểm tra lại
                </button>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}

const o = 'border border-black px-2 py-1.5 align-top';

/**
 * Sổ bàn giao in trên giấy A4: phần máy biết thì điền sẵn (địa chỉ trang,
 * các Admin, lần sao lưu gần nhất); phần còn lại để trống, viết tay. Không
 * bao giờ in mật khẩu: chỉ ghi mật khẩu cất ở đâu.
 */
export function HandoverSheet({ s, now, siteTitle, tenHo }: { s: SystemStatus; now: Date; siteTitle: string; tenHo: string }) {
  const site = typeof window !== 'undefined' ? window.location.origin : '';
  const supabaseUrl = ((import.meta.env.VITE_SUPABASE_URL as string | undefined) ?? '').trim();
  const db = s.saoLuu.database.lanDuoc;
  const anh = s.saoLuu.anh.lanDuoc;
  const ten = tenHo ? `Họ ${tenHo}` : siteTitle;
  return (
    <div className="text-[11.5pt] leading-snug">
      <h1 className="text-center text-[17pt] font-bold uppercase">Sổ bàn giao trang gia phả</h1>
      <p className="text-center text-[12pt] mt-1">{ten}</p>
      <p className="text-center italic mt-1">Lập ngày {ngayThang(now.toISOString())}. Cất ở nhà thờ họ hoặc giao trưởng họ giữ.</p>
      <p className="mt-3 border border-black p-2">
        Sổ này giúp người sau tiếp quản trang gia phả khi Admin hiện nay không còn làm được. <b>Không viết mật khẩu vào
        sổ.</b> Chỉ ghi mật khẩu cất ở đâu (ví dụ: phong bì niêm phong trong tủ nhà thờ họ, hoặc trưởng họ giữ).
      </p>

      <h2 className="mt-4 text-[13pt] font-bold">1. Trang gia phả</h2>
      <table className="w-full border-collapse mt-1">
        <tbody>
          <tr>
            <td className={`${o} w-[38%]`}>Địa chỉ trang web</td>
            <td className={o}>{site}</td>
          </tr>
          <tr>
            <td className={o}>Database (Supabase)</td>
            <td className={`${o} break-all`}>{supabaseUrl || '(bản chạy thử, chưa nối máy chủ)'}</td>
          </tr>
          <tr>
            <td className={o}>Số người trên cây lúc lập sổ</td>
            <td className={o}>{s.soNguoi.toLocaleString('vi-VN')}</td>
          </tr>
          <tr>
            <td className={o}>Sao lưu dữ liệu gần nhất</td>
            <td className={o}>{db ? `${ngayGio(db.luc)} (${formatBytes(db.dungLuong)})` : 'chưa có'}</td>
          </tr>
          <tr>
            <td className={o}>Sao lưu ảnh gần nhất</td>
            <td className={o}>{anh ? `${ngayGio(anh.luc)} (${formatBytes(anh.dungLuong)})` : 'chưa có'}</td>
          </tr>
          <tr>
            <td className={o}>Bản sao lưu tải về cất ở</td>
            <td className={o}>&nbsp;</td>
          </tr>
        </tbody>
      </table>

      <h2 className="mt-4 text-[13pt] font-bold">2. Người đang giữ quyền Admin</h2>
      <table className="w-full border-collapse mt-1">
        <thead>
          <tr>
            <th className={`${o} text-left`}>Họ tên</th>
            <th className={`${o} text-left`}>Đăng nhập bằng</th>
            <th className={`${o} text-left`}>Số điện thoại (viết tay)</th>
          </tr>
        </thead>
        <tbody>
          {s.admins.map((a, i) => (
            <tr key={i}>
              <td className={o}>{tenAdmin(a)}</td>
              <td className={`${o} break-all`}>{cachDangNhap(a)}</td>
              <td className={o}>&nbsp;</td>
            </tr>
          ))}
          <tr>
            <td className={o}>&nbsp;</td>
            <td className={o}>&nbsp;</td>
            <td className={o}>&nbsp;</td>
          </tr>
        </tbody>
      </table>

      <h2 className="mt-4 text-[13pt] font-bold">3. Các tài khoản dịch vụ (viết tay)</h2>
      <table className="w-full border-collapse mt-1">
        <thead>
          <tr>
            <th className={`${o} text-left w-[24%]`}>Dịch vụ</th>
            <th className={`${o} text-left w-[24%]`}>Dùng để</th>
            <th className={`${o} text-left`}>Email chủ tài khoản</th>
            <th className={`${o} text-left`}>Mật khẩu cất ở đâu</th>
            <th className={`${o} text-left w-[14%]`}>Hạn trả tiền</th>
          </tr>
        </thead>
        <tbody>
          {DICH_VU_BAN_GIAO.map((d) => (
            <tr key={d.ten}>
              <td className={o}>{d.ten}</td>
              <td className={o}>{d.dungDe}</td>
              <td className={o}>&nbsp;</td>
              <td className={o}>&nbsp;</td>
              <td className={o}>&nbsp;</td>
            </tr>
          ))}
        </tbody>
      </table>

      <div className="giu-lien">
        <h2 className="mt-4 text-[13pt] font-bold">4. Khi Admin không còn làm được</h2>
        <ol className="list-decimal pl-6 mt-1 space-y-1">
          <li>
            Còn Admin khác (mục 2): người đó vào <b>Quản trị → Tài khoản</b>, giao quyền Admin cho người mới (người mới
            đăng nhập trang một lần trước).
          </li>
          <li>
            Không còn Admin nào vào được, nhưng còn tài khoản Supabase (mục 3): vào Supabase → SQL Editor, chạy
            <span className="font-mono"> select public.bootstrap_admin('email-người-mới');</span> rồi người mới tải lại
            trang.
          </li>
          <li>
            Mất cả tài khoản Supabase: nhờ người biết kỹ thuật dựng lại theo README của mã nguồn (GitHub, mục 3) và nạp
            bản sao lưu (tài liệu docs/TRIEN-KHAI.md, mục G). Vì vậy bản sao lưu tải về rất quan trọng.
          </li>
          <li>
            Trang không mở được: xem thư báo của Vercel và Supabase gửi về email chủ tài khoản (hết hạn, tạm dừng, cần
            trả tiền). Gói miễn phí của Supabase tự dừng nếu lâu không ai dùng.
          </li>
          <li>Hướng dẫn chi tiết cho người lo kỹ thuật: docs/BAN-GIAO.md trong mã nguồn.</li>
        </ol>
      </div>

      <div className="giu-lien mt-8 grid grid-cols-2 gap-6 text-center">
        <div>
          <p className="font-bold">Người bàn giao</p>
          <p className="italic text-[10pt]">(ký, ghi rõ họ tên)</p>
          <div className="h-20" />
        </div>
        <div>
          <p className="font-bold">Người nhận, giữ sổ</p>
          <p className="italic text-[10pt]">(ký, ghi rõ họ tên)</p>
          <div className="h-20" />
        </div>
      </div>
    </div>
  );
}
