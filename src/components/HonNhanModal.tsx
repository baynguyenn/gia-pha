import React, { useDeferredValue, useEffect, useId, useMemo, useRef, useState } from 'react';
import {
  CircleHelp,
  Eraser,
  Heart,
  Info,
  ShieldAlert,
  TriangleAlert,
  X,
} from 'lucide-react';
import { useDialog } from '../hooks/useDialog';
import type { Member } from '../types/genealogy';
import { calculateVietnameseKinship } from '../utils/genealogyRules';
import { matchesQuery } from '../utils/search';
import {
  chuanLeHo,
  doNguoiNgoai,
  kiemTraHaiNguoi,
  moTaLeHo,
  nhacGhiConNgoai,
  noiDuong,
  LE_HO_CA_HO,
  LE_HO_CHOICES,
  LUU_Y_CHI_TINH_THEO_PHA,
  NGUOI_NGOAI_TRONG,
  type KetQuaHonNhan,
  type MucHonNhan,
  type NguoiNgoai,
} from '../utils/honNhan';
import { todayInVietnam } from '../utils/lunar';

type Tab = 'tren_cay' | 'ngoai_cay' | 'ghi_ngoai';

interface HonNhanModalProps {
  open: boolean;
  members: Member[];
  /** Người đang xem trên cây hoặc người của tài khoản: điền sẵn ô thứ nhất. */
  initialMember?: Member | null;
  leHoDoi: number;
  /** Admin: đặt lệ họ. */
  onSaveLeHo?: (doi: number) => Promise<void>;
  onOpenMember: (m: Member) => void;
  onClose: () => void;
}

const MUC_STYLE: Record<MucHonNhan, { box: string; icon: React.ElementType; iconCls: string }> = {
  cam: { box: 'bg-red-50 border-red-300 text-red-950', icon: ShieldAlert, iconCls: 'text-red-700' },
  le_ho: { box: 'bg-orange-50 border-orange-300 text-orange-950', icon: TriangleAlert, iconCls: 'text-orange-600' },
  xa: { box: 'bg-sky-50 border-sky-300 text-sky-950', icon: Info, iconCls: 'text-sky-700' },
  khong_thay: { box: 'bg-stone-50 border-stone-300 text-stone-800', icon: CircleHelp, iconCls: 'text-stone-500' },
};

const nhanLeHo = (n: number) =>
  n === 0 ? 'Chưa đặt (chỉ xét luật: 3 đời)' : n === LE_HO_CA_HO ? 'Cả họ: cùng tổ là không lấy' : `Trong ${n} đời`;

const tomTatLeHo = (n: number) =>
  n === 0 ? 'Lệ họ chưa đặt' : n === LE_HO_CA_HO ? 'Lệ họ: cả họ không lấy nhau' : `Lệ họ: không lấy nhau trong ${n} đời`;

const optionText = (m: Member) => `[Đời ${m.doi}] ${m.ho_ten}${m.nam_sinh ? ` (${m.nam_sinh})` : ''}`;

/** Ô chọn người: gõ để lọc (không cần dấu), rồi chọn trong danh sách. */
function ChonNguoi({
  label,
  members,
  value,
  onChange,
}: {
  label: string;
  members: Member[];
  value: string;
  onChange: (id: string) => void;
}) {
  const [filter, setFilter] = useState('');
  const inputId = useId();
  const options = useMemo(
    () => members.filter((m) => matchesQuery(filter, m.ho_ten, m.ten_khac, m.id, m.nam_sinh)).slice(0, 400),
    [filter, members],
  );
  // Lọc làm người đang chọn biến khỏi danh sách: chọn luôn người đầu để
  // kết quả khớp với tên đang hiện.
  useEffect(() => {
    if (filter && options.length > 0 && !options.some((m) => m.id === value)) onChange(options[0].id);
  }, [filter, options, value, onChange]);
  const inList = options.some((m) => m.id === value);
  const current = members.find((m) => m.id === value);
  return (
    <div className="bg-white p-3 rounded-xl border border-stone-200 space-y-2">
      <label htmlFor={inputId} className="block text-sm font-bold text-red-900">
        {label}
      </label>
      <input
        id={inputId}
        type="search"
        value={filter}
        onChange={(e) => setFilter(e.target.value)}
        placeholder="Gõ tên hoặc năm sinh để lọc…"
        autoComplete="off"
        className="w-full min-h-11 px-3 text-base border border-stone-300 rounded-lg"
      />
      <select
        aria-label={label}
        value={inList ? value : ''}
        onChange={(e) => onChange(e.target.value)}
        className="w-full min-h-11 px-2 text-base border border-stone-300 rounded-lg bg-stone-50 font-semibold"
      >
        <option value="">{options.length === 0 ? 'Không ai khớp ô lọc' : '— Chọn người —'}</option>
        {/* Người đang chọn nằm ngoài 400 dòng đầu vẫn hiện được. */}
        {current && !inList && !filter && <option value={current.id}>{optionText(current)}</option>}
        {options.map((m) => (
          <option key={m.id} value={m.id}>
            {optionText(m)}
          </option>
        ))}
      </select>
    </div>
  );
}

function KetQuaBox({ kq, children }: { kq: KetQuaHonNhan; children?: React.ReactNode }) {
  const st = MUC_STYLE[kq.muc];
  const Icon = st.icon;
  return (
    <div className={`rounded-xl border-2 p-3 space-y-2 ${st.box}`} role="status">
      <div className="flex items-start gap-2">
        <Icon className={`w-6 h-6 shrink-0 ${st.iconCls}`} aria-hidden />
        <div className="text-lg font-extrabold leading-snug">{kq.tieuDe}</div>
      </div>
      {kq.lyDo.length > 0 && (
        <ul className="space-y-1.5 text-[15px] leading-relaxed list-disc pl-5">
          {kq.lyDo.map((l) => (
            <li key={l}>{l}</li>
          ))}
        </ul>
      )}
      {children}
    </div>
  );
}

function LuuY() {
  return (
    <p className="text-sm leading-relaxed text-amber-950 bg-amber-50 border border-amber-200 rounded-lg p-2.5">
      <strong>Lưu ý:</strong> {LUU_Y_CHI_TINH_THEO_PHA}
    </p>
  );
}

const NHAN_O: { key: keyof NguoiNgoai; label: string; placeholder: string }[] = [
  { key: 'hoTen', label: 'Họ tên người ấy (nếu biết)', placeholder: 'VD: Trần Thị Hoa' },
  { key: 'namSinh', label: 'Năm sinh người ấy', placeholder: 'VD: 1998' },
  { key: 'bo', label: 'Họ tên bố', placeholder: 'VD: Trần Văn Nam' },
  { key: 'me', label: 'Họ tên mẹ', placeholder: 'VD: Nguyễn Thị Lan' },
  { key: 'ongNoi', label: 'Ông nội', placeholder: 'Họ tên ông nội' },
  { key: 'baNoi', label: 'Bà nội', placeholder: 'Họ tên bà nội' },
  { key: 'ongNgoai', label: 'Ông ngoại', placeholder: 'Họ tên ông ngoại' },
  { key: 'baNgoai', label: 'Bà ngoại', placeholder: 'Họ tên bà ngoại' },
  { key: 'que', label: 'Quê hoặc nơi ở', placeholder: 'VD: Đông Sơn' },
];

export const HonNhanModal: React.FC<HonNhanModalProps> = ({
  open,
  members,
  initialMember,
  leHoDoi,
  onSaveLeHo,
  onOpenMember,
  onClose,
}) => {
  const titleId = useId();
  const dialogProps = useDialog(open, { onClose, closeOnEsc: true, labelledBy: titleId });
  const [tab, setTab] = useState<Tab>('tren_cay');
  const [idA, setIdA] = useState('');
  const [idB, setIdB] = useState('');
  const [idSelf, setIdSelf] = useState('');
  const [ngoai, setNgoai] = useState<NguoiNgoai>(NGUOI_NGOAI_TRONG);
  const [savingLeHo, setSavingLeHo] = useState(false);
  const scrollRef = useRef<HTMLDivElement>(null);
  const leHo = chuanLeHo(leHoDoi);

  // Mở hộp: điền sẵn người thứ nhất. Đóng hộp: xóa thông tin người ngoài
  // cây (không giữ lại ở đâu cả).
  useEffect(() => {
    if (open) {
      const first = initialMember?.id ?? '';
      setIdA(first);
      setIdSelf(first);
      setIdB('');
    } else {
      setNgoai(NGUOI_NGOAI_TRONG);
      setTab('tren_cay');
    }
  }, [open, initialMember]);

  // Đổi thẻ thì cuộn về đầu (khỏi giữ chỗ cuộn của thẻ trước).
  useEffect(() => {
    scrollRef.current?.scrollTo({ top: 0 });
  }, [tab]);

  const sorted = useMemo(
    () => [...members].sort((a, b) => a.doi - b.doi || a.ho_ten.localeCompare(b.ho_ten, 'vi')),
    [members],
  );
  const byId = useMemo(() => new Map(members.map((m) => [m.id, m])), [members]);
  const memberA = byId.get(idA) ?? null;
  const memberB = byId.get(idB) ?? null;
  const self = byId.get(idSelf) ?? null;

  const ketQua = useMemo(
    () => (open && memberA && memberB ? kiemTraHaiNguoi(memberA, memberB, members, leHo) : null),
    [open, memberA, memberB, members, leHo],
  );
  const xungHo = useMemo(
    () => (open && memberA && memberB && memberA.id !== memberB.id ? calculateVietnameseKinship(memberA, memberB, members) : null),
    [open, memberA, memberB, members],
  );

  const ngoaiHoan = useDeferredValue(ngoai);
  const ketQuaDo = useMemo(
    () => (open && tab === 'ngoai_cay' && self ? doNguoiNgoai(self, ngoaiHoan, members, leHo) : null),
    [open, tab, self, ngoaiHoan, members, leHo],
  );

  const nhac = useMemo(
    () => (open ? nhacGhiConNgoai(members, todayInVietnam().getFullYear()) : []),
    [open, members],
  );

  if (!open) return null;

  const tabs: { key: Tab; label: string }[] = [
    { key: 'tren_cay', label: 'Hai người trên cây' },
    { key: 'ngoai_cay', label: 'Người ngoài cây' },
    { key: 'ghi_ngoai', label: `Ghi bên ngoại${nhac.length ? ` (${nhac.length})` : ''}` },
  ];

  const leHoChoices: number[] = (LE_HO_CHOICES as readonly number[]).includes(leHo)
    ? [...LE_HO_CHOICES]
    : [...LE_HO_CHOICES, leHo].sort((a, b) => a - b);

  const saveLeHo = async (v: number) => {
    if (!onSaveLeHo || v === leHo) return;
    setSavingLeHo(true);
    try {
      await onSaveLeHo(v);
    } catch {
      // Kho dữ liệu đã báo lỗi.
    } finally {
      setSavingLeHo(false);
    }
  };

  const daGo = Object.entries(ngoai).some(([k, v]) => k !== 'namSinh' && k !== 'que' && String(v).trim());

  return (
    <div className="fixed inset-0 z-[60] bg-black/50 flex items-end sm:items-center justify-center" onClick={onClose}>
      <div
        {...dialogProps}
        className="bg-[#fdfaf3] w-full sm:max-w-2xl max-h-[92dvh] rounded-t-2xl sm:rounded-2xl shadow-xl flex flex-col outline-none"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="sticky top-0 z-10 bg-white border-b border-stone-200 rounded-t-2xl">
          <div className="flex items-center justify-between gap-2 px-4 py-3">
            <h2 id={titleId} className="flex items-center gap-2 font-extrabold text-lg text-red-900">
              <Heart className="w-6 h-6 text-red-800" aria-hidden />
              Kiểm tra trước khi cưới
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
          <div className="px-4 pb-3 flex gap-2" role="tablist" aria-label="Cách kiểm tra">
            {tabs.map((t) => (
              <button
                key={t.key}
                type="button"
                role="tab"
                aria-selected={tab === t.key}
                onClick={() => setTab(t.key)}
                className={`flex-1 min-h-11 px-1.5 rounded-xl text-sm sm:text-base font-bold cursor-pointer border leading-tight ${
                  tab === t.key ? 'bg-red-800 text-white border-red-800' : 'bg-white text-red-900 border-red-200 hover:bg-red-50'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>
        </div>

        <div ref={scrollRef} className="p-4 overflow-y-auto space-y-4">
          {/* Luật và lệ họ: gọn một dòng, bấm mới mở; Admin đổi lệ họ ở trong. */}
          <details className="rounded-xl border border-red-200 bg-white text-[15px] group">
            <summary className="cursor-pointer min-h-11 px-3 py-2 flex flex-wrap items-center gap-x-2 font-semibold text-red-900">
              <span>Luật cấm trong ba đời</span>
              <span aria-hidden>·</span>
              <span>{tomTatLeHo(leHo)}</span>
              <span className="text-sm font-normal text-stone-500">
                ({onSaveLeHo ? 'bấm để xem, đặt lệ họ' : 'bấm để xem'})
              </span>
            </summary>
            <div className="px-3 pb-3 space-y-2">
              <div className="text-stone-800">
                <strong className="text-red-900">Pháp luật</strong> cấm kết hôn giữa người cùng dòng máu trực hệ, người có
                họ trong phạm vi ba đời, cha chồng với con dâu, mẹ vợ với con rể, cha dượng hay mẹ kế với con riêng.
              </div>
              <div className="text-stone-800">
                <strong className="text-red-900">{leHo ? 'Lệ họ:' : 'Lệ họ chưa đặt.'}</strong>{' '}
                {leHo
                  ? moTaLeHo(leHo).replace(/^Lệ họ: /, '')
                  : 'Nhiều họ giữ lệ không lấy nhau trong 5 đời hay 9 đời. Admin đặt ở đây cho cả họ.'}
              </div>
              {onSaveLeHo && (
                <label className="flex flex-wrap items-center gap-2 text-sm">
                  <span className="font-semibold text-stone-700">Admin đặt lệ họ:</span>
                  <select
                    value={leHo}
                    disabled={savingLeHo}
                    onChange={(e) => void saveLeHo(Number(e.target.value))}
                    className="min-h-11 px-2 text-base border border-stone-300 rounded-lg bg-stone-50 font-semibold"
                  >
                    {leHoChoices.map((n) => (
                      <option key={n} value={n}>
                        {nhanLeHo(n)}
                      </option>
                    ))}
                  </select>
                  <span className="text-stone-500">Nhớ ghi cùng số đời vào điều về hôn nhân trong Tộc ước.</span>
                </label>
              )}
            </div>
          </details>

          {tab === 'tren_cay' && (
            <div className="space-y-3" role="tabpanel" aria-label="Hai người trên cây">
              <p className="text-[15px] text-stone-700">
                Chọn hai người đều đã có trong gia phả. Máy tìm tổ chung gần nhất rồi đếm đời hai bên (tổ chung là đời
                1, như cách luật tính).
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <ChonNguoi label="Người thứ nhất" members={sorted} value={idA} onChange={setIdA} />
                <ChonNguoi label="Người thứ hai" members={sorted} value={idB} onChange={setIdB} />
              </div>
              {!memberA || !memberB ? (
                <p className="text-[15px] text-stone-600 bg-white rounded-lg border border-dashed border-stone-300 p-3">
                  Chọn đủ hai người để xem kết quả.
                </p>
              ) : (
                ketQua && (
                  <KetQuaBox kq={ketQua}>
                    {ketQua.quanHe && (
                      <div className="text-sm bg-white/80 rounded-lg border border-black/10 p-2.5 space-y-1">
                        <div>
                          <strong>Tổ chung gần nhất:</strong> {ketQua.quanHe.tong.ho_ten}
                          {ketQua.quanHe.tong.doi ? ` (đời ${ketQua.quanHe.tong.doi} trong phả)` : ''}
                        </div>
                        <div>
                          <strong>Đời {ketQua.quanHe.doiA}:</strong> {noiDuong(ketQua.quanHe.duongA)}
                        </div>
                        <div>
                          <strong>Đời {ketQua.quanHe.doiB}:</strong> {noiDuong(ketQua.quanHe.duongB)}
                        </div>
                      </div>
                    )}
                    {xungHo && !/chưa/i.test(xungHo.aCallsB) && (
                      <div className="text-sm">
                        Xưng hô: {memberA.ho_ten} gọi {memberB.ho_ten} là <strong>{xungHo.aCallsB}</strong>.
                      </div>
                    )}
                    {ketQua.ghiChu.length > 0 && (
                      <div className="text-sm bg-white/80 rounded-lg border border-amber-300 p-2.5">
                        <div className="font-bold text-amber-900">Có thể sót vì:</div>
                        <ul className="list-disc pl-5 space-y-0.5">
                          {ketQua.ghiChu.map((g) => (
                            <li key={g}>{g}</li>
                          ))}
                        </ul>
                      </div>
                    )}
                  </KetQuaBox>
                )
              )}
              <LuuY />
            </div>
          )}

          {tab === 'ngoai_cay' && (
            <div className="space-y-3" role="tabpanel" aria-label="Người ngoài cây">
              <p className="text-[15px] text-stone-700">
                Người kia không có trong gia phả? Gõ tên bố mẹ, ông bà của người ấy. Máy dò trong gia phả (không cần
                dấu, cả tên khác và thông tin chồng của con gái trong họ) xem có ai trùng không.
              </p>
              <p className="text-sm text-emerald-900 bg-emerald-50 border border-emerald-200 rounded-lg p-2.5">
                Thông tin người ấy chỉ dùng để dò ngay trên máy này: không lưu, không gửi lên mạng. Đóng hộp là xóa.
              </p>
              <ChonNguoi label="Người trong họ sắp cưới" members={sorted} value={idSelf} onChange={setIdSelf} />
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 bg-white p-3 rounded-xl border border-stone-200">
                {NHAN_O.map((o) => (
                  <label key={o.key} className="block">
                    <span className="block text-sm font-semibold text-stone-700 mb-0.5">{o.label}</span>
                    <input
                      type="text"
                      inputMode={o.key === 'namSinh' ? 'numeric' : undefined}
                      autoComplete="off"
                      value={ngoai[o.key]}
                      placeholder={o.placeholder}
                      onChange={(e) => setNgoai((p) => ({ ...p, [o.key]: e.target.value }))}
                      className="w-full min-h-11 px-3 text-base border border-stone-300 rounded-lg"
                    />
                  </label>
                ))}
                <div className="sm:col-span-2 flex justify-end">
                  <button
                    type="button"
                    onClick={() => setNgoai(NGUOI_NGOAI_TRONG)}
                    className="min-h-11 px-3 rounded-lg bg-stone-100 hover:bg-stone-200 text-sm font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Eraser className="w-4 h-4" /> Xóa hết
                  </button>
                </div>
              </div>

              {!self ? (
                <p className="text-[15px] text-stone-600">Chọn người trong họ sắp cưới.</p>
              ) : !daGo ? (
                <p className="text-[15px] text-stone-600 bg-white rounded-lg border border-dashed border-stone-300 p-3">
                  Gõ ít nhất một họ tên (bố, mẹ, ông bà hoặc chính người ấy), đủ họ và tên.
                </p>
              ) : (
                ketQuaDo && (
                  <div className="space-y-3">
                    {ketQuaDo.canGoDu.length > 0 && (
                      <ul className="text-sm text-amber-900 bg-amber-50 border border-amber-200 rounded-lg p-2.5 list-disc pl-6">
                        {ketQuaDo.canGoDu.map((c) => (
                          <li key={c}>{c}</li>
                        ))}
                      </ul>
                    )}
                    {ketQuaDo.soTenDu > 0 && ketQuaDo.goiY.length === 0 && (
                      <KetQuaBox
                        kq={{
                          muc: 'khong_thay',
                          tieuDe: 'Không thấy ai trùng tên trong gia phả',
                          lyDo: ['Chưa thấy dấu hiệu người ấy có họ với họ mình theo những gì đã ghi.'],
                          quanHe: null,
                          ghiChu: [],
                        }}
                      />
                    )}
                    {ketQuaDo.goiY.length > 0 && (
                      <p className="text-[15px] font-semibold text-stone-800">
                        Có {ketQuaDo.goiY.length} người trong gia phả trùng hoặc gần giống tên đã gõ. Hỏi lại gia đình
                        người ấy cho chắc: trùng tên chưa chắc là cùng một người.
                      </p>
                    )}
                    {ketQuaDo.goiY.map((g) => (
                      <KetQuaBox key={`${g.neo.id}:${g.k}`} kq={g.ketQua}>
                        <div className="text-sm bg-white/80 rounded-lg border border-black/10 p-2.5 space-y-1">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <strong className="text-[15px]">{g.neoLa}</strong>
                            <span
                              className={`px-1.5 py-0.5 rounded text-xs font-bold ${
                                g.khop === 'dung' ? 'bg-red-100 text-red-800' : 'bg-stone-200 text-stone-700'
                              }`}
                            >
                              {g.khop === 'dung' ? 'Trùng tên' : 'Gần giống'}
                            </span>
                            {g.namSinh === 'lech' && (
                              <span className="px-1.5 py-0.5 rounded text-xs font-bold bg-stone-200 text-stone-700">Lệch năm sinh</span>
                            )}
                            {g.cungQue && (
                              <span className="px-1.5 py-0.5 rounded text-xs font-bold bg-amber-100 text-amber-900">Cùng quê</span>
                            )}
                          </div>
                          <ul className="list-disc pl-5 space-y-0.5">
                            {g.bangChung.map((b) => (
                              <li key={b}>{b}</li>
                            ))}
                          </ul>
                          {g.ketQua.quanHe && (
                            <div>
                              <strong>Tổ chung:</strong> {g.ketQua.quanHe.tong.ho_ten}; {self.ho_ten} ở đời {g.ketQua.quanHe.doiA}, người ấy ở đời{' '}
                              {g.ketQua.quanHe.doiB}.
                            </div>
                          )}
                          <button
                            type="button"
                            onClick={() => onOpenMember(g.neo)}
                            className="mt-1 min-h-11 px-3 rounded-lg bg-white border border-stone-300 hover:bg-stone-50 text-sm font-semibold cursor-pointer"
                          >
                            Xem {g.neo.ho_ten} trên cây
                          </button>
                        </div>
                      </KetQuaBox>
                    ))}
                  </div>
                )
              )}
              <LuuY />
            </div>
          )}

          {tab === 'ghi_ngoai' && (
            <div className="space-y-3" role="tabpanel" aria-label="Ghi con cháu bên ngoại">
              <p className="text-[15px] text-stone-700">
                Con của con gái trong họ (cháu ngoại) cũng là họ gần: anh chị em con cô, con cậu, con dì vẫn bị luật cấm
                lấy nhau. Người chưa ghi thì máy không dò được, nên ghi con cháu bên ngoại ít nhất hai đời.
              </p>
              {nhac.length === 0 ? (
                <p className="text-[15px] text-emerald-900 bg-emerald-50 border border-emerald-200 rounded-lg p-3">
                  Không thấy con gái nào ở các đời gần đây đã lấy chồng hoặc đã lớn mà chưa ghi con.
                </p>
              ) : (
                <>
                  <p className="text-[15px] font-semibold text-stone-800">
                    {nhac.length} người ở các đời gần đây chưa ghi con. Ai biết thì báo Admin hoặc trưởng chi ghi thêm (ghi
                    “không có con” vào ghi chú nếu đúng là không có).
                  </p>
                  <ul className="space-y-2">
                    {nhac.map((n) => (
                      <li key={n.member.id} className="bg-white rounded-xl border border-stone-200 p-3 flex items-start gap-3">
                        <div className="flex-1 min-w-0">
                          <div className="font-bold text-[15px] text-stone-900">
                            {n.member.ho_ten}{' '}
                            <span className="font-normal text-stone-500">
                              · đời {n.member.doi} · {n.loai === 'con_gai' ? 'con gái trong họ' : 'cháu ngoại'}
                            </span>
                          </div>
                          <div className="text-sm text-stone-700">{n.lyDo}</div>
                        </div>
                        <button
                          type="button"
                          onClick={() => onOpenMember(n.member)}
                          className="shrink-0 min-h-11 px-3 rounded-lg bg-stone-100 hover:bg-stone-200 text-sm font-semibold cursor-pointer"
                        >
                          Xem
                        </button>
                      </li>
                    ))}
                  </ul>
                </>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
