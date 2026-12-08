// Boardform works offline once it has been opened: the page is fetched fresh whenever the network is
// there and falls back to the last copy when it is not; hashed build files never change, so they are
// served from the cache. Each release registers this worker under its own ?v= and drops older caches.
const CACHE = 'boardform-' + (new URL(self.location.href).searchParams.get('v') || 'dev')

self.addEventListener('install', () => self.skipWaiting())
self.addEventListener('activate', event => {
  event.waitUntil(
    caches
      .keys()
      .then(keys => Promise.all(keys.filter(key => key.startsWith('boardform-') && key !== CACHE).map(key => caches.delete(key))))
      .then(() => self.clients.claim())
  )
})

// The page lists what it loaded before this worker took over, so those files are kept too.
self.addEventListener('message', event => {
  const urls = Array.isArray(event.data?.cache) ? event.data.cache.filter(url => typeof url === 'string' && url.startsWith(self.location.origin)) : []
  event.waitUntil(caches.open(CACHE).then(cache => Promise.all(urls.map(url => cache.add(url).catch(() => undefined)))))
})

const root = new URL('./', self.location.href)
// Servers may vary responses by Origin; a saved copy of the same file is still the right one offline.
const saved = request => caches.match(request, { ignoreVary: true })
const keep = (request, response) => {
  if (response.ok && response.type === 'basic') {
    const copy = response.clone()
    caches.open(CACHE).then(cache => cache.put(request, copy))
  }
  return response
}

self.addEventListener('fetch', event => {
  const { request } = event
  const url = new URL(request.url)
  if (request.method !== 'GET' || url.origin !== self.location.origin) return
  if (request.mode === 'navigate') {
    // The app has one page; offline, any address in it opens the saved copy.
    event.respondWith(
      fetch(request)
        .then(response => (url.pathname === root.pathname || url.pathname === root.pathname + 'index.html' ? keep(root.href, response) : response))
        .catch(() => saved(root.href).then(cached => cached || Response.error()))
    )
    return
  }
  if (url.pathname.includes('/assets/')) {
    event.respondWith(saved(request).then(cached => cached || fetch(request).then(response => keep(request, response))))
    return
  }
  event.respondWith(
    fetch(request)
      .then(response => keep(request, response))
      .catch(() => saved(request).then(cached => cached || Response.error()))
  )
})
