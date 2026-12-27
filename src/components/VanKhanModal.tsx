import { useEffect, useId, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { BookOpen, ChevronDown, Copy, Minus, Pencil, Plus, Printer, RotateCcw, Search, X } from 'lucide-react';
import type { Member } from '../types/genealogy';
import { useDialog } from '../hooks/useDialog';
import { nextGioSolarDate } from '../utils/gioReminder';
import { searchPeople } from '../utils/search';
import {
  dipMacDinh,
  fieldsOf,
  fillVanKhan,
  findFounder,
  getVanKhan,
  goiYMauGio,
  hoDongHo,
  huyFromTenKhac,
  loadVanKhanPrefs,
  saveVanKhanPrefs,
  titleCaseVi,
  VAN_KHAN_FIELD_INFO,
  VAN_KHAN_FONT_SIZES,
  VAN_KHAN_GROUPS,
  VAN_KHAN_TEMPLATES,
  xungHoGoiY,
  xungHoTheoQuanHe,
  type VanKhanField,
  type VanKhanId,
  type VanKhanValues,
} from '../utils/vanKhan';

/** Mở khung văn khấn: bài nào, cho ai, ngày nào (tất cả tùy chọn). */
export interface VanKhanRequest {
  templateId?: VanKhanId;
  memberId?: string;
  date?: Date;
  dip?: string;
}

interface Props {
  open: boolean;
  request: VanKhanRequest | null;
  members: Member[];
  /** Cài đặt "Tên họ" (vd "NGUYỄN VĂN"); trống thì lấy họ Cụ Tổ. */
  tenHo: string;
  /** Hồ sơ của người đang đăng nhập (để gợi ý xưng hô Hiển khảo…). */
  myMemberId?: string;
  onClose: () => void;
}

const dateKey = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const fromKey = (key: string): Date | null => {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(key);
  return m ? new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])) : null;
};
const today0 = () => {
  const n = new Date();
  return new Date(n.getFullYear(), n.getMonth(), n.getDate());
};

/**
 * Văn khấn tự điền: chọn bài, chọn người đã mất (nếu là bài giỗ), ngày khấn
 * → tự ra ngày âm, năm can chi, tên cụ. Cho sửa chữ, phóng to, chép, in.
 * Người khấn, nơi ở, cỡ chữ lưu trên máy này.
 */
export function VanKhanModal({ open, request, members, tenHo, myMemberId = '', onClose }: Props) {
  const [prefs, setPrefs] = useState(() => loadVanKhanPrefs());
  const [templateId, setTemplateId] = useState<VanKhanId>('ram-mung-mot');
  const [memberId, setMemberId] = useState('');
  const [dateStr, setDateStr] = useState(() => dateKey(today0()));
  const [values, setValues] = useState<VanKhanValues>({});
  const [override, setOverride] = useState<string | null>(null);
  const [pickQuery, setPickQuery] = useState('');
  const [msg, setMsg] = useState('');
  // Trên điện thoại, khối "Thông tin điền vào bài" mở sẵn khi chưa có tên người khấn (lần đầu dùng).
  const [infoOpen, setInfoOpen] = useState(() => !loadVanKhanPrefs().tin_chu);
  const titleId = useId();
  const infoId = useId();
  // Esc đóng hộp, trừ lúc đang sửa chữ bài khấn (tránh mất chữ).
  const dialogProps = useDialog(open, { onClose, closeOnEsc: override === null, labelledBy: titleId });

  const byId = useMemo(() => new Map(members.map((m) => [m.id, m])), [members]);
  const founder = useMemo(() => findFounder(members), [members]);
  const ho = useMemo(() => hoDongHo(tenHo, founder?.ho_ten ?? ''), [tenHo, founder]);

  const memberValues = (m: Member | null): VanKhanValues =>
    m
      ? {
          ten: titleCaseVi(m.ho_ten),
          huy: huyFromTenKhac(m.ten_khac),
          xung_ho: xungHoTheoQuanHe(members, myMemberId, m.id),
        }
      : { ten: '', huy: '', xung_ho: '' };

  // Mở khung (hoặc đổi yêu cầu): điền sẵn theo người, ngày, bài được chọn.
  useEffect(() => {
    if (!open) return;
    const p = loadVanKhanPrefs();
    setPrefs(p);
    setInfoOpen(!p.tin_chu);
    let member = request?.memberId ? byId.get(request.memberId) ?? null : null;
    let tpl: VanKhanId = request?.templateId ?? 'ram-mung-mot';
    if (!member && tpl === 'gio-to-ho') member = founder;
    const gioDate = member ? nextGioSolarDate(member) : null;
    let date = request?.date ?? gioDate ?? today0();
    if (!request?.templateId && member) tpl = goiYMauGio(member, date);
    if (tpl === 'tien-thuong' && !request?.date && gioDate) {
      date = new Date(gioDate.getFullYear(), gioDate.getMonth(), gioDate.getDate() - 1);
    }
    const dip = request?.dip ?? (tpl === 'tao-mo' ? 'Thanh minh' : dipMacDinh(date));
    setTemplateId(tpl);
    setMemberId(member?.id ?? '');
    setDateStr(dateKey(date));
    setValues({
      ...memberValues(member),
      ho,
      dip,
      noi_mo: '',
      tin_chu: p.tin_chu,
      dia_chi: p.dia_chi,
      noi_le: p.noi_le || 'nhà thờ họ',
    });
    setOverride(null);
    setPickQuery('');
    setMsg('');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, request]);

  // Bỏ lớp in nếu khung đóng giữa chừng.
  useEffect(() => {
    if (!open) document.body.classList.remove('in-van-khan');
  }, [open]);

  const template = getVanKhan(templateId);
  const date = fromKey(dateStr) ?? today0();
  const member = memberId ? byId.get(memberId) ?? null : null;
  const fields = fieldsOf(template);
  const generated = useMemo(
    () => fillVanKhan(template, values, date, { niemPhat: prefs.niemPhat }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [template, values, dateStr, prefs.niemPhat],
  );
  const text = override ?? generated;

  const pickResults = useMemo(
    () =>
      searchPeople(
        members.filter((m) => m.trang_thai === 'da_mat'),
        pickQuery,
        (m) => [m.ngay_gio_am, m.nam_sinh],
        8,
      ),
    [members, pickQuery],
  );

  if (!open) return null;

  const updatePrefs = (patch: Partial<typeof prefs>) => {
    const next = { ...prefs, ...patch };
    setPrefs(next);
    saveVanKhanPrefs(next);
  };
  const setField = (field: VanKhanField, value: string) => {
    setValues((v) => ({ ...v, [field]: value }));
    if (field === 'tin_chu' || field === 'dia_chi' || field === 'noi_le') updatePrefs({ [field]: value });
  };
  const changeDate = (key: string) => {
    const next = fromKey(key);
    if (!next) return;
    // Dịp đang là dịp tự điền theo ngày cũ thì đổi theo ngày mới.
    setValues((v) => (v.dip === dipMacDinh(date) ? { ...v, dip: dipMacDinh(next) } : v));
    setDateStr(key);
  };
  const changeTemplate = (id: VanKhanId) => {
    setTemplateId(id);
    if (id === 'tao-mo' && !values.dip) setValues((v) => ({ ...v, dip: 'Thanh minh' }));
    if (id === 'gio-to-ho' && !member && founder) chooseMember(founder, id);
  };
  const chooseMember = (m: Member | null, tpl: VanKhanId = templateId) => {
    setMemberId(m?.id ?? '');
    setValues((v) => ({ ...v, ...memberValues(m) }));
    setPickQuery('');
    const gio = m ? nextGioSolarDate(m) : null;
    if (gio && (tpl.startsWith('gio-') || tpl === 'tien-thuong')) {
      const d = tpl === 'tien-thuong' ? new Date(gio.getFullYear(), gio.getMonth(), gio.getDate() - 1) : gio;
      setDateStr(dateKey(d));
    }
  };

  const copyText = async () => {
    try {
      await navigator.clipboard.writeText(text);
      setMsg('Đã chép bài khấn. Có thể dán vào tin nhắn hoặc ghi chú.');
    } catch {
      setMsg('Máy chưa cho chép tự động: bấm "Sửa chữ", chọn hết rồi chép tay.');
    }
  };
  const printText = () => {
    const done = () => document.body.classList.remove('in-van-khan');
    window.addEventListener('afterprint', done, { once: true });
    document.body.classList.add('in-van-khan');
    window.print();
  };

  const sizeIndex = VAN_KHAN_FONT_SIZES.indexOf(prefs.fontSize as (typeof VAN_KHAN_FONT_SIZES)[number]);
  const stepSize = (delta: number) => {
    const i = Math.min(VAN_KHAN_FONT_SIZES.length - 1, Math.max(0, (sizeIndex < 0 ? 2 : sizeIndex) + delta));
    updatePrefs({ fontSize: VAN_KHAN_FONT_SIZES[i] });
  };
  const printTitle = `${template.title}${template.forMember && values.ten ? ` — ${values.ten}` : ''}`;

  return (
    <div
      className="fixed inset-0 z-[60] flex items-center justify-center bg-black/45 p-2 sm:p-6 backdrop-blur-[1px]"
    >
      <div
        {...dialogProps}
        className="bg-[#fdfaf3] w-full max-w-5xl max-h-[94vh] rounded-2xl shadow-2xl border border-amber-900/20 overflow-hidden flex flex-col outline-none"
      >
        <div className="px-5 py-3.5 bg-gradient-to-r from-red-900 via-red-800 to-amber-900 text-white flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <BookOpen className="w-6 h-6 text-amber-300 shrink-0" />
            <div className="min-w-0">
              <h2 id={titleId} className="text-lg font-bold">Văn khấn</h2>
              <p className="text-xs text-amber-100/90 cat-ngang">
                Tự điền ngày âm lịch, tên cụ, người khấn — sửa được trước khi đọc hoặc in
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng văn khấn"
            className="p-1.5 rounded-full bg-white/15 hover:bg-white/25 cursor-pointer shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto md:overflow-hidden md:flex">
          {/* Cột trái: chọn bài + điền */}
          <div className="md:w-[22rem] md:shrink-0 md:overflow-y-auto border-b md:border-b-0 md:border-r border-stone-200 bg-white p-4 space-y-3 text-sm">
            <div>
              <label className="block font-semibold text-stone-800 mb-1" htmlFor="vk-bai">
                Bài khấn
              </label>
              <select
                id="vk-bai"
                value={templateId}
                onChange={(e) => changeTemplate(e.target.value as VanKhanId)}
                className="w-full px-3 py-2 border border-stone-300 rounded-lg bg-white text-base sm:text-sm"
              >
                {VAN_KHAN_GROUPS.map((g) => (
                  <optgroup key={g} label={g}>
                    {VAN_KHAN_TEMPLATES.filter((t) => t.group === g).map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.title}
                      </option>
                    ))}
                  </optgroup>
                ))}
              </select>
              <p className="mt-1 text-xs text-stone-600">{template.when}</p>
            </div>

            <div>
              <label className="block font-semibold text-stone-800 mb-1" htmlFor="vk-ngay">
                Ngày khấn (dương lịch)
              </label>
              <input
                id="vk-ngay"
                type="date"
                value={dateStr}
                onChange={(e) => changeDate(e.target.value)}
                className="w-full px-3 py-2 border border-stone-300 rounded-lg text-base sm:text-sm"
              />
            </div>

            {template.forMember && (
              <div className="rounded-xl border border-amber-200 bg-amber-50/60 p-3 space-y-2">
                <div className="font-semibold text-stone-800">Người đã mất</div>
                {member ? (
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span>
                      <strong className="text-stone-900">{member.ho_ten}</strong>
                      <span className="text-stone-600"> · Đời {member.doi}</span>
                      {member.ngay_gio_am && <span className="text-stone-600"> · giỗ {member.ngay_gio_am}</span>}
                    </span>
                    <button
                      type="button"
                      onClick={() => chooseMember(null)}
                      className="px-2 py-1 rounded-lg border border-stone-300 bg-white font-semibold cursor-pointer shrink-0"
                    >
                      Bỏ chọn
                    </button>
                  </div>
                ) : (
                  <p className="text-xs text-stone-600">Chọn trong gia phả để tự điền tên, hoặc gõ tay ở dưới.</p>
                )}
                <div className="relative">
                  <Search className="w-4 h-4 text-stone-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={pickQuery}
                    onChange={(e) => setPickQuery(e.target.value)}
                    placeholder="Tìm người đã mất trong gia phả…"
                    aria-label="Tìm người đã mất trong gia phả"
                    className="w-full pl-8 pr-2 py-1.5 border border-stone-300 rounded-lg text-base sm:text-sm bg-white"
                  />
                </div>
                {pickQuery.trim() && (
                  <ul className="max-h-44 overflow-y-auto rounded-lg border border-stone-200 bg-white divide-y divide-stone-100">
                    {pickResults.length === 0 && <li className="px-3 py-2 text-xs text-stone-500">Không thấy ai.</li>}
                    {pickResults.map((m) => (
                      <li key={m.id}>
                        <button
                          type="button"
                          onClick={() => chooseMember(m)}
                          className="w-full text-left px-3 py-1.5 text-xs hover:bg-amber-50 cursor-pointer"
                        >
                          <strong>{m.ho_ten}</strong>
                          <span className="text-stone-500">
                            {' '}
                            · Đời {m.doi}
                            {m.ngay_gio_am ? ` · giỗ ${m.ngay_gio_am}` : ''}
                          </span>
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            )}

            {/* Điện thoại: thu gọn được cho bài khấn lên sớm; từ 640px trở lên luôn hiện đủ. */}
            <button
              type="button"
              onClick={() => setInfoOpen((v) => !v)}
              aria-expanded={infoOpen}
              aria-controls={infoId}
              className="sm:hidden w-full flex items-center justify-between gap-2 px-3 py-2 rounded-lg border border-stone-300 bg-stone-50 font-semibold text-stone-800 cursor-pointer"
            >
              Thông tin điền vào bài
              <ChevronDown className={`w-4 h-4 transition-transform ${infoOpen ? 'rotate-180' : ''}`} />
            </button>
            <div id={infoId} className={`space-y-3 ${infoOpen ? '' : 'hidden sm:block'}`}>
            {fields.map((f) => (
              <div key={f}>
                <label className="block font-semibold text-stone-800 mb-1" htmlFor={`vk-${f}`}>
                  {VAN_KHAN_FIELD_INFO[f].label}
                </label>
                <input
                  id={`vk-${f}`}
                  type="text"
                  value={values[f] ?? ''}
                  onChange={(e) => setField(f, e.target.value)}
                  placeholder={VAN_KHAN_FIELD_INFO[f].placeholder}
                  className="w-full px-3 py-2 border border-stone-300 rounded-lg text-base sm:text-sm"
                />
                {f === 'xung_ho' && (
                  <div className="mt-1.5 flex flex-wrap gap-1">
                    {xungHoGoiY(member?.gioi_tinh ?? '').map((x) => (
                      <button
                        key={x.value}
                        type="button"
                        onClick={() => setField('xung_ho', x.value)}
                        className={`px-2 py-0.5 rounded-full border text-[11px] cursor-pointer ${
                          values.xung_ho === x.value
                            ? 'bg-red-800 text-white border-red-800'
                            : 'bg-white text-stone-700 border-stone-300 hover:bg-stone-50'
                        }`}
                      >
                        {x.label}
                      </button>
                    ))}
                  </div>
                )}
                {(f === 'tin_chu' || f === 'dia_chi') && (
                  <p className="mt-0.5 text-[11px] text-stone-500">Lưu trên máy này cho lần sau.</p>
                )}
              </div>
            ))}

            <label className="flex items-center gap-2 text-xs text-stone-700 cursor-pointer">
              <input
                type="checkbox"
                checked={prefs.niemPhat}
                onChange={(e) => updatePrefs({ niemPhat: e.target.checked })}
                className="w-4 h-4 accent-red-800"
              />
              Có câu niệm Phật (Nam mô A Di Đà Phật…)
            </label>
            </div>
          </div>

          {/* Cột phải: bài khấn */}
          <div className="flex-1 md:overflow-y-auto p-4 sm:p-6 flex flex-col gap-3 min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-semibold text-stone-700">Cỡ chữ</span>
              <button
                type="button"
                onClick={() => stepSize(-1)}
                aria-label="Chữ nhỏ hơn"
                className="p-1.5 rounded-lg border border-stone-300 bg-white cursor-pointer"
              >
                <Minus className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => stepSize(1)}
                aria-label="Chữ to hơn"
                className="p-1.5 rounded-lg border border-stone-300 bg-white cursor-pointer"
              >
                <Plus className="w-4 h-4" />
              </button>
              <span className="flex-1" />
              {override === null ? (
                <button
                  type="button"
                  onClick={() => setOverride(generated)}
                  className="px-3 py-1.5 rounded-lg border border-stone-300 bg-white text-xs font-bold inline-flex items-center gap-1 cursor-pointer"
                >
                  <Pencil className="w-3.5 h-3.5" /> Sửa chữ
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => setOverride(null)}
                  className="px-3 py-1.5 rounded-lg border border-stone-300 bg-white text-xs font-bold inline-flex items-center gap-1 cursor-pointer"
                  title="Bỏ chỗ đã sửa, quay về bài tự điền"
                >
                  <RotateCcw className="w-3.5 h-3.5" /> Về bản tự điền
                </button>
              )}
              <button
                type="button"
                onClick={copyText}
                className="px-3 py-1.5 rounded-lg bg-sky-700 hover:bg-sky-800 text-white text-xs font-bold inline-flex items-center gap-1 cursor-pointer"
              >
                <Copy className="w-3.5 h-3.5" /> Chép
              </button>
              <button
                type="button"
                onClick={printText}
                className="px-3 py-1.5 rounded-lg bg-red-800 hover:bg-red-900 text-white text-xs font-bold inline-flex items-center gap-1 cursor-pointer"
              >
                <Printer className="w-3.5 h-3.5" /> In
              </button>
            </div>
            {msg && <p className="text-xs font-semibold text-stone-800">{msg}</p>}
            {override !== null && (
              <p className="text-xs text-amber-800">
                Đang sửa chữ: đổi ô bên trái sẽ không cập nhật vào bài này cho tới khi bấm "Về bản tự điền".
              </p>
            )}

            <div className="rounded-2xl border border-amber-900/15 bg-white shadow-inner px-4 sm:px-8 py-5">
              <h3 className="text-center font-bold text-red-900 mb-3" style={{ fontSize: prefs.fontSize + 2 }}>
                {printTitle}
              </h3>
              {override === null ? (
                <div
                  className="whitespace-pre-wrap text-stone-900"
                  style={{ fontSize: prefs.fontSize, lineHeight: 1.6, fontFamily: "'Times New Roman', Times, serif" }}
                  data-testid="van-khan-text"
                >
                  {text}
                </div>
              ) : (
                <textarea
                  value={override}
                  onChange={(e) => setOverride(e.target.value)}
                  aria-label="Sửa chữ bài khấn"
                  rows={18}
                  className="w-full border border-stone-300 rounded-lg p-3 text-stone-900"
                  style={{ fontSize: prefs.fontSize, lineHeight: 1.6, fontFamily: "'Times New Roman', Times, serif" }}
                />
              )}
            </div>
            <p className="text-[11px] text-stone-600 leading-relaxed">
              Bài khấn mẫu do ứng dụng soạn theo lối cổ truyền, viết gọn cho dễ đọc. Mỗi nhà, mỗi làng có lệ
              riêng: nên nhờ trưởng họ hoặc người lớn tuổi xem lại và sửa cho hợp. Chỗ "……" là chỗ chưa điền,
              in ra có thể viết tay.
            </p>
          </div>
        </div>
      </div>

      {createPortal(
        <div className="van-khan-print">
          <h1>{printTitle}</h1>
          <div className="van-khan-print-text">{text}</div>
        </div>,
        document.body,
      )}
    </div>
  );
}
