// Lesson 6: IndexedDB, the app's local database.
//
// IndexedDB is the browser's real database: a transactional store of
// JavaScript objects, available to pages AND service workers, with much
// larger storage limits than localStorage and an asynchronous API that
// never blocks the main thread.
//
// Its raw API is event-based (it predates promises), so this file wraps
// the handful of operations the app needs in promises. Libraries like
// `idb` do the same thing more thoroughly. Here the point is to see it.
//
// Vocabulary:
//   database      one per app here ("field-notes"), with an integer version
//   object store  like a table: holds objects, each with a key
//   index         a second way to look objects up or sort them
//   transaction   every read/write happens inside one; all-or-nothing

const DB_NAME = 'field-notes';

// The SCHEMA version. Bump it to change stores or indexes; the browser
// then fires `upgradeneeded`, the only place the schema may change.
const DB_VERSION = 1;

let dbPromise;

export function openDB() {
  dbPromise ??= new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);

    // Runs on first open, and whenever DB_VERSION goes up. oldVersion says
    // where this user's database is coming from, so each step can be
    // applied in order: a user jumping from v1 to v3 runs both migrations.
    request.onupgradeneeded = (event) => {
      const db = request.result;
      if (event.oldVersion < 1) {
        const notes = db.createObjectStore('notes', { keyPath: 'id' });
        notes.createIndex('byUpdatedAt', 'updatedAt');
        db.createObjectStore('meta'); // small key/value facts, e.g. lastSyncedAt
      }
      // if (event.oldVersion < 2) { ...next schema change goes here... }
    };

    request.onsuccess = () => {
      const db = request.result;
      // Another tab is trying to open a NEWER schema version. It can't
      // upgrade while we hold an old connection open, the same "old
      // version blocks new version" situation as service workers in
      // lesson 3. Close, so the upgrade can proceed.
      db.onversionchange = () => {
        db.close();
        dbPromise = undefined;
      };
      resolve(db);
    };
    request.onerror = () => reject(request.error);
    // Fires instead of upgradeneeded while an older connection refuses to close.
    request.onblocked = () => console.warn('[db] upgrade blocked by another open tab');
  });
  return dbPromise;
}

// Runs `work(stores)` in a transaction and resolves when the transaction
// COMMITS, not merely when the last request succeeds. Only then is the
// data really written.
//
// The big IndexedDB trap: a transaction commits automatically as soon as
// it has no pending requests at the end of a task. If `work` awaited
// something that isn't an IndexedDB request (a fetch(), a setTimeout),
// the transaction would commit in the meantime and the next request would
// throw TransactionInactiveError. So: fetch first, then open the
// transaction and do only IndexedDB work inside it.
async function transaction(storeNames, mode, work) {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeNames, mode);
    const stores = Object.fromEntries([storeNames].flat().map((name) => [name, tx.objectStore(name)]));
    let result;
    Promise.resolve(work(stores)).then((value) => (result = value), reject);
    tx.oncomplete = () => resolve(result);
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error ?? new Error('transaction aborted'));
  });
}

// Turns one IndexedDB request into a promise.
const done = (request) =>
  new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });

// ---------- notes ----------

export async function getAllNotes() {
  const notes = await transaction('notes', 'readonly', ({ notes }) => done(notes.index('byUpdatedAt').getAll()));
  return notes.reverse(); // the index sorts oldest first; we show newest first
}

export function putNote(note) {
  return transaction('notes', 'readwrite', ({ notes }) => done(notes.put(note)));
}

export function deleteNote(id) {
  return transaction('notes', 'readwrite', ({ notes }) => done(notes.delete(id)));
}

// Replaces the whole local copy with the server's list, in ONE transaction:
// if anything fails, nothing changes. No moment where a reader sees a
// half-cleared store.
export function replaceAllNotes(list) {
  return transaction('notes', 'readwrite', ({ notes }) => {
    notes.clear();
    for (const note of list) notes.put(note);
  });
}

// ---------- meta ----------

export function getMeta(key) {
  return transaction('meta', 'readonly', ({ meta }) => done(meta.get(key)));
}

export function setMeta(key, value) {
  return transaction('meta', 'readwrite', ({ meta }) => done(meta.put(value, key)));
}
