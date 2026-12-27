/**
 * Sự kiện & Album trên Supabase: bảng family_events, event_photos (đọc thẳng),
 * các hàm save_family_event, delete_family_event, add_event_photo,
 * update_event_photo, approve_event_photo, delete_event_photo,
 * media_storage_usage; tệp ảnh trong kho gia-pha-media, thư mục
 * su-kien/<mã sự kiện>/. Cả họ vài trăm sự kiện, vài nghìn ảnh nên tải hết
 * thông tin một lần; link xem ảnh (link ký hạn 6 giờ) chỉ lấy khi cần hiện.
 */
import { useCallback, useEffect, useState } from 'react';
import { supabase } from './supabase';
import { fetchAllRows } from './dbRead';
import { MEDIA_BUCKET, compressImage, uploadErrorMessage } from '../utils/media';
import { prepErrorMessage } from '../utils/chuanBi';
import {
  ANH_LON_PX,
  ANH_NHO_PX,
  albumErrorMessage,
  draftYear,
  eventPhotoPaths,
  normalizeEvent,
  normalizePhoto,
  type EventDraft,
  type EventPhoto,
  type FamilyEvent,
} from '../utils/suKien';

export interface UploadResult {
  added: EventPhoto[];
  failed: number;
  firstError: string;
}

export interface AlbumState {
  /** false: chưa đăng nhập, bản chạy thử, hoặc máy chủ chưa chạy SQL mới. */
  available: boolean;
  loading: boolean;
  events: FamilyEvent[];
  photos: EventPhoto[];
  reload: () => Promise<void>;
  saveEvent: (id: string | null, draft: EventDraft) => Promise<FamilyEvent>;
  deleteEvent: (ev: FamilyEvent) => Promise<void>;
  uploadPhotos: (
    ev: FamilyEvent,
    files: File[],
    caption: string,
    people: string[],
    onProgress?: (done: number, total: number) => void,
  ) => Promise<UploadResult>;
  updatePhoto: (id: string, caption: string, people: string[]) => Promise<void>;
  approvePhoto: (id: string) => Promise<void>;
  deletePhoto: (photo: EventPhoto) => Promise<void>;
  storageUsage: () => Promise<{ files: number; bytes: number }>;
  /** Đổi số người một mâm (Admin, trưởng chi). */
  setMealSize: (eventId: string, n: number) => Promise<void>;
}

// ===== Link xem ảnh (dùng chung cả app, nhớ 5 giờ) =====
const SIGN_SECONDS = 6 * 60 * 60;
const CACHE_MS = 5 * 60 * 60 * 1000;
const signedCache = new Map<string, { url: string; until: number }>();

/** Link ký cho các đường dẫn trong kho. Đường dẫn không ký được thì không có trong kết quả. */
export async function signEventPaths(paths: string[]): Promise<Map<string, string>> {
  const out = new Map<string, string>();
  const now = Date.now();
  const need: string[] = [];
  for (const p of new Set(paths.filter(Boolean))) {
    const hit = signedCache.get(p);
    if (hit && hit.until > now) out.set(p, hit.url);
    else need.push(p);
  }
  if (!supabase || need.length === 0) return out;
  for (let i = 0; i < need.length; i += 100) {
    const chunk = need.slice(i, i + 100);
    const { data, error } = await supabase.storage.from(MEDIA_BUCKET).createSignedUrls(chunk, SIGN_SECONDS);
    if (error || !data) continue;
    for (const d of data) {
      if (d.path && d.signedUrl) {
        signedCache.set(d.path, { url: d.signedUrl, until: now + CACHE_MS });
        out.set(d.path, d.signedUrl);
      }
    }
  }
  return out;
}

export async function putFile(path: string, blob: Blob): Promise<void> {
  if (!supabase) throw new Error('Chưa nối máy chủ.');
  const { error } = await supabase.storage.from(MEDIA_BUCKET).upload(path, blob, {
    contentType: 'image/jpeg',
    cacheControl: '31536000',
    upsert: false,
  });
  if (error) throw new Error(uploadErrorMessage(error.message));
}

/** Xóa tệp trong kho, theo từng đợt 100 tệp. Trả về số tệp đã xóa. */
export async function removeFiles(paths: string[]): Promise<number> {
  if (!supabase) return 0;
  const list = [...new Set(paths.filter(Boolean))];
  let removed = 0;
  for (let i = 0; i < list.length; i += 100) {
    const { data, error } = await supabase.storage.from(MEDIA_BUCKET).remove(list.slice(i, i + 100));
    if (error) throw new Error(uploadErrorMessage(error.message));
    removed += data?.length ?? 0;
  }
  for (const p of list) signedCache.delete(p);
  return removed;
}

function rpcError(message: string | undefined): Error {
  return new Error(albumErrorMessage(message ?? ''));
}

export function useFamilyEvents(enabled: boolean): AlbumState {
  const [available, setAvailable] = useState(false);
  const [loading, setLoading] = useState(false);
  const [events, setEvents] = useState<FamilyEvent[]>([]);
  const [photos, setPhotos] = useState<EventPhoto[]>([]);

  const reload = useCallback(async () => {
    if (!enabled || !supabase) {
      setAvailable(false);
      setEvents([]);
      setPhotos([]);
      return;
    }
    setLoading(true);
    try {
      // Đọc theo trang: API Supabase cắt mỗi lần đọc ở 1.000 dòng, album
      // nhiều năm vượt con số đó thì ảnh mới nhất sẽ biến mất khỏi màn hình.
      const client = supabase;
      const [ev, ph] = await Promise.all([
        fetchAllRows<Record<string, unknown>>((from, to) =>
          client.from('family_events').select('*', { count: 'exact' }).order('id').range(from, to),
        ),
        fetchAllRows<Record<string, unknown>>((from, to) =>
          client
            .from('event_photos')
            .select('*', { count: 'exact' })
            .order('tai_luc', { ascending: true })
            .order('id')
            .range(from, to),
        ),
      ]);
      if (ev.error || ph.error) {
        // Bảng chưa có (database chưa chạy SQL mới): ẩn phần này.
        setAvailable(false);
        return;
      }
      setEvents((ev.data ?? []).map(normalizeEvent));
      setPhotos((ph.data ?? []).map(normalizePhoto));
      setAvailable(true);
    } finally {
      setLoading(false);
    }
  }, [enabled]);

  useEffect(() => {
    void reload();
  }, [reload]);

  const saveEvent = useCallback(async (id: string | null, d: EventDraft) => {
    if (!supabase) throw new Error('Chưa nối máy chủ.');
    const { data, error } = await supabase.rpc('save_family_event', {
      p_id: id,
      p_loai: d.loai,
      p_ten: d.ten,
      p_ngay: d.ngay || null,
      p_nam: draftYear(d),
      p_dia_diem: d.dia_diem,
      p_mo_ta: d.mo_ta,
    });
    if (error) throw rpcError(error.message);
    const saved = normalizeEvent(data);
    setEvents((prev) => [...prev.filter((e) => e.id !== saved.id), saved]);
    return saved;
  }, []);

  const deleteEvent = useCallback(async (ev: FamilyEvent) => {
    if (!supabase) throw new Error('Chưa nối máy chủ.');
    const { data, error } = await supabase.rpc('delete_family_event', { p_id: ev.id });
    if (error) throw rpcError(error.message);
    setEvents((prev) => prev.filter((e) => e.id !== ev.id));
    setPhotos((prev) => prev.filter((p) => p.event_id !== ev.id));
    const files = Array.isArray(data) ? data.filter((x): x is string => typeof x === 'string') : [];
    // Sự kiện đã xóa; tệp còn sót (mất mạng giữa chừng) không ảnh hưởng app.
    try {
      await removeFiles(files);
    } catch {
      /* bỏ qua */
    }
  }, []);

  const uploadPhotos = useCallback(
    async (
      ev: FamilyEvent,
      files: File[],
      caption: string,
      people: string[],
      onProgress?: (done: number, total: number) => void,
    ): Promise<UploadResult> => {
      const sb = supabase;
      if (!sb) throw new Error('Bản chạy thử trên máy chưa nối máy chủ nên chưa tải được ảnh.');
      const added: EventPhoto[] = [];
      let failed = 0;
      let firstError = '';
      onProgress?.(0, files.length);
      for (let i = 0; i < files.length; i += 1) {
        const paths = eventPhotoPaths(ev.id, Date.now(), Math.random().toString(36).slice(2, 10));
        const uploaded: string[] = [];
        try {
          const big = await compressImage(files[i], ANH_LON_PX, 0.85);
          const small = await compressImage(files[i], ANH_NHO_PX, 0.8);
          await putFile(paths.url, big);
          uploaded.push(paths.url);
          await putFile(paths.nho, small);
          uploaded.push(paths.nho);
          const { data, error } = await sb.rpc('add_event_photo', {
            p_event_id: ev.id,
            p_url: paths.url,
            p_url_nho: paths.nho,
            p_chu_thich: caption,
            p_nguoi: people,
          });
          if (error) throw rpcError(error.message);
          added.push(normalizePhoto(data));
        } catch (e) {
          failed += 1;
          if (!firstError) firstError = e instanceof Error ? e.message : String(e);
          try {
            await removeFiles(uploaded);
          } catch {
            /* tệp mồ côi: không ảnh hưởng app */
          }
        }
        onProgress?.(i + 1, files.length);
      }
      if (added.length > 0) setPhotos((prev) => [...prev, ...added]);
      return { added, failed, firstError };
    },
    [],
  );

  const updatePhoto = useCallback(async (id: string, caption: string, people: string[]) => {
    if (!supabase) throw new Error('Chưa nối máy chủ.');
    const { data, error } = await supabase.rpc('update_event_photo', {
      p_id: id,
      p_chu_thich: caption,
      p_nguoi: people,
    });
    if (error) throw rpcError(error.message);
    const saved = normalizePhoto(data);
    setPhotos((prev) => prev.map((p) => (p.id === id ? saved : p)));
  }, []);

  const approvePhoto = useCallback(async (id: string) => {
    if (!supabase) throw new Error('Chưa nối máy chủ.');
    const { data, error } = await supabase.rpc('approve_event_photo', { p_id: id });
    if (error) throw rpcError(error.message);
    const saved = normalizePhoto(data);
    setPhotos((prev) => prev.map((p) => (p.id === id ? saved : p)));
  }, []);

  const deletePhoto = useCallback(async (photo: EventPhoto) => {
    if (!supabase) throw new Error('Chưa nối máy chủ.');
    // Xóa tệp TRƯỚC: kho ảnh chỉ cho người không phải Admin xóa tệp khi ảnh
    // còn trong bảng (xem can_delete_event_file trong schema.sql).
    await removeFiles([photo.url, photo.url_nho]);
    const { error } = await supabase.rpc('delete_event_photo', { p_id: photo.id });
    if (error) throw rpcError(error.message);
    setPhotos((prev) => prev.filter((p) => p.id !== photo.id));
  }, []);

  const storageUsage = useCallback(async () => {
    if (!supabase) throw new Error('Chưa nối máy chủ.');
    const { data, error } = await supabase.rpc('media_storage_usage');
    if (error) throw rpcError(error.message);
    const d = (data ?? {}) as { so_tep?: unknown; dung_luong?: unknown };
    return { files: Number(d.so_tep) || 0, bytes: Number(d.dung_luong) || 0 };
  }, []);

  const setMealSize = useCallback(async (eventId: string, n: number) => {
    if (!supabase) throw new Error('Chưa nối máy chủ.');
    const { data, error } = await supabase.rpc('set_event_meal_size', { p_event_id: eventId, p_nguoi: n });
    if (error) throw new Error(prepErrorMessage(error.message));
    const saved = normalizeEvent(data);
    setEvents((prev) => prev.map((e) => (e.id === saved.id ? saved : e)));
  }, []);

  return {
    available,
    loading,
    events,
    photos,
    reload,
    saveEvent,
    deleteEvent,
    uploadPhotos,
    updatePhoto,
    approvePhoto,
    deletePhoto,
    storageUsage,
    setMealSize,
  };
}
