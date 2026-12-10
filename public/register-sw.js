// Lesson 3: registering the service worker and watching its lifecycle
// from the PAGE's side.

const swStatus = document.querySelector('#sw-status');
const log = (...args) => console.log('%c[page]', 'color:#7a4fb0;font-weight:bold', ...args);

// navigator.serviceWorker is missing in insecure contexts (http://<LAN-IP>)
// and in some private-browsing modes. Feature-detect, don't assume.
if (!('serviceWorker' in navigator)) {
  swStatus.textContent = 'no SW support';
} else {
  // `controller` is the service worker controlling THIS page, or null.
  // A page's controller is decided when the page loads, and normally
  // doesn't change while the page is open. Remember that for experiment 2.
  log('controlled at load?', Boolean(navigator.serviceWorker.controller));
  updateStatus();

  // Fires if a different worker takes control of this page while it's open
  // (via clients.claim() or skipWaiting(): lessons 4 and 8).
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    log('controllerchange: a new worker now controls this page');
    updateStatus();
  });

  // Register after the page has loaded, so the worker's install work
  // (lots of downloads, from lesson 4 on) doesn't compete with the
  // page's own first load for bandwidth.
  window.addEventListener('load', async () => {
    // SCOPE: by default, a worker controls pages at and below the folder
    // its script lives in. /sw.js -> scope "/" (the whole site).
    // /js/sw.js could only control /js/..., which is why sw.js usually
    // lives at the site root.
    const reg = await navigator.serviceWorker.register('/sw.js');
    log('registered, scope =', reg.scope);

    // A registration holds up to three workers, one per slot:
    //   installing: being installed right now
    //   waiting:    installed, but blocked from taking over (an older
    //               version still controls open pages)
    //   active:     the one in charge
    logSlots(reg);

    // Fires when the browser finds a new sw.js (first install or update).
    reg.addEventListener('updatefound', () => {
      const worker = reg.installing;
      log('updatefound: a new worker is installing');
      worker.addEventListener('statechange', () => {
        // installing -> installed -> activating -> activated  (or -> redundant)
        log('new worker state ->', worker.state);
        logSlots(reg);
        updateStatus();
      });
    });
  });
}

function logSlots(reg) {
  const s = (w) => (w ? w.state : '-');
  log(`slots: installing=${s(reg.installing)} waiting=${s(reg.waiting)} active=${s(reg.active)}`);
}

async function updateStatus() {
  const controlled = Boolean(navigator.serviceWorker.controller);
  const reg = await navigator.serviceWorker.getRegistration();
  let text = controlled ? 'SW: controlled' : 'SW: not controlling';
  if (reg?.waiting) text += ' · update waiting';
  swStatus.textContent = text;
  swStatus.classList.toggle('offline', !controlled);
}
