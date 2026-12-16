// Service worker for the offline build (`codezoo build-web` fills in the file list).
// Every file of the site is kept on install, except the natural voices and their engine
// (about 160 MB): those, and Pyodide, are kept the first time a device needs them. The voice
// models are kept by the voice worker itself (tts-worker.js, its own cache, VOICES), so
// they are stored once, and that cache stays when the site is updated.
const CACHE = "__CACHE__";
const FILES = __FILES__;
const VOICES = "codezoo-voices"; // tts-worker.js's cache, "codezoo-voices-v1"

self.addEventListener("install", (event) => {
  // from the server, not from the browser's own cache, which may still hold the old edition
  const fresh = FILES.map((file) => new Request(file, { cache: "reload" }));
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(fresh)));
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys().then((keys) => Promise.all(keys.filter((key) => key !== CACHE && !key.startsWith(VOICES)).map((key) => caches.delete(key)))),
  );
  self.clients.claim();
});

self.addEventListener("fetch", (event) => {
  if (event.request.method !== "GET") return;
  event.respondWith(
    caches.match(event.request, { ignoreSearch: true }).then(
      (hit) =>
        hit ||
        fetch(event.request).then((response) => {
          const { pathname } = new URL(event.request.url);
          // big models keep themselves: the natural voices, and those of plugins
          if (response.ok && !pathname.includes("/voice-models/") && !/\/plugins\/.*\.(onnx|data)$/.test(pathname)) {
            const copy = response.clone();
            caches.open(CACHE).then((cache) => cache.put(event.request, copy));
          }
          return response;
        }),
    ),
  );
});
