/**
 * Sách gia phả khổ A4: dựng nội dung (phả ký từng đời có số tham chiếu, sơ
 * đồ các chi dạng thụt lề, lịch giỗ, mộ phần, bảng vàng) từ dữ liệu cây.
 * Hàm thuần; components/SachGiaPhaView.tsx chỉ vẽ ra giấy.
 *
 * Không bao giờ đưa số điện thoại, địa chỉ vào sách (sách được in, chép, gửi
 * đi nhiều nơi).
 */
import type { LoaiCon, Member } from '../types/genealogy';
import { buildBangVang, isEmptyValue } from './bangVang';
import { isLietSy } from './danhHieu';
import { computeEldestSonIds, hasOcrWarningText } from './genealogyRules';
import { parseGioAm } from './lunar';
import { groupGravesByPlace, type MemberGrave } from './moPhan';
import { filterMembersForScope } from './printExport';
import { tenThangAm } from './vanKhan';
import { chuanLoaiVo, LOAI_VO_INFO, soNhieuVo, tenBa } from './nhieuVo';
import { chuanLoaiCon, conDaChoDi, coBoDe, LOAI_CON_INFO } from './loaiCon';

export interface ThamChieu {
  ten: string;
  /** Số mục trong sách; null nếu người này không có mục riêng (ngoài phạm vi). */
  so: number | null;
  /** Ghi thêm sau tên trong danh sách con, vd "con thừa tự". */
  ghi?: string;
}

export interface VoChong {
  ten: string;
  /** "sinh 1808, mất 1880, giỗ ngày 2 tháng Hai" (đã ghép sẵn). */
  doiSong: string;
  mo: string;
  ghiChu: string;
  /** Ông nhiều vợ: số thứ tự vợ như trên cây (①②③); không có khi một vợ. */
  so?: number;
  /** "vợ kế" / "vợ lẽ" khi đã ghi loại vợ; không có khi chưa ghi. */
  loai?: string;
}

export interface MucNguoi {
  so: number;
  id: string;
  ten: string;
  tenKhac: string;
  doi: number;
  /** Con trưởng, Đích tôn, Liệt sĩ, Con gái, Chưa xác minh. */
  nhan: string[];
  /** "Con thứ 2" hoặc "" nếu chưa rõ thứ tự. */
  thuTu: string;
  /** Bố (hoặc mẹ khi con nối theo mẹ, xem chaLaMe). */
  cha: ThamChieu | null;
  chaLaMe: boolean;
  /** Tên mẹ (vợ của bố) hoặc "" khi không rõ. */
  me: string;
  /** Bố nhiều vợ: "bà cả", "bà hai"… (mẹ là bà thứ mấy), không thì "". */
  meBa: string;
  /** Loại con: '' (con đẻ), 'thua_tu', 'nuoi', 'rieng' (utils/loaiCon.ts). */
  loaiCon: LoaiCon;
  /** Bố (mẹ) đẻ của con nuôi, con thừa tự (nếu có trên cây). */
  boDe: ThamChieu | null;
  /** Con đẻ đã làm con thừa tự, con nuôi nhà khác. */
  conChoDi: ThamChieu[];
  doiSong: string;
  thongTin: string[];
  mo: string;
  /** Vợ (với suất đinh) hoặc chồng (với con gái). */
  voChong: VoChong[];
  nhanVoChong: 'Vợ' | 'Chồng';
  con: ThamChieu[];
  ghiChu: string;
}

export interface DoiPhaKy {
  doi: number;
  muc: MucNguoi[];
}

export interface DongSoDo {
  capDo: number;
  so: number;
  ten: string;
  nam: string;
  vo: string;
}

export interface DongLichGio {
  ngay: number;
  ten: string;
  /** "vợ ông MẪU VĂN A" hoặc "Đời 3". */
  phu: string;
  so: number | null;
}

export interface SachGiaPha {
  phamVi: string;
  laCaHo: boolean;
  soNguoi: number;
  doiTu: number;
  doiDen: number;
  phaKy: DoiPhaKy[];
  soDo: DongSoDo[];
  lichGio: { thang: number; tenThang: string; dong: DongLichGio[] }[];
  khongRoNgayGio: number;
  moPhan: { noi: string; dong: { ten: string; so: number | null; ghiChu: string }[] }[];
  bangVang: { tieuDe: string; dong: { ten: string; so: number | null; muc: string }[] }[];
}

const nam = (text: string): string => String(text ?? '').trim();

/** "ngày 15 tháng Bảy" nếu đọc được, không thì giữ chữ đã ghi. */
export function chuNgayGio(text: string): string {
  const raw = nam(text);
  if (!raw) return '';
  const g = parseGioAm(raw);
  return g ? `ngày ${g.day} tháng ${tenThangAm(g.month)} âm lịch` : `${raw} (âm lịch)`;
}

/** "Sinh 1805, mất 1877. Giỗ ngày 1 tháng Giêng âm lịch." */
export function chuDoiSong(m: Member): string {
  const parts: string[] = [];
  if (nam(m.nam_sinh)) parts.push(`sinh ${nam(m.nam_sinh)}`);
  if (m.trang_thai === 'da_mat') parts.push(nam(m.ngay_mat) ? `mất ${nam(m.ngay_mat)}` : 'đã mất');
  const gio = m.trang_thai === 'da_mat' ? chuNgayGio(m.ngay_gio_am) : '';
  if (gio) parts.push(`giỗ ${gio}`);
  if (parts.length === 0) return '';
  const s = parts.join(', ');
  return `${s.charAt(0).toUpperCase()}${s.slice(1)}.`;
}

function chuMo(g: MemberGrave | undefined): string {
  if (!g) return '';
  const noi = nam(g.noi_an_tang);
  const ghi = nam(g.ghi_chu);
  if (!noi && !ghi) return '';
  return [noi, ghi].filter(Boolean).join('. ');
}

function ghiChuIn(text: string): string {
  const t = nam(text);
  return t && !hasOcrWarningText(t) ? t : '';
}

function thongTinCua(m: Member): string[] {
  const out: string[] = [];
  const add = (label: string, v: string) => {
    if (!isEmptyValue(v)) out.push(`${label}: ${nam(v)}`);
  };
  add('Học hàm', m.hoc_ham);
  add('Học vị', m.hoc_vi);
  add('Giải thưởng, danh hiệu', m.giai_thuong);
  add('Nghề nghiệp', m.nghe_nghiep);
  add('Nơi công tác', m.noi_cong_tac);
  return out;
}

const laHuyetThong = (m: Member) => m.vai_tro === 'xuat_dinh' || m.vai_tro === 'con_gai';
const theoThuTu = (a: Member, b: Member) => (a.thu_tu || 999) - (b.thu_tu || 999) || a.ho_ten.localeCompare(b.ho_ten, 'vi');

/**
 * Dựng sách cho cả họ (rootId = null) hoặc một chi. Người trong sách: người
 * huyết thống (suất đinh, con gái) có mục riêng, đánh số theo đời; vợ ghi
 * trong mục của chồng.
 */
export function dungSach(
  members: Member[],
  opts: { rootId: string | null; graves: Map<string, MemberGrave> },
): SachGiaPha {
  const scope = opts.rootId ? filterMembersForScope(members, { kind: 'branch', branchRootId: opts.rootId }) : members;
  const inScope = new Set(scope.map((m) => m.id));
  const byId = new Map(members.map((m) => [m.id, m]));
  const { eldestSonIds, directGrandsonIds } = computeEldestSonIds(members);
  const { soVo, soMe } = soNhieuVo(members);
  const choDi = conDaChoDi(members);

  const kids = new Map<string, Member[]>();
  const wives = new Map<string, Member[]>();
  for (const m of scope) {
    if (laHuyetThong(m) && m.id_bo) {
      const l = kids.get(m.id_bo) ?? [];
      l.push(m);
      kids.set(m.id_bo, l);
    }
    if (m.vai_tro === 'vo_dau' && m.id_chong) {
      const l = wives.get(m.id_chong) ?? [];
      l.push(m);
      wives.set(m.id_chong, l);
    }
  }
  for (const l of kids.values()) l.sort(theoThuTu);
  for (const l of wives.values()) l.sort(theoThuTu);

  // Gốc: người huyết thống mà bố/mẹ (id_bo) không nằm trong sách.
  const roots = scope
    .filter((m) => laHuyetThong(m) && (!m.id_bo || !inScope.has(m.id_bo)))
    .sort((a, b) => a.doi - b.doi || theoThuTu(a, b));

  // Đi theo cây (anh em đứng cạnh nhau, con cháu theo thứ tự của cha ông).
  const order: Member[] = [];
  const outline: { m: Member; capDo: number }[] = [];
  const seen = new Set<string>();
  const minDoi = roots.length ? Math.min(...roots.map((r) => r.doi)) : 1;
  const walk = (m: Member) => {
    if (seen.has(m.id)) return;
    seen.add(m.id);
    order.push(m);
    outline.push({ m, capDo: Math.max(0, m.doi - minDoi) });
    for (const k of kids.get(m.id) ?? []) walk(k);
  };
  roots.forEach(walk);

  // Đánh số theo đời, trong đời theo thứ tự đi cây.
  const doiList = [...new Set(order.map((m) => m.doi))].sort((a, b) => a - b);
  const soCua = new Map<string, number>();
  let so = 0;
  for (const d of doiList) for (const m of order) if (m.doi === d) soCua.set(m.id, ++so);
  const ref = (m: Member | undefined | null): ThamChieu | null => (m ? { ten: m.ho_ten, so: soCua.get(m.id) ?? null } : null);

  const muc = (m: Member): MucNguoi => {
    const nhan: string[] = [];
    if (directGrandsonIds.has(m.id)) nhan.push('Đích tôn');
    else if (eldestSonIds.has(m.id)) nhan.push('Con trưởng');
    if (m.vai_tro === 'con_gai') nhan.push('Con gái');
    if (isLietSy(m)) nhan.push('Liệt sĩ');
    if (m.chua_xac_minh) nhan.push('Chưa xác minh');
    const parent = m.id_bo ? byId.get(m.id_bo) : undefined;
    const mother = m.id_me ? byId.get(m.id_me) : undefined;
    const loaiCon = m.vai_tro === 'vo_dau' ? '' : chuanLoaiCon(m.loai_con);
    const voChong: VoChong[] =
      m.vai_tro === 'con_gai'
        ? nam(m.thong_tin_chong)
          ? [{ ten: nam(m.thong_tin_chong), doiSong: '', mo: '', ghiChu: '' }]
          : []
        : (wives.get(m.id) ?? []).map((w) => ({
            ten: w.ho_ten,
            doiSong: chuDoiSong(w),
            mo: chuMo(opts.graves.get(w.id)),
            ghiChu: ghiChuIn(w.ghi_chu),
            ...(soVo.has(w.id) ? { so: soVo.get(w.id) } : {}),
            ...(chuanLoaiVo(w.loai_vo) ? { loai: LOAI_VO_INFO[chuanLoaiVo(w.loai_vo)].ngan.toLowerCase() } : {}),
          }));
    return {
      so: soCua.get(m.id) ?? 0,
      id: m.id,
      ten: m.ho_ten,
      tenKhac: nam(m.ten_khac),
      doi: m.doi,
      nhan,
      thuTu: m.thu_tu > 0 && parent ? `Con thứ ${m.thu_tu}` : '',
      cha: ref(parent),
      chaLaMe: parent?.vai_tro === 'con_gai',
      me: mother && mother.id !== parent?.id ? mother.ho_ten : '',
      meBa: soMe.has(m.id) ? tenBa(soMe.get(m.id)!) : '',
      doiSong: chuDoiSong(m),
      thongTin: thongTinCua(m),
      mo: chuMo(opts.graves.get(m.id)),
      voChong,
      nhanVoChong: m.vai_tro === 'con_gai' ? 'Chồng' : 'Vợ',
      loaiCon,
      boDe: coBoDe(loaiCon) && m.id_bo_de ? ref(byId.get(m.id_bo_de)) : null,
      conChoDi: (choDi.get(m.id) ?? []).map((k) => ({ ...ref(k)!, ghi: LOAI_CON_INFO[chuanLoaiCon(k.loai_con)].label.toLowerCase() })),
      con: (kids.get(m.id) ?? []).map((k) => {
        const l = chuanLoaiCon(k.loai_con);
        return l ? { ...ref(k)!, ghi: LOAI_CON_INFO[l].label.toLowerCase() } : ref(k)!;
      }),
      ghiChu: ghiChuIn(m.ghi_chu),
    };
  };

  const phaKy: DoiPhaKy[] = doiList.map((d) => ({
    doi: d,
    muc: order.filter((m) => m.doi === d).map(muc).sort((a, b) => a.so - b.so),
  }));

  const namSong = (m: Member) => {
    const b = /\b(1[5-9]\d{2}|20\d{2})\b/.exec(m.nam_sinh)?.[1] ?? '';
    const d = /\b(1[5-9]\d{2}|20\d{2})\b/.exec(m.ngay_mat)?.[1] ?? '';
    if (b && d) return `${b}–${d}`;
    if (b) return m.trang_thai === 'da_mat' ? `${b}–?` : `sinh ${b}`;
    return d ? `mất ${d}` : '';
  };
  const soDo: DongSoDo[] = outline.map(({ m, capDo }) => ({
    capDo,
    so: soCua.get(m.id) ?? 0,
    ten: m.ho_ten,
    nam: namSong(m),
    vo: (wives.get(m.id) ?? []).map((w) => w.ho_ten).join(', '),
  }));

  // Lịch giỗ: cả vợ; vợ trỏ về số mục của chồng.
  const lichGio: SachGiaPha['lichGio'] = [];
  let khongRoNgayGio = 0;
  const theoThang = new Map<number, DongLichGio[]>();
  for (const m of scope) {
    if (m.trang_thai !== 'da_mat') continue;
    const g = parseGioAm(m.ngay_gio_am);
    if (!g) {
      khongRoNgayGio++;
      continue;
    }
    const chong = m.vai_tro === 'vo_dau' ? byId.get(m.id_chong) : undefined;
    const dong: DongLichGio = chong
      ? { ngay: g.day, ten: m.ho_ten, phu: `vợ ông ${chong.ho_ten}`, so: soCua.get(chong.id) ?? null }
      : { ngay: g.day, ten: m.ho_ten, phu: `Đời ${m.doi}`, so: soCua.get(m.id) ?? null };
    const l = theoThang.get(g.month) ?? [];
    l.push(dong);
    theoThang.set(g.month, l);
  }
  for (let t = 1; t <= 12; t++) {
    const dong = (theoThang.get(t) ?? []).sort((a, b) => a.ngay - b.ngay || a.ten.localeCompare(b.ten, 'vi'));
    if (dong.length) lichGio.push({ thang: t, tenThang: `Tháng ${tenThangAm(t)}`, dong });
  }

  const soCuaNguoi = (m: Member) =>
    m.vai_tro === 'vo_dau' ? (soCua.get(m.id_chong) ?? null) : (soCua.get(m.id) ?? null);
  const moPhan = groupGravesByPlace(scope, opts.graves).map((g) => ({
    noi: g.place,
    dong: g.rows.map((r) => ({
      ten: r.member.ho_ten,
      so: soCuaNguoi(r.member),
      ghiChu: nam(r.grave.ghi_chu),
    })),
  }));

  const bangVang = buildBangVang(scope).map((g) => ({
    tieuDe: g.title,
    dong: g.entries.map((e) => ({ ten: e.member.ho_ten, so: soCuaNguoi(e.member), muc: e.items.join('; ') })),
  }));

  const root = opts.rootId ? byId.get(opts.rootId) : undefined;
  return {
    phamVi: root ? `Chi ${root.ho_ten} (Đời ${root.doi})` : 'Cả họ',
    laCaHo: !root,
    soNguoi: scope.length,
    doiTu: doiList[0] ?? 0,
    doiDen: doiList[doiList.length - 1] ?? 0,
    phaKy,
    soDo,
    lichGio,
    khongRoNgayGio,
    moPhan,
    bangVang,
  };
}

/** "[12]" hoặc "" để ghi số tham chiếu cạnh tên. */
export function soMuc(so: number | null | undefined): string {
  return so ? `[${so}]` : '';
}
