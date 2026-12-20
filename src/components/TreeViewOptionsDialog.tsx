import React, { useEffect, useId, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, RotateCcw, Search, X } from 'lucide-react';
import { useDialog } from '../hooks/useDialog';
import type { BranchOption, TreeViewSpec } from '../utils/treeView';

interface Props {
  open: boolean;
  onClose: () => void;
  /** Gọi sau khi áp dụng (vd đóng panel xổ xuống trên điện thoại). */
  onApplied?: () => void;
  spec: TreeViewSpec;
  /** Đời của gốc đang xem (1 = Cụ Tổ) và đời sâu nhất trong cây đang xem. */
  minDoi: number;
  maxDoi: number;
  getBranchOptions: (branchDoi: number) => BranchOption[];
  previewCardCount: (spec: TreeViewSpec) => number;
  applyCustom: (spec: TreeViewSpec) => void;
  resetDefault: () => void;
}

/** Số ô quá mức này thì nhắc máy yếu có thể chậm khi kéo cây. */
const MANY_CARDS = 600;

/** Giá trị ban đầu của hộp, suy từ cách xem đang dùng. */
function draftFrom(spec: TreeViewSpec, minDoi: number, maxDoi: number) {
  let from = minDoi;
  let to: number | null = minDoi + 3;
  let branchDoi: number | null = null;
  let openIds: string[] | null = null;
  if (spec.mode === 'all') to = null;
  else if (spec.mode === 'collapsed') to = minDoi + 1;
  else if (spec.mode === 'range') {
    from = Math.min(Math.max(spec.fromDoi ?? minDoi, minDoi), maxDoi);
    to = spec.toDoi;
    branchDoi = spec.branchDoi;
    openIds = spec.openBranchIds;
  }
  if (to !== null && to >= maxDoi) to = null;
  if (to !== null && to < from) to = from;
  return { from, to, branchDoi, openIds };
}

export function TreeViewOptionsDialog({
  open,
  onClose,
  onApplied,
  spec,
  minDoi,
  maxDoi,
  getBranchOptions,
  previewCardCount,
  applyCustom,
  resetDefault,
}: Props) {
  const titleId = useId();
  const dialogProps = useDialog(open, { onClose, closeOnEsc: true, labelledBy: titleId });

  const [from, setFrom] = useState(minDoi);
  const [to, setTo] = useState<number | null>(null);
  const [branchDoi, setBranchDoi] = useState(minDoi + 1);
  // null = mở mọi nhánh ở đời đang chọn.
  const [openIds, setOpenIds] = useState<Set<string> | null>(null);
  const [filter, setFilter] = useState('');

  // Mỗi lần mở hộp: lấy lại theo cách xem đang dùng trên cây.
  useEffect(() => {
    if (!open) return;
    const d = draftFrom(spec, minDoi, maxDoi);
    setFrom(d.from);
    setTo(d.to);
    setBranchDoi(d.branchDoi ?? minDoi + 1);
    setOpenIds(d.openIds ? new Set(d.openIds) : null);
    setFilter('');
    // Chỉ chạy khi mở hộp; cây đổi trong lúc mở thì giữ lựa chọn đang sửa.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  // Đời có thể chọn làm nhánh: dưới gốc và trên đời cuối cùng được mở (nhánh
  // ở đời cuối thì đằng nào con cháu cũng thu gọn nên chọn cũng không đổi gì).
  const lastDoi = to ?? maxDoi;
  const branchDoiChoices = useMemo(() => {
    const out: number[] = [];
    for (let d = minDoi + 1; d < lastDoi; d++) out.push(d);
    return out;
  }, [minDoi, lastDoi]);
  const branchDoiValid = branchDoiChoices.includes(branchDoi);
  const effectiveBranchDoi = branchDoiValid ? branchDoi : (branchDoiChoices[0] ?? null);

  const options = useMemo(
    () => (open && effectiveBranchDoi !== null ? getBranchOptions(effectiveBranchDoi) : []),
    [open, effectiveBranchDoi, getBranchOptions],
  );
  // Danh sách đang chọn chỉ có nghĩa với đúng đời nhánh đã chọn.
  const selected = branchDoiValid ? openIds : null;
  const isChecked = (id: string) => selected === null || selected.has(id);
  const checkedCount = selected === null ? options.length : options.filter((o) => selected.has(o.id)).length;

  const draftSpec: TreeViewSpec = useMemo(
    () => ({
      mode: 'range',
      fromDoi: from > minDoi ? from : null,
      toDoi: to,
      branchDoi: selected !== null && effectiveBranchDoi !== null ? effectiveBranchDoi : null,
      openBranchIds: selected !== null ? options.filter((o) => selected.has(o.id)).map((o) => o.id) : null,
    }),
    [from, to, minDoi, selected, effectiveBranchDoi, options],
  );
  const cardCount = useMemo(
    () => (open ? previewCardCount(draftSpec) : 0),
    [open, draftSpec, previewCardCount],
  );

  if (!open) return null;

  const noBranchChecked = options.length > 0 && checkedCount === 0;
  const changeFrom = (v: number) => {
    setFrom(v);
    if (to !== null && to < v) setTo(v >= maxDoi ? null : v);
  };
  const changeTo = (v: number) => setTo(v >= maxDoi ? null : v);
  const toggleBranch = (id: string) => {
    const base = selected ?? new Set(options.map((o) => o.id));
    const next = new Set(base);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    if (!branchDoiValid && effectiveBranchDoi !== null) setBranchDoi(effectiveBranchDoi);
    setOpenIds(next);
  };
  const quickRange = (n: number | null) => {
    if (n === null) {
      setFrom(minDoi);
      setTo(null);
    } else {
      setFrom(Math.max(minDoi, maxDoi - n + 1));
      setTo(null);
    }
  };
  const apply = () => {
    applyCustom(draftSpec);
    onClose();
    onApplied?.();
  };
  const reset = () => {
    resetDefault();
    onClose();
    onApplied?.();
  };

  const q = filter.trim().toLowerCase();
  const shown = q
    ? options.filter((o) => o.name.toLowerCase().includes(q) || o.parentName.toLowerCase().includes(q))
    : options;
  const doiList: number[] = [];
  for (let d = minDoi; d <= maxDoi; d++) doiList.push(d);
  const selectClass =
    'min-h-11 px-3 rounded-xl border border-stone-300 bg-white text-base font-semibold text-stone-900 cursor-pointer focus:outline-none focus:ring-2 focus:ring-amber-400';
  const chipClass = (active: boolean) =>
    `min-h-10 px-3 rounded-xl border text-sm font-semibold cursor-pointer transition ${
      active
        ? 'bg-amber-400 border-amber-500 text-amber-950'
        : 'bg-white border-stone-300 text-stone-800 hover:bg-stone-50'
    }`;
  const shownTo = to ?? maxDoi;

  // Vẽ ra <body>: thanh tiêu đề có hiệu ứng nền nên `fixed` bên trong bị kẹt
  // theo khung header. Chặn nổi bọt để bấm trong hộp không đóng panel bên dưới.
  return createPortal(
    <div
      data-no-pan="true"
      className="fixed inset-0 z-[80] bg-black/50 flex items-end sm:items-center justify-center"
      onClick={(e) => {
        e.stopPropagation();
        onClose();
      }}
    >
      <div
        {...dialogProps}
        data-no-pan="true"
        className="bg-white w-full sm:max-w-lg max-h-[92dvh] flex flex-col rounded-t-2xl sm:rounded-2xl shadow-xl outline-none text-stone-900"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-2 px-4 py-3 border-b border-stone-200">
          <div>
            <h2 id={titleId} className="font-extrabold text-lg text-red-900">
              Chọn đời và nhánh hiển thị
            </h2>
            <p className="text-sm text-stone-600">
              {minDoi === 1 ? 'Cả họ' : 'Nhánh đang xem riêng'} có Đời {minDoi}–{maxDoi}.
            </p>
          </div>
          <button
            type="button"
            aria-label="Đóng"
            onClick={onClose}
            className="w-11 h-11 shrink-0 flex items-center justify-center rounded-xl bg-stone-100 hover:bg-stone-200 cursor-pointer"
          >
            <X className="w-6 h-6" />
          </button>
        </div>

        <div className="flex-1 min-h-0 overflow-y-auto px-4 py-3 space-y-5">
          {/* 1. Khoảng đời */}
          <section aria-labelledby={`${titleId}-doi`}>
            <h3 id={`${titleId}-doi`} className="text-base font-bold text-stone-900 mb-2">
              1. Hiện từ đời nào đến đời nào
            </h3>
            <div className="flex flex-wrap items-center gap-2 text-base">
              <label className="inline-flex items-center gap-2">
                <span>Từ</span>
                <select
                  className={selectClass}
                  value={from}
                  onChange={(e) => changeFrom(Number(e.target.value))}
                >
                  {doiList.map((d) => (
                    <option key={d} value={d}>
                      Đời {d}
                      {d === minDoi ? (minDoi === 1 ? ' (Cụ Tổ)' : ' (gốc nhánh)') : ''}
                    </option>
                  ))}
                </select>
              </label>
              <label className="inline-flex items-center gap-2">
                <span>đến</span>
                <select
                  className={selectClass}
                  value={shownTo}
                  onChange={(e) => changeTo(Number(e.target.value))}
                >
                  {doiList
                    .filter((d) => d >= from)
                    .map((d) => (
                      <option key={d} value={d}>
                        Đời {d}
                        {d === maxDoi ? ' (đời cuối)' : ''}
                      </option>
                    ))}
                </select>
              </label>
            </div>
            <div className="mt-2 flex flex-wrap gap-1.5">
              <button
                type="button"
                className={chipClass(from === minDoi && shownTo === Math.min(minDoi + 3, maxDoi))}
                onClick={() => {
                  setFrom(minDoi);
                  setTo(minDoi + 3 >= maxDoi ? null : minDoi + 3);
                }}
              >
                4 đời đầu
              </button>
              {maxDoi - minDoi + 1 > 3 && (
                <button
                  type="button"
                  className={chipClass(from === maxDoi - 2 && to === null)}
                  onClick={() => quickRange(3)}
                >
                  3 đời gần nhất
                </button>
              )}
              {maxDoi - minDoi + 1 > 5 && (
                <button
                  type="button"
                  className={chipClass(from === maxDoi - 4 && to === null)}
                  onClick={() => quickRange(5)}
                >
                  5 đời gần nhất
                </button>
              )}
              <button
                type="button"
                className={chipClass(from === minDoi && to === null)}
                onClick={() => quickRange(null)}
              >
                Đủ {maxDoi - minDoi + 1} đời
              </button>
            </div>
            {from > minDoi && (
              <p className="mt-2 text-sm text-stone-600">
                Đời {minDoi}–{from - 1} được ẩn đi. Mỗi nhóm anh chị em có nhãn “Con của …” để biết
                thuộc nhà nào.
              </p>
            )}
          </section>

          {/* 2. Nhánh */}
          <section aria-labelledby={`${titleId}-nhanh`}>
            <h3 id={`${titleId}-nhanh`} className="text-base font-bold text-stone-900 mb-2">
              2. Mở nhánh nào
            </h3>
            {effectiveBranchDoi === null ? (
              <p className="text-sm text-stone-600">
                Khoảng đời đang chọn quá ngắn để chia nhánh. Hãy chọn “đến” một đời sâu hơn.
              </p>
            ) : (
              <>
                <label className="flex flex-wrap items-center gap-2 text-base">
                  <span>Chia nhánh theo những người ở</span>
                  <select
                    className={selectClass}
                    value={effectiveBranchDoi}
                    onChange={(e) => {
                      setBranchDoi(Number(e.target.value));
                      setOpenIds(null);
                      setFilter('');
                    }}
                  >
                    {branchDoiChoices.map((d) => (
                      <option key={d} value={d}>
                        Đời {d}
                      </option>
                    ))}
                  </select>
                </label>

                {options.length === 0 ? (
                  <p className="mt-2 text-sm text-stone-600">
                    Đời {effectiveBranchDoi} chưa có ai có con nên chưa có nhánh để chọn.
                  </p>
                ) : (
                  <>
                    <div className="mt-2 flex flex-wrap items-center gap-1.5">
                      <button
                        type="button"
                        className={chipClass(false)}
                        onClick={() => setOpenIds(null)}
                      >
                        Chọn hết
                      </button>
                      <button
                        type="button"
                        className={chipClass(false)}
                        onClick={() => {
                          if (!branchDoiValid) setBranchDoi(effectiveBranchDoi);
                          setOpenIds(new Set());
                        }}
                      >
                        Bỏ hết
                      </button>
                      <span className="text-sm text-stone-600 ml-1">
                        Đang mở {checkedCount}/{options.length} nhánh
                      </span>
                    </div>
                    {options.length > 8 && (
                      <div className="relative mt-2">
                        <Search className="w-4 h-4 text-stone-400 absolute left-3 top-1/2 -translate-y-1/2" />
                        <input
                          type="search"
                          value={filter}
                          onChange={(e) => setFilter(e.target.value)}
                          placeholder="Tìm tên trong danh sách nhánh…"
                          className="w-full min-h-11 pl-9 pr-3 rounded-xl border border-stone-300 text-base focus:outline-none focus:ring-2 focus:ring-amber-400"
                        />
                      </div>
                    )}
                    <ul className="mt-2 max-h-64 overflow-y-auto rounded-xl border border-stone-200 divide-y divide-stone-100">
                      {shown.map((o) => {
                        const checked = isChecked(o.id);
                        return (
                          <li key={o.id}>
                            <label className="flex items-center gap-3 px-3 py-2 min-h-12 cursor-pointer hover:bg-amber-50">
                              <input
                                type="checkbox"
                                checked={checked}
                                onChange={() => toggleBranch(o.id)}
                                className="w-5 h-5 accent-red-800 shrink-0 cursor-pointer"
                              />
                              <span className="min-w-0 flex-1">
                                <span className="block font-bold text-base leading-6 truncate">
                                  {o.name}
                                </span>
                                <span className="block text-sm text-stone-600 leading-5 truncate">
                                  {o.parentName ? `Con của ${o.parentName} · ` : ''}
                                  {o.childrenCount} con · {o.descendantCount} con cháu
                                </span>
                              </span>
                            </label>
                          </li>
                        );
                      })}
                      {shown.length === 0 && (
                        <li className="px-3 py-3 text-sm text-stone-500">Không có tên nào khớp.</li>
                      )}
                    </ul>
                    <p className="mt-2 text-sm text-stone-600">
                      {effectiveBranchDoi < from
                        ? `Nhánh bỏ chọn sẽ không hiện (vì Đời ${effectiveBranchDoi} đang ẩn).`
                        : 'Nhánh bỏ chọn vẫn hiện ô người đứng đầu, chỉ thu gọn con cháu — bấm vào ô khi cần mở.'}
                    </p>
                  </>
                )}
              </>
            )}
          </section>
        </div>

        <div className="border-t border-stone-200 px-4 py-3 space-y-2">
          <p className={`text-sm ${cardCount > MANY_CARDS ? 'text-amber-800' : 'text-stone-600'}`} role="status">
            {noBranchChecked
              ? 'Hãy chọn ít nhất một nhánh.'
              : `Cây sẽ hiện ${cardCount} ô${
                  cardCount > MANY_CARDS ? ' — khá nhiều, máy yếu có thể chậm khi kéo cây.' : '.'
                } Lựa chọn được nhớ trên máy này.`}
          </p>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={reset}
              className="min-h-11 px-3 rounded-xl border border-stone-300 bg-white hover:bg-stone-50 text-base font-semibold text-stone-800 inline-flex items-center gap-1.5 cursor-pointer"
              title={`Về mặc định: mở Đời ${minDoi}–${minDoi + 3}, mọi nhánh`}
            >
              <RotateCcw className="w-4 h-4" />
              Mặc định
            </button>
            <div className="flex-1" />
            <button
              type="button"
              onClick={onClose}
              className="min-h-11 px-4 rounded-xl bg-stone-100 hover:bg-stone-200 text-base font-semibold text-stone-800 cursor-pointer"
            >
              Hủy
            </button>
            <button
              type="button"
              onClick={apply}
              disabled={noBranchChecked}
              className="min-h-11 px-5 rounded-xl bg-red-800 hover:bg-red-900 disabled:opacity-50 disabled:cursor-not-allowed text-white text-base font-bold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Check className="w-5 h-5" />
              Áp dụng
            </button>
          </div>
        </div>
      </div>
    </div>,
    document.body,
  );
}
