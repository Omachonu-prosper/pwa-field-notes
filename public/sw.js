// Field Notes — service worker. Lesson 3: lifecycle only, no caching yet.
//
// Mental model before reading on:
//   - This file does NOT run in the page. It runs on its own thread,
//     with no DOM, no window, no localStorage. `self` is a
//     ServiceWorkerGlobalScope.
//   - It is purely EVENT-DRIVEN. The browser starts it to deliver an event
//     (install, activate, fetch, push, sync, message...) and kills it when
//     it's been idle for a while (~30s in Chrome). The next event starts a
//     fresh copy, re-running this whole file from the top.
//     => Never keep important state in global variables here. Use
//        IndexedDB or Cache Storage.
//   - One service worker controls many pages (every tab of this origin
//     within its scope). The pages are called its "clients".

// Bump this to make the browser see a "new" service worker. The browser
// compares the downloaded sw.js byte-for-byte with the installed one; ANY
// change, even a comment, counts as an update.
const VERSION = "v1";

const log = (...args) =>
  console.log(`%c[SW ${VERSION}]`, "color:#2f6f4f;font-weight:bold", ...args);

log("script evaluated (the worker just started up)");

// ---------- install ----------
// Fires ONCE per version, right after the browser downloads a new or
// changed sw.js. This is the moment to prepare: in lesson 4 we'll download
// and cache the app shell here.
//
// event.waitUntil(promise) keeps the worker alive and keeps the install
// phase open until the promise settles. If it rejects, the install FAILS:
// this version is thrown away and the previous one (if any) stays in charge.
self.addEventListener("install", (event) => {
  log("install");
  event.waitUntil(
    // Simulate a bit of setup work so you can see the "installing" state.
    new Promise((resolve) => setTimeout(resolve, 1000)).then(() =>
      log("install done"),
    ),
  );
});

// ---------- activate ----------
// Fires when this version takes over from the previous one. In lesson 4
// this is where old caches get deleted. It's safe here because no page
// is using the old version any more.
self.addEventListener("activate", (event) => {
  log("activate");
  // We are NOT calling self.clients.claim() yet. Experiment 2 shows what
  // that means. Leaving it out is deliberate.
});

// ---------- fetch ----------
// Fires for every request from a controlled page: the HTML itself
// (navigation requests), CSS, JS, images, and fetch() calls to /api.
//
// We only LOG here. Because we never call event.respondWith(), the browser
// falls back to its normal network behaviour, exactly as if the service
// worker weren't there. Lesson 5 is about calling respondWith().
//
// (Production note: a fetch handler that does nothing still costs
// something: the worker must start up before every request can proceed.
// Chrome warns about "no-op fetch handlers". Fine for learning.)
self.addEventListener("fetch", (event) => {
  const url = new URL(event.request.url);
  log("fetch", event.request.mode, url.pathname);
});
