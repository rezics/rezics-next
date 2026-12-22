// The bundle supplies assets and version. Only match exact local shell URLs.
const prefix = 'rezics-vault-' + self.registration.scope + '-';
const name = prefix + version;
const shell = new URL('index.html', self.registration.scope).href;
const urls = new Set(assets.map((path) => new URL(path, self.registration.scope).href));

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(name).then((cache) => cache.addAll([...urls])));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(keys.filter((key) => key.startsWith(prefix) && key !== name).map((key) => caches.delete(key))),
      ),
  );
});

self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET') return;
  const url = event.request.url === self.registration.scope ? shell : event.request.url;
  if (!urls.has(url)) return;
  // The hosted shell must see online admission decisions. An HTTP denial is not an offline result.
  if (url === shell && self.location.search === '?hosted') {
    event.respondWith(
      fetch(event.request).catch(async () => (await (await caches.open(name)).match(shell)) ?? Response.error()),
    );
    return;
  }
  event.respondWith(caches.open(name).then(async (cache) => (await cache.match(url)) ?? fetch(event.request)));
});
