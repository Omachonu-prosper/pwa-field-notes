// Field Notes — tiny dev server. No dependencies.
//
// It does two jobs:
//   1. Serves the static files in ./public (the "app shell").
//   2. Exposes a JSON API at /api/notes, backed by data/notes.json.
//
// Keeping both on ONE origin (http://localhost:3000) matters for PWAs:
// a service worker can only control pages on its own origin, and it sees
// every request those pages make, including /api calls.

import http from 'node:http';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const PUBLIC_DIR = path.join(ROOT, 'public');
const DATA_FILE = path.join(ROOT, 'data', 'notes.json');
const PORT = Number(process.env.PORT) || 3030;

// Artificial delay for API responses (ms). Lets us feel what a slow
// network does to the UX, e.g.  LATENCY=2000 node server.js
const LATENCY = Number(process.env.LATENCY) || 0;

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
};

const TIPS = [
  'fetch() only rejects when no HTTP response arrives. A 500 still resolves.',
  'navigator.onLine === true does not mean your server is reachable.',
  'A page is controlled by the service worker it loaded with.',
  'Any byte change to sw.js makes a new service worker version.',
  'cache.addAll() is all or nothing.',
  'Nothing in Cache Storage expires on its own.',
  'A new service worker waits until no tab uses the old one.',
  'Global variables in a service worker do not survive a restart.',
];

// ---------- storage ----------

async function readNotes() {
  try {
    return JSON.parse(await fs.readFile(DATA_FILE, 'utf8'));
  } catch {
    return []; // first run: no file yet
  }
}

async function writeNotes(notes) {
  await fs.mkdir(path.dirname(DATA_FILE), { recursive: true });
  await fs.writeFile(DATA_FILE, JSON.stringify(notes, null, 2));
}

// ---------- helpers ----------

function sendJSON(res, status, body) {
  res.writeHead(status, {
    'Content-Type': MIME['.json'],
    // The API must never be cached by the browser's HTTP cache. Later,
    // caching decisions for API data will be made explicitly by US
    // (service worker + IndexedDB), not implicitly by HTTP headers.
    'Cache-Control': 'no-store',
  });
  res.end(JSON.stringify(body));
}

async function readBody(req) {
  const chunks = [];
  for await (const chunk of req) chunks.push(chunk);
  return JSON.parse(Buffer.concat(chunks).toString() || '{}');
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// ---------- API ----------

async function handleApi(req, res, url) {
  if (LATENCY) await sleep(LATENCY);

  // GET /api/notes -> all notes, newest first
  if (req.method === 'GET' && url.pathname === '/api/notes') {
    const notes = await readNotes();
    notes.sort((a, b) => b.updatedAt - a.updatedAt);
    return sendJSON(res, 200, notes);
  }

  // GET /api/tip -> a random PWA tip. Data where "slightly old" is fine:
  // the lesson 5 service worker serves it stale-while-revalidate.
  if (req.method === 'GET' && url.pathname === '/api/tip') {
    const tip = TIPS[Math.floor(Math.random() * TIPS.length)];
    return sendJSON(res, 200, { tip, servedAt: Date.now() });
  }

  // PUT /api/notes/:id -> create or replace a note.
  //
  // Note the design choice: the CLIENT generates the id (crypto.randomUUID)
  // and we use PUT, not POST. PUT with a client id is *idempotent*: sending
  // the same request twice gives the same result. That will be essential in
  // lesson 7, when an offline "outbox" may replay a request that actually
  // reached the server the first time.
  const match = url.pathname.match(/^\/api\/notes\/([\w-]+)$/);
  if (match && req.method === 'PUT') {
    const id = match[1];
    const { text } = await readBody(req);
    if (typeof text !== 'string' || !text.trim()) {
      return sendJSON(res, 400, { error: 'text is required' });
    }
    const notes = await readNotes();
    const existing = notes.find((n) => n.id === id);
    const now = Date.now();
    const note = { id, text: text.trim(), createdAt: existing?.createdAt ?? now, updatedAt: now };
    await writeNotes([note, ...notes.filter((n) => n.id !== id)]);
    return sendJSON(res, existing ? 200 : 201, note);
  }

  // DELETE /api/notes/:id -> also idempotent (deleting twice is fine)
  if (match && req.method === 'DELETE') {
    const notes = await readNotes();
    await writeNotes(notes.filter((n) => n.id !== match[1]));
    res.writeHead(204);
    return res.end();
  }

  sendJSON(res, 404, { error: 'not found' });
}

// ---------- static files ----------

async function handleStatic(req, res, url) {
  let filePath = path.join(PUBLIC_DIR, decodeURIComponent(url.pathname));
  if (!filePath.startsWith(PUBLIC_DIR)) {
    res.writeHead(403);
    return res.end();
  }
  if (url.pathname.endsWith('/')) filePath = path.join(filePath, 'index.html');

  try {
    const data = await fs.readFile(filePath);
    res.writeHead(200, {
      'Content-Type': MIME[path.extname(filePath)] || 'application/octet-stream',
      // "no-cache" does NOT mean "don't cache". It means "you may store it,
      // but revalidate with the server before every use". This keeps the
      // browser's HTTP cache out of our way while we learn; the service
      // worker cache we build later is a separate, independent layer.
      'Cache-Control': 'no-cache',
    });
    res.end(data);
  } catch {
    res.writeHead(404, { 'Content-Type': 'text/plain' });
    res.end('Not found');
  }
}

// ---------- server ----------

http
  .createServer(async (req, res) => {
    const url = new URL(req.url, `http://${req.headers.host}`);
    console.log(req.method, url.pathname);
    try {
      if (url.pathname.startsWith('/api/')) await handleApi(req, res, url);
      else await handleStatic(req, res, url);
    } catch (err) {
      console.error(err);
      sendJSON(res, 500, { error: 'server error' });
    }
  })
  .listen(PORT, () => {
    console.log(`Field Notes running at http://localhost:${PORT}`);
    console.log(`API latency: ${LATENCY}ms`);
  });
