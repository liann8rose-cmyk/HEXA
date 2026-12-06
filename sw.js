// HEXA service worker.
// Only the intro page (enter.html) is kept on the phone, so the app opens at once.
// It shows the saved copy first and fetches the newest copy in the background,
// so a new upload shows the next time the app is opened.
// Everything else (chat, dashboard, data) is never saved and always comes fresh.
var INTRO = '/enter.html';
var CACHE = 'hexa-intro-v1';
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
  if (req.method === 'GET' && url.origin === self.location.origin && url.pathname === INTRO) {
    e.respondWith(
      caches.open(CACHE).then(function(cache){
        return cache.match(INTRO).then(function(hit){
          var net = fetch(INTRO, { cache: 'no-cache' }).then(function(res){
            if (res && res.ok) { cache.put(INTRO, res.clone()); }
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
