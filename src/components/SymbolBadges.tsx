import React from 'react';
import { PersonSymbols, SYMBOL_LEGEND } from '../utils/genealogyRules';
import type { Member } from '../types/genealogy';
import { chuanLoaiCon, LOAI_CON_INFO } from '../utils/loaiCon';
import { chuanLoaiVo, LOAI_VO_INFO } from '../utils/nhieuVo';

const base =
  'inline-flex items-center justify-center shrink-0 rounded border font-bold leading-none';

/**
 * Cụm huy hiệu ký hiệu gia phả, hiển thị cạnh tên người:
 *  M  = đã mất (mọi người đã mất — thay chữ "Đã mất" trên thẻ, anh dặn 11/12 13:45)
 *  ✿ đỏ = con dâu · ✿ xanh = con gái
 *  ★ đỏ = con trưởng · ★ viền vàng = đích tôn
 *  ?  = chưa xác minh
 * Dùng chung cho ô cây, bảng chi tiết và (sau này) bản in.
 */
export function SymbolBadges({ symbols }: { symbols: PersonSymbols }) {
  return (
    <span className="inline-flex items-center gap-0.5 shrink-0" aria-label="Ký hiệu gia phả">
      {symbols.isDeceased && (
        <span
          className={`${base} px-0.5 py-px text-[9px] bg-amber-100 text-amber-800 border-amber-300`}
          title="Đã mất"
        >
          M
        </span>
      )}
      {symbols.flower === 'red' && (
        <span
          className={`${base} px-0.5 py-px text-[9px] bg-red-100 text-red-700 border-red-300`}
          title="Con dâu"
        >
          ✿
        </span>
      )}
      {symbols.flower === 'blue' && (
        <span
          className={`${base} px-0.5 py-px text-[9px] bg-blue-100 text-blue-700 border-blue-300`}
          title="Con gái"
        >
          ✿
        </span>
      )}
      {symbols.isEldestSon && (
        <span
          className={`${base} px-0.5 py-px text-[9px] ${
            symbols.isDirectGrandson
              ? 'bg-amber-100 text-red-700 border-amber-400'
              : 'bg-red-100 text-red-700 border-red-300'
          }`}
          title={
            symbols.isDirectGrandson
              ? 'Đích tôn (con trưởng của con trưởng)'
              : 'Con trưởng'
          }
        >
          ★
        </span>
      )}
      {symbols.needsVerification && (
        <span
          className={`${base} px-0.5 py-px text-[9px] bg-amber-100 text-amber-800 border-amber-400`}
          title="Chưa xác minh — cần các cụ xác nhận"
        >
          ?
        </span>
      )}
    </span>
  );
}

/**
 * Số tròn ①②③ của một ông nhiều vợ (utils/nhieuVo.ts): ở dòng tên vợ là thứ
 * tự vợ; ở thanh trên thẻ người con là số của mẹ. `tone="onDark"` cho thanh
 * màu sẫm (chữ trắng).
 */
export function SoTron({
  so,
  title,
  tone = 'light',
  size = 'sm',
}: {
  so: number;
  title: string;
  tone?: 'light' | 'onDark';
  /** sm: trên thẻ cây; md: trong bảng chi tiết (chữ to hơn). */
  size?: 'sm' | 'md';
}) {
  const cls =
    size === 'md' ? `h-6 text-sm ${so > 9 ? 'min-w-6 px-1' : 'w-6'}` : `h-4 text-[10px] ${so > 9 ? 'min-w-4 px-0.5' : 'w-4'}`;
  return (
    <span
      title={title}
      aria-label={title}
      className={`inline-flex items-center justify-center shrink-0 rounded-full border font-bold leading-none tabular-nums ${cls} ${
        tone === 'onDark' ? 'border-white/80 text-white' : 'border-stone-600 text-stone-800 bg-white'
      }`}
    >
      {so}
    </span>
  );
}

/**
 * Nhãn chữ cho con nuôi, con thừa tự, con riêng của vợ ("Thừa tự", "Con
 * nuôi", "Con riêng"). Con đẻ: không hiện gì. `title` nói rõ bố nuôi, bố đẻ.
 */
export function LoaiConChip({
  member,
  title,
  tone = 'light',
}: {
  member: Pick<Member, 'loai_con'>;
  title?: string;
  tone?: 'light' | 'onDark';
}) {
  const l = chuanLoaiCon(member.loai_con);
  if (!l) return null;
  return <NhanVienDut text={LOAI_CON_INFO[l].ngan} title={title || LOAI_CON_INFO[l].label} tone={tone} />;
}

/** Nhãn "Vợ kế", "Vợ lẽ" ở dòng tên bà vợ. Chưa ghi loại vợ: không hiện gì. */
export function LoaiVoChip({ member, tone = 'light' }: { member: Pick<Member, 'loai_vo'>; tone?: 'light' | 'onDark' }) {
  const l = chuanLoaiVo(member.loai_vo);
  if (!l) return null;
  return <NhanVienDut text={LOAI_VO_INFO[l].ngan} title={`${LOAI_VO_INFO[l].label}: ${LOAI_VO_INFO[l].moTa}`} tone={tone} />;
}

/** Nhãn chữ nhỏ viền đứt (loại con, loại vợ). */
function NhanVienDut({ text, title, tone }: { text: string; title: string; tone: 'light' | 'onDark' }) {
  return (
    <span
      title={title}
      className={`inline-flex items-center shrink-0 whitespace-nowrap rounded border px-1 leading-[1.35] text-[9px] font-bold ${
        tone === 'onDark'
          ? 'border-white/70 text-white border-dashed'
          : 'border-violet-400 border-dashed bg-violet-50 text-violet-900'
      }`}
    >
      {text}
    </span>
  );
}

/** Bảng chú giải ký hiệu — đặt ở đầu cây (khi mở rộng phần đầu) và đầu bản in. */
// Màu ký hiệu trên nền sáng (bảng "Hướng dẫn hiển thị" trên điện thoại):
// màu gốc dành cho nền đỏ sẫm của đầu trang, đặt lên nền trắng thì quá nhạt.
const LIGHT_SYMBOL_CLS: Record<string, string> = {
  'text-amber-300': 'text-amber-800',
  'text-red-400': 'text-red-700',
  'text-sky-400': 'text-sky-700',
};

export function SymbolLegend({ tone = 'dark' }: { tone?: 'dark' | 'light' }) {
  const light = tone === 'light';
  return (
    <div
      className={`flex flex-wrap items-center gap-x-3 gap-y-1 ${
        light ? 'text-xs text-stone-800' : 'text-[11px] text-amber-100/90'
      }`}
    >
      <span className={`font-bold ${light ? 'text-red-900' : 'text-amber-200'}`}>Ký hiệu:</span>
      {SYMBOL_LEGEND.map((item) => (
        <span key={item.label} className="inline-flex items-center gap-1">
          <span
            className={`inline-flex items-center justify-center w-4 h-4 ${item.round ? 'rounded-full' : 'rounded'} border font-bold text-[10px] ${
              light ? 'border-amber-300 bg-amber-50' : 'border-amber-300/60 bg-white/10'
            } ${(light && item.cls ? LIGHT_SYMBOL_CLS[item.cls] : undefined) ?? item.cls ?? ''}`}
          >
            {item.symbol}
          </span>
          {item.label}
        </span>
      ))}
      <span className="inline-flex items-center gap-1">
        <LoaiConChip member={{ loai_con: 'thua_tu' }} tone={light ? 'light' : 'onDark'} />
        Nhãn viền đứt — Con thừa tự, Con nuôi, Con riêng của vợ; Vợ kế, Vợ lẽ
      </span>
    </div>
  );
}
