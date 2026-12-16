/* Service Worker: busca na rede primeiro e usa o cache quando estiver offline. */
const CACHE = 'balanca-sinalizadora-v3-28kg-controles';
const ARQUIVOS = [
  './', './index.html', './manifest.json',
  './css/style.css', './css/animations.css', './css/responsive.css',
  './js/vendor/chart.umd.min.js', './js/vendor/mqtt.min.js',
  './js/config.js?v=28kg-fix-1', './js/storage.js?v=28kg-fix-1', './js/alerts.js?v=28kg-fix-1', './js/mqtt.js?v=28kg-fix-1',
  './js/simulation.js?v=28kg-fix-1', './js/charts.js?v=28kg-fix-1', './js/dashboard.js?v=28kg-fix-1', './js/app.js?v=28kg-fix-1',
  './assets/fonts/sora.woff2', './assets/fonts/manrope.woff2',
  './assets/images/ifpa-braganca.png', './assets/images/gas-cylinder.svg',
  './assets/images/icon-192.png', './assets/images/icon-512.png',
  './assets/images/icon-maskable-512.png', './assets/images/apple-touch-icon.png',
  './assets/images/illustrations/arquitetura.svg'
];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(ARQUIVOS)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys()
    .then(chaves => Promise.all(chaves.filter(k => k.startsWith('balanca-sinalizadora-') && k !== CACHE).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});
self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== self.location.origin) return;
  e.respondWith(
    fetch(e.request, { cache: 'no-cache' }).then(resposta => {
      if (resposta.ok) {
        const copia = resposta.clone();
        e.waitUntil(caches.open(CACHE).then(c => c.put(e.request, copia)));
      }
      return resposta;
    }).catch(() => caches.match(e.request, { ignoreSearch: true })
      .then(r => r || (e.request.mode === 'navigate' ? caches.match('./index.html') : Response.error())))
  );
});

