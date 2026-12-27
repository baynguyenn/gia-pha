// Tab "Sao kê": dán các dòng tiền vào của sao kê ngân hàng, app đọc, ghép người, rồi ghi phiếu hàng loạt.
import { useEffect, useMemo, useState } from 'react';
import { FileText, RotateCcw, Save } from 'lucide-react';
import type { DongGhiSaoKe } from '../../lib/quyHo';
import { docSaoKe, docSaoKeChiTiet, ghepSaoKe, tachTheoConThieu, type GoiYSaoKe } from '../../utils/saoKe';
import { foldVietnamese } from '../../utils/search';
import {
  conThieu,
  formatVnd,
  groupDigits,
  parseVnd,
  type QuyDong,
  type QuyKetQuaSaoKe,
  type QuyXemDot,
} from '../../utils/quyHo';
import { MoneyInput, btnPrimary, btnSecondary, btnSmall, errText, inputCls } from './ui';

interface Hang {
  g: GoiYSaoKe;
  chon: boolean;
  ngay: string;
  soTien: number;
  memberId: string;
  dinh: string;
  cd: string;
}

const pad4 = (n: number | null) => (n === null ? '' : String(n).padStart(4, '0'));

function tach(dong: QuyDong | undefined, soTien: number) {
  if (!dong) return { dinh: '', cd: '' };
  const t = tachTheoConThieu(soTien, conThieu(dong), dong.mien);
  return { dinh: t.dinh > 0 ? groupDigits(t.dinh) : '', cd: t.congDuc > 0 ? groupDigits(t.congDuc) : '' };
}

function taoHang(g: GoiYSaoKe): Hang {
  return {
    g,
    chon: g.chonSan && !g.daGhi,
    ngay: g.dong.ngay,
    soTien: g.dong.soTien,
    memberId: g.memberId,
    dinh: g.dinh > 0 ? groupDigits(g.dinh) : '',
    cd: g.congDuc > 0 ? groupDigits(g.congDuc) : '',
  };
}

function hopLe(h: Hang): boolean {
  return !h.g.daGhi && !!h.memberId && !!h.ngay && h.soTien > 0 && parseVnd(h.dinh) + parseVnd(h.cd) === h.soTien;
}

function TimNguoi({ dong, onPick }: { dong: QuyDong[]; onPick: (d: QuyDong) => void }) {
  const [q, setQ] = useState('');
  const kq = useMemo(() => {
    const t = foldVietnamese(q.trim());
    if (!t) return [];
    const ws = t.split(/\s+/);
    return dong
      .filter((d) => {
        const s = `${foldVietnamese(d.ho_ten)} ${pad4(d.ma)}`;
        return ws.every((w) => s.includes(w));
      })
      .slice(0, 8);
  }, [dong, q]);
  return (
    <div className="min-w-48">
      <input
        value={q}
        onChange={(e) => setQ(e.target.value)}
        placeholder="Tìm tên hoặc mã người"
        aria-label="Tìm người đóng"
        className={`${inputCls} w-full text-sm`}
      />
      {q.trim() && (
        <div className="mt-1 rounded-lg border border-stone-300 bg-white max-h-48 overflow-y-auto">
          {kq.length === 0 ? (
            <p className="px-2 py-1.5 text-sm text-stone-500">Không thấy người nào khớp.</p>
          ) : (
            kq.map((d) => (
              <button
                key={d.member_id}
                type="button"
                onClick={() => {
                  onPick(d);
                  setQ('');
                }}
                className="w-full text-left px-2 py-1.5 text-sm hover:bg-amber-50 cursor-pointer"
              >
                {d.ho_ten}
                {d.ma !== null ? ` · ${pad4(d.ma)}` : ''}
              </button>
            ))
          )}
        </div>
      )}
    </div>
  );
}

export function SaoKeTab({
  view,
  onGhi,
}: {
  view: QuyXemDot;
  onGhi: (dong: DongGhiSaoKe[]) => Promise<QuyKetQuaSaoKe>;
}) {
  const [text, setText] = useState('');
  const [daDoc, setDaDoc] = useState(false);
  const [hang, setHang] = useState<Hang[]>([]);
  const [doiNguoi, setDoiNguoi] = useState<Set<number>>(new Set());
  const [thongBao, setThongBao] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [ketQua, setKetQua] = useState<{ ghi: number; loi: string[] } | null>(null);

  const dongTheoId = useMemo(() => new Map(view.dong.map((d) => [d.member_id, d])), [view.dong]);

  function ghep(txt: string): Hang[] {
    const dongs = docSaoKe(txt);
    return ghepSaoKe(dongs, { maCk: view.dot.ma_ck, dong: view.dong, phieu: view.phieu }).map(taoHang);
  }

  // Cha tải lại dữ liệu sau khi ghi: ghép lại từ chữ đã dán (bỏ các sửa tay cũ).
  const [viewTruoc, setViewTruoc] = useState(view);
  useEffect(() => {
    if (view === viewTruoc) return;
    setViewTruoc(view);
    if (daDoc) {
      setHang(ghep(text));
      setDoiNguoi(new Set());
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [view]);

  function doc() {
    setKetQua(null);
    setErr('');
    const h = ghep(text);
    if (h.length === 0) {
      setDaDoc(false);
      setHang([]);
      setThongBao('Không đọc được dòng nào có số tiền. Kiểm tra lại đã dán đúng các dòng sao kê chưa.');
      return;
    }
    // Dòng có ngày mà không đọc được số tiền (ô tiền viết kiểu lạ): báo để thủ
    // quỹ đối chiếu, không lặng lẽ bỏ.
    const boQua = docSaoKeChiTiet(text).boQua;
    setThongBao(
      boQua > 0
        ? `Có ${boQua} dòng có ngày nhưng không đọc được số tiền nên không hiện ở dưới. Đối chiếu lại với sao kê, ghi tay các dòng đó nếu là tiền vào.`
        : '',
    );
    setDoiNguoi(new Set());
    setHang(h);
    setDaDoc(true);
  }

  function lamLai() {
    setText('');
    setDaDoc(false);
    setHang([]);
    setThongBao('');
    setErr('');
    setKetQua(null);
    setDoiNguoi(new Set());
  }

  const sua = (i: number, p: Partial<Hang>) => setHang((cur) => cur.map((h, k) => (k === i ? { ...h, ...p } : h)));

  function chonNguoi(i: number, d: QuyDong) {
    const h = hang[i];
    sua(i, { memberId: d.member_id, ...tach(d, h.soTien), chon: true });
    setDoiNguoi((s) => {
      const n = new Set(s);
      n.delete(i);
      return n;
    });
  }

  function doiSoTien(i: number, v: number) {
    const h = hang[i];
    sua(i, { soTien: v, ...tach(dongTheoId.get(h.memberId), v) });
  }

  const daChon = hang.filter((h) => h.chon && hopLe(h));
  const tong = daChon.reduce((s, h) => s + h.soTien, 0);

  async function ghi() {
    const gui = daChon;
    if (gui.length === 0) return;
    setBusy(true);
    setErr('');
    setKetQua(null);
    try {
      const r = await onGhi(
        gui.map((h) => ({
          member_id: h.memberId,
          dinh: parseVnd(h.dinh),
          cong_duc: parseVnd(h.cd),
          ngay: h.ngay,
          noi_dung: h.g.dong.raw.slice(0, 300),
          khoa: h.g.dong.khoa,
        })),
      );
      setKetQua({
        ghi: r.ghi,
        loi: r.loi.map((l) => {
          const h = gui[l.i - 1];
          return `${h ? `Dòng sao kê số ${h.g.dong.stt}` : `Dòng số ${l.i}`}: ${l.loi}`;
        }),
      });
    } catch (e) {
      setErr(errText(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-4">
      {!view.dot.ma_ck && (
        <p className="text-sm text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-2.5 py-1.5">
          Đợt chưa có mã chuyển khoản: app không tự ghép người được, phải chọn tay.
        </p>
      )}
      <section className="space-y-2">
        <h3 className="font-bold text-stone-900">Bước 1: Dán sao kê</h3>
        <p className="text-stone-700">
          Mở sao kê tài khoản quỹ (internet banking hoặc file Excel), chép các dòng tiền VÀO rồi dán vào đây.
          {view.dot.ma_ck ? ` Nội dung có mã ${view.dot.ma_ck} 0042 thì app tự ghép đúng người.` : ''}
        </p>
        <textarea
          value={text}
          onChange={(e) => setText(e.target.value)}
          rows={7}
          aria-label="Nội dung sao kê"
          placeholder="Dán các dòng sao kê vào đây"
          className={`${inputCls} w-full font-mono text-sm`}
        />
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={doc} disabled={!text.trim() || busy} className={btnPrimary}>
            <FileText size={16} aria-hidden="true" /> Đọc sao kê
          </button>
          <button type="button" onClick={lamLai} disabled={busy} className={btnSecondary}>
            <RotateCcw size={16} aria-hidden="true" /> Dán lại từ đầu
          </button>
        </div>
        {thongBao && <p role="alert" className="text-rose-700 font-semibold">{thongBao}</p>}
      </section>

      {daDoc && (
        <section className="space-y-2">
          <h3 className="font-bold text-stone-900">Bước 2: Kiểm tra rồi ghi ({hang.length} dòng)</h3>
          <div className="overflow-x-auto rounded-lg border border-stone-200">
            <table className="w-full text-sm min-w-[960px]">
              <thead className="bg-stone-100 text-stone-700 text-left">
                <tr>
                  <th className="px-2 py-1.5">Chọn</th>
                  <th className="px-2 py-1.5">Dòng sao kê</th>
                  <th className="px-2 py-1.5">Ngày</th>
                  <th className="px-2 py-1.5">Số tiền</th>
                  <th className="px-2 py-1.5">Người</th>
                  <th className="px-2 py-1.5">Tiền suất</th>
                  <th className="px-2 py-1.5">Công đức</th>
                  <th className="px-2 py-1.5">Lưu ý</th>
                </tr>
              </thead>
              <tbody>
                {hang.map((h, i) => {
                  const dong = dongTheoId.get(h.memberId);
                  const ok = hopLe(h);
                  const tenNguoi = dong ? `${dong.ho_ten}${dong.ma !== null ? ` · ${pad4(dong.ma)}` : ''}` : '';
                  const hienTim = !h.memberId || doiNguoi.has(i);
                  const lech = !h.g.daGhi && h.memberId && h.soTien > 0 && parseVnd(h.dinh) + parseVnd(h.cd) !== h.soTien;
                  return (
                    <tr key={h.g.dong.stt} className={`border-t border-stone-200 align-top ${h.g.daGhi ? 'opacity-50' : ''}`}>
                      <td className="px-2 py-1.5">
                        <input
                          type="checkbox"
                          checked={h.chon && ok}
                          disabled={h.g.daGhi || !ok}
                          onChange={(e) => sua(i, { chon: e.target.checked })}
                          aria-label={`Chọn dòng sao kê số ${h.g.dong.stt}`}
                          className="w-5 h-5"
                        />
                      </td>
                      <td className="px-2 py-1.5 max-w-56">
                        <div className="text-xs text-stone-500 cat-ngang" title={h.g.dong.raw}>
                          {h.g.dong.stt}. {h.g.dong.raw}
                        </div>
                        {h.g.daGhi && <div className="text-xs font-bold text-stone-700">Đã ghi rồi</div>}
                      </td>
                      <td className="px-2 py-1.5">
                        <input
                          type="date"
                          value={h.ngay}
                          disabled={h.g.daGhi}
                          onChange={(e) => sua(i, { ngay: e.target.value })}
                          aria-label="Ngày"
                          className={`${inputCls} text-sm`}
                        />
                      </td>
                      <td className="px-2 py-1.5">
                        {h.g.dong.cacSoTien.length > 1 ? (
                          <select
                            value={h.soTien}
                            disabled={h.g.daGhi}
                            onChange={(e) => doiSoTien(i, Number(e.target.value))}
                            aria-label="Số tiền"
                            className={`${inputCls} text-sm`}
                          >
                            {h.g.dong.cacSoTien.map((v, k) => (
                              <option key={k} value={v}>
                                {formatVnd(v)}
                              </option>
                            ))}
                          </select>
                        ) : (
                          <span className="font-bold whitespace-nowrap">{formatVnd(h.soTien)}</span>
                        )}
                      </td>
                      <td className="px-2 py-1.5">
                        {hienTim && !h.g.daGhi ? (
                          <TimNguoi dong={view.dong} onPick={(d) => chonNguoi(i, d)} />
                        ) : (
                          <div>
                            <div className="font-semibold">{tenNguoi || '—'}</div>
                            {!h.g.daGhi && (
                              <button
                                type="button"
                                onClick={() => setDoiNguoi((s) => new Set(s).add(i))}
                                className={`${btnSmall} mt-1`}
                              >
                                Đổi người
                              </button>
                            )}
                          </div>
                        )}
                      </td>
                      <td className="px-2 py-1.5">
                        {h.g.daGhi ? (
                          <span className="text-stone-400">—</span>
                        ) : (
                          <MoneyInput
                            value={h.dinh}
                            onChange={(v) => sua(i, { dinh: v })}
                            ariaLabel={`Tiền suất, dòng sao kê số ${h.g.dong.stt}`}
                          />
                        )}
                      </td>
                      <td className="px-2 py-1.5">
                        {h.g.daGhi ? (
                          <span className="text-stone-400">—</span>
                        ) : (
                          <MoneyInput
                            value={h.cd}
                            onChange={(v) => sua(i, { cd: v })}
                            ariaLabel={`Công đức, dòng sao kê số ${h.g.dong.stt}`}
                          />
                        )}
                      </td>
                      <td className="px-2 py-1.5 text-xs text-amber-800">
                        {h.g.canhBao.map((c, k) => (
                          <div key={k}>{c}</div>
                        ))}
                        {lech && <div>Tiền suất + công đức chưa bằng số tiền.</div>}
                        {!h.ngay && !h.g.daGhi && <div>Chưa có ngày.</div>}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <button type="button" onClick={() => void ghi()} disabled={busy || daChon.length === 0} className={btnPrimary}>
              <Save size={16} aria-hidden="true" />
              {busy ? 'Đang ghi...' : `Ghi ${daChon.length} dòng đã chọn (tổng ${formatVnd(tong)})`}
            </button>
          </div>
          {err && <p role="alert" className="text-rose-700 font-semibold">{err}</p>}
          {ketQua && (
            <div className="rounded-lg border border-stone-200 bg-stone-50 px-3 py-2 space-y-1">
              <p className="font-bold text-emerald-800">Đã ghi {ketQua.ghi} dòng.</p>
              {ketQua.loi.length > 0 && (
                <ul className="list-disc pl-5 text-rose-700 text-sm">
                  {ketQua.loi.map((l, k) => (
                    <li key={k}>{l}</li>
                  ))}
                </ul>
              )}
            </div>
          )}
        </section>
      )}
    </div>
  );
}
