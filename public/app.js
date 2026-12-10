// Field Notes — client. Lesson 1: a plain, network-dependent web app.
//
// Every read and write goes straight to the server. That is the
// "online-only" model most web apps use, and it is what we'll dismantle
// lesson by lesson. Read it with this question in mind:
//   "Which of these lines breaks when there is no network?"
// (Answer: every fetch(), plus the page itself, which also came from the network.)

const form = document.querySelector('#note-form');
const textarea = document.querySelector('#note-text');
const list = document.querySelector('#notes');
const message = document.querySelector('#message');
const netStatus = document.querySelector('#net-status');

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

async function saveNote(text) {
  // Client-generated id: see the PUT comment in server.js for why.
  const id = uuid();
  const res = await fetch(`/api/notes/${id}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ text }),
  });
  if (!res.ok) throw new Error(`PUT failed: ${res.status}`);
  return res.json();
}

async function deleteNote(id) {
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

function showMessage(text, isError = false) {
  message.textContent = text;
  message.className = isError ? 'error' : '';
}

// ---------- actions ----------

async function refresh() {
  try {
    render(await fetchNotes());
    showMessage('');
  } catch (err) {
    // A failed fetch() rejects with a TypeError ("Failed to fetch") only
    // for network failures. An HTTP 500 does NOT reject, which is why we
    // check res.ok above. Remember this distinction: service worker code
    // relies on it constantly.
    showMessage(`Could not load notes: ${err.message}`, true);
  }
}

form.addEventListener('submit', async (e) => {
  e.preventDefault();
  const text = textarea.value;
  try {
    await saveNote(text);
    textarea.value = '';
    await refresh();
  } catch (err) {
    // Online-only behaviour: the user's note is simply lost unless they
    // copy it somewhere. Lesson 7 fixes this with an outbox.
    showMessage(`Could not save: ${err.message}`, true);
  }
});

async function onDelete(id) {
  try {
    await deleteNote(id);
    await refresh();
  } catch (err) {
    showMessage(`Could not delete: ${err.message}`, true);
  }
}

// ---------- network status ----------
//
// navigator.onLine is false only when the device has NO network interface
// up. true just means "connected to *something*": a router with no
// internet, a captive portal, or a server that is down all report online.
// It's useful as a hint for the UI, never as proof that a request will
// succeed. The only real test is to make the request.

function updateNetStatus() {
  netStatus.textContent = navigator.onLine ? 'online' : 'offline';
  netStatus.classList.toggle('offline', !navigator.onLine);
}
window.addEventListener('online', updateNetStatus);
window.addEventListener('offline', updateNetStatus);
updateNetStatus();

refresh();
