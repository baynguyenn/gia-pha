/**
 * Chuẩn bị một sự kiện của họ (giỗ Tổ, họp họ, Tết…): nhà nào báo về bao
 * nhiêu người, tính số mâm, phân công việc. Bảng event_rsvp, event_tasks,
 * cột family_events.nguoi_moi_mam; quyền giống các hàm mục 5.14 trong
 * supabase/schema.sql (database kiểm lại).
 */
import { eventDateLabel, loaiLabel, type AlbumViewer, type FamilyEvent } from './suKien';

export interface EventRsvp {
  id: string;
  event_id: string;
  /** Tài khoản tự báo; null = Admin, trưởng chi ghi hộ. */
  user_id: string | null;
  ten: string;
  member_id: string;
  nguoi_lon: number;
  tre_em: number;
  ghi_chu: string;
  ghi_boi: string;
  ghi_boi_uid: string;
  luc: string;
}

export interface EventTask {
  id: string;
  event_id: string;
  thu_tu: number;
  viec: string;
  phu_trach: string;
  ghi_chu: string;
  xong: boolean;
  sua_boi: string;
  sua_luc: string;
}

const str = (v: unknown) => (typeof v === 'string' ? v : '');
const int = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? Math.max(0, Math.round(v)) : 0);

export function toEventRsvp(row: Record<string, unknown>): EventRsvp {
  return {
    id: str(row.id),
    event_id: str(row.event_id),
    user_id: typeof row.user_id === 'string' && row.user_id ? row.user_id : null,
    ten: str(row.ten),
    member_id: str(row.member_id),
    nguoi_lon: int(row.nguoi_lon),
    tre_em: int(row.tre_em),
    ghi_chu: str(row.ghi_chu),
    ghi_boi: str(row.ghi_boi),
    ghi_boi_uid: str(row.ghi_boi_uid),
    luc: str(row.luc),
  };
}

export function toEventTask(row: Record<string, unknown>): EventTask {
  return {
    id: str(row.id),
    event_id: str(row.event_id),
    thu_tu: int(row.thu_tu),
    viec: str(row.viec),
    phu_trach: str(row.phu_trach),
    ghi_chu: str(row.ghi_chu),
    xong: row.xong === true,
    sua_boi: str(row.sua_boi),
    sua_luc: str(row.sua_luc),
  };
}

// ===== Khi nào hiện phần Chuẩn bị =====

/**
 * Sự kiện còn chuẩn bị được: không phải album tư liệu, và chưa qua quá 7
 * ngày (có ngày), hoặc chỉ có năm mà năm chưa qua. `today` 'YYYY-MM-DD'.
 */
export function eventPrepOpen(ev: Pick<FamilyEvent, 'loai' | 'ngay' | 'nam'>, today: string): boolean {
  if (ev.loai === 'tu_lieu') return false;
  if (ev.ngay) {
    const t = Date.parse(`${today}T00:00:00Z`);
    const d = Date.parse(`${ev.ngay}T00:00:00Z`);
    return Number.isFinite(t) && Number.isFinite(d) && d >= t - 7 * 86_400_000;
  }
  return ev.nam === null || ev.nam >= Number(today.slice(0, 4));
}

// ===== Quyền =====

export const canRsvp = (v: AlbumViewer): boolean => !v.isShared && v.role !== 'guest';

export const canRecordForOthers = (v: AlbumViewer): boolean =>
  !v.isShared && (v.role === 'admin' || v.role === 'truong_chi');

export const canAssignTasks = canRecordForOthers;

export const canManageRsvp = (r: EventRsvp, v: AlbumViewer): boolean => {
  if (v.isShared || v.role === 'guest') return false;
  if (v.role === 'admin') return true;
  if (v.uid !== '' && r.user_id === v.uid) return true;
  return (
    v.role === 'truong_chi' &&
    ((v.uid !== '' && r.ghi_boi_uid === v.uid) || (r.member_id !== '' && v.branchIds.has(r.member_id)))
  );
};

export const myRsvp = (rows: EventRsvp[], uid: string): EventRsvp | undefined =>
  uid ? rows.find((r) => r.user_id === uid) : undefined;

// ===== Số người, số mâm =====

export interface RsvpTotals {
  nha: number;
  lon: number;
  tre: number;
}

export function rsvpTotals(rows: EventRsvp[]): RsvpTotals {
  return rows.reduce((t, r) => ({ nha: t.nha + 1, lon: t.lon + r.nguoi_lon, tre: t.tre + r.tre_em }), {
    nha: 0,
    lon: 0,
    tre: 0,
  });
}

/** Số mâm: trẻ em tính nửa suất, làm tròn lên. 0 khi chưa ai báo. */
export function soMam(lon: number, tre: number, nguoiMoiMam: number): number {
  const n = Math.min(20, Math.max(2, Math.round(nguoiMoiMam) || 6));
  const suat = Math.max(0, lon) + Math.max(0, tre) / 2;
  return suat <= 0 ? 0 : Math.ceil(suat / n);
}

export const MAM_CHOICES: readonly number[] = [4, 5, 6, 8, 10, 12];

/** Kiểm số người trước khi gửi. '' = được. */
export function rsvpCountError(lon: number, tre: number, allowZero: boolean): string {
  if (!Number.isInteger(lon) || !Number.isInteger(tre) || lon < 0 || tre < 0) return 'Số người phải là số từ 0 trở lên.';
  if (lon > 500 || tre > 500) return 'Mỗi ô tối đa 500 người.';
  if (!allowZero && lon + tre === 0) return 'Hãy ghi ít nhất 1 người.';
  return '';
}

// ===== Việc mẫu =====

export const VIEC_MAU: readonly string[] = [
  'Quét dọn, sửa sang nhà thờ họ',
  'Sắm lễ: hương, hoa, nến, trầu cau, rượu, vàng mã',
  'Làm cỗ (hoặc đặt cỗ)',
  'Chủ tế, đọc văn khấn',
  'Đón khách, ghi sổ công đức',
  'Thu quỹ, ghi sổ quỹ họ',
  'Bàn ghế, rạp, loa đài',
  'Chụp ảnh, đưa ảnh lên Album',
  'Dọn dẹp sau lễ',
];

const fold = (s: string) =>
  s
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .toLowerCase()
    .trim();

/** Việc mẫu chưa có trong danh sách (so không dấu). */
export function missingTemplateTasks(tasks: Pick<EventTask, 'viec'>[]): string[] {
  const have = new Set(tasks.map((t) => fold(t.viec)));
  return VIEC_MAU.filter((v) => !have.has(fold(v)));
}

export const sortTasks = (tasks: EventTask[]): EventTask[] =>
  [...tasks].sort((a, b) => a.thu_tu - b.thu_tu || a.viec.localeCompare(b.viec, 'vi'));

// ===== Chép gửi Zalo =====

function eventHead(ev: FamilyEvent): string[] {
  const lines = [`${loaiLabel(ev.loai).toUpperCase()}: ${ev.ten}`];
  const date = eventDateLabel(ev);
  if (date) lines.push(`Ngày: ${date}`);
  if (ev.dia_diem) lines.push(`Tại: ${ev.dia_diem}`);
  return lines;
}

/** Thư mời báo số người. */
export function inviteText(ev: FamilyEvent, tenHo: string): string {
  const ho = tenHo.trim() ? `họ ${tenHo.trim()}` : 'họ';
  return [
    `Kính mời con cháu ${ho}`,
    ...eventHead(ev),
    '',
    'Nhà nào về dự, xin vào trang gia phả, mục "Sự kiện & Album", mở sự kiện này và báo số người (người lớn, trẻ em) để ban tổ chức lo cỗ cho đủ. Nhà không dùng điện thoại thì báo trưởng chi ghi hộ.',
  ].join('\n');
}

/** Bảng phân công và số người đã báo. */
export function assignmentText(ev: FamilyEvent, tasks: EventTask[], totals: RsvpTotals): string {
  const lines = [...eventHead(ev), ''];
  if (totals.nha > 0) {
    const mam = soMam(totals.lon, totals.tre, ev.nguoi_moi_mam);
    lines.push(
      `Đã báo về: ${totals.nha} nhà, ${totals.lon} người lớn${totals.tre ? `, ${totals.tre} trẻ em` : ''}. Dự kiến ${mam} mâm (${ev.nguoi_moi_mam} người một mâm).`,
      '',
    );
  }
  const list = sortTasks(tasks);
  if (list.length > 0) {
    lines.push('PHÂN CÔNG:');
    list.forEach((t, i) => {
      const who = t.phu_trach ? `: ${t.phu_trach}` : ': (chưa có người)';
      lines.push(`${i + 1}. ${t.viec}${who}${t.ghi_chu ? ` (${t.ghi_chu})` : ''}${t.xong ? ' ✓' : ''}`);
    });
  }
  return lines.join('\n').trim();
}

/** Câu lỗi tiếng Việt từ lỗi database (database viết không dấu). */
export function prepErrorMessage(raw: string): string {
  const rules: [RegExp, string][] = [
    [/Chua dang nhap/i, 'Bạn cần đăng nhập.'],
    [/Tai khoan dung chung khong bao/i, 'Tài khoản dùng chung không báo số người được. Nhờ trưởng chi ghi hộ.'],
    [/khong nhan bao so nguoi|khong nhan phan cong/i, 'Album tư liệu không có phần chuẩn bị.'],
    [/So nguoi khong hop le/i, 'Số người chưa đúng (mỗi ô 0–500, ít nhất 1 người).'],
    [/Ten hoac ghi chu dai/i, 'Tên hoặc ghi chú dài quá.'],
    [/Chi Admin hoac truong chi ghi ho/i, 'Chỉ Admin hoặc trưởng chi ghi hộ được.'],
    [/khong duoc sua dong|khong duoc xoa dong/i, 'Bạn không được sửa dòng này.'],
    [/Phai ghi ten nha/i, 'Hãy ghi tên nhà (vd: Nhà ông Hai).'],
    [/Khong co nguoi nay/i, 'Không tìm thấy người này trên cây.'],
    [/khong thuoc chi/i, 'Người này không thuộc chi của bạn.'],
    [/1000 dong/i, 'Sự kiện đã có 1000 dòng báo số người.'],
    [/duoc phan cong/i, 'Chỉ Admin hoặc trưởng chi phân công việc.'],
    [/Phai ghi ten viec/i, 'Hãy ghi tên việc.'],
    [/Ten viec, nguoi phu trach/i, 'Tên việc, người phụ trách hoặc ghi chú dài quá.'],
    [/toi da 100 viec/i, 'Mỗi sự kiện tối đa 100 việc.'],
    [/Khong co viec nay/i, 'Việc này không còn (có thể vừa bị xóa).'],
    [/doi so nguoi mot mam/i, 'Chỉ Admin hoặc trưởng chi đổi số người một mâm.'],
    [/mot mam phai tu/i, 'Số người một mâm phải từ 2 đến 20.'],
    [/Khong co su kien nay/i, 'Sự kiện này không còn.'],
  ];
  for (const [re, msg] of rules) if (re.test(raw)) return msg;
  if (/event_rsvp|event_tasks|nguoi_moi_mam|rsvp_family_event|save_event_task|set_event_meal_size|function .* does not exist|schema cache/i.test(raw)) {
    return 'Máy chủ chưa có phần Chuẩn bị sự kiện. Admin cần chạy lại supabase/schema.sql trên Supabase.';
  }
  return raw || 'Chưa lưu được, vui lòng thử lại.';
}
