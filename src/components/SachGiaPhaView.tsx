import React, { useEffect, useMemo, useState } from 'react';
import type { AppSettings, Member } from '../types/genealogy';
import { PrintView } from './PrintView';
import { fetchFamilyHistory } from '../lib/familyHistory';
import { fetchClanRules } from '../lib/tocUoc';
import { parseHistory, type HistoryBlock } from '../utils/lichSu';
import { laChuong, tachDieu } from '../utils/tocUoc';
import { dungSach, soMuc, type MucNguoi, type SachGiaPha, type ThamChieu } from '../utils/sachGiaPha';
import { searchBranchRoots } from '../utils/printExport';
import { titleCaseName } from '../utils/genealogyRules';
import { solarToLunar } from '../utils/lunar';
import { canChiNam } from '../utils/vanKhan';
import type { MemberGrave } from '../utils/moPhan';

type PhanId = 'lichSu' | 'tocUoc' | 'phaKy' | 'soDo' | 'lichGio' | 'moPhan' | 'bangVang' | 'ghiChep';

const PHAN: { id: PhanId; ten: string; mo: boolean }[] = [
  { id: 'lichSu', ten: 'Lịch sử dòng họ', mo: true },
  { id: 'tocUoc', ten: 'Tộc ước', mo: true },
  { id: 'phaKy', ten: 'Phả ký các đời', mo: true },
  { id: 'soDo', ten: 'Sơ đồ các chi', mo: true },
  { id: 'lichGio', ten: 'Lịch giỗ', mo: true },
  { id: 'moPhan', ten: 'Mộ phần', mo: true },
  { id: 'bangVang', ten: 'Bảng vàng khuyến học', mo: true },
  { id: 'ghiChep', ten: 'Trang ghi chép bổ sung', mo: true },
];

const LA_MA = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X'];

const ten = (t: string) => titleCaseName(t);
const thamChieu = (r: ThamChieu) => `${r.so ? `${soMuc(r.so)} ` : ''}${ten(r.ten)}${r.ghi ? ` (${r.ghi})` : ''}`;

/**
 * Dòng "con của" trong phả ký. Con đẻ: "Con thứ 2 của ông X và bà Y". Con
 * thừa tự / con nuôi: "Con thừa tự của ông X (con thứ 2). Con đẻ của ông Z."
 * Con riêng của vợ: "Con riêng của bà Y, cha dượng là ông X."
 */
function dongConCua(m: MucNguoi): string {
  if (!m.cha) return '';
  const xungCha = m.chaLaMe ? 'bà' : 'ông';
  const me = m.me ? ` và bà ${ten(m.me)}${m.meBa ? ` (${m.meBa})` : ''}` : '';
  if (m.loaiCon === 'rieng') {
    return m.me
      ? `Con riêng của bà ${ten(m.me)}, cha dượng là ${xungCha} ${thamChieu(m.cha)}.`
      : `Con riêng của vợ ${xungCha} ${thamChieu(m.cha)}.`;
  }
  if (m.loaiCon === 'thua_tu' || m.loaiCon === 'nuoi') {
    const nhan = m.loaiCon === 'thua_tu' ? 'Con thừa tự' : 'Con nuôi';
    const thu = m.thuTu ? ` (${m.thuTu.toLowerCase()})` : '';
    const de = m.boDe ? ` Con đẻ của ông ${thamChieu(m.boDe)}.` : '';
    return `${nhan} của ${xungCha} ${thamChieu(m.cha)}${me}${thu}.${de}`;
  }
  return `${m.thuTu || 'Con'} của ${xungCha} ${thamChieu(m.cha)}${me}.`;
}

/**
 * In ấn → Sách gia phả: xem trước rồi in hoặc lưu PDF khổ A4. Chọn cả họ hay
 * một chi, chọn các phần muốn in. Sách không có số điện thoại, địa chỉ.
 */
export function SachGiaPhaView({
  members,
  settings,
  graves,
  siteTitle,
  defaultRootId,
  onClose,
}: {
  members: Member[];
  settings?: AppSettings;
  graves: Map<string, MemberGrave>;
  siteTitle: string;
  /** Trưởng chi: mở sẵn chi của mình. */
  defaultRootId?: string;
  onClose: () => void;
}) {
  const [rootId, setRootId] = useState<string | null>(() =>
    defaultRootId && members.some((m) => m.id === defaultRootId) ? defaultRootId : null,
  );
  const [query, setQuery] = useState('');
  const [chonChi, setChonChi] = useState(false);
  const [bat, setBat] = useState<Record<PhanId, boolean>>(
    () => Object.fromEntries(PHAN.map((p) => [p.id, p.mo])) as Record<PhanId, boolean>,
  );
  const [lichSu, setLichSu] = useState<HistoryBlock[]>([]);
  const [tocUoc, setTocUoc] = useState<{ blocks: HistoryBlock[]; thongQua: string }>({ blocks: [], thongQua: '' });

  useEffect(() => {
    let cancelled = false;
    fetchFamilyHistory()
      .then((h) => {
        if (!cancelled) setLichSu(parseHistory(h.noi_dung));
      })
      .catch(() => {
        if (!cancelled) setLichSu([]);
      });
    fetchClanRules()
      .then((r) => {
        if (!cancelled) setTocUoc({ blocks: parseHistory(r.noi_dung), thongQua: r.thong_qua });
      })
      .catch(() => {
        /* máy chủ chưa có tộc ước: bỏ phần này */
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const sach = useMemo(() => dungSach(members, { rootId, graves }), [members, rootId, graves]);
  const ketQuaChi = useMemo(() => (chonChi ? searchBranchRoots(members, query, 12) : []), [chonChi, members, query]);

  // Các phần thật sự có nội dung (phần trống không in, không vào mục lục).
  const co: Record<PhanId, boolean> = {
    lichSu: bat.lichSu && lichSu.length > 0,
    tocUoc: bat.tocUoc && tocUoc.blocks.length > 0,
    phaKy: bat.phaKy && sach.phaKy.length > 0,
    soDo: bat.soDo && sach.soDo.length > 1,
    lichGio: bat.lichGio && sach.lichGio.length > 0,
    moPhan: bat.moPhan && sach.moPhan.length > 0,
    bangVang: bat.bangVang && sach.bangVang.length > 0,
    ghiChep: bat.ghiChep,
  };
  const phanIn = PHAN.filter((p) => co[p.id]);
  const soPhan = (id: PhanId) => LA_MA[phanIn.findIndex((p) => p.id === id)] ?? '';

  const now = new Date();
  const am = solarToLunar(now.getDate(), now.getMonth() + 1, now.getFullYear());
  const ngaySoan = `ngày ${now.getDate()} tháng ${now.getMonth() + 1} năm ${now.getFullYear()} (năm ${canChiNam(am.year)})`;
  const tieuDeFile = `Sách gia phả — ${sach.phamVi}`;

  const toolbar = (
    <>
      <span className="font-semibold">Phạm vi:</span>
      <button
        type="button"
        onClick={() => {
          setRootId(null);
          setChonChi(false);
        }}
        aria-pressed={rootId === null}
        className={`min-h-10 px-3 rounded-lg font-bold cursor-pointer ${rootId === null ? 'bg-amber-400 text-red-950' : 'bg-white/10 hover:bg-white/20'}`}
      >
        Cả họ
      </button>
      <button
        type="button"
        onClick={() => setChonChi((v) => !v)}
        aria-pressed={rootId !== null}
        className={`min-h-10 px-3 rounded-lg font-bold cursor-pointer ${rootId !== null ? 'bg-amber-400 text-red-950' : 'bg-white/10 hover:bg-white/20'}`}
      >
        {rootId !== null ? sach.phamVi : 'Một chi…'}
      </button>
      <span className="text-amber-100/90">
        {sach.soNguoi.toLocaleString('vi-VN')} người, đời {sach.doiTu}–{sach.doiDen}
      </span>
      {chonChi && (
        <div className="w-full rounded-lg bg-white text-stone-900 p-2 space-y-1">
          <label className="block text-sm font-semibold" htmlFor="sach-tim-chi">
            Tìm người đứng đầu chi (gõ tên, không cần dấu)
          </label>
          <input
            id="sach-tim-chi"
            value={query}
            autoFocus
            onChange={(e) => setQuery(e.target.value)}
            className="w-full min-h-10 rounded-lg border border-stone-300 px-2 text-base"
            placeholder="Ví dụ: an khang"
          />
          <div className="max-h-48 overflow-y-auto divide-y divide-stone-100">
            {ketQuaChi.map(({ member, fatherName }) => (
              <button
                key={member.id}
                type="button"
                onClick={() => {
                  setRootId(member.id);
                  setChonChi(false);
                }}
                className="w-full text-left px-2 py-2 hover:bg-amber-50 cursor-pointer"
              >
                {member.ho_ten} — Đời {member.doi}
                {fatherName && <span className="text-stone-600"> (con {fatherName})</span>}
              </button>
            ))}
            {ketQuaChi.length === 0 && <p className="px-2 py-1 text-sm text-stone-500">Không có người nào khớp.</p>}
          </div>
        </div>
      )}
      <details className="w-full">
        <summary className="cursor-pointer min-h-9 py-1 font-semibold">
          Chọn phần in ({PHAN.filter((p) => bat[p.id]).length}/{PHAN.length})
        </summary>
        <div className="flex flex-wrap gap-x-3 gap-y-1">
        {PHAN.map((p) => (
          <label key={p.id} className="inline-flex items-center gap-1.5 min-h-9 cursor-pointer">
            <input
              type="checkbox"
              className="w-4 h-4"
              checked={bat[p.id]}
              onChange={(e) => setBat((b) => ({ ...b, [p.id]: e.target.checked }))}
            />
            {p.ten}
          </label>
        ))}
        </div>
      </details>
    </>
  );

  return (
    <PrintView title={tieuDeFile} onClose={onClose} toolbar={toolbar}>
      <TrangBia sach={sach} siteTitle={siteTitle} settings={settings} ngaySoan={ngaySoan} />

      <section className="trang-moi">
        <h2 className="text-center text-[16pt] font-bold uppercase mb-4">Mục lục</h2>
        <ol className="text-[12.5pt] space-y-1.5">
          {phanIn.map((p, i) => (
            <li key={p.id}>
              Phần {LA_MA[i]}. {p.ten}
              {p.id === 'phaKy' && (
                <span className="block pl-8 text-[11pt]">
                  {sach.phaKy.map((d) => `Đời thứ ${d.doi} (${d.muc.length})`).join(' · ')}
                </span>
              )}
            </li>
          ))}
        </ol>
        <div className="mt-8 border border-black p-3 text-[11pt] leading-relaxed">
          <p className="font-bold">Cách đọc sách</p>
          <p>
            Mỗi người trong dòng máu của họ (con trai, con gái) có một mục, đánh số theo thứ tự đời. Số trong ngoặc vuông,
            như <b>[12]</b>, là số mục: gặp tên có số ở đâu thì lật tới mục đó để đọc tiếp. Vợ được ghi trong mục của chồng.
            Tuổi, ngày tháng ghi theo dữ liệu đã có trên trang gia phả; chỗ nào còn thiếu, sai, xin ghi vào trang ghi chép
            cuối sách và báo trưởng chi.
          </p>
        </div>
      </section>

      {co.lichSu && (
        <section className="trang-moi">
          <TieuDePhan so={soPhan('lichSu')} ten="Lịch sử dòng họ" />
          <div className="text-[12pt] leading-relaxed space-y-2.5">
            {lichSu.map((b, i) =>
              b.kind === 'heading' ? (
                <h3 key={i} className="text-[13.5pt] font-bold mt-4 giu-lien">
                  {b.text}
                </h3>
              ) : b.kind === 'list' ? (
                <ul key={i} className="list-disc pl-7 space-y-1">
                  {b.items.map((it, j) => (
                    <li key={j}>{it}</li>
                  ))}
                </ul>
              ) : (
                <p key={i} className="text-justify indent-8">
                  {b.lines.join(' ')}
                </p>
              ),
            )}
          </div>
        </section>
      )}

      {co.tocUoc && (
        <section className="trang-moi">
          <TieuDePhan so={soPhan('tocUoc')} ten="Tộc ước" />
          <div className="text-[12pt] leading-relaxed space-y-2.5">
            {tocUoc.blocks.map((b, i) =>
              b.kind === 'heading' ? (
                <h3 key={i} className="text-[13pt] font-bold text-center mt-4 giu-lien">
                  {b.text}
                </h3>
              ) : b.kind === 'list' ? (
                <ul key={i} className="list-disc pl-7 space-y-1">
                  {b.items.map((it, j) => (
                    <li key={j}>{it}</li>
                  ))}
                </ul>
              ) : (
                <p key={i} className="text-justify">
                  {b.lines.map((line, j) => {
                    const d = tachDieu(line);
                    return (
                      <span key={j}>
                        {j > 0 && <br />}
                        {d ? (
                          <>
                            <b>{d.dau}</b> {d.con}
                          </>
                        ) : laChuong(line) ? (
                          <b>{line}</b>
                        ) : (
                          line
                        )}
                      </span>
                    );
                  })}
                </p>
              ),
            )}
            {tocUoc.thongQua && <p className="text-right italic mt-4">{tocUoc.thongQua}.</p>}
          </div>
        </section>
      )}

      {co.phaKy && (
        <section className="trang-moi">
          <TieuDePhan so={soPhan('phaKy')} ten="Phả ký các đời" />
          {sach.phaKy.map((d, i) => (
            <div key={d.doi} className={i > 0 ? 'mt-6' : ''}>
              <h3 className="text-center text-[14pt] font-bold uppercase my-3 giu-lien">
                Đời thứ {d.doi}
                <span className="block text-[10.5pt] font-normal normal-case italic">{d.muc.length} người</span>
              </h3>
              {d.muc.map((m) => (
                <MucPhaKy key={m.id} m={m} />
              ))}
            </div>
          ))}
        </section>
      )}

      {co.soDo && (
        <section className="trang-moi">
          <TieuDePhan so={soPhan('soDo')} ten="Sơ đồ các chi" />
          <p className="text-[10.5pt] italic mb-2">Mỗi bậc thụt vào là một đời. Số trong ngoặc là số mục ở phần Phả ký.</p>
          <div className="text-[10.5pt] leading-snug">
            {sach.soDo.map((r, i) => (
              <div key={i} style={{ paddingLeft: `${Math.min(r.capDo, 14) * 1.1}em` }} className="border-l border-stone-400 pl-1.5 giu-lien">
                <span className="text-stone-500">Đ{r.capDo + sach.doiTu} </span>
                <b>{soMuc(r.so)}</b> {ten(r.ten)}
                {r.nam && <span> ({r.nam})</span>}
                {r.vo && <span className="italic"> — vợ: {ten(r.vo)}</span>}
              </div>
            ))}
          </div>
        </section>
      )}

      {co.lichGio && (
        <section className="trang-moi">
          <TieuDePhan so={soPhan('lichGio')} ten="Lịch giỗ" />
          <p className="text-[10.5pt] italic mb-2">Theo tháng âm lịch. Vợ ghi kèm tên chồng; số trong ngoặc là số mục ở phần Phả ký.</p>
          <div className="columns-2 gap-6 text-[10.5pt]">
            {sach.lichGio.map((t) => (
              <div key={t.thang} className="giu-lien mb-3">
                <p className="font-bold border-b border-black mb-1">{t.tenThang}</p>
                {t.dong.map((d, i) => (
                  <p key={i}>
                    <b>{d.ngay}</b> — {ten(d.ten)} {d.so ? soMuc(d.so) : ''}
                    <span className="italic"> ({d.phu.startsWith('vợ ông ') ? `vợ ông ${ten(d.phu.slice(7))}` : d.phu})</span>
                  </p>
                ))}
              </div>
            ))}
          </div>
          {sach.khongRoNgayGio > 0 && (
            <p className="text-[10.5pt] mt-2">
              Còn {sach.khongRoNgayGio} người đã mất chưa rõ ngày giỗ, xin con cháu bổ sung.
            </p>
          )}
        </section>
      )}

      {co.moPhan && (
        <section className="trang-moi">
          <TieuDePhan so={soPhan('moPhan')} ten="Mộ phần" />
          {sach.moPhan.map((g) => (
            <div key={g.noi} className="mb-3 text-[11pt]">
              <p className="font-bold giu-lien">{g.noi}</p>
              <ul className="pl-5 list-disc">
                {g.dong.map((d, i) => (
                  <li key={i}>
                    {ten(d.ten)} {soMuc(d.so)}
                    {d.ghiChu && <span className="italic"> — {d.ghiChu}</span>}
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </section>
      )}

      {co.bangVang && (
        <section className="trang-moi">
          <TieuDePhan so={soPhan('bangVang')} ten="Bảng vàng khuyến học" />
          {sach.bangVang.map((g) => (
            <div key={g.tieuDe} className="mb-3 text-[11pt]">
              <p className="font-bold giu-lien">{g.tieuDe}</p>
              <ul className="pl-5 list-disc">
                {g.dong.map((d, i) => (
                  <li key={i}>
                    {ten(d.ten)} {soMuc(d.so)} — {d.muc}
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </section>
      )}

      {co.ghiChep && (
        <section className="trang-moi">
          <TieuDePhan so={soPhan('ghiChep')} ten="Ghi chép bổ sung" />
          <p className="text-[10.5pt] italic mb-3">
            Con cháu ghi những chỗ cần sửa, người mới sinh, người mới mất… rồi báo trưởng chi để cập nhật lên trang gia phả.
          </p>
          {Array.from({ length: 24 }, (_, i) => (
            <div key={i} className="h-[9mm] border-b border-stone-500" />
          ))}
        </section>
      )}
    </PrintView>
  );
}

function TieuDePhan({ so, ten: t }: { so: string; ten: string }) {
  return (
    <h2 className="text-center text-[16pt] font-bold uppercase mb-4 giu-lien">
      <span className="block text-[11pt] font-normal tracking-widest">Phần {so}</span>
      {t}
    </h2>
  );
}

function TrangBia({
  sach,
  siteTitle,
  settings,
  ngaySoan,
}: {
  sach: SachGiaPha;
  siteTitle: string;
  settings?: AppSettings;
  ngaySoan: string;
}) {
  const trai = settings?.cau_doi_trai?.trim() ?? '';
  const phai = settings?.cau_doi_phai?.trim() ?? '';
  return (
    <section className="min-h-[240mm] flex flex-col items-center justify-center text-center gap-5 border-4 border-double border-black p-8">
      <h1 className="text-[26pt] font-bold uppercase leading-tight">{siteTitle}</h1>
      {!sach.laCaHo && <p className="text-[16pt] font-bold">{sach.phamVi}</p>}
      {trai && phai && (
        <div className="grid grid-cols-2 gap-8 text-[13pt] italic max-w-[150mm]">
          <p>{trai}</p>
          <p>{phai}</p>
        </div>
      )}
      <p className="text-[12pt]">
        {sach.soNguoi.toLocaleString('vi-VN')} người · {sach.doiDen - sach.doiTu + 1} đời (đời {sach.doiTu}–{sach.doiDen})
      </p>
      <p className="text-[11.5pt] italic mt-8">
        Soạn {ngaySoan}
        <br />
        Lưu hành trong dòng họ
      </p>
    </section>
  );
}

function MucPhaKy({ m }: { m: MucNguoi }) {
  const cha = dongConCua(m);
  return (
    <div className="giu-lien mb-3 text-[11.5pt] leading-snug">
      <p>
        <b>
          {soMuc(m.so)} {m.ten}
        </b>
        {m.tenKhac && <span> (tên khác: {m.tenKhac})</span>}
        {m.nhan.length > 0 && <i> — {m.nhan.join(', ')}</i>}
      </p>
      <div className="pl-6">
        {cha && <p>{cha}</p>}
        {m.doiSong && <p>{m.doiSong}</p>}
        {m.thongTin.map((t) => (
          <p key={t}>{t}.</p>
        ))}
        {m.mo && <p>Mộ: {m.mo}.</p>}
        {m.voChong.map((v, i) => (
          <p key={i}>
            {m.nhanVoChong}
            {m.voChong.length > 1 ? ` ${v.so ?? i + 1}` : ''}: <b>{ten(v.ten)}</b>
            {v.loai ? ` (${v.loai})` : ''}.
            {[v.doiSong, v.mo ? `Mộ: ${v.mo}.` : '', v.ghiChu].filter(Boolean).map((t) => ` ${t}`)}
          </p>
        ))}
        {m.con.length > 0 && <p>Con: {m.con.map(thamChieu).join(', ')}.</p>}
        {m.conChoDi.length > 0 && <p>Con đẻ làm con nhà khác: {m.conChoDi.map(thamChieu).join(', ')}.</p>}
        {m.ghiChu && <p className="italic">Ghi chú: {m.ghiChu}</p>}
      </div>
    </div>
  );
}
