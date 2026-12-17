// Lịch các ngày cúng trong năm (17/12/2026): Rằm, mùng Một hằng tháng và các
// lễ tiết, ngày Tết theo âm lịch, tiết Thanh minh (theo tiết khí), ngày giỗ
// Tổ dòng họ. Quy đổi dương lịch bằng lunar.ts; mỗi ngày gắn sẵn bài văn
// khấn phù hợp (vanKhan.ts).
import { lunarToSolar, parseGioAm, solarToLunar } from './lunar';
import { tenNgayAm, tenThangAm, type VanKhanId } from './vanKhan';

export type NgayCungKind = 'hang-thang' | 'le-tiet' | 'tet' | 'dong-ho';

export interface NgayCung {
  /** Khóa duy nhất trong danh sách (dùng làm key). */
  key: string;
  name: string;
  note: string;
  kind: NgayCungKind;
  solarDate: Date;
  lunar: { day: number; month: number; leap: boolean };
  /** Số ngày còn lại tính từ hôm nay (0 = hôm nay). */
  daysLeft: number;
  vanKhan?: VanKhanId;
  /** Chữ điền vào ô "Dịp lễ" của bài khấn. */
  dip?: string;
  memberId?: string;
}

interface YearlyRule {
  id: string;
  day: number;
  month: number;
  name: string;
  note: string;
  kind: NgayCungKind;
  vanKhan?: VanKhanId;
  dip?: string;
}

const YEARLY: YearlyRule[] = [
  { id: 'tet', day: 1, month: 1, name: 'Tết Nguyên đán (mùng Một)', note: 'Cúng gia tiên sáng mùng Một và các ngày Tết.', kind: 'tet', vanKhan: 'mung-mot-tet' },
  { id: 'hoa-vang', day: 3, month: 1, name: 'Lễ hóa vàng', note: 'Tiễn Tổ tiên sau Tết; nhiều nhà làm mùng 3 hoặc mùng 4.', kind: 'tet', vanKhan: 'hoa-vang' },
  { id: 'nguyen-tieu', day: 15, month: 1, name: 'Rằm tháng Giêng (Tết Nguyên tiêu)', note: 'Rằm lớn đầu năm.', kind: 'le-tiet', vanKhan: 'le-tiet', dip: 'Rằm tháng Giêng (Tết Nguyên tiêu)' },
  { id: 'han-thuc', day: 3, month: 3, name: 'Tết Hàn thực', note: 'Tết bánh trôi, bánh chay.', kind: 'le-tiet', vanKhan: 'le-tiet', dip: 'Hàn thực (mùng 3 tháng Ba)' },
  { id: 'hung-vuong', day: 10, month: 3, name: 'Giỗ Tổ Hùng Vương', note: 'Ngày lễ chung của cả nước.', kind: 'le-tiet' },
  { id: 'doan-ngo', day: 5, month: 5, name: 'Tết Đoan Ngọ', note: 'Tết diệt sâu bọ, mùng 5 tháng Năm.', kind: 'le-tiet', vanKhan: 'le-tiet', dip: 'Đoan Ngọ (mùng 5 tháng Năm)' },
  { id: 'vu-lan', day: 15, month: 7, name: 'Rằm tháng Bảy (lễ Vu Lan)', note: 'Lễ Vu Lan báo hiếu, cúng gia tiên.', kind: 'le-tiet', vanKhan: 'le-tiet', dip: 'Rằm tháng Bảy (lễ Vu Lan)' },
  { id: 'trung-thu', day: 15, month: 8, name: 'Tết Trung thu', note: 'Rằm tháng Tám.', kind: 'le-tiet', vanKhan: 'le-tiet', dip: 'Trung thu (Rằm tháng Tám)' },
  { id: 'ha-nguyen', day: 15, month: 10, name: 'Rằm tháng Mười (Tết Hạ nguyên)', note: 'Rằm cuối năm, nhiều nơi cúng cơm mới.', kind: 'le-tiet', vanKhan: 'le-tiet', dip: 'Rằm tháng Mười (Tết Hạ nguyên)' },
  { id: 'ong-tao', day: 23, month: 12, name: 'Tiễn ông Công ông Táo', note: 'Cúng trước giờ Ngọ (trước 13 giờ).', kind: 'tet', vanKhan: 'ong-tao' },
];

/** Ngày lễ trùng ngày (tháng/ngày) với Rằm, mùng Một nên không lặp dòng "hằng tháng". */
const YEARLY_ON_RAM_MUNG_MOT = new Set(['1/1', '15/1', '15/7', '15/8', '15/10']);

const DAY_MS = 86400000;
const atMidnight = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate());
const dateOf = (s: { day: number; month: number; year: number }) => new Date(s.year, s.month - 1, s.day);

/** Kinh độ mặt trời (độ, 0–360) tại thời điểm `ms` (mili giây UTC). */
function sunLongitudeDeg(ms: number): number {
  const jd = ms / DAY_MS + 2440587.5;
  const T = (jd - 2451545.0) / 36525;
  const T2 = T * T;
  const dr = Math.PI / 180;
  const M = 357.5291 + 35999.0503 * T - 0.0001559 * T2 - 0.00000048 * T * T2;
  const L0 = 280.46645 + 36000.76983 * T + 0.0003032 * T2;
  let DL = (1.9146 - 0.004817 * T - 0.000014 * T2) * Math.sin(dr * M);
  DL += (0.019993 - 0.000101 * T) * Math.sin(dr * 2 * M) + 0.00029 * Math.sin(dr * 3 * M);
  const L = (L0 + DL) % 360;
  return L < 0 ? L + 360 : L;
}

/**
 * Ngày Thanh minh năm `year` (dương lịch): ngày theo giờ Việt Nam mà mặt trời
 * đi qua kinh độ 15° (thường 4 hoặc 5/4).
 */
export function thanhMinhDate(year: number): Date {
  const vnMidnightUtc = (d: number) => Date.UTC(year, 3, d) - 7 * 3600 * 1000;
  for (let d = 1; d <= 10; d += 1) {
    if (sunLongitudeDeg(vnMidnightUtc(d + 1)) >= 15 && sunLongitudeDeg(vnMidnightUtc(d)) < 15) {
      return new Date(year, 3, d);
    }
  }
  return new Date(year, 3, 5);
}

/**
 * Các ngày cúng từ hôm nay tới `days` ngày sau (mặc định một năm), xếp theo
 * ngày. `gioTo` (tùy chọn): người làm giỗ Tổ dòng họ (thường là Cụ Tổ) có ngày
 * giỗ âm lịch đọc được thì thêm dòng giỗ Tổ.
 */
export function ngayCungSapToi(
  today: Date = new Date(),
  options: { days?: number; gioTo?: { id: string; ngay_gio_am: string; tenHo?: string } | null } = {},
): NgayCung[] {
  const days = options.days ?? 365;
  const start = atMidnight(today);
  const end = start.getTime() + days * DAY_MS;
  const lunarNow = solarToLunar(start.getDate(), start.getMonth() + 1, start.getFullYear());
  const out: NgayCung[] = [];
  const push = (item: Omit<NgayCung, 'daysLeft' | 'lunar'> & { lunar?: NgayCung['lunar'] }) => {
    const t = item.solarDate.getTime();
    if (t < start.getTime() || t > end) return;
    const lunar =
      item.lunar ??
      (() => {
        const l = solarToLunar(item.solarDate.getDate(), item.solarDate.getMonth() + 1, item.solarDate.getFullYear());
        return { day: l.day, month: l.month, leap: l.leap };
      })();
    out.push({ ...item, lunar, daysLeft: Math.round((t - start.getTime()) / DAY_MS) });
  };

  for (const ly of [lunarNow.year - 1, lunarNow.year, lunarNow.year + 1]) {
    // Rằm, mùng Một hằng tháng (cả tháng nhuận).
    for (let month = 1; month <= 12; month += 1) {
      for (const leap of [false, true]) {
        for (const day of [1, 15]) {
          if (!leap && YEARLY_ON_RAM_MUNG_MOT.has(`${day}/${month}`)) continue;
          const s = lunarToSolar(day, month, ly, leap);
          if (!s) continue;
          const thang = `tháng ${tenThangAm(month)}${leap ? ' nhuận' : ''}`;
          push({
            key: `${ly}-${month}${leap ? 'n' : ''}-${day}`,
            name: day === 15 ? `Rằm ${thang}` : `Mùng Một ${thang}`,
            note: day === 15 ? 'Cúng gia tiên, Thần linh ngày Rằm.' : 'Cúng gia tiên, Thần linh đầu tháng.',
            kind: 'hang-thang',
            solarDate: dateOf(s),
            lunar: { day, month, leap },
            vanKhan: 'ram-mung-mot',
            dip: day === 15 ? 'Rằm' : 'mùng Một đầu tháng',
          });
        }
      }
    }
    // Lễ tiết, ngày Tết cố định theo âm lịch.
    for (const r of YEARLY) {
      const s = lunarToSolar(r.day, r.month, ly);
      if (!s) continue;
      push({
        key: `${ly}-${r.id}`,
        name: r.name,
        note: r.note,
        kind: r.kind,
        solarDate: dateOf(s),
        lunar: { day: r.day, month: r.month, leap: false },
        vanKhan: r.vanKhan,
        dip: r.dip,
      });
    }
    // Ngày cuối năm âm (29 hoặc 30 tháng Chạp): tất niên, giao thừa.
    const tetNext = lunarToSolar(1, 1, ly + 1);
    if (tetNext) {
      const lastDay = new Date(tetNext.year, tetNext.month - 1, tetNext.day - 1);
      push({
        key: `${ly}-tat-nien`,
        name: 'Tất niên (chiều cuối năm)',
        note: 'Mời Tổ tiên về ăn Tết cùng con cháu.',
        kind: 'tet',
        solarDate: lastDay,
        vanKhan: 'tat-nien',
      });
      push({
        key: `${ly}-giao-thua`,
        name: 'Giao thừa (đêm cuối năm)',
        note: 'Lễ ngoài trời đúng giờ Giao thừa, rồi lễ gia tiên trong nhà.',
        kind: 'tet',
        solarDate: lastDay,
        vanKhan: 'giao-thua',
      });
    }
    // Giỗ Tổ dòng họ.
    const gio = options.gioTo ? parseGioAm(options.gioTo.ngay_gio_am) : null;
    if (gio && options.gioTo) {
      let s = lunarToSolar(gio.day, gio.month, ly);
      if (!s && gio.day === 30) s = lunarToSolar(29, gio.month, ly);
      if (s) {
        const ho = options.gioTo.tenHo ? ` họ ${options.gioTo.tenHo}` : '';
        push({
          key: `${ly}-gio-to`,
          name: `Giỗ Tổ${ho}`,
          note: 'Ngày giỗ cụ Thủy tổ, làm lễ ở nhà thờ họ.',
          kind: 'dong-ho',
          solarDate: dateOf(s),
          vanKhan: 'gio-to-ho',
          memberId: options.gioTo.id,
        });
      }
    }
  }
  // Tiết Thanh minh (theo tiết khí, không theo âm lịch).
  for (const y of [start.getFullYear(), start.getFullYear() + 1]) {
    push({
      key: `${y}-thanh-minh`,
      name: 'Tiết Thanh minh (tảo mộ)',
      note: 'Tính theo tiết khí nên rơi vào 4 hoặc 5/4 dương lịch; con cháu đi thăm, sửa sang mộ phần.',
      kind: 'le-tiet',
      solarDate: thanhMinhDate(y),
      vanKhan: 'tao-mo',
      dip: 'Thanh minh',
    });
  }
  const order = (k: string) => (k.endsWith('tat-nien') ? 0 : k.endsWith('giao-thua') ? 1 : 0.5);
  return out.sort(
    (a, b) => a.solarDate.getTime() - b.solarDate.getTime() || order(a.key) - order(b.key),
  );
}

/** "Rằm/7", "mùng 5/5" — ngày âm gọn cho ô ngày. */
export function ngayAmNgan(l: { day: number; month: number; leap: boolean }): string {
  return `${tenNgayAm(l.day)}/${l.month}${l.leap ? ' nhuận' : ''}`;
}
