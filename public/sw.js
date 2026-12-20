/* ITR Assistant service worker — offline shell.
   Cache-first for the app's own files so the tool works with no network.
   Never caches anything the user loads; their documents never reach here. */
var CACHE = 'itr-assistant-v3';
var SHELL = [
  './', './index.html', './app.js', './tax.js', './itr.js', './parse.js', './export.js',
  './gains.js', './statements.js', './checks.js', './sheetpdf.js', './tools.js', './vault.js', './vda.js', './i18n.js',
  './tokens.css', './themes.js', './manifest.webmanifest', './icon-192.png', './icon-512.png',
  './vendor/xlsx.min.js',
  './vendor/pdf.min.js', './vendor/pdf.worker.min.js'
];

self.addEventListener('install', function(e){
  e.waitUntil(caches.open(CACHE).then(function(c){
    return Promise.all(SHELL.map(function(u){
      return c.add(new Request(u, {cache:'reload'})).catch(function(){});
    }));
  }).then(function(){ return self.skipWaiting(); }));
});

self.addEventListener('activate', function(e){
  e.waitUntil(caches.keys().then(function(keys){
    return Promise.all(keys.filter(function(k){ return k !== CACHE; })
                           .map(function(k){ return caches.delete(k); }));
  }).then(function(){ return self.clients.claim(); }));
});

self.addEventListener('fetch', function(e){
  var req = e.request;
  if (req.method !== 'GET') return;
  var url = new URL(req.url);

  // Everything this app needs is same-origin. Nothing else is cached or fetched.
  if (url.origin !== location.origin) return;

  e.respondWith(
    caches.match(req).then(function(hit){
      if (hit) return hit;
      return fetch(req).then(function(res){
        if (res && res.status === 200 && res.type === 'basic'){
          var copy = res.clone();
          caches.open(CACHE).then(function(c){ c.put(req, copy); });
        }
        return res;
      }).catch(function(){
        if (req.mode === 'navigate') return caches.match('./index.html');
      });
    })
  );
});
