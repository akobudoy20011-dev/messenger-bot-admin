export function registerEclipseServiceWorker() {
  if (!import.meta.env.PROD || !('serviceWorker' in navigator)) return;

  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js', {
      scope: '/',
      updateViaCache: 'none',
    }).then((registration) => {
      // Check for a new release at startup and whenever the app returns to the foreground.
      const checkForUpdate = () => {
        if (navigator.onLine) {
          registration.update().catch((error: unknown) => {
            console.warn('[ECLIPSE PWA] Update check failed:', error);
          });
        }
      };

      checkForUpdate();
      window.addEventListener('focus', checkForUpdate);
      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'visible') checkForUpdate();
      });
    }).catch((error: unknown) => {
      console.warn('[ECLIPSE PWA] Service worker registration failed:', error);
    });
  }, { once: true });
}
