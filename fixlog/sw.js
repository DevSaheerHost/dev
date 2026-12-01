/* Offline support: network-first for app files, cache as fallback. */
const CACHE = 'fixlog-v3';
const ASSETS = [
  './',
  './index.html',
  './styles.css',
  './icon.svg',
  './manifest.webmanifest',
  './js/app.js',
  './js/db.js',
  './js/firebase-config.js',
  './js/local-db.js',
  './js/migrate.js',
  './js/model.js',
  './vendor/firebase.js',
  './js/images.js',
  './js/nav.js',
  './js/photos.js',
  './js/store.js',
  './js/ui.js',
  './js/views/common.js',
  './js/views/job.js',
  './js/views/jobForm.js',
  './js/views/list.js',
  './js/views/resolveSheet.js',
  './js/views/settings.js',
  './js/views/signIn.js',
  './js/views/stepSheet.js',
  './table-view/',
  './table-view/index.html',
  './table-view/styles.css',
  './table-view/js/csv.js',
  './table-view/js/grid.js',
  './table-view/js/sheets.js',
  './table-view/js/table.js',
];

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(ASSETS)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(caches.keys()
    .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  const url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== self.location.origin) return;
  if (!url.pathname.startsWith(new URL('./', self.location).pathname)) return;

  event.respondWith(fetch(request)
    .then((response) => {
      if (response.ok && response.type === 'basic') {
        const copy = response.clone();
        caches.open(CACHE).then((cache) => cache.put(request, copy));
      }
      return response;
    })
    .catch(() => caches.match(request, { ignoreSearch: true })
      .then((hit) => hit || caches.match('./index.html'))));
});
