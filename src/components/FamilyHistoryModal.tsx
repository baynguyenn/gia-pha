import { useCallback, useEffect, useId, useMemo, useState } from 'react';
import { Copy, History, Pencil, ScrollText, X } from 'lucide-react';
import { useDialog } from '../hooks/useDialog';
import { fetchFamilyHistory, fetchFamilyHistoryVersions, saveFamilyHistory } from '../lib/familyHistory';
import {
  EMPTY_HISTORY,
  LICH_SU_GOI_Y,
  LICH_SU_MAX,
  describeSaved,
  normalizeHistory,
  parseHistory,
  type FamilyHistory,
} from '../utils/lichSu';

interface Props {
  open: boolean;
  /** Admin (trưởng họ): được viết, sửa và lấy lại bản cũ. */
  canEdit: boolean;
  onClose: () => void;
  showToast?: (message: string) => void;
}

type LoadState = { kind: 'loading' } | { kind: 'ready' } | { kind: 'error'; message: string };

/**
 * Bài "Lịch sử dòng họ": mọi người đã duyệt đọc; Admin viết bằng chữ thường
 * (# tiêu đề, - gạch đầu dòng). Mỗi lần lưu giữ lại một bản, Admin lấy lại
 * được 30 bản gần nhất nếu lỡ xóa nhầm.
 */
export function FamilyHistoryModal({ open, canEdit, onClose, showToast }: Props) {
  const [state, setState] = useState<LoadState>({ kind: 'loading' });
  const [history, setHistory] = useState<FamilyHistory>(EMPTY_HISTORY);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState('');
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState('');
  const [versions, setVersions] = useState<FamilyHistory[] | null>(null);
  const [versionsError, setVersionsError] = useState('');
  const [copied, setCopied] = useState(false);
  const titleId = useId();
  const editorId = useId();

  const dirty = editing && normalizeHistory(draft) !== normalizeHistory(history.noi_dung);
  const tooLong = draft.length > LICH_SU_MAX;

  const requestClose = useCallback(() => {
    if (dirty && !window.confirm('Bỏ phần vừa viết mà chưa lưu?')) return;
    setEditing(false);
    onClose();
  }, [dirty, onClose]);

  // Đang viết thì Esc không đóng hộp, khỏi mất chữ.
  const dialogProps = useDialog(open, { onClose: requestClose, closeOnEsc: !editing, labelledBy: titleId });

  const load = useCallback(async () => {
    setState({ kind: 'loading' });
    try {
      setHistory(await fetchFamilyHistory());
      setState({ kind: 'ready' });
    } catch (e) {
      setState({ kind: 'error', message: e instanceof Error ? e.message : String(e) });
    }
  }, []);

  useEffect(() => {
    if (!open) return;
    setEditing(false);
    setVersions(null);
    setSaveError('');
    void load();
  }, [open, load]);

  const blocks = useMemo(() => parseHistory(history.noi_dung), [history.noi_dung]);
  if (!open) return null;

  const startEditing = (text: string) => {
    setDraft(text);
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
      const saved = await saveFamilyHistory(draft);
      setHistory(saved);
      setEditing(false);
      setVersions(null);
      showToast?.('Đã lưu lịch sử dòng họ.');
    } catch (e) {
      setSaveError(e instanceof Error ? e.message : String(e));
    } finally {
      setSaving(false);
    }
  };

  const loadVersions = async () => {
    setVersionsError('');
    try {
      setVersions(await fetchFamilyHistoryVersions());
    } catch (e) {
      setVersionsError(e instanceof Error ? e.message : String(e));
    }
  };

  const pickVersion = (v: FamilyHistory) => {
    if (dirty && !window.confirm('Thay phần đang viết bằng bản đã lưu này?')) return;
    setDraft(v.noi_dung);
    showToast?.(`Đã đưa bản lưu ngày ${describeSaved(v)} vào ô viết. Bấm "Lưu" để dùng lại bản này.`);
  };

  const copyText = async () => {
    const text = normalizeHistory(history.noi_dung);
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      window.prompt('Máy không cho chép tự động. Chép đoạn dưới đây:', text);
    }
  };

  const isEmpty = normalizeHistory(history.noi_dung) === '';
  const savedLine = describeSaved(history);

  return (
    <div className="fixed inset-0 z-[60] bg-black/50 flex items-end sm:items-center justify-center" onClick={requestClose}>
      <div
        {...dialogProps}
        className="bg-white w-full sm:max-w-2xl max-h-[92dvh] rounded-t-2xl sm:rounded-2xl shadow-xl flex flex-col outline-none"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="sticky top-0 z-10 bg-white flex items-center justify-between gap-2 px-4 py-3 border-b border-stone-200">
          <h2 id={titleId} className="flex items-center gap-2 font-extrabold text-lg text-red-900">
            <ScrollText className="w-5 h-5 text-red-800" />
            {editing ? 'Viết lịch sử dòng họ' : 'Lịch sử dòng họ'}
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
                  <p>Chưa có bài lịch sử dòng họ.</p>
                  {canEdit ? (
                    <>
                      <p>
                        Trưởng họ có thể viết: nguồn gốc dòng họ, quê gốc, nhà thờ họ, các chi, người có công, lệ họ.
                        Bấm nút dưới để bắt đầu với dàn ý gợi ý.
                      </p>
                      <button
                        type="button"
                        onClick={() => startEditing(LICH_SU_GOI_Y)}
                        className="min-h-[48px] px-5 rounded-xl bg-red-800 hover:bg-red-900 text-white text-base font-bold inline-flex items-center gap-2 cursor-pointer"
                      >
                        <Pencil className="w-5 h-5" />
                        Bắt đầu viết
                      </button>
                    </>
                  ) : (
                    <p>Trưởng họ đang soạn. Ai biết chuyện cũ của dòng họ thì kể cho trưởng họ hoặc trưởng chi.</p>
                  )}
                </div>
              ) : (
                <article className="text-base text-stone-800 leading-relaxed space-y-3">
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
                        {b.lines.map((line, j) => (
                          <span key={j}>
                            {j > 0 && <br />}
                            {line}
                          </span>
                        ))}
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
                    onClick={() => startEditing(history.noi_dung)}
                    className="min-h-[48px] px-5 rounded-xl bg-amber-50 hover:bg-amber-100 border border-amber-300 text-stone-900 text-base font-bold inline-flex items-center gap-2 cursor-pointer"
                  >
                    <Pencil className="w-5 h-5" />
                    Sửa bài
                  </button>
                )}
                {!isEmpty && (
                  <button
                    type="button"
                    onClick={() => void copyText()}
                    className="min-h-[48px] px-5 rounded-xl bg-white hover:bg-stone-50 border border-stone-300 text-stone-900 text-base font-semibold inline-flex items-center gap-2 cursor-pointer"
                  >
                    <Copy className="w-5 h-5" />
                    {copied ? 'Đã chép' : 'Chép bài'}
                  </button>
                )}
              </div>
            </>
          )}

          {state.kind === 'ready' && editing && (
            <div className="space-y-3">
              <label htmlFor={editorId} className="block text-base text-stone-700">
                Dòng bắt đầu bằng <b>#</b> là tiêu đề mục, dòng bắt đầu bằng <b>-</b> là gạch đầu dòng. Để trống một dòng
                giữa hai đoạn.
              </label>
              <textarea
                id={editorId}
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                rows={16}
                className="w-full rounded-xl border border-stone-300 px-3 py-3 text-base leading-relaxed text-stone-900 focus:outline-none focus:ring-2 focus:ring-red-800"
              />
              <div className={`text-sm ${tooLong ? 'text-red-700 font-semibold' : 'text-stone-500'}`}>
                {draft.length.toLocaleString('vi-VN')} / {LICH_SU_MAX.toLocaleString('vi-VN')} ký tự
                {tooLong && ' — dài quá, hãy rút gọn bớt'}
              </div>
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
                    onClick={() => setDraft(LICH_SU_GOI_Y)}
                    className="min-h-[48px] px-5 rounded-xl bg-amber-50 hover:bg-amber-100 border border-amber-300 text-stone-900 text-base font-semibold cursor-pointer"
                  >
                    Chèn dàn ý gợi ý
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
                              {normalizeHistory(v.noi_dung).replace(/\s+/g, ' ').slice(0, 80) || '(bài trống)'}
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
      </div>
    </div>
  );
}
