// Service Worker de limpieza: elimina cachés antiguas de Workbox y se desregistra
// para que cada despliegue llegue al primer refresco sin retener versiones viejas.
self.addEventListener('install', () => {
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      const keys = await caches.keys();
      await Promise.all(keys.map((key) => caches.delete(key)));
      await self.clients.claim();
      await self.registration.unregister();
    })()
  );
});
