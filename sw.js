// HEXA service worker: lets the browser offer "Install app" and shows message notifications.
// It keeps NO copies of pages or data, so a new upload to GitHub shows up at once
// and nothing from an old session can come back after the app is closed.
self.addEventListener('install', function(){ self.skipWaiting(); });
self.addEventListener('activate', function(e){ e.waitUntil(self.clients.claim()); });
self.addEventListener('fetch', function(e){ e.respondWith(fetch(e.request)); });

// A private message arrived while HEXA is closed or in the background.
self.addEventListener('push', function(e){
  var d = {};
  try { d = e.data ? e.data.json() : {}; } catch(err){}
  var title = d.title || 'HEXA';
  var body = d.body || 'New message';
  e.waitUntil(
    self.registration.showNotification(title, {
      body: body,
      icon: 'icons/icon-192.png',
      badge: 'icons/icon-192.png',
      tag: 'hexa-dm',
      renotify: true
    }).then(function(){
      try { if(self.navigator && self.navigator.setAppBadge) return self.navigator.setAppBadge(1); } catch(err){}
    }).catch(function(){})
  );
});
self.addEventListener('notificationclick', function(e){
  e.notification.close();
  e.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(function(list){
      for(var i = 0; i < list.length; i++){ if('focus' in list[i]) return list[i].focus(); }
      if(self.clients.openWindow) return self.clients.openWindow('dashboard.html');
    })
  );
});
