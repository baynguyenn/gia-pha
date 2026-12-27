/**
 * Phiếu soát trên Supabase: đọc thẳng bảng clan_questions, clan_answers (RLS
 * lo quyền đọc), ghi qua các hàm ở mục 5.18 của schema.sql. Bản chạy thử (chưa
 * nối máy chủ) giữ trong bộ nhớ, tải lại trang là hết.
 */
import { useCallback, useEffect, useState } from 'react';
import { supabase } from './supabase';
import { fetchAllRows } from './dbRead';
import {
  loiPhieuSoat,
  toCauHoi,
  toGopY,
  xepCauHoi,
  type CauHoi,
  type CauHoiDraft,
  type GopY,
} from '../utils/phieuSoat';

export interface PhieuSoatState {
  /** false: chưa đăng nhập, hoặc máy chủ chưa có bảng. */
  available: boolean;
  loading: boolean;
  cauHoi: CauHoi[];
  gopY: GopY[];
  reload: () => Promise<void>;
  luuCauHoi: (rows: CauHoiDraft[]) => Promise<number>;
  chot: (id: string, chot: boolean, ketLuan: string) => Promise<void>;
  xoaCauHoi: (id: string) => Promise<void>;
  gui: (questionId: string, noiDung: string, nguon: string, ten: string) => Promise<void>;
  xoaGopY: (id: string) => Promise<void>;
}

const loi = (e: { message: string } | null | undefined) => new Error(loiPhieuSoat(e?.message ?? ''));

export function usePhieuSoat(enabled: boolean): PhieuSoatState {
  const [cauHoi, setCauHoi] = useState<CauHoi[]>([]);
  const [gopY, setGopY] = useState<GopY[]>([]);
  const [available, setAvailable] = useState(false);
  const [loading, setLoading] = useState(false);

  const reload = useCallback(async () => {
    if (!enabled) {
      setAvailable(false);
      setCauHoi([]);
      setGopY([]);
      return;
    }
    const client = supabase;
    if (!client) {
      setAvailable(true);
      return;
    }
    setLoading(true);
    try {
      const [q, a] = await Promise.all([
        fetchAllRows<Record<string, unknown>>((from, to) =>
          client.from('clan_questions').select('*', { count: 'exact' }).order('thu_tu').order('id').range(from, to),
        ),
        fetchAllRows<Record<string, unknown>>((from, to) =>
          client.from('clan_answers').select('*', { count: 'exact' }).order('luc').order('id').range(from, to),
        ),
      ]);
      if (q.error || a.error || !q.data || !a.data) {
        setAvailable(false);
        return;
      }
      setCauHoi(xepCauHoi(q.data.map(toCauHoi)));
      setGopY(a.data.map(toGopY));
      setAvailable(true);
    } finally {
      setLoading(false);
    }
  }, [enabled]);

  useEffect(() => {
    void reload();
  }, [reload]);

  const luuCauHoi = useCallback(
    async (rows: CauHoiDraft[]) => {
      if (!supabase) {
        setCauHoi((prev) => {
          const map = new Map(prev.map((c) => [c.ma, c]));
          rows.forEach((r) => {
            const ma = r.ma || crypto.randomUUID();
            const old = map.get(ma);
            map.set(ma, {
              ...toCauHoi({ id: crypto.randomUUID(), ...old }),
              ...r,
              ma,
              thu_tu: r.thu_tu ?? old?.thu_tu ?? map.size + 1,
            });
          });
          return xepCauHoi([...map.values()]);
        });
        return rows.length;
      }
      const { data, error } = await supabase.rpc('save_clan_questions', { p_rows: rows });
      if (error) throw loi(error);
      await reload();
      return Number(data) || 0;
    },
    [reload],
  );

  const chot = useCallback(
    async (id: string, daChot: boolean, ketLuan: string) => {
      if (!supabase) {
        setCauHoi((prev) =>
          prev.map((c) =>
            c.id === id
              ? {
                  ...c,
                  trang_thai: daChot ? 'da_chot' : 'dang_hoi',
                  ket_luan: daChot ? ketLuan : '',
                  chot_boi: daChot ? 'Admin' : '',
                  chot_luc: daChot ? new Date().toISOString() : null,
                }
              : c,
          ),
        );
        return;
      }
      const { error } = await supabase.rpc('close_clan_question', { p_id: id, p_chot: daChot, p_ket_luan: ketLuan });
      if (error) throw loi(error);
      await reload();
    },
    [reload],
  );

  const xoaCauHoi = useCallback(async (id: string) => {
    if (supabase) {
      const { error } = await supabase.rpc('delete_clan_question', { p_id: id });
      if (error) throw loi(error);
    }
    setCauHoi((prev) => prev.filter((c) => c.id !== id));
    setGopY((prev) => prev.filter((g) => g.question_id !== id));
  }, []);

  const gui = useCallback(async (questionId: string, noiDung: string, nguon: string, ten: string) => {
    let row: Record<string, unknown> = {
      id: crypto.randomUUID(),
      question_id: questionId,
      noi_dung: noiDung.trim(),
      nguon: nguon.trim(),
      ten: ten.trim(),
      luc: new Date().toISOString(),
    };
    if (supabase) {
      const { data, error } = await supabase.rpc('add_clan_answer', {
        p_question_id: questionId,
        p_noi_dung: noiDung,
        p_nguon: nguon,
        p_ten: ten,
      });
      if (error || !data) throw loi(error);
      row = data as Record<string, unknown>;
    }
    setGopY((prev) => [...prev, toGopY(row)]);
  }, []);

  const xoaGopY = useCallback(async (id: string) => {
    if (supabase) {
      const { error } = await supabase.rpc('delete_clan_answer', { p_id: id });
      if (error) throw loi(error);
    }
    setGopY((prev) => prev.filter((g) => g.id !== id));
  }, []);

  return { available, loading, cauHoi, gopY, reload, luuCauHoi, chot, xoaCauHoi, gui, xoaGopY };
}
