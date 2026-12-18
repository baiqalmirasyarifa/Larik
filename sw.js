var V = 'larik-v37', FONTS = 'larik-fonts';
var PRE = ['./', 'index.html', 'local-runtime.js', 'manifest.webmanifest', 'icons/icon-192.png', 'icons/icon-512.png', 'icons/apple-touch-icon.png', 'icons/favicon-32.png'];

self.addEventListener('install', function (e) {
  e.waitUntil(caches.open(V).then(function (c) { return c.addAll(PRE); }).then(function () { return self.skipWaiting(); }));
});
self.addEventListener('activate', function (e) {
  e.waitUntil(caches.keys().then(function (ks) {
    return Promise.all(ks.filter(function (k) { return k !== V && k !== FONTS; }).map(function (k) { return caches.delete(k); }));
  }).then(function () { return self.clients.claim(); }));
});

function getBlob(id) {
  return new Promise(function (res) {
    var r = indexedDB.open('larik-local', 1);
    r.onupgradeneeded = function () { var d = r.result; d.createObjectStore('docs', { keyPath: 'k' }); d.createObjectStore('blobs'); };
    r.onerror = function () { res(null); };
    r.onsuccess = function () {
      var q = r.result.transaction('blobs', 'readonly').objectStore('blobs').get(id);
      q.onsuccess = function () { var v = q.result; if (v && !(v instanceof Blob)) v = new Blob([v.b], { type: v.t || 'image/jpeg' }); res(v || null); };
      q.onerror = function () { res(null); };
    };
  });
}

self.addEventListener('fetch', function (e) {
  var req = e.request, url = new URL(req.url);
  if (req.method !== 'GET') return;
  var i = url.pathname.indexOf('/_blob/');
  if (url.origin === location.origin && i >= 0) {
    var id = decodeURIComponent(url.pathname.slice(i + 7));
    e.respondWith(getBlob(id).then(function (b) {
      return b ? new Response(b, { headers: { 'Content-Type': b.type || 'image/jpeg' } }) : new Response('', { status: 404 });
    }));
    return;
  }
  if (url.hostname === 'fonts.googleapis.com' || url.hostname === 'fonts.gstatic.com') {
    e.respondWith(caches.open(FONTS).then(function (c) {
      return c.match(req).then(function (hit) {
        var net = fetch(req).then(function (r) { if (r && (r.ok || r.type === 'opaque')) c.put(req, r.clone()); return r; }).catch(function () { return hit; });
        return hit || net;
      });
    }));
    return;
  }
  if (url.origin === location.origin) {
    e.respondWith(fetch(req).then(function (r) {
      if (r.ok) { var cp = r.clone(); caches.open(V).then(function (c) { c.put(req, cp); }); }
      return r;
    }).catch(function () {
      return caches.match(req).then(function (hit) { return hit || (req.mode === 'navigate' ? caches.match('index.html') : undefined); });
    }));
  }
});
