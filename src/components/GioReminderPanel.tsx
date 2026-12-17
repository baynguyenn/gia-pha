import { useMemo, useState } from 'react';
import { Bell, CalendarPlus, Download, Trash2 } from 'lucide-react';
import type { Member } from '../types/genealogy';
import {
  canRemindGio,
  describeGioMocs,
  downloadGioIcs,
  GIO_ALARM_HOUR,
  GIO_REMIND_MOCS,
  gioLunarText,
  gioMocLabel,
  type GioRemindMoc,
  googleCalendarGioUrl,
  nextGioSolarDate,
} from '../utils/gioReminder';

interface Props {
  members: Member[];
  selectedIds: string[];
  remindMocs: GioRemindMoc[];
  editorName?: string;
  onRemindMocsChange: (mocs: GioRemindMoc[]) => void;
  onClearSelected: () => void;
  showToast?: (message: string, tone?: 'success' | 'error' | 'info') => void;
}

/**
 * Nhắc giỗ cá nhân: danh sách giỗ đã chọn trên máy này + 2 nút nối lịch
 * (Google Calendar từng giỗ / tải file .ics 5 năm). Chưa chọn ai thì
 * khung "Giỗ sắp tới" ở đầu trang hiện tất cả.
 */
export function GioReminderPanel({
  members,
  selectedIds,
  remindMocs,
  editorName,
  onRemindMocsChange,
  onClearSelected,
  showToast,
}: Props) {
  const [msg, setMsg] = useState('');
  const selected = useMemo(
    () =>
      members
        .filter((m) => selectedIds.includes(m.id) && canRemindGio(m))
        .sort((a, b) => {
          const da = nextGioSolarDate(a)?.getTime() ?? Infinity;
          const db = nextGioSolarDate(b)?.getTime() ?? Infinity;
          return da - db;
        }),
    [members, selectedIds],
  );

  return (
    <section className="rounded-xl border border-amber-300 bg-amber-50/70 p-4">
      <h3 className="flex items-center gap-1.5 font-bold text-amber-950 text-sm">
        <Bell className="w-4 h-4" /> Nhắc giỗ của riêng bạn
        {editorName?.trim() ? ` (${editorName.trim()})` : ''}
      </h3>
      <p className="mt-1 text-xs text-stone-700 leading-relaxed">
        Tích chọn người muốn nhắc giỗ trong danh sách lịch giỗ phía dưới hoặc trong thẻ chi tiết
        của người đã mất. Lựa chọn lưu trên máy này. Chưa chọn ai thì khung "Giỗ sắp tới" ở đầu
        trang hiện tất cả; đã chọn thì chỉ hiện các giỗ bạn chọn.
      </p>

      <div className="mt-3 flex flex-wrap items-center gap-2 text-xs">
        <span className="font-bold text-stone-800">Nhắc khi còn:</span>
        {GIO_REMIND_MOCS.map((moc) => {
          const on = remindMocs.includes(moc);
          const onlyOne = on && remindMocs.length === 1;
          return (
            <button
              key={moc}
              type="button"
              aria-pressed={on}
              disabled={onlyOne}
              title={onlyOne ? 'Cần giữ ít nhất một mốc nhắc' : undefined}
              onClick={() =>
                onRemindMocsChange(on ? remindMocs.filter((x) => x !== moc) : [...remindMocs, moc])
              }
              className={`px-2.5 py-1.5 rounded-lg border font-bold ${
                onlyOne ? 'cursor-not-allowed' : 'cursor-pointer'
              } ${
                on
                  ? 'bg-red-800 text-white border-red-800'
                  : 'bg-white text-stone-800 border-stone-300 hover:bg-stone-50'
              }`}
            >
              {on ? '✓ ' : ''}
              {gioMocLabel(moc)}
            </button>
          );
        })}
        <span className="text-stone-600">
          Đã chọn <strong>{selected.length}</strong> giỗ
        </span>
        {selectedIds.length > 0 && (
          <button
            type="button"
            onClick={() => {
              onClearSelected();
              setMsg('Đã xóa lựa chọn — khung "Giỗ sắp tới" ở đầu trang lại hiện tất cả.');
            }}
            className="px-2.5 py-1.5 rounded-lg border border-stone-300 bg-white font-semibold inline-flex items-center gap-1 cursor-pointer"
          >
            <Trash2 className="w-3.5 h-3.5" /> Xóa lựa chọn / Hiện tất cả
          </button>
        )}
      </div>

      {selected.length > 0 && (
        <>
          <ul className="mt-3 space-y-1.5">
            {selected.map((m) => {
              const solar = nextGioSolarDate(m);
              const url = googleCalendarGioUrl(m, remindMocs);
              return (
                <li
                  key={m.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-stone-200 bg-white px-3 py-2 text-xs"
                >
                  <span className="min-w-0">
                    <strong className="text-stone-900">{m.ho_ten}</strong>{' '}
                    <span className="text-stone-600">
                      Giỗ {gioLunarText(m)} ÂL
                      {solar &&
                        ` — lần tới ${solar.getDate()}/${solar.getMonth() + 1}/${solar.getFullYear()} DL`}
                    </span>
                  </span>
                  {url && (
                    <a
                      href={url}
                      target="_blank"
                      rel="noreferrer"
                      className="px-2.5 py-1.5 rounded-lg bg-sky-700 hover:bg-sky-800 text-white font-bold inline-flex items-center gap-1 shrink-0"
                      title="Mở Google Calendar với sự kiện giỗ điền sẵn (lần giỗ tới)"
                    >
                      <CalendarPlus className="w-3.5 h-3.5" /> Thêm vào Google Calendar
                    </a>
                  )}
                </li>
              );
            })}
          </ul>
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => {
                const fileName = downloadGioIcs(selected, remindMocs);
                const text = `Đã tải ${fileName}: ${selected.length} giỗ × 5 năm tới, nhắc ${describeGioMocs(remindMocs)}. Mở file để thêm vào lịch máy.`;
                setMsg(text);
                showToast?.(text, 'success');
              }}
              className="px-3.5 py-2 rounded-xl bg-red-800 hover:bg-red-900 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" /> Tải file lịch máy (.ics) — 5 năm tới
            </button>
            <span className="text-[11px] text-stone-600 max-w-md">
              Đường dẫn Google Calendar mở sẵn sự kiện cho lần giỗ tới; Google không cho đặt sẵn
              thông báo qua đường dẫn nên khi bấm Lưu hãy tự thêm thông báo{' '}
              {describeGioMocs(remindMocs)} (đã ghi trong mô tả sự kiện). File .ics đã cài sẵn
              chuông lúc {GIO_ALARM_HOUR} giờ sáng ở mỗi mốc ({describeGioMocs(remindMocs)}).
            </span>
          </div>
        </>
      )}
      {msg && <p className="mt-2 text-xs font-semibold text-stone-800">{msg}</p>}
    </section>
  );
}
