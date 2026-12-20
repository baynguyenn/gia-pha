/**
 * Đọc, ghi Tộc ước: trên Supabase qua các hàm clan_rules, clan_rules_versions,
 * save_clan_rules; ở bản chạy thử (chưa nối máy chủ) thì lưu trong trình duyệt.
 */
import { supabase } from './supabase';
import {
  loadLocalRulesVersions,
  saveLocalRules,
  toClanRules,
  tocUocErrorMessage,
  EMPTY_RULES,
  type ClanRules,
} from '../utils/tocUoc';

const LOCAL_AUTHOR = 'Bạn (bản chạy thử)';

export async function fetchClanRules(): Promise<ClanRules> {
  if (!supabase) return loadLocalRulesVersions(window.localStorage)[0] ?? EMPTY_RULES;
  const { data, error } = await supabase.rpc('clan_rules');
  if (error) throw new Error(tocUocErrorMessage(error.message));
  return toClanRules(data);
}

export async function saveClanRules(text: string, thongQua: string): Promise<ClanRules> {
  if (!supabase) return saveLocalRules(window.localStorage, text, thongQua, LOCAL_AUTHOR);
  const { data, error } = await supabase.rpc('save_clan_rules', { p_noi_dung: text, p_thong_qua: thongQua });
  if (error) throw new Error(tocUocErrorMessage(error.message));
  return toClanRules(data);
}

export async function fetchClanRulesVersions(): Promise<ClanRules[]> {
  if (!supabase) return loadLocalRulesVersions(window.localStorage);
  const { data, error } = await supabase.rpc('clan_rules_versions');
  if (error) throw new Error(tocUocErrorMessage(error.message));
  return Array.isArray(data) ? data.map(toClanRules) : [];
}
