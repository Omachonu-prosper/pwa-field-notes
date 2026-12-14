// Field Notes — service worker. Lesson 5: caching strategies.
//
// Lesson 4 had one rule: shell files come from the cache. Now the worker
// acts as a ROUTER: it looks at each request and picks a strategy for it.
//
//   request                 strategy                 why
//   ----------------------  -----------------------  ---------------------------
//   shell files (GET)       cache first              versioned, precached
//   GET /api/notes          network first + timeout  fresh data matters, but
//                                                    stale beats nothing
//   GET /api/tip            stale-while-revalidate   instant; slightly old is fine
//   PUT / DELETE            network only             can't cache writes (lesson 7)
//
// Reminders: this file re-runs from the top on every worker start, globals
// don't survive, and any byte change here is a new version.

// v2: app.js changed in this lesson. Reusing "shell-v1" would make the new
// install overwrite files the old version is still serving (lesson 4, Q1).
const VERSION = 'v2';
const SHELL_CACHE = `shell-${VERSION}`;

// Runtime data cache. NOT versioned with the code: deploying new CSS
// shouldn't throw away the user's last-seen notes. (If a deploy changed
// the API's response format, you'd version this too.)
const DATA_CACHE = 'data';

// How long /api/notes may take before we stop waiting and show the cached
// copy. Too long and a bad connection feels like a frozen app; too short
// and a merely slow connection shows stale data needlessly.
const NETWORK_TIMEOUT_MS = 3000;

const SHELL_FILES = [
  '/',
  '/style.css',
  '/app.js',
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

  if (url.pathname === '/api/notes') return event.respondWith(networkFirst(event));
  if (url.pathname === '/api/tip') return event.respondWith(staleWhileRevalidate(event));
  if (url.pathname.startsWith('/api/')) return; // unknown API: network only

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

// ---------- strategy 2: network first, with a timeout ----------
// Try the network. Use the cache only if the network fails, times out or
// returns a server error. Every good response refreshes the cache.
async function networkFirst(event) {
  const { request } = event;
  const cache = await caches.open(DATA_CACHE);

  const network = fetch(request).then(async (response) => {
    // Lesson 1, Q2: fetch() RESOLVES on a 500. Only cache real successes,
    // or we'd overwrite good saved data with an error page.
    if (response.ok) await cache.put(request, response.clone());
    return response;
  });

  // If we time out and answer from the cache, the network request keeps
  // going. waitUntil keeps the worker alive until it finishes, so the
  // late response still refreshes the cache for next time.
  event.waitUntil(network.catch(() => {}));

  let response;
  try {
    response = await withTimeout(network, NETWORK_TIMEOUT_MS);
    if (response.status < 500) return response; // success, or a 4xx the page should see
  } catch (err) {
    log('network first:', err.message, '→ trying cache');
  }

  const cached = await cache.match(request);
  if (cached) return markAsCached(cached);

  // No cached copy either. Return whatever the network gives (the 5xx, or
  // the still-pending request, which may succeed or fail on its own).
  return response ?? network;
}

// ---------- strategy 3: stale-while-revalidate ----------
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

// ---------- helpers ----------

function withTimeout(promise, ms) {
  return Promise.race([
    promise,
    new Promise((_, reject) => setTimeout(() => reject(new Error(`timed out after ${ms}ms`)), ms)),
  ]);
}

// Responses are immutable, so to add a header we build a new one around
// the same body. The page reads this header to say "showing saved notes".
// (The server's own Date header tells it WHEN that copy was fetched.)
function markAsCached(response) {
  const headers = new Headers(response.headers);
  headers.set('X-From-SW-Cache', 'true');
  return new Response(response.body, { status: response.status, statusText: response.statusText, headers });
}
