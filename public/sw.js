// Field Notes — service worker. Lesson 4: precaching the app shell.
//
// Lesson 3's worker only watched. This one downloads the "app shell" (the
// files needed to draw the UI) into Cache Storage at install time, and
// serves those files from the cache. The page can now START with no
// network. The notes themselves still come from /api; that's lessons 5-6.
//
// Reminders from lesson 3: this file re-runs from the top every time the
// worker starts, globals don't survive, and any byte change to this file
// is a new version.

// Bump this on every deploy that changes a shell file. It's part of the
// cache name, so a new version gets a brand-new cache instead of
// overwriting the one the current version is still serving from.
const VERSION = "v2";
const SHELL_CACHE = `shell-${VERSION}`;

// The app shell. Every file the UI needs to start. Not sw.js itself:
// the browser always fetches sw.js from the network to check for updates.
//
// Keeping this list by hand is error-prone (forget a file and the app
// breaks offline in ways you'll only notice offline). Production tools
// such as Workbox generate it at build time, with content hashes.
const SHELL_FILES = [
  "/",
  "/style.css",
  "/app.js",
  "/install.js",
  "/register-sw.js",
  "/manifest.webmanifest",
  "/icons/icon-192.png",
  "/icons/icon-512.png",
  "/icons/maskable-192.png",
  "/icons/maskable-512.png",
  "/icons/apple-touch-icon.png",
];

const log = (...args) =>
  console.log(`%c[SW ${VERSION}]`, "color:#2f6f4f;font-weight:bold", ...args);

log("script evaluated");

// ---------- install: download the shell ----------
self.addEventListener("install", (event) => {
  log("install: precaching", SHELL_FILES.length, "files into", SHELL_CACHE);
  event.waitUntil(
    (async () => {
      const cache = await caches.open(SHELL_CACHE);
      // addAll() is ALL OR NOTHING: if any one file fails (404, network
      // error), the promise rejects, waitUntil fails, and the whole install
      // fails. The old version stays in charge. That's what we want: a
      // half-filled cache would be a broken app that only shows offline.
      //
      // { cache: 'reload' } tells the fetch to skip the browser's HTTP
      // cache and go to the server. Without it, addAll() could copy a stale
      // file out of the HTTP cache into our brand-new versioned cache, and
      // it would stay stale for as long as this version lives.
      await cache.addAll(
        SHELL_FILES.map((url) => new Request(url, { cache: "reload" })),
      );
      log("install: precache complete");
    })(),
  );
});

// ---------- activate: delete old caches ----------
// Safe here and not during install: while the new version was installing
// or waiting, the OLD version was still serving pages from the old cache.
// By the time we activate, no page is using the old version any more.
self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      const names = await caches.keys();
      const stale = names.filter(
        (name) => name.startsWith("shell-") && name !== SHELL_CACHE,
      );
      await Promise.all(stale.map((name) => caches.delete(name)));
      log("activate: deleted old caches", stale);
    })(),
  );
});

// ---------- fetch: serve the shell from the cache ----------
self.addEventListener("fetch", (event) => {
  const { request } = event;
  const url = new URL(request.url);

  // Not ours to handle. Returning without calling respondWith() lets the
  // browser do its normal network fetch.
  //  - Non-GET requests (our PUT/DELETE saves) can't be cached anyway.
  //  - Other origins: not part of our shell.
  //  - /api/: data, not shell. Lessons 5-6 decide what to do with it.
  if (request.method !== "GET") return;
  if (url.origin !== self.location.origin) return;
  if (url.pathname.startsWith("/api/")) return;

  event.respondWith(shellFirst(request));
});

// Cache first, network as fallback.
async function shellFirst(request) {
  const cache = await caches.open(SHELL_CACHE);

  // Navigations may carry a query string, e.g. the manifest's
  // start_url "/?source=pwa". We cached "/", so ignore the query when
  // matching page loads.
  const cached = await cache.match(request, {
    ignoreSearch: request.mode === "navigate",
  });
  if (cached) {
    log("fetch", pathOf(request), "← cache");
    return cached;
  }

  // Not in the shell (e.g. a file we forgot to list): go to the network.
  // If that fails too, fetch() rejects and the request fails, exactly as
  // it would without a service worker.
  log("fetch", pathOf(request), "← network");
  return fetch(request);
}

const pathOf = (request) => new URL(request.url).pathname;
