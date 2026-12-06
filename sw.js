// HEXA service worker.
// Only the intro page (enter.html) and the opening picture are kept on the phone, so the app opens at once.
// It shows the saved copy first and fetches the newest copy in the background,
// so a new upload shows the next time the app is opened.
// Everything else (chat, dashboard, data) is never saved and always comes fresh.
var FILES = ['/enter.html', '/icons/icon-maskable-512.png'];
var CACHE = 'hexa-intro-v2';
self.addEventListener('install', function(){ self.skipWaiting(); });
self.addEventListener('activate', function(e){
  e.waitUntil(
    caches.keys().then(function(keys){
      return Promise.all(keys.filter(function(k){ return k !== CACHE; }).map(function(k){ return caches.delete(k); }));
    }).then(function(){ return self.clients.claim(); })
  );
});
self.addEventListener('fetch', function(e){
  var req = e.request;
  var url;
  try { url = new URL(req.url); } catch(x) { return; }
  if (req.method === 'GET' && url.origin === self.location.origin && FILES.indexOf(url.pathname) !== -1) {
    e.respondWith(
      caches.open(CACHE).then(function(cache){
        return cache.match(url.pathname).then(function(hit){
          var net = fetch(url.pathname, { cache: 'no-cache' }).then(function(res){
            if (res && res.ok) { cache.put(url.pathname, res.clone()); }
            return res;
          });
          if (hit) { e.waitUntil(net.catch(function(){})); return hit; }
          return net;
        });
      }).catch(function(){ return fetch(req); })
    );
    return;
  }
  e.respondWith(fetch(req));
});
