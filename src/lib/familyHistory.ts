/**
 * Đọc, ghi bài "Lịch sử dòng họ": trên Supabase qua các hàm family_history,
 * family_history_versions, save_family_history; ở bản chạy thử (chưa nối
 * máy chủ) thì lưu trong trình duyệt này.
 */
import { supabase } from './supabase';
import {
  EMPTY_HISTORY,
  historyErrorMessage,
  loadLocalHistory,
  loadLocalVersions,
  saveLocalHistory,
  type FamilyHistory,
} from '../utils/lichSu';

const LOCAL_AUTHOR = 'Bạn (bản chạy thử)';

function toHistory(data: unknown): FamilyHistory {
  if (!data || typeof data !== 'object') return EMPTY_HISTORY;
  const d = data as Partial<FamilyHistory>;
  return {
    id: typeof d.id === 'number' ? d.id : null,
    noi_dung: typeof d.noi_dung === 'string' ? d.noi_dung : '',
    luu_boi: typeof d.luu_boi === 'string' ? d.luu_boi : '',
    luu_luc: typeof d.luu_luc === 'string' ? d.luu_luc : null,
  };
}

export async function fetchFamilyHistory(): Promise<FamilyHistory> {
  if (!supabase) return loadLocalHistory(window.localStorage);
  const { data, error } = await supabase.rpc('family_history');
  if (error) throw new Error(historyErrorMessage(error.message));
  return toHistory(data);
}

export async function saveFamilyHistory(text: string): Promise<FamilyHistory> {
  if (!supabase) return saveLocalHistory(window.localStorage, text, LOCAL_AUTHOR);
  const { data, error } = await supabase.rpc('save_family_history', { p_noi_dung: text });
  if (error) throw new Error(historyErrorMessage(error.message));
  return toHistory(data);
}

export async function fetchFamilyHistoryVersions(): Promise<FamilyHistory[]> {
  if (!supabase) return loadLocalVersions(window.localStorage);
  const { data, error } = await supabase.rpc('family_history_versions');
  if (error) throw new Error(historyErrorMessage(error.message));
  return Array.isArray(data) ? data.map(toHistory) : [];
}
