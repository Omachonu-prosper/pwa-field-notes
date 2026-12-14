// Field Notes — client. Lesson 6: local-first reads.
//
// Until lesson 5 the SERVER was the app's source of truth, and the
// service worker kept an emergency copy of one response. Now the device
// holds the data the UI shows:
//
//      UI  ◀── reads ──  IndexedDB  ◀── sync ──  server
//
//   - The list is ALWAYS rendered from IndexedDB, instantly, whatever the
//     network is doing.
//   - sync() fetches the server's notes and writes them into IndexedDB;
//     the UI then re-renders from IndexedDB.
//   - Writes still go to the server first and are copied locally once the
//     server confirms. Saving offline still fails: lesson 7 changes that.

import * as db from './db.js';

const form = document.querySelector('#note-form');
const textarea = document.querySelector('#note-text');
const list = document.querySelector('#notes');
const message = document.querySelector('#message');
const netStatus = document.querySelector('#net-status');

// Other tabs of the app share the same IndexedDB, but nothing tells them
// it changed. A BroadcastChannel is a message bus between same-origin
// tabs (and workers): after changing data, we tell the others to re-render.
const channel = new BroadcastChannel('field-notes');
channel.addEventListener('message', (event) => {
  if (event.data === 'notes-changed') renderLocal();
});
const announceChange = () => channel.postMessage('notes-changed');

// ---------- ids ----------
//
// crypto.randomUUID() only exists in a *secure context* (HTTPS, or
// http://localhost). Opened over plain http://<LAN-IP> (e.g. from a phone)
// it's undefined. crypto.getRandomValues() works everywhere, so we fall
// back to building a v4 UUID from it.
function uuid() {
  if (window.isSecureContext && crypto.randomUUID) return crypto.randomUUID();
  const b = crypto.getRandomValues(new Uint8Array(16));
  b[6] = (b[6] & 0x0f) | 0x40; // version 4
  b[8] = (b[8] & 0x3f) | 0x80; // RFC 4122 variant
  const h = [...b].map((x) => x.toString(16).padStart(2, '0')).join('');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}

// ---------- API calls ----------

async function fetchNotes() {
  const res = await fetch('/api/notes');
  if (!res.ok) throw new Error(`GET failed: ${res.status}`);
  return res.json();
}

async function fetchTip() {
  const res = await fetch('/api/tip');
  if (!res.ok) throw new Error(`GET failed: ${res.status}`);
  return res.json();
}

async function putNoteOnServer(id, text) {
  // Client-generated id: see the PUT comment in server.js for why.
  const res = await fetch(`/api/notes/${id}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ text }),
  });
  if (!res.ok) throw new Error(`PUT failed: ${res.status}`);
  return res.json();
}

async function deleteNoteOnServer(id) {
  const res = await fetch(`/api/notes/${id}`, { method: 'DELETE' });
  if (!res.ok) throw new Error(`DELETE failed: ${res.status}`);
}

// ---------- rendering ----------

function render(notes) {
  list.replaceChildren(
    ...notes.map((note) => {
      const li = document.createElement('li');
      const p = document.createElement('p');
      p.textContent = note.text;
      const meta = document.createElement('small');
      meta.textContent = new Date(note.updatedAt).toLocaleString();
      const del = document.createElement('button');
      del.textContent = 'Delete';
      del.className = 'link';
      del.addEventListener('click', () => onDelete(note.id));
      li.append(p, meta, del);
      return li;
    }),
  );
  if (!notes.length) list.innerHTML = '<li class="empty">No notes yet.</li>';
}

async function renderLocal() {
  render(await db.getAllNotes());
}

// kind: '' (plain), 'error' or 'notice'
function showMessage(text, kind = '') {
  message.textContent = text;
  message.className = kind;
}

const formatTime = (ms) => new Date(ms).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' });

// ---------- sync ----------
//
// For now the server is the authority: every write went through it, so
// its list is complete and simply replaces ours. Lesson 7 adds writes
// that exist ONLY locally (made offline), and this becomes a real merge.

async function sync() {
  showMessage('Syncing…', 'notice');
  try {
    // Network first, THEN the database transaction (see the trap in db.js).
    const notes = await fetchNotes();
    await db.replaceAllNotes(notes);
    await db.setMeta('lastSyncedAt', Date.now());
    await renderLocal();
    announceChange();
    showMessage('');
  } catch {
    const last = await db.getMeta('lastSyncedAt');
    showMessage(
      last
        ? `Can't reach the server. Showing notes on this device, last synced ${formatTime(last)}.`
        : "Can't reach the server, and there are no notes on this device yet.",
      'notice',
    );
  }
}

// ---------- actions ----------

form.addEventListener('submit', async (e) => {
  e.preventDefault();
  const text = textarea.value;
  try {
    const saved = await putNoteOnServer(uuid(), text);
    await db.putNote(saved); // the server's copy, with its timestamps
    textarea.value = '';
    showMessage('');
    await renderLocal();
    announceChange();
  } catch (err) {
    // Still online-only for writes. Lesson 7 saves locally first.
    showMessage(`Could not save: ${err.message}`, 'error');
  }
});

async function onDelete(id) {
  try {
    await deleteNoteOnServer(id);
    await db.deleteNote(id);
    await renderLocal();
    announceChange();
  } catch (err) {
    showMessage(`Could not delete: ${err.message}`, 'error');
  }
}

// ---------- network status ----------
//
// navigator.onLine is false only when the device has NO network interface
// up. true just means "connected to *something*": a router with no
// internet, a captive portal, or a server that is down all report online.
// It's useful as a hint, never as proof that a request will succeed.

function updateNetStatus() {
  netStatus.textContent = navigator.onLine ? 'online' : 'offline';
  netStatus.classList.toggle('offline', !navigator.onLine);
}
window.addEventListener('online', updateNetStatus);
window.addEventListener('offline', updateNetStatus);
updateNetStatus();

// Coming back online is a good moment to sync: as a hint, not a guarantee.
window.addEventListener('online', sync);

// ---------- start ----------
// Local first: draw what's on the device immediately, then sync.
await renderLocal();
sync();

fetchTip()
  .then(({ tip, servedAt }) => {
    document.querySelector('#tip').textContent =
      `Tip: ${tip} (fetched from the server at ${new Date(servedAt).toLocaleTimeString()})`;
  })
  .catch(() => {}); // a missing tip isn't worth an error message
