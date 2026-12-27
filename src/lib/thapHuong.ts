/**
 * Thắp hương tưởng niệm: trên Supabase qua các hàm memorial_incense,
 * light_incense, clear_incense_message; ở bản chạy thử (chưa nối máy chủ)
 * thì lưu trong trình duyệt, chỉ máy này thấy.
 */
import { useCallback, useEffect, useState } from 'react';
import { supabase } from './supabase';
import {
  LOCAL_KEY,
  docCuc,
  thapCuc,
  thapHuongErrorMessage,
  toThapHuong,
  tomTatCuc,
  xoaLoiCuc,
  type ThapHuong,
} from '../utils/thapHuong';

/** 'may_chu': Supabase; 'may_nay': lưu trong trình duyệt (bản chạy thử). */
export type NguonThapHuong = 'may_chu' | 'may_nay';

export interface ThapHuongState {
  data: ThapHuong | null;
  loading: boolean;
  /** Câu báo lỗi khi đọc ('' nếu không lỗi). */
  error: string;
  /** Máy chủ chưa chạy schema có phần Thắp hương. */
  chuaCo: boolean;
  thap: (loi: string) => Promise<void>;
  xoaLoi: (id: string) => Promise<void>;
}

const thieuHam = (m: string) => /memorial_incense|PGRST202|Could not find the function|does not exist/i.test(m);

function docMay(): ReturnType<typeof docCuc> {
  try {
    return docCuc(window.localStorage.getItem(LOCAL_KEY));
  } catch {
    return [];
  }
}

function ghiMay(rows: ReturnType<typeof docCuc>) {
  window.localStorage.setItem(LOCAL_KEY, JSON.stringify(rows));
}

export function useThapHuong(memberId: string, nguon: NguonThapHuong): ThapHuongState {
  const [data, setData] = useState<ThapHuong | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [chuaCo, setChuaCo] = useState(false);

  useEffect(() => {
    let huy = false;
    setError('');
    setChuaCo(false);
    if (nguon === 'may_nay' || !supabase) {
      setData(tomTatCuc(docMay(), memberId));
      return;
    }
    setLoading(true);
    void supabase
      .rpc('memorial_incense', { p_member_id: memberId })
      .then(({ data: d, error: e }) => {
        if (huy) return;
        if (e) {
          setData(null);
          if (thieuHam(e.message)) setChuaCo(true);
          else setError(thapHuongErrorMessage(e.message));
          return;
        }
        setData(d === null ? null : toThapHuong(d));
      })
      .then(
        () => !huy && setLoading(false),
        () => !huy && setLoading(false),
      );
    return () => {
      huy = true;
    };
  }, [memberId, nguon]);

  const thap = useCallback(
    async (loi: string) => {
      if (nguon === 'may_nay' || !supabase) {
        let rows;
        try {
          rows = thapCuc(docMay(), memberId, loi);
        } catch (e) {
          throw new Error(thapHuongErrorMessage((e as Error).message));
        }
        ghiMay(rows);
        setData(tomTatCuc(rows, memberId));
        return;
      }
      const { data: d, error: e } = await supabase.rpc('light_incense', { p_member_id: memberId, p_loi: loi });
      if (e) throw new Error(thapHuongErrorMessage(e.message));
      setData(toThapHuong(d));
    },
    [memberId, nguon],
  );

  const xoaLoi = useCallback(
    async (id: string) => {
      if (nguon === 'may_nay' || !supabase) {
        const rows = xoaLoiCuc(docMay(), id);
        ghiMay(rows);
        setData(tomTatCuc(rows, memberId));
        return;
      }
      const { data: d, error: e } = await supabase.rpc('clear_incense_message', { p_id: id });
      if (e) throw new Error(thapHuongErrorMessage(e.message));
      setData(toThapHuong(d));
    },
    [memberId, nguon],
  );

  return { data, loading, error, chuaCo, thap, xoaLoi };
}
