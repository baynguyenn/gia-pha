// Service worker: giúp cài trang như một ứng dụng và mở lại nhanh hơn.
// Chỉ lưu tạm các tệp giao diện của chính trang này. Dữ liệu gia phả
// (Supabase) và /api/ luôn đi thẳng lên mạng, không bao giờ lưu ở đây.
// v3: đổi ảnh biển tên gia phả (12/2026); đổi số để máy đã cài bỏ ảnh cũ.
const CACHE_NAME = 'gia-pha-v3';
const APP_SHELL = ['/', '/index.html', '/manifest.json', '/icon-192.png', '/icon-512.png'];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) => cache.addAll(APP_SHELL))
      .catch(() => {}),
  );
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)))),
  );
  self.clients.claim();
});

/** Cất một bản vào bộ nhớ tạm; phải nhân bản NGAY, trước khi trang đọc nội dung. */
function remember(key, res) {
  const copy = res.clone();
  caches
    .open(CACHE_NAME)
    .then((cache) => cache.put(key, copy))
    .catch(() => {});
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin || url.pathname.startsWith('/api/')) return;

  // Mở trang: lấy bản mới trên mạng trước; mất mạng mới dùng bản đã lưu.
  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request)
        .then((res) => {
          const type = res.headers.get('content-type') || '';
          if (res.ok && type.includes('text/html')) remember('/index.html', res);
          return res;
        })
        .catch(() => caches.match('/index.html').then((cached) => cached || Response.error())),
    );
    return;
  }

  // Tệp giao diện (mã, phông, ảnh nền): trả bản đã lưu ngay, đồng thời tải bản mới về.
  event.respondWith(
    caches.match(request).then((cached) => {
      const fetched = fetch(request).then((res) => {
        if (res.ok && res.type === 'basic') remember(request, res);
        return res;
      });
      if (!cached) return fetched;
      fetched.catch(() => {});
      return cached;
    }),
  );
});
