/**
 * Mã VietQR (chuẩn EMVCo / NAPAS) để người đóng quét và chuyển khoản vào quỹ họ.
 * Hàm thuần, không phụ thuộc gói ngoài (ngoài textSearch.ts để bỏ dấu).
 */
import { foldVietnamese } from './textSearch';

export interface NganHang {
  bin: string;
  ma: string;
  ten: string;
}

/** Danh sách ngân hàng hỗ trợ (mã BIN theo NAPAS). */
export const NGAN_HANG: NganHang[] = [
  { bin: '970436', ma: 'VCB', ten: 'Vietcombank' },
  { bin: '970415', ma: 'ICB', ten: 'VietinBank' },
  { bin: '970418', ma: 'BIDV', ten: 'BIDV' },
  { bin: '970405', ma: 'VBA', ten: 'Agribank' },
  { bin: '970407', ma: 'TCB', ten: 'Techcombank' },
  { bin: '970422', ma: 'MB', ten: 'MB Bank' },
  { bin: '970416', ma: 'ACB', ten: 'ACB' },
  { bin: '970432', ma: 'VPB', ten: 'VPBank' },
  { bin: '970423', ma: 'TPB', ten: 'TPBank' },
  { bin: '970403', ma: 'STB', ten: 'Sacombank' },
  { bin: '970437', ma: 'HDB', ten: 'HDBank' },
  { bin: '970441', ma: 'VIB', ten: 'VIB' },
  { bin: '970443', ma: 'SHB', ten: 'SHB' },
  { bin: '970431', ma: 'EIB', ten: 'Eximbank' },
  { bin: '970426', ma: 'MSB', ten: 'MSB' },
  { bin: '970440', ma: 'SEAB', ten: 'SeABank' },
  { bin: '970448', ma: 'OCB', ten: 'OCB' },
  { bin: '970449', ma: 'LPB', ten: 'LPBank' },
  { bin: '970428', ma: 'NAB', ten: 'Nam A Bank' },
  { bin: '970409', ma: 'BAB', ten: 'Bac A Bank' },
  { bin: '970425', ma: 'ABB', ten: 'ABBANK' },
  { bin: '970427', ma: 'VAB', ten: 'VietABank' },
  { bin: '970438', ma: 'BVB', ten: 'BaoViet Bank' },
  { bin: '970452', ma: 'KLB', ten: 'KienlongBank' },
  { bin: '970412', ma: 'PVCB', ten: 'PVcomBank' },
  { bin: '970419', ma: 'NCB', ten: 'NCB' },
  { bin: '970400', ma: 'SGICB', ten: 'Saigonbank' },
  { bin: '970406', ma: 'DOB', ten: 'DongA Bank' },
  { bin: '970408', ma: 'GPB', ten: 'GPBank' },
  { bin: '970430', ma: 'PGB', ten: 'PGBank' },
  { bin: '970433', ma: 'VIETBANK', ten: 'VietBank' },
  { bin: '970454', ma: 'VCCB', ten: 'BVBank (Bản Việt)' },
  { bin: '970446', ma: 'COOPBANK', ten: 'Co-opBank' },
  { bin: '970429', ma: 'SCB', ten: 'SCB' },
  { bin: '970414', ma: 'OCEANBANK', ten: 'MBV (OceanBank)' },
  { bin: '970444', ma: 'CBB', ten: 'CBBank' },
  { bin: '970424', ma: 'SHBVN', ten: 'Shinhan Bank' },
  { bin: '970410', ma: 'SCVN', ten: 'Standard Chartered' },
  { bin: '970458', ma: 'UOB', ten: 'UOB' },
  { bin: '970457', ma: 'WVN', ten: 'Woori Bank' },
  { bin: '970439', ma: 'PBVN', ten: 'Public Bank' },
  { bin: '458761', ma: 'HSBC', ten: 'HSBC' },
  { bin: '970434', ma: 'IVB', ten: 'Indovina Bank' },
  { bin: '970421', ma: 'VRB', ten: 'VRB' },
  { bin: '970442', ma: 'HLBVN', ten: 'Hong Leong Bank' },
];

export function timNganHang(bin: string): NganHang | undefined {
  return NGAN_HANG.find((n) => n.bin === bin);
}

/** CRC-16/CCITT-FALSE (poly 0x1021, init 0xFFFF); trả 4 ký tự hex HOA. */
export function crc16Ccitt(s: string): string {
  let crc = 0xffff;
  for (let i = 0; i < s.length; i++) {
    crc ^= (s.charCodeAt(i) & 0xff) << 8;
    for (let b = 0; b < 8; b++) {
      crc = crc & 0x8000 ? ((crc << 1) ^ 0x1021) & 0xffff : (crc << 1) & 0xffff;
    }
  }
  return crc.toString(16).toUpperCase().padStart(4, '0');
}

/** Bỏ dấu, viết HOA, chỉ giữ A-Z 0-9 và khoảng trắng, gộp khoảng trắng, tối đa 25 ký tự. */
export function chuanHoaNoiDungCk(s: string): string {
  return foldVietnamese(s)
    .toUpperCase()
    .replace(/[^A-Z0-9 ]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 25)
    .trim();
}

function pad4(n: number): string {
  return String(n).padStart(4, '0');
}

/** Nội dung chuyển khoản: "GH27 0042" (mã chi 4 chữ số); không có mã người thì chỉ mã cúng giỗ. */
export function noiDungCk(maCk: string, ma: number | null): string {
  return ma === null ? maCk : `${maCk} ${pad4(ma)}`;
}

/** Đọc mã người (4–5 chữ số) đi sau mã chuyển khoản trong nội dung sao kê; không thấy → null. */
export function docMaTuNoiDung(text: string, maCk: string): number | null {
  const ck = foldVietnamese(maCk).toUpperCase().replace(/\s+/g, ' ').trim();
  if (!ck) return null;
  const t = foldVietnamese(text).toUpperCase();
  const re = new RegExp(
    `(?<![A-Z0-9])${ck.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}[ \\t.\\-_:]*(\\d{4,5})(?!\\d)`,
    'g',
  );
  const m = re.exec(t);
  return m ? parseInt(m[1], 10) : null;
}

/** '' nếu hợp lệ, ngược lại là câu lỗi tiếng Việt. */
export function kiemTaiKhoan(bin: string, soTaiKhoan: string): string {
  if (!/^\d{6}$/.test(bin)) return 'Mã ngân hàng (BIN) phải đúng 6 chữ số';
  if (!/^[A-Za-z0-9]{1,19}$/.test(soTaiKhoan)) return 'Số tài khoản phải gồm 1–19 ký tự chữ hoặc số';
  return '';
}

function tlv(id: string, value: string): string {
  return id + String(value.length).padStart(2, '0') + value;
}

/** Chuỗi EMVCo theo VietQR (NAPAS) để vẽ thành mã QR. */
export function taoVietQr(x: { bin: string; soTaiKhoan: string; soTien?: number; noiDung?: string }): string {
  const loi = kiemTaiKhoan(x.bin, x.soTaiKhoan);
  if (loi) throw new Error(loi);
  const soTien = x.soTien ?? 0;
  if (!Number.isInteger(soTien) || soTien < 0 || soTien > 999999999999) {
    throw new Error('Số tiền phải là số nguyên không âm, tối đa 999.999.999.999');
  }
  const nd = chuanHoaNoiDungCk(x.noiDung ?? '');
  let s = tlv('00', '01') + tlv('01', soTien > 0 ? '12' : '11');
  s += tlv(
    '38',
    tlv('00', 'A000000727') + tlv('01', tlv('00', x.bin) + tlv('01', x.soTaiKhoan)) + tlv('02', 'QRIBFTTA'),
  );
  s += tlv('53', '704');
  if (soTien > 0) s += tlv('54', String(Math.round(soTien)));
  s += tlv('58', 'VN');
  if (nd) s += tlv('62', tlv('08', nd));
  s += '6304';
  return s + crc16Ccitt(s);
}
