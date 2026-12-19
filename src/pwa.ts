/**
 * Registers the service worker (built by the `service-worker` plugin in
 * vite.config.ts) so the game can be installed on a phone and played offline.
 * Only in production builds: in `vite dev` a cache would hide code changes.
 */
export function registerServiceWorker(baseUrl: string): void {
  if (!import.meta.env.PROD || !('serviceWorker' in navigator)) return;
  window.addEventListener('load', () => {
    navigator.serviceWorker.register(`${baseUrl}sw.js`, { scope: baseUrl }).catch((err) => {
      console.warn('Service worker registration failed', err);
    });
  });
}
