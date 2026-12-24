// Permite abrir la app sin internet y mostrar avisos.
// Al publicar cambios se sube este número y el ?v= de index.html, para que ningún celular mezcle archivos viejos y nuevos.
const VERSION = 'flota-26';
const ARCHIVOS = ['./', 'index.html', 'estilos.css', 'viejos.js', 'datos.js', 'app.js', 'recorridos.js', 'mecanica.js', 'cuentas.js', 'perfiles.js', 'fuec-numero.js', 'fuec.js', 'qr.js', 'expedir.js', 'vendor/leaflet/leaflet.js', 'vendor/leaflet/leaflet.css', 'icono.svg', 'manifest.json'];

self.addEventListener('install', e => e.waitUntil(caches.open(VERSION).then(c => c.addAll(ARCHIVOS.map(a => new Request(a, { cache: 'reload' })))).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(caches.keys()
  .then(ks => Promise.all(ks.filter(k => k !== VERSION).map(k => caches.delete(k)))).then(() => self.clients.claim())));

// Primero internet, preguntando siempre si hay versión nueva; si no hay señal, lo guardado.
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith(fetch(e.request, { cache: 'no-cache' }).then(r => {
    const copia = r.clone();
    caches.open(VERSION).then(c => c.put(e.request, copia));
    return r;
  }).catch(() => caches.match(e.request, { ignoreSearch: true })));
});

self.addEventListener('notificationclick', e => {
  e.notification.close();
  e.waitUntil(self.clients.matchAll({ type: 'window' }).then(ws =>
    ws.length ? ws[0].focus().then(w => w.navigate('./#/avisos')) : self.clients.openWindow('./#/avisos')));
});
