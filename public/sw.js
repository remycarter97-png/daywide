// Keeps the app itself available offline. Calendar data is stored separately
// by the app, and nothing under /api/ is ever cached here.
const VERSION = 'daywide-2';
const SHELL = ['/', '/app.css', '/manifest.webmanifest', '/fonts/instrument.woff2', '/fonts/bricolage.woff2',
  '/icons/icon.svg', '/icons/icon-192.png', '/icons/apple-touch.png',
  ...['app', 'dates', 'store', 'views', 'editor', 'weather', 'themes', 'demo', 'icons'].map((f) => `/js/${f}.js`)];

self.addEventListener('install', (e) => e.waitUntil(
  caches.open(VERSION).then((c) => c.addAll(SHELL.map((u) => new Request(u, { cache: 'reload' })))).then(() => self.skipWaiting())));

self.addEventListener('activate', (e) => e.waitUntil(
  caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== VERSION).map((k) => caches.delete(k)))).then(() => self.clients.claim())));

self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin || url.pathname.startsWith('/api/')) return;
  const key = e.request.mode === 'navigate' ? '/' : e.request;
  e.respondWith(caches.open(VERSION).then(async (c) => (await c.match(key, { ignoreSearch: true })) || fetch(e.request)));
});
