// HEXA service worker: lets the browser offer "Install app".
// It keeps NO copies of pages or data, so a new upload to GitHub shows up at once
// and nothing from an old session can come back after the app is closed.
self.addEventListener('install', function(){ self.skipWaiting(); });
self.addEventListener('activate', function(e){ e.waitUntil(self.clients.claim()); });
// Empty on purpose: every request goes straight to the network, without waiting for this worker.
self.addEventListener('fetch', function(){});
