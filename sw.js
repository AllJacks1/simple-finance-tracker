/* Pitaka service worker: precache on install, stale-while-revalidate at runtime. */
const VERSION = 'pitaka-v2';
const CACHE = `pitaka-cache-${VERSION}`;

const CORE = ['./', './index.html', './manifest.json'];

// Pinned CDN builds, identical to the URLs used in index.html.
const CDN = [
  'https://cdn.tailwindcss.com/3.4.16',
  'https://cdn.jsdelivr.net/npm/chart.js@4.4.7/dist/chart.umd.min.js',
  // QR tools for send-to-person: a generator, and a decoder for browsers without a built-in one.
  'https://cdn.jsdelivr.net/npm/qrcode-generator@1.4.4/qrcode.js',
  'https://cdn.jsdelivr.net/npm/jsqr@1.4.0/dist/jsQR.js',
];

const FONT_CSS =
  'https://fonts.googleapis.com/css2?family=Plus+Jakarta+Sans:wght@400;500;600;700&family=JetBrains+Mono:wght@400;500&display=swap';

const RUNTIME_HOSTS = new Set([
  'cdn.tailwindcss.com',
  'cdn.jsdelivr.net',
  'fonts.googleapis.com',
  'fonts.gstatic.com',
]);

async function cacheFonts(cache) {
  // Fetch the stylesheet with CORS so its font URLs can be read and cached up front.
  const res = await fetch(FONT_CSS, { mode: 'cors' });
  if (!res.ok) return;
  await cache.put(FONT_CSS, res.clone());
  const css = await res.text();
  const urls = [...css.matchAll(/url\((https:\/\/fonts\.gstatic\.com\/[^)]+)\)/g)].map((m) => m[1]);
  await Promise.allSettled(
    [...new Set(urls)].map(async (url) => {
      const font = await fetch(url, { mode: 'cors' });
      if (font.ok) await cache.put(url, font);
    }),
  );
}

self.addEventListener('install', (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(CACHE);
      // Bypass the HTTP cache so an update never precaches a stale copy of the app.
      await cache.addAll(CORE.map((url) => new Request(url, { cache: 'reload' })));
      // CDN and fonts are best effort: a slow CDN must not block installation.
      await Promise.allSettled([
        ...CDN.map(async (url) => {
          const res = await fetch(new Request(url, { mode: 'no-cors' }));
          if (res.ok || res.type === 'opaque') await cache.put(url, res);
        }),
        cacheFonts(cache),
      ]);
      await self.skipWaiting();
    })(),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      const keys = await caches.keys();
      await Promise.all(keys.filter((k) => k.startsWith('pitaka-cache-') && k !== CACHE).map((k) => caches.delete(k)));
      await self.clients.claim();
    })(),
  );
});

function cacheable(response) {
  return response && (response.ok || response.type === 'opaque');
}

async function staleWhileRevalidate(event, request, cacheKey) {
  const cache = await caches.open(CACHE);
  const cached = await cache.match(cacheKey || request, { ignoreSearch: request.mode === 'navigate' });
  const network = fetch(request)
    .then(async (response) => {
      if (cacheable(response)) await cache.put(cacheKey || request, response.clone());
      return response;
    })
    .catch(() => null);

  if (cached) {
    event.waitUntil(network);
    return cached;
  }
  const fresh = await network;
  if (fresh) return fresh;
  if (request.mode === 'navigate') {
    const shell = await cache.match('./index.html');
    if (shell) return shell;
  }
  return new Response('Offline', { status: 503, statusText: 'Offline' });
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);

  if (request.mode === 'navigate' && url.origin === self.location.origin) {
    // Every in-scope navigation is the single-page shell.
    event.respondWith(staleWhileRevalidate(event, request, new URL('./index.html', self.registration.scope).href));
    return;
  }

  if (url.origin === self.location.origin || RUNTIME_HOSTS.has(url.hostname)) {
    event.respondWith(staleWhileRevalidate(event, request));
  }
});
