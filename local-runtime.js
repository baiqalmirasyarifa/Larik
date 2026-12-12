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
        return navigator.share({ files: [file] }).then(function () { return true; }, function (e) { if (e && e.name === 'AbortError') return false; throw e; });
      }
      var a = document.createElement('a');
      a.href = URL.createObjectURL(blob); a.download = o.filename;
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(function () { URL.revokeObjectURL(a.href); }, 4000);
      return true;
    }
  };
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
