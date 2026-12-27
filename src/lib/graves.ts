/**
 * Đọc, ghi mộ phần trên Supabase (bảng member_graves, hàm save_member_grave,
 * set_grave_photos). Cả họ chỉ vài trăm dòng nên tải hết một lần rồi giữ
 * trong bộ nhớ. Ảnh mộ nằm trong kho riêng gia-pha-media, thư mục của người
 * đã mất: <member_id>/mo-....jpg.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { supabase } from './supabase';
import { fetchAllRows } from './dbRead';
import { putFile, removeFiles } from './suKien';
import { compressImage } from '../utils/media';
import {
  MO_ANH_TOI_DA,
  graveErrorMessage,
  gravePhotoPath,
  toMemberGrave,
  type MemberGrave,
} from '../utils/moPhan';

export interface GravePhotoResult {
  added: number;
  failed: number;
  firstError: string;
}

export interface GravesState {
  /** false: chưa đăng nhập, bản chạy thử, hoặc máy chủ chưa có bảng mộ phần. */
  available: boolean;
  /** Máy chủ đã có cột ảnh mộ (schema 20261222 trở lên). */
  photosAvailable: boolean;
  loading: boolean;
  graves: Map<string, MemberGrave>;
  reload: () => Promise<void>;
  save: (memberId: string, noiAnTang: string, viTri: string, ghiChu: string) => Promise<void>;
  addPhotos: (memberId: string, files: File[]) => Promise<GravePhotoResult>;
  removePhoto: (memberId: string, path: string) => Promise<void>;
}

export function useGraves(enabled: boolean): GravesState {
  const [graves, setGraves] = useState<Map<string, MemberGrave>>(() => new Map());
  const [available, setAvailable] = useState(false);
  const [photosAvailable, setPhotosAvailable] = useState(false);
  const [loading, setLoading] = useState(false);
  // Bản mới nhất để addPhotos/removePhoto không đọc nhầm danh sách ảnh cũ.
  const gravesRef = useRef(graves);
  gravesRef.current = graves;

  const reload = useCallback(async () => {
    if (!enabled || !supabase) {
      setAvailable(false);
      setPhotosAvailable(false);
      setGraves(new Map());
      return;
    }
    setLoading(true);
    try {
      // select('*'): database cũ chưa có cột anh vẫn đọc được.
      // Đọc theo trang: API Supabase cắt mỗi lần đọc ở 1.000 dòng.
      const client = supabase;
      const { data, error } = await fetchAllRows<Record<string, unknown>>((from, to) =>
        client.from('member_graves').select('*', { count: 'exact' }).order('member_id').range(from, to),
      );
      if (error) {
        // Bảng chưa có (database chưa chạy SQL mới): ẩn phần mộ phần.
        setAvailable(false);
        return;
      }
      const rows = (data ?? []) as Record<string, unknown>[];
      setGraves(new Map(rows.map((r) => [String(r.member_id), toMemberGrave(r)])));
      setAvailable(true);
      if (rows.length > 0) {
        setPhotosAvailable(Array.isArray(rows[0].anh));
      } else {
        // Bảng trống: hỏi thẳng cột anh có chưa.
        const probe = await supabase.from('member_graves').select('anh').limit(1);
        setPhotosAvailable(!probe.error);
      }
    } finally {
      setLoading(false);
    }
  }, [enabled]);

  useEffect(() => {
    void reload();
  }, [reload]);

  const applyRow = useCallback((memberId: string, data: unknown) => {
    setGraves((prev) => {
      const next = new Map(prev);
      if (data && typeof data === 'object') next.set(memberId, toMemberGrave(data as Record<string, unknown>));
      else next.delete(memberId);
      gravesRef.current = next;
      return next;
    });
  }, []);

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
      applyRow(memberId, data);
    },
    [applyRow],
  );

  const setPhotos = useCallback(
    async (memberId: string, anh: string[]) => {
      if (!supabase) throw new Error('Chưa nối máy chủ.');
      const { data, error } = await supabase.rpc('set_grave_photos', { p_member_id: memberId, p_anh: anh });
      if (error) throw new Error(graveErrorMessage(error.message));
      applyRow(memberId, data);
    },
    [applyRow],
  );

  const addPhotos = useCallback(
    async (memberId: string, files: File[]): Promise<GravePhotoResult> => {
      if (!supabase) throw new Error('Chưa nối máy chủ.');
      const current = gravesRef.current.get(memberId)?.anh ?? [];
      const room = Math.max(0, MO_ANH_TOI_DA - current.length);
      if (room === 0) {
        throw new Error(`Mỗi mộ giữ tối đa ${MO_ANH_TOI_DA} ảnh. Xóa bớt ảnh cũ rồi thêm.`);
      }
      const take = files.slice(0, room);
      let failed = files.length - take.length;
      let firstError = failed > 0 ? `Mỗi mộ giữ tối đa ${MO_ANH_TOI_DA} ảnh nên ${failed} ảnh sau chưa thêm.` : '';
      const uploaded: string[] = [];
      for (const [i, file] of take.entries()) {
        try {
          const blob = await compressImage(file, 1600, 0.85);
          const path = gravePhotoPath(memberId, Date.now() + i);
          await putFile(path, blob);
          uploaded.push(path);
        } catch (e) {
          failed += 1;
          if (!firstError) firstError = e instanceof Error ? e.message : 'Chưa tải được ảnh.';
        }
      }
      if (uploaded.length === 0) return { added: 0, failed, firstError };
      try {
        await setPhotos(memberId, [...current, ...uploaded]);
      } catch (e) {
        // Không ghi được vào mộ: bỏ file vừa tải để kho không đầy rác.
        await removeFiles(uploaded).catch(() => 0);
        throw e;
      }
      return { added: uploaded.length, failed, firstError };
    },
    [setPhotos],
  );

  const removePhoto = useCallback(
    async (memberId: string, path: string) => {
      const current = gravesRef.current.get(memberId)?.anh ?? [];
      await setPhotos(
        memberId,
        current.filter((p) => p !== path),
      );
      // Mộ đã bỏ ảnh; xóa file trong kho, lỗi thì để file mồ côi (không ảnh hưởng gì).
      await removeFiles([path]).catch(() => 0);
    },
    [setPhotos],
  );

  return { available, photosAvailable, loading, graves, reload, save, addPhotos, removePhoto };
}
