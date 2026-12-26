/* 筆マップ： 電波がなくても開けるようにする係。index.html と同じ場所に置く。
   つながるときは、いつもサーバーの新しいファイルを使い、同時に端末にも入れておく。
   つながらないとき（または3.5秒待っても返事がないとき）は、端末に入れてあるものを使う。
   → ファイルを直したときに、ここを書きかえる必要はない。
   名前が fude- で始まる保存だけを扱い、同じサイトのほかのアプリの保存にはさわらない。 */
const APP = 'fude-app-2',
  TILES = 'fude-tiles-1',
  MAX = 3000,
  WAIT = 3500;
const CORE = [
  'index.html',
  'css/app.css',
  'manifest.webmanifest',
  'icon-192.png',
  'icon-180.png',
  'lib/fflate.js',
  'lib/pmtiles.js',
  'js/config.js',
  'js/geo.js',
  'js/readers.js',
  'js/writers.js',
  'js/site.js',
  'js/map.js',
  'js/pdf.js',
  'js/store.js',
  'js/vault.js',
  'js/app.js',
  'js/tools.js',
  'js/roads.js',
  'js/list.js',
  'js/jpn.js',
  'js/gmap.js',
  'js/cards.js',
  'js/sim.js',
  'js/fill.js',
  'js/bulk.js',
  'js/letters.js',
  'js/photo.js',
  'js/link.js',
  'js/stake.js',
  'js/split.js',
  'js/sample.js',
  'js/help.js',
  'js/fit.js',
  'js/live.js',
  'js/hazard.js',
  'js/boot.js',
  'js/worker.js'
];
const MORE = [
  'lib/pdf-lib.min.js',
  'lib/fontkit.umd.min.js',
  'lib/qrcode.js',
  'lib/pdfread.min.js',
  'lib/pdfread.worker.min.js',
  'lib/cmaps-jp.json',
  'fonts/BIZUDPGothic-Regular.ttf',
  'fonts/BIZUDPGothic-Bold.ttf',
  'icon-512.png'
]; // 大きいもの： あとから入れる。名前が同じなら、入れ直さない
const big = u => /\/(lib|fonts)\//.test(u.pathname);
let slow = false; // この回は端末のものを使う、と決めたか
const get = async (r, ms) => {
  const c = new AbortController(),
    t = setTimeout(() => c.abort(), ms);
  try {
    return await fetch(r, { cache: 'no-cache', signal: c.signal });
  } finally {
    clearTimeout(t);
  }
};
const fill = async () => {
  const c = await caches.open(APP);
  for (const f of MORE)
    if (!(await c.match(f)))
      try {
        const r = await fetch(f);
        if (r.ok) await c.put(f, r);
      } catch {
        /* 次に開いたときにもう一度 */
      }
};
self.addEventListener('install', e => {
  e.waitUntil(
    caches
      .open(APP)
      .then(c =>
        Promise.all(
          CORE.map(async f => {
            const r = await fetch(f, { cache: 'no-cache' });
            if (!r.ok) throw new Error(f);
            await c.put(f, r);
          })
        )
      )
      .then(() => self.skipWaiting())
  );
});
self.addEventListener('activate', e => {
  e.waitUntil(
    caches
      .keys()
      .then(k => Promise.all(k.filter(n => n.startsWith('fude-app-') && n !== APP).map(n => caches.delete(n))))
      .then(() => self.clients.claim())
  );
});
self.addEventListener('message', e => {
  if (e.data === 'fill') e.waitUntil(fill());
});
let n = 0;
const trim = async c => {
  if (++n % 60) return;
  const k = await c.keys();
  for (const r of k.slice(0, Math.max(0, k.length - MAX))) await c.delete(r);
};
const once = async (r, box) => {
  const c = await caches.open(box),
    h = await c.match(r.url);
  if (h) return h;
  const q = await fetch(r);
  if (q.ok)
    c.put(r.url, q.clone())
      .then(() => box === TILES && trim(c))
      .catch(() => {});
  return q;
};
self.addEventListener('fetch', e => {
  const r = e.request,
    u = new URL(r.url);
  if (r.method !== 'GET' || r.headers.has('range')) return;
  // 地図の画像・文字の形： 入っていればそれを使い、無ければ読み込んで入れておく
  if ((u.host === 'cyberjapandata.gsi.go.jp' && /\.(png|jpg)$/.test(u.pathname)) || /^fonts\.(googleapis|gstatic)\.com$/.test(u.host))
    return e.respondWith(once(r, TILES));
  if (u.origin !== location.origin || !u.href.startsWith(self.registration.scope)) return;
  if (big(u)) return e.respondWith(once(r, APP));
  const page = r.mode === 'navigate',
    key = page ? 'index.html' : u.origin + u.pathname;
  e.respondWith(
    (async () => {
      const c = await caches.open(APP),
        old = await c.match(key);
      if (page) slow = false;
      if (slow && old) return old;
      try {
        const q = await get(page ? r.url : key, old ? WAIT : 30000);
        if (q.ok) {
          const k = q.clone();
          e.waitUntil(c.put(key, k).catch(() => {}));
          return q;
        }
        if (old && !page) return old;
        return q;
      } catch {
        if (page) slow = true;
        return old || Response.error();
      }
    })()
  );
});
