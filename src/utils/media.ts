import { supabase } from '../lib/supabase';

/**
 * Bản Nâng cấp: nén ảnh phía trình duyệt + tải file lên Supabase Storage
 * bucket riêng tư `gia-pha-media` (link ký hạn 6 giờ). Mọi hàm đều ném lỗi có thông điệp tiếng
 * Việt khi chưa nối Supabase / bucket chưa tồn tại — nơi gọi phải bắt lỗi và
 * suy giảm nhẹ nhàng (ẩn tính năng), không làm crash app.
 */
export const MEDIA_BUCKET = 'gia-pha-media';

/**
 * Thu nhỏ ảnh xuống tối đa `maxSize` px (cạnh dài nhất) và nén JPEG.
 * Ảnh đại diện dùng 512px, ảnh tư liệu dùng 1600px.
 */
export async function compressImage(file: File, maxSize: number, quality = 0.85): Promise<Blob> {
  const bitmap = await loadBitmap(file);
  const scale = Math.min(1, maxSize / Math.max(bitmap.width, bitmap.height));
  const w = Math.max(1, Math.round(bitmap.width * scale));
  const h = Math.max(1, Math.round(bitmap.height * scale));
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Trình duyệt này không xử lý được ảnh. Hãy thử trình duyệt khác.');
  // Nền trắng cho ảnh PNG trong suốt (JPEG không có kênh alpha).
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, w, h);
  ctx.drawImage(bitmap, 0, 0, w, h);
  if ('close' in bitmap) bitmap.close();
  const blob = await new Promise<Blob | null>((resolve) =>
    canvas.toBlob(resolve, 'image/jpeg', quality),
  );
  if (!blob) throw new Error('Chưa xử lý được ảnh này. Hãy thử ảnh khác.');
  return blob;
}

async function loadBitmap(file: File): Promise<ImageBitmap | HTMLImageElement> {
  if (typeof createImageBitmap === 'function') {
    try {
      return await createImageBitmap(file);
    } catch {
      // Một số định dạng (HEIC trên vài trình duyệt) createImageBitmap không đọc
      // được — thử qua thẻ <img> trước khi báo lỗi.
    }
  }
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Không đọc được ảnh này. Hãy thử ảnh JPG hoặc PNG.'));
      el.src = url;
    });
    return img;
  } finally {
    URL.revokeObjectURL(url);
  }
}

function extForBlob(blob: Blob, fallback: string): string {
  const type = blob.type || '';
  if (type.includes('jpeg') || type.includes('jpg')) return 'jpg';
  if (type.includes('png')) return 'png';
  if (type.includes('webp')) return 'webp';
  if (type.includes('webm')) return 'webm';
  if (type.includes('mp4') || type.includes('m4a')) return 'm4a';
  if (type.includes('mpeg') || type.includes('mp3')) return 'mp3';
  if (type.includes('ogg')) return 'ogg';
  if (type.includes('wav')) return 'wav';
  return fallback;
}

/**
 * Tải 1 file (ảnh đã nén / audio) lên bucket riêng tư, trả về đường dẫn file.
 * Ảnh đại diện: `avatars/<memberId>/avatar-<timestamp>-<ngẫu nhiên>.<ext>`
 * — policy Storage chỉ cho Thành viên tải vào thư mục `avatars/`
 * ((storage.foldername(name))[1] = 'avatars'), nên avatar bắt buộc nằm
 * dưới tiền tố này. Ảnh tư liệu/audio (chỉ Admin tải):
 * `<memberId>/<kind>-<timestamp>-<ngẫu nhiên>.<ext>`.
 * Tên file kèm thời gian + ngẫu nhiên để không ghi đè file cũ.
 * Hàm đọc link ký (signedMediaUrl/resolveMediaUrls) nhận đường dẫn thuần
 * nên chạy nguyên với đường dẫn avatar mới.
 */
export async function uploadMediaFile(
  memberId: string,
  kind: 'avatar' | 'photo' | 'audio',
  blob: Blob,
): Promise<string> {
  if (!supabase) throw new Error('Bản chạy thử trên máy chưa nối máy chủ nên chưa tải được tệp.');
  const ext = extForBlob(blob, kind === 'audio' ? 'webm' : 'jpg');
  const fileName = `${kind}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`;
  const path = kind === 'avatar' ? `avatars/${memberId}/${fileName}` : `${memberId}/${fileName}`;
  const { error } = await supabase.storage.from(MEDIA_BUCKET).upload(path, blob, {
    contentType: blob.type || (kind === 'audio' ? 'audio/webm' : 'image/jpeg'),
    cacheControl: '31536000',
    upsert: false,
  });
  if (error) {
    console.error('Lỗi tải tệp lên kho:', error.message);
    throw new Error(uploadErrorMessage(error.message));
  }
  // Bucket riêng tư: lưu đường dẫn file vào DB, hiển thị bằng link ký.
  return path;
}

/** Câu báo lỗi tải tệp bằng tiếng Việt thường (không lộ lỗi kỹ thuật). */
export function uploadErrorMessage(raw: string): string {
  const msg = raw || '';
  if (/bucket not found/i.test(msg)) {
    return 'Kho ảnh chưa được tạo trên máy chủ. Hãy báo Admin (trưởng họ). Admin: chạy lại tệp supabase/schema.sql trong Supabase.';
  }
  if (/row-level security|unauthorized|not authorized|permission|403/i.test(msg)) {
    return 'Bạn không có quyền tải tệp này lên.';
  }
  if (/exceeded|too large|payload|413/i.test(msg)) {
    return 'Tệp quá lớn (tối đa 25 MB). Hãy chọn tệp nhỏ hơn.';
  }
  if (/mime|not supported|invalid_mime/i.test(msg)) {
    return 'Loại tệp này chưa được hỗ trợ. Hãy dùng ảnh (JPG, PNG) hoặc ghi âm thông thường.';
  }
  if (/failed to fetch|network|load failed|timeout/i.test(msg)) {
    return 'Không kết nối được máy chủ nên chưa tải được tệp. Hãy kiểm tra mạng rồi thử lại.';
  }
  return 'Chưa tải được tệp lên máy chủ. Hãy thử lại sau ít phút.';
}

/** Lấy đường dẫn trong bucket từ URL công khai/link ký/đường dẫn thuần. */
export function storagePathFromUrl(url: string): string | null {
  if (!url) return null;
  if (!url.startsWith('http')) return url;
  for (const kind of ['public', 'sign', 'authenticated']) {
    const marker = `/storage/v1/object/${kind}/${MEDIA_BUCKET}/`;
    const idx = url.indexOf(marker);
    if (idx !== -1) return decodeURIComponent(url.slice(idx + marker.length).split('?')[0]);
  }
  return null;
}

/** Link ký hạn 6 giờ cho 1 file trong bucket riêng tư. */
export async function signedMediaUrl(pathOrUrl: string): Promise<string> {
  const path = storagePathFromUrl(pathOrUrl);
  if (!supabase || !path) return pathOrUrl;
  const { data, error } = await supabase.storage
    .from(MEDIA_BUCKET)
    .createSignedUrl(path, 6 * 60 * 60);
  return error || !data ? pathOrUrl : data.signedUrl;
}

/** Đổi url của nhiều hàng media thành link ký (hạn 6 giờ) để hiển thị. */
export async function resolveMediaUrls<T extends { url: string }>(rows: T[]): Promise<T[]> {
  if (!supabase || rows.length === 0) return rows;
  const paths = rows.map((r) => storagePathFromUrl(r.url));
  const need = paths.filter((x): x is string => Boolean(x));
  if (need.length === 0) return rows;
  const { data, error } = await supabase.storage
    .from(MEDIA_BUCKET)
    .createSignedUrls(need, 6 * 60 * 60);
  if (error || !data) return rows;
  const byPath = new Map(data.map((d) => [d.path, d.signedUrl]));
  return rows.map((r, i) => {
    const signed = paths[i] ? byPath.get(paths[i] as string) : undefined;
    return signed ? { ...r, url: signed } : r;
  });
}

/** Xóa file trong bucket theo đường dẫn/link ký. Lỗi được bỏ qua (best effort). */
export async function deleteMediaFile(url: string): Promise<void> {
  if (!supabase || !url) return;
  const path = storagePathFromUrl(url);
  if (!path) return;
  try {
    await supabase.storage.from(MEDIA_BUCKET).remove([path]);
  } catch {
    // File mồ côi trong bucket không ảnh hưởng app — bỏ qua.
  }
}
