export function registerEclipseServiceWorker() {
  if (!import.meta.env.PROD || !('serviceWorker' in navigator)) return;
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js', { scope: '/', updateViaCache: 'none' })
      .then((registration) => registration.update())
      .catch((error: unknown) => console.warn('[ECLIPSE PWA] Service worker registration failed:', error));
  }, { once: true });
}
