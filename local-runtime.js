/* Larik local runtime: menyimpan semua data di perangkat (IndexedDB), tanpa server. */
(function () {
  var DB = 'larik-local', dbp, subs = {}, bc = window.BroadcastChannel ? new BroadcastChannel('larik') : null;
  function open() {
    return dbp || (dbp = new Promise(function (res, rej) {
      var r = indexedDB.open(DB, 1);
      r.onupgradeneeded = function () { var d = r.result; d.createObjectStore('docs', { keyPath: 'k' }); d.createObjectStore('blobs'); };
      r.onsuccess = function () { res(r.result); };
      r.onerror = function () { rej(r.error); };
    }));
  }
  function tx(store, mode, fn) {
    return open().then(function (d) {
      return new Promise(function (res, rej) {
        var t = d.transaction(store, mode), rq = fn(t.objectStore(store));
        t.oncomplete = function () { res(rq && rq.result); };
        t.onerror = t.onabort = function () { rej(t.error); };
      });
    });
  }
  function snap(path) {
    return tx('docs', 'readonly', function (s) { return s.getAll(); }).then(function (all) {
      return { docs: all.filter(function (r) { return r.c === path; }).map(function (r) { return { id: r.id, data: function () { return r.d; } }; }) };
    });
  }
  function fire(path) {
    (subs[path] || []).forEach(function (f) { snap(path).then(f, function () {}); });
  }
  if (bc) bc.onmessage = function (e) { fire(e.data); };
  function changed(path) { fire(path); if (bc) bc.postMessage(path); }
  function collection(path) {
    return {
      doc: function (id) {
        return {
          set: function (d) {
            return tx('docs', 'readwrite', function (s) { return s.put({ k: path + '\u0000' + id, c: path, id: id, d: JSON.parse(JSON.stringify(d)) }); }).then(function () { changed(path); });
          },
          delete: function () {
            return tx('docs', 'readwrite', function (s) { return s.delete(path + '\u0000' + id); }).then(function () { changed(path); });
          }
        };
      },
      onSnapshot: function (cb, err) {
        (subs[path] = subs[path] || []).push(cb);
        snap(path).then(cb, function (e) { if (err) err(e); });
        return function () { subs[path] = subs[path].filter(function (f) { return f !== cb; }); };
      }
    };
  }
  var assets = {
    upload: function (blob) {
      var id = Array.from(crypto.getRandomValues(new Uint8Array(12))).map(function (b) { return b.toString(16).padStart(2, '0'); }).join('');
      return tx('blobs', 'readwrite', function (s) { return s.put(blob, id); }).then(function () { return { id: id }; });
    },
    delete: function (id) { return tx('blobs', 'readwrite', function (s) { return s.delete(id); }); }
  };
  var downloads = {
    save: function (o) {
      var blob = new Blob([o.data], { type: 'application/json' });
      var file = window.File ? new File([blob], o.filename, { type: 'application/json' }) : null;
      var coarse = window.matchMedia && matchMedia('(pointer:coarse)').matches;
      if (coarse && file && navigator.canShare && navigator.canShare({ files: [file] })) {
        return navigator.share({ files: [file] }).catch(function (e) { if (e && e.name === 'AbortError') return; throw e; });
      }
      var a = document.createElement('a');
      a.href = URL.createObjectURL(blob); a.download = o.filename;
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(function () { URL.revokeObjectURL(a.href); }, 4000);
    }
  };

  /* --- Tampilan foto tanpa bergantung pada service worker (penting di iOS/Safari) ---
     Semua alamat "_blob/<id>" dibaca langsung dari IndexedDB lalu dipakai sebagai blob: URL. */
  var BRE = /(?:^|\/)_blob\/([^\/?#]+)/, urls = {};
  function blobOf(id) {
    return tx('blobs', 'readonly', function (s) { return s.get(id); });
  }
  function urlOf(id) {
    if (urls[id]) return urls[id];
    return (urls[id] = blobOf(id).then(function (b) {
      if (!b) { delete urls[id]; return null; }
      return URL.createObjectURL(b);
    }, function () { delete urls[id]; return null; }));
  }
  function idIn(v) { var m = typeof v === 'string' && BRE.exec(v); return m ? decodeURIComponent(m[1]) : null; }

  // fetch('_blob/..') langsung dari IndexedDB
  var nativeFetch = window.fetch ? window.fetch.bind(window) : null;
  if (nativeFetch) window.fetch = function (input, init) {
    var u = typeof input === 'string' ? input : (input && input.url);
    var id = idIn(u);
    if (id && (!init || !init.method || /^get$/i.test(init.method))) {
      return blobOf(id).then(function (b) {
        return b ? new Response(b, { status: 200, headers: { 'Content-Type': b.type || 'image/jpeg' } }) : new Response('', { status: 404 });
      }, function () { return nativeFetch(input, init); });
    }
    return nativeFetch(input, init);
  };

  // new Image().src = '_blob/..' / img.src = '_blob/..'
  try {
    var d = Object.getOwnPropertyDescriptor(HTMLImageElement.prototype, 'src');
    if (d && d.set) Object.defineProperty(HTMLImageElement.prototype, 'src', {
      configurable: true, enumerable: d.enumerable, get: d.get,
      set: function (v) {
        var id = idIn(v), el = this;
        if (!id) return d.set.call(el, v);
        urlOf(id).then(function (u) { d.set.call(el, u || v); });
      }
    });
  } catch (e) {}

  // <img src="_blob/..">  dan  <image href="_blob/..">  yang dibuat lewat innerHTML
  function fix(el) {
    if (!el || el.nodeType !== 1) return;
    var list = (el.matches && el.matches('img,image')) ? [el] : [];
    if (el.querySelectorAll) list = list.concat([].slice.call(el.querySelectorAll('img,image')));
    var bg = (el.matches && el.matches('[style*="_blob/"]')) ? [el] : [];
    if (el.querySelectorAll) bg = bg.concat([].slice.call(el.querySelectorAll('[style*="_blob/"]')));
    bg.forEach(function (n) {
      var m = /url\(\s*["']?([^"')]*_blob\/[^"')]+)["']?\s*\)/.exec(n.getAttribute('style') || '');
      var id = m && idIn(m[1]);
      if (id) urlOf(id).then(function (u) { if (u) n.style.backgroundImage = 'url("' + u + '")'; });
    });
    list.forEach(function (n) {
      var isImg = n.tagName.toLowerCase() === 'img';
      var v = isImg ? n.getAttribute('src') : (n.getAttribute('href') || n.getAttributeNS('http://www.w3.org/1999/xlink', 'href'));
      var id = idIn(v);
      if (!id) return;
      urlOf(id).then(function (u) {
        if (!u) return;
        if (isImg) n.setAttribute('src', u); else n.setAttribute('href', u);
      });
    });
  }
  function watch() {
    new MutationObserver(function (ms) {
      ms.forEach(function (m) {
        if (m.type === 'attributes') fix(m.target);
        else m.addedNodes.forEach(fix);
      });
    }).observe(document.documentElement, { childList: true, subtree: true, attributes: true, attributeFilter: ['src', 'href', 'style'] });
    fix(document.documentElement);
  }
  if (document.documentElement) watch(); else document.addEventListener('DOMContentLoaded', watch);

  var user = { id: function () { return Promise.resolve('local'); } };
  var db = { collection: collection };

  var swReady = (function () {
    if (!('serviceWorker' in navigator)) return Promise.resolve();
    var go = navigator.serviceWorker.register('sw.js').then(function () { return navigator.serviceWorker.ready; }).then(function () {
      if (navigator.serviceWorker.controller) return;
      return new Promise(function (res) { navigator.serviceWorker.addEventListener('controllerchange', res, { once: true }); });
    }).catch(function () {});
    return Promise.race([go, new Promise(function (r) { setTimeout(r, 4000); })]);
  })();
  if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(function () {});

  window.claude = {
    use: function (name) {
      return swReady.then(function () {
        return { db: db, assets: assets, downloads: downloads, user: user }[name] || null;
      });
    }
  };
})();
