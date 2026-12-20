/**
 * Số việc cần lo về hệ thống (một Admin, sao lưu hỏng hoặc dừng, kho ảnh sắp
 * đầy) để hiện số đỏ trên mục Quản trị → Tình trạng hệ thống. Chỉ Admin hỏi;
 * hỏi một lần khi vào trang và mỗi lần đóng màn tình trạng.
 */
import { useEffect, useState } from 'react';
import { supabase } from './supabase';
import { danhGiaHeThong, normalizeSystemStatus, soViecCanLo } from '../utils/heThong';

export function useSystemIssueCount(enabled: boolean, appVersion: number, modalOpen: boolean): number {
  const [count, setCount] = useState(0);
  useEffect(() => {
    if (!enabled || !supabase || modalOpen) return;
    let cancelled = false;
    void supabase.rpc('system_status').then(({ data, error }) => {
      if (cancelled) return;
      // Database chưa chạy bản mới: dải đỏ đầu trang đã báo, không đếm thêm.
      if (error) {
        setCount(0);
        return;
      }
      const list = danhGiaHeThong(normalizeSystemStatus(data), { now: new Date(), appVersion });
      setCount(soViecCanLo(list));
    });
    return () => {
      cancelled = true;
    };
  }, [enabled, appVersion, modalOpen]);
  return enabled ? count : 0;
}
