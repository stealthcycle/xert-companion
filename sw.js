// Xert Companion service worker: keeps the app shell available offline.
// Only same-origin files are cached. Xert API calls are never touched;
// your last synced data is kept by the app itself in localStorage.
//
// The page and xert-core.js must come from the same build. GitHub Pages can serve a new copy of one and an old copy
// of the other for some minutes after a release, so a build is downloaded whole, checked, and only then used.
const BUILD = 53; // keep equal to BUILD in index.html and CORE_BUILD in xert-core.js
const CACHE = `xert-companion-v${BUILD}`;
const SHELL = ['./', './index.html', './xert-core.js', './callback/', './manifest.webmanifest', './icon.svg', './icon-192.png', './icon-512.png', './icon-180.png'];
const STAMPED = { './': 'BUILD', './index.html': 'BUILD', './xert-core.js': 'CORE_BUILD' };
const LOCAL = ['localhost', '127.0.0.1'].includes(location.hostname); // development: always use the files on disk

async function install() {
  const cache = await caches.open(CACHE);
  try {
    await cache.addAll(SHELL.map(u => new Request(u, { cache: 'reload' })));
    for (const [u, name] of Object.entries(STAMPED)) {
      const text = await (await cache.match(u)).text();
      if (!text.includes(`const ${name} = ${BUILD};`)) throw new Error(`${u} is not build ${BUILD} yet`);
    }
  } catch (e) { await caches.delete(CACHE); throw e; } // the current build stays in use; the browser tries again on the next check
  await self.skipWaiting();
}

self.addEventListener('install', e => { e.waitUntil(LOCAL ? self.skipWaiting() : install()); });
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', e => {
  if (LOCAL || e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith((async () => {
    const cache = await caches.open(CACHE);
    const hit = await cache.match(e.request, { ignoreSearch: true });
    if (hit) return hit;
    try { return await fetch(e.request); }
    catch (err) { const home = e.request.mode === 'navigate' && await cache.match('./index.html'); if (home) return home; throw err; }
  })());
});
