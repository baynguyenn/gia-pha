import React from 'react';

/**
 * Ba thao tác mở/thu cây — trạng thái nằm trong OrgChartCanvas, App gọi qua đây.
 * 'custom' = người dùng đã tự mở/thu từng nhánh nên cây không còn khớp nút nào.
 */
export type TreeDisplayMode = 'default' | 'all' | 'collapsed' | 'custom';

export interface TreeControlActions {
  expandDefault: () => void;
  expandAll: () => void;
  collapseTop: () => void;
  /**
   * Chế độ cây ĐANG hiển thị (suy từ các ô trên màn hình, không phải nút vừa
   * bấm) — một nguồn duy nhất để tô sáng đúng nút ở mọi breakpoint.
   */
  activeMode?: TreeDisplayMode;
  /** Đời của gốc đang xem (1 = Cụ Tổ; khác 1 khi "Xem riêng từ nhánh này"). */
  baseDoi?: number;
}

interface TreeDisplayControlsProps {
  actions: TreeControlActions | null;
  /** header: chữ sáng trên nền đỏ của thanh tiêu đề; panel: nền sáng (điện thoại / tab Sửa). */
  variant?: 'header' | 'panel';
  /** Gọi sau khi bấm một nút (vd đóng panel xổ xuống trên điện thoại). */
  onAction?: () => void;
}

/**
 * Chú giải màu + nút Đời 1–4 / Mở hết / Thu gọn.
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

  const legendText = onHeader ? 'text-amber-50' : '';
  const dot = onHeader ? 'text-amber-300/50' : 'text-stone-300';
  // Chuột: nút cao tối thiểu 28px; màn cảm ứng (pointer: coarse): 44px cho dễ chạm.
  const btnBase =
    'px-2 py-0.5 min-h-7 pointer-coarse:px-3 pointer-coarse:min-h-11 rounded-md font-medium transition cursor-pointer whitespace-nowrap';
  const btnPrimary = onHeader
    ? 'bg-amber-400 hover:bg-amber-300 text-amber-950 font-bold'
    : 'bg-red-50 hover:bg-red-100 text-red-900 border border-red-200';
  const btnPlain = onHeader
    ? 'bg-white/10 hover:bg-white/20 text-amber-50 border border-white/15'
    : 'bg-stone-100 hover:bg-stone-200 text-stone-800';
  const activeMode = actions?.activeMode ?? 'default';
  const btnClass = (mode: TreeDisplayMode) =>
    `${btnBase} ${activeMode === mode ? btnPrimary : btnPlain}`;
  // Nút mặc định mở 4 đời tính từ gốc đang xem: "Đời 1–4" với cả họ, "Đời 5–8"
  // khi đang xem riêng nhánh có gốc ở đời 5.
  const baseDoi = actions?.baseDoi ?? 1;
  const defaultLabel = `Đời ${baseDoi}–${baseDoi + 3}`;

  return (
    <div className="flex flex-wrap items-center gap-1.5 text-xs">
      <span
        className={`inline-flex items-center gap-1 font-medium ${onHeader ? legendText : 'text-red-800'}`}
      >
        <span
          className={`w-2.5 h-2.5 rounded-sm bg-red-700 inline-block ${onHeader ? 'ring-1 ring-amber-200/70' : ''}`}
        />{' '}
        Suất đinh
      </span>
      <span className={dot}>•</span>
      <span
        className={`inline-flex items-center gap-1 font-medium ${onHeader ? legendText : 'text-stone-800'}`}
      >
        <span
          className={`w-2.5 h-2.5 rounded-sm bg-stone-800 inline-block ${onHeader ? 'ring-1 ring-amber-200/70' : ''}`}
        />{' '}
        Vợ/Dâu
      </span>
      <span className={dot}>•</span>
      <span
        className={`inline-flex items-center gap-1 font-medium ${onHeader ? legendText : 'text-sky-800'}`}
      >
        <span
          className={`w-2.5 h-2.5 rounded-sm bg-sky-700 inline-block ${onHeader ? 'ring-1 ring-amber-200/70' : ''}`}
        />{' '}
        Con gái
      </span>
      <span className={`hidden sm:inline ${dot}`}>|</span>
      <div className="flex items-center gap-1">
        <button
          type="button"
          onClick={run(actions?.expandDefault)}
          aria-pressed={activeMode === 'default'}
          className={btnClass('default')}
          title={`Mặc định: mở ${defaultLabel}, thu gọn từ Đời ${baseDoi + 4}`}
        >
          {defaultLabel}
        </button>
        <button
          type="button"
          onClick={run(actions?.expandAll)}
          aria-pressed={activeMode === 'all'}
          className={btnClass('all')}
          title="Mở toàn bộ các đời"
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
      </div>
    </div>
  );
};
