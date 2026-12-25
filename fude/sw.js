/* 筆マップ： 電波がなくても開けるようにする係。index.html と同じ場所に置く。
   名前が fude- で始まる保存だけを扱い、同じサイトのほかのアプリの保存にはさわらない。 */
const VER = 'fude-app-17ff75ceef', TILES = 'fude-tiles-1', MAX = 3000;
const CORE = ['./', 'index.html', 'manifest.webmanifest', 'icon-192.png', 'icon-180.png'], MORE = ['pdf-lib.min.js', 'fontkit.umd.min.js', 'qrcode.js', 'BIZUDPGothic-Regular.ttf', 'BIZUDPGothic-Bold.ttf', 'icon-512.png'];
const fill = async () => { const c = await caches.open(VER); for (const f of [...CORE, ...MORE]) if (!(await c.match(f))) try { const r = await fetch(f, { cache: 'no-cache' }); if (r.ok) await c.put(f, r); } catch { /* 次に開いたときにもう一度 */ } };
self.addEventListener('install', e => { e.waitUntil(caches.open(VER).then(c => c.addAll(CORE)).then(() => self.skipWaiting())); });
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(k => Promise.all(k.filter(n => n.startsWith('fude-app-') && n !== VER).map(n => caches.delete(n)))).then(() => self.clients.claim())); });
self.addEventListener('message', e => { if (e.data === 'fill') e.waitUntil(fill()); });
let n = 0; const trim = async c => { if (++n % 60) return; const k = await c.keys(); for (const r of k.slice(0, Math.max(0, k.length - MAX))) await c.delete(r); };
self.addEventListener('fetch', e => {
  const r = e.request, u = new URL(r.url); if (r.method !== 'GET' || r.headers.has('range')) return;
  // 地図の画像： 入っていればそれを使い、無ければ読み込んで入れておく
  if (u.host === 'cyberjapandata.gsi.go.jp' && /\.(png|jpg)$/.test(u.pathname)) { e.respondWith(caches.open(TILES).then(async c => { const h = await c.match(r.url); if (h) return h; const q = await fetch(r); if (q.ok) { c.put(r.url, q.clone()).then(() => trim(c)).catch(() => { }); } return q; })); return; }
  if (/^fonts\.(googleapis|gstatic)\.com$/.test(u.host)) { e.respondWith(caches.open(TILES).then(async c => { const h = await c.match(r.url); if (h) return h; const q = await fetch(r); if (q.ok) c.put(r.url, q.clone()).catch(() => { }); return q; })); return; }
  if (u.origin !== location.origin || !u.href.startsWith(self.registration.scope)) return;
  // 画面： まずネット（いつも新しい版）、つながらなければ保存してある版
  if (r.mode === 'navigate') { e.respondWith((async () => { const c = await caches.open(VER); try { const q = await Promise.race([fetch(r), new Promise((_, ng) => setTimeout(ng, 6000))]); if (q.ok) c.put('index.html', q.clone()).catch(() => { }); return q; } catch { return (await c.match('index.html')) || (await c.match('./')) || Response.error(); } })()); return; }
  e.respondWith(caches.open(VER).then(async c => { const h = await c.match(r, { ignoreSearch: true }); if (h) return h; const q = await fetch(r); if (q.ok) c.put(r, q.clone()).catch(() => { }); return q; }));
});
