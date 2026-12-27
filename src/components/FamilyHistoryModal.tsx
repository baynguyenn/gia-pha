import { useCallback, useEffect, useId, useMemo, useState } from 'react';
import { Copy, History, Landmark, Pencil, ScrollText, X } from 'lucide-react';
import { useDialog } from '../hooks/useDialog';
import { fetchFamilyHistory, fetchFamilyHistoryVersions, saveFamilyHistory } from '../lib/familyHistory';
import { fetchClanRules, fetchClanRulesVersions, saveClanRules } from '../lib/tocUoc';
import { LICH_SU_GOI_Y, LICH_SU_MAX, describeSaved, normalizeHistory, parseHistory } from '../utils/lichSu';
import { THONG_QUA_MAX, TOC_UOC_MAU, TOC_UOC_MAX, demDieu, laChuong, tachDieu } from '../utils/tocUoc';

export type HistoryTab = 'lich_su' | 'toc_uoc';

interface Props {
  open: boolean;
  /** Admin (trưởng họ): được viết, sửa và lấy lại bản cũ. */
  canEdit: boolean;
  onClose: () => void;
  showToast?: (message: string) => void;
  /** Thẻ mở sẵn (mặc định Lịch sử dòng họ). */
  initialTab?: HistoryTab;
}

/** Một văn bản của họ: bài lịch sử hoặc tộc ước (tộc ước có thêm dòng "thông qua"). */
interface Doc {
  id: number | null;
  noi_dung: string;
  luu_boi: string;
  luu_luc: string | null;
  thong_qua?: string;
}

interface DocConfig {
  title: string;
  editTitle: string;
  load: () => Promise<Doc>;
  save: (text: string, thongQua: string) => Promise<Doc>;
  versions: () => Promise<Doc[]>;
  max: number;
  template: string;
  templateLabel: string;
  hasThongQua: boolean;
  emptyIntro: string;
  emptyReader: string;
  savedToast: string;
  editLabel: string;
  copyLabel: string;
}

const DOCS: Record<HistoryTab, DocConfig> = {
  lich_su: {
    title: 'Lịch sử dòng họ',
    editTitle: 'Viết lịch sử dòng họ',
    load: fetchFamilyHistory,
    save: (text) => saveFamilyHistory(text),
    versions: fetchFamilyHistoryVersions,
    max: LICH_SU_MAX,
    template: LICH_SU_GOI_Y,
    templateLabel: 'Chèn dàn ý gợi ý',
    hasThongQua: false,
    emptyIntro:
      'Trưởng họ có thể viết: nguồn gốc dòng họ, quê gốc, nhà thờ họ, các chi, người có công, lệ họ. Bấm nút dưới để bắt đầu với dàn ý gợi ý.',
    emptyReader: 'Trưởng họ đang soạn. Ai biết chuyện cũ của dòng họ thì kể cho trưởng họ hoặc trưởng chi.',
    savedToast: 'Đã lưu lịch sử dòng họ.',
    editLabel: 'Sửa bài',
    copyLabel: 'Chép bài',
  },
  toc_uoc: {
    title: 'Tộc ước',
    editTitle: 'Soạn tộc ước',
    load: fetchClanRules,
    save: saveClanRules,
    versions: fetchClanRulesVersions,
    max: TOC_UOC_MAX,
    template: TOC_UOC_MAU,
    templateLabel: 'Chèn bản mẫu',
    hasThongQua: true,
    emptyIntro:
      'Tộc ước là lệ họ viết thành từng điều: giỗ Tổ, quỹ họ, khuyến học, hiếu hỷ, hôn nhân… Bấm nút dưới để bắt đầu từ bản mẫu, sửa theo lệ của họ mình rồi đưa ra buổi họp họ thông qua.',
    emptyReader: 'Họ chưa ghi tộc ước lên trang. Trưởng họ sẽ đưa lên sau khi họp họ thông qua.',
    savedToast: 'Đã lưu tộc ước.',
    editLabel: 'Sửa tộc ước',
    copyLabel: 'Chép tộc ước',
  },
};

type LoadState = { kind: 'loading' } | { kind: 'ready' } | { kind: 'error'; message: string };

const EMPTY_DOC: Doc = { id: null, noi_dung: '', luu_boi: '', luu_luc: null, thong_qua: '' };

/**
 * Hộp "Lịch sử họ" gồm hai thẻ: Lịch sử dòng họ và Tộc ước. Mọi người đã
 * duyệt đọc; Admin viết bằng chữ thường (# tiêu đề, - gạch đầu dòng). Mỗi lần
 * lưu giữ lại một bản, Admin lấy lại được 30 bản gần nhất nếu lỡ xóa nhầm.
 */
export function FamilyHistoryModal({ open, canEdit, onClose, showToast, initialTab = 'lich_su' }: Props) {
  const [tab, setTab] = useState<HistoryTab>(initialTab);
  const [paneState, setPaneState] = useState({ editing: false, dirty: false });
  const titleId = useId();

  const requestClose = useCallback(() => {
    if (paneState.dirty && !window.confirm('Bỏ phần vừa viết mà chưa lưu?')) return;
    onClose();
  }, [paneState.dirty, onClose]);

  // Đang viết thì Esc không đóng hộp, khỏi mất chữ.
  const dialogProps = useDialog(open, { onClose: requestClose, closeOnEsc: !paneState.editing, labelledBy: titleId });

  useEffect(() => {
    if (open) setTab(initialTab);
  }, [open, initialTab]);

  if (!open) return null;

  const switchTab = (t: HistoryTab) => {
    if (t === tab) return;
    if (paneState.dirty && !window.confirm('Bỏ phần vừa viết mà chưa lưu?')) return;
    setPaneState({ editing: false, dirty: false });
    setTab(t);
  };

  const cfg = DOCS[tab];

  return (
    <div className="fixed inset-0 z-[60] bg-black/50 flex items-end sm:items-center justify-center" onClick={requestClose}>
      <div
        {...dialogProps}
        className="bg-white w-full sm:max-w-2xl max-h-[92dvh] rounded-t-2xl sm:rounded-2xl shadow-xl flex flex-col outline-none"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="sticky top-0 z-10 bg-white border-b border-stone-200">
          <div className="flex items-center justify-between gap-2 px-4 py-3">
            <h2 id={titleId} className="flex items-center gap-2 font-extrabold text-lg text-red-900">
              {tab === 'toc_uoc' ? <Landmark className="w-5 h-5 text-red-800" /> : <ScrollText className="w-5 h-5 text-red-800" />}
              {paneState.editing ? cfg.editTitle : cfg.title}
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
          <div className="px-4 pb-3 flex gap-2" role="tablist" aria-label="Văn bản của họ">
            {(['lich_su', 'toc_uoc'] as HistoryTab[]).map((t) => (
              <button
                key={t}
                type="button"
                role="tab"
                aria-selected={tab === t}
                onClick={() => switchTab(t)}
                className={`flex-1 min-h-11 rounded-xl text-base font-bold cursor-pointer border ${
                  tab === t ? 'bg-red-800 text-white border-red-800' : 'bg-white text-red-900 border-red-200 hover:bg-red-50'
                }`}
              >
                {DOCS[t].title}
              </button>
            ))}
          </div>
        </div>

        <DocPane key={tab} cfg={cfg} canEdit={canEdit} showToast={showToast} onState={setPaneState} />
      </div>
    </div>
  );
}

function DocPane({
  cfg,
  canEdit,
  showToast,
  onState,
}: {
  cfg: DocConfig;
  canEdit: boolean;
  showToast?: (message: string) => void;
  onState: (s: { editing: boolean; dirty: boolean }) => void;
}) {
  const [state, setState] = useState<LoadState>({ kind: 'loading' });
  const [doc, setDoc] = useState<Doc>(EMPTY_DOC);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState('');
  const [draftTq, setDraftTq] = useState('');
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState('');
  const [versions, setVersions] = useState<Doc[] | null>(null);
  const [versionsError, setVersionsError] = useState('');
  const [copied, setCopied] = useState(false);
  const editorId = useId();
  const tqId = useId();

  const dirty =
    editing &&
    (normalizeHistory(draft) !== normalizeHistory(doc.noi_dung) || draftTq.trim() !== (doc.thong_qua ?? '').trim());
  const tooLong = draft.length > cfg.max || draftTq.trim().length > THONG_QUA_MAX;

  useEffect(() => {
    onState({ editing, dirty });
  }, [editing, dirty, onState]);

  const load = useCallback(async () => {
    setState({ kind: 'loading' });
    try {
      setDoc(await cfg.load());
      setState({ kind: 'ready' });
    } catch (e) {
      setState({ kind: 'error', message: e instanceof Error ? e.message : String(e) });
    }
  }, [cfg]);

  useEffect(() => {
    void load();
  }, [load]);

  const blocks = useMemo(() => parseHistory(doc.noi_dung), [doc.noi_dung]);

  const startEditing = (text: string) => {
    setDraft(text);
    setDraftTq(doc.thong_qua ?? '');
    setSaveError('');
    setEditing(true);
  };

  const cancelEditing = () => {
    if (dirty && !window.confirm('Bỏ phần vừa viết mà chưa lưu?')) return;
    setEditing(false);
    setVersions(null);
  };

  const save = async () => {
    if (saving || tooLong) return;
    setSaving(true);
    setSaveError('');
    try {
      const saved = await cfg.save(draft, draftTq);
      setDoc(saved);
      setEditing(false);
      setVersions(null);
      showToast?.(cfg.savedToast);
    } catch (e) {
      setSaveError(e instanceof Error ? e.message : String(e));
    } finally {
      setSaving(false);
    }
  };

  const loadVersions = async () => {
    setVersionsError('');
    try {
      setVersions(await cfg.versions());
    } catch (e) {
      setVersionsError(e instanceof Error ? e.message : String(e));
    }
  };

  const pickVersion = (v: Doc) => {
    if (dirty && !window.confirm('Thay phần đang viết bằng bản đã lưu này?')) return;
    setDraft(v.noi_dung);
    if (cfg.hasThongQua) setDraftTq(v.thong_qua ?? '');
    showToast?.(`Đã đưa bản lưu ngày ${describeSaved(v)} vào ô viết. Bấm "Lưu" để dùng lại bản này.`);
  };

  const copyText = async () => {
    const tq = (doc.thong_qua ?? '').trim();
    const text = [cfg.hasThongQua ? cfg.title.toUpperCase() : '', normalizeHistory(doc.noi_dung), tq ? `(${tq})` : '']
      .filter(Boolean)
      .join('\n\n');
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      window.prompt('Máy không cho chép tự động. Chép đoạn dưới đây:', text);
    }
  };

  const isEmpty = normalizeHistory(doc.noi_dung) === '';
  const savedLine = describeSaved(doc);
  const soDieu = cfg.hasThongQua ? demDieu(doc.noi_dung) : 0;

  return (
    <div className="overflow-y-auto px-4 py-4">
      {state.kind === 'loading' && (
        <p className="py-8 text-base text-stone-700" role="status">
          Đang tải…
        </p>
      )}

      {state.kind === 'error' && (
        <div className="py-6 space-y-3">
          <p className="text-base text-red-800" role="alert">
            {state.message}
          </p>
          <button
            type="button"
            onClick={() => void load()}
            className="min-h-[44px] px-4 rounded-xl bg-stone-100 hover:bg-stone-200 text-base font-semibold cursor-pointer"
          >
            Tải lại
          </button>
        </div>
      )}

      {state.kind === 'ready' && !editing && (
        <>
          {isEmpty ? (
            <div className="rounded-xl bg-amber-50 border border-amber-200 p-4 text-base text-stone-800 space-y-3">
              <p>Chưa có {cfg.title.toLowerCase()}.</p>
              {canEdit ? (
                <>
                  <p>{cfg.emptyIntro}</p>
                  <button
                    type="button"
                    onClick={() => startEditing(cfg.template)}
                    className="min-h-[48px] px-5 rounded-xl bg-red-800 hover:bg-red-900 text-white text-base font-bold inline-flex items-center gap-2 cursor-pointer"
                  >
                    <Pencil className="w-5 h-5" />
                    Bắt đầu viết
                  </button>
                </>
              ) : (
                <p>{cfg.emptyReader}</p>
              )}
            </div>
          ) : (
            <article className="text-base text-stone-800 leading-relaxed space-y-3">
              {cfg.hasThongQua && (doc.thong_qua || soDieu > 0) && (
                <p className="text-sm text-stone-600 italic">
                  {soDieu > 0 && `Gồm ${soDieu} điều. `}
                  {doc.thong_qua && `${doc.thong_qua}.`}
                </p>
              )}
              {blocks.map((b, i) =>
                b.kind === 'heading' ? (
                  <h3 key={i} className="pt-2 text-lg font-extrabold text-red-900">
                    {b.text}
                  </h3>
                ) : b.kind === 'list' ? (
                  <ul key={i} className="list-disc pl-6 space-y-1">
                    {b.items.map((item, j) => (
                      <li key={j}>{item}</li>
                    ))}
                  </ul>
                ) : (
                  <p key={i}>
                    {b.lines.map((line, j) => {
                      const d = cfg.hasThongQua ? tachDieu(line) : null;
                      return (
                        <span key={j}>
                          {j > 0 && <br />}
                          {d ? (
                            <>
                              <b className="text-red-900">{d.dau}</b> {d.con}
                            </>
                          ) : cfg.hasThongQua && laChuong(line) ? (
                            <b className="text-stone-900">{line}</b>
                          ) : (
                            line
                          )}
                        </span>
                      );
                    })}
                  </p>
                ),
              )}
            </article>
          )}

          {!isEmpty && savedLine && <p className="mt-5 text-sm text-stone-500">Cập nhật: {savedLine}</p>}

          <div className="mt-5 flex flex-wrap gap-2">
            {canEdit && !isEmpty && (
              <button
                type="button"
                onClick={() => startEditing(doc.noi_dung)}
                className="min-h-[48px] px-5 rounded-xl bg-amber-50 hover:bg-amber-100 border border-amber-300 text-stone-900 text-base font-bold inline-flex items-center gap-2 cursor-pointer"
              >
                <Pencil className="w-5 h-5" />
                {cfg.editLabel}
              </button>
            )}
            {!isEmpty && (
              <button
                type="button"
                onClick={() => void copyText()}
                className="min-h-[48px] px-5 rounded-xl bg-white hover:bg-stone-50 border border-stone-300 text-stone-900 text-base font-semibold inline-flex items-center gap-2 cursor-pointer"
              >
                <Copy className="w-5 h-5" />
                {copied ? 'Đã chép' : cfg.copyLabel}
              </button>
            )}
          </div>
        </>
      )}

      {state.kind === 'ready' && editing && (
        <div className="space-y-3">
          <label htmlFor={editorId} className="block text-base text-stone-700">
            Dòng bắt đầu bằng <b>#</b> là tiêu đề {cfg.hasThongQua ? 'chương' : 'mục'}, dòng bắt đầu bằng <b>-</b> là gạch
            đầu dòng. Để trống một dòng giữa hai đoạn.
            {cfg.hasThongQua && (
              <>
                {' '}
                Mỗi điều bắt đầu bằng <b>Điều 1.</b>, <b>Điều 2.</b>…
              </>
            )}
          </label>
          <textarea
            id={editorId}
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            rows={16}
            className="w-full rounded-xl border border-stone-300 px-3 py-3 text-base leading-relaxed text-stone-900 focus:outline-none focus:ring-2 focus:ring-red-800"
          />
          <div className={`text-sm ${draft.length > cfg.max ? 'text-red-700 font-semibold' : 'text-stone-500'}`}>
            {draft.length.toLocaleString('vi-VN')} / {cfg.max.toLocaleString('vi-VN')} ký tự
            {draft.length > cfg.max && ' — dài quá, hãy rút gọn bớt'}
          </div>
          {cfg.hasThongQua && (
            <div className="space-y-1">
              <label htmlFor={tqId} className="block text-base font-semibold text-stone-800">
                Thông qua (buổi họp họ nào, ngày nào)
              </label>
              <input
                id={tqId}
                value={draftTq}
                onChange={(e) => setDraftTq(e.target.value)}
                maxLength={THONG_QUA_MAX + 50}
                placeholder="Ví dụ: Họp họ ngày 10/3/2027 (mùng 2 tháng Hai năm Đinh Mùi) thông qua"
                className="w-full min-h-[48px] rounded-xl border border-stone-300 px-3 text-base"
              />
            </div>
          )}
          {saveError && (
            <p className="text-base text-red-800" role="alert">
              {saveError}
            </p>
          )}
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => void save()}
              disabled={saving || tooLong || !dirty}
              className="min-h-[48px] px-6 rounded-xl bg-red-800 hover:bg-red-900 disabled:opacity-50 disabled:cursor-not-allowed text-white text-base font-bold cursor-pointer"
            >
              {saving ? 'Đang lưu…' : 'Lưu'}
            </button>
            <button
              type="button"
              onClick={cancelEditing}
              disabled={saving}
              className="min-h-[48px] px-5 rounded-xl bg-white hover:bg-stone-50 border border-stone-300 text-stone-900 text-base font-semibold cursor-pointer"
            >
              Hủy
            </button>
            {draft.trim() === '' && (
              <button
                type="button"
                onClick={() => setDraft(cfg.template)}
                className="min-h-[48px] px-5 rounded-xl bg-amber-50 hover:bg-amber-100 border border-amber-300 text-stone-900 text-base font-semibold cursor-pointer"
              >
                {cfg.templateLabel}
              </button>
            )}
            {versions === null && (
              <button
                type="button"
                onClick={() => void loadVersions()}
                className="min-h-[48px] px-5 rounded-xl bg-white hover:bg-stone-50 border border-stone-300 text-stone-900 text-base font-semibold inline-flex items-center gap-2 cursor-pointer"
              >
                <History className="w-5 h-5" />
                Bản đã lưu trước
              </button>
            )}
          </div>
          {versionsError && (
            <p className="text-base text-red-800" role="alert">
              {versionsError}
            </p>
          )}
          {versions !== null && (
            <section className="rounded-xl border border-stone-200 bg-stone-50 p-3">
              <h3 className="font-bold text-base text-stone-900 mb-2">Các bản đã lưu (mới nhất trước)</h3>
              {versions.length === 0 ? (
                <p className="text-base text-stone-600">Chưa có bản nào.</p>
              ) : (
                <ul className="space-y-2">
                  {versions.map((v, i) => (
                    <li key={v.id ?? i} className="flex items-center justify-between gap-3 rounded-lg bg-white border border-stone-200 px-3 py-2">
                      <div className="min-w-0">
                        <div className="text-base font-semibold text-stone-900">
                          {describeSaved(v) || 'Không rõ ngày'}
                          {i === 0 && <span className="ml-2 text-sm font-normal text-emerald-700">đang dùng</span>}
                        </div>
                        <div className="text-sm text-stone-600 cat-ngang">
                          {normalizeHistory(v.noi_dung).replace(/\s+/g, ' ').slice(0, 80) || '(trống)'}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => pickVersion(v)}
                        className="shrink-0 min-h-[44px] px-3 rounded-xl bg-amber-50 hover:bg-amber-100 border border-amber-300 text-sm font-semibold cursor-pointer"
                      >
                        Dùng bản này
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          )}
        </div>
      )}
    </div>
  );
}
