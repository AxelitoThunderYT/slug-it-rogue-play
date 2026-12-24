// Service worker de Slug It Rogue (v2)
// - El juego se abre al instante desde la copia guardada y funciona sin conexión.
// - En segundo plano comprueba si hay una versión nueva de index.html; si la hay, la guarda
//   y avisa al juego para que ofrezca recargar. Al subir una versión nueva no hace falta tocar este archivo.
// - Imágenes del repositorio: se muestran desde la copia guardada y se actualizan en segundo plano.
// - Música y sonidos: se guardan la primera vez que suenan (son pesados y casi nunca cambian).
const V = 'sir-v2';
const CORE = ['./index.html', './manifest.json', './icons/icon-192.png', './icons/icon-512.png', './icons/maskable-512.png'];
const CACHE_HOSTS = /(^|\.)raw\.githubusercontent\.com$|(^|\.)github\.com$|^fonts\.(googleapis|gstatic)\.com$/;
const MEDIA = /\.(mp3|ogg|wav|m4a)$/i;

self.addEventListener('install', e => {
  // Cada archivo por separado: si falta alguno (p. ej. los iconos) no se cae la instalación entera.
  e.waitUntil(caches.open(V).then(c => Promise.all(CORE.map(u =>
    fetch(u, { cache: 'no-cache' }).then(r => r.ok ? c.put(u, r) : null).catch(() => null)
  ))).then(() => self.skipWaiting()));
});

self.addEventListener('activate', e => {
  e.waitUntil(
    caches.keys()
      .then(ks => Promise.all(ks.filter(k => k.startsWith('sir-') && k !== V).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

// Huella de una respuesta para saber si cambió (ETag o Last-Modified; si no hay, el tamaño).
const tag = r => r && (r.headers.get('etag') || r.headers.get('last-modified') || r.headers.get('content-length') || '');

async function avisar() {
  const cs = await self.clients.matchAll({ type: 'window' });
  cs.forEach(c => c.postMessage({ t: 'sir-upd' }));
}

// Página del juego: primero la copia guardada (carga inmediata) y a la vez se busca una versión nueva.
async function pagina(e) {
  const c = await caches.open(V);
  const vieja = await c.match('./index.html');
  const red = fetch('./index.html', { cache: 'no-cache' }).then(async res => {
    if (res && res.ok) {
      const cambio = vieja && tag(res) !== tag(vieja);
      await c.put('./index.html', res.clone());
      if (cambio) avisar();
    }
    return res;
  }).catch(() => null);
  if (vieja) { e.waitUntil(red); return vieja; }
  return (await red) || new Response('Sin conexión', { status: 503, headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
}

self.addEventListener('fetch', e => {
  const r = e.request;
  if (r.method !== 'GET') return;
  const u = new URL(r.url);
  const same = u.origin === self.location.origin;

  if (r.mode === 'navigate' || (same && /\/(index\.html)?$/.test(u.pathname))) {
    e.respondWith(pagina(e));
    return;
  }

  if (!same && !CACHE_HOSTS.test(u.hostname)) return; // p. ej. el servidor del multijugador
  if (u.searchParams.has('r')) return;                // reintentos del juego con ?r=…: siempre a la red

  // Música y sonidos: primero la copia guardada; si no existe, se descarga completo y se guarda.
  if (MEDIA.test(u.pathname)) {
    e.respondWith(caches.match(u.href, { ignoreVary: true }).then(hit => {
      if (hit) return hit;
      // El audio se pide por partes (Range); se descarga el archivo completo para poder guardarlo.
      return fetch(new Request(u.href, { mode: same ? 'same-origin' : 'no-cors' })).then(res => {
        if (res && (res.ok || res.type === 'opaque')) { const cp = res.clone(); caches.open(V).then(c => c.put(u.href, cp)).catch(() => {}); }
        return res;
      });
    }).catch(() => new Response('', { status: 504, statusText: 'Sin conexión' })));
    return;
  }

  // Imágenes, fuentes y demás: la copia guardada al instante y se actualiza en segundo plano,
  // así los cambios que subas al repositorio llegan en la siguiente visita.
  e.respondWith(caches.open(V).then(async c => {
    const hit = await c.match(r, { ignoreVary: true });
    const red = fetch(r).then(res => {
      if (res && (res.ok || res.type === 'opaque')) c.put(r, res.clone()).catch(() => {});
      return res;
    }).catch(() => null);
    if (hit) { e.waitUntil(red); return hit; }
    return (await red) || new Response('', { status: 504, statusText: 'Sin conexión' });
  }));
});
