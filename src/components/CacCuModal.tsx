import React, { useEffect, useId, useMemo, useState } from 'react';
import { CalendarPlus, ChevronLeft, ChevronRight, Copy, HeartHandshake, Mic, X } from 'lucide-react';
import { useDialog } from '../hooks/useDialog';
import type { Member, MemberMedia, MemberStory } from '../types/genealogy';
import {
  CAU_HOI_GHI_LOI,
  MEO_GHI_LOI,
  MUNG_THO_MAC_DINH,
  chuCauHoi,
  chuMungTho,
  danhSachGhiLoi,
  danhSachMungTho,
  moTaDaGhi,
  moTaSuKienMungTho,
  namMungThoMacDinh,
  nghiDaMat,
  nhanMocTho,
  tenNam,
  thieuNamSinh,
  type CuCaoTuoi,
  type TuyChonMungTho,
} from '../utils/caoTuoi';
import type { EventDraft } from '../utils/suKien';

export type CacCuTab = 'mung_tho' | 'ghi_loi';

const MUNG_THO_KEY = 'gia-pha:mung-tho';

function docTuyChon(): TuyChonMungTho {
  try {
    const raw = JSON.parse(window.localStorage.getItem(MUNG_THO_KEY) ?? 'null') as Partial<TuyChonMungTho> | null;
    return {
      tuTuoi: raw?.tuTuoi === 60 ? 60 : 70,
      chiMoc: typeof raw?.chiMoc === 'boolean' ? raw.chiMoc : MUNG_THO_MAC_DINH.chiMoc,
    };
  } catch {
    return MUNG_THO_MAC_DINH;
  }
}

async function chep(text: string, showToast: (m: string, t?: 'success' | 'error' | 'info') => void, done: string) {
  try {
    await navigator.clipboard.writeText(text);
    showToast(done, 'success');
  } catch {
    window.prompt('Máy không cho chép tự động. Chép đoạn dưới đây:', text);
  }
}

const chip = (active: boolean) =>
  `min-h-11 px-3 rounded-xl border text-base font-semibold cursor-pointer ${
    active ? 'bg-red-800 text-white border-red-800' : 'bg-white text-stone-800 border-stone-300 hover:bg-stone-50'
  }`;

/**
 * Nút "Các cụ" (nhóm Dòng họ): danh sách mừng thọ theo năm và danh sách các
 * cụ cần ghi lời kể. Mọi người đã duyệt xem được (chỉ dùng dữ liệu cây đã
 * có); Admin, trưởng chi ghi lời kể trong hồ sơ từng cụ.
 */
export function CacCuModal({
  open,
  initialTab,
  onClose,
  members,
  stories,
  media,
  storiesAvailable,
  tenHo,
  branchIds,
  canRecord,
  isTruongChi,
  onCreateEvent,
  onOpenMember,
  showToast,
}: {
  open: boolean;
  initialTab: CacCuTab;
  onClose: () => void;
  members: Member[];
  stories: MemberStory[];
  media: MemberMedia[];
  storiesAvailable: boolean;
  tenHo: string;
  /** Người trong chi của trưởng chi (rỗng nếu không phải trưởng chi). */
  branchIds: Set<string>;
  /** Được ghi lời kể ngay trong app (Admin, trưởng chi). */
  canRecord: boolean;
  isTruongChi: boolean;
  /** Tạo sự kiện "Mừng thọ" điền sẵn; null nếu không được tạo sự kiện. */
  onCreateEvent: ((preset: Partial<EventDraft>) => void) | null;
  onOpenMember: (id: string) => void;
  showToast: (message: string, tone?: 'success' | 'error' | 'info') => void;
}) {
  const titleId = useId();
  const dialogProps = useDialog(open, { onClose, closeOnEsc: true, labelledBy: titleId });
  const [tab, setTab] = useState<CacCuTab>(initialTab);
  const [nam, setNam] = useState(() => namMungThoMacDinh(new Date()));
  const [opt, setOpt] = useState<TuyChonMungTho>(docTuyChon);
  const [tuTuoiGhi, setTuTuoiGhi] = useState(70);
  const [chiCuaToi, setChiCuaToi] = useState(isTruongChi);
  const [moCauHoi, setMoCauHoi] = useState(false);

  useEffect(() => {
    if (!open) return;
    setTab(initialTab);
    setNam(namMungThoMacDinh(new Date()));
    setChiCuaToi(isTruongChi);
    setMoCauHoi(false);
  }, [open, initialTab, isTruongChi]);

  const doiTuyChon = (next: TuyChonMungTho) => {
    setOpt(next);
    try {
      window.localStorage.setItem(MUNG_THO_KEY, JSON.stringify(next));
    } catch {
      // máy không cho lưu: chỉ dùng cho lần này
    }
  };

  const mungTho = useMemo(() => danhSachMungTho(members, nam, opt), [members, nam, opt]);
  const thieu = useMemo(() => thieuNamSinh(members), [members]);
  const quaTuoi = useMemo(() => nghiDaMat(members, nam), [members, nam]);
  const namNay = new Date().getFullYear();
  const ghiLoiAll = useMemo(
    () => danhSachGhiLoi(members, stories, media, namNay, tuTuoiGhi),
    [members, stories, media, namNay, tuTuoiGhi],
  );
  const ghiLoi = useMemo(
    () => (chiCuaToi && branchIds.size > 0 ? ghiLoiAll.filter((c) => branchIds.has(c.member.id)) : ghiLoiAll),
    [ghiLoiAll, chiCuaToi, branchIds],
  );
  const daGhi = ghiLoi.filter((c) => c.soBai + c.soGhiAm > 0).length;

  if (!open) return null;

  const open_ = (id: string) => {
    onClose();
    onOpenMember(id);
  };

  return (
    <div className="fixed inset-0 z-[60] bg-black/50 flex items-end sm:items-center justify-center" onClick={onClose}>
      <div
        {...dialogProps}
        className="bg-white w-full sm:max-w-2xl max-h-[92dvh] rounded-t-2xl sm:rounded-2xl shadow-xl flex flex-col outline-none"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="sticky top-0 z-10 bg-white flex items-center justify-between gap-2 px-4 py-3 border-b border-stone-200">
          <h2 id={titleId} className="flex items-center gap-2 font-extrabold text-lg text-red-900">
            <HeartHandshake className="w-5 h-5 text-red-800" />
            Các cụ cao tuổi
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

        <div className="overflow-y-auto px-4 py-3 space-y-3 text-base text-stone-800">
          <div className="flex gap-2" role="group" aria-label="Chọn mục">
            {(
              [
                ['mung_tho', 'Mừng thọ'],
                ['ghi_loi', 'Ghi lời các cụ'],
              ] as const
            ).map(([t, label]) => (
              <button
                key={t}
                type="button"
                aria-pressed={tab === t}
                onClick={() => setTab(t)}
                className={`flex-1 min-h-11 px-3 rounded-xl border text-base font-bold cursor-pointer ${
                  tab === t ? 'bg-red-800 text-white border-red-800' : 'bg-white text-red-900 border-red-200 hover:bg-red-50'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          {tab === 'mung_tho' ? (
            <>
              <div className="flex items-center justify-between gap-2 rounded-xl bg-amber-50 border border-amber-200 p-2">
                <button
                  type="button"
                  aria-label="Năm trước"
                  onClick={() => setNam((n) => n - 1)}
                  className="w-11 h-11 rounded-xl bg-white border border-amber-300 flex items-center justify-center cursor-pointer"
                >
                  <ChevronLeft className="w-6 h-6" />
                </button>
                <p className="text-center font-extrabold text-red-900">Mừng thọ {tenNam(nam)}</p>
                <button
                  type="button"
                  aria-label="Năm sau"
                  onClick={() => setNam((n) => n + 1)}
                  className="w-11 h-11 rounded-xl bg-white border border-amber-300 flex items-center justify-center cursor-pointer"
                >
                  <ChevronRight className="w-6 h-6" />
                </button>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <span className="text-sm text-stone-600">Lệ họ mừng từ:</span>
                {[60, 70].map((t) => (
                  <button key={t} type="button" aria-pressed={opt.tuTuoi === t} className={chip(opt.tuTuoi === t)} onClick={() => doiTuyChon({ ...opt, tuTuoi: t })}>
                    {t} tuổi
                  </button>
                ))}
                <label className="inline-flex items-center gap-2 min-h-11 cursor-pointer">
                  <input
                    type="checkbox"
                    className="w-5 h-5"
                    checked={opt.chiMoc}
                    onChange={(e) => doiTuyChon({ ...opt, chiMoc: e.target.checked })}
                  />
                  Chỉ các mốc {opt.tuTuoi}, {opt.tuTuoi + 5}, {opt.tuTuoi + 10}…
                </label>
              </div>

              <p className="text-sm text-stone-600">
                Tuổi tính theo tuổi âm (năm {nam} trừ năm sinh, cộng 1). {opt.chiMoc ? 'Từ 100 tuổi năm nào cũng mừng.' : ''}
              </p>

              <p className="font-bold text-stone-900">
                {mungTho.length > 0 ? `${mungTho.length} cụ mừng thọ ${tenNam(nam)}` : `Chưa có cụ nào đến mốc thọ ${tenNam(nam)}.`}
              </p>
              {mungTho.length > 0 && (
                <ul className="divide-y divide-stone-200 rounded-xl border border-stone-200">
                  {mungTho.map((c) => (
                    <DongCu key={c.member.id} c={c} onOpen={open_} right={<span className="font-bold text-red-900">{nhanMocTho(c.tuoi)}</span>} />
                  ))}
                </ul>
              )}

              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => void chep(chuMungTho(mungTho, nam, tenHo), showToast, 'Đã chép danh sách mừng thọ. Có thể dán vào Zalo.')}
                  className="min-h-12 px-4 rounded-xl bg-stone-100 hover:bg-stone-200 font-semibold inline-flex items-center gap-2 cursor-pointer"
                >
                  <Copy className="w-5 h-5" /> Chép danh sách
                </button>
                {onCreateEvent && mungTho.length > 0 && (
                  <button
                    type="button"
                    onClick={() =>
                      onCreateEvent({
                        loai: 'mung_tho',
                        ten: `Mừng thọ các cụ năm ${nam}`,
                        nam: String(nam),
                        mo_ta: moTaSuKienMungTho(mungTho),
                      })
                    }
                    className="min-h-12 px-4 rounded-xl bg-red-800 hover:bg-red-900 text-white font-bold inline-flex items-center gap-2 cursor-pointer"
                  >
                    <CalendarPlus className="w-5 h-5" /> Tạo sự kiện Mừng thọ
                  </button>
                )}
              </div>

              {quaTuoi.length > 0 && (
                <details className="rounded-xl border border-rose-200 bg-rose-50 p-3">
                  <summary className="cursor-pointer font-semibold text-rose-900">
                    {quaTuoi.length} người ghi "còn sống" mà đã quá 110 tuổi: có thể đã mất, cần cập nhật
                  </summary>
                  <ul className="mt-2 space-y-1">
                    {quaTuoi.map((m) => (
                      <li key={m.id}>
                        <button type="button" onClick={() => open_(m.id)} className="underline text-rose-900 cursor-pointer text-left">
                          {m.ho_ten} (sinh {m.nam_sinh})
                        </button>
                      </li>
                    ))}
                  </ul>
                </details>
              )}
              {thieu.length > 0 && (
                <details className="rounded-xl border border-amber-200 bg-amber-50 p-3">
                  <summary className="cursor-pointer font-semibold text-amber-900">
                    {thieu.length} người còn sống chưa có năm sinh: bổ sung để không sót cụ nào
                  </summary>
                  <p className="mt-2 text-sm text-stone-700">Đời cao xếp trước. Bấm tên để mở hồ sơ, rồi gửi đề xuất bổ sung năm sinh.</p>
                  <ul className="mt-1 space-y-1">
                    {thieu.slice(0, 40).map((m) => (
                      <li key={m.id}>
                        <button type="button" onClick={() => open_(m.id)} className="underline text-amber-900 cursor-pointer text-left">
                          {m.ho_ten}
                        </button>{' '}
                        <span className="text-sm text-stone-600">· Đời {m.doi}</span>
                      </li>
                    ))}
                  </ul>
                  {thieu.length > 40 && <p className="mt-1 text-sm text-stone-600">… và {thieu.length - 40} người nữa.</p>}
                </details>
              )}
            </>
          ) : (
            <>
              <p>
                Mỗi cụ đi là một kho chuyện mất theo. Danh sách các cụ còn sống từ {tuTuoiGhi} tuổi; cụ <b>chưa có lời kể</b> xếp
                lên đầu. Trưởng chi giao cho một cháu trong chi về ngồi nghe cụ kể và ghi âm lại.
              </p>
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-sm text-stone-600">Từ:</span>
                {[60, 70, 80].map((t) => (
                  <button key={t} type="button" aria-pressed={tuTuoiGhi === t} className={chip(tuTuoiGhi === t)} onClick={() => setTuTuoiGhi(t)}>
                    {t} tuổi
                  </button>
                ))}
                {branchIds.size > 0 && (
                  <label className="inline-flex items-center gap-2 min-h-11 cursor-pointer">
                    <input type="checkbox" className="w-5 h-5" checked={chiCuaToi} onChange={(e) => setChiCuaToi(e.target.checked)} />
                    Chỉ chi của tôi
                  </label>
                )}
              </div>

              {!storiesAvailable && (
                <p className="text-sm rounded-xl bg-stone-100 p-3">
                  Mục ký ức & lời kể chưa bật trên máy chủ (hoặc đây là bản chạy thử), nên chưa đếm được ai đã có lời kể.
                </p>
              )}

              <p className="font-bold text-stone-900">
                {ghiLoi.length === 0 ? 'Chưa có cụ nào trong danh sách (cần năm sinh trên cây).' : `Đã ghi lời ${daGhi}/${ghiLoi.length} cụ`}
              </p>
              {ghiLoi.length > 0 && (
                <ul className="divide-y divide-stone-200 rounded-xl border border-stone-200">
                  {ghiLoi.map((c) => {
                    const chua = c.soBai + c.soGhiAm === 0;
                    return (
                      <DongCu
                        key={c.member.id}
                        c={c}
                        onOpen={open_}
                        sub={<span className={chua ? 'text-amber-800 font-semibold' : 'text-emerald-800'}>{moTaDaGhi(c)}</span>}
                        right={<span className="font-bold text-stone-800">{c.tuoi} tuổi</span>}
                      />
                    );
                  })}
                </ul>
              )}

              <p className="text-sm rounded-xl bg-sky-50 border border-sky-200 p-3">
                {canRecord
                  ? 'Bạn ghi được ngay trong app: bấm tên cụ để mở hồ sơ, kéo xuống mục "Ký ức & lời kể" → Thêm bài, ghi âm trực tiếp hoặc tải tệp ghi âm từ điện thoại lên.'
                  : 'Ghi âm bằng điện thoại rồi gửi tệp cho trưởng chi hoặc Admin để đưa vào hồ sơ của cụ.'}
              </p>

              <section className="rounded-xl border border-stone-200">
                <button
                  type="button"
                  aria-expanded={moCauHoi}
                  onClick={() => setMoCauHoi((v) => !v)}
                  className="w-full min-h-12 px-3 flex items-center gap-2 font-bold text-left cursor-pointer"
                >
                  <Mic className="w-5 h-5 text-red-800" /> Câu hỏi gợi ý khi nghe cụ kể {moCauHoi ? '▴' : '▾'}
                </button>
                {moCauHoi && (
                  <div className="px-3 pb-3 space-y-3">
                    {CAU_HOI_GHI_LOI.map((p) => (
                      <div key={p.chuDe}>
                        <p className="font-semibold text-stone-900">{p.chuDe}</p>
                        <ul className="list-disc pl-6 space-y-0.5">
                          {p.cauHoi.map((q) => (
                            <li key={q}>{q}</li>
                          ))}
                        </ul>
                      </div>
                    ))}
                    <div>
                      <p className="font-semibold text-stone-900">Mẹo</p>
                      <ul className="list-disc pl-6 space-y-0.5">
                        {MEO_GHI_LOI.map((q) => (
                          <li key={q}>{q}</li>
                        ))}
                      </ul>
                    </div>
                    <button
                      type="button"
                      onClick={() => void chep(chuCauHoi(), showToast, 'Đã chép câu hỏi. Dán vào Zalo gửi cho cháu đi ghi.')}
                      className="min-h-12 px-4 rounded-xl bg-stone-100 hover:bg-stone-200 font-semibold inline-flex items-center gap-2 cursor-pointer"
                    >
                      <Copy className="w-5 h-5" /> Chép câu hỏi gửi Zalo
                    </button>
                  </div>
                )}
              </section>
            </>
          )}
        </div>
      </div>
    </div>
  );
}

function DongCu({
  c,
  onOpen,
  right,
  sub,
}: {
  c: CuCaoTuoi;
  onOpen: (id: string) => void;
  right?: React.ReactNode;
  sub?: React.ReactNode;
}) {
  return (
    <li>
      <button
        type="button"
        onClick={() => onOpen(c.member.id)}
        className="w-full min-h-12 px-3 py-2 flex items-start justify-between gap-3 text-left hover:bg-stone-50 cursor-pointer"
      >
        <span className="min-w-0">
          <span className="block font-bold text-stone-900">{c.member.ho_ten}</span>
          <span className="block text-sm text-stone-600">
            Sinh {c.namSinh.nam}
            {c.namSinh.chuaChac && <span className="text-amber-800"> (chưa chắc)</span>} · Đời {c.member.doi}
            {c.quanHe ? ` · ${c.quanHe}` : ''}
          </span>
          {sub && <span className="block text-sm">{sub}</span>}
        </span>
        <span className="shrink-0 text-right text-sm">{right}</span>
      </button>
    </li>
  );
}
