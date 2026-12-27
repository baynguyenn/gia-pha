import { useEffect, useId, useMemo, useRef, useState, type ReactNode } from 'react';
import {
  ArrowLeft,
  Check,
  ChevronDown,
  ClipboardList,
  MessageSquarePlus,
  Pencil,
  Plus,
  RotateCcw,
  Trash2,
  Upload,
  UserRound,
  X,
} from 'lucide-react';
import { useDialog } from '../hooks/useDialog';
import type { PhieuSoatState } from '../lib/phieuSoat';
import type { Member } from '../types/genealogy';
import {
  CAU_HOI_TRONG,
  docTenGopY,
  docTepCauHoi,
  ghiTenGopY,
  gopYTheoCau,
  loiCauHoi,
  loiGopY,
  type CauHoi,
  type CauHoiDraft,
  type GopY,
} from '../utils/phieuSoat';
import { PeoplePicker } from './EventPhotoViewer';

interface Props {
  open: boolean;
  phieu: PhieuSoatState;
  members: Member[];
  isAdmin: boolean;
  isShared: boolean;
  uid: string;
  /** Họ tên theo tài khoản riêng; '' khi dùng tài khoản dùng chung. */
  tenTaiKhoan: string;
  onOpenMember: (member: Member) => void;
  showToast: (message: string, tone?: 'success' | 'error' | 'info') => void;
  onClose: () => void;
}

const btn =
  'min-h-11 px-4 py-2 rounded-xl text-base font-bold inline-flex items-center gap-2 cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed';
const btnPhu = `${btn} border border-stone-300 bg-white hover:bg-stone-50 text-stone-900`;
const btnChinh = `${btn} bg-red-800 hover:bg-red-900 text-white`;
const input = 'mt-1 w-full px-3 py-2 rounded-lg border border-stone-300 text-base text-stone-900 bg-white';
const chip = (on: boolean) =>
  `min-h-11 px-3 py-2 rounded-xl text-base font-bold border cursor-pointer text-left ${
    on ? 'bg-red-800 text-white border-red-800' : 'bg-white text-stone-800 border-stone-300 hover:bg-stone-50'
  }`;
const ngay = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString('vi-VN') : '');

/**
 * Phiếu soát gia phả: những chỗ phả ghi mâu thuẫn hoặc còn thiếu, để cả họ
 * góp ý. Ai vào xem được gia phả (kể cả bằng mật khẩu dùng chung) đều góp ý
 * được. Góp ý không tự sửa cây: Admin đọc, sửa trên cây rồi chốt kết luận.
 */
export function PhieuSoatModal(props: Props) {
  const { open, phieu, members, isAdmin, showToast, onClose } = props;
  const [tab, setTab] = useState<'dang_hoi' | 'da_chot'>('dang_hoi');
  const [moId, setMoId] = useState('');
  /** Câu Admin đang soạn; null = đang xem danh sách. */
  const [draft, setDraft] = useState<CauHoiDraft | null>(null);
  const [dirty, setDirty] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const titleId = useId();
  const fileRef = useRef<HTMLInputElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);

  const membersById = useMemo(() => new Map(members.map((m) => [m.id, m])), [members]);
  const theoCau = useMemo(() => gopYTheoCau(phieu.gopY), [phieu.gopY]);
  const dangHoi = phieu.cauHoi.filter((c) => c.trang_thai === 'dang_hoi');
  const daChot = phieu.cauHoi.filter((c) => c.trang_thai === 'da_chot');
  const hien = tab === 'dang_hoi' ? dangHoi : daChot;
  const nhom = useMemo(() => {
    const map = new Map<string, CauHoi[]>();
    hien.forEach((c) => map.set(c.nhom, [...(map.get(c.nhom) ?? []), c]));
    return [...map.entries()];
  }, [hien]);

  useEffect(() => {
    if (!open) return;
    setTab('dang_hoi');
    setMoId('');
    setDraft(null);
    setDirty(false);
    setError('');
  }, [open]);

  const boDangGo = () => !dirty || window.confirm('Bỏ phần đang viết?');
  const requestClose = () => {
    if (boDangGo()) onClose();
  };
  const dialogProps = useDialog(open, { onClose: requestClose, closeOnEsc: !dirty, labelledBy: titleId });
  if (!open) return null;

  const run = async (fn: () => Promise<void>) => {
    setBusy(true);
    setError('');
    try {
      await fn();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  const moSoan = (c?: CauHoi) => {
    if (!boDangGo()) return;
    setDraft(c ? { ...c } : { ...CAU_HOI_TRONG, nhom: phieu.cauHoi.at(-1)?.nhom ?? '' });
    setDirty(false);
    setError('');
    scrollRef.current?.scrollTo({ top: 0 });
  };

  const luuDraft = () => {
    if (!draft) return;
    const { ma, nhom: n, cau_hoi, chi_tiet, dang_ghi, member_ids, thu_tu } = draft;
    const row: CauHoiDraft = {
      ma,
      nhom: n,
      cau_hoi,
      chi_tiet,
      dang_ghi,
      member_ids,
      goi_y: draft.goi_y.map((g) => g.trim()).filter(Boolean),
      ...(thu_tu ? { thu_tu } : {}),
    };
    const msg = loiCauHoi(row);
    if (msg) {
      setError(msg);
      return;
    }
    void run(async () => {
      await phieu.luuCauHoi([row]);
      setDraft(null);
      setDirty(false);
      showToast('Đã lưu câu hỏi.', 'success');
    });
  };

  const nhapTep = (file: File) =>
    void run(async () => {
      const rows = docTepCauHoi(await file.text());
      const cu = new Set(phieu.cauHoi.map((c) => c.ma));
      const moi = rows.filter((r) => !cu.has(r.ma)).length;
      if (!window.confirm(`Tệp có ${rows.length} câu hỏi: ${moi} câu mới, ${rows.length - moi} câu cập nhật. Lưu cho cả họ thấy?`)) return;
      const n = await phieu.luuCauHoi(rows);
      showToast(`Đã lưu ${n} câu hỏi.`, 'success');
    });

  const patch = (p: Partial<CauHoiDraft>) => {
    setDraft((d) => (d ? { ...d, ...p } : d));
    setDirty(true);
  };

  let body: ReactNode;
  if (!phieu.available) {
    body = (
      <p className="py-6 text-base text-stone-700">
        {phieu.loading ? 'Đang tải…' : 'Chưa mở được Phiếu soát. Kiểm tra mạng rồi mở lại; nếu vẫn vậy, báo Admin.'}
      </p>
    );
  } else if (draft) {
    body = (
      <SoanCauHoi draft={draft} members={members} membersById={membersById} busy={busy} onPatch={patch} onLuu={luuDraft} />
    );
  } else {
    body = (
      <>
        <p className="text-base text-stone-700">
          Đây là những chỗ phả giấy ghi khác nhau hoặc còn thiếu. Ai biết xin góp ý, nhớ gì ghi nấy. Trưởng họ đọc các góp ý
          rồi mới sửa trên gia phả. Góp ý hiện cho cả họ cùng đọc.
        </p>
        <div className="flex flex-wrap gap-2" role="group" aria-label="Lọc câu hỏi">
          {(
            [
              ['dang_hoi', `Cần góp ý (${dangHoi.length})`],
              ['da_chot', `Đã chốt (${daChot.length})`],
            ] as const
          ).map(([k, label]) => (
            <button
              key={k}
              type="button"
              aria-pressed={tab === k}
              className={chip(tab === k)}
              onClick={() => {
                if (!boDangGo()) return;
                setDirty(false);
                setMoId('');
                setTab(k);
              }}
            >
              {label}
            </button>
          ))}
        </div>
        {isAdmin && (
          <div className="flex flex-wrap gap-2">
            <button type="button" className={btnPhu} disabled={busy} onClick={() => moSoan()}>
              <Plus className="w-4 h-4" /> Thêm câu hỏi
            </button>
            <button type="button" className={btnPhu} disabled={busy} onClick={() => fileRef.current?.click()}>
              <Upload className="w-4 h-4" /> Nhập từ tệp
            </button>
            <input
              ref={fileRef}
              type="file"
              accept=".json,application/json"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                e.target.value = '';
                if (f) nhapTep(f);
              }}
            />
          </div>
        )}
        {hien.length === 0 && (
          <p className="py-6 text-base text-stone-700">
            {tab === 'dang_hoi' ? 'Chưa có câu hỏi nào cần góp ý.' : 'Chưa có câu nào được chốt.'}
          </p>
        )}
        {nhom.map(([ten, list]) => (
          <section key={ten} className="space-y-2" aria-label={ten || 'Câu hỏi khác'}>
            {(ten || nhom.length > 1) && <h3 className="pt-2 text-base font-extrabold text-red-900">{ten || 'Câu hỏi khác'}</h3>}
            {list.map((c) => (
              <TheCauHoi
                key={c.id}
                {...props}
                c={c}
                gopY={theoCau.get(c.id) ?? []}
                membersById={membersById}
                mo={moId === c.id}
                onToggle={() => {
                  if (!boDangGo()) return;
                  setDirty(false);
                  setError('');
                  setMoId(moId === c.id ? '' : c.id);
                }}
                onDirty={setDirty}
                onSua={() => moSoan(c)}
                onOpenMember={(m) => {
                  if (boDangGo()) props.onOpenMember(m);
                }}
                busy={busy}
                run={run}
                error={moId === c.id ? error : ''}
              />
            ))}
          </section>
        ))}
      </>
    );
  }

  return (
    <div className="fixed inset-0 z-[60] bg-black/50 flex items-end sm:items-center justify-center" onClick={requestClose}>
      <div
        {...dialogProps}
        className="bg-white w-full sm:max-w-2xl max-h-[92dvh] rounded-t-2xl sm:rounded-2xl shadow-xl flex flex-col outline-none"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-2 px-4 py-3 border-b border-stone-200">
          <div className="flex items-center gap-2 min-w-0">
            {draft && (
              <button
                type="button"
                aria-label="Quay lại"
                onClick={() => {
                  if (!boDangGo()) return;
                  setDraft(null);
                  setDirty(false);
                  setError('');
                }}
                className="w-12 h-12 shrink-0 flex items-center justify-center rounded-xl bg-stone-100 hover:bg-stone-200 cursor-pointer"
              >
                <ArrowLeft className="w-6 h-6" />
              </button>
            )}
            <h2 id={titleId} className="flex items-center gap-2 font-extrabold text-lg text-red-900 min-w-0">
              <ClipboardList className="w-5 h-5 shrink-0" />
              {draft ? (draft.ma ? 'Sửa câu hỏi' : 'Thêm câu hỏi') : 'Phiếu soát gia phả'}
            </h2>
          </div>
          <button
            type="button"
            aria-label="Đóng"
            onClick={requestClose}
            className="w-12 h-12 shrink-0 flex items-center justify-center rounded-xl bg-stone-100 hover:bg-stone-200 cursor-pointer"
          >
            <X className="w-7 h-7" />
          </button>
        </div>
        <div ref={scrollRef} className="flex-1 overflow-y-auto px-4 py-3 space-y-3">
          {body}
          {error && (draft || !moId) && (
            <p role="alert" className="text-base text-red-800 font-semibold">
              {error}
            </p>
          )}
        </div>
      </div>
    </div>
  );
}

interface TheProps extends Props {
  c: CauHoi;
  gopY: GopY[];
  membersById: Map<string, Member>;
  mo: boolean;
  onToggle: () => void;
  onDirty: (v: boolean) => void;
  onSua: () => void;
  busy: boolean;
  run: (fn: () => Promise<void>) => Promise<void>;
  error: string;
}

function TheCauHoi({
  c,
  gopY,
  membersById,
  mo,
  phieu,
  isAdmin,
  isShared,
  uid,
  tenTaiKhoan,
  onToggle,
  onDirty,
  onSua,
  onOpenMember,
  showToast,
  busy,
  run,
  error,
}: TheProps) {
  const [noiDung, setNoiDung] = useState('');
  const [nguon, setNguon] = useState('');
  const [ten, setTen] = useState(docTenGopY);
  /** null = chưa bấm chốt. */
  const [ketLuan, setKetLuan] = useState<string | null>(null);
  const [loiForm, setLoiForm] = useState('');
  const ids = { than: useId(), noiDung: useId(), nguon: useId(), ten: useId(), ketLuan: useId() };
  const chot = c.trang_thai === 'da_chot';
  const nguoi = c.member_ids.map((id) => membersById.get(id)).filter((m): m is Member => !!m);

  // Đóng thẻ thì bỏ phần đang viết (đã hỏi trước ở khung ngoài).
  useEffect(() => {
    if (mo) return;
    setNoiDung('');
    setNguon('');
    setKetLuan(null);
    setLoiForm('');
  }, [mo]);

  const gui = () => {
    const tenGui = tenTaiKhoan || ten;
    const msg = loiGopY(noiDung, tenGui);
    setLoiForm(msg);
    if (msg) return;
    void run(async () => {
      await phieu.gui(c.id, noiDung, nguon, tenGui);
      if (!tenTaiKhoan) ghiTenGopY(ten.trim());
      setNoiDung('');
      setNguon('');
      onDirty(ketLuan !== null);
      showToast('Đã gửi góp ý. Cảm ơn bạn!', 'success');
    });
  };

  return (
    <article className={`rounded-xl border ${mo ? 'border-red-800/50' : 'border-stone-300'} bg-white`}>
      <h4>
        <button
          type="button"
          aria-expanded={mo}
          aria-controls={ids.than}
          onClick={onToggle}
          className="w-full min-h-14 px-3 py-3 flex items-start justify-between gap-3 text-left rounded-xl hover:bg-amber-50 cursor-pointer"
        >
          <span className="min-w-0">
            <span className="block text-base font-bold text-stone-900">{c.cau_hoi}</span>
            <span className="block mt-0.5 text-sm text-stone-600">
              {chot ? `Kết luận: ${c.ket_luan}` : gopY.length ? `${gopY.length} góp ý` : 'Chưa có góp ý'}
            </span>
          </span>
          <ChevronDown className={`w-6 h-6 shrink-0 text-stone-500 ${mo ? 'rotate-180' : ''}`} aria-hidden />
        </button>
      </h4>
      {mo && (
        <div id={ids.than} className="px-3 pb-3 space-y-3 text-base text-stone-800">
          {c.chi_tiet && <p className="whitespace-pre-line">{c.chi_tiet}</p>}
          {c.dang_ghi && (
            <p className="rounded-lg bg-amber-50 border border-amber-200 px-3 py-2">
              <b>Trên cây đang ghi:</b> {c.dang_ghi}
            </p>
          )}
          {nguoi.length > 0 && (
            <div className="flex flex-wrap gap-2">
              {nguoi.map((m) => (
                <button key={m.id} type="button" onClick={() => onOpenMember(m)} className={btnPhu}>
                  <UserRound className="w-4 h-4 shrink-0" /> <span className="text-left">Xem {m.ho_ten}, đời {m.doi}</span>
                </button>
              ))}
            </div>
          )}

          {gopY.length > 0 && (
            <ul className="space-y-2" aria-label="Các góp ý">
              {gopY.map((g) => (
                <li key={g.id} className="rounded-lg bg-stone-100 px-3 py-2 flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="whitespace-pre-line break-words">{g.noi_dung}</p>
                    {g.nguon && <p className="text-sm text-stone-700">Theo: {g.nguon}</p>}
                    <p className="text-sm text-stone-600">
                      {g.ten}, {ngay(g.luc)}
                    </p>
                  </div>
                  {(isAdmin || (!isShared && uid !== '' && g.boi_uid === uid)) && (
                    <button
                      type="button"
                      aria-label={`Xóa góp ý của ${g.ten}`}
                      disabled={busy}
                      onClick={() => {
                        if (window.confirm(`Xóa góp ý của ${g.ten}? Không lấy lại được.`)) void run(() => phieu.xoaGopY(g.id));
                      }}
                      className="w-11 h-11 shrink-0 flex items-center justify-center rounded-lg text-red-800 hover:bg-red-100 cursor-pointer"
                    >
                      <Trash2 className="w-5 h-5" />
                    </button>
                  )}
                </li>
              ))}
            </ul>
          )}

          {chot ? (
            <p className="rounded-lg bg-emerald-50 border border-emerald-300 px-3 py-2">
              <b>Kết luận:</b> <span className="whitespace-pre-line">{c.ket_luan}</span>
              <span className="block text-sm text-stone-600">
                {c.chot_boi} chốt ngày {ngay(c.chot_luc)}
              </span>
            </p>
          ) : (
            <form
              className="space-y-3 border-t border-stone-200 pt-3"
              onSubmit={(e) => {
                e.preventDefault();
                gui();
              }}
            >
              {c.goi_y.length > 0 && (
                <div role="group" aria-label="Chọn nhanh" className="flex flex-wrap gap-2">
                  {c.goi_y.map((g) => (
                    <button
                      key={g}
                      type="button"
                      aria-pressed={noiDung === g}
                      onClick={() => {
                        if (noiDung.trim() && !c.goi_y.includes(noiDung) && !window.confirm('Thay phần đang viết bằng gợi ý này?')) return;
                        setNoiDung(g);
                        onDirty(true);
                      }}
                      className={chip(noiDung === g)}
                    >
                      {g}
                    </button>
                  ))}
                </div>
              )}
              <div>
                <label htmlFor={ids.noiDung} className="font-bold">
                  Ý kiến của bạn
                </label>
                <textarea
                  id={ids.noiDung}
                  rows={3}
                  maxLength={2000}
                  value={noiDung}
                  onChange={(e) => {
                    setNoiDung(e.target.value);
                    onDirty(true);
                  }}
                  className={input}
                />
              </div>
              <div>
                <label htmlFor={ids.nguon} className="font-bold">
                  Biết nhờ đâu? <span className="font-normal text-stone-600">(không bắt buộc)</span>
                </label>
                <input
                  id={ids.nguon}
                  maxLength={300}
                  value={nguon}
                  placeholder="Ví dụ: bà nội kể, bia mộ, giấy khai sinh"
                  onChange={(e) => {
                    setNguon(e.target.value);
                    onDirty(true);
                  }}
                  className={input}
                />
              </div>
              {tenTaiKhoan ? (
                <p className="text-sm text-stone-600">Gửi với tên {tenTaiKhoan}.</p>
              ) : (
                <div>
                  <label htmlFor={ids.ten} className="font-bold">
                    Họ tên của bạn
                  </label>
                  <input
                    id={ids.ten}
                    maxLength={80}
                    autoComplete="name"
                    value={ten}
                    onChange={(e) => setTen(e.target.value)}
                    className={input}
                  />
                </div>
              )}
              {loiForm && (
                <p role="alert" className="text-red-800 font-semibold">
                  {loiForm}
                </p>
              )}
              <button type="submit" disabled={busy} className={btnChinh}>
                <MessageSquarePlus className="w-5 h-5" /> Gửi góp ý
              </button>
            </form>
          )}

          {isAdmin && (
            <div className="space-y-2 border-t border-stone-200 pt-3">
              {ketLuan !== null && !chot && (
                <div>
                  <label htmlFor={ids.ketLuan} className="font-bold">
                    Kết luận
                  </label>
                  <textarea
                    id={ids.ketLuan}
                    rows={2}
                    maxLength={1000}
                    value={ketLuan}
                    onChange={(e) => {
                      setKetLuan(e.target.value);
                      onDirty(true);
                    }}
                    className={input}
                  />
                  <p className="text-sm text-stone-600">Chốt không tự sửa cây. Nhớ sửa hồ sơ người liên quan trước.</p>
                </div>
              )}
              <div className="flex flex-wrap gap-2">
                {chot ? (
                  <button type="button" disabled={busy} className={btnPhu} onClick={() => void run(() => phieu.chot(c.id, false, ''))}>
                    <RotateCcw className="w-4 h-4" /> Hỏi lại
                  </button>
                ) : (
                  <button
                    type="button"
                    disabled={busy}
                    className={`${btn} bg-emerald-700 hover:bg-emerald-800 text-white`}
                    onClick={() => {
                      if (ketLuan === null) {
                        setKetLuan('');
                        return;
                      }
                      if (!ketLuan.trim()) {
                        setLoiForm('Hãy ghi kết luận trước khi chốt.');
                        return;
                      }
                      if (noiDung.trim() && !window.confirm('Bỏ góp ý đang viết và chốt câu này?')) return;
                      void run(async () => {
                        await phieu.chot(c.id, true, ketLuan);
                        onDirty(false);
                        showToast('Đã chốt câu hỏi.', 'success');
                      });
                    }}
                  >
                    <Check className="w-4 h-4" /> {ketLuan === null ? 'Chốt câu này' : 'Lưu kết luận'}
                  </button>
                )}
                <button type="button" disabled={busy} className={btnPhu} onClick={onSua}>
                  <Pencil className="w-4 h-4" /> Sửa câu hỏi
                </button>
                <button
                  type="button"
                  disabled={busy}
                  className={`${btn} border border-red-300 bg-white hover:bg-red-50 text-red-800`}
                  onClick={() => {
                    if (!window.confirm(`Xóa câu hỏi này${gopY.length ? ` cùng ${gopY.length} góp ý` : ''}? Không lấy lại được.`)) return;
                    void run(async () => {
                      await phieu.xoaCauHoi(c.id);
                      onDirty(false);
                    });
                  }}
                >
                  <Trash2 className="w-4 h-4" /> Xóa
                </button>
              </div>
            </div>
          )}
          {error && (
            <p role="alert" className="text-red-800 font-semibold">
              {error}
            </p>
          )}
        </div>
      )}
    </article>
  );
}

function SoanCauHoi({
  draft,
  members,
  membersById,
  busy,
  onPatch,
  onLuu,
}: {
  draft: CauHoiDraft;
  members: Member[];
  membersById: Map<string, Member>;
  busy: boolean;
  onPatch: (p: Partial<CauHoiDraft>) => void;
  onLuu: () => void;
}) {
  const id = useId();
  const o = (key: 'nhom' | 'cau_hoi' | 'chi_tiet' | 'dang_ghi', label: string, max: number, rows: number) => (
    <div>
      <label htmlFor={id + key} className="text-base font-bold text-stone-800">
        {label}
      </label>
      <textarea
        id={id + key}
        rows={rows}
        maxLength={max}
        value={draft[key]}
        onChange={(e) => onPatch({ [key]: e.target.value })}
        className={input}
      />
    </div>
  );
  return (
    <form
      className="space-y-3"
      onSubmit={(e) => {
        e.preventDefault();
        onLuu();
      }}
    >
      {o('cau_hoi', 'Câu hỏi', 300, 2)}
      {o('chi_tiet', 'Chi tiết: phả ghi thế nào, ở trang nào', 2000, 4)}
      {o('dang_ghi', 'Trên cây đang ghi', 500, 2)}
      <div>
        <label htmlFor={`${id}goi`} className="text-base font-bold text-stone-800">
          Câu trả lời chọn nhanh (mỗi dòng một câu, không bắt buộc)
        </label>
        <textarea
          id={`${id}goi`}
          rows={3}
          value={draft.goi_y.join('\n')}
          onChange={(e) => onPatch({ goi_y: e.target.value ? e.target.value.split('\n') : [] })}
          className={input}
        />
      </div>
      <PeoplePicker
        members={members}
        membersById={membersById}
        value={draft.member_ids}
        onChange={(member_ids) => onPatch({ member_ids })}
        label="Người liên quan trên cây"
      />
      {o('nhom', 'Nhóm (ví dụ: Chi hai)', 100, 1)}
      <button type="submit" disabled={busy} className={btnChinh}>
        Lưu câu hỏi
      </button>
    </form>
  );
}
