/* global self, caches, URL, fetch, Response */
const scope = new URL(self.registration.scope);
const cacheName = 'scribeops-offline-v3:' + scope.pathname;
const previousCaches = ['v1', 'v2'].map(version => 'scribeops-offline-' + version + ':' + scope.pathname);
const files = ['workspace-offline.html', 'workspace-offline.js', 'workspace-offline.css']
  .map((file) => new URL(file, scope).href);

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(cacheName).then((cache) => cache.addAll(files)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(Promise.all(previousCaches.map(name => caches.delete(name))).then(() => self.clients.claim()));
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  const url = new URL(request.url);
  if (url.origin !== scope.origin || request.method !== 'GET') return;
  if (files.includes(url.href)) {
    event.respondWith(caches.open(cacheName).then(async (cache) => (await cache.match(url.href)) ?? fetch(request)));
  } else if (request.mode === 'navigate' && url.pathname === scope.pathname && url.searchParams.get('workspace') === '1') {
    event.respondWith(fetch(request).catch(async () => {
      const cache = await caches.open(cacheName);
      return (await cache.match(files[0])) ?? Response.error();
    }));
  }
});
