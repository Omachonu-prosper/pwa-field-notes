# Field Notes: learning progressive web apps from the network up

A hands-on course in how progressive web apps (PWAs) work, built one lesson at a time on a small offline-first notes app. No framework, no build step, no dependencies: just the browser APIs, so you can see every mechanism directly.

**📘 The manual:** [`manual/Field-Notes-PWA-Manual.pdf`](manual/Field-Notes-PWA-Manual.pdf) explains every lesson: the concepts, experiments to run in DevTools, real problems hit along the way, and review questions with worked answers.

## Lessons

Each finished lesson is a commit with a tag. Check out a tag to see the code, and the manual, exactly as that lesson leaves them.

| Lesson | Topic | Tag |
|---|---|---|
| 01 | The baseline: an online-only app, and how it fails | `lesson-01` |
| 02 | The web app manifest: installability, icons, display modes | `lesson-02` |
| 03 | The service worker lifecycle: register, install, activate, waiting | `lesson-03` |
| 04 | Precaching the app shell | `lesson-04` |
| 05 | Intercepting requests: caching strategies | `lesson-05` |
| 06 | Local-first data with IndexedDB | _planned_ |
| 07 | Writing while offline: outbox and Background Sync | _planned_ |
| 08 | Shipping updates safely | _planned_ |
| 09 | Push notifications | _planned_ |
| 10 | Extras: share target, shortcuts, badging, quotas | _planned_ |

```sh
git checkout lesson-02   # jump to the end of lesson 2
git checkout main        # back to the latest
```

## Running it

Requires Node 22 or later. Nothing to install.

```sh
npm start        # http://localhost:3030
npm run slow     # same, with 2 seconds of latency on every API call
```

Use desktop Chrome with DevTools open (the **Application** panel especially). Most PWA features need a secure context, meaning HTTPS or `http://localhost`. To try the app on a phone, serve it over HTTPS, for example through a tunnel.

## Project layout

```
server.js            dev server: static files + JSON API at /api/notes
public/              the app (everything the browser loads)
tools/               icon generator
manual/
  chapters/*.html    one file per lesson: edit these to revise the manual
  manual.css         print stylesheet
  build.mjs          builds the PDF (needs Chrome or Chromium)
```

## Rebuilding the manual

```sh
node manual/build.mjs
```

The script drives a local Chrome over the DevTools Protocol, with no npm packages. Set `CHROME=/path/to/chrome` if yours isn't found. Fonts are bundled in `manual/fonts` (SIL Open Font License).

## License

[MIT](LICENSE): the code and the manual. The fonts bundled in `manual/fonts` keep their own license, the SIL Open Font License 1.1.
