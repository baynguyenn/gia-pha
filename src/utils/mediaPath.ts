/**
 * Phần thuần (không gọi máy chủ) của kho ảnh riêng tư `gia-pha-media`: tên
 * kho và đổi link về đường dẫn trong kho. Tách khỏi media.ts để test chạy được.
 */
export const MEDIA_BUCKET = 'gia-pha-media';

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
