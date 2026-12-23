const CACHE = 'wow-wellington-v23';   // Edition-specific shell
const SHELL = [
  '/', '/css/style.css', '/css/guide.css', '/js/edition.js', '/js/event-dates.js', '/js/event-catalogue.js', '/js/events-data.js', '/js/planner.js', '/js/script.js',
  '/icons/icon-192.png', '/icons/icon-512.png', '/icons/apple-touch-icon.png'
];

self.addEventListener('install', e => {
  self.skipWaiting();
  // Use cache:'no-cache' so install always fetches the current files, not HTTP-cached stale copies
  e.waitUntil(
    caches.open(CACHE).then(c =>
      Promise.all(SHELL.map(url =>
        fetch(url, { cache: 'no-cache' })
          .then(res => res.ok ? c.put(url, res) : undefined)
          .catch(() => {})
      ))
    )
  );
});

self.addEventListener('activate', e => {
  const prefix = CACHE.slice(0, CACHE.lastIndexOf('-v') + 2);
  const outdated = k => k !== CACHE && (k.startsWith(prefix) ||
    (prefix === 'wow-wellington-v' && /^wow-v[0-9]+$/.test(k)));
  e.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(outdated).map(k => caches.delete(k)))));
  self.clients.claim();
});

// Network-first: bypass HTTP cache so pushes are reflected immediately; fall back to SW cache offline
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET') return;
  // Same-origin only. Cross-origin requests (Wikimedia images, analytics, Firebase,
  // the weather API) go straight to the network: <img> loads are no-cors, so their
  // responses are opaque and unreadable, and heavily padded against storage quota.
  if (new URL(e.request.url).origin !== self.location.origin) return;
  e.respondWith(
    fetch(e.request, { cache: 'no-cache' })
      .then(res => {
        // Only cache successes, or offline would replay a 404/500 as if it were the page
        if (res.ok) {
          const clone = res.clone();
          caches.open(CACHE).then(c => c.put(e.request, clone));
        }
        return res;
      })
      .catch(() => caches.open(CACHE).then(c => c.match(e.request)))
  );
});
