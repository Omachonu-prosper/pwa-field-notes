// Lesson 2: installation & display mode.
//
// Nothing in here is REQUIRED for installing. The manifest alone lets
// Chrome offer installation from its own UI (the install icon in the
// address bar, or menu > "Install Field Notes…"). This file adds:
//   1. our own in-app "Install" button, and
//   2. awareness of whether we're running as an installed app or in a tab.

const installBtn = document.querySelector('#install-btn');
const modeLabel = document.querySelector('#mode');

// ---------- 1. Custom install button ----------
//
// When Chromium decides the page is installable, it fires
// `beforeinstallprompt`. Default behaviour: show its own install UI.
// By calling preventDefault() and keeping the event, we postpone that and
// can call event.prompt() later, but ONLY in response to a user gesture
// (a click). Browsers won't let sites pop install dialogs on their own.
//
// Browser support: Chromium only (Chrome, Edge, Samsung Internet...).
// Safari and Firefox never fire it. On iOS the user has to use
// Share > "Add to Home Screen" themselves. So a custom install button
// is always an enhancement, never the only way to install.

let deferredPrompt = null;

window.addEventListener('beforeinstallprompt', (event) => {
  event.preventDefault();
  deferredPrompt = event;
  installBtn.hidden = false;
  console.log('[install] beforeinstallprompt fired: app is installable');
});

installBtn.addEventListener('click', async () => {
  if (!deferredPrompt) return;
  deferredPrompt.prompt(); // shows the browser's install dialog
  const { outcome } = await deferredPrompt.userChoice; // 'accepted' | 'dismissed'
  console.log('[install] user choice:', outcome);
  // A prompt event can only be used once.
  deferredPrompt = null;
  installBtn.hidden = true;
});

// Fires however the app got installed (our button OR the browser's UI).
window.addEventListener('appinstalled', () => {
  console.log('[install] appinstalled');
  installBtn.hidden = true;
});

// ---------- 2. Display mode ----------
//
// The manifest's "display" value is exposed to CSS and JS as a media
// feature. In a normal tab it's "browser"; in the installed app window
// it's "standalone". Use it to adapt the UI: e.g. an installed app has no
// back button or URL bar, so you may need to provide your own navigation.
//
// (The "?source=pwa" in start_url is another signal: it shows up in your
// server logs/analytics for launches from the installed app's icon.)

const standalone = window.matchMedia('(display-mode: standalone)');

function updateMode() {
  modeLabel.textContent = standalone.matches ? 'app' : 'tab';
}
standalone.addEventListener('change', updateMode);
updateMode();
