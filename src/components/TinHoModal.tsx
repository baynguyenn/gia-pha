import { useEffect, useId, useMemo, useRef, useState, type ReactNode } from 'react';
import { ArrowLeft, Check, Copy, Megaphone, Pencil, Plus, Trash2, UserRound, X } from 'lucide-react';
import { useDialog } from '../hooks/useDialog';
import type { NewsState } from '../lib/tinHo';
import type { Member } from '../types/genealogy';
import { todayInVietnam } from '../utils/lunar';
import {
  EMPTY_NEWS_DRAFT,
  LOAI_TIN,
  LOAI_TIN_INFO,
  canManageNews,
  canPostNews,
  canReviewNews,
  draftFromNews,
  formatIsoNgay,
  formatNgay,
  mocTangLe,
  newsDraftError,
  newsGoesDirect,
  newsShareText,
  newsShownAt,
  sortNews,
  suggestTitle,
  type FamilyNews,
  type LoaiTin,
  type NewsDraft,
  type NewsViewer,
} from '../utils/tinHo';
import { PeoplePicker } from './EventPhotoViewer';

type View = { kind: 'list' } | { kind: 'detail'; id: string } | { kind: 'form'; id: string | null };
type Filter = 'tat_ca' | 'buon' | 'vui' | 'cho_duyet';

interface Props {
  open: boolean;
  news: NewsState;
  viewer: NewsViewer;
  members: Member[];
  tenHo: string;
  /** Mốc "đã xem" trước lần mở này: tin hiện sau mốc này có nhãn "Mới". */
  seenBefore: string;
  canEditMember: (id: string) => boolean;
  onOpenMember: (member: Member) => void;
  /** Mở form sửa trực tiếp người này, điền sẵn đã mất, ngày mất, ngày giỗ. */
  onRecordDeath?: (member: Member, ngayMat: string, ngayGioAm: string, source: string) => void;
  showToast: (message: string, tone?: 'success' | 'error' | 'info') => void;
  onClose: () => void;
}

const isoToday = (): string => {
  const d = todayInVietnam();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

const chip = (on: boolean) =>
  `min-h-11 px-3 py-2 rounded-xl text-base font-bold border cursor-pointer ${
    on ? 'bg-red-800 text-white border-red-800' : 'bg-white text-stone-800 border-stone-300 hover:bg-stone-50'
  }`;

function LoaiBadge({ loai }: { loai: LoaiTin }) {
  const info = LOAI_TIN_INFO[loai];
  const tone = loai === 'hieu' ? 'bg-stone-800 text-white' : info.vui ? 'bg-red-700 text-white' : 'bg-stone-200 text-stone-800';
  return <span className={`px-2 py-0.5 rounded-full text-sm font-bold ${tone}`}>{info.ten}</span>;
}

async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    window.prompt('Máy không cho chép tự động. Chép đoạn dưới đây:', text);
    return false;
  }
}

/**
 * Tin hiếu hỷ của họ: tin buồn, tin cưới, thêm cháu, đỗ đạt. Admin và
 * trưởng chi đăng là hiện ngay; Thành viên gửi thì chờ duyệt. Tin buồn tự
 * tính ngày giỗ âm lịch, 49 ngày, 100 ngày, giỗ đầu.
 */
export function TinHoModal({
  open,
  news,
  viewer,
  members,
  tenHo,
  seenBefore,
  canEditMember,
  onOpenMember,
  onRecordDeath,
  showToast,
  onClose,
}: Props) {
  const [view, setView] = useState<View>({ kind: 'list' });
  const [filter, setFilter] = useState<Filter>('tat_ca');
  const [draft, setDraft] = useState<NewsDraft>(EMPTY_NEWS_DRAFT);
  const [dirty, setDirty] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const titleId = useId();
  const scrollRef = useRef<HTMLDivElement>(null);
  const ids = { tieuDe: useId(), ngay: useId(), thoiGian: useId(), diaDiem: useId(), noiDung: useId() };

  const membersById = useMemo(() => new Map(members.map((m) => [m.id, m])), [members]);
  const sorted = useMemo(() => sortNews(news.news, viewer), [news.news, viewer]);
  const reviewCount = useMemo(() => sorted.filter((n) => canReviewNews(n, viewer)).length, [sorted, viewer]);
  const myPendingCount = useMemo(
    () => sorted.filter((n) => n.trang_thai === 'cho_duyet' && viewer.uid !== '' && n.dang_boi_uid === viewer.uid).length,
    [sorted, viewer],
  );
  const seenMs = Date.parse(seenBefore) || 0;

  // Đổi màn (danh sách, chi tiết, soạn tin) thì cuộn về đầu.
  const viewKey = view.kind === 'list' ? 'list' : `${view.kind}:${view.id ?? ''}`;
  useEffect(() => {
    scrollRef.current?.scrollTo({ top: 0 });
  }, [viewKey]);

  useEffect(() => {
    if (open) {
      setView({ kind: 'list' });
      setError('');
      setDirty(false);
    }
  }, [open]);

  const requestClose = () => {
    if (view.kind === 'form' && dirty && !window.confirm('Bỏ tin đang soạn?')) return;
    onClose();
  };
  const dialogProps = useDialog(open, { onClose: requestClose, closeOnEsc: view.kind !== 'form', labelledBy: titleId });
  if (!open) return null;

  const visible = sorted.filter((n) => {
    if (filter === 'buon') return n.loai === 'hieu';
    if (filter === 'vui') return LOAI_TIN_INFO[n.loai].vui;
    if (filter === 'cho_duyet') return n.trang_thai === 'cho_duyet';
    return true;
  });
  const current = view.kind !== 'list' && view.id ? news.news.find((n) => n.id === view.id) : undefined;

  const startForm = (n?: FamilyNews) => {
    setDraft(n ? draftFromNews(n) : { ...EMPTY_NEWS_DRAFT });
    setDirty(false);
    setError('');
    setView({ kind: 'form', id: n?.id ?? null });
  };

  const patch = (p: Partial<NewsDraft>) => {
    setDraft((d) => ({ ...d, ...p }));
    setDirty(true);
  };

  const pickMember = (id: string) => {
    const m = id ? membersById.get(id) : undefined;
    setDraft((d) => {
      const oldSuggest = suggestTitle(d.loai, d.member_id ? membersById.get(d.member_id) : undefined);
      const keepTitle = d.tieu_de.trim() !== '' && d.tieu_de !== oldSuggest;
      return { ...d, member_id: id, tieu_de: keepTitle ? d.tieu_de : suggestTitle(d.loai, m) };
    });
    setDirty(true);
  };

  const pickLoai = (loai: LoaiTin) => {
    setDraft((d) => {
      const m = d.member_id ? membersById.get(d.member_id) : undefined;
      const oldSuggest = suggestTitle(d.loai, m);
      const keepTitle = d.tieu_de.trim() !== '' && d.tieu_de !== oldSuggest;
      return { ...d, loai, tieu_de: keepTitle ? d.tieu_de : suggestTitle(loai, m) };
    });
    setDirty(true);
  };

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

  const submit = () => {
    const msg = newsDraftError(draft, isoToday());
    if (msg) {
      setError(msg);
      return;
    }
    const id = view.kind === 'form' ? view.id : null;
    void run(async () => {
      const row = await news.save(id, draft);
      setDirty(false);
      showToast(
        row.trang_thai === 'cho_duyet'
          ? 'Đã gửi tin. Trưởng chi hoặc Admin duyệt xong thì cả họ mới thấy.'
          : id
            ? 'Đã lưu tin.'
            : 'Đã đăng tin cho cả họ.',
        'success',
      );
      setView({ kind: 'detail', id: row.id });
    });
  };

  const header = (
    <div className="sticky top-0 z-10 bg-white flex items-center justify-between gap-2 px-4 py-3 border-b border-stone-200">
      <div className="flex items-center gap-2 min-w-0">
        {view.kind !== 'list' && (
          <button
            type="button"
            aria-label="Quay lại"
            onClick={() => {
              if (view.kind === 'form' && dirty && !window.confirm('Bỏ tin đang soạn?')) return;
              setError('');
              setView(view.kind === 'form' && view.id ? { kind: 'detail', id: view.id } : { kind: 'list' });
            }}
            className="w-12 h-12 shrink-0 flex items-center justify-center rounded-xl bg-stone-100 hover:bg-stone-200 cursor-pointer"
          >
            <ArrowLeft className="w-6 h-6" />
          </button>
        )}
        <h2 id={titleId} className="flex items-center gap-2 font-extrabold text-lg text-red-900 min-w-0">
          <Megaphone className="w-5 h-5 text-red-800 shrink-0" />
          {view.kind === 'form' ? (view.id ? 'Sửa tin' : 'Đăng tin') : 'Tin họ: hiếu, hỷ'}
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
  );

  let body: ReactNode;
  if (!news.available) {
    body = (
      <p className="px-4 py-8 text-base text-stone-700">
        {news.loading ? 'Đang tải…' : 'Máy chủ chưa có phần Tin họ. Admin cần chạy lại supabase/schema.sql trên Supabase.'}
      </p>
    );
  } else if (view.kind === 'form') {
    const info = LOAI_TIN_INFO[draft.loai];
    const moc = draft.loai === 'hieu' && draft.ngay ? mocTangLe(draft.ngay) : null;
    const direct = newsGoesDirect(viewer, draft.member_id);
    body = (
      <div className="px-4 py-3 space-y-4">
        <div>
          <p className="text-base font-bold text-stone-800">Loại tin</p>
          <div className="mt-1 flex flex-wrap gap-2">
            {LOAI_TIN.map((l) => (
              <button key={l} type="button" onClick={() => pickLoai(l)} className={chip(draft.loai === l)} aria-pressed={draft.loai === l}>
                {LOAI_TIN_INFO[l].ten}
              </button>
            ))}
          </div>
        </div>

        <PeoplePicker
          members={members}
          membersById={membersById}
          value={draft.member_id ? [draft.member_id] : []}
          onChange={(list) => pickMember(list[list.length - 1] ?? '')}
          label={info.nguoiLabel}
        />

        <div>
          <label htmlFor={ids.tieuDe} className="block text-base font-bold text-stone-800">
            Tiêu đề
          </label>
          <input
            id={ids.tieuDe}
            value={draft.tieu_de}
            maxLength={200}
            onChange={(e) => patch({ tieu_de: e.target.value })}
            className="mt-1 w-full px-3 py-2 rounded-lg border border-stone-300 text-base"
          />
        </div>

        <div>
          <label htmlFor={ids.ngay} className="block text-base font-bold text-stone-800">
            {info.ngayLabel}
          </label>
          <input
            id={ids.ngay}
            type="date"
            value={draft.ngay}
            max={draft.loai === 'hieu' ? isoToday() : undefined}
            onChange={(e) => patch({ ngay: e.target.value })}
            className="mt-1 w-full sm:w-60 px-3 py-2 rounded-lg border border-stone-300 text-base"
          />
          {moc && (
            <p className="mt-1 text-sm text-stone-700">
              Tức {moc.amLichText}. Ngày giỗ hằng năm: <b>{moc.gioAm} âm lịch</b>.
            </p>
          )}
        </div>

        <div>
          <label htmlFor={ids.thoiGian} className="block text-base font-bold text-stone-800">
            {info.thoiGianLabel}
          </label>
          <textarea
            id={ids.thoiGian}
            value={draft.thoi_gian}
            maxLength={300}
            rows={2}
            placeholder={info.thoiGianHint}
            onChange={(e) => patch({ thoi_gian: e.target.value })}
            className="mt-1 w-full px-3 py-2 rounded-lg border border-stone-300 text-base"
          />
        </div>

        <div>
          <label htmlFor={ids.diaDiem} className="block text-base font-bold text-stone-800">
            {info.diaDiemLabel}
          </label>
          <input
            id={ids.diaDiem}
            value={draft.dia_diem}
            maxLength={300}
            placeholder={info.diaDiemHint}
            onChange={(e) => patch({ dia_diem: e.target.value })}
            className="mt-1 w-full px-3 py-2 rounded-lg border border-stone-300 text-base"
          />
        </div>

        <div>
          <label htmlFor={ids.noiDung} className="block text-base font-bold text-stone-800">
            Nội dung
          </label>
          <textarea
            id={ids.noiDung}
            value={draft.noi_dung}
            maxLength={3000}
            rows={4}
            placeholder={info.noiDungHint}
            onChange={(e) => patch({ noi_dung: e.target.value })}
            className="mt-1 w-full px-3 py-2 rounded-lg border border-stone-300 text-base"
          />
        </div>

        {view.id === null && (
          <p className={`text-base rounded-xl px-3 py-2 ${direct ? 'bg-emerald-50 text-emerald-900' : 'bg-amber-50 text-amber-950'}`}>
            {direct
              ? 'Tin hiện ngay cho cả họ.'
              : 'Tin sẽ chờ trưởng chi hoặc Admin duyệt rồi mới hiện cho cả họ.'}
          </p>
        )}
        {error && (
          <p role="alert" className="text-base text-red-800 font-semibold">
            {error}
          </p>
        )}
        <div className="flex flex-wrap gap-2 pb-2">
          <button
            type="button"
            onClick={submit}
            disabled={busy}
            className="min-h-11 px-4 py-2 rounded-xl bg-red-800 hover:bg-red-900 disabled:opacity-60 text-white text-base font-bold cursor-pointer"
          >
            {busy ? 'Đang lưu…' : view.id ? 'Lưu tin' : direct ? 'Đăng tin' : 'Gửi tin'}
          </button>
        </div>
      </div>
    );
  } else if (view.kind === 'detail' && current) {
    body = (
      <NewsDetail
        n={current}
        viewer={viewer}
        member={current.member_id ? membersById.get(current.member_id) : undefined}
        busy={busy}
        error={error}
        canEditMember={canEditMember}
        onOpenMember={onOpenMember}
        onRecordDeath={onRecordDeath}
        onEdit={() => startForm(current)}
        onApprove={() =>
          void run(async () => {
            await news.approve(current.id);
            showToast('Đã duyệt, tin đã hiện cho cả họ.', 'success');
          })
        }
        onDelete={() => {
          if (!window.confirm('Xóa tin này? Không lấy lại được.')) return;
          void run(async () => {
            await news.remove(current.id);
            showToast('Đã xóa tin.', 'success');
            setView({ kind: 'list' });
          });
        }}
        onCopy={async () => {
          if (await copyText(newsShareText(current, tenHo))) showToast('Đã chép tin. Dán vào Zalo để gửi.', 'success');
        }}
      />
    );
  } else {
    body = (
      <div className="px-4 py-3 space-y-3">
        <div className="flex flex-wrap gap-2">
          {(
            [
              ['tat_ca', 'Tất cả'],
              ['buon', 'Tin buồn'],
              ['vui', 'Tin vui'],
              ...(reviewCount > 0 || myPendingCount > 0
                ? [['cho_duyet', `Chờ duyệt (${reviewCount || myPendingCount})`] as const]
                : []),
            ] as const
          ).map(([k, label]) => (
            <button key={k} type="button" onClick={() => setFilter(k)} className={chip(filter === k)} aria-pressed={filter === k}>
              {label}
            </button>
          ))}
          {canPostNews(viewer) && (
            <button
              type="button"
              onClick={() => startForm()}
              className="min-h-11 px-3 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-base font-bold inline-flex items-center gap-1.5 cursor-pointer ml-auto"
            >
              <Plus className="w-4 h-4" /> Đăng tin
            </button>
          )}
        </div>
        {viewer.role === 'member' && !viewer.isShared && (
          <p className="text-sm text-stone-600">Tin bạn gửi sẽ chờ trưởng chi hoặc Admin duyệt rồi mới hiện cho cả họ.</p>
        )}
        {visible.length === 0 ? (
          <p className="text-center py-8 text-base text-stone-500">
            {news.news.length === 0
              ? 'Chưa có tin nào. Nhà nào có việc hiếu, hỷ thì đăng ở đây để họ hàng gần xa cùng biết.'
              : 'Không có tin nào ở mục này.'}
          </p>
        ) : (
          <ul className="space-y-2">
            {visible.map((n) => {
              const isNew = n.trang_thai === 'da_duyet' && seenMs > 0 && newsShownAt(n) > seenMs && n.dang_boi_uid !== viewer.uid;
              const ngay = formatIsoNgay(n.ngay);
              return (
                <li key={n.id}>
                  <button
                    type="button"
                    onClick={() => {
                      setError('');
                      setView({ kind: 'detail', id: n.id });
                    }}
                    className={`w-full text-left rounded-xl border px-3 py-2.5 cursor-pointer hover:bg-stone-50 ${
                      n.loai === 'hieu' ? 'border-stone-400' : LOAI_TIN_INFO[n.loai].vui ? 'border-red-200' : 'border-stone-200'
                    }`}
                  >
                    <span className="flex flex-wrap items-center gap-1.5">
                      <LoaiBadge loai={n.loai} />
                      {n.trang_thai === 'cho_duyet' && (
                        <span className="px-2 py-0.5 rounded-full text-sm font-bold bg-amber-200 text-amber-950">Chờ duyệt</span>
                      )}
                      {isNew && <span className="px-2 py-0.5 rounded-full text-sm font-bold bg-emerald-600 text-white">Mới</span>}
                      {ngay && <span className="text-sm text-stone-500">{ngay}</span>}
                    </span>
                    <span className="mt-1 block font-bold text-stone-900 text-base">{n.tieu_de}</span>
                    {n.noi_dung && <span className="block text-sm text-stone-600 line-clamp-2">{n.noi_dung}</span>}
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    );
  }

  return (
    <div className="fixed inset-0 z-[60] bg-black/50 flex items-end sm:items-center justify-center" onClick={requestClose}>
      <div
        {...dialogProps}
        className="bg-white w-full sm:max-w-2xl max-h-[92dvh] rounded-t-2xl sm:rounded-2xl shadow-xl flex flex-col outline-none"
        onClick={(e) => e.stopPropagation()}
      >
        {header}
        <div ref={scrollRef} className="flex-1 overflow-y-auto">
          {body}
        </div>
      </div>
    </div>
  );
}

function NewsDetail({
  n,
  viewer,
  member,
  busy,
  error,
  canEditMember,
  onOpenMember,
  onRecordDeath,
  onEdit,
  onApprove,
  onDelete,
  onCopy,
}: {
  n: FamilyNews;
  viewer: NewsViewer;
  member: Member | undefined;
  busy: boolean;
  error: string;
  canEditMember: (id: string) => boolean;
  onOpenMember: (member: Member) => void;
  onRecordDeath?: (member: Member, ngayMat: string, ngayGioAm: string, source: string) => void;
  onEdit: () => void;
  onApprove: () => void;
  onDelete: () => void;
  onCopy: () => Promise<void>;
}) {
  const info = LOAI_TIN_INFO[n.loai];
  const ngay = formatIsoNgay(n.ngay);
  const moc = n.loai === 'hieu' && n.ngay ? mocTangLe(n.ngay) : null;
  const canEditTree = Boolean(onRecordDeath && member && canEditMember(member.id) && !viewer.isShared);
  const needDeath = Boolean(member && n.loai === 'hieu' && member.trang_thai === 'con_song');
  const needGio = Boolean(member && n.loai === 'hieu' && member.trang_thai === 'da_mat' && moc && !member.ngay_gio_am.trim());
  const btn =
    'min-h-11 px-3 py-2 rounded-xl text-base font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60';

  return (
    <div className="px-4 py-3 space-y-3">
      <div className="flex flex-wrap items-center gap-1.5">
        <LoaiBadge loai={n.loai} />
        {n.trang_thai === 'cho_duyet' && (
          <span className="px-2 py-0.5 rounded-full text-sm font-bold bg-amber-200 text-amber-950">Chờ duyệt</span>
        )}
      </div>
      <h3 className="text-xl font-extrabold text-stone-900">{n.tieu_de}</h3>
      {n.noi_dung && <p className="text-base text-stone-800 whitespace-pre-line">{n.noi_dung}</p>}
      <dl className="text-base text-stone-800 space-y-1">
        {ngay && (
          <div>
            <dt className="inline text-stone-500">{info.ngayLabel}: </dt>
            <dd className="inline">
              {ngay}
              {moc ? ` (tức ${moc.amLichText})` : ''}
            </dd>
          </div>
        )}
        {n.thoi_gian && (
          <div>
            <dt className="inline text-stone-500">{info.thoiGianLabel}: </dt>
            <dd className="inline whitespace-pre-line">{n.thoi_gian}</dd>
          </div>
        )}
        {n.dia_diem && (
          <div>
            <dt className="inline text-stone-500">{info.diaDiemLabel}: </dt>
            <dd className="inline">{n.dia_diem}</dd>
          </div>
        )}
      </dl>

      {moc && (
        <section className="rounded-xl border border-stone-300 bg-stone-50 p-3 space-y-1 text-base text-stone-800" aria-label="Các mốc sau ngày mất">
          <h4 className="font-bold text-stone-900">Các mốc cần nhớ</h4>
          <p>
            Giỗ hằng năm: <b>ngày {moc.gioAm} âm lịch</b>
            {moc.amLich.leap ? ' (mất vào tháng nhuận, giỗ làm vào tháng thường)' : ''}.
          </p>
          <p>Lễ 49 ngày (chung thất): {formatNgay(moc.ngay49)}</p>
          <p>Lễ 100 ngày (tốt khốc): {formatNgay(moc.ngay100)}</p>
          {moc.gioDau && <p>Giỗ đầu: {formatNgay(moc.gioDau)}</p>}
          {moc.gioHet && <p>Giỗ hết (năm thứ hai): {formatNgay(moc.gioHet)}</p>}
          <p className="text-sm text-stone-600">
            49 ngày, 100 ngày tính cả ngày mất là ngày thứ nhất. Mỗi nơi tính một khác (có nơi tính từ ngày an táng,
            có nơi giỗ hết vào năm thứ ba); hỏi các cụ trong họ trước khi làm.
          </p>
        </section>
      )}

      {member && (
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={() => onOpenMember(member)} className={`${btn} border border-stone-300 bg-white hover:bg-stone-50 text-stone-900`}>
            <UserRound className="w-4 h-4" /> Mở hồ sơ {member.ho_ten}
          </button>
        </div>
      )}

      {canEditTree && member && moc && (needDeath || needGio) && (
        <div className="rounded-xl border border-amber-300 bg-amber-50 p-3 space-y-2">
          <p className="text-base text-amber-950">
            {needDeath
              ? 'Trên cây vẫn ghi người này còn sống. Ghi đã mất, ngày mất và ngày giỗ để lịch giỗ của họ tự nhắc.'
              : 'Trên cây chưa có ngày giỗ của người này.'}
          </p>
          <button
            type="button"
            onClick={() =>
              onRecordDeath?.(
                member,
                ngay,
                moc.gioAm,
                `Theo tin buồn đăng trên trang gia phả (${n.dang_boi || 'không rõ người đăng'}, ${formatIsoNgay(n.dang_luc.slice(0, 10)) || 'không rõ ngày'})`,
              )
            }
            className={`${btn} bg-amber-600 hover:bg-amber-700 text-white`}
          >
            <Pencil className="w-4 h-4" /> {needDeath ? 'Ghi đã mất lên cây' : 'Ghi ngày giỗ lên cây'}
          </button>
        </div>
      )}

      <p className="text-sm text-stone-500">
        Đăng bởi {n.dang_boi || 'không rõ'}
        {n.dang_luc ? `, ${new Date(n.dang_luc).toLocaleDateString('vi-VN')}` : ''}
        {n.trang_thai === 'da_duyet' && n.duyet_boi && n.duyet_boi !== n.dang_boi ? `. Duyệt: ${n.duyet_boi}` : ''}
      </p>

      {error && (
        <p role="alert" className="text-base text-red-800 font-semibold">
          {error}
        </p>
      )}

      <div className="flex flex-wrap gap-2 pb-2">
        {n.trang_thai === 'da_duyet' && (
          <button type="button" onClick={() => void onCopy()} className={`${btn} border border-amber-400 bg-amber-50 hover:bg-amber-100 text-amber-950`}>
            <Copy className="w-4 h-4" /> Chép tin gửi Zalo
          </button>
        )}
        {canReviewNews(n, viewer) && (
          <button type="button" onClick={onApprove} disabled={busy} className={`${btn} bg-emerald-700 hover:bg-emerald-800 text-white`}>
            <Check className="w-4 h-4" /> Duyệt, cho hiện
          </button>
        )}
        {canManageNews(n, viewer) && (
          <>
            <button type="button" onClick={onEdit} disabled={busy} className={`${btn} border border-stone-300 bg-white hover:bg-stone-50 text-stone-900`}>
              <Pencil className="w-4 h-4" /> Sửa
            </button>
            <button type="button" onClick={onDelete} disabled={busy} className={`${btn} border border-red-300 bg-white hover:bg-red-50 text-red-800`}>
              <Trash2 className="w-4 h-4" /> {canReviewNews(n, viewer) ? 'Từ chối, xóa' : 'Xóa'}
            </button>
          </>
        )}
      </div>
    </div>
  );
}
