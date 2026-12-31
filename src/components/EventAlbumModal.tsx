import { useEffect, useId, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  Check,
  Clock,
  HardDrive,
  ImageOff,
  Images,
  MapPin,
  Pencil,
  Plus,
  ScrollText,
  Search,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { useDialog } from '../hooks/useDialog';
import type { AlbumState } from '../lib/suKien';
import type { Member } from '../types/genealogy';
import {
  EMPTY_EVENT_DRAFT,
  LOAI_SU_KIEN,
  canCreateEvent,
  canEditEvent,
  canUploadPhoto,
  draftFromEvent,
  eventCovers,
  eventDateLabel,
  eventDraftError,
  formatBytes,
  groupEventsByYear,
  loaiLabel,
  myPendingPhotos,
  photosOfEvent,
  photosOfMember,
  photosToReview,
  storageLevel,
  tuLieuAlbums,
  uploadNeedsReview,
  type AlbumViewer,
  type EventDraft,
  type EventPhoto,
  type FamilyEvent,
  type LoaiSuKien,
} from '../utils/suKien';
import { EventPhotoViewer, PeoplePicker, formatDay, thumbPath, useSignedUrls } from './EventPhotoViewer';
import { EventPrepSection } from './EventPrepSection';
import { eventPrepOpen } from '../utils/chuanBi';
import { todayInVietnam } from '../utils/lunar';

/** Màn mở đầu khi mở hộp: danh sách, ảnh chờ duyệt, hoặc ảnh có mặt một người. */
export type AlbumStart =
  | { kind: 'list' }
  | { kind: 'review' }
  | { kind: 'member'; memberId: string }
  /** Mở thẳng màn tạo sự kiện, điền sẵn (vd: Mừng thọ từ danh sách các cụ). */
  | { kind: 'new'; preset: Partial<EventDraft> };

type View =
  | { kind: 'list' }
  | { kind: 'event'; id: string }
  | { kind: 'form'; id: string | null; back: View; loai?: LoaiSuKien; preset?: Partial<EventDraft> }
  | { kind: 'member'; memberId: string };

type Tab = 'su_kien' | 'tu_lieu' | 'cho_duyet';

interface Props {
  open: boolean;
  start: AlbumStart;
  album: AlbumState;
  viewer: AlbumViewer;
  members: Member[];
  onOpenMember: (m: Member) => void;
  showToast: (message: string, tone?: 'success' | 'error' | 'info') => void;
  onClose: () => void;
  /** Tên họ, cho lời mời chép gửi Zalo. */
  tenHo?: string;
}

const isoDay = (d: Date): string =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

const BTN_MAIN =
  'min-h-11 px-4 py-2 rounded-xl bg-red-800 hover:bg-red-900 disabled:opacity-50 text-white text-base font-bold inline-flex items-center gap-1.5 cursor-pointer';
const BTN_LINE =
  'min-h-11 px-4 py-2 rounded-xl border border-stone-300 bg-white hover:bg-stone-50 disabled:opacity-50 text-stone-900 text-base font-bold inline-flex items-center gap-1.5 cursor-pointer';

/**
 * Sự kiện & Album của dòng họ: sự kiện theo năm (giỗ Tổ, họp họ, Tết…), album
 * Tư liệu dòng họ (gia phả gốc, sắc phong, văn bia), ảnh chờ duyệt, ảnh có
 * mặt một người. Quyền: xem bảng ở mục 5.11 của supabase/schema.sql.
 */
export function EventAlbumModal({ open, start, album, viewer, members, onOpenMember, showToast, onClose, tenHo = '' }: Props) {
  const titleId = useId();
  const [view, setView] = useState<View>({ kind: 'list' });
  const [tab, setTab] = useState<Tab>('su_kien');
  const [query, setQuery] = useState('');
  const [usage, setUsage] = useState<{ files: number; bytes: number } | null>(null);
  const [uploading, setUploading] = useState<{ done: number; total: number } | null>(null);
  const [formDirty, setFormDirty] = useState(false);
  const [viewerState, setViewerState] = useState<{ photos: EventPhoto[]; index: number; showEventName: boolean } | null>(null);
  const scrollRef = useRef<HTMLDivElement>(null);

  const membersById = useMemo(() => new Map(members.map((m) => [m.id, m])), [members]);
  const eventsById = useMemo(() => new Map(album.events.map((e) => [e.id, e])), [album.events]);
  const covers = useMemo(() => eventCovers(album.photos), [album.photos]);
  const toReview = useMemo(() => photosToReview(album.photos, viewer), [album.photos, viewer]);
  const myPending = useMemo(() => myPendingPhotos(album.photos, viewer), [album.photos, viewer]);
  const pendingList = useMemo(() => {
    const seen = new Set<string>();
    return [...toReview, ...myPending].filter((p) => (seen.has(p.id) ? false : (seen.add(p.id), true)));
  }, [toReview, myPending]);
  const showReviewTab = pendingList.length > 0 || viewer.role === 'admin' || viewer.role === 'truong_chi';

  // Mở hộp: tải lại cho mới, về màn mở đầu.
  useEffect(() => {
    if (!open) return;
    void album.reload();
    setQuery('');
    setViewerState(null);
    setFormDirty(false);
    if (start.kind === 'member') setView({ kind: 'member', memberId: start.memberId });
    else if (start.kind === 'new') {
      setTab('su_kien');
      setView({ kind: 'form', id: null, back: { kind: 'list' }, loai: start.preset.loai, preset: start.preset });
    } else {
      setView({ kind: 'list' });
      setTab(start.kind === 'review' ? 'cho_duyet' : 'su_kien');
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, start]);

  useEffect(() => {
    if (!open || viewer.role !== 'admin' || !album.available) return;
    let alive = true;
    album
      .storageUsage()
      .then((u) => alive && setUsage(u))
      .catch(() => alive && setUsage(null));
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, viewer.role, album.available, album.photos.length]);

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: 0 });
  }, [view, tab]);

  const requestClose = () => {
    if (uploading && !window.confirm('Ảnh đang tải lên. Đóng bây giờ thì các ảnh chưa tải xong sẽ không được lưu. Vẫn đóng?')) return;
    if (view.kind === 'form' && formDirty && !window.confirm('Bỏ phần vừa nhập mà chưa lưu?')) return;
    onClose();
  };
  const editingForm = view.kind === 'form';
  const dialogProps = useDialog(open, {
    onClose: requestClose,
    closeOnEsc: !editingForm && !viewerState,
    labelledBy: titleId,
  });

  // Link ảnh nhỏ cho các ảnh đang hiện trên màn (ảnh bìa / lưới ảnh).
  const visiblePhotos: EventPhoto[] = useMemo(() => {
    if (view.kind === 'event') return photosOfEvent(album.photos, view.id);
    if (view.kind === 'member') return photosOfMember(album.photos, view.memberId);
    if (view.kind === 'list') {
      if (tab === 'cho_duyet') return pendingList;
      return [...covers.values()].map((c) => c.cover).filter((p): p is EventPhoto => Boolean(p));
    }
    return [];
  }, [view, tab, album.photos, covers, pendingList]);
  const thumbs = useSignedUrls(visiblePhotos.map(thumbPath));

  if (!open) return null;

  const openViewer = (photos: EventPhoto[], photo: EventPhoto, showEventName = false) => {
    const index = photos.findIndex((p) => p.id === photo.id);
    if (index >= 0) setViewerState({ photos, index, showEventName });
  };
  // Danh sách ảnh trong khung xem lớn luôn lấy bản mới nhất (sau khi sửa, duyệt, xóa).
  const liveViewerPhotos = viewerState
    ? viewerState.photos
        .map((p) => album.photos.find((x) => x.id === p.id))
        .filter((p): p is EventPhoto => Boolean(p))
    : [];

  const approve = async (p: EventPhoto) => {
    await album.approvePhoto(p.id);
    showToast('Đã duyệt ảnh. Cả họ đã xem được.', 'success');
  };
  const removePhoto = async (p: EventPhoto) => {
    await album.deletePhoto(p);
    showToast('Đã xóa ảnh.', 'info');
  };

  let title = 'Sự kiện & Album';
  if (view.kind === 'event') title = eventsById.get(view.id)?.ten ?? title;
  else if (view.kind === 'form') title = view.id ? 'Sửa sự kiện' : 'Thêm sự kiện';
  else if (view.kind === 'member') title = `Ảnh có ${membersById.get(view.memberId)?.ho_ten ?? ''}`;

  return (
    <div className="fixed inset-0 z-[60] bg-black/50 flex items-end sm:items-center justify-center" onClick={requestClose}>
      <div
        {...dialogProps}
        className="bg-white w-full sm:max-w-4xl h-[94dvh] sm:h-[90dvh] rounded-t-2xl sm:rounded-2xl shadow-xl flex flex-col outline-none"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center gap-2 px-4 py-3 border-b border-stone-200">
          {view.kind !== 'list' && (
            <button
              type="button"
              aria-label="Quay lại"
              title="Quay lại"
              onClick={() => {
                if (view.kind === 'form') {
                  if (formDirty && !window.confirm('Bỏ phần vừa nhập mà chưa lưu?')) return;
                  setFormDirty(false);
                  setView(view.back);
                } else setView({ kind: 'list' });
              }}
              className="w-12 h-12 shrink-0 flex items-center justify-center rounded-xl bg-stone-100 hover:bg-stone-200 cursor-pointer"
            >
              <ArrowLeft className="w-6 h-6" />
            </button>
          )}
          <h2 id={titleId} className="flex-1 min-w-0 flex items-center gap-2 font-extrabold text-lg text-red-900">
            <Images className="w-5 h-5 text-red-800 shrink-0" aria-hidden="true" />
            <span className="cat-ngang">{title}</span>
          </h2>
          <button
            type="button"
            aria-label="Đóng"
            onClick={requestClose}
            className="w-12 h-12 shrink-0 flex items-center justify-center rounded-xl bg-stone-100 hover:bg-stone-200 cursor-pointer"
          >
            <X className="w-7 h-7" />
          </button>
        </div>

        <div ref={scrollRef} className="flex-1 min-h-0 overflow-y-auto">
          {!album.available ? (
            <p className="px-4 py-8 text-base text-stone-700">
              {album.loading
                ? 'Đang tải…'
                : 'Máy chủ chưa có phần Sự kiện & Album. Admin cần chạy lại supabase/schema.sql trên Supabase.'}
            </p>
          ) : view.kind === 'list' ? (
            <ListView
              tab={tab}
              setTab={setTab}
              query={query}
              setQuery={setQuery}
              album={album}
              viewer={viewer}
              covers={covers}
              thumbs={thumbs}
              pendingList={pendingList}
              toReview={toReview}
              showReviewTab={showReviewTab}
              eventsById={eventsById}
              membersById={membersById}
              usage={usage}
              onOpenEvent={(id) => setView({ kind: 'event', id })}
              onCreate={(loai) => setView({ kind: 'form', id: null, back: { kind: 'list' }, loai })}
              onOpenPhoto={(p) => openViewer(pendingList, p, true)}
              onApprove={approve}
              onReject={removePhoto}
              showToast={showToast}
            />
          ) : view.kind === 'event' ? (
            <EventView
              key={view.id}
              event={eventsById.get(view.id) ?? null}
              photos={photosOfEvent(album.photos, view.id)}
              thumbs={thumbs}
              album={album}
              viewer={viewer}
              members={members}
              membersById={membersById}
              uploading={uploading}
              setUploading={setUploading}
              onEdit={(ev) => setView({ kind: 'form', id: ev.id, back: { kind: 'event', id: ev.id } })}
              onDeleted={() => setView({ kind: 'list' })}
              onOpenPhoto={(list, p) => openViewer(list, p)}
              showToast={showToast}
              tenHo={tenHo}
            />
          ) : view.kind === 'form' ? (
            <EventForm
              key={view.id ?? 'moi'}
              event={view.id ? eventsById.get(view.id) ?? null : null}
              initialLoai={view.loai}
              preset={view.preset}
              onDirty={setFormDirty}
              onCancel={() => {
                setFormDirty(false);
                setView(view.back);
              }}
              onSave={async (draft) => {
                const saved = await album.saveEvent(view.id, draft);
                setFormDirty(false);
                showToast(view.id ? 'Đã lưu sự kiện.' : 'Đã tạo sự kiện. Giờ có thể thêm ảnh.', 'success');
                setView({ kind: 'event', id: saved.id });
              }}
            />
          ) : (
            <MemberPhotosView
              member={membersById.get(view.memberId) ?? null}
              photos={photosOfMember(album.photos, view.memberId)}
              thumbs={thumbs}
              eventsById={eventsById}
              onOpenPhoto={(list, p) => openViewer(list, p, true)}
              onOpenEvent={(id) => setView({ kind: 'event', id })}
            />
          )}
        </div>
      </div>

      {viewerState && liveViewerPhotos.length > 0 && (
        <div onClick={(e) => e.stopPropagation()}>
          <EventPhotoViewer
            photos={liveViewerPhotos}
            index={Math.min(viewerState.index, liveViewerPhotos.length - 1)}
            onIndex={(index) => setViewerState((s) => (s ? { ...s, index } : s))}
            events={eventsById}
            showEventName={viewerState.showEventName}
            members={members}
            membersById={membersById}
            viewer={viewer}
            onClose={() => setViewerState(null)}
            onOpenMember={(m) => {
              setViewerState(null);
              onOpenMember(m);
            }}
            onSave={async (p, caption, people) => {
              await album.updatePhoto(p.id, caption, people);
              showToast('Đã lưu.', 'success');
            }}
            onApprove={approve}
            onDelete={removePhoto}
          />
        </div>
      )}
    </div>
  );
}

// ===================== Danh sách =====================

function ListView({
  tab,
  setTab,
  query,
  setQuery,
  album,
  viewer,
  covers,
  thumbs,
  pendingList,
  toReview,
  showReviewTab,
  eventsById,
  membersById,
  usage,
  onOpenEvent,
  onCreate,
  onOpenPhoto,
  onApprove,
  onReject,
  showToast,
}: {
  tab: Tab;
  setTab: (t: Tab) => void;
  query: string;
  setQuery: (q: string) => void;
  album: AlbumState;
  viewer: AlbumViewer;
  covers: Map<string, { count: number; cover: EventPhoto | null }>;
  thumbs: Map<string, string>;
  pendingList: EventPhoto[];
  toReview: EventPhoto[];
  showReviewTab: boolean;
  eventsById: Map<string, FamilyEvent>;
  membersById: Map<string, Member>;
  usage: { files: number; bytes: number } | null;
  onOpenEvent: (id: string) => void;
  onCreate: (loai: LoaiSuKien) => void;
  onOpenPhoto: (p: EventPhoto) => void;
  onApprove: (p: EventPhoto) => Promise<void>;
  onReject: (p: EventPhoto) => Promise<void>;
  showToast: Props['showToast'];
}) {
  const groups = useMemo(() => groupEventsByYear(album.events, query), [album.events, query]);
  const tuLieu = useMemo(() => tuLieuAlbums(album.events, query), [album.events, query]);
  const suKienCount = album.events.filter((e) => e.loai !== 'tu_lieu').length;
  const tuLieuCount = album.events.length - suKienCount;
  const [busyId, setBusyId] = useState('');
  const canCreate = canCreateEvent(viewer);
  const toReviewCount = toReview.length;
  const toReviewIds = useMemo(() => new Set(toReview.map((p) => p.id)), [toReview]);

  // Trên điện thoại ghi nhãn ngắn để 3 nút nằm gọn một hàng, không bị xuống dòng.
  const tabBtn = (t: Tab, label: string, shortLabel: string, count: number, alert = false) => (
    <button
      type="button"
      onClick={() => setTab(t)}
      aria-pressed={tab === t}
      aria-label={`${label} (${count})`}
      className={`flex-auto min-h-11 px-2.5 py-2 rounded-xl text-[15px] sm:text-base font-bold border cursor-pointer inline-flex items-center justify-center gap-1.5 whitespace-nowrap ${
        tab === t ? 'bg-red-800 text-white border-red-800' : 'bg-white text-red-900 border-red-200 hover:bg-red-50'
      }`}
    >
      <span className="sm:hidden">{shortLabel}</span>
      <span className="hidden sm:inline">{label}</span>
      <span
        className={`min-w-6 px-1.5 rounded-full text-xs leading-5 ${
          alert && count > 0 ? 'bg-red-600 text-white' : tab === t ? 'bg-white/25' : 'bg-red-100 text-red-900'
        }`}
      >
        {count}
      </span>
    </button>
  );

  const act = async (p: EventPhoto, fn: (p: EventPhoto) => Promise<void>) => {
    setBusyId(p.id);
    try {
      await fn(p);
    } catch (e) {
      showToast(e instanceof Error ? e.message : String(e), 'error');
    } finally {
      setBusyId('');
    }
  };

  const approveAll = async () => {
    const list = toReview;
    if (!window.confirm(`Duyệt cả ${list.length} ảnh đang chờ?`)) return;
    let done = 0;
    for (const p of list) {
      setBusyId(p.id);
      try {
        await album.approvePhoto(p.id);
        done += 1;
      } catch (e) {
        showToast(e instanceof Error ? e.message : String(e), 'error');
        break;
      }
    }
    setBusyId('');
    if (done > 0) showToast(`Đã duyệt ${done} ảnh.`, 'success');
  };
  const level = usage ? storageLevel(usage.bytes) : 'ok';

  return (
    <div className="px-4 py-3 space-y-3">
      <div className="flex flex-wrap gap-2">
        {tabBtn('su_kien', 'Sự kiện', 'Sự kiện', suKienCount)}
        {tabBtn('tu_lieu', 'Tư liệu dòng họ', 'Tư liệu', tuLieuCount)}
        {showReviewTab && tabBtn('cho_duyet', 'Chờ duyệt', 'Chờ duyệt', pendingList.length, toReviewCount > 0)}
      </div>

      {tab !== 'cho_duyet' && (
        <div className="flex flex-wrap gap-2">
          <div className="relative flex-1 min-w-[12rem]">
            <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-stone-400" aria-hidden="true" />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={tab === 'su_kien' ? 'Tìm tên, nơi, năm…' : 'Tìm tư liệu…'}
              aria-label="Tìm"
              className="w-full pl-9 pr-3 py-2 min-h-11 rounded-xl border border-stone-300 bg-white text-base"
            />
          </div>
          {canCreate && (
            <button type="button" onClick={() => onCreate(tab === 'tu_lieu' ? 'tu_lieu' : 'gio_to')} className={BTN_MAIN}>
              <Plus className="w-5 h-5" /> {tab === 'tu_lieu' ? 'Thêm album tư liệu' : 'Thêm sự kiện'}
            </button>
          )}
        </div>
      )}

      {tab === 'su_kien' && (
        <>
          {groups.map((g) => (
            <section key={g.nam}>
              <h3 className="sticky top-0 z-[1] -mx-4 px-4 py-1.5 bg-white/95 backdrop-blur font-extrabold text-red-900 text-lg border-b border-red-100">
                Năm {g.nam}
              </h3>
              <ul className="mt-2 grid grid-cols-1 sm:grid-cols-2 gap-2">
                {g.events.map((ev) => (
                  <li key={ev.id}>
                    <EventCard ev={ev} info={covers.get(ev.id)} thumbs={thumbs} onOpen={() => onOpenEvent(ev.id)} />
                  </li>
                ))}
              </ul>
            </section>
          ))}
          {groups.length === 0 && (
            <p className="text-center py-8 text-base text-stone-500">
              {query
                ? 'Không tìm thấy sự kiện nào.'
                : canCreate
                  ? 'Chưa có sự kiện nào. Bấm "Thêm sự kiện" để tạo, ví dụ Giỗ Tổ năm nay, rồi thêm ảnh vào.'
                  : 'Chưa có sự kiện nào. Admin hoặc trưởng chi tạo sự kiện, rồi mọi người gửi ảnh vào.'}
            </p>
          )}
        </>
      )}

      {tab === 'tu_lieu' && (
        <>
          <p className="text-sm text-stone-600">
            Giấy tờ, hiện vật chung của cả họ: bản gia phả gốc, sắc phong, văn bia, câu đối, ảnh nhà thờ họ qua các
            thời kỳ. Ảnh tư liệu riêng của một người thì xem trong hồ sơ người đó.
          </p>
          <ul className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            {tuLieu.map((ev) => (
              <li key={ev.id}>
                <EventCard ev={ev} info={covers.get(ev.id)} thumbs={thumbs} onOpen={() => onOpenEvent(ev.id)} />
              </li>
            ))}
          </ul>
          {tuLieu.length === 0 && (
            <p className="text-center py-8 text-base text-stone-500">
              {query ? 'Không tìm thấy.' : 'Chưa có album tư liệu nào.'}
            </p>
          )}
        </>
      )}

      {tab === 'cho_duyet' && (
        <>
          {toReviewCount > 1 && (
            <button type="button" onClick={() => void approveAll()} disabled={busyId !== ''} className={BTN_MAIN}>
              <Check className="w-5 h-5" /> Duyệt tất cả ({toReviewCount})
            </button>
          )}
          {pendingList.length === 0 ? (
            <p className="text-center py-8 text-base text-stone-500">Không có ảnh nào đang chờ duyệt.</p>
          ) : (
            <ul className="space-y-2">
              {pendingList.map((p) => {
                const ev = eventsById.get(p.event_id);
                const mine = p.tai_boi_uid === viewer.uid && viewer.uid !== '';
                const reviewable = toReviewIds.has(p.id);
                const src = thumbs.get(thumbPath(p));
                const nguoiGui = p.tai_boi_member ? membersById.get(p.tai_boi_member)?.ho_ten : '';
                return (
                  <li key={p.id} className="rounded-xl border border-amber-300 bg-amber-50/60 p-2 flex gap-3">
                    <button
                      type="button"
                      onClick={() => onOpenPhoto(p)}
                      className="w-24 h-24 shrink-0 rounded-lg overflow-hidden bg-stone-200 cursor-pointer"
                      title="Xem ảnh lớn"
                    >
                      {src ? <img src={src} alt={p.chu_thich || 'Ảnh chờ duyệt'} className="w-full h-full object-cover" /> : null}
                    </button>
                    <div className="min-w-0 flex-1 space-y-1">
                      <p className="font-bold text-stone-900 text-base cat-ngang">{ev?.ten ?? 'Sự kiện'}</p>
                      <p className="text-sm text-stone-600">
                        {mine ? 'Bạn gửi' : `${p.tai_boi || 'Thành viên'} gửi`}
                        {nguoiGui && !mine && nguoiGui !== p.tai_boi ? ` (trên cây: ${nguoiGui})` : ''}
                        {formatDay(p.tai_luc) ? ` ngày ${formatDay(p.tai_luc)}` : ''}
                      </p>
                      {p.chu_thich && <p className="text-sm text-stone-800 line-clamp-2">{p.chu_thich}</p>}
                      <div className="flex flex-wrap gap-2 pt-1">
                        {reviewable && (
                          <button
                            type="button"
                            disabled={busyId !== ''}
                            onClick={() => void act(p, onApprove)}
                            className="min-h-11 px-3 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 disabled:opacity-50 text-white text-base font-bold inline-flex items-center gap-1.5 cursor-pointer"
                          >
                            <Check className="w-5 h-5" /> Duyệt
                          </button>
                        )}
                        <button
                          type="button"
                          disabled={busyId !== ''}
                          onClick={() => {
                            const msg = mine ? 'Rút ảnh này lại (xóa khỏi máy chủ)?' : 'Từ chối ảnh này? Ảnh sẽ bị xóa khỏi máy chủ.';
                            if (window.confirm(msg)) void act(p, onReject);
                          }}
                          className="min-h-11 px-3 py-2 rounded-xl border border-rose-300 bg-white hover:bg-rose-50 disabled:opacity-50 text-rose-800 text-base font-bold inline-flex items-center gap-1.5 cursor-pointer"
                        >
                          <Trash2 className="w-4 h-4" /> {mine ? 'Rút ảnh' : 'Từ chối'}
                        </button>
                        {!reviewable && (
                          <span className="inline-flex items-center gap-1 text-sm text-amber-900">
                            <Clock className="w-4 h-4" /> Đang chờ Admin hoặc trưởng chi duyệt
                          </span>
                        )}
                      </div>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </>
      )}

      {viewer.role === 'admin' && usage && (
        <p
          className={`flex items-start gap-2 rounded-xl px-3 py-2 text-sm border ${
            level === 'day'
              ? 'bg-rose-50 border-rose-300 text-rose-900'
              : level === 'gan_day'
                ? 'bg-amber-50 border-amber-300 text-amber-950'
                : 'bg-stone-50 border-stone-200 text-stone-600'
          }`}
        >
          <HardDrive className="w-4 h-4 mt-0.5 shrink-0" aria-hidden="true" />
          <span>
            Kho ảnh đang dùng {formatBytes(usage.bytes)} ({usage.files.toLocaleString('vi-VN')} tệp, gồm cả ảnh đại
            diện, ảnh tư liệu, ghi âm) trên khoảng 1 GB của gói miễn phí Supabase.
            {level !== 'ok' &&
              ' Kho sắp đầy: nên tải bản sao lưu ảnh về máy, xóa bớt ảnh trùng hoặc mờ, hoặc nâng gói Supabase.'}
          </span>
        </p>
      )}
    </div>
  );
}

function EventCard({
  ev,
  info,
  thumbs,
  onOpen,
}: {
  ev: FamilyEvent;
  info?: { count: number; cover: EventPhoto | null };
  thumbs: Map<string, string>;
  onOpen: () => void;
}) {
  const src = info?.cover ? thumbs.get(thumbPath(info.cover)) : undefined;
  const date = eventDateLabel(ev);
  return (
    <button
      type="button"
      onClick={onOpen}
      className="w-full text-left rounded-xl border border-stone-200 hover:border-amber-400 hover:bg-amber-50/50 p-2 flex gap-3 cursor-pointer"
    >
      <span className="w-20 h-20 shrink-0 rounded-lg overflow-hidden bg-stone-100 flex items-center justify-center">
        {src ? (
          <img src={src} alt="" className="w-full h-full object-cover" />
        ) : ev.loai === 'tu_lieu' ? (
          <ScrollText className="w-8 h-8 text-stone-400" aria-hidden="true" />
        ) : (
          <ImageOff className="w-8 h-8 text-stone-300" aria-hidden="true" />
        )}
      </span>
      <span className="min-w-0 flex-1">
        <span className="block font-bold text-stone-900 text-base leading-snug line-clamp-2">{ev.ten}</span>
        <span className="block text-sm text-stone-600">
          {loaiLabel(ev.loai)}
          {ev.loai === 'tu_lieu' && ev.nam ? ` • ${ev.nam}` : ''}
          {ev.loai !== 'tu_lieu' && ev.ngay ? ` • ${date.split(',')[0]}` : ''}
        </span>
        {ev.dia_diem && (
          <span className="block text-sm text-stone-500 cat-ngang">
            <MapPin className="inline w-3.5 h-3.5 -mt-0.5" aria-hidden="true" /> {ev.dia_diem}
          </span>
        )}
        <span className="block text-sm font-semibold text-red-900">{info?.count ? `${info.count} ảnh` : 'Chưa có ảnh'}</span>
      </span>
    </button>
  );
}

// ===================== Một sự kiện =====================

function EventView({
  event,
  photos,
  thumbs,
  album,
  viewer,
  members,
  membersById,
  uploading,
  setUploading,
  onEdit,
  onDeleted,
  onOpenPhoto,
  showToast,
  tenHo,
}: {
  event: FamilyEvent | null;
  photos: EventPhoto[];
  thumbs: Map<string, string>;
  album: AlbumState;
  viewer: AlbumViewer;
  members: Member[];
  membersById: Map<string, Member>;
  uploading: { done: number; total: number } | null;
  setUploading: (u: { done: number; total: number } | null) => void;
  onEdit: (ev: FamilyEvent) => void;
  onDeleted: () => void;
  onOpenPhoto: (list: EventPhoto[], p: EventPhoto) => void;
  showToast: Props['showToast'];
  tenHo: string;
}) {
  const [caption, setCaption] = useState('');
  const [people, setPeople] = useState<string[]>([]);
  const [deleting, setDeleting] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  if (!event) {
    return <p className="px-4 py-8 text-base text-stone-600">Sự kiện này không còn nữa (có thể vừa bị xóa).</p>;
  }
  const canEdit = canEditEvent(event, viewer);
  const canUpload = canUploadPhoto(viewer);
  const needsReview = uploadNeedsReview(viewer);
  const date = eventDateLabel(event);
  const pendingCount = photos.filter((p) => p.trang_thai === 'cho_duyet').length;

  const upload = async (files: File[]) => {
    if (files.length === 0) return;
    setUploading({ done: 0, total: files.length });
    try {
      const r = await album.uploadPhotos(event, files, caption, people, (done, total) => setUploading({ done, total }));
      if (r.added.length > 0) {
        setCaption('');
        setPeople([]);
      }
      if (r.failed === 0) {
        showToast(
          needsReview
            ? `Đã gửi ${r.added.length} ảnh. Ảnh sẽ hiện cho cả họ sau khi được duyệt.`
            : `Đã thêm ${r.added.length} ảnh.`,
          'success',
        );
      } else {
        showToast(
          `${r.added.length > 0 ? `Đã thêm ${r.added.length} ảnh, ` : ''}${r.failed} ảnh chưa tải được: ${r.firstError}`,
          'error',
        );
      }
    } catch (e) {
      showToast(e instanceof Error ? e.message : String(e), 'error');
    } finally {
      setUploading(null);
    }
  };

  const remove = async () => {
    const isAdmin = viewer.role === 'admin';
    if (!isAdmin && photos.length > 0) {
      showToast('Sự kiện còn ảnh. Xóa hết ảnh trước, hoặc nhờ Admin xóa.', 'info');
      return;
    }
    const msg =
      photos.length > 0
        ? `Xóa sự kiện "${event.ten}" cùng ${photos.length} ảnh? Không lấy lại được.`
        : `Xóa sự kiện "${event.ten}"?`;
    if (!window.confirm(msg)) return;
    setDeleting(true);
    try {
      await album.deleteEvent(event);
      showToast('Đã xóa sự kiện.', 'info');
      onDeleted();
    } catch (e) {
      showToast(e instanceof Error ? e.message : String(e), 'error');
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="px-4 py-3 space-y-4">
      <div className="space-y-1">
        <p className="text-sm font-bold text-red-900">{loaiLabel(event.loai)}</p>
        {date && <p className="text-base text-stone-800">{date}</p>}
        {event.dia_diem && (
          <p className="text-base text-stone-800">
            <MapPin className="inline w-4 h-4 -mt-0.5 text-stone-500" aria-hidden="true" /> {event.dia_diem}
          </p>
        )}
        {event.mo_ta && <p className="pt-1 text-base text-stone-700 whitespace-pre-wrap break-words">{event.mo_ta}</p>}
        <p className="text-sm text-stone-500">
          {event.tao_boi ? `${event.tao_boi} tạo` : ''}
          {event.sua_boi && event.sua_luc !== event.tao_luc ? ` • ${event.sua_boi} sửa ngày ${formatDay(event.sua_luc)}` : ''}
        </p>
        {canEdit && (
          <div className="flex flex-wrap gap-2 pt-1">
            <button type="button" onClick={() => onEdit(event)} className={BTN_LINE}>
              <Pencil className="w-4 h-4" /> Sửa thông tin
            </button>
            <button
              type="button"
              disabled={deleting || uploading !== null}
              onClick={() => void remove()}
              className="min-h-11 px-4 py-2 rounded-xl border border-rose-300 bg-white hover:bg-rose-50 disabled:opacity-50 text-rose-800 text-base font-bold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Trash2 className="w-4 h-4" /> {deleting ? 'Đang xóa…' : 'Xóa sự kiện'}
            </button>
          </div>
        )}
      </div>

      {eventPrepOpen(event, isoDay(todayInVietnam())) && (
        <EventPrepSection
          event={event}
          viewer={viewer}
          members={members}
          membersById={membersById}
          tenHo={tenHo}
          onSetMealSize={album.setMealSize}
          showToast={showToast}
        />
      )}

      <section>
        <h3 className="font-extrabold text-stone-900 text-base mb-2">
          Ảnh ({photos.length - pendingCount})
          {pendingCount > 0 && <span className="font-semibold text-amber-800"> • {pendingCount} ảnh chờ duyệt</span>}
        </h3>
        {photos.length === 0 ? (
          <p className="text-base text-stone-500">Chưa có ảnh nào.</p>
        ) : (
          <ul className="grid grid-cols-3 sm:grid-cols-4 md:grid-cols-5 gap-1.5">
            {photos.map((p) => {
              const src = thumbs.get(thumbPath(p));
              return (
                <li key={p.id}>
                  <button
                    type="button"
                    onClick={() => onOpenPhoto(photos, p)}
                    className="relative block w-full aspect-square rounded-lg overflow-hidden bg-stone-200 cursor-pointer"
                    title={p.chu_thich || 'Xem ảnh lớn'}
                  >
                    {src && (
                      <img src={src} alt={p.chu_thich || ''} loading="lazy" className="w-full h-full object-cover" />
                    )}
                    {p.trang_thai === 'cho_duyet' && (
                      <span className="absolute top-1 left-1 px-1.5 py-0.5 rounded bg-amber-400 text-amber-950 text-[11px] font-bold">
                        Chờ duyệt
                      </span>
                    )}
                    {p.chu_thich && (
                      <span className="absolute inset-x-0 bottom-0 bg-black/55 text-white text-xs px-1.5 py-0.5 cat-ngang text-left">
                        {p.chu_thich}
                      </span>
                    )}
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      {canUpload && (
        <section className="rounded-xl border border-amber-300 bg-amber-50 p-3 space-y-3">
          <h3 className="font-extrabold text-stone-900 text-base">Thêm ảnh vào {event.loai === 'tu_lieu' ? 'album này' : 'sự kiện này'}</h3>
          {needsReview && (
            <p className="text-sm text-amber-950">
              Ảnh bạn gửi sẽ hiện cho cả họ sau khi Admin hoặc trưởng chi duyệt. Trong lúc chờ, chỉ bạn thấy ảnh.
            </p>
          )}
          <label className="block">
            <span className="text-sm font-bold text-stone-800">Chú thích chung cho các ảnh sắp chọn (không bắt buộc)</span>
            <input
              value={caption}
              onChange={(e) => setCaption(e.target.value)}
              maxLength={500}
              disabled={uploading !== null}
              placeholder="Vd: Con cháu chi Hai dâng hương"
              className="mt-1 w-full px-3 py-2 min-h-11 rounded-xl border border-stone-300 bg-white text-base"
            />
          </label>
          <PeoplePicker
            members={members}
            membersById={membersById}
            value={people}
            onChange={setPeople}
            label="Người có trong các ảnh này (không bắt buộc, sửa riêng từng ảnh sau được)"
          />
          <input
            ref={fileRef}
            type="file"
            accept="image/*"
            multiple
            className="hidden"
            onChange={(e) => {
              const files = Array.from(e.target.files ?? []);
              e.target.value = '';
              void upload(files);
            }}
          />
          {uploading ? (
            <div role="status" className="space-y-1.5">
              <p className="text-base font-bold text-stone-900">
                Đang tải ảnh {Math.min(uploading.done + 1, uploading.total)} / {uploading.total}… Đừng đóng trang.
              </p>
              <div className="h-2.5 rounded-full bg-amber-200 overflow-hidden">
                <div
                  className="h-full bg-red-800 transition-all"
                  style={{ width: `${Math.round((uploading.done / Math.max(1, uploading.total)) * 100)}%` }}
                />
              </div>
            </div>
          ) : (
            <button type="button" onClick={() => fileRef.current?.click()} className={BTN_MAIN}>
              <Upload className="w-5 h-5" /> Chọn ảnh (chọn được nhiều ảnh)
            </button>
          )}
        </section>
      )}
    </div>
  );
}

// ===================== Tạo / sửa sự kiện =====================

function EventForm({
  event,
  initialLoai,
  preset,
  onDirty,
  onCancel,
  onSave,
}: {
  event: FamilyEvent | null;
  initialLoai?: LoaiSuKien;
  preset?: Partial<EventDraft>;
  onDirty: (dirty: boolean) => void;
  onCancel: () => void;
  onSave: (draft: EventDraft) => Promise<void>;
}) {
  const initial = useMemo<EventDraft>(
    () => (event ? draftFromEvent(event) : { ...EMPTY_EVENT_DRAFT, loai: initialLoai ?? 'gio_to', ...preset }),
    [event, initialLoai, preset],
  );
  const [draft, setDraft] = useState<EventDraft>(initial);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [tried, setTried] = useState(false);
  const currentYear = new Date().getFullYear();
  const problem = eventDraftError(draft, currentYear);
  const preview = draft.ngay ? eventDateLabel({ ngay: draft.ngay, nam: null }) : '';

  const set = <K extends keyof EventDraft>(key: K, value: EventDraft[K]) => {
    const next = { ...draft, [key]: value };
    setDraft(next);
    onDirty(JSON.stringify(next) !== JSON.stringify(initial));
  };

  const submit = async () => {
    setTried(true);
    if (problem) return;
    setSaving(true);
    setError('');
    try {
      await onSave(draft);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setSaving(false);
    }
  };

  const input = 'mt-1 w-full px-3 py-2 min-h-11 rounded-xl border border-stone-300 bg-white text-base';
  return (
    <form
      className="px-4 py-3 space-y-3 max-w-xl"
      onSubmit={(e) => {
        e.preventDefault();
        void submit();
      }}
    >
      <label className="block">
        <span className="text-sm font-bold text-stone-800">Loại</span>
        <select value={draft.loai} onChange={(e) => set('loai', e.target.value as LoaiSuKien)} className={input}>
          {LOAI_SU_KIEN.map((x) => (
            <option key={x.value} value={x.value}>
              {x.label}
            </option>
          ))}
        </select>
      </label>
      <label className="block">
        <span className="text-sm font-bold text-stone-800">Tên {draft.loai === 'tu_lieu' ? 'album' : 'sự kiện'}</span>
        <input
          value={draft.ten}
          onChange={(e) => set('ten', e.target.value)}
          maxLength={200}
          placeholder={draft.loai === 'tu_lieu' ? 'Vd: Sắc phong thời Nguyễn' : 'Vd: Giỗ Tổ năm Ất Tỵ 2025'}
          className={input}
        />
      </label>
      <div className="grid grid-cols-2 gap-3">
        <label className="block">
          <span className="text-sm font-bold text-stone-800">Ngày (dương lịch, nếu nhớ)</span>
          <input type="date" value={draft.ngay} onChange={(e) => set('ngay', e.target.value)} className={input} />
        </label>
        <label className="block">
          <span className="text-sm font-bold text-stone-800">
            Năm{draft.loai === 'tu_lieu' ? ' (không bắt buộc)' : ''}
          </span>
          <input
            inputMode="numeric"
            value={draft.ngay ? draft.ngay.slice(0, 4) : draft.nam}
            disabled={Boolean(draft.ngay)}
            onChange={(e) => set('nam', e.target.value.replace(/\D/g, '').slice(0, 4))}
            placeholder="Vd: 1998"
            className={`${input} disabled:bg-stone-100 disabled:text-stone-500`}
          />
        </label>
      </div>
      {preview && <p className="text-sm text-stone-600">{preview}</p>}
      <label className="block">
        <span className="text-sm font-bold text-stone-800">Địa điểm (không bắt buộc)</span>
        <input
          value={draft.dia_diem}
          onChange={(e) => set('dia_diem', e.target.value)}
          maxLength={300}
          placeholder="Vd: Nhà thờ họ, thôn Đông"
          className={input}
        />
      </label>
      <label className="block">
        <span className="text-sm font-bold text-stone-800">Mô tả (không bắt buộc)</span>
        <textarea
          value={draft.mo_ta}
          onChange={(e) => set('mo_ta', e.target.value)}
          rows={5}
          maxLength={5000}
          placeholder="Ghi lại diễn biến, số người về dự, việc họ đã bàn…"
          className="mt-1 w-full px-3 py-2 rounded-xl border border-stone-300 bg-white text-base"
        />
      </label>
      {(tried && problem) || error ? (
        <p role="alert" className="text-base font-bold text-rose-800">
          {error || problem}
        </p>
      ) : null}
      <div className="flex flex-wrap gap-2">
        <button type="submit" disabled={saving} className={BTN_MAIN}>
          {saving ? 'Đang lưu…' : event ? 'Lưu' : 'Tạo'}
        </button>
        <button type="button" disabled={saving} onClick={onCancel} className={BTN_LINE}>
          Hủy
        </button>
      </div>
    </form>
  );
}

// ===================== Ảnh có mặt một người =====================

function MemberPhotosView({
  member,
  photos,
  thumbs,
  eventsById,
  onOpenPhoto,
  onOpenEvent,
}: {
  member: Member | null;
  photos: EventPhoto[];
  thumbs: Map<string, string>;
  eventsById: Map<string, FamilyEvent>;
  onOpenPhoto: (list: EventPhoto[], p: EventPhoto) => void;
  onOpenEvent: (id: string) => void;
}) {
  if (!member) return <p className="px-4 py-8 text-base text-stone-600">Không tìm thấy người này.</p>;
  if (photos.length === 0) {
    return <p className="px-4 py-8 text-base text-stone-600">Chưa có ảnh sự kiện nào gắn tên {member.ho_ten}.</p>;
  }
  return (
    <div className="px-4 py-3 space-y-2">
      <p className="text-base text-stone-700">
        {photos.length} ảnh sự kiện có gắn tên {member.ho_ten}.
      </p>
      <ul className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-2">
        {photos.map((p) => {
          const src = thumbs.get(thumbPath(p));
          const ev = eventsById.get(p.event_id);
          return (
            <li key={p.id} className="space-y-1">
              <button
                type="button"
                onClick={() => onOpenPhoto(photos, p)}
                className="block w-full aspect-square rounded-lg overflow-hidden bg-stone-200 cursor-pointer"
                title={p.chu_thich || 'Xem ảnh lớn'}
              >
                {src && <img src={src} alt={p.chu_thich || ''} loading="lazy" className="w-full h-full object-cover" />}
              </button>
              {ev && (
                <button
                  type="button"
                  onClick={() => onOpenEvent(ev.id)}
                  className="block w-full text-left text-sm font-semibold text-red-900 hover:underline cat-ngang cursor-pointer"
                >
                  {ev.ten}
                </button>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
