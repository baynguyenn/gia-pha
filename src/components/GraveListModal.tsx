import { useId, useMemo, useState } from 'react';
import { Copy, MapPin, Search, X } from 'lucide-react';
import { useDialog } from '../hooks/useDialog';
import type { Member } from '../types/genealogy';
import {
  groupGravesByPlace,
  gravesToText,
  isDeceased,
  mapUrl,
  missingGraves,
  type MemberGrave,
} from '../utils/moPhan';

interface Props {
  open: boolean;
  members: Member[];
  graves: Map<string, MemberGrave>;
  available: boolean;
  loading: boolean;
  onOpenMember: (member: Member) => void;
  onClose: () => void;
}

/**
 * Danh sách mộ phần để đi tảo mộ (Thanh minh, cuối năm): gom theo nơi an
 * táng, có nút mở bản đồ và nút chép danh sách gửi Zalo. Tab "Chưa có thông
 * tin" giúp trưởng chi biết còn cụ nào cần hỏi thêm.
 */
export function GraveListModal({ open, members, graves, available, loading, onOpenMember, onClose }: Props) {
  const [tab, setTab] = useState<'co' | 'chua'>('co');
  const [query, setQuery] = useState('');
  const [copied, setCopied] = useState(false);
  const titleId = useId();
  const dialogProps = useDialog(open, { onClose, closeOnEsc: true, labelledBy: titleId });

  const deceasedCount = useMemo(() => members.filter(isDeceased).length, [members]);
  const knownCount = useMemo(() => members.filter((m) => graves.has(m.id)).length, [members, graves]);
  const groups = useMemo(() => groupGravesByPlace(members, graves, query), [members, graves, query]);
  const missing = useMemo(() => missingGraves(members, graves, query), [members, graves, query]);
  if (!open) return null;

  const copyList = async () => {
    try {
      await navigator.clipboard.writeText(gravesToText(groups));
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      window.prompt('Máy không cho chép tự động. Chép đoạn dưới đây:', gravesToText(groups));
    }
  };

  return (
    <div className="fixed inset-0 z-[60] bg-black/50 flex items-end sm:items-center justify-center" onClick={onClose}>
      <div
        {...dialogProps}
        className="bg-white w-full sm:max-w-2xl max-h-[92dvh] rounded-t-2xl sm:rounded-2xl shadow-xl flex flex-col outline-none"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="sticky top-0 z-10 bg-white flex items-center justify-between px-4 py-3 border-b border-stone-200">
          <h2 id={titleId} className="flex items-center gap-2 font-extrabold text-lg text-red-900">
            <MapPin className="w-5 h-5 text-red-800" />
            Mộ phần: {knownCount} / {deceasedCount} người đã mất
          </h2>
          <button
            type="button"
            aria-label="Đóng"
            onClick={onClose}
            className="w-12 h-12 shrink-0 flex items-center justify-center rounded-xl bg-stone-100 hover:bg-stone-200 cursor-pointer"
          >
            <X className="w-7 h-7" />
          </button>
        </div>

        {!available ? (
          <p className="px-4 py-8 text-base text-stone-700">
            {loading
              ? 'Đang tải…'
              : 'Máy chủ chưa có phần Mộ phần. Admin cần chạy lại supabase/schema.sql trên Supabase.'}
          </p>
        ) : (
          <>
            <div className="px-4 pt-3 space-y-2">
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setTab('co')}
                  className={`flex-1 min-h-11 px-3 py-2 rounded-xl text-base font-bold border cursor-pointer ${tab === 'co' ? 'bg-emerald-700 text-white border-emerald-700' : 'bg-white text-emerald-900 border-emerald-300'}`}
                >
                  Đã có thông tin ({knownCount})
                </button>
                <button
                  type="button"
                  onClick={() => setTab('chua')}
                  className={`flex-1 min-h-11 px-3 py-2 rounded-xl text-base font-bold border cursor-pointer ${tab === 'chua' ? 'bg-stone-700 text-white border-stone-700' : 'bg-white text-stone-800 border-stone-300'}`}
                >
                  Chưa có thông tin ({deceasedCount - knownCount})
                </button>
              </div>
              <div className="flex gap-2">
                <div className="relative flex-1">
                  <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-stone-400" />
                  <input
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    placeholder={tab === 'co' ? 'Tìm tên, nơi…' : 'Tìm tên…'}
                    aria-label="Tìm"
                    className="w-full pl-9 pr-3 py-2 rounded-xl border border-stone-300 bg-white text-base"
                  />
                </div>
                {tab === 'co' && groups.length > 0 && (
                  <button
                    type="button"
                    onClick={() => void copyList()}
                    className="min-h-11 px-3 py-2 rounded-xl border border-amber-400 bg-amber-50 hover:bg-amber-100 text-amber-950 text-base font-bold inline-flex items-center gap-1.5 cursor-pointer shrink-0"
                  >
                    <Copy className="w-4 h-4" /> {copied ? 'Đã chép!' : 'Chép danh sách'}
                  </button>
                )}
              </div>
            </div>

            <div className="flex-1 overflow-y-auto px-4 py-3 space-y-4">
              {tab === 'co' &&
                groups.map((gr) => (
                  <section key={gr.place}>
                    <h3 className="font-bold text-stone-900 text-base">
                      {gr.place} <span className="font-semibold text-stone-500">• {gr.rows.length} mộ</span>
                    </h3>
                    <ul className="mt-1.5 space-y-1.5">
                      {gr.rows.map(({ member, grave }) => {
                        const map = mapUrl(grave.vi_tri);
                        return (
                          <li
                            key={member.id}
                            className="rounded-xl border border-stone-200 px-3 py-2 flex flex-wrap items-center gap-2"
                          >
                            <button
                              type="button"
                              onClick={() => onOpenMember(member)}
                              className="min-w-0 flex-1 text-left cursor-pointer"
                            >
                              <span className="block font-bold text-stone-900 text-base">
                                {member.ho_ten} <span className="font-semibold text-stone-500">• Đời {member.doi}</span>
                              </span>
                              {grave.ghi_chu && <span className="block text-sm text-stone-600">{grave.ghi_chu}</span>}
                              {grave.anh.length > 0 && (
                                <span className="block text-sm text-stone-600">Có {grave.anh.length} ảnh mộ (mở hồ sơ để xem)</span>
                              )}
                            </button>
                            {map && (
                              <a
                                href={map}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="min-h-11 px-3 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-base font-bold inline-flex items-center gap-1.5 shrink-0"
                              >
                                <MapPin className="w-4 h-4" /> Bản đồ
                              </a>
                            )}
                          </li>
                        );
                      })}
                    </ul>
                  </section>
                ))}
              {tab === 'co' && groups.length === 0 && (
                <p className="text-center py-8 text-base text-stone-500">
                  {query
                    ? 'Không tìm thấy.'
                    : 'Chưa có mộ nào được ghi. Admin hoặc trưởng chi mở hồ sơ một cụ, mục "Mộ phần", để thêm.'}
                </p>
              )}

              {tab === 'chua' && (
                <ul className="space-y-1.5">
                  {missing.map((m) => (
                    <li key={m.id}>
                      <button
                        type="button"
                        onClick={() => onOpenMember(m)}
                        className="w-full text-left rounded-xl border border-stone-200 hover:bg-amber-50 px-3 py-2 cursor-pointer"
                      >
                        <span className="block font-bold text-stone-900 text-base">
                          {m.ho_ten} <span className="font-semibold text-stone-500">• Đời {m.doi}</span>
                        </span>
                      </button>
                    </li>
                  ))}
                  {missing.length === 0 && (
                    <li className="text-center py-8 text-base text-stone-500">
                      {query ? 'Không tìm thấy.' : 'Mọi người đã mất đều đã có thông tin mộ phần.'}
                    </li>
                  )}
                </ul>
              )}
            </div>
          </>
        )}
      </div>
    </div>
  );
}
