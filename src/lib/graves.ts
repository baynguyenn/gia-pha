/**
 * Đọc, ghi mộ phần trên Supabase (bảng member_graves, hàm save_member_grave).
 * Cả họ chỉ vài trăm dòng nên tải hết một lần rồi giữ trong bộ nhớ.
 */
import { useCallback, useEffect, useState } from 'react';
import { supabase } from './supabase';
import { graveErrorMessage, type MemberGrave } from '../utils/moPhan';

export interface GravesState {
  /** false: chưa đăng nhập, bản chạy thử, hoặc máy chủ chưa có bảng mộ phần. */
  available: boolean;
  loading: boolean;
  graves: Map<string, MemberGrave>;
  reload: () => Promise<void>;
  save: (memberId: string, noiAnTang: string, viTri: string, ghiChu: string) => Promise<void>;
}

export function useGraves(enabled: boolean): GravesState {
  const [graves, setGraves] = useState<Map<string, MemberGrave>>(() => new Map());
  const [available, setAvailable] = useState(false);
  const [loading, setLoading] = useState(false);

  const reload = useCallback(async () => {
    if (!enabled || !supabase) {
      setAvailable(false);
      setGraves(new Map());
      return;
    }
    setLoading(true);
    try {
      const { data, error } = await supabase
        .from('member_graves')
        .select('member_id, noi_an_tang, vi_tri, ghi_chu, updated_by, updated_at');
      if (error) {
        // Bảng chưa có (database chưa chạy SQL mới): ẩn phần mộ phần.
        setAvailable(false);
        return;
      }
      setGraves(new Map((data as MemberGrave[]).map((g) => [g.member_id, g])));
      setAvailable(true);
    } finally {
      setLoading(false);
    }
  }, [enabled]);

  useEffect(() => {
    void reload();
  }, [reload]);

  const save = useCallback(
    async (memberId: string, noiAnTang: string, viTri: string, ghiChu: string) => {
      if (!supabase) throw new Error('Chưa nối máy chủ.');
      const { data, error } = await supabase.rpc('save_member_grave', {
        p_member_id: memberId,
        p_noi_an_tang: noiAnTang,
        p_vi_tri: viTri,
        p_ghi_chu: ghiChu,
      });
      if (error) throw new Error(graveErrorMessage(error.message));
      setGraves((prev) => {
        const next = new Map(prev);
        if (data) next.set(memberId, data as MemberGrave);
        else next.delete(memberId);
        return next;
      });
    },
    [],
  );

  return { available, loading, graves, reload, save };
}
