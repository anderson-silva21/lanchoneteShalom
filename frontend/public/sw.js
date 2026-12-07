const CACHE_NAME = 'lanchonete-estoque-v3'
const APP_SHELL = [
  '/',
  '/manifest.webmanifest',
  '/shalom.png',
  '/icon-192.png',
  '/icon-512.png',
  '/icon-maskable-192.png',
  '/icon-maskable-512.png',
]

function isApiRequest(request) {
  try {
    const url = new URL(request.url)
    if (url.pathname.startsWith('/api/') || url.pathname === '/api') return true
    if (url.port === '4000') return true
    return false
  } catch {
    return false
  }
}

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE_NAME).then((cache) => cache.addAll(APP_SHELL)))
  self.skipWaiting()
})

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) => Promise.all(keys.filter((key) => key !== CACHE_NAME).map((key) => caches.delete(key))))
  )
  self.clients.claim()
})

self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET') return

  // Nunca devolver o shell HTML para a API — isso gerava "Unexpected token '<'" no JSON.parse.
  if (isApiRequest(event.request)) {
    event.respondWith(
      fetch(event.request).catch(
        () => new Response(JSON.stringify({ message: 'API indisponível no momento.' }), {
          status: 503,
          headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }
        })
      )
    )
    return
  }

  event.respondWith(
    fetch(event.request).catch(() => caches.match(event.request).then((cached) => cached || caches.match('/')))
  )
})
