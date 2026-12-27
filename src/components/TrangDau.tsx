import React, { useId, useMemo, useState } from 'react';
import { BookOpen, Calendar, ClipboardList, FolderTree, MapPin, Megaphone, Search, SlidersHorizontal, Users, X } from 'lucide-react';
import type { Member } from '../types/genealogy';
import { daysLeftLabel, type UpcomingAnniversary } from '../utils/lunar';
import { searchPeople } from '../utils/search';
import { ngayAmText, ngayDuongText } from '../utils/trangDau';

interface Tile {
  key: string;
  icon: React.ElementType;
  label: string;
  hint: string;
  badge?: number;
  onClick: () => void;
}

interface TrangDauProps {
  members: Member[];
  today: Date;
  tenHo: string;
  upcomingGio: UpcomingAnniversary<Member>[];
  tinHoBadge: number;
  /** Có Tin họ, Mộ phần (cần máy chủ). */
  online: boolean;
  /** Số câu trong Phiếu soát đang cần góp ý; 0 thì không hiện dải mời. */
  cauCanGopY: number;
  phieuSoatBadge: number;
  onPhieuSoat: () => void;
  autoOpen: boolean;
  onAutoOpenChange: (v: boolean) => void;
  onOpenTree: () => void;
  onSelectMember: (m: Member) => void;
  onLichGio: () => void;
  onTinHo: () => void;
  onVanKhan: () => void;
  onMoPhan: () => void;
  onXungHo: () => void;
  onMoreTools: () => void;
}

/**
 * Trang đầu đơn giản cho các cụ: chữ to, ô to, ít nút. Nằm đè lên cây (cây
 * vẫn giữ nguyên chỗ đang xem); bấm "Xem cây gia phả" hay chọn một người thì
 * tắt trang này.
 */
export function TrangDau(props: TrangDauProps) {
  const { members, today, tenHo, upcomingGio, tinHoBadge, online } = props;
  const [q, setQ] = useState('');
  const searchId = useId();
  const results = useMemo(
    () => searchPeople(members, q, (m) => [m.nam_sinh, m.ngay_gio_am], 8),
    [members, q],
  );

  const tiles: Tile[] = [
    { key: 'cay', icon: FolderTree, label: 'Xem cây gia phả', hint: 'Cả họ theo từng đời', onClick: props.onOpenTree },
    { key: 'gio', icon: Calendar, label: 'Lịch giỗ', hint: 'Ngày giỗ, ngày Rằm, mùng Một', onClick: props.onLichGio },
    ...(online
      ? [{ key: 'tin', icon: Megaphone, label: 'Tin họ', hint: 'Hiếu, hỷ, thêm cháu, đỗ đạt', badge: tinHoBadge, onClick: props.onTinHo }]
      : []),
    { key: 'khan', icon: BookOpen, label: 'Văn khấn', hint: 'Bài khấn điền sẵn ngày, tên', onClick: props.onVanKhan },
    ...(online
      ? [{ key: 'mo', icon: MapPin, label: 'Mộ phần', hint: 'Nơi an táng, đường đi tảo mộ', onClick: props.onMoPhan }]
      : []),
    { key: 'xung', icon: Users, label: 'Xưng hô', hint: 'Hai người gọi nhau là gì', onClick: props.onXungHo },
  ];

  return (
    <section
      aria-label="Trang đầu"
      className="absolute inset-0 z-20 overflow-y-auto bg-[#fdf8ef]"
      data-testid="trang-dau"
    >
      <div className="max-w-3xl mx-auto px-4 py-5 sm:py-7 space-y-5">
        <div className="text-center space-y-1">
          {tenHo && <div className="text-base font-bold uppercase tracking-wide text-amber-800">Gia phả họ {tenHo}</div>}
          <div className="text-xl sm:text-2xl font-extrabold text-red-900">Hôm nay {ngayDuongText(today)}</div>
          <div className="text-lg text-amber-900">Âm lịch: {ngayAmText(today)}</div>
        </div>

        {/* Tìm người: ô to, kết quả to. */}
        <div className="relative">
          <label htmlFor={searchId} className="block text-lg font-bold text-stone-800 mb-1.5">
            Tìm người
          </label>
          <div className="relative">
            <Search className="w-6 h-6 absolute left-3 top-1/2 -translate-y-1/2 text-stone-400 pointer-events-none" aria-hidden />
            <input
              id={searchId}
              type="search"
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Gõ tên, không cần dấu…"
              autoComplete="off"
              className="w-full min-h-14 pl-12 pr-12 rounded-2xl [&::-webkit-search-cancel-button]:appearance-none border-2 border-amber-300 bg-white text-xl text-stone-900 placeholder:text-stone-400 focus:outline-none focus:ring-4 focus:ring-amber-300"
            />
            {q && (
              <button
                type="button"
                aria-label="Xóa chữ đã gõ"
                onClick={() => setQ('')}
                className="absolute right-1.5 top-1/2 -translate-y-1/2 w-11 h-11 flex items-center justify-center rounded-xl text-stone-500 hover:bg-stone-100 cursor-pointer"
              >
                <X className="w-6 h-6" />
              </button>
            )}
          </div>
          {q.trim() && (
            <ul className="mt-2 bg-white rounded-2xl border border-stone-200 divide-y divide-stone-100 overflow-hidden" aria-label="Kết quả tìm">
              {results.length === 0 ? (
                <li className="p-4 text-lg text-stone-600">Không thấy ai tên "{q.trim()}".</li>
              ) : (
                results.map((m) => (
                  <li key={m.id}>
                    <button
                      type="button"
                      onClick={() => props.onSelectMember(m)}
                      className="w-full text-left px-4 py-3 min-h-14 hover:bg-amber-50 cursor-pointer"
                    >
                      <span className="block text-lg font-bold text-stone-900">{m.ho_ten}</span>
                      <span className="block text-base text-stone-600">
                        Đời {m.doi}
                        {m.nam_sinh ? ` · sinh ${m.nam_sinh}` : ''}
                        {m.trang_thai === 'da_mat' ? ' · đã mất' : ''}
                      </span>
                    </button>
                  </li>
                ))
              )}
            </ul>
          )}
        </div>

        {upcomingGio.length > 0 && (
          <div className="bg-amber-100 border border-amber-300 rounded-2xl p-3 sm:p-4">
            <div className="text-lg font-bold text-amber-950 mb-2">Giỗ sắp tới</div>
            <ul className="space-y-2">
              {upcomingGio.slice(0, 3).map((g) => (
                <li key={g.member.id}>
                  <button
                    type="button"
                    onClick={() => props.onSelectMember(g.member)}
                    className="w-full text-left flex items-center gap-3 bg-white/80 hover:bg-white rounded-xl px-3 py-2.5 min-h-14 cursor-pointer"
                  >
                    <span
                      className={`shrink-0 px-2.5 py-1 rounded-lg text-base font-extrabold ${
                        g.daysLeft <= 1 ? 'bg-red-800 text-amber-50' : 'bg-amber-900 text-amber-50'
                      }`}
                    >
                      {daysLeftLabel(g.daysLeft)}
                    </span>
                    <span className="min-w-0">
                      <span className="block text-lg font-bold text-stone-900 cat-ngang">{g.member.ho_ten}</span>
                      <span className="block text-base text-stone-700">
                        Giỗ {g.lunarText} âm lịch · {g.solarDate.getDate()}/{g.solarDate.getMonth() + 1}
                      </span>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          </div>
        )}

        {props.cauCanGopY > 0 && (
          <button
            type="button"
            onClick={props.onPhieuSoat}
            className="w-full min-h-16 rounded-2xl border-2 border-amber-300 bg-white hover:bg-amber-50 px-4 py-3 flex items-center gap-3 text-left cursor-pointer"
          >
            <ClipboardList className="w-9 h-9 shrink-0 text-red-900" aria-hidden />
            <span className="min-w-0 flex-1">
              <span className="block text-lg font-extrabold text-red-900">Phiếu soát: mời góp ý</span>
              <span className="block text-base text-stone-700">
                {props.cauCanGopY} chỗ trong phả cần người trong họ xác nhận
              </span>
            </span>
            {props.phieuSoatBadge > 0 && (
              <span className="shrink-0 min-w-7 h-7 px-1.5 rounded-full bg-red-600 text-white text-base font-bold flex items-center justify-center">
                {props.phieuSoatBadge > 99 ? '99+' : props.phieuSoatBadge}
              </span>
            )}
          </button>
        )}

        <nav aria-label="Việc hay dùng" className="grid grid-cols-2 sm:grid-cols-3 gap-3">
          {tiles.map((t) => {
            const Icon = t.icon;
            return (
              <button
                key={t.key}
                type="button"
                onClick={t.onClick}
                className={`relative min-h-28 rounded-2xl border-2 p-3 flex flex-col items-center justify-center gap-1.5 text-center cursor-pointer shadow-sm ${
                  t.key === 'cay'
                    ? 'bg-red-800 border-red-800 text-white hover:bg-red-900'
                    : 'bg-white border-amber-300 text-red-900 hover:bg-amber-50'
                }`}
              >
                <Icon className="w-9 h-9" aria-hidden />
                <span className="text-lg font-extrabold leading-tight">{t.label}</span>
                <span className={`text-sm leading-snug ${t.key === 'cay' ? 'text-amber-100' : 'text-stone-600'}`}>{t.hint}</span>
                {t.badge ? (
                  <span className="absolute top-2 right-2 min-w-7 h-7 px-1.5 rounded-full bg-red-600 text-white text-base font-bold flex items-center justify-center">
                    {t.badge > 99 ? '99+' : t.badge}
                  </span>
                ) : null}
              </button>
            );
          })}
        </nav>

        <button
          type="button"
          onClick={props.onMoreTools}
          className="w-full min-h-14 rounded-2xl border-2 border-stone-300 bg-white hover:bg-stone-50 text-lg font-bold text-stone-800 inline-flex items-center justify-center gap-2 cursor-pointer"
        >
          <SlidersHorizontal className="w-6 h-6" aria-hidden />
          Thêm công cụ
        </button>
        <p className="text-base text-stone-600 text-center -mt-2">
          Trước khi cưới, sự kiện và album, quỹ họ, in gia phả, thống kê…
        </p>

        <label className="flex items-center gap-3 justify-center text-base text-stone-700 cursor-pointer">
          <input
            type="checkbox"
            checked={props.autoOpen}
            onChange={(e) => props.onAutoOpenChange(e.target.checked)}
            className="w-6 h-6 accent-red-800"
          />
          Mở trang này mỗi lần vào gia phả (trên máy này)
        </label>
      </div>
    </section>
  );
}
