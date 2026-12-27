import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import rawBundledCsv from '../../data/gia-pha-mau.csv?raw';
import type { Session } from '@supabase/supabase-js';
import { fetchGoogleLoginEnabled, isSupabaseConfigured, supabase } from '../lib/supabase';
import { loginEmailFor, missingLoginEmailVar } from '../lib/loginAccounts';
import { chunk, fetchAllRows, MEMBER_PUBLIC_COLUMNS } from '../lib/dbRead';
import { chuanLoaiCon } from '../utils/loaiCon';
import { chuanLoaiVo } from '../utils/nhieuVo';
import {
  authErrorFromUrl,
  authRedirectUrl,
  friendlyAuthError,
  friendlyPermissionError,
  isMissingAccountRpc,
  isMissingRpc,
  isNetworkError,
  isValidEmail,
  LOGIN_NAME_RE,
  normalizeAccount,
  normalizeAccountRow,
  normalizeLoginName,
  uiRoleFromEffective,
  uiRoleFromLegacy,
} from '../lib/account';
import {
  AccountInfo,
  AccountListItem,
  AccountRole,
  AppSettings,
  CSV_COLUMNS,
  ChangeContext,
  ChangeSource,
  CsvColumnKey,
  FieldDelta,
  Member,
  MemberChange,
  MemberConfirmation,
  MemberMedia,
  MemberStory,
  PendingRequest,
  UndoAction,
  UserRole,
  XacNhanStatus,
} from '../types/genealogy';
import { parseMembersCsv } from '../utils/csv';
import {
  CHANGE_CONTEXT_COLUMNS,
  isMissingChangeContextColumnError,
  isMissingMemberChangesTableError,
  loadEditorName,
  makeChangeContext,
  newBatchId,
  saveEditorName,
  changeContextColumns,
} from '../utils/changeLog';
import { planSiblingOrder, reassignThuTuByAge, syncSpouseNoteName, canonicalWifeOfNote, canonicalSpouseLabelNote } from '../utils/genealogyRules';
import { undoOpsFromDiff, type UndoOps } from '../utils/hoanTac';
import { neutralizeBypassMarker } from '../utils/dataRules.mjs';
import { buildMemberFromChanges, normalizeMemberRow } from '../utils/memberRow';
import { motherConfirmRows } from '../utils/motherProposal';
import { branchMemberIds, requestInBranch } from '../utils/branchScope';
import {
  clearContacts,
  contactIdsToFetch,
  contactVisibleIds,
  fillUnloadedContact,
  mergeNewlyVisibleContacts,
  type ContactMap,
} from '../utils/lienHe';
import { accentInsensitivePattern, queryWords } from '../utils/search';
import { chuanLeHo, moTaLeHo } from '../utils/honNhan';
import type { SelectedWritePlan } from '../utils/diffCompare';
import { compressImage, deleteMediaFile, resolveMediaUrls, signedMediaUrl, storagePathFromUrl, uploadMediaFile } from '../utils/media';
import {
  confirmBoi,
  disputesForMember,
  evaluateConfirmationState,
  hasEarlierPendingRequest,
  isCreateRequest,
  LY_DO_SUA_SAU_XAC_NHAN,
  revokeBoi,
  untickIfEditedAfterConfirm,
} from '../utils/confirmation';
import {
  type GioRemindMoc,
  loadGioRemindMocs,
  loadGioSelected,
  normalizeGioMocs,
  saveGioRemindMocs,
  saveGioSelected,
} from '../utils/gioReminder';

// Khóa localStorage của bản mẫu.
const LS_MEMBERS_KEY = 'gia_pha_mau_members_v3';
const LS_REQUESTS_KEY = 'gia_pha_mau_requests_v3';
const LS_SETTINGS_KEY = 'gia_pha_mau_settings_v2';
const LS_ROLE_KEY = 'gia_pha_mau_role_v1';

const DEFAULT_SETTINGS: AppSettings = {
  id: 'default',
  reminder_email: '',
  reminder_days_before: 7,
  // Bản chạy thử (chưa nối máy chủ) dùng họ "MẪU". Gia phả thật để trống
  // cho tới khi Admin đặt tên họ; bản in khi đó lấy họ của Cụ Tổ.
  ten_ho: isSupabaseConfigured ? '' : 'MẪU',
  cau_doi_trai: 'Phúc Đức Tổ Tiên Gieo Trồng Từ Kiếp Trước',
  cau_doi_phai: 'Nhân Tâm Con Cháu Bồi Đắp Mãi Về Sau',
};

/** Chuẩn hóa 1 hàng app_settings (từ Supabase / localStorage / realtime). */
function normalizeSettings(row: any): AppSettings {
  const days = Number(row?.reminder_days_before);
  return {
    id: 'default',
    reminder_email: typeof row?.reminder_email === 'string' ? row.reminder_email : '',
    reminder_days_before: Number.isFinite(days) ? Math.min(30, Math.max(0, Math.round(days))) : 7,
    ten_ho: typeof row?.ten_ho === 'string' ? row.ten_ho : DEFAULT_SETTINGS.ten_ho,
    cau_doi_trai: typeof row?.cau_doi_trai === 'string' ? row.cau_doi_trai : 'Phúc Đức Tổ Tiên Gieo Trồng Từ Kiếp Trước',
    cau_doi_phai: typeof row?.cau_doi_phai === 'string' ? row.cau_doi_phai : 'Nhân Tâm Con Cháu Bồi Đắp Mãi Về Sau',
    // Chỉ giữ khóa khi database đã có cột: lưu cài đặt khác không gửi cột lạ.
    ...(row && typeof row === 'object' && 'le_ho_doi' in row ? { le_ho_doi: chuanLeHo(row.le_ho_doi) } : {}),
    updated_at: row?.updated_at,
  };
}

function normalizeMediaRow(row: any): MemberMedia {
  return {
    id: String(row.id ?? ''),
    member_id: String(row.member_id ?? ''),
    kind: ['avatar', 'photo', 'audio'].includes(row.kind) ? row.kind : 'photo',
    url: String(row.url ?? ''),
    caption: String(row.caption ?? ''),
    created_at: String(row.created_at ?? ''),
  };
}

function normalizeStoryRow(row: any): MemberStory {
  return {
    id: String(row.id ?? ''),
    member_id: String(row.member_id ?? ''),
    title: String(row.title ?? ''),
    content: String(row.content ?? ''),
    audio_url: String(row.audio_url ?? ''),
    created_at: String(row.created_at ?? ''),
  };
}

/**
 * Hàng members để gửi lên máy chủ. `withContact = false`: không gửi SĐT và
 * địa chỉ (người sửa không được xem hai ô này) — máy chủ khi đó giữ nguyên
 * giá trị đang có thay vì xóa trắng.
 */
function stripToDbMember(m: Member, ctx?: ChangeContext, withContact = true) {
  return {
    id: m.id,
    ho_ten: m.ho_ten,
    ten_khac: m.ten_khac ?? '',
    vai_tro: m.vai_tro,
    gioi_tinh: m.gioi_tinh,
    doi: Number(m.doi) || 1,
    id_bo: m.id_bo ?? '',
    id_chong: m.id_chong ?? '',
    thu_tu: Number(m.thu_tu) || 1,
    trang_thai: m.trang_thai,
    nam_sinh: m.nam_sinh ?? '',
    ngay_mat: m.ngay_mat ?? '',
    ngay_gio_am: m.ngay_gio_am ?? '',
    thong_tin_chong: m.thong_tin_chong ?? '',
    nghe_nghiep: m.nghe_nghiep ?? '',
    noi_cong_tac: m.noi_cong_tac ?? '',
    hoc_vi: m.hoc_vi ?? '',
    hoc_ham: m.hoc_ham ?? '',
    giai_thuong: m.giai_thuong ?? '',
    ...(withContact
      ? { so_dien_thoai: m.so_dien_thoai ?? '', dia_chi: m.dia_chi ?? '' }
      : {}),
    ghi_chu: m.ghi_chu ?? '',
    chua_xac_minh: m.chua_xac_minh === true,
    id_me: m.id_me ?? '',
    loai_con: chuanLoaiCon(m.loai_con),
    id_bo_de: m.id_bo_de ?? '',
    loai_vo: chuanLoaiVo(m.loai_vo),
    xac_nhan: m.xac_nhan ?? 'chua',
    xac_nhan_boi: m.xac_nhan_boi ?? '',
    xac_nhan_luc: m.xac_nhan_luc ?? null,
    version: Math.max(1, Number(m.version) || 1),
    updated_at: new Date().toISOString(),
    // Ngữ cảnh nhật ký sửa: trigger chép sang member_changes.
    ...(ctx ? changeContextColumns(ctx) : {}),
  };
}

/** Câu báo cho Admin khi database còn ở bản cũ, thiếu hàm / bảng / cột mới. */
export const SCHEMA_OUTDATED_MSG =
  'Máy chủ gia phả chưa được cập nhật nên chưa làm được việc này. Hãy báo Admin (trưởng họ). Admin: chạy lại tệp supabase/schema.sql trong Supabase, mục SQL Editor.';

const LOCAL_TRIAL_MSG = 'Bản chạy thử trên máy chưa nối máy chủ nên chưa dùng được phần này.';

export const XAC_NHAN_NOT_ACTIVATED_MSG =
  'Phần xác nhận thông tin chưa bật trên máy chủ. Hãy báo Admin (trưởng họ). Admin: chạy lại tệp supabase/schema.sql trong Supabase.';

/**
 * Cách máy chủ trả SĐT / địa chỉ: 'rpc' = bản mới, đọc qua member_contacts()
 * theo vai trò; 'legacy' = database bản cũ, ai đăng nhập cũng đọc thẳng được;
 * 'unknown' = chưa tải được.
 */
type ContactMode = 'unknown' | 'rpc' | 'legacy';

/** Đọc hết bảng members (các cột công khai), sắp theo đời rồi mã. */
async function fetchMemberRows() {
  const client = supabase;
  if (!client) return { data: [] as any[], error: null };
  const run = (cols: string) =>
    fetchAllRows<any>((from, to) =>
      client
        .from('members')
        .select(cols, { count: 'exact' })
        .order('doi', { ascending: true })
        .order('id', { ascending: true })
        .range(from, to) as any,
    );
  const missingColumn = (e: { code?: string; message: string } | null) =>
    Boolean(e && (e.code === '42703' || e.code === 'PGRST204' || /column .* does not exist/i.test(e.message)));
  const res = await run(MEMBER_PUBLIC_COLUMNS);
  if (!missingColumn(res.error)) return res;
  // Database chưa chạy lại schema.sql nên chưa có cột loai_vo (20261226):
  // đọc các cột còn lại, coi như chưa ghi vợ kế / vợ lẽ.
  const withoutLoaiVo = await run(MEMBER_PUBLIC_COLUMNS.replace('loai_vo, ', ''));
  if (!missingColumn(withoutLoaiVo.error)) return withoutLoaiVo;
  // Chưa có cả cột loai_con, id_bo_de (20261225): coi như con đẻ.
  const withoutLoaiCon = await run(MEMBER_PUBLIC_COLUMNS.replace('loai_con, id_bo_de, loai_vo, ', ''));
  if (!missingColumn(withoutLoaiCon.error)) return withoutLoaiCon;
  // Chưa có cả cột ten_khac (thêm 12/2026): Tên khác để trống.
  const withoutAltName = await run(
    MEMBER_PUBLIC_COLUMNS.replace('loai_con, id_bo_de, loai_vo, ', '').replace('ten_khac, ', ''),
  );
  if (!missingColumn(withoutAltName.error)) return withoutAltName;
  // Database bản rất cũ thiếu thêm vài cột: đọc những gì đang có.
  return run('*');
}

/**
 * SĐT / địa chỉ mà người đang đăng nhập được xem (ids = chỉ các mã này).
 * null = không tải được.
 */
async function fetchContactMap(ids?: string[]): Promise<{ mode: ContactMode; map: ContactMap } | null> {
  const client = supabase;
  if (!client) return null;
  const { data, error } = await client.rpc('member_contacts', ids ? { p_ids: ids } : {});
  if (!error) {
    const map: ContactMap = {};
    if (data && typeof data === 'object') {
      for (const [id, v] of Object.entries(data as Record<string, unknown>)) {
        if (Array.isArray(v)) map[id] = [String(v[0] ?? ''), String(v[1] ?? '')];
      }
    }
    return { mode: 'rpc', map };
  }
  if (!isMissingRpc(error)) return null;
  // Database bản cũ (chưa có member_contacts): đọc thẳng hai cột như trước.
  const map: ContactMap = {};
  for (const part of ids ? chunk(ids, 200) : [null]) {
    const res = await fetchAllRows<any>((from, to) => {
      let q = client
        .from('members')
        .select('id, so_dien_thoai, dia_chi', { count: 'exact' })
        .order('id', { ascending: true });
      if (part) q = q.in('id', part);
      return q.range(from, to) as any;
    });
    if (res.error || !res.data) return null;
    for (const r of res.data) {
      const sdt = String(r.so_dien_thoai ?? '').trim();
      const dc = String(r.dia_chi ?? '').trim();
      if (sdt || dc) map[String(r.id)] = [sdt, dc];
    }
  }
  return { mode: 'legacy', map };
}

/** Gắn SĐT / địa chỉ vào danh sách người (người không có trong map thì để trống). */
function mergeContacts(rows: Member[], map: ContactMap, onlyIds?: Set<string>): Member[] {
  return rows.map((m) => {
    if (onlyIds && !onlyIds.has(m.id)) return m;
    const [sdt, dc] = map[m.id] ?? ['', ''];
    return m.so_dien_thoai === sdt && m.dia_chi === dc ? m : { ...m, so_dien_thoai: sdt, dia_chi: dc };
  });
}

/** Mã mới cho người sắp thêm: vợ = <mã chồng>_V<n>, người khác = D<đời>_<số>. */
export function nextMemberId(
  members: Pick<Member, 'id'>[],
  doi: number,
  vaiTro: Member['vai_tro'],
  husbandId?: string,
): string {
  const existingIds = new Set(members.map((m) => m.id));
  if (vaiTro === 'vo_dau' && husbandId) {
    let idx = 1;
    while (existingIds.has(`${husbandId}_V${idx}`)) idx++;
    return `${husbandId}_V${idx}`;
  }
  let num = 1;
  const prefix = `D${doi}_`;
  for (const m of members) {
    if (m.id.startsWith(prefix) && !m.id.includes('_V')) {
      const parsed = parseInt(m.id.slice(prefix.length), 10);
      if (!Number.isNaN(parsed) && parsed >= num) num = parsed + 1;
    }
  }
  while (existingIds.has(`${prefix}${String(num).padStart(3, '0')}`)) num++;
  return `${prefix}${String(num).padStart(3, '0')}`;
}

/** Lỗi Supabase có phải do database bản cũ chưa có cột/bảng xác nhận cả họ? */
export function isMissingConfirmationError(error: {
  message?: string;
  code?: string;
} | null | undefined): boolean {
  if (!error) return false;
  const msg = error.message ?? '';
  return (
    /xac_nhan|member_confirmations/.test(msg) &&
    (error.code === 'PGRST204' ||
      error.code === 'PGRST205' ||
      error.code === '42703' ||
      error.code === '42P01' ||
      /column|schema cache|does not exist|could not find/i.test(msg))
  );
}

/** Lệch version: dữ liệu đã đổi trên máy khác kể từ lúc đọc/so sánh. */
export class VersionConflictError extends Error {
  conflictIds: string[];
  constructor(conflictIds: string[], names: string[] = conflictIds) {
    const shown = names.slice(0, 5).join(', ') + (names.length > 5 ? ` và ${names.length - 5} người nữa` : '');
    super(
      `Thông tin của ${shown} vừa được sửa trên máy khác nên chưa ghi. Đã tải bản mới nhất — hãy xem lại rồi sửa tiếp.`,
    );
    this.name = 'VersionConflictError';
    this.conflictIds = conflictIds;
  }
}

/**
 * Lần ghi chỉ xong MỘT PHẦN: một phần đã nằm trong database, phần còn lại
 * chưa. Khác mọi lỗi ghi khác (không ghi gì): giao diện không được nói "chưa
 * lưu" và không được gỡ mục Hoàn tác.
 */
export class PartialSaveError extends Error {
  savedCount: number;
  totalCount: number;
  constructor(message: string, savedCount: number, totalCount: number) {
    super(message);
    this.name = 'PartialSaveError';
    this.savedCount = savedCount;
    this.totalCount = totalCount;
  }
}

/** Đề xuất đã được người khác duyệt / từ chối trước khi mình bấm. */
const EARLIER_PENDING_MSG = 'Hãy xử lý đề xuất gửi sớm hơn cho người này trước.';

const SHARED_CANNOT_CONFIRM_MSG =
  'Tài khoản dùng chung chỉ gửi đề xuất, không bấm xác nhận được. Nếu thấy thông tin đã đúng, bạn không cần làm gì thêm.';

/** Câu báo lỗi của /api/shared-account theo mã trả về. */
function sharedAccountApiError(status: number, code?: string): string {
  switch (code) {
    case 'chua-dang-nhap':
      return 'Phiên đăng nhập đã hết. Hãy đăng nhập lại.';
    case 'khong-phai-admin':
      return 'Chỉ Admin (trưởng họ) được tạo hoặc đổi mật khẩu tài khoản dùng chung.';
    case 'mat-khau-ngan':
      return 'Mật khẩu dùng chung cần ít nhất 8 ký tự.';
    case 'mat-khau-dai':
      return 'Mật khẩu dùng chung quá dài: tối đa 72 ký tự không dấu (chữ có dấu tính 2–3 ký tự).';
    case 'mat-khau-yeu':
      return 'Mật khẩu này quá dễ đoán nên máy chủ không nhận. Hãy chọn mật khẩu khác.';
    case 'thieu-bien-moi-truong':
      return 'Máy chủ chưa có khóa để tạo tài khoản (biến SUPABASE_SERVICE_ROLE_KEY trên Vercel). Xem README, mục tài khoản dùng chung.';
    case 'email-da-dung':
      return 'Email dành cho tài khoản dùng chung đang thuộc một tài khoản khác. Hãy đặt biến SHARED_ACCOUNT_EMAIL sang email khác.';
    case 'email-sai':
      return 'Máy chủ đăng nhập không nhận email kỹ thuật của tài khoản dùng chung. Hãy đặt biến SHARED_ACCOUNT_EMAIL trên Vercel sang một email khác rồi triển khai lại.';
    case 'chua-cap-nhat-csdl':
      return SCHEMA_OUTDATED_MSG;
    default:
      return status === 404 || status === 0 || status === 200
        ? 'Máy chủ chưa có chức năng tài khoản dùng chung. Hãy triển khai bản mới của app lên Vercel rồi thử lại.'
        : 'Máy chủ chưa xử lý được yêu cầu. Hãy thử lại sau ít phút.';
  }
}

/** Câu báo lỗi của /api/provision-account theo mã trả về. */
function provisionApiError(status: number, code?: string, message?: string): string {
  switch (code) {
    case 'chua-dang-nhap':
      return 'Phiên đăng nhập đã hết. Hãy đăng nhập lại.';
    case 'khong-phai-admin':
      return 'Chỉ Admin (trưởng họ) được cấp tài khoản và đặt lại mật khẩu.';
    case 'thieu-ho-ten':
      return 'Vui lòng nhập họ tên người được cấp tài khoản.';
    case 'ho-ten-dai':
      return 'Họ tên dài quá 120 ký tự.';
    case 'thieu-goc-chi':
      return 'Trưởng chi phải được giao ít nhất một người gốc chi.';
    case 'ten-sai':
      return 'Tên đăng nhập chỉ gồm chữ thường không dấu, số, dấu chấm, gạch dưới, gạch ngang (3 đến 30 ký tự), bắt đầu bằng chữ hoặc số.';
    case 'ten-da-dung':
      return 'Tên đăng nhập này đã có người dùng. Hãy chọn tên khác.';
    case 'email-sai':
      return 'Email chưa đúng, hoặc máy chủ đăng nhập không nhận địa chỉ này. Với tài khoản tên đăng nhập, xem biến LOGIN_NAME_EMAIL_DOMAIN trong docs/CAP-TAI-KHOAN.md.';
    case 'email-da-dung':
      return 'Email này đang là của tài khoản dùng chung, không cấp được cho người khác.';
    case 'da-co-tai-khoan':
      return 'Email này đã có tài khoản. Hãy tìm trong thẻ Đang hoạt động hoặc Đã khóa để sửa vai trò, mở khóa.';
    case 'mat-khau-ngan':
      return 'Mật khẩu cần ít nhất 8 ký tự.';
    case 'mat-khau-dai':
      return 'Mật khẩu quá dài: tối đa 72 ký tự không dấu (chữ có dấu tính 2–3 ký tự).';
    case 'mat-khau-yeu':
      return 'Mật khẩu này quá dễ đoán nên máy chủ không nhận. Hãy chọn mật khẩu khác.';
    case 'khong-phai-tai-khoan-ten':
      return 'Tài khoản này đăng nhập bằng email hoặc Google nên không có mật khẩu để đặt lại.';
    case 'khong-tim-thay':
      return 'Không tìm thấy tài khoản này (có thể đã bị xóa).';
    case 'csdl-tu-choi':
      return friendlyPermissionError(message ?? '') || 'Database chưa nhận yêu cầu. Hãy thử lại.';
    case 'thieu-bien-moi-truong':
      return 'Máy chủ chưa có khóa để tạo tài khoản (biến SUPABASE_SERVICE_ROLE_KEY trên Vercel). Xem docs/CAP-TAI-KHOAN.md.';
    case 'chua-cap-nhat-csdl':
      return SCHEMA_OUTDATED_MSG;
    case 'yeu-cau-sai':
      return 'Thông tin gửi lên chưa đúng. Hãy tải lại trang rồi thử lại.';
    default:
      return status === 404 || status === 0 || status === 200
        ? 'Máy chủ chưa có chức năng cấp tài khoản. Hãy triển khai bản mới của app lên Vercel rồi thử lại.'
        : 'Máy chủ chưa xử lý được yêu cầu. Hãy thử lại sau ít phút.';
  }
}

/** Thông tin Admin nhập khi cấp tài khoản (thẻ "Cấp tài khoản"). */
export interface ProvisionAccountInput {
  kind: 'ten_dang_nhap' | 'email';
  username?: string;
  password?: string;
  email?: string;
  hoTen: string;
  memberId: string;
  role: AccountRole;
  branchRoots: string[];
}

const WRONG_NAME_OR_PASSWORD = 'Tên đăng nhập hoặc mật khẩu không đúng.';

export class RequestAlreadyDecidedError extends Error {
  constructor() {
    super('Đề xuất này vừa được người khác xử lý. Đã tải lại danh sách.');
    this.name = 'RequestAlreadyDecidedError';
  }
}

export interface MemberWriteResult {
  /** Giữ để tương thích: luôn false (database bản mới có đủ cột). */
  droppedIdMe: boolean;
  droppedChangeContext: boolean;
  droppedXacNhan: boolean;
  /** Phần chênh lệch của lần ghi (để Hoàn tác chỉ đảo đúng phần này). */
  undoOps?: UndoOps;
}

export interface ExportRecord {
  fileName: string;
  peopleCount: number;
  changesCount: number;
  exportedBy: string;
  /** Ghi chú xuất bản cuối (lý do người chưa xác nhận) — cột exports.note, mục 4. */
  note?: string;
}

const LS_LAST_EXPORT_KEY = 'gia_pha_last_export_at_v1';

export interface MemberChangesResult {
  /** false = chưa có bảng member_changes (chưa chạy migration) hoặc chưa nối Supabase. */
  available: boolean;
  rows: MemberChange[];
}

function normalizeMemberChangeRow(row: any): MemberChange {
  return {
    id: String(row.id ?? ''),
    member_id: String(row.member_id ?? ''),
    field: String(row.field ?? ''),
    old_value: row.old_value === null || row.old_value === undefined ? null : String(row.old_value),
    new_value: row.new_value === null || row.new_value === undefined ? null : String(row.new_value),
    changed_by: String(row.changed_by ?? ''),
    source: String(row.source ?? ''),
    request_id: row.request_id ? String(row.request_id) : null,
    confirmed_by: String(row.confirmed_by ?? ''),
    batch_id: row.batch_id ? String(row.batch_id) : null,
    created_at: String(row.created_at ?? ''),
  };
}

function normalizeConfirmationRow(row: any): MemberConfirmation {
  return {
    id: String(row.id ?? ''),
    member_id: String(row.member_id ?? ''),
    by_name: String(row.by_name ?? ''),
    relation: String(row.relation ?? ''),
    verdict: row.verdict === 'sai' ? 'sai' : 'dung',
    note: String(row.note ?? ''),
    created_at: String(row.created_at ?? ''),
  };
}

export type RealtimeStatus = 'connecting' | 'connected' | 'local' | 'error';

export function useGenealogyStore() {
  const bundledMembers = useMemo(() => parseMembersCsv(rawBundledCsv), []);

  const [members, setMembers] = useState<Member[]>(() => {
    if (!isSupabaseConfigured) {
      try {
        const saved = localStorage.getItem(LS_MEMBERS_KEY);
        if (saved) {
          const parsed = JSON.parse(saved);
          if (Array.isArray(parsed) && parsed.length > 0) {
            // Auto-sort siblings by age on load too (only families whose
            // children all have a birth year), so a browser that saved the
            // old order (before the back-end formula) corrects itself.
            return reassignThuTuByAge(parsed.map(normalizeMemberRow));
          }
        }
      } catch {
        // fallback to bundled CSV
      }
    }
    return bundledMembers;
  });

  const [requests, setRequests] = useState<PendingRequest[]>(() => {
    if (!isSupabaseConfigured) {
      try {
        const saved = localStorage.getItem(LS_REQUESTS_KEY);
        if (saved) return JSON.parse(saved);
      } catch {
        // ignore
      }
    }
    return [];
  });

  const [settings, setSettings] = useState<AppSettings>(() => {
    if (!isSupabaseConfigured) {
      try {
        const saved = localStorage.getItem(LS_SETTINGS_KEY);
        if (saved) return normalizeSettings(JSON.parse(saved));
      } catch {
        // ignore
      }
    }
    return DEFAULT_SETTINGS;
  });

  const [role, setRoleState] = useState<UserRole>('guest');

  const [editTabUnlocked, setEditTabUnlocked] = useState<boolean>(false);
  const [loading, setLoading] = useState<boolean>(isSupabaseConfigured);
  const [realtimeStatus, setRealtimeStatus] = useState<RealtimeStatus>(
    isSupabaseConfigured ? 'connecting' : 'local'
  );
  const [supabaseNeedsSeed, setSupabaseNeedsSeed] = useState<boolean>(false);
  /** Lỗi tải gia phả từ máy chủ ('' = không lỗi): giao diện báo và cho thử lại. */
  const needsSeedRef = useRef(false);
  useEffect(() => {
    needsSeedRef.current = supabaseNeedsSeed;
  }, [supabaseNeedsSeed]);
  const [loadError, setLoadError] = useState<string>('');
  // SĐT / địa chỉ: đọc riêng theo vai trò (xem ContactMode).
  const [contactMode, setContactModeState] = useState<ContactMode>(
    isSupabaseConfigured ? 'unknown' : 'legacy',
  );
  const contactModeRef = useRef<ContactMode>(isSupabaseConfigured ? 'unknown' : 'legacy');
  const setContactMode = useCallback((mode: ContactMode) => {
    contactModeRef.current = mode;
    setContactModeState(mode);
  }, []);
  /**
   * Mã những người mà hai ô SĐT / địa chỉ trên màn hình ĐÃ được tải từ máy
   * chủ theo quyền hiện tại. Người xem được nhưng chưa có ở đây (cả nhánh vừa
   * được chuyển vào chi) thì ô trống trên màn hình KHÔNG có nghĩa là "không
   * có": phải tải rồi mới được gửi hai ô đó lên (xem src/utils/lienHe.ts).
   */
  const contactLoadedRef = useRef<Set<string>>(new Set());
  const contactFetchingRef = useRef<Set<string>>(new Set());
  // Bản Nâng cấp: ảnh/ghi âm (member_media) + ký ức/lời kể (member_stories).
  // `*Available` = bảng đã tồn tại trên Supabase; chưa chạy migration thì false
  // và giao diện ẩn các mục nâng cấp, app chạy như cũ.
  const [media, setMedia] = useState<MemberMedia[]>([]);
  const [stories, setStories] = useState<MemberStory[]>([]);
  // Mục 4: lượt xác nhận "Đúng" + trạng thái kích hoạt (bảng/cột đã có chưa).
  const [confirmations, setConfirmations] = useState<MemberConfirmation[]>([]);
  // Chạy local không Supabase: nút xác nhận ghi localStorage nên coi như đã kích hoạt.
  const [confirmationAvailable, setConfirmationAvailable] = useState<boolean>(!isSupabaseConfigured);
  // Nhắc giỗ cá nhân: danh sách đã chọn + các mốc nhắc (7, 3, 1 ngày, sáng
  // ngày giỗ), lưu localStorage máy này.
  const [gioSelectedIds, setGioSelectedIds] = useState<string[]>(() => loadGioSelected());
  const [gioRemindMocs, setGioRemindMocsState] = useState<GioRemindMoc[]>(() =>
    loadGioRemindMocs(),
  );
  const [mediaAvailable, setMediaAvailable] = useState<boolean>(false);
  const [storiesAvailable, setStoriesAvailable] = useState<boolean>(false);
  const [undoStack, setUndoStack] = useState<UndoAction[]>([]);
  const [toast, setToast] = useState<{ message: string; tone: 'success' | 'error' | 'info' } | null>(
    null
  );

  // Nhật ký sửa: "Bạn là ai" (changed_by), lưu localStorage, sửa được trong form Admin.
  const [editorName, setEditorNameState] = useState<string>(() => loadEditorName());
  // Đăng nhập tài khoản cá nhân: tên người sửa theo tài khoản, không gõ tay.
  const editorNameLockedRef = useRef(false);
  const setEditorName = useCallback((name: string) => {
    if (editorNameLockedRef.current) return;
    setEditorNameState(name);
    saveEditorName(name);
  }, []);
  // Toast nhắc chạy migration nhật ký chỉ hiện một lần mỗi phiên.
  const changeLogToastShownRef = useRef(false);

  const broadcastRef = useRef<BroadcastChannel | null>(null);
  // Bản sao mới nhất cho các callback xác nhận (tránh closure cũ khi vừa
  // gửi đề xuất/lượt Đúng xong phải tính lại trạng thái ngay).
  const membersRef = useRef<Member[]>([]);
  const requestsRef = useRef<PendingRequest[]>([]);
  const confirmationsRef = useRef<MemberConfirmation[]>([]);
  useEffect(() => {
    membersRef.current = members;
  }, [members]);
  useEffect(() => {
    requestsRef.current = requests;
  }, [requests]);
  useEffect(() => {
    confirmationsRef.current = confirmations;
  }, [confirmations]);

  const showToast = useCallback(
    (message: string, tone: 'success' | 'error' | 'info' = 'success') => {
      setToast({ message, tone });
    },
    []
  );
  /** Ẩn ngay thông báo đang hiện (người dùng bấm vào thông báo). */
  const dismissToast = useCallback(() => setToast(null), []);

  useEffect(() => {
    if (!toast) return;
    // Câu dài (thường là báo lỗi kèm cách xử lý) hiện lâu hơn cho kịp đọc.
    const ms = Math.min(15000, Math.max(4200, 1800 + toast.message.length * 65));
    const timer = setTimeout(() => setToast(null), ms);
    return () => clearTimeout(timer);
  }, [toast]);

  const setRole = useCallback((nextRole: UserRole) => {
    setRoleState(nextRole);
    if (nextRole !== 'admin') {
      setEditTabUnlocked(false);
    }
    try {
      sessionStorage.setItem(LS_ROLE_KEY, nextRole);
    } catch {
      // ignore
    }
  }, []);


  // Vai trò lấy từ RPC my_account() (bảng accounts). Tài khoản tạo trước
  // khi có bảng accounts thì lùi về app_metadata.role.
  const [account, setAccount] = useState<AccountInfo | null>(null);
  // Chưa biết phiên đăng nhập thì chưa vẽ màn đăng nhập (tránh nháy).
  const [authReady, setAuthReady] = useState<boolean>(!isSupabaseConfigured);
  // Tăng mỗi khi quyền đọc dữ liệu đổi (đăng nhập, được duyệt, bị khóa,
  // đăng xuất) để tải lại: RLS trả rỗng cho người chưa có quyền.
  const [dataEpoch, setDataEpoch] = useState(0);
  const accessRoleRef = useRef<UserRole>('guest');
  /** Phạm vi đọc đang dùng (vai trò, chi, người gắn…): đổi thì tải lại. */
  const accessScopeRef = useRef('guest#####'); // = phạm vi của khách (chưa đăng nhập)

  const accountRef = useRef<AccountInfo | null>(null);
  /** Phạm vi xem SĐT / địa chỉ của tài khoản đang đăng nhập (đọc từ ref, dùng ngay sau khi tải). */
  const contactViewerNow = useCallback(() => {
    const acc = accountRef.current;
    const active = acc?.status === 'hoat_dong' && acc.dung_chung !== true;
    return {
      admin: accessRoleRef.current === 'admin',
      active,
      truongChi: active && acc?.effective_role === 'truong_chi',
      branchRoots: acc?.branch_roots ?? [],
      myMemberId: active ? (acc?.member_id ?? '') : '',
    };
  }, []);
  const accessRetryRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const resolveAccess = useCallback(async (session: Session | null, attempt = 0) => {
    if (!supabase) return;
    if (accessRetryRef.current) {
      clearTimeout(accessRetryRef.current);
      accessRetryRef.current = null;
    }
    let nextRole: UserRole = 'guest';
    let nextAccount: AccountInfo | null = null;
    if (session?.user) {
      const { data, error } = await supabase.rpc('my_account');
      if (!error && data) {
        nextAccount = normalizeAccount(data);
        nextRole =
          nextAccount.status === 'khong_co_tai_khoan'
            ? uiRoleFromLegacy(session.user.app_metadata?.role)
            : uiRoleFromEffective(nextAccount.effective_role);
      } else if (error && !isMissingAccountRpc(error)) {
        // Lỗi tạm thời (mất sóng, máy chủ chậm): KHÔNG coi là mất quyền.
        // Giữ nguyên trạng thái đang có và tự thử lại.
        console.error('my_account error:', error);
        if (attempt < 6) {
          accessRetryRef.current = setTimeout(
            () => void resolveAccess(session, attempt + 1),
            Math.min(30000, 2000 * 2 ** attempt),
          );
        }
        if (accountRef.current?.user_id === session.user.id || accessRoleRef.current !== 'guest') {
          setAuthReady(true);
          return;
        }
        nextRole = uiRoleFromLegacy(session.user.app_metadata?.role);
      } else {
        nextRole = uiRoleFromLegacy(session.user.app_metadata?.role);
      }
    }
    accountRef.current = nextAccount;
    setAccount(nextAccount);
    setRoleState(nextRole);
    if (nextRole !== 'admin') setEditTabUnlocked(false);
    // Tải lại khi phạm vi đọc đổi, không chỉ khi vai trò giao diện đổi:
    // Thành viên lên trưởng chi (cùng vai trò giao diện 'member'), đổi gốc chi
    // hay đổi người gắn với tài khoản thì số điện thoại, địa chỉ được xem cũng
    // đổi. Không tải lại thì các ô đó còn trống, lưu lên sẽ xóa mất giá trị thật.
    const nextScope = [
      nextRole,
      nextAccount?.status ?? '',
      nextAccount?.effective_role ?? '',
      nextAccount?.dung_chung ? 'dung_chung' : '',
      nextAccount?.member_id ?? '',
      [...(nextAccount?.branch_roots ?? [])].sort().join('|'),
    ].join('#');
    accessRoleRef.current = nextRole;
    if (nextScope !== accessScopeRef.current) {
      accessScopeRef.current = nextScope;
      setDataEpoch((n) => n + 1);
    }
    setAuthReady(true);
  }, []);

  const refreshAccount = useCallback(async () => {
    if (!supabase) return;
    const { data } = await supabase.auth.getSession();
    await resolveAccess(data.session);
  }, [resolveAccess]);

  useEffect(() => {
    if (!supabase) return;
    // Lỗi trả về trên URL sau khi chuyển hướng (vd. từ chối quyền Google,
    // link email hết hạn): báo rồi xóa khỏi thanh địa chỉ.
    const urlError = authErrorFromUrl(window.location.href);
    if (urlError) {
      showToast(`Đăng nhập không thành công: ${friendlyAuthError(urlError)}`, 'error');
      window.history.replaceState(null, '', authRedirectUrl(window.location.href));
    }
    // Không gọi supabase trực tiếp trong callback (supabase-js đang giữ khóa
    // phiên, gọi lồng có thể treo): đẩy sang lượt sau.
    const { data: sub } = supabase.auth.onAuthStateChange((event, session) => {
      if (event === 'TOKEN_REFRESHED') return;
      setTimeout(() => void resolveAccess(session), 0);
    });
    return () => sub.subscription.unsubscribe();
  }, [resolveAccess, showToast]);

  // ===== Phân quyền theo tài khoản =====
  const accountActive = account?.status === 'hoat_dong';
  /** Tài khoản dùng chung: chỉ xem cây và gửi đề xuất. */
  const isSharedAccount = accountActive && account?.dung_chung === true;
  /** Người trên cây gắn với tài khoản đang đăng nhập ('' nếu chưa gắn). */
  const myMemberId = accountActive && !isSharedAccount ? (account?.member_id ?? '') : '';
  const isTruongChi = accountActive && account?.effective_role === 'truong_chi';
  const branchRootsKey = isTruongChi ? (account?.branch_roots ?? []).join('|') : '';
  /** Mọi người thuộc các chi trưởng chi đang quản lý (rỗng nếu không phải trưởng chi). */
  const branchIds = useMemo(
    () => (branchRootsKey ? branchMemberIds(members, branchRootsKey.split('|')) : new Set<string>()),
    [members, branchRootsKey],
  );
  const memberIdSet = useMemo(() => new Set(members.map((m) => m.id)), [members]);
  /** Được sửa trực tiếp người này: Admin mọi người, trưởng chi người trong chi. */
  const canEditMember = useCallback(
    (id: string) => role === 'admin' || (isTruongChi && branchIds.has(id)),
    [role, isTruongChi, branchIds],
  );
  const canEditMemberRef = useRef(canEditMember);
  canEditMemberRef.current = canEditMember;
  const canReviewRequests = role === 'admin' || isTruongChi;
  /**
   * Được xem SĐT / địa chỉ của người này: Admin mọi người, trưởng chi trong
   * chi, Thành viên chỉ của chính mình (database quyết định; đây là bản
   * tính lại ở trình duyệt để ẩn / hiện ô cho đúng).
   */
  const canSeeContact = useCallback(
    (id: string) =>
      contactMode === 'legacy' ||
      role === 'admin' ||
      (isTruongChi && branchIds.has(id)) ||
      (myMemberId !== '' && id === myMemberId),
    [contactMode, role, isTruongChi, branchIds, myMemberId],
  );
  const canSeeContactRef = useRef(canSeeContact);
  canSeeContactRef.current = canSeeContact;
  /** Người đang đăng nhập có xem được SĐT / địa chỉ của ít nhất một người. */
  const seesSomeContactRef = useRef(false);
  seesSomeContactRef.current =
    contactMode === 'legacy' || role === 'admin' || isTruongChi || myMemberId !== '';
  // Phạm vi xem liên hệ nở ra mà không tải lại trang (một nhánh được chuyển
  // vào chi của trưởng chi): tải SĐT / địa chỉ của những người mới lọt vào.
  // Người ra khỏi phạm vi thì bỏ hai ô đang giữ trên máy.
  useEffect(() => {
    if (contactMode !== 'rpc' || supabaseNeedsSeed) return;
    const loaded = contactLoadedRef.current;
    const ra = new Set<string>();
    for (const id of loaded) if (!canSeeContact(id)) ra.add(id);
    if (ra.size > 0) {
      for (const id of ra) loaded.delete(id);
      setMembers((prev) => clearContacts(prev, ra));
    }
    const fetching = contactFetchingRef.current;
    const missing = members
      .filter((m) => canSeeContact(m.id) && !loaded.has(m.id) && !fetching.has(m.id))
      .map((m) => m.id);
    if (missing.length === 0) return;
    for (const id of missing) fetching.add(id);
    void (async () => {
      try {
        const res = await fetchContactMap(missing);
        if (!res || res.mode !== 'rpc') return;
        const con = new Set(missing.filter((id) => canSeeContactRef.current(id)));
        setMembers((prev) => mergeNewlyVisibleContacts(prev, res.map, con));
        for (const id of con) contactLoadedRef.current.add(id);
      } finally {
        for (const id of missing) fetching.delete(id);
      }
    })();
  }, [members, canSeeContact, contactMode, supabaseNeedsSeed]);
  /** Đề xuất người đang đăng nhập được duyệt (trưởng chi: trong chi). */
  const reviewRequests = useMemo(() => {
    if (role === 'admin') return requests;
    if (!isTruongChi) return [];
    return requests.filter((r) => requestInBranch(r, memberIdSet, branchIds));
  }, [role, isTruongChi, requests, memberIdSet, branchIds]);

  // Tên người sửa theo tài khoản (server cũng ghi đè theo tài khoản). Tài
  // khoản dùng chung thì mỗi người tự gõ họ tên của mình.
  const lockedEditorName = accountActive && !isSharedAccount ? (account?.ho_ten ?? '').trim() : '';
  editorNameLockedRef.current = lockedEditorName !== '';
  useEffect(() => {
    if (lockedEditorName) setEditorNameState(lockedEditorName);
  }, [lockedEditorName]);

  // ===== Quản lý tài khoản (Admin, trưởng chi) =====
  const canManageAccounts = isSupabaseConfigured && (role === 'admin' || isTruongChi);
  const [accounts, setAccounts] = useState<AccountListItem[]>([]);
  /** false = database bản cũ chưa có bảng accounts. */
  const [accountsAvailable, setAccountsAvailable] = useState(true);

  const fetchAccounts = useCallback(async () => {
    if (!supabase || !canManageAccounts) {
      setAccounts([]);
      return;
    }
    const ACCOUNT_COLUMNS =
      'user_id, email, ho_ten, gioi_thieu, so_dien_thoai, member_id, role, branch_roots, status, approved_at, created_at';
    const read = (cols: string) =>
      fetchAllRows<any>((from, to) =>
        supabase!
          .from('accounts')
          .select(cols, { count: 'exact' })
          .order('created_at', { ascending: false })
          .order('user_id', { ascending: true })
          .range(from, to) as any,
      );
    let { data, error } = await read(`${ACCOUNT_COLUMNS}, dung_chung, ten_dang_nhap`);
    if (error && /ten_dang_nhap/.test(error.message)) {
      // Database bản cũ chưa có cột ten_dang_nhap.
      ({ data, error } = await read(`${ACCOUNT_COLUMNS}, dung_chung`));
    }
    if (error && /dung_chung/.test(error.message)) {
      // Database bản cũ chưa có cột dung_chung.
      ({ data, error } = await read(ACCOUNT_COLUMNS));
    }
    if (error) {
      if (error.code === '42P01' || error.code === 'PGRST205' || /accounts/.test(error.message)) {
        setAccountsAvailable(false);
      } else {
        showToast(`Lỗi tải danh sách tài khoản: ${friendlyPermissionError(error.message)}`, 'error');
      }
      setAccounts([]);
      return;
    }
    setAccountsAvailable(true);
    setAccounts((data ?? []).map(normalizeAccountRow));
  }, [canManageAccounts, showToast]);

  useEffect(() => {
    void fetchAccounts();
  }, [fetchAccounts, dataEpoch]);

  // Realtime bảng accounts: người chờ duyệt vào thẳng khi được duyệt, vai
  // trò đổi thì giao diện đổi theo, người quản lý thấy người mới xin vào.
  const myUserId = account?.user_id ?? '';
  useEffect(() => {
    const client = supabase;
    if (!client || !myUserId) return;
    const channel = client
      .channel(`accounts-${myUserId}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'accounts' }, (payload) => {
        const row = (payload.new ?? payload.old) as { user_id?: string } | null;
        if (row?.user_id === myUserId) void refreshAccount();
        if (canManageAccounts) void fetchAccounts();
      })
      .subscribe();
    return () => {
      void client.removeChannel(channel);
    };
  }, [myUserId, canManageAccounts, fetchAccounts, refreshAccount]);

  const runAccountRpc = useCallback(
    async (fn: string, args: Record<string, unknown>, okMessage: string) => {
      if (!supabase) throw new Error('Chưa nối máy chủ Supabase.');
      const { error } = await supabase.rpc(fn, args);
      if (error) {
        const msg = friendlyPermissionError(error.message);
        showToast(msg, 'error');
        throw new Error(msg);
      }
      showToast(okMessage, 'success');
      await fetchAccounts();
      if (args.p_user_id === myUserId) await refreshAccount();
    },
    [fetchAccounts, myUserId, refreshAccount, showToast],
  );

  const accountName = (userId: string) => {
    const a = accounts.find((x) => x.user_id === userId);
    return a ? a.ho_ten || a.ten_dang_nhap || a.email : 'tài khoản';
  };

  /**
   * Duyệt người xin vào, gắn với một người trên cây. hoTen: Admin điền hộ khi
   * người đó chưa tự điền họ tên.
   */
  const approveAccount = useCallback(
    (userId: string, memberId: string, hoTen?: string) =>
      hoTen
        ? runAccountRpc(
            'approve_account_with_name',
            { p_user_id: userId, p_ho_ten: hoTen, p_member_id: memberId },
            `Đã duyệt ${hoTen}.`,
          )
        : runAccountRpc(
            'approve_account',
            { p_user_id: userId, p_member_id: memberId },
            `Đã duyệt ${accountName(userId)}.`,
          ),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [runAccountRpc, accounts],
  );

  /** Admin: đặt vai trò và gốc chi (trưởng chi). */
  const setAccountRole = useCallback(
    (userId: string, nextRole: AccountRole, roots: string[]) =>
      runAccountRpc(
        'set_account_role',
        { p_user_id: userId, p_role: nextRole, p_branch_roots: roots },
        `Đã cập nhật vai trò của ${accountName(userId)}.`,
      ),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [runAccountRpc, accounts],
  );

  /** Khóa / mở khóa tài khoản. */
  const setAccountStatus = useCallback(
    (userId: string, status: 'hoat_dong' | 'khoa') =>
      runAccountRpc(
        'set_account_status',
        { p_user_id: userId, p_status: status },
        status === 'khoa'
          ? `Đã khóa ${accountName(userId)}.`
          : `Đã mở khóa ${accountName(userId)}.`,
      ),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [runAccountRpc, accounts],
  );

  const pendingAccountCount = useMemo(
    () => accounts.filter((a) => a.status === 'cho_duyet').length,
    [accounts],
  );

  // ===== Tài khoản dùng chung =====
  // Email đăng nhập của tài khoản dùng chung do database trả về (chỉ là
  // email, không có mật khẩu); chưa bật thì ''. Người dùng chỉ gõ mật khẩu.
  const [sharedLoginEmail, setSharedLoginEmail] = useState('');
  // Nút "Đăng nhập bằng Google" chỉ hiện khi project Supabase đã bật Google;
  // chưa bật mà bấm thì người dùng gặp một trang lỗi toàn chữ tiếng Anh.
  // null = đang hỏi (chưa hiện nút); hỏi không được thì coi như có bật.
  const [googleLoginAvailable, setGoogleLoginAvailable] = useState<boolean | null>(
    isSupabaseConfigured ? null : false,
  );
  useEffect(() => {
    if (!isSupabaseConfigured) return;
    let cancelled = false;
    void fetchGoogleLoginEnabled().then((enabled) => {
      if (!cancelled) setGoogleLoginAvailable(enabled ?? true);
    });
    return () => {
      cancelled = true;
    };
  }, []);
  const refreshSharedLoginEmail = useCallback(async () => {
    if (!isSupabaseConfigured || !supabase) return;
    const { data, error } = await supabase.rpc('shared_login_email');
    setSharedLoginEmail(!error && typeof data === 'string' ? data.trim() : '');
  }, []);
  useEffect(() => {
    void refreshSharedLoginEmail();
  }, [refreshSharedLoginEmail, dataEpoch]);
  /** Màn đăng nhập có lối "mật khẩu dùng chung" hay không. */
  const sharedLoginAvailable = Boolean(sharedLoginEmail || loginEmailFor(false));
  /** Còn lối đăng nhập Admin bằng mật khẩu kiểu cũ (VITE_ADMIN_EMAIL). */
  const adminPasswordLoginAvailable = Boolean(loginEmailFor(true));

  /**
   * Admin: tạo tài khoản dùng chung (lần đầu) hoặc đổi mật khẩu của nó.
   * Việc tạo người dùng cần khóa bí mật nên chạy ở máy chủ
   * (/api/shared-account); trình duyệt chỉ gửi mật khẩu mới kèm phiên Admin.
   */
  const saveSharedAccount = useCallback(
    async (password: string, signOutAll = false): Promise<boolean> => {
      if (!supabase) return false;
      const pw = password.trim();
      if (pw.length < 8) {
        showToast('Mật khẩu dùng chung cần ít nhất 8 ký tự.', 'error');
        return false;
      }
      const { data: sessionData } = await supabase.auth.getSession();
      const token = sessionData.session?.access_token;
      if (!token) {
        showToast('Phiên đăng nhập đã hết. Hãy đăng nhập lại.', 'error');
        return false;
      }
      let status = 0;
      let body: { ok?: boolean; created?: boolean; error?: string } | null = null;
      try {
        const res = await fetch('/api/shared-account', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
          body: JSON.stringify({ password: pw, signOutAll }),
        });
        status = res.status;
        body = await res.json().catch(() => null);
      } catch {
        showToast('Không kết nối được máy chủ. Hãy kiểm tra mạng rồi thử lại.', 'error');
        return false;
      }
      if (!body?.ok) {
        showToast(sharedAccountApiError(status, body?.error), 'error');
        return false;
      }
      await Promise.all([fetchAccounts(), refreshSharedLoginEmail()]);
      showToast(
        body.created
          ? 'Đã tạo tài khoản dùng chung. Hãy gửi mật khẩu cho con cháu qua kênh riêng của gia đình.'
          : signOutAll
            ? 'Đã đổi mật khẩu dùng chung. Mọi máy đang dùng mật khẩu cũ phải đăng nhập lại.'
            : 'Đã đổi mật khẩu dùng chung.',
        'success',
      );
      return true;
    },
    [fetchAccounts, refreshSharedLoginEmail, showToast],
  );

  /**
   * Admin: đặt một tài khoản có sẵn làm tài khoản dùng chung, hoặc tắt tài
   * khoản dùng chung (tắt = khóa luôn, máy đang dùng mất quyền xem ngay).
   */
  const setAccountShared = useCallback(
    async (userId: string, shared: boolean) => {
      await runAccountRpc(
        'set_account_shared',
        { p_user_id: userId, p_shared: shared },
        shared
          ? 'Đã đặt làm tài khoản dùng chung.'
          : 'Đã tắt tài khoản dùng chung. Các máy đang dùng tài khoản này không xem được nữa.',
      );
      await refreshSharedLoginEmail();
    },
    [refreshSharedLoginEmail, runAccountRpc],
  );

  // ===== Tài khoản Admin cấp sẵn (tên đăng nhập hoặc email) =====
  /** Màn đăng nhập có ô "Tên đăng nhập" hay không (đã có tài khoản tên nào). */
  const [loginNamesAvailable, setLoginNamesAvailable] = useState(false);
  const refreshLoginNamesAvailable = useCallback(async () => {
    if (!isSupabaseConfigured || !supabase) return;
    const { data, error } = await supabase.rpc('login_names_enabled');
    setLoginNamesAvailable(!error && data === true);
  }, []);
  useEffect(() => {
    void refreshLoginNamesAvailable();
  }, [refreshLoginNamesAvailable, dataEpoch]);

  /** Gọi /api/provision-account kèm phiên Admin; lỗi thì báo và trả null. */
  const callProvisionApi = useCallback(
    async (payload: Record<string, unknown>): Promise<{ userId: string; created: boolean } | null> => {
      if (!supabase) return null;
      const { data: sessionData } = await supabase.auth.getSession();
      const token = sessionData.session?.access_token;
      if (!token) {
        showToast('Phiên đăng nhập đã hết. Hãy đăng nhập lại.', 'error');
        return null;
      }
      let status = 0;
      let body: { ok?: boolean; userId?: string; created?: boolean; error?: string; message?: string } | null = null;
      try {
        const res = await fetch('/api/provision-account', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
          body: JSON.stringify(payload),
        });
        status = res.status;
        body = await res.json().catch(() => null);
      } catch {
        showToast('Không kết nối được máy chủ. Hãy kiểm tra mạng rồi thử lại.', 'error');
        return null;
      }
      if (!body?.ok) {
        showToast(provisionApiError(status, body?.error, body?.message), 'error');
        return null;
      }
      return { userId: String(body.userId ?? ''), created: body.created === true };
    },
    [showToast],
  );

  /**
   * Admin cấp sẵn tài khoản: duyệt ngay, đăng nhập bằng tên + mật khẩu hoặc
   * bằng email / Google. Tạo người dùng cần khóa bí mật nên chạy ở máy chủ.
   */
  const provisionAccount = useCallback(
    async (input: ProvisionAccountInput): Promise<boolean> => {
      const result = await callProvisionApi({
        action: 'create',
        kind: input.kind,
        username: input.kind === 'ten_dang_nhap' ? normalizeLoginName(input.username ?? '') : undefined,
        password: input.kind === 'ten_dang_nhap' ? (input.password ?? '').trim() : undefined,
        email: input.kind === 'email' ? (input.email ?? '').trim().toLowerCase() : undefined,
        hoTen: input.hoTen.trim(),
        memberId: input.memberId,
        role: input.role,
        branchRoots: input.role === 'truong_chi' ? input.branchRoots : [],
      });
      if (!result) return false;
      await Promise.all([fetchAccounts(), refreshLoginNamesAvailable()]);
      showToast(`Đã cấp tài khoản cho ${input.hoTen.trim()}.`, 'success');
      return true;
    },
    [callProvisionApi, fetchAccounts, refreshLoginNamesAvailable, showToast],
  );

  /** Admin đặt lại mật khẩu của một tài khoản tên đăng nhập (người đó quên mật khẩu). */
  const setAccountPassword = useCallback(
    async (userId: string, password: string): Promise<boolean> => {
      const result = await callProvisionApi({ action: 'set-password', userId, password: password.trim() });
      if (!result) return false;
      showToast(`Đã đặt mật khẩu mới cho ${accountName(userId)}.`, 'success');
      return true;
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [callProvisionApi, accounts, showToast],
  );

  // Local persistence + cross-tab sync when running without Supabase .env
  const persistLocal = useCallback(
    (nextMembers?: Member[], nextRequests?: PendingRequest[], nextSettings?: AppSettings) => {
      if (isSupabaseConfigured) return;
      try {
        if (nextMembers) localStorage.setItem(LS_MEMBERS_KEY, JSON.stringify(nextMembers));
        if (nextRequests) localStorage.setItem(LS_REQUESTS_KEY, JSON.stringify(nextRequests));
        if (nextSettings) localStorage.setItem(LS_SETTINGS_KEY, JSON.stringify(nextSettings));
        broadcastRef.current?.postMessage({ type: 'SYNC_LOCAL' });
      } catch {
        // ignore quota errors
      }
    },
    []
  );

  useEffect(() => {
    if (isSupabaseConfigured) return;
    if (typeof BroadcastChannel === 'undefined') return;
    const ch = new BroadcastChannel('gia-pha-mau-sync');
    broadcastRef.current = ch;
    ch.onmessage = () => {
      try {
        const m = localStorage.getItem(LS_MEMBERS_KEY);
        if (m) setMembers(JSON.parse(m).map(normalizeMemberRow));
        const r = localStorage.getItem(LS_REQUESTS_KEY);
        if (r) setRequests(JSON.parse(r));
        const s = localStorage.getItem(LS_SETTINGS_KEY);
        if (s) setSettings(normalizeSettings(JSON.parse(s)));
      } catch {
        // ignore
      }
    };
    return () => ch.close();
  }, []);

  // Supabase Initial Fetch + Real-time Subscriptions
  // Chạy lại mỗi khi quyền đọc đổi (dataEpoch); chưa có quyền thì không tải.
  useEffect(() => {
    if (!isSupabaseConfigured || !supabase) return;
    if (!authReady) return;
    if (accessRoleRef.current === 'guest') {
      // Đăng xuất / chưa được duyệt: không giữ dữ liệu gia phả trong bộ nhớ
      // (máy dùng chung) và không tải gì.
      setMembers([]);
      setRequests([]);
      setMedia([]);
      setStories([]);
      setConfirmations([]);
      setUndoStack([]);
      // Cài đặt của Admin (có email nhận nhắc giỗ) cũng không giữ lại.
      setSettings(DEFAULT_SETTINGS);
      setLoadError('');
      setContactMode('unknown');
      setLoading(false);
      return;
    }

    let cancelled = false;
    let upgradeChannel: ReturnType<typeof supabase.channel> | null = null;
    const isAdminNow = accessRoleRef.current === 'admin';

    async function loadInitial() {
      const client = supabase;
      if (!client) return;
      setLoading(true);
      try {
        const [membersRes, reqsRes, settingsRes, contactsRes] = await Promise.all([
          fetchMemberRows(),
          // Mọi trạng thái (tab Lịch sử và bản sao lưu JSON cần cả đề xuất đã xử lý).
          fetchAllRows<any>((from, to) =>
            client
              .from('pending_requests')
              .select('*', { count: 'exact' })
              .order('ts', { ascending: true })
              .order('req_id', { ascending: true })
              .range(from, to),
          ),
          client.from('app_settings').select('*').eq('id', 'default').maybeSingle(),
          fetchContactMap(),
        ]);
        if (cancelled) return;

        if (membersRes.error || !membersRes.data) {
          console.error('Supabase members fetch error:', membersRes.error);
          setRealtimeStatus('error');
          // KHÔNG hiện dữ liệu mẫu thay cho gia phả thật: báo lỗi và cho thử lại.
          setMembers([]);
          setLoadError(
            isNetworkError(membersRes.error)
              ? 'Không tải được gia phả. Kiểm tra mạng rồi bấm "Thử lại".'
              : `Không tải được gia phả: ${friendlyPermissionError(membersRes.error?.message ?? 'lỗi không rõ')}`,
          );
        } else {
          setLoadError('');
          setContactMode(contactsRes?.mode ?? 'unknown');
          const rows = mergeContacts(membersRes.data.map(normalizeMemberRow), contactsRes?.map ?? {});
          contactLoadedRef.current =
            contactsRes?.mode === 'rpc' ? contactVisibleIds(rows, contactViewerNow()) : new Set();
          if (rows.length > 0) {
            setMembers(rows);
            setSupabaseNeedsSeed(false);
          } else {
            // Database chưa có ai. Admin thấy bộ dữ liệu MẪU để xem thử và
            // nạp; người khác thấy màn "chưa có dữ liệu", không thấy họ Mẫu.
            setMembers(isAdminNow ? bundledMembers : []);
            setSupabaseNeedsSeed(true);
          }
        }

        if (!reqsRes.error && reqsRes.data) {
          setRequests(reqsRes.data as PendingRequest[]);
        }

        if (!settingsRes.error && settingsRes.data) {
          setSettings(normalizeSettings(settingsRes.data));
        } else if (!isAdminNow) {
          // Bảng app_settings chỉ Admin đọc (có email nhận nhắc giỗ); người
          // khác lấy tên họ + câu đối qua hàm family_info().
          const info = await client.rpc('family_info');
          if (cancelled) return;
          if (!info.error && info.data) {
            setSettings(normalizeSettings({ ...(info.data as object), reminder_email: '' }));
          }
        }

        // Ảnh / ghi âm, bài kể, lượt xác nhận: tải riêng — lỗi ở đây chỉ tắt
        // tính năng đó, không chặn app.
        const readAll = (table: string) =>
          fetchAllRows<any>((from, to) =>
            client
              .from(table)
              .select('*', { count: 'exact' })
              .order('created_at', { ascending: true })
              .order('id', { ascending: true })
              .range(from, to),
          );
        const [mediaRes, storiesRes, confirmationsRes] = await Promise.all([
          readAll('member_media'),
          readAll('member_stories'),
          readAll('member_confirmations'),
        ]);
        if (!cancelled && !confirmationsRes.error && confirmationsRes.data) {
          setConfirmations(confirmationsRes.data.map(normalizeConfirmationRow));
          // Cần cả cột xac_nhan trên members (kiểm trên hàng thật đã tải;
          // bảng trống thì coi như đã có theo bảng lượt).
          const firstRow: any = membersRes.data?.[0];
          setConfirmationAvailable(!firstRow || 'xac_nhan' in firstRow);
        }
        if (cancelled) return;
        // Mỗi lần chờ ký đường dẫn đều kiểm lại: người dùng có thể đã đăng
        // xuất hay đổi tài khoản trong lúc chờ, khi đó không ghi dữ liệu của
        // người trước vào màn hình và không mở kênh realtime không ai đóng.
        if (!mediaRes.error && mediaRes.data) {
          const resolvedMedia = await resolveMediaUrls(mediaRes.data.map(normalizeMediaRow));
          if (cancelled) return;
          setMedia(resolvedMedia);
          setMediaAvailable(true);
        }
        if (!storiesRes.error && storiesRes.data) {
          const signedStories = await Promise.all(
            storiesRes.data
              .map(normalizeStoryRow)
              .map(async (r) => ({ ...r, audio_url: r.audio_url ? await signedMediaUrl(r.audio_url) : r.audio_url })),
          );
          if (cancelled) return;
          setStories(signedStories);
          setStoriesAvailable(true);
        }
        // Chỉ đăng ký realtime cho bảng đã tồn tại, trên kênh riêng để lỗi của
        // kênh nâng cấp không làm kênh chính báo "mất kết nối".
        if (
          (!mediaRes.error && mediaRes.data) ||
          (!storiesRes.error && storiesRes.data) ||
          (!confirmationsRes.error && confirmationsRes.data)
        ) {
          const upChannel = client.channel('gia-pha-mau-nang-cap');
          if (!mediaRes.error && mediaRes.data) {
            upChannel.on(
              'postgres_changes',
              { event: '*', schema: 'public', table: 'member_media' },
              (payload) => {
                if (payload.eventType === 'INSERT' || payload.eventType === 'UPDATE') {
                  const incoming = normalizeMediaRow(payload.new);
                  void resolveMediaUrls([incoming]).then(([resolved]) => {
                  setMedia((prev) => {
                    const idx = prev.findIndex((x) => x.id === incoming.id);
                    return idx === -1 ? [...prev, resolved] : prev.map((x, i) => (i === idx ? resolved : x));
                  });
                  });
                } else if (payload.eventType === 'DELETE') {
                  const oldId = (payload.old as any)?.id;
                  if (oldId) setMedia((prev) => prev.filter((x) => x.id !== oldId));
                }
              },
            );
          }
          if (!storiesRes.error && storiesRes.data) {
            upChannel.on(
              'postgres_changes',
              { event: '*', schema: 'public', table: 'member_stories' },
              (payload) => {
                if (payload.eventType === 'INSERT' || payload.eventType === 'UPDATE') {
                  const incoming = normalizeStoryRow(payload.new);
                  void signedMediaUrl(incoming.audio_url).then((signed) => {
                    const resolved = { ...incoming, audio_url: signed };
                    setStories((prev) => {
                      const idx = prev.findIndex((x) => x.id === incoming.id);
                      return idx === -1 ? [...prev, resolved] : prev.map((x, i) => (i === idx ? resolved : x));
                    });
                  });
                } else if (payload.eventType === 'DELETE') {
                  const oldId = (payload.old as any)?.id;
                  if (oldId) setStories((prev) => prev.filter((x) => x.id !== oldId));
                }
              },
            );
          }
          if (!confirmationsRes.error && confirmationsRes.data) {
            upChannel.on(
              'postgres_changes',
              { event: 'INSERT', schema: 'public', table: 'member_confirmations' },
              (payload) => {
                const incoming = normalizeConfirmationRow(payload.new);
                setConfirmations((prev) =>
                  prev.some((x) => x.id === incoming.id) ? prev : [...prev, incoming],
                );
              },
            );
          }
          upChannel.subscribe();
          upgradeChannel = upChannel;
        }
      } catch (err: any) {
        if (!cancelled) {
          setRealtimeStatus('error');
          setLoadError('Không kết nối được máy chủ gia phả. Kiểm tra mạng rồi bấm "Thử lại".');
          console.error('loadInitial error:', err);
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }

    loadInitial();

    // Realtime không gửi SĐT / địa chỉ (cột người dùng không đọc thẳng
    // được): giữ giá trị đang có rồi hỏi lại máy chủ, gom nhiều người vào
    // một lần gọi.
    const contactQueue = new Set<string>();
    let contactTimer: ReturnType<typeof setTimeout> | null = null;
    const flushContacts = async () => {
      contactTimer = null;
      const ids = [...contactQueue];
      contactQueue.clear();
      if (cancelled || ids.length === 0) return;
      const res = await fetchContactMap(ids);
      if (cancelled || !res) return;
      const only = new Set(ids);
      setMembers((prev) => mergeContacts(prev, res.map, only));
      for (const id of ids) {
        if (canSeeContactRef.current(id)) contactLoadedRef.current.add(id);
        else contactLoadedRef.current.delete(id);
      }
    };
    const queueContactRefresh = (id: string) => {
      if (!seesSomeContactRef.current) return;
      contactQueue.add(id);
      if (!contactTimer) contactTimer = setTimeout(() => void flushContacts(), 600);
    };

    const channel = supabase
      .channel('gia-pha-mau-realtime')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'members' }, (payload) => {
        if (payload.eventType === 'INSERT' || payload.eventType === 'UPDATE') {
          const raw = (payload.new ?? {}) as Record<string, unknown>;
          const incoming = normalizeMemberRow(raw);
          if (!incoming.id) return;
          const hasContact = 'so_dien_thoai' in raw || 'dia_chi' in raw;
          // Database vừa có người đầu tiên: bỏ bộ dữ liệu mẫu đang hiện.
          const dropSample = needsSeedRef.current;
          needsSeedRef.current = false;
          setSupabaseNeedsSeed(false);
          setMembers((prevAll) => {
            const prev = dropSample ? [] : prevAll;
            const idx = prev.findIndex((m) => m.id === incoming.id);
            if (idx === -1) return [...prev, incoming];
            const copy = [...prev];
            copy[idx] = hasContact
              ? incoming
              : { ...incoming, so_dien_thoai: prev[idx].so_dien_thoai, dia_chi: prev[idx].dia_chi };
            return copy;
          });
          if (!hasContact) queueContactRefresh(incoming.id);
        } else if (payload.eventType === 'DELETE') {
          const oldId = (payload.old as any)?.id;
          if (oldId) {
            setMembers((prev) => prev.filter((m) => m.id !== oldId));
          }
        }
      })
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'pending_requests' },
        (payload) => {
          if (payload.eventType === 'INSERT' || payload.eventType === 'UPDATE') {
            const incoming = payload.new as PendingRequest;
            setRequests((prev) => {
              const idx = prev.findIndex((r) => r.req_id === incoming.req_id);
              const next = idx === -1 ? [...prev, incoming] : prev.map((r, i) => (i === idx ? incoming : r));
              return next.sort((a, b) => a.ts - b.ts);
            });
          } else if (payload.eventType === 'DELETE') {
            const oldId = (payload.old as any)?.req_id;
            if (oldId) {
              setRequests((prev) => prev.filter((r) => r.req_id !== oldId));
            }
          }
        }
      )
      .on('postgres_changes', { event: '*', schema: 'public', table: 'app_settings' }, (payload) => {
        if (payload.new && (payload.new as any).id === 'default') {
          setSettings(normalizeSettings(payload.new));
        }
      })
      .subscribe((status) => {
        if (status === 'SUBSCRIBED') {
          setRealtimeStatus('connected');
        } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
          setRealtimeStatus('error');
        }
      });

    const sb = supabase;
    return () => {
      cancelled = true;
      if (contactTimer) clearTimeout(contactTimer);
      sb.removeChannel(channel);
      if (upgradeChannel) sb.removeChannel(upgradeChannel);
    };
  }, [authReady, dataEpoch, bundledMembers, setContactMode]);

  /** Tải lại toàn bộ dữ liệu từ máy chủ (nút "Thử lại" khi lỗi mạng). */
  const reloadData = useCallback(() => setDataEpoch((n) => n + 1), []);

  const undoSeqRef = useRef(0);
  /**
   * Thêm một mục Hoàn tác, trả về mã của mục. `ops` = phần chênh lệch của
   * chính thao tác (xem src/utils/hoanTac.ts); chưa biết lúc gọi thì gắn sau
   * bằng attachUndoOps.
   */
  const pushUndo = useCallback((label: string, snapshot: Member[], ops?: UndoOps): number => {
    undoSeqRef.current += 1;
    const id = undoSeqRef.current;
    setUndoStack((prev) => [
      { id, label, timestamp: Date.now(), previousMembers: snapshot.map((m) => ({ ...m })), ops },
      ...prev.slice(0, 29),
    ]);
    return id;
  }, []);
  const attachUndoOps = useCallback((id: number, ops: UndoOps | undefined) => {
    if (!ops) return;
    setUndoStack((prev) => prev.map((u) => (u.id === id ? { ...u, ops } : u)));
  }, []);
  /** Thao tác không ghi được gì: bỏ mục Hoàn tác vừa thêm. */
  const dropUndo = useCallback((id: number) => {
    setUndoStack((prev) => prev.filter((u) => u.id !== id));
  }, []);

  /**
   * Ghi members qua RPC save_members, KHÓA THEO PHIÊN BẢN từng dòng.
   * expectedVersions: id -> version đã đọc (null = người mới). Bỏ trống =
   * lấy version đang có trên máy chủ (nạp dữ liệu mẫu / thay toàn bộ).
   * - Kiểm trước: đọc version hiện tại, lệch dòng nào thì KHÔNG ghi dòng
   *   nào và ném VersionConflictError.
   * - opts.approveReqId: ghi và đổi trạng thái đề xuất trong MỘT giao dịch
   *   (RPC approve_request); đề xuất đã được người khác xử lý thì ném
   *   RequestAlreadyDecidedError.
   * - SĐT / địa chỉ chỉ gửi khi người sửa xem được (hoặc người mới): không
   *   gửi thì máy chủ giữ nguyên.
   */
  const saveRowsVersionChecked = useCallback(
    async (
      rows: Member[],
      ctx: ChangeContext | ((m: Member) => ChangeContext) | undefined,
      expectedVersions?: Map<string, number | null>,
      opts: { approveReqId?: string; quiet?: boolean } = {},
    ): Promise<MemberWriteResult> => {
      const result: MemberWriteResult = { droppedIdMe: false, droppedChangeContext: false, droppedXacNhan: false };
      const client = supabase;
      if (!client || rows.length === 0) return result;
      const ctxFor = (m: Member) => (typeof ctx === 'function' ? ctx(m) : ctx);
      // quiet: lần ghi phụ (xếp lại thứ tự anh chị em sau khi xóa) hỏng thì
      // không báo lỗi lên màn hình; nơi gọi tự tải lại theo máy chủ.
      let baoLoi = !opts.quiet;
      const toastLoi = (msg: string) => {
        if (baoLoi) showToast(msg, 'error');
      };
      const mode = contactModeRef.current;
      if (mode === 'unknown') {
        const msg =
          'Chưa tải được số điện thoại và địa chỉ nên chưa lưu (để không ghi đè mất). Hãy tải lại trang rồi thử lại.';
        toastLoi(msg);
        throw new Error(msg);
      }
      const nameById = new Map(rows.map((r) => [r.id, r.ho_ten || r.id]));
      const conflictError = (ids: string[]) =>
        new VersionConflictError(ids, ids.map((id) => nameById.get(id) ?? id));

      // 1) Version hiện tại trên máy chủ (đọc theo từng đoạn 200 mã).
      const serverVersion = new Map<string, number>();
      for (const part of chunk(rows.map((r) => r.id), 200)) {
        const { data, error } = await client.from('members').select('id, version').in('id', part);
        if (error) {
          toastLoi(`Chưa lưu được: ${friendlyPermissionError(error.message)}`);
          throw error;
        }
        for (const r of data ?? []) {
          serverVersion.set(String((r as any).id), Math.max(1, Number((r as any).version) || 1));
        }
      }
      const expectedOf = (id: string): number | null =>
        expectedVersions ? (expectedVersions.get(id) ?? null) : (serverVersion.get(id) ?? null);
      if (expectedVersions) {
        const conflicts: string[] = [];
        for (const row of rows) {
          const expected = expectedOf(row.id);
          const server = serverVersion.get(row.id);
          if (expected === null) {
            if (server !== undefined) conflicts.push(row.id); // tưởng người mới nhưng đã có
          } else if (server === undefined || server !== expected) {
            conflicts.push(row.id);
          }
        }
        if (conflicts.length > 0) throw conflictError(conflicts);
      }

      // 2) Dựng các dòng gửi lên.
      // Người sửa xem được liên hệ của dòng này nhưng màn hình chưa tải hai ô
      // đó (vừa lọt vào chi): hỏi máy chủ trước, ô trống thì giữ giá trị máy
      // chủ. Không hỏi được thì dừng, không gửi ô trống đè lên giá trị thật.
      const chuaTai =
        mode === 'rpc'
          ? contactIdsToFetch(rows, {
              isNew: (id) => expectedOf(id) === null,
              canSee: canSeeContactRef.current,
              loaded: contactLoadedRef.current,
            })
          : [];
      let lienHeMayChu: ContactMap = {};
      if (chuaTai.length > 0) {
        const res = await fetchContactMap(chuaTai);
        if (!res) {
          const msg =
            'Chưa tải được số điện thoại và địa chỉ nên chưa lưu (để không ghi đè mất). Hãy tải lại trang rồi thử lại.';
          toastLoi(msg);
          throw new Error(msg);
        }
        lienHeMayChu = res.map;
      }
      const chuaTaiSet = new Set(chuaTai);
      const guiLienHe: string[] = [];
      const rpcRows = rows.map((m) => {
        const expected = expectedOf(m.id);
        const withContact = mode === 'legacy' || expected === null || canSeeContactRef.current(m.id);
        if (withContact) guiLienHe.push(m.id);
        const row = withContact && chuaTaiSet.has(m.id) ? fillUnloadedContact(m, lienHeMayChu[m.id]) : m;
        const { version: _v, updated_at: _u, ...rest } = stripToDbMember(row, ctxFor(m), withContact);
        return { ...rest, expected_version: expected };
      });
      // Lưu xong: hai ô trên máy chủ đúng bằng giá trị vừa gửi.
      const danhDauDaTai = () => {
        if (mode !== 'rpc') return;
        for (const id of guiLienHe) {
          if (!chuaTaiSet.has(id) && canSeeContactRef.current(id)) contactLoadedRef.current.add(id);
        }
      };
      const failOnRowResults = (results: unknown) => {
        const list = Array.isArray(results) ? results : [];
        const failedRows = list.filter((r: any) => r && r.ok === false);
        const ruleFailed = failedRows.filter((r: any) => r.reason === 'data_rule');
        if (ruleFailed.length > 0) {
          // Máy chủ chặn theo quy tắc dữ liệu: báo đúng người + lý do.
          const detail = ruleFailed
            .slice(0, 8)
            .map((r: any) => `${nameById.get(String(r.id)) ?? r.id}: ${r.message ?? 'sai quy tắc dữ liệu'}`)
            .join('; ');
          const more = ruleFailed.length > 8 ? ` (và ${ruleFailed.length - 8} dòng khác)` : '';
          throw new Error(`Chưa lưu vì dữ liệu chưa hợp lệ — ${detail}${more}`);
        }
        if (failedRows.length > 0) throw conflictError(failedRows.map((r: any) => String(r.id)));
      };
      const failOnRpcError = (error: { message: string; code?: string }): never => {
        const msg = isMissingRpc(error) ? SCHEMA_OUTDATED_MSG : friendlyPermissionError(error.message);
        toastLoi(`Chưa lưu được: ${msg}`);
        throw new Error(msg);
      };

      // 3a) Duyệt đề xuất: ghi + đổi trạng thái trong một giao dịch.
      if (opts.approveReqId) {
        const { data, error } = await client.rpc('approve_request', {
          p_req_id: opts.approveReqId,
          p_rows: rpcRows,
        });
        if (!error) {
          const out = (data ?? {}) as { ok?: boolean; reason?: string; results?: unknown };
          if (out.ok) {
            danhDauDaTai();
            return result;
          }
          if (out.reason === 'already_decided') throw new RequestAlreadyDecidedError();
          if (out.reason === 'earlier_pending') {
            throw new Error(EARLIER_PENDING_MSG);
          }
          failOnRowResults(out.results);
          throw new Error('Chưa duyệt được đề xuất. Hãy tải lại trang rồi thử lại.');
        }
        if (!isMissingRpc(error)) failOnRpcError(error);
        // Database bản cũ chưa có approve_request: ghi rồi đổi trạng thái (2 bước).
        const saved = await client.rpc('save_members', { rows: rpcRows });
        if (saved.error) failOnRpcError(saved.error);
        failOnRowResults(saved.data);
        const upd = await client
          .from('pending_requests')
          .update({ status: 'APPROVED' })
          .eq('req_id', opts.approveReqId)
          .eq('status', 'PENDING')
          .select('req_id');
        if (upd.error) failOnRpcError(upd.error);
        danhDauDaTai();
        return result;
      }

      // 3b) Lưu thường. Đợt rất lớn thì chia đoạn theo đời tăng dần (cùng
      // đời thì chồng trước vợ), để bố mẹ / chồng luôn được ghi trước hoặc
      // cùng đoạn với con / vợ.
      const MAX_PER_CALL = 1500;
      const batches =
        rpcRows.length <= MAX_PER_CALL
          ? [rpcRows]
          : chunk(
              [...rpcRows].sort(
                (x, y) =>
                  Number(x.doi) - Number(y.doi) ||
                  Number(x.vai_tro === 'vo_dau') - Number(y.vai_tro === 'vo_dau'),
              ),
              MAX_PER_CALL,
            );
      // Mỗi lần gọi save_members là "tất cả hoặc không" (máy chủ hoàn lại cả
      // đoạn nếu một dòng hỏng). Đợt trên 1.500 dòng phải gọi nhiều lần: đoạn
      // sau hỏng thì các đoạn trước ĐÃ nằm trong database, phải nói đúng như vậy.
      let daLuu = 0;
      const baoLoiTruoc = baoLoi;
      for (const batch of batches) {
        try {
          const { data, error } = await client.rpc('save_members', { rows: batch });
          if (error) failOnRpcError(error);
          failOnRowResults(data);
        } catch (err) {
          if (daLuu === 0) throw err;
          baoLoi = baoLoiTruoc;
          const lyDo = err instanceof Error ? err.message : String(err);
          const msg = `Mới lưu được ${daLuu}/${rpcRows.length} người (các đời trên). ${rpcRows.length - daLuu} người còn lại CHƯA lưu: ${lyDo}`;
          toastLoi(msg);
          throw new PartialSaveError(msg, daLuu, rpcRows.length);
        }
        daLuu += batch.length;
        // Từ đoạn thứ hai: lỗi được báo bằng một câu "mới lưu được một phần".
        baoLoi = false;
      }
      baoLoi = baoLoiTruoc;
      danhDauDaTai();
      return result;
    },
    [showToast],
  );

  // Xóa hàng members kèm ngữ cảnh: cập nhật 5 cột last_* ngay trước khi xóa
  // để trigger DELETE chép đúng ai/nguồn/xác nhận từ dòng cũ. Chưa có cột
  // ngữ cảnh thì bỏ qua bước cập nhật và xóa như cũ.
  const deleteMembersWithContext = useCallback(
    async (ids: string[], ctx: ChangeContext) => {
      if (!supabase || ids.length === 0) return;
      const { error: ctxError } = await supabase
        .from('members')
        .update(changeContextColumns(ctx))
        .in('id', ids);
      if (ctxError && !isMissingChangeContextColumnError(ctxError)) {
        // Không chặn việc xóa vì lỗi ghi ngữ cảnh; trigger vẫn ghi dòng '*'
        // với ngữ cảnh cũ/mặc định 'delete'.
        console.warn('Không ghi được ngữ cảnh trước khi xóa:', ctxError.message);
      }
      // Một lệnh xóa cho cả nhóm: máy chủ chỉ cho xóa khi không còn ai ngoài
      // nhóm này nối vào những người bị xóa.
      const { error } = await supabase.from('members').delete().in('id', ids);
      if (error) {
        const nameOf = (id: string) => membersRef.current.find((m) => m.id === id)?.ho_ten || id;
        const msg = friendlyPermissionError(error.message, nameOf);
        showToast(`Chưa xóa được: ${msg}`, 'error');
        throw new Error(msg);
      }
    },
    [showToast],
  );

  /** Dựng ngữ cảnh mặc định từ "Bạn là ai" + thông tin caller cung cấp. */
  const buildContext = useCallback(
    (partial: {
      source: ChangeSource;
      confirmedBy?: string;
      changedBy?: string;
      batchId?: string;
      requestId?: string;
    }): ChangeContext =>
      makeChangeContext({
        changedBy: partial.changedBy ?? editorName,
        source: partial.source,
        confirmedBy: partial.confirmedBy ?? editorName,
        batchId: partial.batchId,
        requestId: partial.requestId,
      }),
    [editorName],
  );

  /**
   * Đồng bộ ghi chú vợ/chồng khi đổi tên: với mỗi người vừa đổi ho_ten, thay
   * tên cũ -> tên mới (kể cả dạng Title Case) trong ghi_chu của phối ngẫu và
   * đưa hàng phối ngẫu vào cùng lượt lưu. Chỉ đụng ghi chú của phối ngẫu.
   */
  const withSpouseNoteSync = useCallback(
    (updatedRows: Member[], replaceAll = false): Member[] => {
      const currentById = new Map(members.map((m) => [m.id, m]));
      const result = new Map(updatedRows.map((m) => [m.id, m]));
      const allKnown = new Map([...currentById, ...result]);
      for (const updated of updatedRows) {
        const current = currentById.get(updated.id);
        if (!current) continue;
        const spouseIds = new Set<string>();
        for (const version of [current, updated]) {
          if (version.vai_tro === 'xuat_dinh') {
            for (const m of allKnown.values()) {
              if (m.vai_tro === 'vo_dau' && m.id_chong === version.id) spouseIds.add(m.id);
            }
          } else if (version.vai_tro === 'vo_dau' && version.id_chong) {
            spouseIds.add(version.id_chong);
          }
        }
        // Ghi chú của chính người vừa sửa: vợ thì đoạn "vợ của …" luôn
        // khớp tên chồng theo id_chong (kể cả khi chỉ sửa tên vợ, hoặc
        // khôi phục tên chồng từ lịch sử — kéo theo ghi chú phối ngẫu).
        {
          const selfBase = result.get(updated.id) ?? updated;
          let selfNote = selfBase.ghi_chu;
          if (updated.vai_tro === 'vo_dau' && updated.id_chong) {
            const husband = allKnown.get(updated.id_chong);
            if (husband) {
              selfNote = canonicalSpouseLabelNote(
                canonicalWifeOfNote(selfNote, husband.ho_ten), 'Chồng', husband.ho_ten);
            }
          }
          if (selfNote !== selfBase.ghi_chu) {
            result.set(updated.id, { ...selfBase, ghi_chu: selfNote });
          }
        }
        for (const spouseId of spouseIds) {
          if (spouseId === updated.id) continue;
          if (replaceAll && !result.has(spouseId)) continue;
          const base = result.get(spouseId) ?? currentById.get(spouseId);
          if (!base) continue;
          let syncedNote = syncSpouseNoteName(base.ghi_chu, current.ho_ten, updated.ho_ten);
          // Chuẩn hoá theo quan hệ thật: ghi chú vợ khớp tên chồng mới
          // dù đang ghi tên trung gian sai; ghi chú chồng khớp tên vợ mới.
          if (base.vai_tro === 'vo_dau' && base.id_chong === updated.id) {
            syncedNote = canonicalSpouseLabelNote(
              canonicalWifeOfNote(syncedNote, updated.ho_ten), 'Chồng', updated.ho_ten);
          } else if (updated.vai_tro === 'vo_dau' && updated.id_chong === base.id) {
            syncedNote = canonicalSpouseLabelNote(syncedNote, 'Vợ', updated.ho_ten);
          }
          if (syncedNote === base.ghi_chu) continue;
          result.set(spouseId, {
            ...base,
            ghi_chu: syncedNote,
            version: result.has(spouseId) ? base.version : (base.version || 1) + 1,
          });
        }
      }
      return [...result.values()];
    },
    [members],
  );

  /** Đọc lại toàn bộ members mới nhất từ Supabase (sau lệch version). */
  const fetchFreshMembers = useCallback(async (): Promise<Member[]> => {
    if (!isSupabaseConfigured || !supabase) return members;
    const [rowsRes, contactsRes] = await Promise.all([fetchMemberRows(), fetchContactMap()]);
    if (rowsRes.error || !rowsRes.data) return members;
    let fresh = rowsRes.data.map(normalizeMemberRow);
    if (contactsRes) {
      setContactMode(contactsRes.mode);
      fresh = mergeContacts(fresh, contactsRes.map);
      contactLoadedRef.current =
        contactsRes.mode === 'rpc' ? contactVisibleIds(fresh, contactViewerNow()) : new Set();
    } else {
      // Không đọc lại được SĐT / địa chỉ: giữ giá trị đang có trên màn hình.
      const old = new Map(members.map((m) => [m.id, m]));
      fresh = fresh.map((m) => {
        const o = old.get(m.id);
        return o ? { ...m, so_dien_thoai: o.so_dien_thoai, dia_chi: o.dia_chi } : m;
      });
    }
    if (fresh.length === 0) return members;
    setMembers(fresh);
    membersRef.current = fresh;
    return fresh;
  }, [members, setContactMode]);

  /** Đọc lại danh sách đề xuất (sau khi phát hiện người khác vừa xử lý). */
  const fetchFreshRequests = useCallback(async (): Promise<void> => {
    const client = supabase;
    if (!isSupabaseConfigured || !client) return;
    const res = await fetchAllRows<any>((from, to) =>
      client
        .from('pending_requests')
        .select('*', { count: 'exact' })
        .order('ts', { ascending: true })
        .order('req_id', { ascending: true })
        .range(from, to),
    );
    if (res.error || !res.data) return;
    requestsRef.current = res.data as PendingRequest[];
    setRequests(res.data as PendingRequest[]);
  }, []);

  // ===== Mục 4: xác nhận cả họ =====
  // Ghi trạng thái xac_nhan qua đường ghi members thường (UPDATE từng
  // phần + khóa version + ngữ cảnh nhật ký source='xac_nhan'), không qua
  // RPC save_members để bản RPC cũ (chưa có cột xac_nhan) không nuốt mất
  // thay đổi. Chưa chạy migration mục 4: báo cần kích hoạt, không ghi.
  const writeConfirmationState = useCallback(
    async (
      memberId: string,
      next: XacNhanStatus,
      opts: {
        changedBy: string;
        confirmedBy: string;
        boi?: string;
        luc?: string | null;
        retryFresh?: boolean;
      },
    ): Promise<boolean> => {
      const member = membersRef.current.find((m) => m.id === memberId);
      if (!member) return false;
      const boi = opts.boi ?? member.xac_nhan_boi ?? '';
      const luc = opts.luc !== undefined ? opts.luc : (member.xac_nhan_luc ?? null);
      if (member.xac_nhan === next && boi === (member.xac_nhan_boi ?? '') && luc === (member.xac_nhan_luc ?? null)) {
        return true;
      }
      const applyLocal = (version: number, lucOverride?: string | null) => {
        const updated = { ...member, xac_nhan: next, xac_nhan_boi: boi, xac_nhan_luc: lucOverride !== undefined ? lucOverride : luc, version };
        membersRef.current = membersRef.current.map((m) => (m.id === memberId ? updated : m));
        setMembers((prev) => prev.map((m) => (m.id === memberId ? updated : m)));
      };
      if (!isSupabaseConfigured || !supabase) {
        applyLocal((member.version || 1) + 1);
        persistLocal(membersRef.current);
        return true;
      }
      // Trạng thái suy ra (chờ duyệt, tranh chấp, trả về "chưa") không do
      // ai bấm nút: chỉ máy của Admin ghi lên máy chủ, ghi thẳng 3 cột xác
      // nhận (khóa version). Máy người khác bỏ qua, không báo lỗi.
      if (opts.boi === undefined) {
        if (role !== 'admin') return false;
        return adminWriteDerivedState(memberId, member, next, boi, luc, opts, applyLocal);
      }
      // Nút Xác nhận / gỡ xác nhận: qua RPC confirm_member (chỉ đổi 3 cột
      // xác nhận, tên người xác nhận lấy theo tài khoản, khóa version).
      const { data: rpcData, error: rpcError } = await supabase.rpc('confirm_member', {
        p_id: memberId,
        p_xac_nhan: next,
        p_boi: boi,
        p_version: member.version || 1,
        p_changed_by: opts.changedBy,
        p_confirmed_by: opts.confirmedBy,
      });
      if (!rpcError) {
        const row = Array.isArray(rpcData) ? rpcData[0] : rpcData;
        if (row && typeof row.version === 'number') {
          // Giờ xác nhận lấy giờ máy chủ RPC trả về, không lấy giờ máy khách.
          applyLocal(row.version, row.xac_nhan_luc ? String(row.xac_nhan_luc) : luc);
          return true;
        }
        // RPC không trả hàng = lệch version: đọc bản mới, thử lại 1 lần.
        if (!opts.retryFresh) {
          const fresh = await fetchFreshMembers();
          membersRef.current = fresh;
          return writeConfirmationState(memberId, next, { ...opts, retryFresh: true });
        }
        showToast('Thông tin người này vừa được sửa trên máy khác. Hãy mở lại thẻ rồi thử lại.', 'error');
        return false;
      }
      if (isMissingRpc(rpcError) || isMissingConfirmationError(rpcError)) {
        setConfirmationAvailable(false);
        showToast(XAC_NHAN_NOT_ACTIVATED_MSG, 'info');
        return false;
      }
      showToast(`Chưa ghi được xác nhận: ${friendlyPermissionError(rpcError.message)}`, 'error');
      return false;
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [fetchFreshMembers, persistLocal, role, showToast],
  );

  /**
   * Admin ghi trạng thái xác nhận suy ra (chờ duyệt / tranh chấp) thẳng vào
   * 3 cột xác nhận, khóa theo version, kèm ngữ cảnh nhật ký.
   */
  async function adminWriteDerivedState(
    memberId: string,
    member: Member,
    next: XacNhanStatus,
    boi: string,
    luc: string | null,
    opts: { changedBy: string; confirmedBy: string; retryFresh?: boolean },
    applyLocal: (version: number, lucOverride?: string | null) => void,
  ): Promise<boolean> {
    if (!supabase) return false;
    const ctx = buildContext({
      source: 'xac_nhan',
      changedBy: opts.changedBy,
      confirmedBy: opts.confirmedBy,
    });
    const { data, error } = await supabase
      .from('members')
      .update({
        xac_nhan: next,
        xac_nhan_boi: boi,
        xac_nhan_luc: luc,
        version: (member.version || 1) + 1,
        updated_at: new Date().toISOString(),
        ...changeContextColumns(ctx),
      })
      .eq('id', memberId)
      .eq('version', member.version || 1)
      .select('id, version');
    if (error) {
      if (isMissingConfirmationError(error)) {
        setConfirmationAvailable(false);
        showToast(XAC_NHAN_NOT_ACTIVATED_MSG, 'info');
        return false;
      }
      showToast(`Chưa ghi được trạng thái xác nhận: ${friendlyPermissionError(error.message)}`, 'error');
      return false;
    }
    if (!data || data.length === 0) {
      // Lệch version (vừa có người sửa): bỏ qua lần này, trạng thái sẽ được
      // tính lại ở lần thay đổi kế tiếp.
      return false;
    }
    applyLocal((member.version || 1) + 1);
    return true;
  }

  /** Tính lại trạng thái một người từ lượt Đúng + đề xuất chờ, ghi nếu đổi. */
  const reevaluateConfirmation = useCallback(
    async (
      memberId: string,
      opts: {
        changedBy: string;
        confirmedBy: string;
        confirmations?: MemberConfirmation[];
        requests?: PendingRequest[];
      },
    ): Promise<XacNhanStatus | null> => {
      const member = membersRef.current.find((m) => m.id === memberId);
      if (!member) return null;
      const next = evaluateConfirmationState({
        current: member.xac_nhan ?? 'chua',
        confirmations: opts.confirmations ?? confirmationsRef.current,
        pendingRequests: opts.requests ?? requestsRef.current,
        memberId,
      });
      if (next !== member.xac_nhan) {
        await writeConfirmationState(memberId, next, {
          changedBy: opts.changedBy,
          confirmedBy: opts.confirmedBy,
        });
      }
      return next;
    },
    [writeConfirmationState],
  );

  /**
   * Bấm "Đúng" ở trang xác nhận theo chi: lưu 1 lượt member_confirmations
   * (tên + quan hệ TỰ KHAI), rồi tính lại trạng thái (đủ 2 người khác
   * nhau + không đề xuất chờ -> cho_duyet).
   */
  const submitDungConfirmation = useCallback(
    async (member: Member, byName: string, relation: string, note = '') => {
      const cleanName = byName.trim();
      const cleanRelation = relation.trim();
      if (!cleanName) throw new Error('Vui lòng nhập họ tên của bạn (người xác nhận).');
      if (!cleanRelation) throw new Error('Vui lòng nhập quan hệ của bạn với người được xác nhận.');
      if (!isSupabaseConfigured || !supabase) {
        throw new Error(LOCAL_TRIAL_MSG);
      }
      if (isSharedAccount) throw new Error(SHARED_CANNOT_CONFIRM_MSG);
      const { data, error } = await supabase
        .from('member_confirmations')
        .insert({
          member_id: member.id,
          by_name: cleanName,
          relation: cleanRelation,
          verdict: 'dung',
          note: note.trim(),
        })
        .select('*')
        .single();
      if (error) {
        if (isMissingConfirmationError(error)) {
          setConfirmationAvailable(false);
          throw new Error(XAC_NHAN_NOT_ACTIVATED_MSG);
        }
        throw new Error(`Chưa lưu được lượt xác nhận: ${friendlyPermissionError(error.message)}`);
      }
      const saved = normalizeConfirmationRow(data);
      const nextConfirmations = [...confirmationsRef.current, saved];
      confirmationsRef.current = nextConfirmations;
      setConfirmations(nextConfirmations);
      const state = await reevaluateConfirmation(member.id, {
        changedBy: cleanName,
        confirmedBy: `${cleanName} (${cleanRelation}) bấm "Đúng" — tên tự khai, là gợi ý không phải bằng chứng`,
        confirmations: nextConfirmations,
      });
      showToast(
        state === 'cho_duyet'
          ? `Đã ghi lượt "Đúng" cho ${member.ho_ten}. Đã đủ 2 người xác nhận, chờ Admin duyệt.`
          : `Đã ghi lượt "Đúng" cho ${member.ho_ten}. Cảm ơn bạn đã kiểm tra giúp.`,
        'success',
      );
      return saved;
    },
    [isSharedAccount, reevaluateConfirmation, showToast],
  );

  /** Chỉ Admin: duyệt da_xac_nhan (kèm người duyệt + thời điểm, ghi nhật ký). */
  const adminApproveConfirmation = useCallback(
    async (member: Member, adminName: string) => {
      const clean = adminName.trim();
      if (!clean) throw new Error('Hãy điền tên của bạn (Admin) trước khi duyệt xác nhận.');
      const ok = await writeConfirmationState(member.id, 'da_xac_nhan', {
        changedBy: clean,
        confirmedBy: `Admin ${clean} duyệt "Đã xác nhận" (lượt Đúng là tên tự khai — gợi ý, không phải bằng chứng)`,
        boi: clean,
        luc: new Date().toISOString(),
      });
      if (ok) showToast(`Đã duyệt xác nhận cho ${member.ho_ten}.`, 'success');
      return ok;
    },
    [showToast, writeConfirmationState],
  );

  /**
   * Lệnh 016: nút "Xác nhận thông tin đúng" trong hồ sơ. Thành viên hoặc
   * Admin gõ tên -> chuyển ngay da_xac_nhan (tích xanh), không cần Admin
   * duyệt. App tự ghi người + giờ (xac_nhan_boi/luc + nhật ký). Kèm 1 lượt
   * "Đúng" trong member_confirmations (lỗi bảng này không chặn xác nhận).
   */
  const confirmMember = useCallback(
    async (member: Member, byName: string) => {
      const clean = byName.trim().replace(/\s+/g, ' ');
      if (!clean) throw new Error('Vui lòng gõ tên của bạn (người xác nhận).');
      if (isSharedAccount) throw new Error(SHARED_CANNOT_CONFIRM_MSG);
      const asRole: 'member' | 'admin' = role === 'admin' ? 'admin' : 'member';
      const boi = confirmBoi(asRole, clean);
      const ok = await writeConfirmationState(member.id, 'da_xac_nhan', {
        changedBy: clean,
        confirmedBy: boi,
        boi,
        luc: new Date().toISOString(),
      });
      if (!ok) return false;
      if (isSupabaseConfigured && supabase) {
        const { data, error } = await supabase
          .from('member_confirmations')
          .insert({ member_id: member.id, by_name: clean, relation: '', verdict: 'dung', note: boi })
          .select('*')
          .single();
        if (!error && data) {
          const next = [...confirmationsRef.current, normalizeConfirmationRow(data)];
          confirmationsRef.current = next;
          setConfirmations(next);
        }
      }
      showToast(`Đã xác nhận thông tin của ${member.ho_ten}.`, 'success');
      return true;
    },
    [isSharedAccount, role, showToast, writeConfirmationState],
  );

  /** Lệnh 016: chỉ Admin gỡ xác nhận (ghi người gỡ + giờ). */
  const adminRevokeConfirmation = useCallback(
    async (member: Member, adminName: string) => {
      const clean = adminName.trim().replace(/\s+/g, ' ');
      if (role !== 'admin') throw new Error('Chỉ Admin được gỡ xác nhận.');
      if (!clean) throw new Error('Vui lòng gõ tên Admin trước khi gỡ xác nhận.');
      const boi = revokeBoi(clean);
      const ok = await writeConfirmationState(member.id, 'chua', {
        changedBy: clean,
        confirmedBy: `${boi} (trước đó: ${member.xac_nhan_boi || 'Admin xác nhận'})`,
        boi,
        luc: new Date().toISOString(),
      });
      if (ok) showToast(`Đã gỡ xác nhận của ${member.ho_ten}.`, 'success');
      return ok;
    },
    [role, showToast, writeConfirmationState],
  );

  /**
   * Xuất bản cuối: ghi lý do cho từng người chưa da_xac_nhan vào nhật ký
   * (ghi chú ngữ cảnh source='xac_nhan', tiền tố [Xuất bản cuối] — trigger
   * mục 4 ghi 1 dòng member_changes cho mỗi người) và trả về để caller
   * ghi thêm vào bảng exports (cột note).
   */
  const logFinalExportReasons = useCallback(
    async (
      items: { memberId: string; hoTen: string; reason: string }[],
      exportedBy: string,
    ): Promise<number> => {
      if (!isSupabaseConfigured || !supabase || items.length === 0) return 0;
      const batchId = newBatchId();
      let logged = 0;
      for (const item of items) {
        const ctx = buildContext({
          source: 'xac_nhan',
          changedBy: exportedBy.trim(),
          confirmedBy: `[Xuất bản cuối] ${item.hoTen} chưa xác nhận — lý do Admin ghi: ${item.reason.trim()}`,
          batchId,
        });
        const { error } = await supabase
          .from('members')
          .update(changeContextColumns(ctx))
          .eq('id', item.memberId);
        if (!error) logged += 1;
        else console.warn('Không ghi được lý do xuất bản cuối:', error.message);
      }
      return logged;
    },
    [buildContext],
  );

  // ===== Nhắc giỗ cá nhân (localStorage trên máy này) =====
  const toggleGioSelected = useCallback((memberId: string, selected: boolean) => {
    setGioSelectedIds((prev) => {
      const next = selected
        ? [...new Set([...prev, memberId])]
        : prev.filter((id) => id !== memberId);
      saveGioSelected(next);
      return next;
    });
  }, []);
  const clearGioSelected = useCallback(() => {
    saveGioSelected([]);
    setGioSelectedIds([]);
  }, []);
  const setGioRemindMocs = useCallback((mocs: GioRemindMoc[]) => {
    const next = normalizeGioMocs(mocs);
    saveGioRemindMocs(next);
    setGioRemindMocsState(next);
  }, []);

  // Upsert batch of members to Supabase or LocalStorage, kèm ngữ cảnh nhật ký.
  const upsertMembersBatch = useCallback(
    async (
      updatedRows: Member[],
      replaceAll = false,
      ctx?: ChangeContext | ((m: Member) => ChangeContext),
      expectedVersions?: Map<string, number | null>,
      opts: { approveReqId?: string } = {},
    ): Promise<MemberWriteResult> => {
      // Lệnh 016: sửa thông tin người đã xác nhận (tích xanh) -> tự bỏ
      // tích, lý do "đã sửa sau xác nhận" (xac_nhan_boi + nhật ký). Chỉ
      // đổi thu_tu/version thì giữ tích. replaceAll (nạp/nhập toàn bộ)
      // giữ nguyên trạng thái trong dữ liệu nhập.
      if (!replaceAll) {
        const prevById = new Map(membersRef.current.map((m) => [m.id, m]));
        const untickedIds = new Set<string>();
        const untickAt = new Date().toISOString();
        updatedRows = updatedRows.map((row) => {
          const unticked = untickIfEditedAfterConfirm(prevById.get(row.id), row, untickAt);
          if (!unticked) return row;
          untickedIds.add(row.id);
          return unticked;
        });
        if (untickedIds.size > 0) {
          const baseCtx = ctx;
          ctx = (m: Member): ChangeContext => {
            const base =
              typeof baseCtx === 'function'
                ? baseCtx(m)
                : (baseCtx ?? buildContext({ source: 'admin_direct' }));
            if (!untickedIds.has(m.id)) return base;
            const reason = `Bỏ tích xanh: ${LY_DO_SUA_SAU_XAC_NHAN}`;
            return { ...base, confirmedBy: base.confirmedBy ? `${base.confirmedBy} — ${reason}` : reason };
          };
        }
      }
      const updatedMap = new Map(updatedRows.map((m) => [m.id, m]));
      const beforeAll = membersRef.current;
      const beforeAllById = new Map(beforeAll.map((m) => [m.id, m]));
      const applyRaw = (prev: Member[]): Member[] => {
        if (replaceAll) return updatedRows;
        const existingIds = new Set(prev.map((m) => m.id));
        const next = prev.map((m) => updatedMap.get(m.id) ?? m);
        for (const m of updatedRows) {
          if (!existingIds.has(m.id)) next.push(m);
        }
        return next;
      };
      // Mỗi lần ghi xếp lại anh chị em của những người vừa ghi theo tuổi (lớn
      // trước), chỉ ở nhà đã đủ năm sinh; nhà còn người chưa rõ năm sinh giữ
      // thứ tự phả (xem reassignThuTuByAge). Anh chị em bị đổi thứ tự được GỬI KÈM lên máy chủ (extras):
      // trước 1/2027 thứ tự mới chỉ có trên máy vừa sửa, máy khác và bản in
      // vẫn thấy thứ tự cũ.
      const rawAll = applyRaw(beforeAll);
      const order = replaceAll
        ? { next: reassignThuTuByAge(rawAll), extras: [] as Member[] }
        : planSiblingOrder(
            beforeAll,
            rawAll,
            new Set(updatedMap.keys()),
            isSupabaseConfigured ? canEditMemberRef.current : () => true,
          );
      // Tính ngay (không đợi React chạy hàm cập nhật lúc vẽ lại): bản chạy thử
      // lưu nextAll vào máy ở cuối hàm. Trước đây nextAll được gán trong hàm
      // cập nhật nên có khi vẫn là [] lúc lưu, làm mất hết dữ liệu chạy thử.
      const nextAll = order.next;
      const nextById = new Map(nextAll.map((m) => [m.id, m]));
      const rawById = new Map(rawAll.map((m) => [m.id, m]));
      /** thu_tu mới của những người bị việc xếp lại đổi thứ tự. */
      const thuTuMoi = new Map<string, number>();
      for (const m of nextAll) {
        if (rawById.get(m.id)?.thu_tu !== m.thu_tu) thuTuMoi.set(m.id, m.thu_tu);
      }
      /** Mọi người lần ghi này đổi trên màn hình (để trả về khi ghi lỗi). */
      const changedIds = new Set<string>([...updatedMap.keys(), ...thuTuMoi.keys()]);
      membersRef.current = nextAll;
      setMembers((prev) => {
        const raw = applyRaw(prev);
        if (thuTuMoi.size === 0) return raw;
        return raw.map((m) => {
          const t = thuTuMoi.get(m.id);
          return t !== undefined && t !== m.thu_tu ? { ...m, thu_tu: t } : m;
        });
      });
      const undoOps = replaceAll ? undefined : undoOpsFromDiff(beforeAll, nextAll);

      if (isSupabaseConfigured && supabase) {
        try {
          // Gửi đúng bản đang hiện (thu_tu sau khi xếp lại) + anh chị em đi kèm.
          const rowsToSend = [...updatedRows.map((r) => nextById.get(r.id) ?? r), ...order.extras];
          let expected = expectedVersions;
          if (expected && order.extras.length > 0) {
            expected = new Map(expected);
            for (const e of order.extras) expected.set(e.id, beforeAllById.get(e.id)?.version ?? e.version);
          }
          const writeResult = await saveRowsVersionChecked(rowsToSend, ctx, expected, opts);
          setSupabaseNeedsSeed(false);
          return { ...writeResult, undoOps };
        } catch (err) {
          // Lệch version: trạng thái local vừa cập nhật lạc quan không còn
          // đúng — đọc lại bản mới nhất từ máy chủ rồi mới báo lỗi lên trên.
          if (err instanceof VersionConflictError) {
            await fetchFreshMembers();
            showToast(err.message, 'error');
          } else if (replaceAll) {
            // Nạp / thay toàn bộ bị lỗi giữa chừng: trả màn hình về như cũ
            // rồi hiện đúng những gì máy chủ đang có.
            setMembers(beforeAll);
            await fetchFreshMembers().catch(() => undefined);
          } else {
            // Lỗi khác (không có quyền, mất mạng...): bỏ phần cập nhật lạc
            // quan, đưa các hàng vừa đổi về như trước rồi đọc lại máy chủ.
            setMembers((prev) =>
              prev
                .filter((m) => beforeAllById.has(m.id) || !changedIds.has(m.id))
                .map((m) => (changedIds.has(m.id) ? (beforeAllById.get(m.id) ?? m) : m)),
            );
            await fetchFreshMembers().catch(() => undefined);
          }
          throw err;
        }
      }
      persistLocal(nextAll);
      return { droppedIdMe: false, droppedChangeContext: false, droppedXacNhan: false, undoOps };
    },
    [buildContext, fetchFreshMembers, persistLocal, saveRowsVersionChecked, showToast]
  );

  // Admin: nạp bộ dữ liệu MẪU kèm app lên máy chủ (khi database còn trống).
  const seedBundledCsvToSupabase = useCallback(async () => {
    await upsertMembersBatch(
      bundledMembers,
      true,
      buildContext({ source: 'import_csv', confirmedBy: 'Dữ liệu mẫu kèm theo app' }),
    );
    showToast(`Đã nạp ${bundledMembers.length} người của bộ dữ liệu mẫu lên máy chủ.`, 'success');
  }, [buildContext, bundledMembers, showToast, upsertMembersBatch]);

  /**
   * Đăng nhập chỉ bằng mật khẩu: tài khoản dùng chung (email do database
   * trả về, người dùng không phải gõ) hoặc tài khoản Admin kiểu cũ
   * (VITE_ADMIN_EMAIL). Không đăng nhập được thì ném Error kèm câu báo
   * tiếng Việt để màn hình hiện ngay dưới ô mật khẩu.
   */
  /**
   * Phần chung sau khi đăng nhập bằng mật khẩu: vai trò lấy theo bảng tài
   * khoản (không tin app_metadata của phiên). Chưa được duyệt, bị khóa, hoặc
   * cần quyền Admin mà không có thì đăng xuất lại và ném Error tiếng Việt.
   */
  const finishPasswordLogin = useCallback(
    async (session: Session, asAdmin: boolean): Promise<UserRole> => {
      await resolveAccess(session);
      const nextRole = accessRoleRef.current;
      const acc = accountRef.current;
      if (nextRole === 'guest' || (asAdmin && nextRole !== 'admin')) {
        await supabase?.auth.signOut({ scope: 'local' }).catch(() => undefined);
        throw new Error(
          nextRole !== 'guest'
            ? 'Tài khoản này không có quyền Admin.'
            : acc?.status === 'khoa'
              ? 'Tài khoản này đang bị khóa. Hãy báo Admin (trưởng họ).'
              : 'Tài khoản này chưa được duyệt để xem gia phả. Hãy báo Admin (trưởng họ).',
        );
      }
      showToast(
        acc?.dung_chung
          ? 'Đã đăng nhập tài khoản dùng chung.'
          : nextRole === 'admin'
            ? 'Đã đăng nhập quyền Admin.'
            : 'Đã đăng nhập.',
        'success',
      );
      return nextRole;
    },
    [resolveAccess, showToast],
  );

  const loginWithPassword = useCallback(
    async (password: string, asAdmin = false): Promise<UserRole> => {
      if (!isSupabaseConfigured || !supabase) {
        // Bản chạy thử trên máy (chưa nối máy chủ): không có tài khoản.
        setRole('admin');
        return 'admin';
      }
      const email = asAdmin ? loginEmailFor(true) : sharedLoginEmail || loginEmailFor(false);
      if (!email) {
        throw new Error(
          asAdmin
            ? 'Lối đăng nhập Admin bằng mật khẩu chưa bật. Hãy đăng nhập bằng Google hoặc email.'
            : 'Tài khoản dùng chung chưa được bật. Hãy báo Admin (trưởng họ).',
        );
      }
      if (!password.trim()) throw new Error('Hãy nhập mật khẩu.');
      const { data, error } = await supabase.auth.signInWithPassword({
        email,
        password: password.trim(),
      });
      if (error || !data.session) {
        if (error && isNetworkError(error)) {
          throw new Error('Không kết nối được máy chủ. Hãy kiểm tra mạng rồi thử lại.');
        }
        throw new Error(error ? friendlyAuthError(error.message) : 'Chưa đăng nhập được. Hãy thử lại.');
      }
      return finishPasswordLogin(data.session, asAdmin);
    },
    [finishPasswordLogin, setRole, sharedLoginEmail],
  );

  /**
   * Đăng nhập bằng tên đăng nhập + mật khẩu (tài khoản Admin cấp sẵn).
   * Database đổi tên sang email kỹ thuật của tài khoản rồi đăng nhập bằng
   * email đó. Không đăng nhập được thì ném Error kèm câu báo tiếng Việt.
   */
  const loginWithUsername = useCallback(
    async (username: string, password: string): Promise<UserRole> => {
      if (!isSupabaseConfigured || !supabase) throw new Error('Chưa nối máy chủ gia phả.');
      const name = normalizeLoginName(username);
      if (!name) throw new Error('Hãy nhập tên đăng nhập.');
      if (!password.trim()) throw new Error('Hãy nhập mật khẩu.');
      if (!LOGIN_NAME_RE.test(name)) throw new Error(WRONG_NAME_OR_PASSWORD);
      const { data: email, error: lookupError } = await supabase.rpc('login_name_email', { p_name: name });
      if (lookupError) {
        if (isNetworkError(lookupError)) {
          throw new Error('Không kết nối được máy chủ. Hãy kiểm tra mạng rồi thử lại.');
        }
        if (isMissingRpc(lookupError)) {
          throw new Error('Máy chủ chưa bật đăng nhập bằng tên đăng nhập. Hãy báo Admin (trưởng họ).');
        }
        throw new Error(friendlyAuthError(lookupError.message));
      }
      if (typeof email !== 'string' || !email) throw new Error(WRONG_NAME_OR_PASSWORD);
      const { data, error } = await supabase.auth.signInWithPassword({ email, password: password.trim() });
      if (error || !data.session) {
        if (error && isNetworkError(error)) {
          throw new Error('Không kết nối được máy chủ. Hãy kiểm tra mạng rồi thử lại.');
        }
        if (error && /invalid login credentials/i.test(error.message)) throw new Error(WRONG_NAME_OR_PASSWORD);
        throw new Error(error ? friendlyAuthError(error.message) : 'Chưa đăng nhập được. Hãy thử lại.');
      }
      return finishPasswordLogin(data.session, false);
    },
    [finishPasswordLogin],
  );

  /**
   * Người dùng tài khoản tên đăng nhập tự đổi mật khẩu. Hỏi lại mật khẩu
   * đang dùng (đăng nhập lại chính tài khoản này) để người cầm máy đang mở
   * sẵn không tự đổi được.
   */
  const changeMyPassword = useCallback(
    async (currentPassword: string, newPassword: string) => {
      if (!supabase) throw new Error('Chưa nối máy chủ gia phả.');
      const acc = accountRef.current;
      if (!acc?.ten_dang_nhap || acc.dung_chung || !acc.email) {
        throw new Error('Tài khoản này không đăng nhập bằng tên đăng nhập và mật khẩu.');
      }
      const next = newPassword.trim();
      if (next.length < 8) throw new Error('Mật khẩu mới cần ít nhất 8 ký tự.');
      if (new TextEncoder().encode(next).length > 72) {
        throw new Error('Mật khẩu mới quá dài: tối đa 72 ký tự không dấu (chữ có dấu tính 2–3 ký tự).');
      }
      if (next === currentPassword.trim()) throw new Error('Mật khẩu mới phải khác mật khẩu đang dùng.');
      const { error: checkError } = await supabase.auth.signInWithPassword({
        email: acc.email,
        password: currentPassword.trim(),
      });
      if (checkError) {
        if (isNetworkError(checkError)) throw new Error('Không kết nối được máy chủ. Hãy kiểm tra mạng rồi thử lại.');
        throw new Error(
          /invalid login credentials/i.test(checkError.message)
            ? 'Mật khẩu đang dùng không đúng.'
            : friendlyAuthError(checkError.message),
        );
      }
      const { error } = await supabase.auth.updateUser({ password: next });
      if (error) throw new Error(`Chưa đổi được mật khẩu: ${friendlyAuthError(error.message)}`);
      showToast('Đã đổi mật khẩu. Lần đăng nhập sau dùng mật khẩu mới.', 'success');
    },
    [showToast],
  );

  const verifyAdminForEditTab = useCallback(
    (_password?: string): boolean => {
      if (role === 'admin') {
        setEditTabUnlocked(true);
        return true;
      }
      return false;
    },
    [role],
  );

  /** Admin đã đăng nhập thì đủ quyền; không so mật khẩu nữa (lệnh 004). */
  const verifyAdminPassword = useCallback(
    (_password?: string): boolean => role === 'admin',
    [role],
  );

  const logout = useCallback(async () => {
    if (supabase) {
      const { error } = await supabase.auth.signOut();
      // Mất mạng lúc đăng xuất: vẫn xóa phiên đăng nhập trên máy này.
      if (error) await supabase.auth.signOut({ scope: 'local' }).catch(() => undefined);
    }
    setRole('guest');
    showToast('Đã đăng xuất.', 'info');
  }, [setRole, showToast]);

  // Đăng nhập Google: chuyển sang trang Google rồi quay lại đúng trang này.
  const loginWithGoogle = useCallback(async () => {
    if (!supabase) return;
    const { error } = await supabase.auth.signInWithOAuth({
      provider: 'google',
      options: {
        redirectTo: authRedirectUrl(window.location.href),
        queryParams: { prompt: 'select_account' },
      },
    });
    if (error) showToast(friendlyAuthError(error.message), 'error');
  }, [showToast]);

  // Đăng nhập email: gửi email có cả link lẫn mã số (mẫu email xem
  // docs/CAI-DAT-SUPABASE.md mục 6). Lần đầu thì tự tạo tài khoản chờ duyệt.
  const sendEmailLogin = useCallback(
    async (email: string): Promise<boolean> => {
      if (!supabase) return false;
      const clean = email.trim().toLowerCase();
      if (!isValidEmail(clean)) {
        showToast('Email chưa đúng định dạng.', 'error');
        return false;
      }
      const { error } = await supabase.auth.signInWithOtp({
        email: clean,
        options: { emailRedirectTo: authRedirectUrl(window.location.href), shouldCreateUser: true },
      });
      if (error) {
        showToast(friendlyAuthError(error.message), 'error');
        return false;
      }
      return true;
    },
    [showToast],
  );

  // Gõ mã số trong email (mở email ở điện thoại, đăng nhập ở máy tính).
  const verifyEmailCode = useCallback(
    async (email: string, code: string): Promise<boolean> => {
      if (!supabase) return false;
      const token = code.replace(/\s/g, '');
      if (!/^\d{6,10}$/.test(token)) {
        showToast('Mã gồm các chữ số trong email (thường 6 số).', 'error');
        return false;
      }
      const { error } = await supabase.auth.verifyOtp({
        email: email.trim().toLowerCase(),
        token,
        type: 'email',
      });
      if (error) {
        showToast(friendlyAuthError(error.message), 'error');
        return false;
      }
      return true;
    },
    [showToast],
  );

  // Người chờ duyệt tự điền lời giới thiệu (họ tên chỉ đổi được khi còn chờ).
  const updateMyIntro = useCallback(
    async (hoTen: string, gioiThieu: string, soDienThoai: string) => {
      if (!supabase) throw new Error('Chưa kết nối Supabase.');
      const { error } = await supabase.rpc('update_my_intro', {
        p_ho_ten: hoTen.trim(),
        p_gioi_thieu: gioiThieu.trim(),
        p_so_dien_thoai: soDienThoai.trim(),
      });
      if (error) throw new Error(friendlyAuthError(error.message));
      await refreshAccount();
      showToast('Đã lưu lời giới thiệu.', 'success');
    },
    [refreshAccount, showToast],
  );

  // Trưởng chi tự bật / tắt nhận email nhắc giỗ của chi mình. Ném Error
  // tiếng Việt khi database từ chối (tài khoản tên đăng nhập, chưa có chi…).
  const setMyGioReminder = useCallback(
    async (on: boolean) => {
      if (!supabase) throw new Error('Chưa kết nối Supabase.');
      const { error } = await supabase.rpc('set_my_gio_reminder', { p_on: on });
      if (error) {
        if (error.code === 'PGRST202' || /set_my_gio_reminder/.test(error.message)) {
          throw new Error(SCHEMA_OUTDATED_MSG);
        }
        throw new Error(friendlyPermissionError(error.message));
      }
      await refreshAccount();
      showToast(
        on ? 'Đã bật nhận email nhắc giỗ của chi.' : 'Đã tắt nhận email nhắc giỗ của chi.',
        'success',
      );
    },
    [refreshAccount, showToast],
  );

  // Lưu app_settings lên Supabase (hoặc local). Nếu cột nhắc giỗ chưa có
  // (chưa chạy migration nâng cấp) thì tự lưu lại không kèm 2 cột đó.
  // Không ghi cột mật khẩu nào (lệnh 004: đăng nhập dùng Supabase Auth).
  const saveSettings = useCallback(
    async (next: AppSettings) => {
      const before = settings;
      setSettings(next);
      if (isSupabaseConfigured && supabase) {
        const settingsRow = next;
        const { error } = await supabase.from('app_settings').upsert(settingsRow, { onConflict: 'id' });
        if (error) {
          const missingReminderCol =
            /reminder_(email|days_before)/.test(error.message) ||
            error.code === 'PGRST204' ||
            error.code === '42703';
          setSettings(before);
          const msg = missingReminderCol
            ? SCHEMA_OUTDATED_MSG
            : `Chưa lưu được cài đặt: ${friendlyPermissionError(error.message)}`;
          showToast(msg, 'error');
          throw new Error(msg);
        }
      } else {
        persistLocal(undefined, undefined, next);
      }
    },
    [persistLocal, settings, showToast],
  );

  // Admin: đổi mật khẩu tài khoản Admin qua Supabase Auth (lệnh 004).
  const updatePasswords = useCallback(
    async (newAdminPass: string) => {
      if (role !== 'admin' || !supabase) throw new Error('Chỉ Admin đã đăng nhập mới đổi được mật khẩu.');
      const pass = newAdminPass.trim();
      if (pass.length < 8) throw new Error('Mật khẩu mới cần ít nhất 8 ký tự.');
      const { error } = await supabase.auth.updateUser({ password: pass });
      if (error) throw new Error(`Chưa đổi được mật khẩu: ${friendlyAuthError(error.message)}`);
      showToast('Đã đổi mật khẩu của bạn.', 'success');
    },
    [role, showToast],
  );

  // Admin: đặt lệ họ (không kết hôn trong phạm vi N đời), dùng ở "Kiểm tra
  // trước khi cưới". Database cũ chưa có cột thì saveSettings báo cần chạy SQL mới.
  const saveLeHo = useCallback(
    async (doi: number) => {
      if (role !== 'admin') throw new Error('Chỉ Admin đặt được lệ họ.');
      const v = chuanLeHo(doi);
      await saveSettings({ ...settings, id: 'default', le_ho_doi: v, updated_at: new Date().toISOString() });
      showToast(v === 0 ? 'Đã bỏ lệ họ: chỉ xét theo pháp luật (ba đời).' : `Đã lưu. ${moTaLeHo(v)}`, 'success');
    },
    [role, saveSettings, settings, showToast],
  );

  // Admin: Cài đặt nhắc giỗ qua email (bản Nâng cấp)
  const updateReminderSettings = useCallback(
    async (email: string, daysBefore: number, printText?: { ten_ho: string; cau_doi_trai: string; cau_doi_phai: string }) => {
      const cleanEmail = email.trim();
      if (cleanEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
        throw new Error('Địa chỉ email nhận nhắc giỗ chưa đúng định dạng.');
      }
      const days = Math.min(30, Math.max(0, Math.round(Number(daysBefore) || 0)));
      await saveSettings({
        ...settings,
        id: 'default',
        reminder_email: cleanEmail,
        reminder_days_before: days,
        ...(printText ? { ten_ho: printText.ten_ho.trim(), cau_doi_trai: printText.cau_doi_trai.trim(), cau_doi_phai: printText.cau_doi_phai.trim() } : {}),
        updated_at: new Date().toISOString(),
      });
      showToast(
        cleanEmail
          ? days === 0
            ? `Đã lưu cài đặt. Email nhắc giỗ gửi tới ${cleanEmail} vào đúng ngày giỗ.`
            : `Đã lưu cài đặt. Email nhắc giỗ gửi tới ${cleanEmail} trước ngày giỗ ${days} ngày.`
          : 'Đã lưu cài đặt. Không gửi email nhắc giỗ (trong app vẫn nhắc).',
        'success',
      );
    },
    [saveSettings, settings, showToast],
  );

  /**
   * Gửi một đề xuất (sửa thông tin hoặc thêm người) vào hàng chờ duyệt.
   * Ghi lên máy chủ trước, thành công mới hiện trên màn hình. Không đọc lại
   * hàng vừa ghi: tài khoản dùng chung chỉ được gửi, không được đọc hàng chờ.
   */
  const submitPendingRequest = useCallback(
    async (params: {
      targetId: string;
      baseVersion: number;
      type: string;
      note: string;
      by: string;
      changes: Record<string, FieldDelta>;
    }) => {
      const by = params.by.trim().replace(/\s+/g, ' ');
      const note = params.note.trim();
      if (!by) throw new Error('Vui lòng nhập họ tên của bạn (người gửi).');
      if (!note) {
        throw new Error('Vui lòng ghi lý do hoặc nguồn thông tin vào ô Ghi chú để người duyệt dễ kiểm tra.');
      }
      if (Object.keys(params.changes).filter((k) => k !== '_action').length === 0) {
        throw new Error('Chưa có thông tin nào thay đổi so với hiện tại.');
      }

      const ts = Date.now();
      const req: PendingRequest = {
        req_id: `REQ_${ts}_${Math.random().toString(36).slice(2, 7).toUpperCase()}`,
        ts,
        target_id: params.targetId,
        base_version: params.baseVersion,
        type: params.type,
        note,
        by,
        changes: params.changes,
        status: 'PENDING',
        created_at: new Date(ts).toISOString(),
      };

      if (isSupabaseConfigured && supabase) {
        const { error } = await supabase.from('pending_requests').insert({
          req_id: req.req_id,
          ts: req.ts,
          target_id: req.target_id,
          base_version: req.base_version,
          type: req.type,
          note: req.note,
          by: req.by,
          changes: req.changes,
          status: req.status,
        });
        if (error) {
          throw new Error(`Chưa gửi được đề xuất: ${friendlyPermissionError(error.message)}`);
        }
      }

      const nextReqs = [...requestsRef.current.filter((r) => r.req_id !== req.req_id), req].sort(
        (x, y) => x.ts - y.ts,
      );
      requestsRef.current = nextReqs;
      setRequests(nextReqs);
      if (!isSupabaseConfigured) persistLocal(undefined, nextReqs);

      // Đề xuất mới có thể tạo tranh chấp (2 giá trị khác nhau cùng một ô):
      // tính lại trạng thái xác nhận của người đó (chỉ máy Admin ghi lên).
      if (!isCreateRequest(req)) {
        await reevaluateConfirmation(params.targetId, {
          changedBy: by,
          confirmedBy: `Đề xuất sửa của ${by} — ${note}`,
          requests: nextReqs,
        });
      }

      showToast(
        isSharedAccount
          ? 'Đã gửi đề xuất. Admin (trưởng họ) sẽ xem và cập nhật vào gia phả.'
          : 'Đã gửi đề xuất. Trưởng chi hoặc Admin sẽ duyệt.',
        'success',
      );
      return req;
    },
    [isSharedAccount, persistLocal, reevaluateConfirmation, showToast],
  );

  /**
   * Duyệt một đề xuất: gộp từng ô vào hồ sơ (ô nào hồ sơ đã đổi khác thì theo
   * lựa chọn của người duyệt), ghi và đổi trạng thái đề xuất trong MỘT lần
   * (không thể ghi dữ liệu mà đề xuất vẫn "chờ", hay hai người cùng duyệt).
   */
  const approvePendingRequest = useCallback(
    async (
      req: PendingRequest,
      conflictResolutions: Record<string, 'keep_current' | 'use_new'> = {},
      opts: { disputeReason?: string } = {},
    ) => {
      const allReqs = requestsRef.current;
      const curMembers = membersRef.current;
      const isCreate = isCreateRequest(req);
      const reviewer = editorName.trim() || (role === 'admin' ? 'Admin' : 'Trưởng chi');
      // Người đang có 2 đề xuất khác giá trị cho cùng một ô: người duyệt
      // chọn giá trị (duyệt đề xuất mang giá trị đó) và BẮT BUỘC ghi lý do.
      const disputeCells = isCreate ? [] : disputesForMember(allReqs, req.target_id);
      const disputeReason = opts.disputeReason?.trim() ?? '';
      if (disputeCells.length > 0 && !disputeReason) {
        throw new Error(
          'Người này đang có hai đề xuất khác nhau cho cùng một thông tin. Hãy chọn một giá trị và ghi lý do trước khi duyệt.',
        );
      }
      if (hasEarlierPendingRequest(allReqs, req)) throw new Error(EARLIER_PENDING_MSG);

      const existing = curMembers.find((m) => m.id === req.target_id);
      if (!isCreate && !existing) {
        throw new Error(
          'Người được đề xuất sửa không còn trên cây (có thể đã bị xóa). Hãy từ chối đề xuất này.',
        );
      }
      // Thêm người mới: mã tạm trong đề xuất có thể đã thuộc về người khác
      // (hai người gửi cùng lúc). Khi đó cấp mã mới, KHÔNG ghi đè người kia.
      let targetId = req.target_id;
      if (isCreate && existing) {
        const doi =
          Number(req.changes.doi?.new) ||
          Number(/^D(\d+)_/.exec(req.target_id)?.[1]) ||
          existing.doi;
        const husbandId = String(req.changes.id_chong?.new ?? '').trim();
        targetId = nextMemberId(
          curMembers,
          doi,
          req.changes.vai_tro?.new === 'vo_dau' ? 'vo_dau' : 'xuat_dinh',
          husbandId || undefined,
        );
      }

      const updatedMember: Member =
        !isCreate && existing
          ? {
              ...buildMemberFromChanges(existing, targetId, req.changes, conflictResolutions),
              version: (existing.version || 1) + 1,
            }
          : buildMemberFromChanges(undefined, targetId, req.changes);
      // Chốt chặn: đề xuất thêm người chỉ được thêm người mới, đề xuất sửa
      // chỉ được ghi đúng người được đề xuất.
      if (
        updatedMember.id !== targetId ||
        (isCreate && curMembers.some((m) => m.id === updatedMember.id))
      ) {
        throw new Error('Đề xuất này ghi vào một người khác với người được đề xuất. Hãy từ chối đề xuất này.');
      }

      const approveCtx = buildContext({
        source: 'approve_request',
        // Người xác nhận = người gửi đề xuất kèm ghi chú của họ.
        // Chữ của người gửi không được mang lệnh "[Bỏ qua R…" của Admin.
        confirmedBy:
          neutralizeBypassMarker(req.note ? `${req.by} — ${req.note}` : req.by) +
          (disputeReason ? ` [Phân xử: ${disputeReason}]` : ''),
        requestId: req.req_id,
      });
      const approveRows = withSpouseNoteSync([updatedMember]);
      const approveExpected = new Map<string, number | null>(
        approveRows.map((row) => {
          const cur = curMembers.find((m) => m.id === row.id);
          return [row.id, cur ? cur.version : null];
        }),
      );
      const undoId = pushUndo(`Duyệt đề xuất của ${req.by}`, curMembers);
      try {
        const written = await upsertMembersBatch(approveRows, false, approveCtx, approveExpected, {
          approveReqId: req.req_id,
        });
        attachUndoOps(undoId, written.undoOps);
      } catch (err) {
        dropUndo(undoId);
        if (err instanceof RequestAlreadyDecidedError) {
          await fetchFreshRequests();
          await fetchFreshMembers().catch(() => undefined);
        }
        throw err;
      }

      const nextReqs = requestsRef.current.map((r) =>
        r.req_id === req.req_id ? { ...r, status: 'APPROVED' as const } : r,
      );
      requestsRef.current = nextReqs;
      setRequests(nextReqs);
      if (!isSupabaseConfigured) persistLocal(undefined, nextReqs);

      // Duyệt xong tính lại trạng thái xác nhận (hết tranh chấp / đủ điều
      // kiện chờ duyệt). Giữ 3 cột xác nhận đang có trên màn hình.
      membersRef.current = membersRef.current.map((m) => {
        const r = approveRows.find((x) => x.id === m.id);
        return r ? { ...r, xac_nhan: m.xac_nhan, xac_nhan_boi: m.xac_nhan_boi, xac_nhan_luc: m.xac_nhan_luc } : m;
      });
      if (!membersRef.current.some((m) => m.id === updatedMember.id)) {
        membersRef.current = [...membersRef.current, updatedMember];
      }
      if (!isCreate) {
        await reevaluateConfirmation(req.target_id, {
          changedBy: reviewer,
          confirmedBy: `Sau khi duyệt đề xuất của ${req.by}${
            disputeReason ? ` [Phân xử: ${disputeReason}]` : ''
          }`,
          requests: nextReqs,
        });
      }

      showToast(
        isCreate
          ? `Đã duyệt: thêm ${updatedMember.ho_ten} vào gia phả.`
          : `Đã duyệt đề xuất cho ${updatedMember.ho_ten}.`,
        'success',
      );
    },
    [
      buildContext,
      editorName,
      fetchFreshMembers,
      fetchFreshRequests,
      persistLocal,
      pushUndo,
      attachUndoOps,
      dropUndo,
      reevaluateConfirmation,
      role,
      showToast,
      upsertMembersBatch,
      withSpouseNoteSync,
    ],
  );

  /** Từ chối một đề xuất đang chờ (không đổi gì trên cây). */
  const rejectPendingRequest = useCallback(
    async (req: PendingRequest) => {
      if (hasEarlierPendingRequest(requestsRef.current, req)) throw new Error(EARLIER_PENDING_MSG);
      const reviewer = editorName.trim() || (role === 'admin' ? 'Admin' : 'Trưởng chi');

      if (isSupabaseConfigured && supabase) {
        // Chỉ đổi khi đề xuất còn "chờ": người khác vừa xử lý thì không đè.
        const { data, error } = await supabase
          .from('pending_requests')
          .update({ status: 'REJECTED' })
          .eq('req_id', req.req_id)
          .eq('status', 'PENDING')
          .select('req_id');
        if (error) {
          throw new Error(`Chưa từ chối được đề xuất: ${friendlyPermissionError(error.message)}`);
        }
        if (!data || data.length === 0) {
          await fetchFreshRequests();
          throw new RequestAlreadyDecidedError();
        }
      }

      const nextReqs = requestsRef.current.map((r) =>
        r.req_id === req.req_id ? { ...r, status: 'REJECTED' as const } : r,
      );
      requestsRef.current = nextReqs;
      setRequests(nextReqs);
      if (!isSupabaseConfigured) persistLocal(undefined, nextReqs);

      if (!isCreateRequest(req)) {
        await reevaluateConfirmation(req.target_id, {
          changedBy: reviewer,
          confirmedBy: `Sau khi từ chối đề xuất của ${req.by}`,
          requests: nextReqs,
        });
      }
      showToast(`Đã từ chối đề xuất của ${req.by}.`, 'info');
    },
    [editorName, fetchFreshRequests, persistLocal, reevaluateConfirmation, role, showToast],
  );

  // Admin: Direct update 1 or many members (with Undo tracking).
  // ctxPartial: caller khai báo nguồn/người xác nhận; mặc định sửa trực tiếp
  // (người chưa có trong dữ liệu thì source='create', cùng một batch_id).
  const adminUpdateMembers = useCallback(
    async (
      updatedList: Member[],
      actionLabel: string,
      replaceAll = false,
      ctxPartial?: {
        source?: ChangeSource;
        confirmedBy?: string;
        changedBy?: string;
        requestId?: string;
      },
    ) => {
      const undoId = pushUndo(actionLabel, members);
      const bumped = updatedList.map((m) => ({
        ...normalizeMemberRow(m),
        version: (m.version || 1) + 1,
      }));
      const existingIds = new Set(members.map((m) => m.id));
      const batchId = newBatchId();
      const baseSource: ChangeSource = ctxPartial?.source ?? 'admin_direct';
      const ctxFor = (m: Member): ChangeContext =>
        buildContext({
          // Thêm người mới qua form Admin ghi source='create'; nhập CSV /
          // duyệt đề xuất giữ nguyên nguồn caller đã khai báo.
          source:
            baseSource === 'admin_direct' && !existingIds.has(m.id) ? 'create' : baseSource,
          confirmedBy: ctxPartial?.confirmedBy,
          changedBy: ctxPartial?.changedBy,
          batchId,
          requestId: ctxPartial?.requestId,
        });
      const rowsToWrite = withSpouseNoteSync(bumped, replaceAll);
      // Khóa theo phiên bản: version đã đọc của từng hàng (người mới = null).
      // Hàng phối ngẫu do đồng bộ ghi chú thêm vào lấy version hiện tại.
      const currentById = new Map(members.map((m) => [m.id, m]));
      const readVersionById = new Map(updatedList.map((m) => [m.id, m.version || 1]));
      const expectedVersions = new Map<string, number | null>(
        rowsToWrite.map((row) => [
          row.id,
          currentById.has(row.id)
            ? (readVersionById.get(row.id) ?? currentById.get(row.id)!.version)
            : null,
        ]),
      );
      try {
        const written = await upsertMembersBatch(rowsToWrite, replaceAll, ctxFor, expectedVersions);
        attachUndoOps(undoId, written.undoOps);
      } catch (err) {
        // Không ghi được gì thì không có gì để hoàn tác. Ghi được một phần
        // thì GIỮ mục Hoàn tác (ảnh chụp trước thao tác) để còn đường lui.
        if (!(err instanceof PartialSaveError)) dropUndo(undoId);
        throw err;
      }
      showToast(`Đã lưu: ${actionLabel}`, 'success');
    },
    [attachUndoOps, buildContext, dropUndo, members, pushUndo, showToast, upsertMembersBatch, withSpouseNoteSync]
  );

  /**
   * Admin / trưởng chi trong chi: lưu ngay nội dung form đề xuất (sửa hồ
   * sơ, thêm con, thêm vợ) thay vì gửi vào hàng chờ. Ghi chú của form làm
   * "người xác nhận / nguồn" trong nhật ký.
   */
  const applyChangesDirect = useCallback(
    async (params: {
      targetId: string;
      baseVersion: number;
      type: string;
      note: string;
      by: string;
      changes: Record<string, FieldDelta>;
    }) => {
      if (!params.note.trim()) throw new Error('Vui lòng ghi nguồn thông tin vào ô Ghi chú trước khi lưu.');
      if (Object.keys(params.changes).filter((k) => k !== '_action').length === 0) {
        throw new Error('Chưa có thông tin nào thay đổi so với hiện tại.');
      }
      const existing = members.find((m) => m.id === params.targetId);
      const allowed = existing
        ? canEditMember(existing.id)
        : role === 'admin' || requestInBranch({ target_id: params.targetId, changes: params.changes }, memberIdSet, branchIds);
      if (!allowed) throw new Error('Người này nằm ngoài chi bạn quản lý: hãy gửi đề xuất.');
      if (existing && params.baseVersion > 0 && (existing.version || 1) !== params.baseVersion) {
        throw new Error('Thông tin người này vừa được người khác sửa. Hãy đóng bảng này, mở lại để xem bản mới rồi sửa tiếp.');
      }
      if (existing && isCreateRequest({ changes: params.changes })) {
        throw new Error('Mã của người mới vừa bị trùng với một người khác. Hãy đóng bảng này rồi mở lại để lấy mã mới.');
      }
      const updated = buildMemberFromChanges(existing, params.targetId, params.changes);
      const by = params.by.trim() || editorName.trim();
      await adminUpdateMembers(
        [updated],
        existing ? `Sửa trực tiếp ${updated.ho_ten}` : `Thêm mới ${updated.ho_ten}`,
        false,
        { source: 'admin_direct', confirmedBy: params.note.trim(), changedBy: by },
      );
    },
    [adminUpdateMembers, branchIds, canEditMember, editorName, memberIdSet, members, role],
  );

  /**
   * Lệnh 021 lần 3: Thành viên tích chọn con của một người vợ rồi xác nhận
   * (áp dụng ngay). RLS và save_members chỉ cho Admin ghi members, nên
   * Thành viên ghi qua RPC set_child_mother (security definer, chỉ đổi
   * id_me, kiểm con đúng của chồng mẹ này, khóa version, ghi tên người xác
   * nhận vào nhật ký). Không cập nhật lạc quan: chỉ đổi màn hình theo các
   * hàng máy chủ trả về, lỗi thì màn hình giữ nguyên như trước khi bấm.
   */
  const memberSetChildMother = useCallback(
    async (
      mother: Member,
      changes: { child: Member; motherId: string }[],
      byName: string,
      note: string,
    ) => {
      const clean = byName.trim().replace(/\s+/g, ' ');
      if (!clean) throw new Error('Vui lòng gõ họ tên người xác nhận trước khi xác nhận.');
      if (!changes.length) return;
      // Giai đoạn 4: Thành viên (hoặc trưởng chi ngoài chi mình) gán mẹ cho
      // con thì gửi đề xuất, trưởng chi / Admin duyệt (database cũng chặn
      // Thành viên ghi thẳng).
      if (isSupabaseConfigured && supabase && !canEditMember(mother.id)) {
        for (const { child, motherId } of changes) {
          await submitPendingRequest({
            targetId: child.id,
            baseVersion: child.version || 1,
            type: 'CAP_NHAT_MOI',
            note,
            by: clean,
            changes: { id_me: { old: child.id_me || '', new: motherId } },
          });
        }
        showToast(
          `Đã gửi ${changes.length} đề xuất về con của ${mother.ho_ten}. Trưởng chi hoặc Admin sẽ duyệt.`,
          'success',
        );
        return;
      }
      if (!isSupabaseConfigured || !supabase) {
        // Chế độ chạy thử không có máy chủ: ghi local như Admin.
        await adminUpdateMembers(motherConfirmRows(changes), note, false, {
          source: 'member_confirm',
          changedBy: clean,
          confirmedBy: note,
        });
        return;
      }
      const payload = changes.map(({ child, motherId }) => ({
        id: child.id,
        assign: motherId === mother.id,
        version: child.version || 1,
      }));
      const { data, error } = await supabase.rpc('set_child_mother', {
        p_mother_id: mother.id,
        p_changes: payload,
        p_ten: clean,
        p_note: note,
        p_batch_id: newBatchId(),
      });
      if (error) {
        const msg = error.message ?? '';
        if (isMissingRpc(error)) throw new Error(SCHEMA_OUTDATED_MSG);
        if (/vua doi/i.test(msg)) {
          await fetchFreshMembers();
          throw new Error('Thông tin vừa được sửa trên máy khác. Đã tải bản mới, hãy xem lại rồi bấm xác nhận lại.');
        }
        throw new Error(`Chưa gán được con cho mẹ: ${friendlyPermissionError(msg)}`);
      }
      type Row = {
        id: string;
        version: number;
        id_me: string | null;
        xac_nhan: XacNhanStatus | null;
        xac_nhan_boi: string | null;
        xac_nhan_luc: string | null;
      };
      const rows: Row[] = Array.isArray(data) ? (data as Row[]) : data ? [data as Row] : [];
      const byId = new Map(rows.map((r) => [String(r.id), r]));
      const apply = (m: Member): Member => {
        const r = byId.get(m.id);
        if (!r) return m;
        return {
          ...m,
          id_me: r.id_me ?? '',
          version: typeof r.version === 'number' ? r.version : (m.version || 1) + 1,
          xac_nhan: r.xac_nhan ?? m.xac_nhan,
          xac_nhan_boi: r.xac_nhan_boi ?? m.xac_nhan_boi,
          xac_nhan_luc: r.xac_nhan_luc ? String(r.xac_nhan_luc) : (m.xac_nhan_luc ?? null),
        };
      };
      membersRef.current = membersRef.current.map(apply);
      setMembers((prev) => prev.map(apply));
      showToast(`Đã lưu ${rows.length} thay đổi về con của ${mother.ho_ten}.`, 'success');
    },
    [adminUpdateMembers, canEditMember, fetchFreshMembers, showToast, submitPendingRequest],
  );

  // Admin: Delete a member (optional safeguard with Undo)
  const adminDeleteMember = useCallback(
    async (
      memberId: string,
      ctxPartial?: { confirmedBy?: string; changedBy?: string },
    ) => {
      const current = membersRef.current;
      const target = current.find((m) => m.id === memberId);
      if (!target) return;
      // Còn con / vợ nối vào thì không xóa (máy chủ cũng chặn): tránh để lại
      // người mồ côi trên cây.
      const dependents = current.filter(
        (m) =>
          m.id !== memberId &&
          (m.id_bo === memberId || m.id_me === memberId || m.id_chong === memberId),
      );
      if (dependents.length > 0) {
        const names = dependents.slice(0, 5).map((m) => m.ho_ten || m.id).join(', ');
        const msg = `Chưa xóa được ${target.ho_ten}: còn ${dependents.length} người nối vào (${names}${
          dependents.length > 5 ? '…' : ''
        }). Hãy chuyển hoặc xóa những người đó trước.`;
        showToast(msg, 'error');
        throw new Error(msg);
      }

      // Xóa trên máy chủ trước, thành công mới bỏ khỏi màn hình.
      if (isSupabaseConfigured && supabase) {
        await deleteMembersWithContext(
          [memberId],
          buildContext({
            source: 'delete',
            confirmedBy: ctxPartial?.confirmedBy,
            changedBy: ctxPartial?.changedBy,
          }),
        );
      }
      // Anh chị em của người vừa xóa được đánh lại thứ tự: gửi luôn lên máy
      // chủ để máy khác thấy cùng thứ tự (xem planSiblingOrder).
      // Realtime có thể đã bỏ người này khỏi danh sách trong lúc chờ máy chủ:
      // phần chênh lệch của mục Hoàn tác vẫn phải có người vừa xóa.
      const live = membersRef.current;
      const before = live.some((m) => m.id === memberId) ? live : [...live, target];
      const order = planSiblingOrder(
        before,
        before.filter((m) => m.id !== memberId),
        new Set([memberId]),
        isSupabaseConfigured ? canEditMemberRef.current : () => true,
      );
      const next = order.next;
      pushUndo(`Xóa ${target.ho_ten}`, current, undoOpsFromDiff(before, next));
      membersRef.current = next;
      setMembers(next);
      if (!isSupabaseConfigured) persistLocal(next);
      showToast(`Đã xóa ${target.ho_ten} khỏi gia phả.`, 'info');
      if (isSupabaseConfigured && supabase && order.extras.length > 0) {
        try {
          await saveRowsVersionChecked(
            order.extras,
            buildContext({ source: 'admin_direct', confirmedBy: `Xếp lại thứ tự sau khi xóa ${target.ho_ten}` }),
            new Map(order.extras.map((e) => [e.id, e.version])),
            { quiet: true },
          );
        } catch {
          // Không ghi được thứ tự mới: hiện đúng thứ tự máy chủ đang giữ.
          await fetchFreshMembers().catch(() => undefined);
        }
      }
    },
    [buildContext, deleteMembersWithContext, fetchFreshMembers, persistLocal, pushUndo, saveRowsVersionChecked, showToast]
  );

  // ===== Nhật ký sửa: đọc member_changes (chỉ đọc) =====
  // Chưa có bảng (chưa chạy migration) thì available=false để giao diện hiện
  // thông báo kích hoạt, app chạy như cũ — không ném lỗi.

  /** Lịch sử của một người, mới nhất trước. */
  const fetchMemberChanges = useCallback(
    async (memberId: string, limit = 200): Promise<MemberChangesResult> => {
      if (!isSupabaseConfigured || !supabase) return { available: false, rows: [] };
      const { data, error } = await supabase
        .from('member_changes')
        .select('*')
        .eq('member_id', memberId)
        .order('created_at', { ascending: false })
        .limit(limit);
      if (error) {
        if (!isMissingMemberChangesTableError(error)) {
          console.warn('Không đọc được nhật ký sửa:', error.message);
        }
        return { available: false, rows: [] };
      }
      return { available: true, rows: (data ?? []).map(normalizeMemberChangeRow) };
    },
    [],
  );

  /** Lịch sử tổng cho modal Admin: lọc ngày / người sửa / nguồn, tối đa 200 dòng mới nhất. */
  const fetchChangeHistory = useCallback(
    async (filters: {
      fromDate?: string;
      toDate?: string;
      changedBy?: string;
      source?: string;
      limit?: number;
    } = {}): Promise<MemberChangesResult> => {
      if (!isSupabaseConfigured || !supabase) return { available: false, rows: [] };
      let query = supabase
        .from('member_changes')
        .select('*')
        .order('created_at', { ascending: false })
        .limit(filters.limit ?? 200);
      if (filters.fromDate) query = query.gte('created_at', `${filters.fromDate}T00:00:00`);
      if (filters.toDate) query = query.lte('created_at', `${filters.toDate}T23:59:59.999`);
      // Tên người sửa: không cần dấu, không cần đúng thứ tự từ (mỗi từ một điều kiện).
      for (const word of queryWords(filters.changedBy)) {
        query = query.filter('changed_by', 'imatch', accentInsensitivePattern(word));
      }
      if (filters.source) query = query.eq('source', filters.source);
      const { data, error } = await query;
      if (error) {
        if (!isMissingMemberChangesTableError(error)) {
          console.warn('Không đọc được nhật ký sửa:', error.message);
        }
        return { available: false, rows: [] };
      }
      return { available: true, rows: (data ?? []).map(normalizeMemberChangeRow) };
    },
    [],
  );

  /** Toàn bộ nhật ký để xuất kèm CSV (đọc theo trang 1000 dòng). */
  const fetchAllMemberChanges = useCallback(async (): Promise<MemberChangesResult> => {
    if (!isSupabaseConfigured || !supabase) return { available: false, rows: [] };
    const rows: MemberChange[] = [];
    const PAGE = 1000;
    for (let from = 0; ; from += PAGE) {
      const { data, error } = await supabase
        .from('member_changes')
        .select('*')
        .order('created_at', { ascending: true })
        .range(from, from + PAGE - 1);
      if (error) {
        if (!isMissingMemberChangesTableError(error)) {
          console.warn('Không đọc được nhật ký sửa:', error.message);
        }
        return { available: false, rows: [] };
      }
      const page = (data ?? []).map(normalizeMemberChangeRow);
      rows.push(...page);
      if (page.length < PAGE) break;
    }
    return { available: true, rows };
  }, []);

  /** Lịch sử của nhiều người cùng lúc (gắn cờ Lùi phiên bản ở màn hình So sánh). */
  const fetchChangesForMembers = useCallback(
    async (memberIds: string[]): Promise<MemberChangesResult> => {
      if (!isSupabaseConfigured || !supabase || memberIds.length === 0) {
        return { available: isSupabaseConfigured, rows: [] };
      }
      const client = supabase;
      const rows: MemberChange[] = [];
      const CHUNK = 100;
      for (let i = 0; i < memberIds.length; i += CHUNK) {
        const ids = memberIds.slice(i, i + CHUNK);
        // Đọc theo trang: máy chủ cắt mỗi lần đọc ở 1.000 dòng, `.limit(5000)`
        // không vượt được trần đó nên nhật ký bị thiếu mà không ai biết.
        const { data, error } = await fetchAllRows<any>((from, to) =>
          client
            .from('member_changes')
            .select('*', { count: 'exact' })
            .in('member_id', ids)
            .order('created_at', { ascending: false })
            .order('id')
            .range(from, to),
        );
        if (error) {
          if (!isMissingMemberChangesTableError(error)) {
            console.warn('Không đọc được nhật ký sửa:', error.message);
          }
          return { available: false, rows: [] };
        }
        rows.push(...(data ?? []).map(normalizeMemberChangeRow));
      }
      return { available: true, rows };
    },
    [],
  );

  /** Thay đổi kể từ một mốc thời gian (xuất kèm thay-doi-tu-ban-truoc.csv). */
  const fetchChangesSince = useCallback(
    async (sinceIso: string | null): Promise<MemberChangesResult> => {
      if (!isSupabaseConfigured || !supabase) return { available: false, rows: [] };
      const client = supabase;
      // Đọc theo trang (xem fetchChangesForMembers): tệp thay-doi-tu-ban-truoc.csv
      // phải đủ mọi thay đổi kể từ lần xuất trước, không dừng ở 1.000 dòng.
      const { data, error } = await fetchAllRows<any>((from, to) => {
        let query = client.from('member_changes').select('*', { count: 'exact' });
        if (sinceIso) query = query.gt('created_at', sinceIso);
        return query.order('created_at', { ascending: true }).order('id').range(from, to);
      });
      if (error) {
        if (!isMissingMemberChangesTableError(error)) {
          console.warn('Không đọc được nhật ký sửa:', error.message);
        }
        return { available: false, rows: [] };
      }
      return { available: true, rows: (data ?? []).map(normalizeMemberChangeRow) };
    },
    [],
  );

  /**
   * Mốc lần xuất CSV gần nhất: ưu tiên bảng exports trên Supabase (mọi máy
   * cùng thấy), chưa có bảng thì dùng localStorage của máy này.
   */
  const getLastExportAt = useCallback(async (): Promise<string | null> => {
    if (isSupabaseConfigured && supabase) {
      const { data, error } = await supabase
        .from('exports')
        .select('created_at')
        .order('created_at', { ascending: false })
        .limit(1)
        .maybeSingle();
      if (!error && data?.created_at) return String(data.created_at);
    }
    try {
      return localStorage.getItem(LS_LAST_EXPORT_KEY);
    } catch {
      return null;
    }
  }, []);

  /** Ghi một dòng vào bảng exports mỗi lần xuất (chưa có bảng thì lưu local). */
  const recordExport = useCallback(async (record: ExportRecord): Promise<void> => {
    try {
      localStorage.setItem(LS_LAST_EXPORT_KEY, new Date().toISOString());
    } catch {
      // ignore storage errors
    }
    if (!isSupabaseConfigured || !supabase) return;
    const row: Record<string, unknown> = {
      file_name: record.fileName,
      people_count: record.peopleCount,
      changes_count: record.changesCount,
      exported_by: record.exportedBy,
    };
    if (record.note?.trim()) row.note = record.note.trim();
    let { error } = await supabase.from('exports').insert(row);
    if (error && 'note' in row && /note/.test(error.message)) {
      // Chưa chạy migration mục 4 (exports chưa có cột note): ghi không kèm
      // ghi chú; lý do bản cuối vẫn nằm trong nhật ký member_changes.
      const { note: _note, ...withoutNote } = row;
      ({ error } = await supabase.from('exports').insert(withoutNote));
    }
    if (error) {
      // Chưa chạy migration mục 2 (chưa có bảng exports): mốc xuất đã lưu
      // localStorage ở trên, không chặn việc xuất file.
      console.warn('Chưa ghi được dòng exports:', error.message);
    }
  }, []);

  /**
   * Chuẩn bị dữ liệu sắp ghi trước khi So sánh: đồng bộ ghi chú phối ngẫu
   * khi đổi tên để thay đổi ghi chú cũng hiện trên màn hình So sánh.
   */
  const prepareProposedWithSpouseSync = useCallback(
    (proposed: Member[], replaceAll = false): Member[] => withSpouseNoteSync(proposed, replaceAll),
    [withSpouseNoteSync],
  );

  /**
   * Ghi theo kế hoạch đã xác nhận ở màn hình So sánh (nhập CSV, bảng Excel,
   * nối/ngắt nhánh, hoàn tác). Ghi database trước (khóa version), thành công
   * mới cập nhật trạng thái local; lệch version thì đọc lại bản mới và ném
   * VersionConflictError để giao diện mở lại So sánh.
   */
  const commitComparedChanges = useCallback(
    async (params: {
      plan: SelectedWritePlan;
      label: string;
      source: ChangeSource;
      confirmedBy: string;
      changedBy?: string;
      /** Hoàn tác: lấy thao tác khỏi ngăn xếp hoàn tác sau khi ghi xong. */
      consumeUndo?: boolean;
    }): Promise<void> => {
      const { plan, label } = params;
      if (plan.rowsToWrite.length === 0 && plan.deleteIds.length === 0) return;
      const undoId = params.consumeUndo ? null : pushUndo(label, members);
      const ctx = buildContext({
        source: params.source,
        confirmedBy: plan.bypassNote
          ? `${plan.bypassNote} ${params.confirmedBy}`
          : params.confirmedBy,
        changedBy: params.changedBy,
      });
      // Người mới trong đợt nhập/sửa ghi source='create' như đường cũ,
      // trừ nhập CSV/hoàn tác giữ nguyên nguồn đã khai báo.
      const existingIds = new Set(members.map((m) => m.id));
      const ctxFor = (m: Member): ChangeContext =>
        params.source === 'admin_direct' && !existingIds.has(m.id)
          ? { ...ctx, source: 'create' }
          : ctx;

      // Cây sau lần ghi, đã xếp lại anh chị em của những người vừa ghi / xóa.
      // Anh chị em bị đổi thứ tự (extras) được gửi lên máy chủ cùng lần ghi.
      const before = membersRef.current;
      const planById = new Map(plan.rowsToWrite.map((row) => [row.id, row]));
      const deleteSet = new Set(plan.deleteIds);
      const applyTo = (prev: Member[], rowsById: Map<string, Member>): Member[] => {
        const next = prev.filter((m) => !deleteSet.has(m.id)).map((m) => rowsById.get(m.id) ?? m);
        const have = new Set(prev.map((m) => m.id));
        for (const row of rowsById.values()) if (!have.has(row.id)) next.push(row);
        return next;
      };
      const order = planSiblingOrder(
        before,
        applyTo(before, planById),
        new Set([...planById.keys(), ...deleteSet]),
        isSupabaseConfigured ? canEditMemberRef.current : () => true,
      );
      const nextById = new Map(order.next.map((m) => [m.id, m]));
      const rowsToWrite = [...plan.rowsToWrite.map((r) => nextById.get(r.id) ?? r), ...order.extras];
      const expected = new Map(plan.expectedVersions);
      for (const e of order.extras) expected.set(e.id, e.version);

      if (isSupabaseConfigured && supabase) {
        let daGhi = false;
        try {
          if (rowsToWrite.length > 0) {
            await saveRowsVersionChecked(rowsToWrite, ctxFor, expected);
            daGhi = true;
          }
          if (plan.deleteIds.length > 0) {
            await deleteMembersWithContext(plan.deleteIds, ctx);
          }
        } catch (err) {
          if (err instanceof VersionConflictError) {
            if (undoId !== null) dropUndo(undoId);
            await fetchFreshMembers();
            showToast(err.message, 'error');
            throw err;
          }
          const motPhan = daGhi || err instanceof PartialSaveError;
          if (!motPhan) {
            // Không ghi được gì: không có gì để hoàn tác.
            if (undoId !== null) dropUndo(undoId);
            throw err;
          }
          // Một phần đã nằm trong database: hiện đúng máy chủ đang có, nói
          // đúng phần nào đã ghi, GIỮ mục Hoàn tác (ảnh chụp trước thao tác).
          await fetchFreshMembers().catch(() => undefined);
          if (!daGhi) throw err;
          const lyDo = err instanceof Error ? err.message : String(err);
          const msg = `Đã ghi ${rowsToWrite.length} người nhưng CHƯA xóa được ${plan.deleteIds.length} người: ${lyDo}. Màn hình đã tải lại theo máy chủ.`;
          showToast(msg, 'error');
          throw new PartialSaveError(msg, rowsToWrite.length, rowsToWrite.length + plan.deleteIds.length);
        }
      }

      const writtenById = new Map(
        rowsToWrite.map((row) => [row.id, { ...row, version: (expected.get(row.id) ?? 0) + 1 }]),
      );
      const finalNext = applyTo(before, writtenById);
      membersRef.current = finalNext;
      setMembers((prev) => applyTo(prev, writtenById));
      if (params.consumeUndo) {
        setUndoStack((prev) => prev.slice(1));
      } else if (undoId !== null) {
        attachUndoOps(undoId, undoOpsFromDiff(before, finalNext));
      }
      if (!isSupabaseConfigured) persistLocal(finalNext);
      showToast(`Đã lưu: ${label}`, 'success');
    },
    [
      attachUndoOps,
      buildContext,
      deleteMembersWithContext,
      dropUndo,
      fetchFreshMembers,
      members,
      persistLocal,
      pushUndo,
      saveRowsVersionChecked,
      showToast,
    ],
  );

  // Generate clean next ID when adding a new member
  const generateNextMemberId = useCallback(
    (doi: number, vaiTro: Member['vai_tro'], husbandId?: string) =>
      // Tránh cả mã tạm của các đề xuất thêm người đang chờ (nếu đọc được).
      nextMemberId(
        [
          ...members,
          ...requests.filter((r) => r.status === 'PENDING').map((r) => ({ id: r.target_id })),
        ],
        doi,
        vaiTro,
        husbandId,
      ),
    [members, requests],
  );

  // ===== Bản Nâng cấp: ảnh đại diện / kho ảnh / ký ức & lời kể =====
  // Chỉ Admin gọi các hàm ghi này (giao diện đã chặn theo role); Thành viên
  // chỉ xem/nghe. Bảng/bucket chưa có thì hàm ném lỗi tiếng Việt rõ ràng.

  /** Map member_id → URL ảnh đại diện (mới nhất) cho ô cây + bản in. */
  const avatarUrls = useMemo(() => {
    const map = new Map<string, string>();
    for (const item of media) {
      if (item.kind === 'avatar' && item.url) map.set(item.member_id, item.url);
    }
    return map;
  }, [media]);

  const requireMediaTables = useCallback(() => {
    if (!isSupabaseConfigured || !supabase) throw new Error(LOCAL_TRIAL_MSG);
    if (!mediaAvailable) throw new Error(SCHEMA_OUTDATED_MSG);
    return supabase;
  }, [mediaAvailable]);

  // Link xem ảnh / nghe ghi âm chỉ có hạn 6 giờ: trang mở lâu thì cứ 5 giờ
  // xin link mới, tránh ảnh "vỡ" khi để máy qua đêm.
  const mediaRef = useRef(media);
  mediaRef.current = media;
  const storiesRef = useRef(stories);
  storiesRef.current = stories;
  useEffect(() => {
    if (!isSupabaseConfigured) return;
    const timer = setInterval(() => {
      void (async () => {
        const signedMedia = await resolveMediaUrls(mediaRef.current);
        const mediaUrlById = new Map(signedMedia.map((x) => [x.id, x.url]));
        setMedia((prev) => prev.map((x) => ({ ...x, url: mediaUrlById.get(x.id) ?? x.url })));
        const signedStories = await Promise.all(
          storiesRef.current
            .filter((s) => s.audio_url)
            .map(async (s) => [s.id, await signedMediaUrl(s.audio_url)] as const),
        );
        const audioById = new Map(signedStories);
        setStories((prev) => prev.map((s) => ({ ...s, audio_url: audioById.get(s.id) ?? s.audio_url })));
      })();
    }, 5 * 60 * 60 * 1000);
    return () => clearInterval(timer);
  }, []);

  /** Admin: tải/thay ảnh đại diện (nén 1024px để xem lớn rõ mặt). Ảnh cũ bị xóa khỏi kho. */
  const uploadAvatar = useCallback(
    async (memberId: string, file: File) => {
      const sb = requireMediaTables();
      const blob = await compressImage(file, 1024);
      const url = await uploadMediaFile(memberId, 'avatar', blob);
      if (role === 'member') {
        // Lệnh 004: Thành viên qua RPC, bắt buộc tên người tải, ghi lịch sử.
        let ten = editorName.trim();
        if (!ten) {
          ten = (window.prompt('Nhập họ tên của bạn (người tải ảnh đại diện):') ?? '').trim();
          if (!ten) {
            await deleteMediaFile(url);
            throw new Error('Cần có họ tên người tải ảnh đại diện.');
          }
          setEditorName(ten);
        }
        const { error: rpcError } = await sb.rpc('set_member_avatar', {
          p_member_id: memberId,
          p_avatar_url: url,
          p_ten_nguoi_tai: ten,
        });
        if (rpcError) {
          await deleteMediaFile(url);
          throw new Error(
            isMissingRpc(rpcError)
              ? SCHEMA_OUTDATED_MSG
              : `Chưa lưu được ảnh đại diện: ${friendlyPermissionError(rpcError.message)}`,
          );
        }
        const signedAvatar = await signedMediaUrl(url);
        setMedia((prev) => [
          ...prev.filter((x) => !(x.member_id === memberId && x.kind === 'avatar')),
          normalizeMediaRow({ id: `avatar-${memberId}-${Date.now()}`, member_id: memberId, kind: 'avatar', url: signedAvatar, caption: '', created_at: new Date().toISOString() }),
        ]);
        showToast('Đã cập nhật ảnh đại diện.', 'success');
        return;
      }
      const { data, error } = await sb
        .from('member_media')
        .insert({ member_id: memberId, kind: 'avatar', url, caption: '' })
        .select('*')
        .single();
      if (error) {
        await deleteMediaFile(url);
        throw new Error(`Chưa lưu được ảnh đại diện: ${friendlyPermissionError(error.message)}`);
      }
      const oldAvatars = media.filter((x) => x.member_id === memberId && x.kind === 'avatar');
      setMedia((prev) => [
        ...prev.filter((x) => !(x.member_id === memberId && x.kind === 'avatar')),
        normalizeMediaRow(data),
      ]);
      for (const old of oldAvatars) {
        await sb.from('member_media').delete().eq('id', old.id);
        await deleteMediaFile(old.url);
      }
      showToast('Đã cập nhật ảnh đại diện.', 'success');
    },
    [editorName, media, requireMediaTables, role, setEditorName, showToast],
  );

  /** Admin: gỡ ảnh đại diện. */
  const removeAvatar = useCallback(
    async (memberId: string) => {
      const sb = requireMediaTables();
      // Xóa theo người + loại (không theo id trên màn hình) và đọc lại số
      // hàng đã xóa: không có quyền thì máy chủ xóa 0 hàng mà không báo lỗi.
      const { data, error } = await sb
        .from('member_media')
        .delete()
        .eq('member_id', memberId)
        .eq('kind', 'avatar')
        .select('id, url');
      if (error) throw new Error(`Chưa gỡ được ảnh đại diện: ${friendlyPermissionError(error.message)}`);
      if (!data || data.length === 0) {
        throw new Error('Chưa gỡ được ảnh đại diện: bạn không có quyền gỡ ảnh của người này.');
      }
      setMedia((prev) => prev.filter((x) => !(x.member_id === memberId && x.kind === 'avatar')));
      for (const old of data) await deleteMediaFile(String((old as { url?: string }).url ?? ''));
      showToast('Đã gỡ ảnh đại diện.', 'info');
    },
    [requireMediaTables, showToast],
  );

  /** Admin: tải nhiều ảnh tư liệu (nén 1600px), chú thích chung cho đợt tải. */
  const addPhotos = useCallback(
    async (memberId: string, files: File[], caption: string) => {
      const sb = requireMediaTables();
      const added: MemberMedia[] = [];
      for (const file of files) {
        const blob = await compressImage(file, 1600);
        const url = await uploadMediaFile(memberId, 'photo', blob);
        const { data, error } = await sb
          .from('member_media')
          .insert({ member_id: memberId, kind: 'photo', url, caption: caption.trim() })
          .select('*')
          .single();
        if (error) {
          await deleteMediaFile(url);
          throw new Error(`Chưa lưu được ảnh tư liệu: ${friendlyPermissionError(error.message)}`);
        }
        added.push(normalizeMediaRow(data));
      }
      const resolvedAdded = await resolveMediaUrls(added);
      setMedia((prev) => [...prev, ...resolvedAdded]);
      showToast(`Đã thêm ${added.length} ảnh tư liệu.`, 'success');
    },
    [requireMediaTables, showToast],
  );

  /** Admin: sửa chú thích 1 ảnh. */
  const updateMediaCaption = useCallback(
    async (mediaId: string, caption: string) => {
      const sb = requireMediaTables();
      const { error } = await sb
        .from('member_media')
        .update({ caption: caption.trim() })
        .eq('id', mediaId);
      if (error) throw new Error(`Chưa lưu được chú thích: ${friendlyPermissionError(error.message)}`);
      setMedia((prev) => prev.map((x) => (x.id === mediaId ? { ...x, caption: caption.trim() } : x)));
    },
    [requireMediaTables],
  );

  /** Admin: xóa 1 ảnh/ghi âm khỏi kho + bảng. */
  const deleteMedia = useCallback(
    async (item: MemberMedia) => {
      const sb = requireMediaTables();
      const { error } = await sb.from('member_media').delete().eq('id', item.id);
      if (error) throw new Error(`Chưa xóa được ảnh: ${friendlyPermissionError(error.message)}`);
      setMedia((prev) => prev.filter((x) => x.id !== item.id));
      await deleteMediaFile(item.url);
      showToast('Đã xóa ảnh.', 'info');
    },
    [requireMediaTables, showToast],
  );

  /**
   * Admin: thêm/sửa bài ký ức & lời kể. `audioBlob` (ghi âm mới hoặc file
   * tải lên) được tải lên kho trước; `removeAudio` gỡ ghi âm hiện có.
   */
  const saveStory = useCallback(
    async (params: {
      id?: string;
      memberId: string;
      title: string;
      content: string;
      audioBlob?: Blob | null;
      removeAudio?: boolean;
    }) => {
      if (!isSupabaseConfigured || !supabase) throw new Error(LOCAL_TRIAL_MSG);
      if (!storiesAvailable) throw new Error(SCHEMA_OUTDATED_MSG);
      const sb = supabase;
      const existing = params.id ? stories.find((s) => s.id === params.id) : undefined;
      // Trên máy, audio_url là link ký (hết hạn sau vài giờ); database lưu
      // đường dẫn trong kho (<mã người>/audio-…). Giữ ghi âm cũ thì ghi lại
      // đường dẫn, không ghi link ký (trưởng chi sẽ bị chặn, Admin lưu link chết).
      const existingPath = existing?.audio_url ? (storagePathFromUrl(existing.audio_url) ?? existing.audio_url) : '';
      let audioUrl = existingPath;
      if (params.audioBlob) {
        audioUrl = await uploadMediaFile(params.memberId, 'audio', params.audioBlob);
      } else if (params.removeAudio) {
        audioUrl = '';
      }
      const row = {
        member_id: params.memberId,
        title: params.title.trim(),
        content: params.content.trim(),
        audio_url: audioUrl,
      };
      const query = existing
        ? sb.from('member_stories').update(row).eq('id', existing.id).select('*').single()
        : sb.from('member_stories').insert(row).select('*').single();
      const { data, error } = await query;
      if (error) {
        if (params.audioBlob) await deleteMediaFile(audioUrl);
        throw new Error(`Chưa lưu được bài kể: ${friendlyPermissionError(error.message)}`);
      }
      const savedRaw = normalizeStoryRow(data);
      const saved = { ...savedRaw, audio_url: savedRaw.audio_url ? await signedMediaUrl(savedRaw.audio_url) : savedRaw.audio_url };
      setStories((prev) =>
        existing ? prev.map((s) => (s.id === saved.id ? saved : s)) : [...prev, saved],
      );
      // Dọn file ghi âm cũ khi thay/gỡ.
      if (existingPath && existingPath !== audioUrl) {
        await deleteMediaFile(existingPath);
      }
      showToast(existing ? 'Đã cập nhật bài kể.' : 'Đã thêm bài ký ức & lời kể.', 'success');
    },
    [showToast, stories, storiesAvailable],
  );

  /** Admin: xóa bài kể (+ file ghi âm kèm theo). */
  const deleteStory = useCallback(
    async (story: MemberStory) => {
      if (!isSupabaseConfigured || !supabase) throw new Error(LOCAL_TRIAL_MSG);
      const { error } = await supabase.from('member_stories').delete().eq('id', story.id);
      if (error) throw new Error(`Chưa xóa được bài kể: ${friendlyPermissionError(error.message)}`);
      setStories((prev) => prev.filter((s) => s.id !== story.id));
      if (story.audio_url) await deleteMediaFile(story.audio_url);
      showToast('Đã xóa bài kể.', 'info');
    },
    [showToast],
  );

  const pendingOnly = useMemo(
    () => requests.filter((r) => r.status === 'PENDING').sort((a, b) => a.ts - b.ts),
    [requests]
  );

  return {
    members,
    requests,
    pendingOnly,
    settings,
    role,
    editTabUnlocked,
    setEditTabUnlocked,
    loading,
    realtimeStatus,
    isSupabaseConfigured,
    supabaseNeedsSeed,
    undoStack,
    toast,
    showToast,
    dismissToast,
    account,
    authReady,
    refreshAccount,
    // Giai đoạn 3–4: tài khoản, trưởng chi, phạm vi chi
    isTruongChi,
    branchIds,
    canEditMember,
    canReviewRequests,
    reviewRequests,
    canManageAccounts,
    accounts,
    accountsAvailable,
    pendingAccountCount,
    fetchAccounts,
    approveAccount,
    setAccountRole,
    setAccountStatus,
    editorNameLocked: lockedEditorName !== '',
    applyChangesDirect,
    loginWithGoogle,
    sendEmailLogin,
    verifyEmailCode,
    updateMyIntro,
    setMyGioReminder,
    loginWithPassword,
    loginWithUsername,
    changeMyPassword,
    verifyAdminForEditTab,
    verifyAdminPassword,
    logout,
    updatePasswords,
    updateReminderSettings,
    saveLeHo,
    // Bản Nâng cấp
    media,
    stories,
    mediaAvailable,
    storiesAvailable,
    avatarUrls,
    uploadAvatar,
    removeAvatar,
    addPhotos,
    updateMediaCaption,
    deleteMedia,
    saveStory,
    deleteStory,
    editorName,
    setEditorName,
    // Mục 4: xác nhận cả họ + nhắc giỗ cá nhân
    confirmations,
    confirmationAvailable,
    submitDungConfirmation,
    adminApproveConfirmation,
    confirmMember,
    adminRevokeConfirmation,
    memberSetChildMother,
    reevaluateConfirmation,
    logFinalExportReasons,
    gioSelectedIds,
    toggleGioSelected,
    clearGioSelected,
    gioRemindMocs,
    setGioRemindMocs,
    fetchMemberChanges,
    fetchChangeHistory,
    fetchAllMemberChanges,
    fetchChangesForMembers,
    fetchChangesSince,
    fetchFreshMembers,
    getLastExportAt,
    recordExport,
    prepareProposedWithSpouseSync,
    commitComparedChanges,
    submitPendingRequest,
    approvePendingRequest,
    rejectPendingRequest,
    adminUpdateMembers,
    adminDeleteMember,
    seedBundledCsvToSupabase,
    generateNextMemberId,
    // Tải dữ liệu, SĐT / địa chỉ theo quyền, tài khoản dùng chung
    loadError,
    reloadData,
    canSeeContact,
    /** Đã biết ai được xem SĐT / địa chỉ (xong lượt tải đầu). */
    contactsReady: contactMode !== 'unknown',
    myMemberId,
    isSharedAccount,
    sharedLoginAvailable,
    googleLoginAvailable,
    adminPasswordLoginAvailable,
    saveSharedAccount,
    setAccountShared,
    loginNamesAvailable,
    provisionAccount,
    setAccountPassword,
    fetchFreshRequests,
  };
}
