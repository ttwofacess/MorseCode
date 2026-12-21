const RELEASE = '1.1.1+2026-12-21'
const CACHE_PREFIX = 'morse-code-'
const CACHE_NAME = `${CACHE_PREFIX}${RELEASE}`
const SCOPE = self.registration.scope

const APP_SHELL = [
  './index.html',
  './manifest.webmanifest',
  './icons/icon.svg',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/icon-192-maskable.png',
  './icons/icon-512-maskable.png',
  './icons/apple-touch-icon.png',
  './src/main.js',
  './src/pwa.js',
  './src/pwa-install.js',
  './src/pwa-updates.js',
  './src/ui.js',
  './src/theme.js',
  './src/morse-dictionary.js',
  './src/morse-translator.js',
  './src/timeline.js',
  './src/audio.js',
  './src/vibration.js',
  './src/telegraph.js',
  './styles/main.css',
  './styles/base/tokens.css',
  './styles/base/reset.css',
  './styles/layout/app-shell.css',
  './styles/layout/responsive.css',
  './styles/components/card.css',
  './styles/components/encoder.css',
  './styles/components/button.css',
  './styles/components/chips.css',
  './styles/components/player.css',
  './styles/components/telegraph.css',
  './styles/components/hint.css',
  './styles/components/alphabet.css',
  './styles/components/pwa.css',
  './styles/components/theme-toggle.css'
]

let staleCaches = []
let pendingClients = new Set()

// Cloudflare Pages redirige /index.html a /; la raíz se cachea sin redirección para poder navegar sin conexión.
const cachePath = path => path === './index.html' ? './' : path
const assetUrl = path => new URL(cachePath(path), SCOPE).href

const deleteStaleCaches = async () => {
  if (staleCaches.length === 0) return
  await Promise.all(staleCaches.map(key => caches.delete(key)))
  staleCaches = []
}

const reconcileClients = async () => {
  if (pendingClients.size === 0) {
    await deleteStaleCaches()
    return
  }
  const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true })
  const existing = new Set(windows.map(client => client.id))
  for (const id of [...pendingClients]) {
    if (!existing.has(id)) pendingClients.delete(id)
  }
  if (pendingClients.size === 0) await deleteStaleCaches()
}

self.addEventListener('message', event => {
  const data = event.data
  if (!data || typeof data !== 'object') return

  if (data.type === 'GET_VERSION') {
    const reply = { type: 'VERSION', version: RELEASE }
    const [port] = event.ports
    if (port) port.postMessage(reply)
    else if (event.source) event.source.postMessage(reply)
    return
  }

  if (data.type === 'SKIP_WAITING') {
    self.skipWaiting()
    return
  }

  if (data.type === 'CLIENT_READY') {
    if (pendingClients.size === 0) return
    if (!data.version || data.version !== RELEASE) {
      event.waitUntil(reconcileClients())
      return
    }
    if (event.source?.id) pendingClients.delete(event.source.id)
    event.waitUntil(reconcileClients())
  }
})

self.addEventListener('install', event => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE_NAME)
    const requests = APP_SHELL.map(path =>
      new Request(assetUrl(path), { cache: 'reload' })
    )
    await cache.addAll(requests)
  })())
})

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const keys = await caches.keys()
    staleCaches = keys.filter(key => key.startsWith(CACHE_PREFIX) && key !== CACHE_NAME)
    if (staleCaches.length > 0) {
      const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true })
      pendingClients = new Set(windows.map(client => client.id))
      for (const client of windows) {
        client.postMessage({ type: 'UPDATE_ACTIVATED', version: RELEASE })
      }
    }
    await self.clients.claim()
    if (staleCaches.length > 0 && pendingClients.size === 0) {
      await deleteStaleCaches()
    }
  })())
})

const isAppRequest = url => {
  const scope = new URL(SCOPE)
  return url.origin === scope.origin && url.pathname.startsWith(scope.pathname)
}

self.addEventListener('fetch', event => {
  const { request } = event
  if (request.method !== 'GET') return

  const url = new URL(request.url)
  if (!isAppRequest(url)) return

  if (request.mode === 'navigate') {
    event.respondWith((async () => {
      const cache = await caches.open(CACHE_NAME)
      const page = await cache.match(assetUrl('./index.html'))
      if (page) return page
      return fetch(request)
    })())
    return
  }

  event.respondWith((async () => {
    const cache = await caches.open(CACHE_NAME)
    const cached = await cache.match(request)
    if (cached) return cached
    return fetch(request)
  })())
})
