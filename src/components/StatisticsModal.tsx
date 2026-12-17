import { useId, useMemo, useState } from 'react';
import { useDialog } from '../hooks/useDialog';
import { X, BarChart3, Award, Copy, Check } from 'lucide-react';
import type { Member } from '../types/genealogy';
import { isMartyr } from '../utils/dataRules.mjs';
import { buildBangVang, bangVangToText, countBangVang, isEmptyValue } from '../utils/bangVang';

interface Props {
  open: boolean;
  onClose: () => void;
  members: Member[];
  /** Nếu có, bấm tên trong Bảng vàng sẽ mở hồ sơ người đó. */
  onOpenMember?: (m: Member) => void;
}

function martyrYears(m: Member): string {
  const birth = m.nam_sinh || '—';
  const death = m.ngay_mat || '';
  // ngay_mat may be a full date (27/9/1950) or a year; take the year part.
  const deathYear = death ? death.split('/').pop() : '';
  if (deathYear) return `${birth} – ${deathYear}`;
  return `${birth} – chưa rõ năm hi sinh`;
}

export function StatisticsModal({ open, onClose, members, onOpenMember }: Props) {
  const [tab, setTab] = useState<'thong_ke' | 'bang_vang'>('thong_ke');
  const [copied, setCopied] = useState(false);
  const titleId = useId();
  const dialogProps = useDialog(open, { onClose, closeOnEsc: true, labelledBy: titleId });
  const stats = useMemo(() => {
    const byGeneration = new Map<number, { xuat_dinh: number; vo_dau: number; con_gai: number }>();
    let total = 0;
    let alive = 0;
    let deceased = 0;
    const martyrs: Member[] = [];
    for (const m of members) {
      total++;
      if (m.trang_thai === 'con_song') alive++;
      else deceased++;
      if (isMartyr(m)) martyrs.push(m);
      if (!byGeneration.has(m.doi)) {
        byGeneration.set(m.doi, { xuat_dinh: 0, vo_dau: 0, con_gai: 0 });
      }
      const g = byGeneration.get(m.doi)!;
      if (m.vai_tro === 'xuat_dinh') g.xuat_dinh++;
      else if (m.vai_tro === 'vo_dau') g.vo_dau++;
      else g.con_gai++;
    }
    martyrs.sort((a, b) => a.doi - b.doi || (a.nam_sinh || '').localeCompare(b.nam_sinh || ''));
    return {
      total,
      alive,
      deceased,
      martyrs,
      byGeneration: [...byGeneration.entries()].sort((a, b) => a[0] - b[0]),
    };
  }, [members]);

  const bangVang = useMemo(() => buildBangVang(members), [members]);
  const bangVangCount = countBangVang(bangVang);

  const copyBangVang = async () => {
    const text = bangVangToText(bangVang);
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      const ta = document.createElement('textarea');
      ta.value = text;
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      ta.remove();
    }
    setCopied(true);
    window.setTimeout(() => setCopied(false), 2500);
  };

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-3"
      onClick={onClose}
    >
      <div
        {...dialogProps}
        className="bg-white rounded-2xl shadow-2xl w-full max-w-2xl max-h-[88vh] overflow-y-auto outline-none"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between px-5 py-3 border-b border-stone-200 sticky top-0 bg-white rounded-t-2xl">
          <h2 id={titleId} className="flex items-center gap-2 font-bold text-lg text-red-900">
            <BarChart3 className="w-5 h-5" /> Thống kê gia phả
          </h2>
          <button
            type="button"
            className="p-1.5 rounded-lg hover:bg-stone-100 text-stone-600 cursor-pointer"
            onClick={onClose}
            aria-label="Đóng"
          >
            <X className="w-5 h-5" />
          </button>
        </div>
        <div className="p-5">
          <div role="tablist" className="mb-4 flex flex-wrap gap-2">
            {([
              ['thong_ke', 'Thống kê', BarChart3],
              ['bang_vang', 'Bảng vàng khuyến học', Award],
            ] as const).map(([k, label, Icon]) => (
              <button
                key={k}
                type="button"
                role="tab"
                aria-selected={tab === k}
                onClick={() => setTab(k)}
                className={`flex min-h-11 items-center gap-1.5 rounded-lg px-3 text-base font-semibold cursor-pointer ${
                  tab === k ? 'bg-red-900 text-amber-50' : 'bg-stone-100 text-stone-800 hover:bg-stone-200'
                }`}
              >
                <Icon className="w-5 h-5" /> {label}
              </button>
            ))}
          </div>
          {tab === 'bang_vang' && (
            <div role="tabpanel">
              {bangVangCount === 0 ? (
                <p className="rounded-xl border border-stone-200 bg-stone-50 p-4 text-base text-stone-700">
                  Chưa có ai được ghi học hàm, học vị hay giải thưởng. Hãy bổ sung ở hồ sơ từng người.
                </p>
              ) : (
                <>
                  <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                    <span className="text-base text-stone-700">{bangVangCount} người được vinh danh</span>
                    <button
                      type="button"
                      onClick={copyBangVang}
                      className="flex min-h-11 items-center gap-1.5 rounded-lg border border-red-900 px-4 text-base font-semibold text-red-900 hover:bg-red-50 cursor-pointer"
                    >
                      {copied ? <Check className="w-5 h-5" /> : <Copy className="w-5 h-5" />}
                      {copied ? 'Đã chép' : 'Chép danh sách'}
                    </button>
                  </div>
                  <div className="space-y-4">
                    {bangVang.map((g) => (
                      <section key={g.key} className="rounded-xl border border-amber-300 bg-amber-50/60 p-3">
                        <h3 className="mb-2 text-lg font-bold text-red-900">
                          {g.title} ({g.entries.length})
                        </h3>
                        <ul className="space-y-2.5">
                          {g.entries.map((e) => {
                            const work = [e.member.nghe_nghiep, e.member.noi_cong_tac]
                              .filter((x) => !isEmptyValue(x))
                              .map((x) => x.trim())
                              .join(', ');
                            return (
                              <li key={e.member.id} className="text-base">
                                {onOpenMember ? (
                                  <button
                                    type="button"
                                    onClick={() => onOpenMember(e.member)}
                                    className="min-h-11 text-left font-bold text-red-900 underline underline-offset-2 cursor-pointer"
                                  >
                                    {e.member.ho_ten}
                                  </button>
                                ) : (
                                  <span className="font-bold text-stone-900">{e.member.ho_ten}</span>
                                )}
                                <span className="ml-2 text-stone-600">Đời {e.member.doi}</span>
                                <div className="text-stone-900">{e.items.join('; ')}</div>
                                {work && <div className="text-stone-600">{work}</div>}
                              </li>
                            );
                          })}
                        </ul>
                      </section>
                    ))}
                  </div>
                </>
              )}
            </div>
          )}
          <div className={tab === 'thong_ke' ? '' : 'hidden'}>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div className="rounded-xl border border-stone-200 bg-stone-50 p-3 text-center">
              <div className="text-2xl font-extrabold text-stone-900">{stats.total}</div>
              <div className="text-xs font-medium text-stone-600">Tổng người</div>
            </div>
            <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-center">
              <div className="text-2xl font-extrabold text-emerald-800">{stats.alive}</div>
              <div className="text-xs font-medium text-emerald-700">Còn sống</div>
            </div>
            <div className="rounded-xl border border-stone-300 bg-stone-100 p-3 text-center">
              <div className="text-2xl font-extrabold text-stone-800">{stats.deceased}</div>
              <div className="text-xs font-medium text-stone-600">Đã mất</div>
            </div>
            <div className="rounded-xl border border-red-200 bg-red-50 p-3 text-center">
              <div className="text-2xl font-extrabold text-red-800">{stats.martyrs.length}</div>
              <div className="text-xs font-medium text-red-700">Liệt sỹ</div>
            </div>
          </div>

          {stats.martyrs.length > 0 && (
            <div className="mt-4 rounded-xl border border-red-200 bg-red-50/60 p-3">
              <div className="font-bold text-sm text-red-900 mb-1.5">
                Liệt sỹ ({stats.martyrs.length})
              </div>
              <ul className="space-y-1 text-sm">
                {stats.martyrs.map((m) => (
                  <li key={m.id} className="flex flex-wrap items-baseline gap-x-2">
                    <span className="font-semibold text-stone-900">{m.ho_ten}</span>
                    <span className="text-stone-600">Đời {m.doi}</span>
                    <span className="text-stone-600">{martyrYears(m)}</span>
                  </li>
                ))}
              </ul>
              <p className="mt-1.5 text-[11px] text-stone-500">
                Năm hi sinh còn thiếu sẽ được bổ sung sau khi gia đình xác nhận.
              </p>
            </div>
          )}

          <table className="mt-4 w-full text-sm border border-stone-200 rounded-xl overflow-hidden">
            <thead>
              <tr className="bg-red-900 text-amber-50">
                <th className="px-2 py-2 text-left font-semibold">Đời</th>
                <th className="px-2 py-2 text-right font-semibold">Tổng</th>
                <th className="px-2 py-2 text-right font-semibold">Suất đinh (Đỏ)</th>
                <th className="px-2 py-2 text-right font-semibold">Vợ / Con dâu (Đen)</th>
                <th className="px-2 py-2 text-right font-semibold">Con gái (Xanh)</th>
              </tr>
            </thead>
            <tbody>
              {stats.byGeneration.map(([doi, g]) => (
                <tr key={doi} className="border-t border-stone-200 odd:bg-white even:bg-stone-50">
                  <td className="px-2 py-1.5">
                    <strong>Đời {doi}</strong>
                  </td>
                  <td className="px-2 py-1.5 text-right">{g.xuat_dinh + g.vo_dau + g.con_gai}</td>
                  <td className="px-2 py-1.5 text-right">
                    <span className="inline-block w-2.5 h-2.5 rounded-sm bg-red-700 mr-1.5 align-middle" />
                    {g.xuat_dinh}
                  </td>
                  <td className="px-2 py-1.5 text-right">
                    <span className="inline-block w-2.5 h-2.5 rounded-sm bg-stone-800 mr-1.5 align-middle" />
                    {g.vo_dau}
                  </td>
                  <td className="px-2 py-1.5 text-right">
                    <span className="inline-block w-2.5 h-2.5 rounded-sm bg-sky-700 mr-1.5 align-middle" />
                    {g.con_gai}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="mt-3 text-xs text-stone-500">
            Thống kê tính trên toàn bộ gia phả hiện có (kể cả người đã mất).
          </p>
          </div>
        </div>
      </div>
    </div>
  );
}
