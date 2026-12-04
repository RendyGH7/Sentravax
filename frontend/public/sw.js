const CACHE_VERSION = 'v1';
const SHELL_CACHE = `sentravax-shell-${CACHE_VERSION}`;
const API_CACHE = `sentravax-api-${CACHE_VERSION}`;
const TILE_CACHE = `sentravax-tiles-${CACHE_VERSION}`;
const MEDIA_CACHE = `sentravax-media-${CACHE_VERSION}`;

const CORE_SHELL_ASSETS = [
  '/',
  '/index.html',
  '/manifest.webmanifest',
  '/logo.svg',
  '/favicon.svg',
  '/icons.svg',
  '/theme-init.js',
  '/images/donation-banner.jpg',
];

const OFFLINE_TILE_SVG = `<svg xmlns="http://www.w3.org/2000/svg" width="256" height="256" viewBox="0 0 256 256">
  <rect width="256" height="256" fill="#0d0f11"/>
  <path d="M0 64H256M0 128H256M0 192H256M64 0V256M128 0V256M192 0V256" stroke="#1f2428" stroke-width="1"/>
  <circle cx="128" cy="128" r="2" fill="#2a3036"/>
</svg>`;

const OFFLINE_IMAGE_SVG = `<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 16 16">
  <rect width="16" height="16" fill="#0d0f11"/>
</svg>`;

const isViteDevRequest = (pathname) =>
  pathname.startsWith('/@vite') ||
  pathname.startsWith('/@react-refresh') ||
  pathname.startsWith('/@fs/') ||
  pathname.startsWith('/@id/') ||
  pathname.startsWith('/src/') ||
  pathname.startsWith('/node_modules/');

const isMapTileHost = (hostname) =>
  hostname.includes('tile.openstreetmap.org') ||
  hostname.includes('basemaps.cartocdn.com') ||
  hostname.includes('arcgisonline.com') ||
  hostname.includes('opentopomap.org');

const isExternalFontOrMedia = (hostname) =>
  hostname.includes('fonts.googleapis.com') ||
  hostname.includes('fonts.gstatic.com') ||
  hostname.includes('images.unsplash.com');

const fetchWithTimeout = async (request, timeoutMs = 4000) => {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(request, { signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
};

self.addEventListener('install', (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(SHELL_CACHE);
      await Promise.allSettled(CORE_SHELL_ASSETS.map((url) => cache.add(url)));

      try {
        const res = await fetch('/precache-manifest.json', { cache: 'no-store' });
        if (res.ok) {
          const assets = await res.json();
          if (Array.isArray(assets)) {
            await Promise.allSettled(
              assets.map((url) =>
                cache.match(url).then((existing) => (existing ? null : cache.add(url)))
              )
            );
          }
        }
      } catch {
        // Precache manifest is optional during vite dev
      }

      await self.skipWaiting();
    })()
  );
});

self.addEventListener('activate', (event) => {
  const activeCaches = new Set([SHELL_CACHE, API_CACHE, TILE_CACHE, MEDIA_CACHE]);
  event.waitUntil(
    (async () => {
      const keys = await caches.keys();
      await Promise.all(
        keys
          .filter((key) => key.startsWith('sentravax-') && !activeCaches.has(key))
          .map((key) => caches.delete(key))
      );
      await self.clients.claim();
    })()
  );
});

self.addEventListener('message', (event) => {
  const data = event.data;
  if (!data || typeof data !== 'object') return;

  if (data.type === 'SKIP_WAITING') {
    void self.skipWaiting();
  }

  if (data.type === 'CLEAR_PRIVATE_API_CACHE') {
    event.waitUntil(
      (async () => {
        const cache = await caches.open(API_CACHE);
        const requests = await cache.keys();
        await Promise.all(
          requests
            .filter((req) => {
              const url = new URL(req.url);
              return (
                url.pathname.includes('/auth/') ||
                url.pathname.includes('/user/') ||
                url.pathname.includes('/admin/') ||
                url.pathname.includes('/intelligence/')
              );
            })
            .map((req) => cache.delete(req))
        );
      })()
    );
  }
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return;

  const isSameOrigin = url.origin === self.location.origin;

  if (isSameOrigin && isViteDevRequest(url.pathname)) {
    return;
  }

  if (isSameOrigin && url.pathname.startsWith('/sanctum/')) {
    return;
  }

  // 1. SPA Navigation Requests: Network-First with /index.html offline fallback
  if (request.mode === 'navigate') {
    event.respondWith(
      (async () => {
        const cache = await caches.open(SHELL_CACHE);
        try {
          const networkResponse = await fetchWithTimeout(request, 3500);
          if (networkResponse && networkResponse.ok) {
            void cache.put('/index.html', networkResponse.clone());
          }
          return networkResponse;
        } catch {
          const cachedShell =
            (await cache.match('/index.html')) || (await cache.match('/'));
          if (cachedShell) return cachedShell;
          return new Response('Offline — Aplikasi SENTRAVAX belum tersimpan di cache.', {
            status: 503,
            headers: { 'Content-Type': 'text/plain; charset=utf-8' },
          });
        }
      })()
    );
    return;
  }

  // 2. Same-Origin API GET Requests: Network-First -> Cache Fallback
  if (isSameOrigin && url.pathname.startsWith('/api/v1/')) {
    event.respondWith(
      (async () => {
        const cache = await caches.open(API_CACHE);
        try {
          const networkResponse = await fetchWithTimeout(request, 4500);
          if (networkResponse && networkResponse.ok) {
            void cache.put(request, networkResponse.clone());
          }
          return networkResponse;
        } catch {
          const cached = await cache.match(request);
          if (cached) return cached;
          return new Response(
            JSON.stringify({
              success: false,
              offline: true,
              message: 'Anda sedang offline dan data ini belum tersimpan di cache.',
            }),
            {
              status: 503,
              headers: { 'Content-Type': 'application/json' },
            }
          );
        }
      })()
    );
    return;
  }

  // 3. Map Tiles: Cache-First with background refresh + clean SVG grid fallback when offline
  if (isMapTileHost(url.hostname)) {
    event.respondWith(
      (async () => {
        const cache = await caches.open(TILE_CACHE);
        const cached = await cache.match(request);
        if (cached) {
          return cached;
        }
        try {
          const networkResponse = await fetchWithTimeout(request, 5000);
          if (networkResponse && networkResponse.ok) {
            void cache.put(request, networkResponse.clone());
          }
          return networkResponse;
        } catch {
          return new Response(OFFLINE_TILE_SVG, {
            status: 200,
            headers: {
              'Content-Type': 'image/svg+xml',
              'Cache-Control': 'no-store',
            },
          });
        }
      })()
    );
    return;
  }

  // 4. External Fonts & Media: Cache-First with clean fallback when offline
  if (isExternalFontOrMedia(url.hostname)) {
    event.respondWith(
      (async () => {
        const cache = await caches.open(MEDIA_CACHE);
        const cached = await cache.match(request);
        if (cached) {
          return cached;
        }
        try {
          const networkResponse = await fetchWithTimeout(request, 5000);
          if (networkResponse && (networkResponse.ok || networkResponse.type === 'opaque')) {
            void cache.put(request, networkResponse.clone());
          }
          return networkResponse;
        } catch {
          if (url.hostname.includes('fonts.googleapis.com')) {
            return new Response('', {
              status: 200,
              headers: { 'Content-Type': 'text/css' },
            });
          }
          return new Response(OFFLINE_IMAGE_SVG, {
            status: 200,
            headers: { 'Content-Type': 'image/svg+xml' },
          });
        }
      })()
    );
    return;
  }

  // 5. Same-Origin Static Assets: Cache-First -> Network + Cache
  if (isSameOrigin) {
    event.respondWith(
      (async () => {
        const cache = await caches.open(SHELL_CACHE);
        const cached = await cache.match(request);
        if (cached) {
          return cached;
        }
        try {
          const networkResponse = await fetch(request);
          if (networkResponse && networkResponse.ok) {
            void cache.put(request, networkResponse.clone());
          }
          return networkResponse;
        } catch {
          return new Response('', { status: 504 });
        }
      })()
    );
  }
});
