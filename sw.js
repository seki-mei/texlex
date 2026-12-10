// Offline cache. fcea206bcab8 is replaced by the build with a hash of the site's files, so every
// new build installs a fresh cache and drops the old one.
const CACHE = 'texlex-fcea206bcab8';
const FILES = ['./', 'index.html', 'address-bar.html', 'search.js', 'mathsym.json', 'glyphs.json', 'manifest.webmanifest', 'icon-192.png', 'icon-512.png', 'favicon.svg', 'favicon-32.png',
  'style.css', 'theme.js', 'fonts/cmu-serif-500-roman.woff2', 'fonts/cmu-serif-500-italic.woff2',
  'fonts/cmu-serif-700-roman.woff2', 'fonts/cmu-typewriter-text-500-roman.woff2'];
self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});
self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== location.origin) return;
  // ?q=... is read by the page; serve the cached page for any query string
  e.respondWith(caches.match(req, { ignoreSearch: req.mode === 'navigate' }).then(hit => hit || fetch(req)));
});
