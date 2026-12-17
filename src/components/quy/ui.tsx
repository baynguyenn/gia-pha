// Phần giao diện dùng chung của màn Quỹ họ (QuyHoModal và các tab con):
// kiểu nút, ô nhập tiền, chọn hình thức, tìm người, nhãn ô nhập, chép chữ.
import React, { useMemo, useState } from 'react';
import type { Member } from '../../types/genealogy';
import { memberLabel, searchMembers } from '../../utils/branchScope';
import { HINH_THUC_LABELS, formatVndInput, type HinhThuc, type TrangThaiDong } from '../../utils/quyHo';

export type ShowToast = (message: string, tone?: 'success' | 'error' | 'info') => void;

export const errText = (e: unknown) => (e instanceof Error ? e.message : String(e));

export const inputCls = 'px-2.5 py-1.5 rounded-lg border border-stone-300 bg-white focus:outline-none focus:ring-2 focus:ring-amber-400';
export const btnPrimary =
  'px-3 py-1.5 rounded-lg bg-red-800 hover:bg-red-900 text-white font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed';
export const btnSecondary =
  'px-3 py-1.5 rounded-lg border border-stone-300 bg-white hover:bg-stone-100 text-stone-800 font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed';
export const btnSmall =
  'px-2 py-1 rounded-md border border-stone-300 bg-white hover:bg-stone-100 text-stone-700 text-xs font-semibold inline-flex items-center gap-1 cursor-pointer disabled:opacity-50';

export const STATUS_CLS: Record<TrangThaiDong, string> = {
  chua: 'bg-rose-100 text-rose-800 border-rose-200',
  mot_phan: 'bg-amber-100 text-amber-900 border-amber-200',
  du: 'bg-emerald-100 text-emerald-800 border-emerald-200',
  mien: 'bg-stone-100 text-stone-600 border-stone-200',
  khong_thu: 'bg-stone-100 text-stone-600 border-stone-200',
};

/** Ô nhập tiền: gõ số, tự thêm dấu chấm ngăn nghìn. */
export function MoneyInput({
  value,
  onChange,
  autoFocus,
  ariaLabel,
}: {
  value: string;
  onChange: (v: string) => void;
  autoFocus?: boolean;
  ariaLabel: string;
}) {
  return (
    <div className="relative inline-block">
      <input
        inputMode="numeric"
        aria-label={ariaLabel}
        autoFocus={autoFocus}
        value={value}
        onChange={(e) => onChange(formatVndInput(e.target.value))}
        className={`${inputCls} w-40 pr-7 text-right font-semibold`}
      />
      <span className="absolute right-2.5 top-1/2 -translate-y-1/2 text-stone-500">đ</span>
    </div>
  );
}

export function HinhThucPicker({ value, onChange }: { value: HinhThuc; onChange: (v: HinhThuc) => void }) {
  return (
    <div className="inline-flex rounded-lg border border-stone-300 overflow-hidden" role="radiogroup" aria-label="Hình thức">
      {(Object.keys(HINH_THUC_LABELS) as HinhThuc[]).map((h) => (
        <button
          key={h}
          type="button"
          role="radio"
          aria-checked={value === h}
          onClick={() => onChange(h)}
          className={`px-2.5 py-1.5 font-semibold cursor-pointer ${
            value === h ? 'bg-red-800 text-white' : 'bg-white text-stone-700 hover:bg-stone-100'
          }`}
        >
          {HINH_THUC_LABELS[h]}
        </button>
      ))}
    </div>
  );
}

/** Ô tìm và chọn một người trên cây (giới hạn trong `allowed` nếu có). */
export function MemberSearch({
  members,
  byId,
  allowed,
  exclude,
  onPick,
  placeholder,
}: {
  members: Member[];
  byId: Map<string, Member>;
  allowed: Set<string> | null;
  exclude?: Set<string>;
  onPick: (m: Member) => void;
  placeholder: string;
}) {
  const [query, setQuery] = useState('');
  const pool = useMemo(
    () => members.filter((m) => (!allowed || allowed.has(m.id)) && !exclude?.has(m.id)),
    [members, allowed, exclude],
  );
  const results = useMemo(() => searchMembers(pool, query, 12), [pool, query]);
  return (
    <div className="relative w-full max-w-md">
      <input
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        placeholder={placeholder}
        className={`${inputCls} w-full`}
      />
      {query.trim() && (
        <div className="absolute z-10 mt-1 w-full max-h-60 overflow-y-auto rounded-lg border border-stone-300 bg-white shadow-lg">
          {results.length === 0 ? (
            <p className="px-3 py-2 text-stone-500">Không thấy người nào khớp "{query.trim()}".</p>
          ) : (
            results.map((m) => (
              <button
                key={m.id}
                type="button"
                onClick={() => {
                  onPick(m);
                  setQuery('');
                }}
                className="w-full text-left px-3 py-2 hover:bg-amber-50 cursor-pointer"
              >
                {memberLabel(m, byId)}
              </button>
            ))
          )}
        </div>
      )}
    </div>
  );
}

/** Nhãn bọc quanh ô nhập (bấm nhãn là vào ô, trình đọc màn hình đọc được). */
export function Field({ text, className, children }: { text: string; className?: string; children: React.ReactNode }) {
  return (
    <label className={`block ${className ?? ''}`}>
      <span className="block text-xs font-bold text-stone-600 mb-1">{text}</span>
      {children}
    </label>
  );
}

/** Chép chữ vào bộ nhớ tạm, báo kết quả bằng toast. */
export async function copyText(text: string, showToast: ShowToast, okMessage: string): Promise<void> {
  try {
    await navigator.clipboard.writeText(text);
    showToast(okMessage, 'success');
  } catch {
    showToast('Trình duyệt không cho chép tự động: bôi đen nội dung rồi chép tay.', 'error');
  }
}
