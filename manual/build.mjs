// Builds the manual PDF from manual/chapters/*.html.
//
//   node manual/build.mjs
//
// No npm dependencies: it drives a local Chrome/Chromium over the DevTools
// Protocol (Node 22+ has a built-in WebSocket). Set CHROME=/path/to/chrome
// if yours isn't found automatically.

import fs from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';

const DIR = path.dirname(fileURLToPath(import.meta.url));
const OUT_HTML = path.join(DIR, 'dist', 'manual.html');
const OUT_PDF = path.join(DIR, 'Field-Notes-PWA-Manual.pdf');

// The whole course. A lesson whose chapter file exists is "written";
// the rest show up in the course map as planned.
const LESSONS = [
  ['01', 'The baseline', 'An online-only app, and how it fails'],
  ['02', 'The web app manifest', 'Installability, icons, display modes'],
  ['03', 'The service worker lifecycle', 'Registration, scope, install, activate, waiting'],
  ['04', 'Precaching the app shell', 'Cache Storage, versioned caches, cleanup'],
  ['05', 'Intercepting requests', 'Caching strategies and offline fallbacks'],
  ['06', 'Local-first data', 'IndexedDB as the source of truth'],
  ['07', 'Writing while offline', 'An outbox and Background Sync'],
  ['08', 'Shipping updates', 'skipWaiting, clients.claim, update prompts'],
  ['09', 'Push notifications', 'Push API, VAPID, permissions'],
  ['10', 'Extras', 'Share Target, shortcuts, badging, storage quotas'],
];

async function buildHtml() {
  const files = (await fs.readdir(path.join(DIR, 'chapters'))).filter((f) => f.endsWith('.html')).sort();
  const chapters = await Promise.all(files.map((f) => fs.readFile(path.join(DIR, 'chapters', f), 'utf8')));
  const written = new Set(files.map((f) => f.slice(0, 2)));
  const done = LESSONS.filter(([n]) => written.has(n));

  const map = LESSONS.map(
    ([n, title, sub]) => `
      <li class="${written.has(n) ? 'written' : 'planned'}">
        <span class="map-n">${n}</span>
        <span class="map-title">${title}</span>
        <span class="map-sub">${sub}</span>
        <span class="map-state">${written.has(n) ? `tag lesson-${n}` : 'planned'}</span>
      </li>`,
  ).join('');

  // Answers live next to their questions in the chapter sources (easy to
  // edit), but are moved to an appendix at the back of the PDF so readers
  // can't glance at them while answering.
  const ANSWERS = /\s*<div class="answers">([\s\S]*?)<\/div>/;
  const answerSets = [];
  const bodies = chapters.map((html) => {
    const found = html.match(ANSWERS);
    if (!found) return html;
    const n = html.match(/data-lesson="([^"]+)"/)?.[1];
    const title = html.match(/<h1[^>]*>([\s\S]*?)<\/h1>/)?.[1].trim();
    answerSets.push(`
      <section class="answer-set" id="answers-${n}">
        <h2><span>${n}</span>${title}</h2>
        ${found[1].replace(/<h3>Answers<\/h3>/, '')}
      </section>`);
    return html
      .replace(ANSWERS, '')
      .replace(
        /(<div class="check">[\s\S]*?<\/ol>)/,
        `$1\n    <p class="see-answers">Answers are in the appendix at the back of the manual.</p>`,
      );
  });
  if (answerSets.length) {
    bodies.push(`
      <section class="chapter appendix" id="answers" data-lesson="A">
        <header class="chapter-head">
          <p class="chapter-n">A</p>
          <h1>Answers</h1>
          <p class="lede">Worked answers to every Check yourself section. Try the questions first: the answers mean more once you've committed to your own.</p>
        </header>
        ${answerSets.join('')}
      </section>`);
  }

  const toc = bodies
    .map((html) => {
      const id = html.match(/<section[^>]*id="([^"]+)"/)?.[1];
      const title = html.match(/<h1[^>]*>([\s\S]*?)<\/h1>/)?.[1].replace(/<[^>]+>/g, '').trim();
      const n = html.match(/data-lesson="([^"]+)"/)?.[1];
      return id && title ? `<li><a href="#${id}"><span>${n}</span>${title}</a></li>` : '';
    })
    .join('');

  const last = done.at(-1);
  const edition = last ? `Lessons 01–${last[0]}` : 'Introduction';
  const date = new Date().toLocaleDateString('en-GB', { month: 'long', year: 'numeric' });

  const template = await fs.readFile(path.join(DIR, 'template.html'), 'utf8');
  const html = template
    .replace(
      '{{STYLE}}',
      (await fs.readFile(path.join(DIR, 'fonts', 'fonts.css'), 'utf8')) +
        (await fs.readFile(path.join(DIR, 'manual.css'), 'utf8')),
    )
    .replace('{{EDITION}}', `${edition} · ${date}`)
    .replace('{{TOC}}', toc)
    .replace('{{MAP}}', map)
    .replace('{{CHAPTERS}}', bodies.join('\n'));

  await fs.mkdir(path.dirname(OUT_HTML), { recursive: true });
  await fs.writeFile(OUT_HTML, html);
}

function findChrome() {
  const candidates = [
    process.env.CHROME,
    '/usr/bin/google-chrome',
    '/usr/bin/google-chrome-stable',
    '/usr/bin/chromium',
    '/usr/bin/chromium-browser',
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  ];
  const found = candidates.find((c) => c && existsSync(c));
  if (!found) throw new Error('Chrome not found. Set CHROME=/path/to/chrome');
  return found;
}

async function printPdf() {
  const port = 9300 + Math.floor(Math.random() * 600);
  const profile = await fs.mkdtemp(path.join(DIR, 'dist', 'profile-'));
  const chrome = spawn(findChrome(), [
    '--headless=new',
    '--disable-gpu',
    '--no-first-run',
    `--remote-debugging-port=${port}`,
    `--user-data-dir=${profile}`,
    'about:blank',
  ]);

  try {
    let targets;
    for (let i = 0; i < 50 && !targets; i++) {
      await new Promise((r) => setTimeout(r, 100));
      targets = await fetch(`http://127.0.0.1:${port}/json/list`).then((r) => r.json()).catch(() => null);
    }
    const page = targets?.find((t) => t.type === 'page');
    if (!page) throw new Error('Could not connect to Chrome');

    const ws = new WebSocket(page.webSocketDebuggerUrl);
    await new Promise((r, j) => { ws.onopen = r; ws.onerror = j; });
    let id = 0;
    const pending = new Map();
    const listeners = [];
    ws.onmessage = ({ data }) => {
      const msg = JSON.parse(data);
      if (msg.id && pending.has(msg.id)) {
        const { resolve, reject } = pending.get(msg.id);
        pending.delete(msg.id);
        msg.error ? reject(new Error(msg.error.message)) : resolve(msg.result);
      } else listeners.forEach((fn) => fn(msg));
    };
    const send = (method, params = {}) =>
      new Promise((resolve, reject) => {
        pending.set(++id, { resolve, reject });
        ws.send(JSON.stringify({ id, method, params }));
      });

    await send('Page.enable');
    const loaded = new Promise((r) => listeners.push((m) => m.method === 'Page.loadEventFired' && r()));
    await send('Page.navigate', { url: pathToFileURL(OUT_HTML).href });
    await loaded;
    await send('Runtime.evaluate', { expression: 'document.fonts.ready.then(() => true)', awaitPromise: true });

    const { data } = await send('Page.printToPDF', {
      printBackground: true,
      preferCSSPageSize: true,
      generateDocumentOutline: true,
      generateTaggedPDF: true,
    });
    await fs.writeFile(OUT_PDF, Buffer.from(data, 'base64'));
    ws.close();
  } finally {
    chrome.kill();
    await new Promise((r) => setTimeout(r, 300));
    await fs.rm(profile, { recursive: true, force: true });
  }
}

await buildHtml();
await printPdf();
console.log('wrote', path.relative(process.cwd(), OUT_PDF));
