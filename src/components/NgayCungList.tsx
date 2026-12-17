import { useMemo, useState } from 'react';
import { BookOpen } from 'lucide-react';
import type { Member } from '../types/genealogy';
import { daysLeftLabel } from '../utils/lunar';
import { ngayAmNgan, ngayCungSapToi, type NgayCung } from '../utils/ngayCung';
import { findFounder, hoDongHo } from '../utils/vanKhan';
import type { VanKhanRequest } from './VanKhanModal';

const WEEKDAYS = ['Chủ nhật', 'Thứ Hai', 'Thứ Ba', 'Thứ Tư', 'Thứ Năm', 'Thứ Sáu', 'Thứ Bảy'];

interface Props {
  members: Member[];
  tenHo: string;
  onOpenVanKhan?: (request: VanKhanRequest) => void;
}

const KIND_STYLE: Record<NgayCung['kind'], string> = {
  'hang-thang': 'bg-stone-100 text-stone-800',
  'le-tiet': 'bg-amber-100 text-amber-900',
  tet: 'bg-red-800 text-amber-100',
  'dong-ho': 'bg-emerald-700 text-white',
};

/**
 * Các ngày cúng trong một năm tới: Rằm, mùng Một, lễ tiết, ngày Tết, Thanh
 * minh, giỗ Tổ họ (nếu Cụ Tổ có ngày giỗ). Mỗi dòng có nút mở văn khấn.
 */
export function NgayCungList({ members, tenHo, onOpenVanKhan }: Props) {
  const [showMonthly, setShowMonthly] = useState(true);
  const founder = useMemo(() => findFounder(members), [members]);
  const ho = hoDongHo(tenHo, founder?.ho_ten ?? '');
  const list = useMemo(
    () =>
      ngayCungSapToi(new Date(), {
        gioTo: founder?.ngay_gio_am ? { id: founder.id, ngay_gio_am: founder.ngay_gio_am, tenHo: ho } : null,
      }),
    [founder, ho],
  );
  const visible = showMonthly ? list : list.filter((x) => x.kind !== 'hang-thang');

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        <p className="text-stone-700 max-w-xl">
          Các ngày cúng theo âm lịch trong một năm tới, đã đổi sang dương lịch. Bấm{' '}
          <strong>Văn khấn</strong> để mở bài khấn điền sẵn ngày.
        </p>
        <label className="inline-flex items-center gap-1.5 font-semibold text-stone-800 cursor-pointer">
          <input
            type="checkbox"
            checked={showMonthly}
            onChange={(e) => setShowMonthly(e.target.checked)}
            className="w-4 h-4 accent-red-800"
          />
          Hiện cả Rằm, mùng Một hằng tháng
        </label>
      </div>
      <ul className="bg-white rounded-xl border border-amber-900/15 divide-y divide-stone-100 overflow-hidden">
        {visible.map((x) => (
          <li key={x.key} className="px-3 sm:px-4 py-2.5 flex items-center gap-3">
            <div
              className={`w-16 h-12 rounded-lg flex flex-col items-center justify-center shrink-0 text-center ${KIND_STYLE[x.kind]}`}
            >
              <span className="text-xs font-bold leading-none">{ngayAmNgan(x.lunar)}</span>
              <span className="text-[9px] opacity-80 mt-1">Âm lịch</span>
            </div>
            <div className="min-w-0 flex-1">
              <div className="font-bold text-sm text-stone-900">{x.name}</div>
              <div className="text-xs text-stone-600">
                {WEEKDAYS[x.solarDate.getDay()]}, {x.solarDate.getDate()}/{x.solarDate.getMonth() + 1}/
                {x.solarDate.getFullYear()} ·{' '}
                <span className={x.daysLeft <= 3 ? 'font-bold text-red-800' : ''}>{daysLeftLabel(x.daysLeft)}</span>
              </div>
              {x.kind !== 'hang-thang' && <div className="text-[11px] text-stone-500">{x.note}</div>}
            </div>
            {x.vanKhan && onOpenVanKhan && (
              <button
                type="button"
                onClick={() =>
                  onOpenVanKhan({ templateId: x.vanKhan, date: x.solarDate, dip: x.dip, memberId: x.memberId })
                }
                className="px-2.5 py-1.5 rounded-lg border border-red-800/30 bg-red-50 hover:bg-red-100 text-red-900 text-xs font-bold inline-flex items-center gap-1 shrink-0 cursor-pointer"
              >
                <BookOpen className="w-3.5 h-3.5" /> Văn khấn
              </button>
            )}
          </li>
        ))}
      </ul>
      {!founder?.ngay_gio_am && (
        <p className="text-[11px] text-stone-500">
          Ghi ngày giỗ âm lịch của Cụ Tổ trong gia phả thì lịch này có thêm ngày giỗ Tổ dòng họ.
        </p>
      )}
    </div>
  );
}
