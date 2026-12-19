// Xert Companion service worker: keeps the app shell available offline.
// Only same-origin files are cached. Xert API calls are never touched;
// your last synced data is kept by the app itself in localStorage.
const CACHE = 'xert-companion-v37';
const SHELL = ['./', './index.html', './xert-core.js', './callback/', './manifest.webmanifest', './icon.svg', './icon-192.png', './icon-512.png', './icon-180.png'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL.map(u => new Request(u, { cache: 'reload' })))).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin) return;
  // Network first so updates show up immediately; cache as the offline fallback.
  e.respondWith(
    // no-cache: always revalidate with GitHub Pages instead of using a stale HTTP-cached copy
    fetch(url.href, { cache: 'no-cache', credentials: 'same-origin' }).then(res => {
      // e.g. /callback -> /callback/: a followed redirect can't answer a navigation, so hand the browser the redirect
      if (res.redirected) return Response.redirect(res.url, 302);
      if (res.ok && !url.search) { const copy = res.clone(); caches.open(CACHE).then(c => c.put(e.request, copy)); }
      return res;
    }).catch(() => caches.match(e.request, { ignoreSearch: true }).then(r => r || (e.request.mode === 'navigate' ? caches.match('./index.html') : undefined)))
  );
});
