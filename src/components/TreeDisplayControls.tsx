import React, { useEffect, useId, useMemo, useRef, useState } from 'react';
import { Info, SlidersHorizontal } from 'lucide-react';
import { SymbolLegend } from './SymbolBadges';
import { describeSpec, type BranchOption, type TreeViewSpec } from '../utils/treeView';
import { TreeViewOptionsDialog } from './TreeViewOptionsDialog';

/**
 * Các thao tác mở/thu cây — trạng thái nằm trong OrgChartCanvas, App gọi qua đây.
 * 'range' = đang xem theo Tùy chọn (khoảng đời / nhánh) và cây khớp đúng tùy chọn.
 * 'custom' = người dùng đã tự mở/thu từng nhánh nên cây không còn khớp nút nào.
 */
export type TreeDisplayMode = 'all' | 'collapsed' | 'range' | 'custom';

export interface TreeControlActions {
  /** Mở hết — cũng là cách xem mặc định. */
  expandAll: () => void;
  collapseTop: () => void;
  /**
   * Chế độ cây ĐANG hiển thị (suy từ các ô trên màn hình, không phải nút vừa
   * bấm) — một nguồn duy nhất để tô sáng đúng nút ở mọi breakpoint.
   */
  activeMode?: TreeDisplayMode;
  /** Đời của gốc đang xem (1 = Cụ Tổ; khác 1 khi "Xem riêng từ nhánh này"). */
  baseDoi?: number;
  /** Cách xem đang dùng (luật chung) — để mở hộp Tùy chọn đúng giá trị hiện tại. */
  viewSpec?: TreeViewSpec;
  /** Đời gốc và đời sâu nhất của cây đang xem. */
  minDoi?: number;
  maxDoi?: number;
  /** Danh sách nhánh (người có con) ở một đời, theo thứ tự trên cây. */
  getBranchOptions?: (branchDoi: number) => BranchOption[];
  /** Áp dụng Tùy chọn khoảng đời / nhánh. */
  applyCustom?: (spec: TreeViewSpec) => void;
  /** Số ô cây sẽ hiện với một tùy chọn (xem trước trong hộp). */
  previewCardCount?: (spec: TreeViewSpec) => number;
}

interface TreeDisplayControlsProps {
  actions: TreeControlActions | null;
  /** header: chữ sáng trên nền đỏ của thanh tiêu đề; panel: nền sáng (điện thoại / tab Sửa). */
  variant?: 'header' | 'panel';
  /** Gọi sau khi bấm một nút (vd đóng panel xổ xuống trên điện thoại). */
  onAction?: () => void;
}

/** Chú giải màu ô: suất đinh / vợ, dâu / con gái. */
function ColorLegend({ onDark = false }: { onDark?: boolean }) {
  const ring = onDark ? 'ring-1 ring-amber-200/70' : '';
  const dot = onDark ? 'text-amber-300/50' : 'text-stone-300';
  const item = (swatch: string, text: string, label: string) => (
    <span className={`inline-flex items-center gap-1 font-medium ${onDark ? 'text-amber-50' : text}`}>
      <span className={`w-2.5 h-2.5 rounded-sm ${swatch} inline-block ${ring}`} /> {label}
    </span>
  );
  return (
    <>
      {item('bg-red-700', 'text-red-800', 'Suất đinh')}
      <span className={dot}>•</span>
      {item('bg-stone-800', 'text-stone-800', 'Vợ/Dâu')}
      <span className={dot}>•</span>
      {item('bg-sky-700', 'text-sky-800', 'Con gái')}
    </>
  );
}

/**
 * Nút "Ký hiệu" trên thanh đầu trang: một bảng chú giải chung cho màu ô và các
 * ký hiệu (đã mất, con trưởng, con dâu, con gái, chưa xác minh) — trước đây
 * tách hai chỗ. Esc / bấm ra ngoài thì đóng.
 */
function LegendPopover() {
  const [open, setOpen] = useState(false);
  const wrapRef = useRef<HTMLDivElement>(null);
  const panelId = useId();
  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent | TouchEvent) => {
      if (!wrapRef.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('touchstart', onDown);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('touchstart', onDown);
    };
  }, [open]);
  return (
    <div
      ref={wrapRef}
      className="relative"
      onKeyDown={(e) => {
        if (e.key === 'Escape' && open) {
          e.stopPropagation();
          setOpen(false);
        }
      }}
    >
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        aria-controls={open ? panelId : undefined}
        className={`px-2 py-0.5 min-h-7 pointer-coarse:px-3 pointer-coarse:min-h-11 rounded-md font-medium transition cursor-pointer whitespace-nowrap inline-flex items-center gap-1 border ${
          open
            ? 'bg-amber-400 text-amber-950 border-amber-300 font-bold'
            : 'bg-white/10 hover:bg-white/20 text-amber-50 border-white/15'
        }`}
        title="Màu ô và các ký hiệu trên cây nghĩa là gì"
      >
        <Info className="w-3.5 h-3.5" aria-hidden="true" />
        {/* Laptop (dưới 1700px): chỉ còn biểu tượng ⓘ để hàng trên không rớt dòng. */}
        <span className="lg:max-[1699px]:sr-only">Ký hiệu</span>
      </button>
      {open && (
        <div
          id={panelId}
          role="region"
          aria-label="Chú giải màu và ký hiệu"
          className="absolute left-0 top-full mt-2 z-50 w-[26rem] max-w-[calc(100vw-1.5rem)] bg-white text-stone-900 rounded-xl shadow-2xl border border-amber-200 p-3 space-y-2.5"
        >
          <div>
            <div className="text-xs font-bold text-red-900 mb-1">Màu ô:</div>
            <div className="flex flex-wrap items-center gap-1.5 text-xs">
              <ColorLegend />
            </div>
          </div>
          <div className="pt-2 border-t border-amber-100">
            <SymbolLegend tone="light" />
          </div>
        </div>
      )}
    </div>
  );
}

/**
 * Nút Mở hết (mặc định) / Thu gọn / Tùy chọn, kèm chú giải: trên thanh đầu
 * trang là nút "Ký hiệu" mở bảng chú giải; trong khung sáng (điện thoại, tab
 * Sửa) là dòng chú giải màu ngay phía trên.
 * Một component duy nhất cho mọi breakpoint để không nhân đôi logic.
 */
export const TreeDisplayControls: React.FC<TreeDisplayControlsProps> = ({
  actions,
  variant = 'panel',
  onAction,
}) => {
  const onHeader = variant === 'header';
  const run = (fn?: () => void) => () => {
    fn?.();
    onAction?.();
  };

  // Chuột: nút cao tối thiểu 28px; màn cảm ứng (pointer: coarse): 44px cho dễ chạm.
  const btnBase =
    'px-2 py-0.5 min-h-7 pointer-coarse:px-3 pointer-coarse:min-h-11 rounded-md font-medium transition cursor-pointer whitespace-nowrap';
  const btnPrimary = onHeader
    ? 'bg-amber-400 hover:bg-amber-300 text-amber-950 font-bold'
    : 'bg-red-50 hover:bg-red-100 text-red-900 border border-red-200';
  const btnPlain = onHeader
    ? 'bg-white/10 hover:bg-white/20 text-amber-50 border border-white/15'
    : 'bg-stone-100 hover:bg-stone-200 text-stone-800';
  const activeMode = actions?.activeMode ?? 'all';
  const btnClass = (mode: TreeDisplayMode) =>
    `${btnBase} ${activeMode === mode ? btnPrimary : btnPlain}`;
  // Đời của gốc đang xem: 1 với cả họ, khác 1 khi đang xem riêng một nhánh.
  const baseDoi = actions?.baseDoi ?? 1;

  // Nút Tùy chọn: đang xem theo tùy chọn thì hiện luôn khoảng đời/nhánh đã chọn.
  const [optionsOpen, setOptionsOpen] = useState(false);
  const canCustomize = Boolean(
    actions?.applyCustom && actions.getBranchOptions && actions.previewCardCount && actions.viewSpec,
  );
  const spec = actions?.viewSpec;
  const maxDoi = actions?.maxDoi ?? baseDoi;
  const getBranchOptions = actions?.getBranchOptions;
  const rangeLabel = useMemo(() => {
    if (!spec || spec.mode !== 'range' || !getBranchOptions) return null;
    const total = spec.branchDoi !== null ? getBranchOptions(spec.branchDoi).length : undefined;
    return describeSpec(spec, baseDoi, maxDoi, total);
  }, [spec, getBranchOptions, baseDoi, maxDoi]);

  return (
    <div className="flex flex-wrap items-center gap-1.5 text-xs">
      {!onHeader && (
        <>
          <ColorLegend />
          <span className="hidden sm:inline text-stone-300">|</span>
        </>
      )}
      <div className="flex items-center gap-1">
        <button
          type="button"
          onClick={run(actions?.expandAll)}
          aria-pressed={activeMode === 'all'}
          className={btnClass('all')}
          title="Mặc định: hiện đủ mọi đời"
        >
          Mở hết
        </button>
        <button
          type="button"
          onClick={run(actions?.collapseTop)}
          aria-pressed={activeMode === 'collapsed'}
          className={btnClass('collapsed')}
          title={`Thu gọn: chỉ hiện Đời ${baseDoi}–${baseDoi + 1} (${baseDoi === 1 ? 'Cụ Tổ' : 'gốc nhánh'} và các con)`}
        >
          Thu gọn
        </button>
        {canCustomize && (
          <button
            type="button"
            onClick={() => setOptionsOpen(true)}
            aria-pressed={activeMode === 'range'}
            aria-haspopup="dialog"
            className={`${btnClass('range')} inline-flex items-center gap-1`}
            title={
              rangeLabel
                ? `Đang xem: ${rangeLabel}${activeMode === 'custom' ? ' (đã tự mở/thu thêm vài nhánh)' : ''} — bấm để đổi`
                : 'Tự chọn hiện từ đời nào đến đời nào, mở nhánh nào'
            }
          >
            <SlidersHorizontal className="w-3.5 h-3.5" aria-hidden="true" />
            {rangeLabel ?? 'Tùy chọn'}
          </button>
        )}
        {onHeader && <LegendPopover />}
      </div>
      {canCustomize && actions && (
        <TreeViewOptionsDialog
          open={optionsOpen}
          onClose={() => setOptionsOpen(false)}
          onApplied={onAction}
          spec={actions.viewSpec!}
          minDoi={actions.minDoi ?? baseDoi}
          maxDoi={maxDoi}
          getBranchOptions={actions.getBranchOptions!}
          previewCardCount={actions.previewCardCount!}
          applyCustom={actions.applyCustom!}
          resetDefault={actions.expandAll}
        />
      )}
    </div>
  );
};
