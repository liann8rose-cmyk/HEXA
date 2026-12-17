// Hexabla service worker: lets the browser offer "Install app" and shows message notifications.
// It keeps NO copies of pages or data, so a new upload to GitHub shows up at once
// and nothing from an old session can come back after the app is closed.
self.addEventListener('install', function(){ self.skipWaiting(); });
self.addEventListener('activate', function(e){ e.waitUntil(self.clients.claim()); });
self.addEventListener('fetch', function(e){ e.respondWith(fetch(e.request)); });

// A private message arrived while Hexabla is closed or in the background.
self.addEventListener('push', function(e){
  var d = {};
  try { d = e.data ? e.data.json() : {}; } catch(err){}
  var title = d.title || 'Hexabla';
  var body = d.body || 'New message';
  var n = 0;
  e.waitUntil(
    self.registration.getNotifications().then(function(list){ n = list.length + 1; })
    .then(function(){
      return self.registration.showNotification(title, {
        body: body,
        icon: 'icons/icon-192.png',
        badge: 'icons/badge-envelope.png', // envelope shown in the phone's top bar
        tag: 'hexa-dm-' + (d.from || 'x') + '-' + Date.now(),
        renotify: true
      });
    }).then(function(){
      // a mark on the Hexabla icon, no number (phones that allow it); Android shows the alert dot itself
      try { if(self.navigator && self.navigator.setAppBadge) return self.navigator.setAppBadge(); } catch(err){}
    }).catch(function(){})
  );
});
self.addEventListener('notificationclick', function(e){
  e.notification.close();
  try { if(self.navigator && self.navigator.clearAppBadge) self.navigator.clearAppBadge(); } catch(err){}
  e.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(function(list){
      for(var i = 0; i < list.length; i++){ if('focus' in list[i]) return list[i].focus(); }
      if(self.clients.openWindow) return self.clients.openWindow('dashboard.html');
    })
  );
});
