// Service Worker 3MF Editor HP: aplikasi tetap terbuka tanpa internet setelah sekali dibuka online.
// - index.html: ambil dari internet dulu (versi terbaru), kalau gagal/lambat pakai salinan terakhir.
// - lib/: pakai salinan tersimpan (nama folder berisi nomor versi, jadi tidak pernah basi).
// - version.json, file dari aplikasi Android (__3mf), dan alamat luar (Google, GitHub, MakerWorld) tidak disentuh.
const CACHE = '3mf-editor-v1';
const CORE = [
  './',
  'lib/jszip@3.10.1/jszip.min.js',
  'lib/opentype.js@1.3.4/opentype.min.js',
  'lib/three@0.160.0/three.module.min.js',
  'lib/three@0.160.0/addons/controls/OrbitControls.js',
  'lib/three@0.160.0/addons/loaders/SVGLoader.js',
  'lib/three@0.160.0/addons/utils/BufferGeometryUtils.js',
  'lib/three-mesh-bvh@0.7.6/index.module.js',
  'lib/manifold-3d@3.5.5/manifold.js',
  'lib/fonts/inter-latin-wght-normal.woff2',
  'lib/fonts/inter-latin-ext-wght-normal.woff2'
];
const PAGE = new URL('./', self.registration.scope).href;

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(CORE.map(u => new Request(u, { cache: 'reload' })))).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith('3mf-editor-') && k !== CACHE).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});

async function pageFirst(req) {
  const c = await caches.open(CACHE);
  const net = fetch(req.url, { cache: 'no-store', credentials: 'same-origin' }).then(r => { if (r && r.ok) c.put(PAGE, r.clone()); return r; });
  net.catch(() => {});
  const slow = new Promise(res => setTimeout(res, 4000));
  try {
    const r = await Promise.race([net, slow.then(() => null)]);
    if (r) return r;
    const old = await c.match(PAGE); if (old) return old;   // jaringan lambat: pakai salinan, salinan baru tetap disimpan
    return await net;
  } catch (err) {
    const old = await c.match(PAGE); if (old) return old;
    throw err;
  }
}
async function libFirst(req) {
  const c = await caches.open(CACHE);
  const hit = await c.match(req, { ignoreSearch: true }); if (hit) return hit;
  const r = await fetch(req); if (r && r.ok) c.put(req, r.clone()); return r;
}

self.addEventListener('fetch', e => {
  const req = e.request; if (req.method !== 'GET') return;
  const u = new URL(req.url);
  if (u.origin !== location.origin || !req.url.startsWith(self.registration.scope)) return;
  const rel = req.url.slice(self.registration.scope.length).split(/[?#]/)[0];
  if (rel.startsWith('__3mf/') || rel === 'version.json' || rel === 'sw.js') return;
  if (req.mode === 'navigate' || rel === '' || rel === 'index.html') return e.respondWith(pageFirst(req));
  if (rel.startsWith('lib/')) return e.respondWith(libFirst(req));
});
