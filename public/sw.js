const CACHE_PREFIX = 'eclipse-private-shell-';
const CACHE_NAME = `${CACHE_PREFIX}v2`;
const APP_SHELL = ['/', '/manifest.webmanifest', '/offline.html', '/icons/eclipse.svg'];

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE_NAME);
    await Promise.allSettled(APP_SHELL.map((url) => cache.add(url)));
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const names = await caches.keys();
    await Promise.all(names
      .filter((name) => name.startsWith(CACHE_PREFIX) && name !== CACHE_NAME)
      .map((name) => caches.delete(name)));
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  // Never cache APIs, authentication/session routes, or credential-bearing requests.
  if (url.pathname.startsWith('/api/') ||
      /\/(auth|login|logout|session)(\/|$)/i.test(url.pathname) ||
      request.headers.has('authorization') ||
      request.headers.has('x-eclipse-dashboard-key')) return;

  if (request.mode === 'navigate') {
    event.respondWith((async () => {
      try {
        const response = await fetch(request);
        const contentType = response.headers.get('content-type') || '';
        const cacheControl = response.headers.get('cache-control') || '';
        // Only retain a public HTML app shell. Respect explicit private/no-store responses.
        if (response.ok &&
            contentType.includes('text/html') &&
            !/\b(private|no-store)\b/i.test(cacheControl)) {
          const cache = await caches.open(CACHE_NAME);
          await cache.put('/', response.clone());
        }
        return response;
      } catch {
        return (await caches.match('/')) ||
          (await caches.match('/offline.html')) ||
          new Response('ECLIPSE is offline. Reconnect to use live controls.', {
            status: 503,
            headers: { 'Content-Type': 'text/plain; charset=utf-8' },
          });
      }
    })());
    return;
  }

  // Fingerprinted Vite assets are immutable; other resources remain network-only.
  if (url.pathname.startsWith('/assets/')) {
    event.respondWith((async () => {
      const cache = await caches.open(CACHE_NAME);
      const cached = await cache.match(request);
      if (cached) return cached;
      try {
        const response = await fetch(request);
        if (response.ok && response.type === 'basic') {
          await cache.put(request, response.clone());
        }
        return response;
      } catch {
        return new Response('This ECLIPSE resource is not available offline.', {
          status: 503,
          headers: { 'Content-Type': 'text/plain; charset=utf-8' },
        });
      }
    })());
  }
});
