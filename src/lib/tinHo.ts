/**
 * Tin hiếu hỷ trên Supabase: đọc thẳng bảng family_news (quyền đọc do RLS
 * lo), ghi qua hàm save_family_news, approve_family_news, delete_family_news.
 * Giữ 300 tin mới nhất trong bộ nhớ.
 */
import { useCallback, useEffect, useState } from 'react';
import { supabase } from './supabase';
import { newsErrorMessage, toFamilyNews, type FamilyNews, type NewsDraft } from '../utils/tinHo';

export interface NewsState {
  /** false: chưa đăng nhập, bản chạy thử, hoặc máy chủ chưa có bảng tin. */
  available: boolean;
  loading: boolean;
  news: FamilyNews[];
  reload: () => Promise<void>;
  save: (id: string | null, draft: NewsDraft) => Promise<FamilyNews>;
  approve: (id: string) => Promise<void>;
  remove: (id: string) => Promise<void>;
}

const LIMIT = 300;

export function useFamilyNews(enabled: boolean): NewsState {
  const [news, setNews] = useState<FamilyNews[]>([]);
  const [available, setAvailable] = useState(false);
  const [loading, setLoading] = useState(false);

  const reload = useCallback(async () => {
    if (!enabled || !supabase) {
      setAvailable(false);
      setNews([]);
      return;
    }
    setLoading(true);
    try {
      const { data, error } = await supabase
        .from('family_news')
        .select('*')
        .order('dang_luc', { ascending: false })
        .limit(LIMIT);
      if (error) {
        setAvailable(false);
        return;
      }
      setNews(((data ?? []) as Record<string, unknown>[]).map(toFamilyNews));
      setAvailable(true);
    } finally {
      setLoading(false);
    }
  }, [enabled]);

  useEffect(() => {
    void reload();
  }, [reload]);

  const upsert = useCallback((row: FamilyNews) => {
    setNews((prev) => {
      const rest = prev.filter((n) => n.id !== row.id);
      return [row, ...rest].sort((a, b) => b.dang_luc.localeCompare(a.dang_luc));
    });
  }, []);

  const save = useCallback(
    async (id: string | null, d: NewsDraft) => {
      if (!supabase) throw new Error('Chưa nối máy chủ.');
      const { data, error } = await supabase.rpc('save_family_news', {
        p_id: id,
        p_loai: d.loai,
        p_tieu_de: d.tieu_de,
        p_noi_dung: d.noi_dung,
        p_member_id: d.member_id,
        p_ngay: d.ngay || null,
        p_thoi_gian: d.thoi_gian,
        p_dia_diem: d.dia_diem,
      });
      if (error || !data) throw new Error(newsErrorMessage(error?.message ?? ''));
      const row = toFamilyNews(data as Record<string, unknown>);
      upsert(row);
      return row;
    },
    [upsert],
  );

  const approve = useCallback(
    async (id: string) => {
      if (!supabase) throw new Error('Chưa nối máy chủ.');
      const { data, error } = await supabase.rpc('approve_family_news', { p_id: id });
      if (error || !data) throw new Error(newsErrorMessage(error?.message ?? ''));
      upsert(toFamilyNews(data as Record<string, unknown>));
    },
    [upsert],
  );

  const remove = useCallback(async (id: string) => {
    if (!supabase) throw new Error('Chưa nối máy chủ.');
    const { error } = await supabase.rpc('delete_family_news', { p_id: id });
    if (error) throw new Error(newsErrorMessage(error.message));
    setNews((prev) => prev.filter((n) => n.id !== id));
  }, []);

  return { available, loading, news, reload, save, approve, remove };
}
