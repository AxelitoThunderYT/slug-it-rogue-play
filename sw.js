// Service worker de Slug It Rogue: permite abrir el juego sin conexión y guarda la música e imágenes ya usadas.
// Al subir una versión nueva del juego no hace falta tocar este archivo: index.html siempre se pide primero a la red.
const V = 'sir-v1';
const CORE = ['./index.html', './manifest.json', './icons/icon-192.png', './icons/icon-512.png', './icons/maskable-512.png'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(V).then(c => c.addAll(CORE)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', e => {
  e.waitUntil(
    caches.keys()
      .then(ks => Promise.all(ks.filter(k => k.startsWith('sir-') && k !== V).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

const CACHE_HOSTS = /(^|\.)raw\.githubusercontent\.com$|(^|\.)github\.com$|^fonts\.(googleapis|gstatic)\.com$/;

self.addEventListener('fetch', e => {
  const r = e.request;
  if (r.method !== 'GET') return;
  const u = new URL(r.url);
  const same = u.origin === self.location.origin;

  // Página del juego: primero la red (para recibir actualizaciones), si no hay conexión la copia guardada.
  if (r.mode === 'navigate' || (same && /\/(index\.html)?$/.test(u.pathname))) {
    e.respondWith(
      fetch(u.href, { cache: 'no-cache' })
        .then(res => {
          if (res.ok) { const cp = res.clone(); caches.open(V).then(c => c.put('./index.html', cp)); }
          return res;
        })
        .catch(() => caches.match('./index.html'))
    );
    return;
  }

  // El resto (música, sonidos, imágenes, fuentes): primero la copia guardada; si no existe, se descarga y se guarda.
  if (!same && !CACHE_HOSTS.test(u.hostname)) return; // p. ej. el servidor del multijugador
  const media = /\.(mp3|ogg|wav|m4a)$/i.test(u.pathname);
  e.respondWith(
    caches.match(u.href, { ignoreVary: true }).then(hit => {
      if (hit) return hit;
      // El audio se pide por partes (Range); se descarga el archivo completo para poder guardarlo.
      const req = media ? new Request(u.href, { mode: same ? 'same-origin' : 'no-cors' }) : r;
      return fetch(req).then(res => {
        if (res && (res.ok || res.type === 'opaque')) {
          const cp = res.clone();
          caches.open(V).then(c => c.put(u.href, cp)).catch(() => {});
        }
        return res;
      });
    }).catch(() => new Response('', { status: 504, statusText: 'Sin conexión' }))
  );
});
