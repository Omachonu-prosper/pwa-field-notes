// Field Notes — service worker. Lesson 6: the router, after local-first.
//
// Lesson 5 made the worker a ROUTER that picks a strategy per request.
// In lesson 6 the notes moved into IndexedDB, managed by the page, so the
// worker no longer caches them: one source of truth, not two.
//
//   request                 strategy                 why
//   ----------------------  -----------------------  ---------------------------
//   shell files (GET)       cache first              versioned, precached
//   GET /api/notes          network only             the page keeps the data in
//                                                    IndexedDB (lesson 6)
//   GET /api/tip            stale-while-revalidate   instant; slightly old is fine
//   PUT / DELETE            network only             can't cache writes (lesson 7)
//
// Reminders: this file re-runs from the top on every worker start, globals
// don't survive, and any byte change here is a new version.

// v3: app.js changed and db.js is new (lesson 6). Every shell change
// needs a new version (lesson 4, Q1).
const VERSION = 'v3';
const SHELL_CACHE = `shell-${VERSION}`;

// Runtime data cache, NOT versioned with the code: a CSS deploy shouldn't
// throw away cached data. Since lesson 6 it only holds /api/tip.
const DATA_CACHE = 'data';

const SHELL_FILES = [
  '/',
  '/style.css',
  '/app.js',
  '/db.js',
  '/install.js',
  '/register-sw.js',
  '/manifest.webmanifest',
  '/icons/icon-192.png',
  '/icons/icon-512.png',
  '/icons/maskable-192.png',
  '/icons/maskable-512.png',
  '/icons/apple-touch-icon.png',
];

const log = (...args) => console.log(`%c[SW ${VERSION}]`, 'color:#2f6f4f;font-weight:bold', ...args);

log('script evaluated');

// ---------- install / activate (unchanged from lesson 4) ----------

self.addEventListener('install', (event) => {
  log('install: precaching into', SHELL_CACHE);
  event.waitUntil(
    (async () => {
      const cache = await caches.open(SHELL_CACHE);
      await cache.addAll(SHELL_FILES.map((url) => new Request(url, { cache: 'reload' })));
    })(),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      // Only old SHELL caches are deleted. The data cache survives deploys.
      const names = await caches.keys();
      const stale = names.filter((name) => name.startsWith('shell-') && name !== SHELL_CACHE);
      await Promise.all(stale.map((name) => caches.delete(name)));
      log('activate: deleted', stale);

      // A small data migration: lesson 5 cached /api/notes here. The notes
      // live in IndexedDB now, so remove the leftover copy rather than
      // keep a second, increasingly stale version of the same data.
      const data = await caches.open(DATA_CACHE);
      await data.delete('/api/notes');
    })(),
  );
});

// ---------- the router ----------

self.addEventListener('fetch', (event) => {
  const { request } = event;
  const url = new URL(request.url);

  // Network only: writes, and anything from another origin. Not calling
  // respondWith() = "browser, do what you'd normally do".
  if (request.method !== 'GET') return;
  if (url.origin !== self.location.origin) return;

  if (url.pathname === '/api/tip') return event.respondWith(staleWhileRevalidate(event));
  if (url.pathname.startsWith('/api/')) return; // /api/notes and the rest: network only

  event.respondWith(cacheFirst(request));
});

// ---------- strategy 1: cache first ----------
// Cache hit: answer instantly, never touch the network. Miss: network.
// Right for files that only change with a new service worker version.
async function cacheFirst(request) {
  const cache = await caches.open(SHELL_CACHE);
  const cached = await cache.match(request, { ignoreSearch: request.mode === 'navigate' });
  return cached ?? fetch(request);
}

// ---------- strategy 2: stale-while-revalidate ----------
// Answer from the cache immediately (if we have it), AND fetch a fresh copy
// in the background to update the cache. The user sees the update on the
// NEXT request: always fast, always one step behind.
async function staleWhileRevalidate(event) {
  const { request } = event;
  const cache = await caches.open(DATA_CACHE);
  const cached = await cache.match(request);

  const network = fetch(request).then(async (response) => {
    if (response.ok) await cache.put(request, response.clone());
    return response;
  });
  event.waitUntil(network.catch(() => {}));

  return cached ?? network;
}
