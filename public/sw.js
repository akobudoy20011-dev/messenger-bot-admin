const CACHE_PREFIX = 'eclipse-private-shell-';
const CACHE_NAME = `${CACHE_PREFIX}v5`;
const APP_SHELL = ['/dashboard', '/manifest.webmanifest', '/offline.html', '/icons/eclipse-original.png'];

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
    await Promise.all(names.filter((name) => name.startsWith(CACHE_PREFIX) && name !== CACHE_NAME).map((name) => caches.delete(name)));
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  // Do not cache APIs, auth/session routes, or requests carrying credentials.
  if (url.pathname.startsWith('/api/') ||
      /\/(auth|login|logout|session)(\/|$)/i.test(url.pathname) ||
      request.headers.has('authorization') ||
      request.headers.has('x-eclipse-dashboard-key')) return;

  if (request.mode === 'navigate') {
    event.respondWith((async () => {
      try {
        const response = await fetch(request);
        if (response.ok) {
          const cache = await caches.open(CACHE_NAME);
          const pagePath = new URL(request.url).pathname.replace(/\/+$/, '') || '/';
          await cache.put(pagePath, response.clone());
        }
        return response;
      } catch {
        return (await caches.match(url.pathname)) || (await caches.match('/dashboard')) || (await caches.match('/offline.html'));
      }
    })());
    return;
  }

  // Cache only fingerprinted Vite assets; leave all other requests network-only.
  if (url.pathname.startsWith('/assets/')) {
    event.respondWith((async () => {
      const cache = await caches.open(CACHE_NAME);
      const cached = await cache.match(request);
      if (cached) return cached;
      try {
        const response = await fetch(request);
        if (response.ok) await cache.put(request, response.clone());
        return response;
      } catch {
        return new Response('This ECLIPSE resource is not available offline.', {
          status: 503, headers: { 'Content-Type': 'text/plain; charset=utf-8' }
        });
      }
    })());
  }
});
