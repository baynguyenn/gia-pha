import React, { useId, useMemo, useState } from 'react';
import type { LoaiCon, Member } from '../types/genealogy';
import { coBoDe, LOAI_CON_INFO, LOAI_CON_LIST } from '../utils/loaiCon';
import { matchesQuery } from '../utils/search';

const optionText = (m: Member) => `[Đời ${m.doi}] ${m.ho_ten}${m.nam_sinh ? ` (${m.nam_sinh})` : ''}`;

/**
 * Hai ô "Loại con" và "Bố đẻ" (con nuôi, con thừa tự, con riêng của vợ).
 * Dùng ở form đề xuất (thêm con, sửa thông tin) và form sửa trực tiếp.
 * Đổi sang loại không có bố đẻ (con đẻ, con riêng) thì bố đẻ tự bỏ trống.
 */
export function LoaiConFields({
  loaiCon,
  idBoDe,
  onChange,
  members,
  selfId,
  fatherId,
  changed = false,
  inputCls = 'w-full px-3 py-2 border border-stone-300 rounded-lg bg-white text-base sm:text-sm',
}: {
  loaiCon: LoaiCon;
  idBoDe: string;
  onChange: (next: { loai_con: LoaiCon; id_bo_de: string }) => void;
  members: Member[];
  /** Mã chính người con (không tự chọn mình làm bố đẻ). */
  selfId: string;
  /** Bố ghi trên cây (bố nuôi / cha dượng): không chọn làm bố đẻ. */
  fatherId: string;
  /** Tô màu "đã sửa" (form đề xuất sửa thông tin). */
  changed?: boolean;
  inputCls?: string;
}) {
  const ids = useId();
  const [filter, setFilter] = useState('');
  const candidates = useMemo(
    () =>
      members
        .filter((m) => m.vai_tro !== 'vo_dau' && m.id !== selfId && m.id !== fatherId)
        .sort((a, b) => a.doi - b.doi || a.ho_ten.localeCompare(b.ho_ten, 'vi')),
    [members, selfId, fatherId],
  );
  const options = useMemo(
    () => candidates.filter((m) => matchesQuery(filter, m.ho_ten, m.ten_khac, m.id, m.nam_sinh)).slice(0, 400),
    [candidates, filter],
  );
  const current = idBoDe ? members.find((m) => m.id === idBoDe) : undefined;
  const border = changed ? 'border-amber-500 bg-amber-50/40' : '';
  return (
    <div className="space-y-2 rounded-lg border border-stone-200 bg-stone-50/60 p-2.5">
      <div>
        <label className="block font-semibold text-stone-700 mb-1" htmlFor={`${ids}-loai`}>
          Quan hệ với bố mẹ ghi trên cây
          {changed && (
            <span className="ml-1.5 text-[11px] text-amber-800 bg-amber-100 px-1.5 py-0.5 rounded font-bold">
              Đã sửa
            </span>
          )}
        </label>
        <select
          id={`${ids}-loai`}
          value={loaiCon}
          onChange={(e) => {
            const l = e.target.value as LoaiCon;
            onChange({ loai_con: l, id_bo_de: coBoDe(l) ? idBoDe : '' });
          }}
          className={`${inputCls} font-semibold ${border}`}
        >
          {LOAI_CON_LIST.map((l) => (
            <option key={l} value={l}>
              {LOAI_CON_INFO[l].label}
            </option>
          ))}
        </select>
        {loaiCon && <p className="mt-1 text-xs text-stone-600">{LOAI_CON_INFO[loaiCon].moTa}</p>}
      </div>
      {coBoDe(loaiCon) && (
        <div>
          <label className="block font-semibold text-stone-700 mb-1" htmlFor={`${ids}-bode`}>
            Bố (mẹ) đẻ, nếu có trong gia phả
          </label>
          <input
            type="search"
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
            placeholder="Gõ tên để lọc (không cần dấu)…"
            aria-label="Lọc danh sách bố đẻ"
            autoComplete="off"
            className={`${inputCls} mb-1.5`}
          />
          <select
            id={`${ids}-bode`}
            value={idBoDe}
            onChange={(e) => onChange({ loai_con: loaiCon, id_bo_de: e.target.value })}
            className={`${inputCls} ${border}`}
          >
            <option value="">— Không có trong gia phả / chưa rõ —</option>
            {current && !options.some((m) => m.id === current.id) && (
              <option value={current.id}>{optionText(current)}</option>
            )}
            {idBoDe && !current && <option value={idBoDe}>{idBoDe} (không còn trên cây)</option>}
            {options.map((m) => (
              <option key={m.id} value={m.id}>
                {optionText(m)}
              </option>
            ))}
          </select>
          <p className="mt-1 text-xs text-stone-600">
            Ghi bố đẻ để biết máu mủ khi xét cưới hỏi; người con vẫn hiện dưới bố nuôi trên cây.
          </p>
        </div>
      )}
    </div>
  );
}
